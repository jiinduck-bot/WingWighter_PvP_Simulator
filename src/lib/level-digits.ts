/**
 * 레벨 뱃지 숫자 픽셀 판독 (서버 전용, sharp 사용)
 *
 * 게임의 패시브 아이콘에는 왼쪽 위(센티넬 육각형) 또는 왼쪽 아래(드론 원형)에
 * **검은 원 안의 흰 숫자**가 붙는다 — 드론 1~7, 센티넬 1~10.
 * 무료 flash 모델은 이 숫자를 대체로 잘 읽지만 가끔 0/null 로 비우거나 자리수를 놓친다.
 * 그래서 서버에서 뱃지 원을 직접 찾아 안쪽 흰 픽셀을 잘라 숫자 글리프로 나누고,
 * 미리 뽑아 둔 숫자 템플릿(`wf-data/level-digits.json`)과 대조한다.
 *
 * 글리프 패치(16×24)는 **높이 기준으로 정규화**한다 — 글자 높이를 24행에 맞추고 폭은 높이 비율(16/24)로
 * 고정한다. 글자마다 bbox 폭에 맞춰 늘리면 '1'처럼 좁은 숫자가 납작하게 퍼져 템플릿과 어긋나기 때문이다.
 *
 * - 템플릿: 2026-12-17 유저 확인값이 있는 드론 패시브 5칸(레벨 **1~7**) + 센티넬 '10'(0·1)에서 뽑았다.
 *   `scripts/gen-level-digits.ts` 가 만들고, 없는 숫자(8·9)는 **억지로 비슷한 것에 붙이지 않고 null** 을 돌려준다
 *   (그때는 모델이 읽은 값을 그대로 쓴다 — 확실할 때만 덮어쓰는 원칙).
 * - 줄·아이콘 판독은 폭 600px 정규화 이미지에서, 레벨 숫자는 **원본에 가까운 해상도**에서 읽는다(글리프가 작아서).
 */

import digitData from "./wf-data/level-digits.json";

const DW = digitData.w;
const DH = digitData.h;
const DSCALE = digitData.scale;

interface DigitTpl {
  v: Float32Array;
}

let TP_CACHE: Map<string, DigitTpl> | null = null;

function templates(): Map<string, DigitTpl> {
  if (TP_CACHE) return TP_CACHE;
  const m = new Map<string, DigitTpl>();
  for (const [key, hex] of Object.entries(digitData.digits as Record<string, string>)) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    const q = new Int8Array(bytes.buffer);
    const v = new Float32Array(DW * DH);
    let mu = 0;
    for (let i = 0; i < v.length; i++) {
      v[i] = q[i] / DSCALE;
      mu += v[i];
    }
    mu /= v.length;
    let n2 = 0;
    for (let i = 0; i < v.length; i++) {
      v[i] -= mu;
      n2 += v[i] * v[i];
    }
    const nrm = Math.sqrt(Math.max(1e-9, n2));
    for (let i = 0; i < v.length; i++) v[i] /= nrm;
    m.set(key, { v });
  }
  TP_CACHE = m;
  return m;
}

function bilinear(gray: Float32Array, W: number, H: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > W - 1 || y > H - 1) return 0;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(W - 1, x0 + 1);
  const y1 = Math.min(H - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const a = gray[y0 * W + x0];
  const b = gray[y0 * W + x1];
  const c = gray[y1 * W + x0];
  const d = gray[y1 * W + x1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

export interface BadgeRead {
  value: number | null;
  digits: string;
  score: number;
  margin: number;
}

/**
 * 글리프 bbox → 16×24 패치.
 * 높이를 24행에 맞추고 폭은 `height × (16/24)` 로 고정해 bbox 중심에 놓는다(좌우 배경은 그대로 둔다).
 * '1' 처럼 좁은 숫자도 다른 숫자와 같은 비율로 들어와 템플릿과 비교된다.
 */
function glyphPatch(gray: Float32Array, W: number, H: number, minX: number, maxX: number, minY: number, maxY: number): number[] {
  const h = maxY - minY + 1;
  const span = Math.max(maxX - minX + 1, (h * DW) / DH);
  const cx = (minX + maxX + 1) / 2;
  const left = cx - span / 2;
  const top = minY;
  const v = new Float32Array(DW * DH);
  for (let j = 0; j < DH; j++) {
    for (let i = 0; i < DW; i++) {
      const sx = left + ((i + 0.5) / DW) * span;
      const sy = top + ((j + 0.5) / DH) * h;
      v[j * DW + i] = bilinear(gray, W, H, sx, sy);
    }
  }
  return Array.from(v);
}

/** 뱃지 안쪽 흰 픽셀을 숫자 글리프로 나눈다 */
function segmentDigits(gray: Float32Array, W: number, H: number, mask: Uint8Array, box: { x0: number; y0: number; x1: number; y1: number }): number[][] {
  const { x0, y0, x1, y1 } = box;
  let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      if (!mask[y * W + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0 || maxY - minY + 1 < 5) return [];
  const colHas: number[] = [];
  for (let x = minX; x <= maxX; x++) {
    let c = 0;
    for (let y = minY; y <= maxY; y++) if (mask[y * W + x]) c++;
    colHas.push(c);
  }
  const runs: [number, number][] = [];
  let cur: [number, number] | null = null;
  colHas.forEach((c, i) => {
    if (c > 0) {
      if (cur) cur[1] = minX + i;
      else cur = [minX + i, minX + i];
    } else if (cur) {
      runs.push(cur);
      cur = null;
    }
  });
  if (cur) runs.push(cur);
  const glued: [number, number][] = [];
  for (const r of runs) {
    if (glued.length && r[1] - r[0] + 1 < 2) glued[glued.length - 1][1] = r[1];
    else glued.push([r[0], r[1]]);
  }
  const segs: number[][] = [];
  for (const [a, b] of glued) {
    const w = b - a + 1;
    const h = maxY - minY + 1;
    if (w < 1 || h < 5) continue;
    segs.push(glyphPatch(gray, W, H, a, b, minY, maxY));
  }
  return segs;
}

/** RGB → 밝기(호출부가 여러 칸을 읽을 때 한 번만 만들어 넘길 수 있다) */
export function toGrayBuffer(rgb: Uint8Array | Buffer, W: number, H: number): Float32Array {
  const gray = new Float32Array(W * H);
  for (let i = 0, p = 0; i < gray.length; i++, p += 3) gray[i] = 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
  return gray;
}

/**
 * 뱃지 원 안의 숫자 글리프를 16×24 정규화(평균 0·단위벡터) 패치로 돌려준다.
 * 템플릿 은행(`level-digits.json`)을 만드는 쪽과 읽는 쪽이 **같은 전처리**를 쓰도록 분리했다.
 * @param cx,cy 뱃지 원의 중심, r 반지름(px)
 */
export function extractBadgeGlyphs(
  rgb: Uint8Array | Buffer,
  W: number,
  H: number,
  cx: number,
  cy: number,
  r: number,
  grayIn?: Float32Array,
): Float32Array[] {
  const gray = grayIn ?? toGrayBuffer(rgb, W, H);
  /* 뱃지 안쪽만: 원 중심에서 0.72r 이내이면서 밝은(흰 숫자) 픽셀 */
  const mask = new Uint8Array(W * H);
  const R = Math.max(4, Math.round(r * 0.72));
  for (let y = Math.max(0, Math.round(cy) - R); y <= Math.min(H - 1, Math.round(cy) + R); y++) {
    for (let x = Math.max(0, Math.round(cx) - R); x <= Math.min(W - 1, Math.round(cx) + R); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > R * R) continue;
      const p = (y * W + x) * 3;
      const mx = Math.max(rgb[p], rgb[p + 1], rgb[p + 2]);
      const mn = Math.min(rgb[p], rgb[p + 1], rgb[p + 2]);
      const V = mx / 255;
      const S = mx > 0 ? (mx - mn) / mx : 0;
      if (V > 0.72 && S < 0.45) mask[y * W + x] = 1;
    }
  }
  const segs = segmentDigits(gray, W, H, mask, { x0: Math.round(cx) - R, y0: Math.round(cy) - R, x1: Math.round(cx) + R, y1: Math.round(cy) + R });
  const out: Float32Array[] = [];
  for (const seg of segs) {
    const v = new Float32Array(seg);
    let mu = 0;
    for (const x of v) mu += x;
    mu /= v.length;
    let n2 = 0;
    for (let i = 0; i < v.length; i++) {
      v[i] -= mu;
      n2 += v[i] * v[i];
    }
    const nrm = Math.sqrt(Math.max(1e-9, n2));
    for (let i = 0; i < v.length; i++) v[i] /= nrm;
    out.push(v);
  }
  return out;
}

/** 정규화 글리프 → JSON 저장용 hex(int8, scale 배수) */
export function glyphToHex(v: Float32Array): string {
  let hex = "";
  for (let i = 0; i < v.length; i++) {
    const q = Math.max(-127, Math.min(127, Math.round(v[i] * DSCALE)));
    hex += (q >= 0 ? q : q + 256).toString(16).padStart(2, "0");
  }
  return hex;
}

/** 뱃지 영역의 레벨 숫자를 읽는다.
 * @param cx,cy 뱃지 원의 중심, r 반지름(px)
 */
export function readBadgeLevel(
  rgb: Uint8Array | Buffer,
  W: number,
  H: number,
  cx: number,
  cy: number,
  r: number,
  grayIn?: Float32Array,
): BadgeRead {
  const glyphs = extractBadgeGlyphs(rgb, W, H, cx, cy, r, grayIn);
  if (!glyphs.length || glyphs.length > 2) return { value: null, digits: "", score: 0, margin: 0 };
  const tpl = templates();
  let text = "";
  let minScore = 2;
  let minMargin = 2;
  for (const v of glyphs) {
    let bestKey = "";
    let bs = -2;
    let second = -2;
    for (const [key, t] of tpl) {
      let s = 0;
      for (let i = 0; i < v.length; i++) s += v[i] * t.v[i];
      if (s > bs) {
        second = bs;
        bs = s;
        bestKey = key;
      } else if (s > second) second = s;
    }
    if (!bestKey) return { value: null, digits: "", score: 0, margin: 0 };
    text += bestKey;
    minScore = Math.min(minScore, bs);
    minMargin = Math.min(minMargin, bs - second);
  }
  const value = Number(text);
  return {
    value: Number.isFinite(value) ? value : null,
    digits: text,
    score: Math.round(minScore * 1000) / 1000,
    margin: Math.round(minMargin * 1000) / 1000,
  };
}

/** 진단용: 한 글리프에 대한 모든 숫자 점수 */
export function scoreGlyph(v: Float32Array): { key: string; score: number }[] {
  const out: { key: string; score: number }[] = [];
  for (const [key, t] of templates()) {
    let s = 0;
    for (let i = 0; i < v.length; i++) s += v[i] * t.v[i];
    out.push({ key, score: Math.round(s * 1000) / 1000 });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** 뱃지 원을 아이콘 중심 기준 오프셋으로 찾는다 — 어두운 원 + 밝은 중심 */
export function findBadge(
  rgb: Uint8Array | Buffer,
  W: number,
  H: number,
  cx: number,
  cy: number,
  rGuess: number,
  quadrant: "tl" | "bl",
): { x: number; y: number; r: number } {
  const step = Math.max(1, Math.round(rGuess * 0.15));
  let best = { x: cx, y: cy, r: rGuess, s: -1 };
  for (let dx = -Math.round(rGuess * 2.2); dx <= Math.round(rGuess * 0.4); dx += step) {
    for (let dy = quadrant === "tl" ? -Math.round(rGuess * 1.8) : Math.round(rGuess * 0.1); dy <= (quadrant === "tl" ? -Math.round(rGuess * 0.2) : Math.round(rGuess * 1.9)); dy += step) {
      const px = cx + dx;
      const py = cy + dy;
      if (px - rGuess < 1 || py - rGuess < 1 || px + rGuess > W - 1 || py + rGuess > H - 1) continue;
      /* 중심은 밝고(숫자) 테두리는 어두운 원 */
      let inMax = 0;
      const inR = Math.max(2, Math.round(rGuess * 0.55));
      for (let y = Math.round(py) - inR; y <= Math.round(py) + inR; y++) {
        for (let x = Math.round(px) - inR; x <= Math.round(px) + inR; x++) {
          if ((x - px) * (x - px) + (y - py) * (y - py) > inR * inR) continue;
          const p = (y * W + x) * 3;
          const v = Math.max(rgb[p], rgb[p + 1], rgb[p + 2]);
          if (v > inMax) inMax = v;
        }
      }
      let ringSum = 0;
      let ringN = 0;
      for (let a = 0; a < 24; a++) {
        const t = (Math.PI * 2 * a) / 24;
        const x = Math.round(px + Math.cos(t) * rGuess * 0.9);
        const y = Math.round(py + Math.sin(t) * rGuess * 0.9);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const p = (y * W + x) * 3;
        ringSum += Math.max(rgb[p], rgb[p + 1], rgb[p + 2]);
        ringN++;
      }
      if (!ringN) continue;
      const ringAvg = ringSum / ringN;
      const s = inMax - ringAvg * 0.6;
      if (s > best.s) best = { x: px, y: py, r: rGuess, s };
    }
  }
  return { x: best.x, y: best.y, r: best.r };
}
