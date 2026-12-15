/**
 * 비교 동영상(.mp4/.mov/.webm)을 서버 업로드 없이 브라우저 안에서 프레임으로 쪼갠다.
 *
 * - <video> + <canvas>만 사용 (외부 라이브러리·ffmpeg 없음)
 * - 영상 길이에 맞춰 0.4~0.8초 간격, 최대 36프레임을 훑는다.
 * - 16×24 그레이스케일 서명으로 "같은 화면"을 걸러내되, 스크롤처럼 화면이 조금씩만 바뀌는
 *   영상도 놓치지 않도록 **시간 구간을 균등하게 나눠 구간마다 가장 정지된(움직임이 적은) 순간**을
 *   한 장씩 고른다. (v5.2: 장면 임계값만 쓰면 완만한 스크롤이 1장으로 뭉개져 하단 항목이 통째로
 *   누락되던 문제 수정)
 * - 고른 프레임은 폭 800px 이하 JPEG로 인코딩하고, 합계가 Vercel 요청 본문 한도 아래가 되도록
 *   품질(0.78 → 0.65 → …)과 장수(12 → 8 → …)를 자동으로 낮춘다.
 */

/** 스캔 상한 프레임 수 (0.4초 하한 안에서 16초까지 0.4초 간격 유지) */
export const SCAN_LIMIT = 36;
/** 기본 선택 프레임 수 (서버 MAX_PARSE_IMAGES=12 와 동일) */
export const DEFAULT_MAX_FRAMES = 12;
/** 프레임 base64 문자 합계 기본 상한 (Vercel 4.5MB 본문 안전치) */
export const DEFAULT_TOTAL_CHARS = 4_100_000;
/** 디코드된 바이트 합계 기본 상한 3.5MB */
export const DEFAULT_TOTAL_BYTES = 3_500_000;
/** JPEG 가로 최대 px — 640에서는 하단 작은 글씨가 뭉개져 800으로 올렸다 */
export const MAX_FRAME_WIDTH = 800;
/** 장면 변화 판정용 축소 크기 */
const MAD_W = 16;
const MAD_H = 24;
/** 같은 화면으로 볼 MAD 상한 (압축 노이즈는 1 미만) */
const IDENTICAL_MAD = 1.2;
/** 두 프레임을 같은 순간으로 볼 최소 간격(초) */
const MIN_GAP_S = 0.15;

export interface VideoProgress {
  phase: "scan" | "fit";
  /** 지금까지 훑은 샘플 수 */
  scanned: number;
  /** 전체 샘플 수 */
  total: number;
  /** 지금까지 고른 프레임 수 */
  picked: number;
}

export interface VideoFrameOptions {
  maxFrames?: number;
  maxTotalChars?: number;
  maxTotalBytes?: number;
  maxWidth?: number;
  onProgress?: (p: VideoProgress) => void;
}

export interface VideoExtractResult {
  /** JPEG data URL 목록 (영상 순서대로) */
  frames: string[];
  duration: number;
  /** 실제로 훑은 샘플 수 */
  scanned: number;
  /** 최종 프레임 수 */
  picked: number;
  /** 최종 JPEG 품질 */
  quality: number;
  /** 용량 때문에 장수를 줄였는지 */
  truncated: boolean;
}

/* ────────────────────────── 순수 계산 (테스트 가능) ────────────────────────── */

/** 영상 길이에 맞춘 샘플 간격(초). 0.4~0.8초 사이로 유지한다. */
export function scanInterval(duration: number, limit = SCAN_LIMIT): number {
  if (!Number.isFinite(duration) || duration <= 0 || limit <= 0) return 0.6;
  return Math.min(0.8, Math.max(0.4, duration / limit));
}

/** 균등 간격으로 훑을 시각(초) 목록. 각 구간의 가운데를 본다(0초 페이드인 회피). */
export function sampleTimes(duration: number, limit = SCAN_LIMIT): number[] {
  if (!Number.isFinite(duration) || duration <= 0 || limit <= 0) return [];
  const interval = scanInterval(duration, limit);
  const count = Math.max(1, Math.min(limit, Math.floor(duration / interval)));
  const step = duration / count;
  const times: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = step * (i + 0.5);
    times.push(Math.min(Math.max(0, duration - 0.02), Math.max(0, t)));
  }
  return times;
}

/** 배열에서 k개를 양 끝을 살려 균등하게 고른다. */
export function evenlyPick<T>(items: T[], k: number): T[] {
  if (k <= 0) return [];
  if (k >= items.length) return items.slice();
  if (k === 1) return [items[0]];
  const out: T[] = [];
  for (let i = 0; i < k; i++) {
    out.push(items[Math.round((i * (items.length - 1)) / (k - 1))]);
  }
  return out.filter((v, i) => out.indexOf(v) === i);
}

/** data URL의 base64 문자 수로 디코드 바이트 수를 어림한다. */
export function estimateBytes(chars: number): number {
  return Math.floor((chars * 3) / 4);
}

export function meanAbsDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  if (!a.length || !b.length || a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

export interface ScanSample {
  /** 영상 속 시각(초) */
  at: number;
  /** 16×24 그레이스케일 서명 (읽지 못했으면 null) */
  sig: Uint8ClampedArray | null;
}

/**
 * 훑은 샘플에서 실제로 그릴 시각을 고른다.
 *
 * 1) 앞뒤 샘플과의 MAD 중 큰 값을 "움직임"으로 두고, 시간을 maxFrames 구간으로 나눠
 *    구간마다 움직임이 가장 적은(= 가장 또렷한) 샘플을 한 장씩 뽑는다.
 *    → 완만한 스크롤도 영상 전체가 고르게 덮인다.
 * 2) 앞서 고른 장과 사실상 같은 화면(정지 화면·같은 스크롤 위치)이면 버린다.
 *    → 같은 화면이 반복되는 영상은 1~2장으로 줄어 용량을 아낀다.
 */
export function resolveFrameTimes(samples: ScanSample[], maxFrames: number): number[] {
  if (!samples.length || maxFrames <= 0) return [];
  const n = samples.length;
  const k = Math.min(maxFrames, n);

  const motion = samples.map((s, i) => {
    const prev = i > 0 ? meanAbsDiff(samples[i - 1].sig ?? new Uint8ClampedArray(0), s.sig ?? new Uint8ClampedArray(0)) : 0;
    const next =
      i + 1 < n ? meanAbsDiff(samples[i + 1].sig ?? new Uint8ClampedArray(0), s.sig ?? new Uint8ClampedArray(0)) : 0;
    if (i === 0) return Number.isFinite(next) ? next : 0;
    if (i === n - 1) return Number.isFinite(prev) ? prev : 0;
    const a = Number.isFinite(prev) ? prev : 0;
    const b = Number.isFinite(next) ? next : 0;
    return Math.max(a, b);
  });

  const pickedIdx: number[] = [];
  for (let b = 0; b < k; b++) {
    const lo = Math.floor((b * n) / k);
    const hi = Math.max(lo + 1, Math.floor(((b + 1) * n) / k));
    let best = lo;
    for (let i = lo + 1; i < hi && i < n; i++) {
      if (motion[i] < motion[best]) best = i;
    }
    pickedIdx.push(best);
  }

  // 같은 시각·같은 화면은 한 장으로
  const out: ScanSample[] = [];
  for (const i of pickedIdx) {
    const s = samples[i];
    const last = out[out.length - 1];
    if (last) {
      if (s.at - last.at < MIN_GAP_S) continue;
      if (last.sig && s.sig && meanAbsDiff(last.sig, s.sig) < IDENTICAL_MAD) continue;
    }
    out.push(s);
  }
  if (!out.length) out.push(samples[0]);
  return out.map((s) => s.at);
}

/* ────────────────────────── 브라우저 DOM 처리 ────────────────────────── */

function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function waitEvent(target: HTMLVideoElement, name: keyof HTMLMediaElementEventMap, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      target.removeEventListener(name, onOk);
      target.removeEventListener("error", onErr);
      if (err) reject(err);
      else resolve();
    };
    const onOk = () => finish();
    const onErr = () => finish(new Error("영상을 열지 못했어요."));
    const timer = setTimeout(() => finish(new Error(`${name} timeout`)), timeoutMs);
    target.addEventListener(name, onOk, { once: true });
    target.addEventListener("error", onErr, { once: true });
  });
}

function seekTo(video: HTMLVideoElement, t: number, timeoutMs = 3500): Promise<void> {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - t) < 0.01 && video.readyState >= 2) {
      resolve();
      return;
    }
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onErr);
      if (err) reject(err);
      else resolve();
    };
    const onSeeked = () => finish();
    const onErr = () => finish(new Error("영상 재생 중 오류가 났어요."));
    const timer = setTimeout(() => finish(new Error("seek timeout")), timeoutMs);
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onErr, { once: true });
    try {
      video.currentTime = t;
    } catch (e) {
      finish(e instanceof Error ? e : new Error("영상 위치를 옮기지 못했어요."));
    }
  });
}

interface OpenedVideo {
  video: HTMLVideoElement;
  duration: number;
  cleanup: () => void;
}

async function openVideo(file: File): Promise<OpenedVideo> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  video.setAttribute("aria-hidden", "true");
  // iOS Safari는 DOM에 붙어 있지 않은 <video>를 캔버스로 그리면 검은 화면이 나올 수 있다.
  video.style.cssText = "position:fixed;left:-2px;top:-2px;width:1px;height:1px;opacity:0;pointer-events:none;";
  document.body.appendChild(video);

  const cleanup = () => {
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
    } catch {
      /* noop */
    }
    if (video.parentNode) video.parentNode.removeChild(video);
    URL.revokeObjectURL(url);
  };

  const metaReady = waitEvent(video, "loadedmetadata", 9000);
  video.src = url;
  try {
    video.load();
    await metaReady;
  } catch {
    cleanup();
    throw new Error(
      "브라우저가 이 동영상을 열지 못했어요. MP4(H.264)나 WebM으로 다시 올리거나, 스크린샷으로 올려 주세요.",
    );
  }

  let duration = isFiniteNumber(video.duration) ? video.duration : 0;
  if (!duration) {
    // 일부 WebM은 duration이 Infinity로 온다 → 끝으로 점프해 길이를 강제로 읽는다.
    try {
      const changed = waitEvent(video, "durationchange", 2500);
      video.currentTime = 1e7;
      await changed;
    } catch {
      /* 아래에서 다시 확인 */
    }
    duration = isFiniteNumber(video.duration) ? video.duration : 0;
    if (duration) {
      try {
        await seekTo(video, 0, 2500);
      } catch {
        try {
          video.currentTime = 0;
        } catch {
          /* noop */
        }
      }
    }
  }

  if (!duration || !Number.isFinite(duration)) {
    cleanup();
    throw new Error("동영상 길이를 읽지 못했어요. 다른 형식(MP4/WebM)으로 다시 시도해 주세요.");
  }
  if (!video.videoWidth || !video.videoHeight) {
    cleanup();
    throw new Error("동영상 해상도를 읽지 못했어요. 스크린샷으로 올리면 바로 판독합니다.");
  }
  // 첫 프레임 디코딩을 한 번 기다려 두면 검은 화면이 잡히는 경우를 줄인다.
  try {
    await waitEvent(video, "loadeddata", 3000);
  } catch {
    /* 이미 디코딩됐거나 느린 기기 — seek 루프에서 다시 시도한다 */
  }

  return { video, duration, cleanup };
}

function drawFrame(video: HTMLVideoElement, maxWidth: number): HTMLCanvasElement {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error("영상 해상도를 읽지 못했어요.");
  const scale = Math.min(1, maxWidth / vw);
  const w = Math.max(1, Math.round(vw * scale));
  const h = Math.max(1, Math.round(vh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("영상을 처리하지 못했어요.");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(video, 0, 0, w, h);
  return canvas;
}

/** 16×24 그레이스케일 서명 — 장면이 바뀌었는지 MAD로 비교한다. (영상에서 바로 축소해 그린다) */
function graySignature(video: HTMLVideoElement): Uint8ClampedArray | null {
  try {
    const small = document.createElement("canvas");
    small.width = MAD_W;
    small.height = MAD_H;
    const ctx = small.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, MAD_W, MAD_H);
    const { data } = ctx.getImageData(0, 0, MAD_W, MAD_H);
    const out = new Uint8ClampedArray(MAD_W * MAD_H);
    for (let i = 0, p = 0; i < out.length; i++, p += 4) {
      out[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
    }
    return out;
  } catch {
    return null;
  }
}

function totalChars(frames: string[]): number {
  return frames.reduce((n, s) => n + s.length, 0);
}

/* ────────────────────────── 메인 ────────────────────────── */

export async function extractVideoFrames(file: File, opts: VideoFrameOptions = {}): Promise<VideoExtractResult> {
  if (typeof document === "undefined") throw new Error("동영상 추출은 브라우저에서만 됩니다.");

  const maxFrames = Math.max(1, Math.min(DEFAULT_MAX_FRAMES, Math.round(opts.maxFrames ?? DEFAULT_MAX_FRAMES)));
  const maxTotalChars = Math.max(200_000, Math.round(opts.maxTotalChars ?? DEFAULT_TOTAL_CHARS));
  const maxTotalBytes = Math.max(150_000, Math.round(opts.maxTotalBytes ?? DEFAULT_TOTAL_BYTES));
  const maxWidth = Math.max(240, Math.round(opts.maxWidth ?? MAX_FRAME_WIDTH));
  const emit = (p: VideoProgress) => {
    try {
      opts.onProgress?.(p);
    } catch {
      /* 진행 콜백 오류는 무시 */
    }
  };

  const opened = await openVideo(file);
  const { video, duration, cleanup } = opened;

  try {
    /* 1차: 전 구간을 훑어 16×24 서명만 모은다 (큰 캔버스는 만들지 않는다) */
    const times = sampleTimes(duration, SCAN_LIMIT);
    if (!times.length) throw new Error("동영상에서 훑을 지점을 찾지 못했어요.");

    const samples: ScanSample[] = [];
    for (let i = 0; i < times.length; i++) {
      try {
        await seekTo(video, times[i]);
        samples.push({ at: times[i], sig: graySignature(video) });
      } catch {
        /* 이 지점은 건너뛰고 계속 훑는다 */
      }
      emit({ phase: "scan", scanned: i + 1, total: times.length, picked: samples.length });
      // UI가 진행 문구를 그릴 틈을 준다 (동기 루프가 화면을 잡지 않도록)
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!samples.length) throw new Error("영상에서 화면을 한 장도 읽지 못했어요. 스크린샷으로 올려 주세요.");

    /* 2차: 고른 시각만 다시 그려 JPEG 로 인코딩 */
    const pickedTimes = resolveFrameTimes(samples, maxFrames);
    const picked: HTMLCanvasElement[] = [];
    for (let i = 0; i < pickedTimes.length; i++) {
      try {
        await seekTo(video, pickedTimes[i]);
        picked.push(drawFrame(video, maxWidth));
      } catch {
        /* 이 지점만 건너뛴다 */
      }
      emit({ phase: "fit", scanned: samples.length, total: times.length, picked: picked.length });
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!picked.length) throw new Error("영상에서 화면을 한 장도 읽지 못했어요. 스크린샷으로 올려 주세요.");

    let quality = 0.78;
    let selected = picked;
    let frames = selected.map((canvas) => canvas.toDataURL("image/jpeg", quality));
    let truncated = false;
    emit({ phase: "fit", scanned: samples.length, total: times.length, picked: frames.length });

    // Vercel 4.5MB 본문 한도 안으로: 품질 → 장수 순서로 낮춘다.
    for (let guard = 0; guard < 8; guard++) {
      const chars = totalChars(frames);
      const bytes = estimateBytes(chars);
      if (chars <= maxTotalChars && bytes <= maxTotalBytes) break;

      if (quality > 0.65) {
        quality = 0.65;
      } else if (selected.length > 8) {
        selected = evenlyPick(selected, 8);
        quality = 0.62;
      } else if (quality > 0.55) {
        quality = 0.55;
      } else if (selected.length > 4) {
        selected = evenlyPick(selected, 4);
        quality = 0.5;
      } else if (quality > 0.4) {
        quality = 0.4;
      } else {
        break;
      }
      frames = selected.map((canvas) => canvas.toDataURL("image/jpeg", quality));
      truncated = true;
      emit({ phase: "fit", scanned: samples.length, total: times.length, picked: frames.length });
    }

    // 캔버스 메모리 해제 (모바일에서 12장 × 800px도 부담)
    for (const canvas of picked) {
      canvas.width = 0;
      canvas.height = 0;
    }
    return { frames, duration, scanned: samples.length, picked: frames.length, quality, truncated };
  } finally {
    cleanup();
  }
}
