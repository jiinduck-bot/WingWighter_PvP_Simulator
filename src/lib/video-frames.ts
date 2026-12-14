/**
 * 비교 동영상(.mp4/.mov/.webm)을 서버 업로드 없이 브라우저 안에서 프레임으로 쪼갠다.
 *
 * - <video> + <canvas>만 사용 (외부 라이브러리·ffmpeg 없음)
 * - 영상 길이에 맞춰 0.4~0.8초 간격, 최대 24프레임을 훑는다.
 * - 직전 선택 프레임과 16×24 그레이스케일 MAD가 임계값 이상인 "다른 화면"만 최대 10장 고른다.
 * - 고른 프레임은 폭 640px 이하 JPEG로 인코딩하고, 합계가 Vercel 요청 본문 한도 아래가 되도록
 *   품질(0.78 → 0.65 → …)과 장수(10 → 8 → …)를 자동으로 낮춘다.
 */

/** 스캔 상한 프레임 수 */
export const SCAN_LIMIT = 24;
/** 기본 선택 프레임 수 */
export const DEFAULT_MAX_FRAMES = 10;
/** 프레임 base64 문자 합계 기본 상한 (Vercel 4.5MB 본문 안전치) */
export const DEFAULT_TOTAL_CHARS = 4_100_000;
/** 디코드된 바이트 합계 기본 상한 3.5MB */
export const DEFAULT_TOTAL_BYTES = 3_500_000;
/** JPEG 가로 최대 px */
export const MAX_FRAME_WIDTH = 640;
/** 장면 변화 판정용 축소 크기 */
const MAD_W = 16;
const MAD_H = 24;
/** 0~255 그레이스케일 평균 절대차 임계값 (UI 애니메이션은 걸러내고 스크롤 전환은 잡는 선) */
const CHANGE_THRESHOLD = 10;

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

  let duration = isFiniteNumber(video.duration) ? video.duration : 0;  if (!duration) {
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

/** 16×24 그레이스케일 서명 — 장면이 바뀌었는지 MAD로 비교한다. */
function graySignature(canvas: HTMLCanvasElement): Uint8ClampedArray | null {
  try {
    const small = document.createElement("canvas");
    small.width = MAD_W;
    small.height = MAD_H;
    const ctx = small.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0, MAD_W, MAD_H);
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

function meanAbsDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  if (!a.length || !b.length || a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

interface PickedFrame {
  canvas: HTMLCanvasElement;
  sig: Uint8ClampedArray | null;
  at: number;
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
    const times = sampleTimes(duration, SCAN_LIMIT);
    if (!times.length) throw new Error("동영상에서 훑을 지점을 찾지 못했어요.");

    const picked: PickedFrame[] = [];
    let scanned = 0;
    let fallback: PickedFrame | null = null;

    for (let i = 0; i < times.length; i++) {
      if (picked.length >= maxFrames) break;
      try {
        await seekTo(video, times[i]);
        const canvas = drawFrame(video, maxWidth);
        const sig = graySignature(canvas);
        const frame: PickedFrame = { canvas, sig, at: times[i] };
        scanned++;
        if (!fallback) fallback = frame;

        const last = picked[picked.length - 1];
        const diff = !last ? Number.POSITIVE_INFINITY : meanAbsDiff(last.sig ?? new Uint8ClampedArray(0), frame.sig ?? new Uint8ClampedArray(0));
        if (!last || diff >= CHANGE_THRESHOLD) picked.push(frame);
      } catch {
        /* 이 지점은 건너뛰고 계속 훑는다 */
      }
      emit({ phase: "scan", scanned: i + 1, total: times.length, picked: picked.length });
      // UI가 진행 문구를 그릴 틈을 준다 (동기 루프가 화면을 잡지 않도록)
      await new Promise((r) => setTimeout(r, 0));
    }

    if (!picked.length) {
      if (fallback) picked.push(fallback);
      else throw new Error("영상에서 화면을 한 장도 읽지 못했어요. 스크린샷으로 올려 주세요.");
    }

    let quality = 0.78;
    let selected = picked;
    let frames = selected.map((f) => f.canvas.toDataURL("image/jpeg", quality));
    let truncated = selected.length < picked.length;
    emit({ phase: "fit", scanned, total: times.length, picked: frames.length });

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
      frames = selected.map((f) => f.canvas.toDataURL("image/jpeg", quality));
      truncated = true;
      emit({ phase: "fit", scanned, total: times.length, picked: frames.length });
    }

    // 캔버스 메모리 해제 (모바일에서 10장 × 640px도 부담)
    for (const f of picked) {
      f.canvas.width = 0;
      f.canvas.height = 0;
    }
    return { frames, duration, scanned, picked: frames.length, quality, truncated };
  } finally {
    cleanup();
  }
}
