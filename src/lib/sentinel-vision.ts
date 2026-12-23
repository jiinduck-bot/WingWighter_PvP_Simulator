/**
 * 센티넬 패시브 스킬 4칸 '픽셀 판독 보정' (서버 전용, sharp 사용)
 *
 * 센티넬 상세 창의 '속성 보너스' 아래에는 **육각형 패시브 아이콘 3~4개**가 가로로 놓인다.
 * 무료 flash 모델은 이 칸의 등급(육각 테두리 색)과 레벨(배지 숫자)은 잘 읽지만,
 * **같은 그림의 강화/약화 쌍(위 화살표 ↔ 아래 화살표)을 서로 바꿔 읽는다** — 2026-12-17 영상 제보:
 * 실제 ①센티넬 강화 ②센티넬 강화 ③치료 강화 ④치료 약화 였는데 ②를 '센티넬 약화', ④를 '치료 강화'로 적었다.
 *
 * 그래서 서버에서 이미지를 직접 훑어:
 *   1) 한 줄에 등간격으로 놓인 밝은 아이콘 그림 덩어리 4개(3개도 가능)를 찾고,
 *   2) 육각 테두리 색(HSV)으로 등급을 정하고,
 *   3) 아이콘 안 그림을 확인된 계열 템플릿과 대조해 **계열·강화/약화 방향**을 정한다.
 * 레벨(배지 숫자 1~10)은 픽셀로 읽기 어려워 모델 값을 그대로 쓴다.
 *
 * - 기준 템플릿: `src/lib/wf-data/sentinel-passive-templates.json`
 *   **18계열 전종** — 2026-12-17 영상 1000018970 의 '센티넬 패시브 도감'(18계열 × 주황·보라·파랑 3등급 = 54칸)에서
 *   계열마다 3등급 패치를 정렬·평균해 48×48 정규화 템플릿으로 뽑았다(`scripts/gen-sentinel-templates.ts`).
 *   도감 목록은 게임 내부 계열 번호 내림차순(치료 약화 → … → 공격력)이라 18계열이 모두 1:1로 붙는다.
 *   유저 확인 4칸(1000018960: ①센티넬 강화 Blue10 ②센티넬 강화 Orange10 ③치료 강화 Orange10 ④치료 약화 Orange10)은
 *   `npm run verify:vision` 이 픽스처로 계속 검증한다.
 * - 모든 이미지는 폭 600px 로 정규화해 처리한다(프레임·스크린샷 해상도 무관).
 *
 * 2026-12-18 수정 — 전체 화면 스크린샷(945×2048: 아크 라이트 1000019131 등)에서 판독이 통째로 빠지던 원인 3가지:
 *   1) 줄 간격: 전체화면 UI 는 패시브 4칸이 0.12W 안팎으로 붙어 있어(예전 범위 0.15~0.21W 밖)
 *      `findRows` 가 줄을 아예 못 찾았다 → 간격 후보를 0.09~0.22W 로 넓혔다.
 *   2) 템플릿: 도감 스프라이트 칸이 아이콘 정중심이 아니었고(오른쪽+아래 ~5px 치우침)
 *      도감 아이콘이 상세 화면보다 ~1.25배 컸다 → 스프라이트를 정중심으로 다시 잘라 템플릿을 재생성하고,
 *      대조할 때 위치(±8px)·배율(0.74~1.14)을 같이 훑는 거친→고운 정렬 탐색으로 바꿨다.
 *      (배율 고정 0.86~1.1 · 이동 ±2px 때는 NCC 0.3~0.6 → 0.6 문턱에 걸려 전부 탈락)
 *   3) 강화↔약화 쌍은 화살표 방향 차이라 정밀 정렬 후에도 점수차가 0.01~0.03 뿐이다 → 문턱을 0.005 로 맞췄다.
 *      (아이콘이 아닌 줄은 점수 자체가 0.6 미만이라 걸리지 않는다)
 */

import sharp from "sharp";
import templateData from "./wf-data/sentinel-passive-templates.json";
import { findBadge, readBadgeLevel } from "./level-digits";
import type { ParsedHiddenPassive, PassiveGradeName } from "./parse-types";

export const SENTINEL_VISION_WIDTH = 600;
/** 아이콘 육각형 중심의 대략 반지름(폭 대비) — 600px 에서 약 30px */
const HEX_R_FRAC = 0.05;
/** 계열 그림 패치 반지름(폭 대비) — 육각 아이콘 전체를 덮는다(600px 에서 30px, 지름 60px) */
const GLYPH_R_FRAC = (templateData as { glyphRFrac?: number }).glyphRFrac ?? 0.05;
/** 레벨 배지(왼쪽 위 검은 원)를 패치에서 빼는 영역 — 템플릿 생성과 같은 값이어야 한다 */
const BADGE_EX = (templateData as { badgeExclude?: { bx: number; by: number; br: number } }).badgeExclude ?? {
  bx: 0.88,
  by: 0.68,
  br: 0.62,
};
/** 템플릿 패치 한 변 */
const TPL_N = templateData.size;
const TPL_SCALE = templateData.scale;

export interface SentinelLabelDef {
  id: number;
  ko: string;
  en: string;
  art: string;
}

export const SENTINEL_LABELS: SentinelLabelDef[] = templateData.labels;
const LABEL_BY_ID = new Map<number, SentinelLabelDef>(SENTINEL_LABELS.map((l) => [l.id, l]));

let TPL_CACHE: { vec: Float32Array; family: number }[] | null = null;
let MASK_CACHE: Int32Array | null = null;
let SUBMASK_CACHE: Int32Array | null = null;
let SUBSUBMASK_CACHE: Int32Array | null = null;

/**
 * 템플릿 뱅크 — 계열(1~18)마다 예시 패치가 1~2장씩 있다.
 *   · `catalog` : 도감 화면(18계열 × 3등급 평균) — 18계열 전부
 *   · `live`    : 센티넬 상세 화면 4칸(유저 확인값) — 가장 자주 보는 계열의 실화면 기준
 * 같은 계열의 예시 중 **가장 잘 맞는 하나**를 그 계열의 점수로 쓴다(등급·화면 배율 차이 흡수).
 */
function getTemplates(): { vec: Float32Array[]; family: number[]; mask: Int32Array; subMask: Int32Array; subSubMask: Int32Array } {
  if (TPL_CACHE && MASK_CACHE) {
    if (!SUBMASK_CACHE) {
      const sub: number[] = [];
      for (let i = 0; i < MASK_CACHE.length; i += 4) sub.push(MASK_CACHE[i]);
      SUBMASK_CACHE = Int32Array.from(sub);
      const sub2: number[] = [];
      for (let i = 0; i < MASK_CACHE.length; i += 8) sub2.push(MASK_CACHE[i]);
      SUBSUBMASK_CACHE = Int32Array.from(sub2);
    }
    return {
      vec: TPL_CACHE.map((x) => x.vec),
      family: TPL_CACHE.map((x) => x.family),
      mask: MASK_CACHE,
      subMask: SUBMASK_CACHE,
      subSubMask: SUBSUBMASK_CACHE ?? SUBMASK_CACHE,
    };
  }
  const bytes = Buffer.from(templateData.data, "base64");
  const q = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = TPL_N;
  const half = (n - 1) / 2;
  const idx: number[] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const ox = i - half;
      const oy = j - half;
      const rr = Math.sqrt(ox * ox + oy * oy) / half;
      if (rr > 1) continue;
      /* 왼쪽 위 레벨 배지(검은 원 + 숫자)는 그림이 아니다 — 배지가 큰 도감 화면까지 덮도록 넓게 제외 */
      const bx = ox / (n / 2) + BADGE_EX.bx;
      const by = oy / (n / 2) + BADGE_EX.by;
      if (bx * bx + by * by <= BADGE_EX.br * BADGE_EX.br) continue;
      idx.push(j * n + i);
    }
  }
  const mask = Int32Array.from(idx);
  const exemplars = (templateData as { exemplars?: { family: number }[] }).exemplars;
  const count = exemplars?.length ?? SENTINEL_LABELS.length;
  const bank: { vec: Float32Array; family: number }[] = [];
  for (let t = 0; t < count; t++) {
    const f = new Float32Array(n * n);
    const base = t * n * n;
    for (let k = 0; k < n * n; k++) f[k] = q[base + k] / TPL_SCALE;
    bank.push({ vec: f, family: exemplars ? exemplars[t].family : t + 1 });
  }
  TPL_CACHE = bank;
  MASK_CACHE = mask;
  const sub: number[] = [];
  for (let i = 0; i < mask.length; i += 4) sub.push(mask[i]);
  SUBMASK_CACHE = Int32Array.from(sub);
  const sub2: number[] = [];
  for (let i = 0; i < mask.length; i += 8) sub2.push(mask[i]);
  SUBSUBMASK_CACHE = Int32Array.from(sub2);
  return { vec: bank.map((x) => x.vec), family: bank.map((x) => x.family), mask, subMask: SUBMASK_CACHE, subSubMask: SUBSUBMASK_CACHE };
}

export interface SentinelVisionSlot {
  index: number;
  cx: number;
  cy: number;
  grade: PassiveGradeName | null;
  hue: number | null;
  label: string | null;
  templateId: number | null;
  templateScore: number;
  templateMargin: number;
  /** 배지 숫자(1~10) 픽셀 판독 — 확실치 않으면 null */
  level?: number | null;
}

export interface SentinelVisionRow {
  frame: number;
  y: number;
  slots: SentinelVisionSlot[];
  quality: number;
}

export interface VisionImageLike {
  mime: string;
  data: string;
  /** 폭 600px sRGB raw RGB 로 미리 디코드한 결과(드론 판독과 공유) — 있으면 sharp 디코드를 건너뛴다 */
  decoded?: { rgb: Buffer; W: number; H: number } | null | Promise<{ rgb: Buffer; W: number; H: number } | null>;
}

function bilinearGray(gray: Float32Array, W: number, H: number, x: number, y: number): number {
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

function toGray(rgb: Uint8Array | Buffer, W: number, H: number): Float32Array {
  const out = new Float32Array(W * H);
  for (let i = 0, p = 0; i < out.length; i++, p += 3) {
    out[i] = 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
  }
  return out;
}

/** 아이콘 그림(밝은 회백색~금색) 마스크 — 프레임이 어두운 순간(페이드·저휘도 JPEG)에도 잡히게 완만하게 */
function paleMask(rgb: Uint8Array | Buffer, W: number, H: number): Uint8Array {
  const out = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < out.length; i++, p += 3) {
    const r = rgb[p];
    const g = rgb[p + 1];
    const b = rgb[p + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const V = mx / 255;
    const S = mx > 0 ? (mx - mn) / mx : 0;
    if (V > 0.42 && S < 0.55) out[i] = 1;
  }
  return out;
}

interface Blob {
  n: number;
  cx: number;
  cy: number;
  bw: number;
  bh: number;
}

/** 줄 찾기만 따로 — 템플릿 생성·디버깅용 */
export function findSentinelCentersFromRgb(rgb: Uint8Array | Buffer, W: number, H: number): { x: number; y: number }[][] {
  if (W < 240 || H < 240) return [];
  const mask = paleMask(rgb, W, H);
  return findRows(blobs(mask, W, H), W).map((r) => r.centers);
}

/** 계열 그림 패치(z-score) — 템플릿 생성용 */
export function extractGlyphPatch(gray: Float32Array, W: number, H: number, cx: number, cy: number, R?: number): Float32Array {
  const { mask } = getTemplates();
  return extractPatch(gray, W, H, cx, cy, R ?? GLYPH_R_FRAC * W, mask);
}

/** 패치가 채우는 48×48 격자 인덱스(마스크) — 템플릿 파일을 쓸 때 격자로 펼치는 데 필요하다 */
export function glyphTemplateMask(): Int32Array {
  return getTemplates().mask;
}

export function grayOfRgb(rgb: Uint8Array | Buffer, W: number, H: number): Float32Array {
  return toGray(rgb, W, H);
}

export const SENTINEL_GLYPH_R_FRAC = GLYPH_R_FRAC;

/** 밝은 그림 덩어리(connected components) */
function blobs(mask: Uint8Array, W: number, H: number): Blob[] {
  const seen = new Uint8Array(W * H);
  const out: Blob[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      if (!mask[k] || seen[k]) continue;
      const stack = [k];
      seen[k] = 1;
      let n = 0;
      let sx = 0;
      let sy = 0;
      let minx = x;
      let maxx = x;
      let miny = y;
      let maxy = y;
      while (stack.length) {
        const c = stack.pop() as number;
        const cx = c % W;
        const cy = (c - cx) / W;
        n++;
        sx += cx;
        sy += cy;
        if (cx < minx) minx = cx;
        if (cx > maxx) maxx = cx;
        if (cy < miny) miny = cy;
        if (cy > maxy) maxy = cy;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const nk = ny * W + nx;
          if (mask[nk] && !seen[nk]) {
            seen[nk] = 1;
            stack.push(nk);
          }
        }
      }
      if (n > 25) out.push({ n, cx: sx / n, cy: sy / n, bw: maxx - minx + 1, bh: maxy - miny + 1 });
    }
  }
  return out;
}

/**
 * 센티넬 패시브 아이콘 줄 — 같은 y(±0.02W)에서 **등간격 격자**에 3~4칸이 놓인 줄을 찾는다.
 *
 * 아이콘 사이에 다른 밝은 조각(아이콘 그림의 일부가 끊어져 따로 잡히는 등)이 끼어들어
 * '연속된 덩어리'만으로는 줄이 끊긴다. 그래서 간격 후보(0.09~0.22W)마다 격자를 그리고
 * 격자점에 덩어리가 있는 칸 수가 가장 많은 줄을 고른다.
 *
 * 간격 범위를 넓힌 이유(2026-12-18): 전체 화면 스크린샷(945×2048 → 600정규화)에서는
 * 패시브 4칸이 0.12W 안팎 간격(육각끼리 거의 붙음)으로 놓여, 예전 0.15~0.21W 범위에는
 * 걸리지 않아 줄을 아예 찾지 못했다(1000019131 아크 라이트 — 픽셀 보정이 통째로 빠짐).
 */
function findRows(cands: Blob[], W: number): { y: number; centers: { x: number; y: number }[] }[] {
  const rows: { y: number; centers: { x: number; y: number }[] }[] = [];
  /* 그림 덩어리 크기는 아이콘마다 다르다 — 레벨 배지가 붙어 넓게 잡히는 칸도 있어 범위를 넓게 둔다.
     단 레벨 배지(흰 원 + 숫자, 폭 0.02W 안팎)는 그림이 아니므로 작은 덩어리는 버린다. */
  const filtered = cands.filter((b) => b.bw >= 0.02 * W && b.bw <= 0.12 * W && b.bh >= 0.015 * W && b.bh <= 0.1 * W);
  const tol = 0.02 * W;

  /* y 밴드로 나누기 — 예전에는 한 밴드를 쓴 덩어리를 used 로 빼서 다시 안 봤는데,
     재압축(JPEG)된 화면에서는 아이콘 위·아래 조각이 따로 잡혀 가짜 밴드가 먼저 good row 의
     덩어리를 먹어버렸다(→ 진짜 아이콘 중심 줄을 놓침). 이제 모든 시드를 보고,
     줄은 중심 좌표로만 중복 제거한다. 정상 줄인지는 detectSentinelRowsFromRgb 가 대조로 가린다. */
  for (const seed of filtered) {
    const band = filtered.filter((b) => Math.abs(b.cy - seed.cy) < tol).sort((a, b) => a.cx - b.cx);
    if (band.length < 3) continue;

    /* 간격 후보 */
    const gaps = new Set<number>();
    for (let i = 0; i < band.length; i++) {
      for (let j = i + 1; j < band.length; j++) {
        const d = band[j].cx - band[i].cx;
        if (d >= 0.09 * W && d <= 0.22 * W) gaps.add(Math.round(d));
        /* (간격 후보 0.09~0.22W: 상세 팝업 0.18W · 전체화면 스크린샷 0.12W 모두 포함) */
      }
    }
    let best: { centers: { x: number; y: number }[]; y: number; err: number } | null = null;
    for (const g of gaps) {
      for (const start of band) {
        const centers: { x: number; y: number }[] = [];
        let sy = 0;
        let err = 0;
        for (let k = 0; ; k++) {
          const want = start.cx + k * g;
          if (want > W - 0.02 * W) break;
          const hit = band.find((b) => Math.abs(b.cx - want) <= tol && Math.abs(b.cy - start.cy) <= tol);
          if (!hit) break;
          centers.push({ x: want, y: hit.cy });
          sy += hit.cy;
          err += Math.abs(hit.cx - want);
        }
        if (centers.length < 3) continue;
        const score = centers.length * 100 - err / centers.length;
        const bestScore = best ? best.centers.length * 100 - best.err / best.centers.length : -1;
        if (score > bestScore) best = { centers, y: sy / centers.length, err };
      }
    }
    if (!best) continue;
    const key = `${Math.round(best.y)}:${Math.round(best.centers[0].x)}:${best.centers.length}`;
    if (rows.some((r) => `${Math.round(r.y)}:${Math.round(r.centers[0].x)}:${r.centers.length}` === key)) continue;
    rows.push({ y: best.y, centers: best.centers.map((c) => ({ x: c.x, y: c.y })) });
  }
  /* 같은 줄이 y 만 살짝 다른 후보로 여러 번 나오면(±4px) 한 번만 남긴다 */
  const dedup: typeof rows = [];
  for (const r of rows) {
    if (dedup.some((q) => Math.abs(q.y - r.y) < 4 && q.centers.length === r.centers.length && Math.abs(q.centers[0].x - r.centers[0].x) < 6)) continue;
    dedup.push(r);
  }
  return dedup;
}

/** 육각 테두리 색 → 등급 */
function detectGrade(rgb: Uint8Array | Buffer, W: number, H: number, cx: number, cy: number): { grade: PassiveGradeName | null; hue: number | null } {
  const R = HEX_R_FRAC * W;
  const rMin = R * 0.84;
  const rMax = R * 1.16;
  let sx = 0;
  let sy = 0;
  let sw = 0;
  let n = 0;
  for (let y = Math.max(0, Math.floor(cy - rMax)); y <= Math.min(H - 1, Math.ceil(cy + rMax)); y++) {
    for (let x = Math.max(0, Math.floor(cx - rMax)); x <= Math.min(W - 1, Math.ceil(cx + rMax)); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dd = Math.sqrt(dx * dx + dy * dy);
      if (dd < rMin || dd > rMax) continue;
      const p = (y * W + x) * 3;
      const r = rgb[p];
      const g = rgb[p + 1];
      const b = rgb[p + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const V = mx / 255;
      if (V <= 0.22) continue;
      const S = mx > 0 ? (mx - mn) / mx : 0;
      if (S <= 0.28) continue;
      const d = Math.max(mx - mn, 1e-6);
      let h: number;
      if (mx === r) h = (((g - b) / d) % 6) * 60;
      else if (mx === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
      if (h < 0) h += 360;
      const w = S * V;
      const a = (h * Math.PI) / 180;
      sx += Math.cos(a) * w;
      sy += Math.sin(a) * w;
      sw += w;
      n++;
    }
  }
  if (n < 15 || sw <= 1e-6) return { grade: null, hue: null };
  let hue = (Math.atan2(sy, sx) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  let grade: PassiveGradeName | null = null;
  /* 센티넬 패시브는 파랑·보라·주황만 있다(초록 없음) — 초록은 배경/빛 번짐으로 본다 */
  if (hue >= 15 && hue <= 75) grade = "Orange";
  else if (hue >= 105 && hue <= 250) grade = "Blue";
  else if (hue > 250 && hue <= 340) grade = "Purple";
  return { grade, hue: Math.round(hue * 10) / 10 };
}

function extractPatch(gray: Float32Array, W: number, H: number, cx: number, cy: number, R: number, mask: Int32Array): Float32Array {
  const n = TPL_N;
  const half = (n - 1) / 2;
  const scale = (R * 2) / (n - 1);
  const vals = new Float32Array(mask.length);
  let sum = 0;
  let sum2 = 0;
  for (let m = 0; m < mask.length; m++) {
    const k = mask[m];
    const i = k % n;
    const j = (k - i) / n;
    const v = bilinearGray(gray, W, H, cx + (i - half) * scale, cy + (j - half) * scale);
    vals[m] = v;
    sum += v;
    sum2 += v * v;
  }
  const cnt = Math.max(1, mask.length);
  const mean = sum / cnt;
  const sd = Math.sqrt(Math.max(1e-6, sum2 / cnt - mean * mean));
  const z = new Float32Array(mask.length);
  for (let m = 0; m < vals.length; m++) z[m] = (vals[m] - mean) / sd;
  return z;
}

function matchTemplate(
  gray: Float32Array,
  W: number,
  H: number,
  cx: number,
  cy: number,
  R: number,
): { id: number | null; label: string | null; score: number; margin: number; cx: number; cy: number } {
  const { vec, family, mask, subMask, subSubMask } = getTemplates();
  if (!vec.length) return { id: null, label: null, score: 0, margin: 0, cx, cy };

  /* 0) 거친 탐색 — 위치 ±16px(4px 간격) × 배율 0.70~1.20(0.10 간격)을 한꺼번에 훑는다.
        2026-12-22(F4): 19640 센티넬 아이콘(십자+원형 화살표)은 상·하 두 덩어리로 갈려
        findRows 중심이 실제 육각 중심에서 x·y 로 ±11px 어긋난다(후보 y=1001/1024 vs 실제 1012,
        x=126/233/340/447 vs 실제 137/244/351/459). 예전 ±8px 탐색으로는 최적해가 경계에 붙어
        점수 0.46~0.55(<0.6) → 계열 0칸 → 줄 기각(0줄). ±16px 이면 어긋난 후보에서도 실제 중심에 닿는다.
        · 도감(54칸) 템플릿은 상세 화면 아이콘보다 약 1.25배 커서 배율 0.75~0.8에서 맞는다.
        속도를 위해 거친 탐색은 마스크를 1/4 로 걸러(subMask) 계산한다. */
  const coarseOffsets: number[] = [];
  for (let o = -16; o <= 16; o += 4) coarseOffsets.push(o);
  const coarseScales = [0.7, 0.8, 0.9, 1.0, 1.1, 1.2];
  let best = { s: -2, dx: 0, dy: 0, k: 1 };
  const famCoarse = new Map<number, number>();
  for (const dx of coarseOffsets) {
    for (const dy of coarseOffsets) {
      for (const k of coarseScales) {
        /* 거친 탐색은 1/16 마스크(subSubMask, ~94점)로 빠르게 훑고 중간 정밀에서 1/4 마스크로 좁힌다 */
        const z = extractPatch(gray, W, H, cx + dx, cy + dy, R * k, subSubMask);
        for (let t = 0; t < vec.length; t++) {
          const tp = vec[t];
          let s = 0;
          for (let m = 0; m < subSubMask.length; m++) s += z[m] * tp[subSubMask[m]];
          s /= subSubMask.length;
          if (s > best.s) best = { s, dx, dy, k };
          const f = family[t];
          const cur = famCoarse.get(f);
          if (cur === undefined || s > cur) famCoarse.set(f, s);
        }
      }
    }
  }

  /* 0.5) 중간 정밀 — 4px 눈금의 최적점을 1px·배율 0.03 눈금으로 좁힌다(고운 탐색의 기준점) */
  const mid = { s: best.s, dx: best.dx, dy: best.dy, k: best.k };
  for (let ddx = -3; ddx <= 3; ddx++) {
    for (let ddy = -3; ddy <= 3; ddy++) {
      for (const dk of [-0.06, -0.03, 0, 0.03, 0.06]) {
        const k = best.k + dk;
        if (k <= 0.3) continue;
        const z = extractPatch(gray, W, H, cx + best.dx + ddx, cy + best.dy + ddy, R * k, subMask);
        for (let t = 0; t < vec.length; t++) {
          const tp = vec[t];
          let s = 0;
          for (let m = 0; m < subMask.length; m++) s += z[m] * tp[subMask[m]];
          s /= subMask.length;
          if (s > mid.s) {
            mid.s = s;
            mid.dx = best.dx + ddx;
            mid.dy = best.dy + ddy;
            mid.k = k;
          }
          const f = family[t];
          const cur = famCoarse.get(f);
          if (cur === undefined || s > cur) famCoarse.set(f, s);
        }
      }
    }
  }

  /* 1) 고운 탐색 — 중간 최적 주변을 위치 0.5px·배율 0.01 눈금으로 다듬는다.
        강화↔약화 쌍은 화살표 방향만 달라 점수차가 0.01~0.04로 작다 — 이 정밀 정렬이 방향을 가른다.
        거친 상위 4계열의 예시만 대조한다. */
  const shortlist = [...famCoarse.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map((x) => x[0]);
  const shortT: number[] = [];
  for (let t = 0; t < vec.length; t++) if (shortlist.indexOf(family[t]) >= 0) shortT.push(t);
  const fineScales: number[] = [];
  for (let i = -4; i <= 4; i++) fineScales.push(mid.k + i * 0.01);
  const fineShifts = [-1, -0.5, 0, 0.5, 1];
  const famScore = new Map<number, number>();
  let bestFine = { s: -2, dx: 0, dy: 0, k: 1 };
  for (const dx of fineShifts) {
    for (const dy of fineShifts) {
      for (const k of fineScales) {
        if (k <= 0.3) continue;
        const z = extractPatch(gray, W, H, cx + mid.dx + dx, cy + mid.dy + dy, R * k, mask);
        for (const t of shortT) {
          const tp = vec[t];
          let s = 0;
          for (let m = 0; m < mask.length; m++) s += z[m] * tp[mask[m]];
          s /= mask.length;
          if (s > bestFine.s) bestFine = { s, dx, dy, k };
          const f = family[t];
          const cur = famScore.get(f);
          if (cur === undefined || s > cur) famScore.set(f, s);
        }
      }
    }
  }
  let bi = 0;
  let bs = -2;
  let second = -2;
  for (const [f, s] of famScore) {
    if (s > bs) {
      second = bs;
      bs = s;
      bi = f;
    } else if (s > second) {
      second = s;
    }
  }
  const def = LABEL_BY_ID.get(bi) ?? null;
  return {
    id: bi,
    label: def ? def.ko : null,
    score: Math.round(bs * 1000) / 1000,
    margin: Math.round((bs - second) * 1000) / 1000,
    /* 매칭이 찾은 실제 중심 — 어긋난 후보에서도 이 위치로 등급·배지 레벨을 다시 본다 */
    cx: Math.round((cx + mid.dx + bestFine.dx) * 10) / 10,
    cy: Math.round((cy + mid.dy + bestFine.dy) * 10) / 10,
  };
}

/** 한 장의 RGB 에서 센티넬 패시브 아이콘 줄을 찾아 칸별 등급·계열을 낸다(순수 함수 — 테스트용) */
export function detectSentinelRowsFromRgb(rgb: Uint8Array | Buffer, W: number, H: number): Omit<SentinelVisionRow, "frame">[] {
  if (W < 240 || H < 240) return [];
  const gray = toGray(rgb, W, H);
  const mask = paleMask(rgb, W, H);
  const rows = findRows(blobs(mask, W, H), W);
  /* 4칸 후보를 먼저 본다 — 좋은 줄(계열 3칸 이상·품질 0.75 이상)을 찾으면 남은 후보는 건너뛴다(넓힌 탐색의 비용 절감) */
  rows.sort((a, b) => b.centers.length - a.centers.length);
  const out: Omit<SentinelVisionRow, "frame">[] = [];
  for (const r of rows) {
    if (r.centers.length < 3 || r.centers.length > 4) continue;
    /* 한 칸(대개 마지막 칸)의 그림 덩어리가 배지·테두리와 붙어 크기 조건에서 빠지면
       등간격을 외삽해 그 자리도 본다 — 이 칸이 빠지면 모델의 강화/약화 오독이 그대로 남는다. */
    if (r.centers.length === 3) {
      const gap = r.centers[1].x - r.centers[0].x;
      const next = r.centers[2].x + gap;
      if (next < W - 4) r.centers.push({ x: next, y: r.centers[2].y });
    }
    /* 한 줄의 아이콘은 같은 y(가로줄) — 조각 중심이 섞여 한 칸만 y가 몇 px 튀는 경우를
       줄의 중간값 y로 맞춰준다(예: 199,723 처럼 위 조각이 먼저 걸린 칸). */
    const ys = r.centers.map((c) => c.y).sort((a, b) => a - b);
    const midY = ys.length % 2 ? ys[(ys.length - 1) / 2] : (ys[ys.length / 2 - 1] + ys[ys.length / 2]) / 2;
    for (const c of r.centers) c.y = midY;
    const slots: SentinelVisionSlot[] = [];
    let q = 0;
    let labels = 0;
    let grades = 0;
    /* 등급(육각 테두리 색) 판정은 싸다 — 먼저 재고, 3칸 미만이면 대조(비싼 matchTemplate)를 건너뛴다.
       findRows 가 이제 여러 후보 줄을 내놓으므로(재압축 화면의 파편 줄 포함) 이 선별이 필수다. */
    const gradesOf = r.centers.map((c) => detectGrade(rgb, W, H, c.x, c.y));
    for (const g of gradesOf) if (g.grade) grades++;
    if (grades < 3) continue;
    r.centers.forEach((c0, i) => {
      const m = matchTemplate(gray, W, H, c0.x, c0.y, GLYPH_R_FRAC * W);
      /* 2026-12-22(F4): 매칭이 찾은 실제 중심으로 등급·레벨 배지를 다시 본다.
         후보 중심이 ±11px 어긋나 있어도 배지가 잘리지 않아 레벨을 정확히 읽는다. */
      const c = { x: m.cx, y: m.cy };
      const g = detectGrade(rgb, W, H, c.x, c.y);
      /* 18계열 템플릿에서는 계열 간 여유가 줄어든다 — 실화면 예시 점수(0.9 이상)에 맞춰 문턱을 올린다.
         강화↔약화 쌍은 화살표 방향만 달라 점수차(margin)가 0.01~0.03으로 작다
         (2026-12-18 실측: 1000019131 4칸 0.007·0.008·0.122·0.029 / 18960 4칸 0.020·0.030·0.013·0.022).
         반면 다른 계열과의 차이는 0.1 이상이고, 아이콘이 아닌 줄은 점수 자체가 0.6 미만이라
         0.6 + 0.005 로 판정한다. */
      const confident = m.score >= 0.6 && m.margin >= 0.005;
      /* 레벨 배지(육각 왼쪽 위 검은 원) 숫자 — 픽셀로 확실히 읽힐 때만 */
      let level: number | null = null;
      try {
        const b = findBadge(rgb, W, H, c.x, c.y, 0.62 * HEX_R_FRAC * W, "tl");
        const read = readBadgeLevel(rgb, W, H, b.x, b.y, b.r);
        if (read.value !== null && read.value >= 1 && read.value <= 10 && read.score >= 0.8 && read.margin >= 0.2) level = read.value;
      } catch {
        level = null;
      }
      if (g.grade && m.label && confident) {
        labels++;
        q += m.score;
      }
      slots.push({
        index: i,
        cx: c.x,
        cy: c.y,
        grade: g.grade,
        hue: g.hue,
        label: g.grade && m.label && confident ? m.label : null,
        templateId: g.grade && m.label && confident ? m.id : null,
        templateScore: m.score,
        templateMargin: m.margin,
        level,
      });
    });
    /* 등급 3칸 이상 + 계열 2칸 이상이면 센티넬 패시브 줄로 본다 */
    if (grades < 3 || labels < 2) continue;
    const rowOut: Omit<SentinelVisionRow, "frame"> = { y: r.centers[0].y, slots, quality: Math.round((q / Math.max(1, labels)) * 1000) / 1000 };
    if (labels >= 3 && rowOut.quality >= 0.75) return [rowOut];
    out.push(rowOut);
  }
  /* 같은 화면에서 잡힌 여러 후보 줄 중 **계열을 많이 본 줄**, 같으면 품질이 좋은 줄 하나만 남긴다.
     넓힌 탐색(±16px)은 일부 칸만 걸친 어긋난 후보 줄도 통과시키므로(예: 4칸 줄의 오른쪽 3칸만),
     칸 수를 먼저 본다. */
  if (out.length > 1) {
    const score = (r: Omit<SentinelVisionRow, "frame">) => r.slots.filter((s) => s.label).length * 10 + r.quality;
    let bi = 0;
    for (let k = 1; k < out.length; k++) if (score(out[k]) > score(out[bi])) bi = k;
    return [out[bi]];
  }
  return out;
}

/** 프레임 목록에서 센티넬 패시브 줄을 찾는다(같은 구성 중복 제거, 품질 우선) */
export async function analyzeSentinelVision(images: VisionImageLike[]): Promise<SentinelVisionRow[]> {
  const all: SentinelVisionRow[] = [];
  for (let i = 0; i < images.length; i++) {
    let rgb: Buffer;
    let W = 0;
    let H = 0;
    if (images[i].decoded !== undefined) {
      /* 호출부가 공유한 600px RGB 버퍼 — 드론 판독과 같은 디코드를 한 번만 쓴다 */
      const d = await images[i].decoded;
      if (!d) continue;
      rgb = d.rgb;
      W = d.W;
      H = d.H;
    } else {
      try {
        const buf = Buffer.from(images[i].data, "base64");
        if (!buf.length) continue;
        const res = await sharp(buf)
          .resize({ width: SENTINEL_VISION_WIDTH })
          .toColourspace("srgb")
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        rgb = res.data;
        W = res.info.width;
        H = res.info.height;
        if (res.info.channels < 3) continue;
      } catch {
        continue;
      }
    }
    try {
      for (const r of detectSentinelRowsFromRgb(rgb, W, H)) all.push({ ...r, frame: i });
    } catch {
      /* 한 장의 실패가 전체를 막지 않게 */
    }
    /* 이미 충분히 좋은 줄(칸 3개 이상 계열 확정 · 품질 0.75 이상)을 찾으면 남은 장은 건너뛴다 —
       영상 26장이면 한 장당 ~0.8초라 꼭 필요하다. */
    if (all.some((r) => r.slots.filter((s) => s.label).length >= 3 && r.quality >= 0.75)) break;
  }
  const bySig = new Map<string, SentinelVisionRow>();
  for (const r of all) {
    const sig = r.slots.map((s) => `${s.label}|${s.grade}`).join(",");
    const prev = bySig.get(sig);
    if (!prev || r.quality > prev.quality) bySig.set(sig, r);
  }
  return [...bySig.values()].sort((a, b) => a.frame - b.frame);
}

/**
 * 모델이 읽은 센티넬 패시브를 픽셀 판독으로 보정한다.
 *
 * - 칸 순서(왼쪽부터)로 1:1 대응한다 — 센티넬 화면은 한 장에 4칸이 다 보인다.
 * - 픽셀이 계열을 확실히 본 칸은 그 이름으로 덮어쓴다(강화/약화 방향이 뒤집힌 오독 교정).
 * - 등급은 픽셀 값(육각 테두리 색)을 우선하고, 픽셀 실패 시 모델 값.
 * - 레벨은 모델 값을 그대로 쓴다(배지 숫자는 픽셀로 못 읽는다).
 * @returns 실제로 덮어쓴 칸 수
 */
export function applySentinelVision(players: { hidden?: { sentinelPassives?: ParsedHiddenPassive[] } }[], rows: SentinelVisionRow[]): number {
  if (!rows.length) return 0;
  /* 같은 화면에서 두 줄(아이콘 줄 + 배지 줄)이 잡힐 수 있다.
     계열을 많이 본 줄을 앞세우고, 칸별로 **첫 번째로 이름을 준 줄**을 채택해 합친다. */
  const ranked = rows
    .map((r) => ({ r, labels: r.slots.filter((s) => s.label).length }))
    .sort((a, b) => b.labels - a.labels || b.r.quality - a.r.quality)
    .map((x) => x.r);
  const merged: SentinelVisionSlot[] = [];
  const width = Math.max(...ranked.map((r) => r.slots.length));
  for (let i = 0; i < width; i++) {
    let label: string | null = null;
    let grade: PassiveGradeName | null = null;
    let hue: number | null = null;
    let templateId: number | null = null;
    let score = 0;
    let margin = 0;
    let level: number | null = null;
    let cx = 0;
    let cy = 0;
    for (const r of ranked) {
      const s = r.slots[i];
      if (!s) continue;
      if (cx === 0) {
        cx = s.cx;
        cy = s.cy;
      }
      if (!label && s.label) {
        label = s.label;
        templateId = s.templateId;
        score = s.templateScore;
        margin = s.templateMargin;
      }
      if (!grade && s.grade) {
        grade = s.grade;
        hue = s.hue;
      }
      if (level === null && s.level != null) level = s.level;
    }
    if (!label && !grade) continue;
    merged.push({ index: i, cx, cy, grade, hue, label, templateId, templateScore: score, templateMargin: margin, level });
  }
  if (!merged.length) return 0;

  let corrected = 0;
  for (const p of players) {
    const list = p.hidden?.sentinelPassives;
    if (!list || !list.length) continue;
    for (let i = 0; i < Math.min(list.length, merged.length); i++) {
      const slot = merged[i];
      const cur = list[i];
      let touched = false;
      if (slot.label && slot.label !== cur.label) {
        cur.label = slot.label;
        touched = true;
      }
      if (slot.level != null && slot.level !== cur.level) {
        /* 배지 숫자는 픽셀이 더 정확하다 — 다르면 픽셀을 채택 */
        cur.level = slot.level;
        touched = true;
      }
      if (slot.grade && slot.grade !== cur.grade) {
        /* 테두리 색은 픽셀이 더 정확하다 — 다르면 픽셀을 채택 */
        cur.grade = slot.grade;
        touched = true;
      }
      if (touched) corrected++;
    }
  }
  return corrected;
}

/** 센티넬 아이콘 줄만 잘라 확대한 이미지(레벨 배지 확인용) */
export async function cropSentinelRow(images: VisionImageLike[], row: SentinelVisionRow): Promise<{ mime: string; data: string } | null> {
  const img = images[row.frame];
  if (!img) return null;
  try {
    const W = SENTINEL_VISION_WIDTH;
    const base = await sharp(Buffer.from(img.data, "base64"))
      .resize({ width: W })
      .toColourspace("srgb")
      .removeAlpha()
      .png()
      .toBuffer();
    const R = HEX_R_FRAC * W;
    const first = row.slots[0];
    const last = row.slots[row.slots.length - 1];
    const left = Math.max(0, Math.round(first.cx - 1.4 * R));
    const right = Math.min(W - 1, Math.round(last.cx + 1.4 * R));
    const top = Math.max(0, Math.round(first.cy - 1.5 * R));
    const bottom = Math.round(first.cy + 1.5 * R);
    const cropW = Math.max(40, right - left);
    const cropH = Math.max(40, bottom - top);
    const buf = await sharp(base)
      .extract({ left, top, width: cropW, height: cropH })
      .resize({ width: Math.min(1400, cropW * 4), kernel: "lanczos3" })
      .jpeg({ quality: 92 })
      .toBuffer();
    return { mime: "image/jpeg", data: buf.toString("base64") };
  } catch {
    return null;
  }
}
