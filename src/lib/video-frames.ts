/**
 * 비교 동영상(.mp4/.mov/.webm)을 서버 업로드 없이 브라우저 안에서 프레임으로 쪼갠다.
 *
 * - <video> + <canvas>만 사용 (외부 라이브러리·ffmpeg 없음)
 * - 영상 길이에 맞춰 0.4~0.8초 간격, 최대 60프레임을 훑는다.
 * - 32×48 그레이스케일 서명으로 화면 전환(컷)·정지 홀드·스크롤 구간을 나누고, 같은 화면 재방문은
 *   묶어 한 장만 쓰되 다른 상세창(기혼·드론 3기)은 국소 변화(블록 상위 4개 평균)로 구분한다.(v5.3)
 *   남는 장수는 스크롤 구간에 실제로 움직인 표본 수 비례로 배분해 상·중·하를 덮고,
 *   이웃한 선택 사이 간격이 최대 간격(MAX_SCROLL_GAP)을 넘지 않게 보장한다.(v5.4, 2026-12-31)
 *   (v5.2 이전: 시간 균등 12구간에서 움직임 최소 장면만 골라 완만한 스크롤의 하단이 누락됐다.)
 * - v5.5(2026-12-31, 영상 20137·20145): ⓐ 마지막 32×48 축소를 브라우저 필터에 맡기지 않고 JS 박스 평균으로
 *   만든다(기기·GPU 편차 제거) ⓑ 임계값을 실측 분포의 빈 골로 옮긴다(STILL_MAD 1.8 · 같은 화면 2.2/6.4/0.026)
 *   ⓒ 최대 간격 보장을 "양끝 고정 + 최대 빈틈 탐욕 삽입"으로 바꿔 양끝 침식 버그를 없앤다
 *   ⓓ 스크롤 최소 장수를 홀드보다 먼저 확보한다(비교창 ≥18장).
 * - v5.4(2026-12-31, 영상 20106 '스탯 인식률 저하'): 서명을 33.75배 한 번에 줄이면 Chrome 기본 보간이
 *   단일 빌리니어 탭(에일리어싱)이라 같은 화면이 다른 화면으로 쪼개지고 스크롤 한 칸이 컷 직전까지 부풀었다
 *   → 2배씩 단계 축소(면적 평균)로 32×48 서명을 만든다. 같은 화면 묶기 관대화·중복 홀드 그룹 제거·
 *   스크롤 배분(움직인 표본 수 + 최대 간격 보장)·SHARP_MAD 16.
 * - 고른 프레임은 폭 800px 이하 JPEG로 인코딩하고, 합계가 Vercel 요청 본문 한도 아래가 되도록
 *   품질(0.78 → 0.65 → …)과 장수(26 → …)를 자동으로 낮춘다.
 */

/** 스캔 상한 프레임 수 (긴 영상도 0.4~0.8초 간격을 지킨다 — 48초 영상이면 0.8초 간격) */
export const SCAN_LIMIT = 60;
/** 기본 선택 프레임 수 (서버 MAX_PARSE_IMAGES=26 과 동일) */
export const DEFAULT_MAX_FRAMES = 26;
/** 프레임 base64 문자 합계 기본 상한 (Vercel 4.5MB 본문 안전치) */
export const DEFAULT_TOTAL_CHARS = 4_100_000;
/** 디코드된 바이트 합계 기본 상한 3.5MB */
export const DEFAULT_TOTAL_BYTES = 3_500_000;
/** JPEG 가로 최대 px — 640에서는 하단 작은 글씨가 뭉개져 800으로 올렸다 */
export const MAX_FRAME_WIDTH = 800;
/** 장면 서명 축소 크기 — 16×24에서는 다른 기혼/드론 상세창(이름·수치만 다름)이 같은 화면으로 뭉개졌다 */
const SIG_W = 32;
const SIG_H = 48;
/** 서명을 8×8 블록(4×6=24개)으로 나눠 국소 변화(상세창의 이름·수치·아이콘)를 본다 */
const BLOCK = 8;
/** 새 화면으로 넘어가는 컷: 이웃 샘플 평균절대차가 이 이상이면 새 구간 */
const CUT_MAD = 12;
/**
 * 한 화면 안에서 "정지 상태(홀드)"를 가르는 미세 변화 상한.
 * 2026-12-31 실측(영상 20106): 프로필 팝업의 3D 강아지/전함 애니메이션이 0.43s↔1.30s 에서 1.0~1.5,
 * 스크롤 한 칸은 1.9~3.5 다. 1.2 는 애니메이션 한가운데라 ±0.05초 오차만으로 홀드가 갈라졌다 → 1.8.
 */
const STILL_MAD = 1.8;
/**
 * 다른 홀드를 "같은 화면 재방문"으로 묶는 기준 (전체 평균 / 블록 상위 4개 평균 / 정규화 블록 거리).
 * 실측: 프로필 애니메이션 MAD 0.9~1.3 · cdiff 3.5~5.7, 드론 탭 전환 MAD 3.3~4.5 · cdiff 9.7~11.4,
 * 기혼 팝업 전환 MAD 12~30. 애니메이션과 탭 전환 사이의 빈 골(2.2 / 6.4)에 둔다.
 */
const SAME_SCREEN_GRAY = 2.2;
const SAME_SCREEN_BLOCK = 6.4;
/**
 * 정규화 블록 거리(블록 상위 4개 평균 ÷ 255) 상한 — 같은 화면 묶기를 조금 더 관대하게 (v5.4).
 * 서명이 완전히 매끈하지 않아도 같은 화면(프로필 재방문·기혼 상세 팝업)이 다른 화면으로 쪼개져
 * 26장 예산을 잡아먹지 않게 한다. 다른 상세창(드론 탭 3기 등, cdiff≈9 이상 → 0.036+)은 이 문턱 밖.
 */
const SAME_SCREEN_NORM = 0.026;
/** 스크롤 구간에서 이웃한 선택 프레임 사이의 최대 시간 간격(초) — 이보다 벌어지면 그 사이 행이 누락된다 */
const MAX_SCROLL_GAP = 2.0;
/** 비교창(스크롤) 몫의 하한 — 26장 예산에서 홀드가 많아도 이 아래로 내려가지 않게 한다 */
const MIN_SCROLL_SHOTS = 18;
/** 스크롤 후보 중 흐릿한 과도기 프레임을 거르는 이웃 변화 상한 (v5.4: 8 → 16) */
const SHARP_MAD = 16;
/** 그룹 안에서 추가 프레임을 뽑을 최소 새로움 */
const MIN_NOVELTY = 2;
/**
 * 구간이 "스크롤"인지 판정할 때 쓰는 이웃 변화 문턱 (v5.5).
 * STILL_MAD(1.8)는 홀드 안 애니메이션을 흡수하려고 올린 값이라, 완만한 스크롤(1.5~1.8)을 정지로 세면
 * 스크롤 구간이 홀드 여러 개로 쪼개져 장수 배분이 무너진다(영상 20065: 이동 비율 0.54 < 0.6).
 * 판정용으로는 낮은 문턱(1.2)을 써서 완만한 스크롤을 계속 스크롤로 본다 — 드론 탭 전환처럼 큰 점프 1~2번만
 * 있는 구간은 여전히 0.4 이하라 홀드로 남는다.
 */
const SCROLL_MOVE_MAD = 1.2;
/** 스크롤 구간 판정: 이웃 변화가 SCROLL_MOVE_MAD 를 넘는 표본 비율이 이 이상 */
const SCROLL_MOVE_RATIO = 0.6;
/** 스크롤 구간에서 \"이미 고른 표본과 거의 같은 화면\"으로 보는 거리 — 그런 표본은 장수 배정에서 뒤로 밀린다 */
const DUPLICATE_MAD = 1.2;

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
 * 국소 변화 거리 — 32×48 서명을 8×8 블록 24개로 나눠 블록별 평균절대차의 상위 4개 평균.
 * 전체 평균만 보면 기혼·드론 상세창(레이아웃이 같고 이름·수치·아이콘만 다름)이 거의 같게 보여
 * 다른 상세창끼리 같은 화면으로 묶이던 문제를 잡는다. 테스트용 다른 크기 서명은 전체 평균으로 대신한다.
 */
export function contentDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  if (a.length !== SIG_W * SIG_H || b.length !== SIG_W * SIG_H) return meanAbsDiff(a, b);
  const vals: number[] = [];
  for (let br = 0; br < SIG_H / BLOCK; br++) {
    for (let bc = 0; bc < SIG_W / BLOCK; bc++) {
      let sum = 0;
      for (let r = 0; r < BLOCK; r++) {
        const off = (br * BLOCK + r) * SIG_W + bc * BLOCK;
        for (let c = 0; c < BLOCK; c++) sum += Math.abs(a[off + c] - b[off + c]);
      }
      vals.push(sum / (BLOCK * BLOCK));
    }
  }
  vals.sort((x, y) => y - x);
  const take = Math.min(4, vals.length);
  let top = 0;
  for (let i = 0; i < take; i++) top += vals[i];
  return top / take;
}

interface ScreenState {
  /** 시간 순 샘플 인덱스 */
  samples: number[];
  /** 이어서 스크롤된 구간인지 (아니면 정지 상태 홀드 묶음) */
  scroll: boolean;
  /** 대표 샘플 인덱스 (홀드 안에서 가장 안정된 순간) */
  rep: number;
  /** 스크롤 구간의 누적 이동량 C(샘플별)와 전체 path */
  C?: number[];
  path?: number;
  /** 스크롤 구간에서 실제로 움직인 표본(이웃 변화 > STILL_MAD)의 누적 수(샘플별)와 전체 moves */
  movePos?: number[];
  moves?: number;
}

/**
 * 훑은 샘플에서 실제로 그릴 시각을 고른다. (v5.3)
 *
 * 1) 이웃 샘플 평균절대차 ≥ CUT_MAD 인 곳을 화면 전환(컷)으로 보고 구간을 나눈다.
 * 2) 구간 안에서 연속 미세변화(≤ STILL_MAD)가 끊기지 않으면 스크롤 구간, 아니면 정지 상태(홀드)로
 *    나눈다. 드론 탭처럼 한 구간에서 선택만 바꾸는 화면은 홀드가 여러 개라 드론 3기 패시브를 모두 담는다.
 * 3) 같은 화면을 다시 방문한 구간(기혼 목록↔상세 반복 등)은 평균차·블록 변화로 묶어 한 장만 쓴다.
 *    단, 다른 상세창(기혼 3기, 드론 3기)은 국소 변화가 커서 다른 화면으로 남는다.
 *    겹치는 홀드 그룹은 버려 그 1장을 스크롤 몫으로 돌려준다.
 * 4) 화면마다 대표 1장(가장 안정된 순간)을 고르고, 남는 장수는 스크롤 구간에 "실제로 움직인 표본 수"
 *    비례로 배분해(먼저 최대 간격을 지킬 최소 장수를 보장) 양 끝을 포함한 등간격 위치에서 고른다.
 *    고른 뒤에도 이웃 선택 사이가 MAX_SCROLL_GAP(2.0초)보다 넓으면 그 사이 표본으로 바꿔 넣는다
 *    → 긴 스크롤도 상·중·하가 빠짐없이 들어간다.
 */
export function resolveFrameTimes(samples: ScanSample[], maxFrames: number): number[] {
  const n = samples.length;
  if (!n || maxFrames <= 0) return [];
  const K = Math.min(maxFrames, n);

  const sig = (i: number) => samples[i].sig;
  const dist = (i: number, j: number): number => {
    const a = sig(i);
    const b = sig(j);
    if (!a || !b || !a.length || a.length !== b.length) return 0;
    return meanAbsDiff(a, b);
  };
  const cdiff = (i: number, j: number): number => {
    const a = sig(i);
    const b = sig(j);
    if (!a || !b || !a.length || a.length !== b.length) return 0;
    return contentDiff(a, b);
  };

  /* 1) 컷으로 구간 나누기 */
  const segs: [number, number][] = [];
  let start = 0;
  for (let i = 1; i < n; i++) {
    if (dist(i, i - 1) >= CUT_MAD) {
      segs.push([start, i - 1]);
      start = i;
    }
  }
  segs.push([start, n - 1]);

  /* 2) 구간 → 스크롤 구간 또는 정지 홀드들 */
  const states: ScreenState[] = [];
  for (const [a, b] of segs) {
    // 영상 첫 구간(a === 0)의 첫 샘플은 시작 화면 그대로라 유지한다 (19645처럼 0초부터 속성 비교가 이어지면
    // 맨 위 기본 속성 행이 이 첫 샘플에만 보인다). 그 외 컷 직후 첫 샘플은 화면이 열리는 과도기/페이드인인 경우가 많아
    // 후보에서 뺀다 (구간에 다른 샘플이 있을 때만)
    const a2 = a === 0 ? 0 : b - a + 1 >= 2 ? a + 1 : a;
    const steps: number[] = [];
    for (let i = a2 + 1; i <= b; i++) steps.push(dist(i, i - 1));
    const moving = steps.filter((x) => x > SCROLL_MOVE_MAD).length;
    if (b - a2 + 1 >= 4 && steps.length > 0 && moving / steps.length >= SCROLL_MOVE_RATIO) {
      states.push({ samples: range(a2, b), scroll: true, rep: a2 });
    } else {
      let hold: number[] = [a2];
      for (let i = a2 + 1; i <= b; i++) {
        if (dist(i, i - 1) <= STILL_MAD) hold.push(i);
        else {
          states.push({ samples: hold, scroll: false, rep: hold[0] });
          hold = [i];
        }
      }
      states.push({ samples: hold, scroll: false, rep: hold[0] });
    }
  }

  /* 3) 같은 화면 재방문 묶기 — 전체 평균/블록 상위 4개에 더해 정규화 블록 거리(÷255)까지 본다 */
  const sameScreen = (i: number, j: number): boolean =>
    dist(i, j) <= SAME_SCREEN_GRAY || cdiff(i, j) <= SAME_SCREEN_BLOCK || cdiff(i, j) / 255 <= SAME_SCREEN_NORM;
  const intraMotion = (i: number, members: Set<number>): number => {
    let m = 0;
    if (members.has(i - 1)) m = Math.max(m, dist(i, i - 1));
    if (members.has(i + 1)) m = Math.max(m, dist(i, i + 1));
    return m;
  };
  const groups: ScreenState[] = [];
  for (const s of states) {
    const members = new Set(s.samples);
    let best = s.samples[0];
    let bestM = Number.POSITIVE_INFINITY;
    for (const i of s.samples) {
      const m = intraMotion(i, members);
      if (m < bestM) {
        bestM = m;
        best = i;
      }
    }
    s.rep = best;
    const hit = groups.find((g) => sameScreen(best, g.rep));
    if (hit) {
      hit.samples = [...hit.samples, ...s.samples].sort((x, y) => x - y);
      hit.scroll = hit.scroll || s.scroll;
    } else {
      groups.push({ ...s, samples: [...s.samples] });
    }
  }
  /* 3-bis) 대표가 이미 남긴 화면과 겹치는 홀드 그룹은 버린다 — 같은 화면에 장수를 두 번 쓰지 않고
     그 장수를 extra(스크롤 몫)로 돌려준다. groups.length 가 줄면 extra = K - groups.length 가 그만큼 는다. */
  {
    const kept: ScreenState[] = [];
    for (const g of groups) {
      if (g.scroll) {
        kept.push(g);
        continue;
      }
      const dup = kept.some((h) => !h.scroll && sameScreen(g.rep, h.rep));
      if (!dup) kept.push(g);
    }
    groups.length = 0;
    for (const g of kept) groups.push(g);
  }
  /* 화면 수가 장수보다 많으면 가장 비슷한 화면끼리 합친다 */
  while (groups.length > K) {
    let bi = 0;
    let bj = 1;
    let bd = Number.POSITIVE_INFINITY;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const d = cdiff(groups[i].rep, groups[j].rep);
        if (d < bd) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
    }
    groups[bi].samples = [...groups[bi].samples, ...groups[bj].samples].sort((x, y) => x - y);
    groups[bi].scroll = groups[bi].scroll || groups[bj].scroll;
    groups.splice(bj, 1);
  }

  /* 4) 스크롤 구간 — 장수 배분의 몫은 "실제로 움직인 표본 수"(이웃 변화 > STILL_MAD).
     멈춰 있던(같은 화면이 반복된) 구간에 장수를 낭비하지 않는다. 누적 gray 변화량은 밝은 행이 적은
     구간(어두운 특수 속성 등)에 장수가 덜 가므로 쓰지 않는다. */
  for (const g of groups) {
    if (!g.scroll) continue;
    const m = g.samples;
    const C: number[] = [0];
    const P: number[] = [0];
    for (let q = 1; q < m.length; q++) {
      const d = dist(m[q], m[q - 1]);
      C.push(C[q - 1] + d);
      P.push(P[q - 1] + (d > STILL_MAD ? 1 : 0));
    }
    g.C = C;
    g.movePos = P;
    g.moves = P[P.length - 1];
    g.path = Math.max(0, samples[m[m.length - 1]].at - samples[m[0]].at);
  }

  /* 5) 장수 배분 — 스크롤의 "최대 간격 보장 최소 장수"를 홀드보다 먼저 확보한다.
     예산이 모자라거나 비교창 몫이 하한(18장)보다 얇아지면, 대표가 비슷한 홀드(같은 화면을 두 번 찍은 것)부터
     버려 장수를 회수한다. 다른 화면(드론 3기 탭·기혼 팝업)은 유사도가 커서 뒤에 밀린다. */
  const isScroll = (g: ScreenState) => g.scroll && ((g.moves ?? 0) > 0 || (g.path ?? 0) > 0.5);
  const scrolls = groups.filter(isScroll);
  const holdKeep = new Set<ScreenState>(groups.filter((g) => !g.scroll));
  /**
   * 스크롤 그룹 하나의 "그리기 계획" (v5.5).
   *
   * 양끝 표본을 **고정**한 뒤, 가장 넓은 빈틈의 가운데에 한 장씩 탐욕적으로 채운다.
   * v5.4 의 "최대 간격 보장" 교체 루프는 자리가 없을 때 군더더기를 빼는 규칙이 양끝 표본까지 지워
   * 스크롤 앞머리(3.03~5.62초)·꼬리(29.85~30.72초)를 잃었다(영상 20137: 크리티컬률·회피율·연소 강화·
   * 윙건 크리티컬 데미지 감소 5행이 어떤 프레임에도 안 보임). 양끝을 고정하면 그 손실이 구조적으로 사라진다.
   *
   * 반환값 `order` 는 삽입 순서(가장 넓은 빈틈부터)이고, `required` 는 이웃 간격이 모두
   * MAX_SCROLL_GAP 이하가 되는 데 필요한 장수(2 = 양끝)다. 장수 배분은 이 `required` 를 먼저 확보하고,
   * 남는 예산만 삽입 순서대로 더 넣는다 → 실제 표본 시각으로 계산하므로 격자 오차에도 간격이 보장된다.
   */
  const scrollPlan = (g: ScreenState): { anchors: number[]; order: number[]; required: number } => {
    const m = g.samples;
    const tx = (q: number) => samples[m[q]].at;
    const sharp = (q: number): boolean => {
      const prev = q > 0 ? dist(m[q], m[q - 1]) : 0;
      const next = q + 1 < m.length ? dist(m[q], m[q + 1]) : 0;
      return prev <= SHARP_MAD && next <= SHARP_MAD;
    };
    const Q = new Set<number>([0, m.length - 1]);
    /* 첫 표본이 컷 직후 흐린 과도기면 시작에 가장 가까운 선명한 표본으로 바꾼다 */
    if (!sharp(0)) {
      for (let q = 1; q < Math.min(m.length, 10); q++) {
        if (sharp(q)) {
          Q.delete(0);
          Q.add(q);
          break;
        }
      }
    }
    const novelty = (q: number): number => {
      let nd = Number.POSITIVE_INFINITY;
      for (const c of Q) nd = Math.min(nd, dist(m[q], m[c]));
      return nd;
    };
    const order: number[] = [];
    const anchors = [...Q].sort((a, b) => a - b);
    let required = Q.size;
    let met = false;
    for (let guard = 0; guard < m.length + 4; guard++) {
      const arr = [...Q].sort((a, b) => a - b);
      const gaps: { a: number; b: number; span: number }[] = [];
      for (let i = 0; i + 1 < arr.length; i++) gaps.push({ a: arr[i], b: arr[i + 1], span: tx(arr[i + 1]) - tx(arr[i]) });
      gaps.sort((x, y) => y.span - x.span);
      /* 이웃 간격이 모두 MAX_SCROLL_GAP 이하가 되는 순간이 "최대 간격 보장 최소 장수"다 */
      if (!met && (!gaps.length || gaps[0].span <= MAX_SCROLL_GAP)) {
        required = Q.size;
        met = true;
        break;
      }
      /* 빈틈 가운데에 가까운 표본을, 흐린 과도기보다 선명한 표본을 우선한다.
         이미 고른 표본과 거의 같은 화면(스크롤이 멈춘 동안)은 뒤로 밀어 장수를 아낀다. */
      let cand = -1;
      for (const gap of gaps) {
        const mid = (tx(gap.a) + tx(gap.b)) / 2;
        let best = Number.POSITIVE_INFINITY;
        for (let q = gap.a + 1; q < gap.b; q++) {
          if (Q.has(q)) continue;
          const dup = Math.max(0, DUPLICATE_MAD - novelty(q));
          const score = Math.abs(tx(q) - mid) + (sharp(q) ? 0 : 1000) + dup * 2;
          if (score < best) {
            best = score;
            cand = q;
          }
        }
        if (cand >= 0) break;
      }
      if (cand < 0) break;
      Q.add(cand);
      order.push(cand);
    }
    return { anchors, order, required: Math.max(required, anchors.length) };
  };
  const plans = new Map<ScreenState, { anchors: number[]; order: number[]; required: number }>();
  for (const g of scrolls) plans.set(g, scrollPlan(g));
  const needOf = (g: ScreenState) => plans.get(g)?.required ?? 1;
  const needTotal = () => scrolls.reduce((s, g) => s + needOf(g), 0);
  /* 홀드가 예산을 다 먹어 비교창 몫이 하한(18장)·최대 간격 보장보다 얇아지면,
     "거의 같은 화면"인 홀드(대표 cdiff 작음)부터 버려 장수를 회수한다. 다른 화면(드론 3기 탭·기혼 팝업)은
     유사도가 커서 건드리지 않는다 — 그 화면들을 잃는 쪽이 더 손해다. */
  while (holdKeep.size > 1) {
    const budget = K - holdKeep.size;
    const thin = budget < Math.min(needTotal(), MIN_SCROLL_SHOTS);
    if (!thin) break;
    const kept = Array.from(holdKeep);
    let bi = -1;
    let bj = -1;
    let bd = Number.POSITIVE_INFINITY;
    for (let i = 0; i < kept.length; i++) {
      for (let j = i + 1; j < kept.length; j++) {
        const d = cdiff(kept[i].rep, kept[j].rep);
        if (d < bd) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
    }
    if (bi < 0 || bd > SAME_SCREEN_BLOCK * 1.3) break;
    /* 먼저 나온 화면을 남기고, 뒤에 다시 찍은 화면을 버린다 */
    holdKeep.delete(kept[bj]);
  }

  const chosen: number[] = [];
  const picked: { [key: number]: boolean } = {};
  const add = (i: number) => {
    if (picked[i] === undefined) {
      picked[i] = true;
      chosen.push(i);
    }
  };
  /* 각 스크롤 그룹의 목표 장수 — 긴 구간(비교창)의 최대 간격 보장 장수를 먼저 떼고,
     예산이 남으면 움직인 표본 수 비례로 더한다. */
  const quota = new Map<ScreenState, number>();
  let left = Math.max(0, K - holdKeep.size);
  const byNeed = [...scrolls].sort((a, b) => needOf(b) - needOf(a));
  for (const g of byNeed) {
    const give = Math.min(left, needOf(g));
    quota.set(g, give);
    left -= give;
  }
  if (left > 0 && scrolls.length) {
    const weight = (g: ScreenState) => ((g.moves ?? 0) > 0 ? (g.moves as number) : (g.path ?? 0));
    const total = scrolls.reduce((s, g) => s + weight(g), 0) || 1;
    const raw = scrolls.map((g) => (left * weight(g)) / total);
    let used = 0;
    scrolls.forEach((g, i) => {
      const v = Math.floor(raw[i]);
      quota.set(g, (quota.get(g) ?? 0) + v);
      used += v;
    });
    const order = scrolls.map((g, i) => ({ g, frac: raw[i] - Math.floor(raw[i]) })).sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < left - used && i < order.length; i++) {
      quota.set(order[i].g, (quota.get(order[i].g) ?? 0) + 1);
    }
  }
  const pickScroll = (g: ScreenState): number[] => {
    const m = g.samples;
    const plan = plans.get(g);
    const k = Math.max(1, quota.get(g) ?? 1);
    const Q = new Set<number>(plan?.anchors ?? [0, m.length - 1]);
    const adds = Math.max(0, k - Q.size);
    for (let i = 0; i < adds && plan && i < plan.order.length; i++) Q.add(plan.order[i]);
    const list = [...Q].sort((a, b) => a - b);
    return list.length > k ? list.slice(0, k) : list;
  };

  for (const g of groups) {
    if (!isScroll(g)) {
      if (holdKeep.has(g)) add(g.rep);
      continue;
    }
    const m = g.samples;
    for (const q of pickScroll(g)) add(m[q]);
  }

  /* 6) 그룹 경계 간격 보정 — 화면이 바뀌는 지점에서 선택 사이가 MAX_SCROLL_GAP 보다 벌어졌고
     그 사이에 아직 안 쓴 스크롤 표본이 있으면 메운다(스크롤 그룹 경계 밖 공백 방지). */
  for (let guard = 0; guard < 8 && chosen.length < K; guard++) {
    const arr = chosen.slice().sort((a, b) => a - b);
    let pair: { a: number; b: number } | null = null;
    for (let i = 0; i + 1 < arr.length; i++) {
      if (samples[arr[i + 1]].at - samples[arr[i]].at > MAX_SCROLL_GAP) {
        pair = { a: arr[i], b: arr[i + 1] };
        break;
      }
    }
    if (!pair) break;
    const mid = (samples[pair.a].at + samples[pair.b].at) / 2;
    let cand = -1;
    let best = Number.POSITIVE_INFINITY;
    for (const g of scrolls) {
      for (const i of g.samples) {
        if (picked[i] !== undefined || i <= pair.a || i >= pair.b) continue;
        const d = Math.abs(samples[i].at - mid);
        if (d < best) {
          best = d;
          cand = i;
        }
      }
    }
    if (cand < 0) break;
    add(cand);
  }

  /* 7) 남는 장수가 있으면 그룹 안 새로움이 큰 샘플로 채운다 */
  while (chosen.length < K) {
    let bestI = -1;
    let bestScore = -1;
    for (const g of groups) {
      if (!isScroll(g) && !holdKeep.has(g)) continue;
      const m = g.samples;
      const inChosen = m.filter((i) => picked[i] !== undefined);
      for (const i of m) {
        if (picked[i] !== undefined) continue;
        let nov = Number.POSITIVE_INFINITY;
        for (const c of inChosen) nov = Math.min(nov, dist(i, c));
        if (nov >= MIN_NOVELTY && nov > bestScore) {
          bestScore = nov;
          bestI = i;
        }
      }
    }
    if (bestI < 0) break;
    add(bestI);
  }

  if (!chosen.length) return [samples[0].at];
  chosen.sort((a, b) => a - b);
  return chosen.map((i) => samples[i].at);
}

function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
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

/**
 * 32×48 그레이스케일 서명 — 장면이 바뀌었는지 MAD로 비교한다.
 *
 * 2026-12-31 (v5.5): 마지막 축소를 브라우저에 맡기지 않는다. 2배 단계로만 줄여 135×293 근처까지 만든 뒤
 * (2배 축소는 어느 백엔드든 2×2 박스 평균에 가깝다) getImageData 로 픽셀을 읽어 **JS 에서 칸별 평균**을 낸다
 * → 기기·GPU·리샘플러 필터에 따른 편차가 사라진다.
 * v5.4 는 67×146 → 32×48 마지막 비정수 축소(세로 3.04×)를 imageSmoothingQuality='high' 로 맡겼는데,
 * Android GPU 캔버스는 이 힌트를 무시해 단일 빌리니어 탭(에일리어싱)이 되고, 같은 프로필 화면이
 * 0.43s·1.30s 두 그룹으로 갈라져 26장 중 앞 2장이 모두 프로필이 됐다(영상 20137).
 */
function graySignature(video: HTMLVideoElement): Uint8ClampedArray | null {
  try {
    let src: CanvasImageSource = video;
    let w = video.videoWidth;
    let h = video.videoHeight;
    if (!w || !h) return null;
    // 2배씩만 줄인다. 1080×2340 → 540×1170 → 270×585 → 135×293 (더 줄이면 칸당 픽셀이 4개 미만이 된다)
    while (w / 2 >= SIG_W * 4 && h / 2 >= SIG_H * 4) {
      const nw = Math.round(w / 2);
      const nh = Math.round(h / 2);
      const step = document.createElement("canvas");
      step.width = nw;
      step.height = nh;
      const stepCtx = step.getContext("2d", { willReadFrequently: true });
      if (!stepCtx) return null;
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = "medium";
      stepCtx.drawImage(src, 0, 0, nw, nh);
      src = step;
      w = nw;
      h = nh;
    }
    const mid = document.createElement("canvas");
    mid.width = w;
    mid.height = h;
    const mx = mid.getContext("2d", { willReadFrequently: true });
    if (!mx) return null;
    /* 2배 단계를 한 번도 안 거친 작은 영상도 여기서 캔버스 픽셀을 읽을 수 있게 한 번 그린다 */
    mx.drawImage(src, 0, 0, w, h);
    const { data } = mx.getImageData(0, 0, w, h);
    const sum = new Float64Array(SIG_W * SIG_H);
    const cnt = new Float64Array(SIG_W * SIG_H);
    for (let y = 0; y < h; y++) {
      const gy = Math.min(SIG_H - 1, Math.floor(((y + 0.5) * SIG_H) / h));
      const row = gy * SIG_W;
      for (let x = 0; x < w; x++) {
        const gx = Math.min(SIG_W - 1, Math.floor(((x + 0.5) * SIG_W) / w));
        const p = (y * w + x) * 4;
        sum[row + gx] += (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
        cnt[row + gx]++;
      }
    }
    const out = new Uint8ClampedArray(SIG_W * SIG_H);
    for (let i = 0; i < out.length; i++) out[i] = cnt[i] ? sum[i] / cnt[i] : 0;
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
      emit({ phase: "scan", scanned: i + 1, total: times.length, picked: 0 });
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

    // Vercel 4.5MB 본문 한도 안으로: 품질을 먼저 낮추고(0.78 → 0.65 → 0.62), 그래도 넘치면
    // 예산에 맞는 장수만큼만 양 끝을 살려 균등하게 남긴다(한 번에 8장으로 뚝 떨어뜨리지 않는다).
    for (let guard = 0; guard < 12; guard++) {
      const chars = totalChars(frames);
      const bytes = estimateBytes(chars);
      if (chars <= maxTotalChars && bytes <= maxTotalBytes) break;

      truncated = true;
      if (quality > 0.62) {
        quality = Math.max(0.62, Math.round((quality - 0.13) * 100) / 100);
      } else if (selected.length > 1) {
        const ratio = Math.min(0.9, (maxTotalChars / Math.max(1, chars)) * 0.96);
        const keep = Math.max(1, Math.min(selected.length - 1, Math.floor(selected.length * ratio)));
        selected = evenlyPick(selected, keep);
        if (quality > 0.5) quality = 0.5;
      } else if (quality > 0.4) {
        quality = 0.4;
      } else {
        break;
      }
      frames = selected.map((canvas) => canvas.toDataURL("image/jpeg", quality));
      emit({ phase: "fit", scanned: samples.length, total: times.length, picked: frames.length });
    }

    // 캔버스 메모리 해제 (모바일에서 26장 × 800px도 부담)
    for (const canvas of picked) {
      canvas.width = 0;
      canvas.height = 0;
    }
    return { frames, duration, scanned: samples.length, picked: frames.length, quality, truncated };
  } finally {
    cleanup();
  }
}
