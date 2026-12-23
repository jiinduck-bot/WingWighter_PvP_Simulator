/**
 * 드론 패시브 5칸 '픽셀 판독 보정' (서버 전용, sharp 사용)
 *
 * 프롬프트만으로는 드론 패시브 아이콘 계열과 등급 고리 색을 자주 오인식한다.
 * (2026-12-17 유저 제보: 화로자리 5칸 중 이름 4칸·등급 4칸이 실제와 달랐다.)
 * 그래서 서버에서 이미지를 직접 훑어:
 *   1) 아이콘 5개가 가로로 등간격으로 놓인 '드론 패시브 줄'을 찾고,
 *   2) 각 아이콘의 원형 테두리 고리 픽셀(HSV)의 색상을 계산해 등급을 내고,
 *   3) 아이콘 안 그림을 23종 기준 템플릿(2026-12-17 도감·툴팁 확정)과 대조해 계열 이름을 정하고,
 *   4) 원본 해상도에서 아이콘 왼쪽 아래 검은 배지 원의 숫자(레벨 1~7)를 읽는다.
 * 그리고 모델이 읽은 드론 패시브를 이 결과로 덮어쓴다(레벨은 픽셀이 확실히 읽은 칸이 우선, 아니면 모델 값).
 *
 * - 기준 템플릿: `src/lib/wf-data/passive-templates.json`
 *   (downloads/wf_1215_passives_4fps/f_060.jpg 23칸 표 에서 48×48 정규화 패치로 추출,
 *    downloads/wf_drone_23_passives.csv 의 2026-12-17 툴팁 확정 순번 그대로)
 * - 모든 이미지는 폭 600px 로 정규화해 처리한다(프레임·스크린샷 해상도 무관).
 * - Vercel 서버리스(Node)에서 동작. 이미지당 수십~수백 ms, 26장 상한.
 */

import sharp from "sharp";
import templateData from "./wf-data/passive-templates.json";
import { readBadgeLevel, toGrayBuffer } from "./level-digits";
import type { ParsedHiddenDrone, ParsedHiddenPassive, PassiveGradeName } from "./parse-types";

export const VISION_WIDTH = 600;
/** 고리 중심 반지름 — 폭 대비(참조 스크린샷 945px에서 50px, 590px 프레임에서 31.5px 실측) */
const RING_R_FRAC = 0.0532;
/**
 * 레벨 배지(아이콘 왼쪽 아래 검은 원) — 고리 반지름 R 기준 실측값.
 * 945px 스크린샷: 배지 중심 (-36.5px, +37px) = (-0.69R, +0.70R), 반지름 15px = 0.283R.
 */
const BADGE_OFF_X = 0.69;
const BADGE_OFF_Y = 0.7;
const BADGE_R_FRAC = 0.283;
/** 레벨 숫자를 읽는 해상도 상한 — 600px 로 줄이면 숫자가 5×9px 라 원본을 쓴다 */
const LEVEL_MAX_WIDTH = 1200;
/** 픽셀 레벨을 채택하는 문턱(오독으로 성급을 흔들지 않게 보수적으로) */
const LEVEL_MIN_SCORE = 0.85;
const LEVEL_MIN_MARGIN = 0.25;
/** 템플릿 패치 한 변 */
const TPL_N = templateData.size;
/** 템플릿 인코딩 스케일(정규화 값 × 50 → int8) */
const TPL_SCALE = templateData.scale;
/** 아이콘 안쪽(고리 안)을 자를 비율 */
const INNER_FRAC = 0.83;

export interface PassiveLabelDef {
  id: number;
  ko: string;
  en: string;
  art: string;
}

export const PASSIVE_LABELS: PassiveLabelDef[] = templateData.labels;
const LABEL_BY_ID = new Map<number, PassiveLabelDef>(PASSIVE_LABELS.map((l) => [l.id, l]));

let TPL_CACHE: Float32Array[] | null = null;
let MASK_CACHE: Int32Array | null = null;

/** 템플릿 23개(행 순서 = id 1..23)와 공통 마스크(패치 안쪽 인덱스) */
function getTemplates(): { tpl: Float32Array[]; mask: Int32Array } {
  if (TPL_CACHE && MASK_CACHE) return { tpl: TPL_CACHE, mask: MASK_CACHE };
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
      const bx = ox / (n / 2) + 0.56;
      const by = oy / (n / 2) - 0.56;
      if (bx * bx + by * by <= 0.3 * 0.3) continue; // 왼쪽 아래 레벨 배지 제외
      idx.push(j * n + i);
    }
  }
  const mask = Int32Array.from(idx);
  const tpl = PASSIVE_LABELS.map((_, t) => {
    const f = new Float32Array(n * n);
    const base = t * n * n;
    for (let k = 0; k < n * n; k++) f[k] = q[base + k] / TPL_SCALE;
    return f;
  });
  TPL_CACHE = tpl;
  MASK_CACHE = mask;
  return { tpl, mask };
}

export interface DroneVisionSlot {
  index: number;
  cx: number;
  cy: number;
  /** 고리 색상으로 정한 등급 */
  grade: PassiveGradeName | null;
  /** 가중 원형 평균 색상(Hue, 0~360°) */
  hue: number | null;
  /** 23종 템플릿 매칭 계열 이름(한국어) */
  label: string | null;
  templateId: number | null;
  templateScore: number;
  templateMargin: number;
  level: number | null;
}

export interface DroneVisionRow {
  frame: number;
  y: number;
  slots: DroneVisionSlot[];
  quality: number;
}

export interface VisionImage {
  mime: string;
  data: string;
  /** 폭 600px sRGB raw RGB 로 미리 디코드한 결과(센티넬 판독과 공유) — 있으면 sharp 디코드를 건너뛴다 */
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

/** RGB 버퍼 → 밝기 Float32 */
function toGray(rgb: Uint8Array | Buffer, W: number, H: number): Float32Array {
  const out = new Float32Array(W * H);
  for (let i = 0, p = 0; i < out.length; i++, p += 3) {
    out[i] = 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
  }
  return out;
}

/** 고리 색상·채도 마스크: S>0.35 && V>0.33 (어두운 청록 배경·흰 그림 제외) */
function colorfulMask(rgb: Uint8Array | Buffer, W: number, H: number): Uint8Array {
  const out = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < out.length; i++, p += 3) {
    const r = rgb[p];
    const g = rgb[p + 1];
    const b = rgb[p + 2];
    const mx = Math.max(r, g, b);
    if (mx < 84) continue; // V>0.33
    const mn = Math.min(r, g, b);
    const s = mx > 0 ? (mx - mn) / mx : 0;
    if (s > 0.35) out[i] = 1;
  }
  return out;
}

/** 각도 48개 · 반지름 3개 오프셋 */
function ringOffsets(r0: number): { dx: Float32Array; dy: Float32Array }[] {
  const A = 48;
  const out: { dx: Float32Array; dy: Float32Array }[] = [];
  for (const dr of [-0.002 * VISION_WIDTH, 0, 0.002 * VISION_WIDTH]) {
    const dx = new Float32Array(A);
    const dy = new Float32Array(A);
    for (let i = 0; i < A; i++) {
      const a = (Math.PI * 2 * i) / A;
      dx[i] = Math.cos(a) * (r0 + dr);
      dy[i] = Math.sin(a) * (r0 + dr);
    }
    out.push({ dx, dy });
  }
  return out;
}

/** 원 하나의 고리 점수: 반지름 r0±0.002W 각각에서 48점 마스크 평균의 최댓값 */
function ringScoreAt(mask: Uint8Array, W: number, H: number, cx: number, cy: number, offs: { dx: Float32Array; dy: Float32Array }[]): number {
  let best = 0;
  for (const o of offs) {
    let hit = 0;
    for (let k = 0; k < o.dx.length; k++) {
      const x = Math.round(cx + o.dx[k]);
      const y = Math.round(cy + o.dy[k]);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      hit += mask[y * W + x];
    }
    const s = hit / o.dx.length;
    if (s > best) best = s;
  }
  return best;
}

interface Candidate {
  x: number;
  y: number;
  score: number;
  /** 고리 반지름(px) */
  r?: number;
}

/**
 * 고리 반지름 후보 (폭 대비).
 * 기본값은 590px 영상 프레임·945px 스크린샷에서 확인한 0.0532이고,
 * 캡처 배율이 다르거나(작은 폰 미리보기·확대 화면) 상하 레터박스가 끼면 같은 화면도 비율이 달라진다.
 * 그래서 기본값에서 5칸 줄을 못 찾으면 다른 반지름으로 한 번 더 훑는다.
 */
const RING_R_CANDIDATES = [RING_R_FRAC, 0.045, 0.04, 0.062, 0.07, 0.033, 0.078];

function findRingPeaks(mask: Uint8Array, W: number, H: number, rFrac: number = RING_R_FRAC): Candidate[] {
  const r0 = rFrac * W;
  const offs = ringOffsets(r0);
  const step = 2;
  const lenX = Math.floor(W / step) + 1;
  const yStart = Math.floor(H * 0.22);
  const lenY = Math.floor((H - yStart) / step) + 1;
  const scores = new Float32Array(lenX * lenY);
  const A = offs[0].dx.length;
  const xs: number[] = [];
  for (let xi = 0; xi < lenX; xi++) xs.push(xi * step);

  for (let yi = 0; yi < lenY; yi++) {
    const y = yStart + yi * step;
    for (const o of offs) {
      /* 각 x 후보에 대해 48점 합 */
      for (let xi = 0; xi < lenX; xi++) {
        const x = xs[xi];
        let hit = 0;
        for (let k = 0; k < A; k++) {
          const sx = Math.round(x + o.dx[k]);
          const sy = Math.round(y + o.dy[k]);
          if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
          hit += mask[sy * W + sx];
        }
        const s = hit / A;
        const cur = scores[yi * lenX + xi];
        if (s > cur) scores[yi * lenX + xi] = s;
      }
    }
  }

  const cands: Candidate[] = [];
  for (let yi = 0; yi < lenY; yi++) {
    for (let xi = 0; xi < lenX; xi++) {
      const s = scores[yi * lenX + xi];
      if (s >= 0.5) cands.push({ x: xs[xi], y: yStart + yi * step, score: s, r: r0 });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const picked: Candidate[] = [];
  const sep = 0.105 * W;
  for (const c of cands) {
    let ok = true;
    for (const p of picked) {
      if (Math.abs(c.x - p.x) <= sep && Math.abs(c.y - p.y) <= sep) {
        ok = false;
        break;
      }
    }
    if (ok) picked.push(c);
  }
  return picked;
}

interface RowCandidate {
  y: number;
  xs: number[];
  centers: { x: number; y: number }[];
  score: number;
  /** 고리 반지름(px) */
  r: number;
  /** 실제로 고리가 확인된 칸 수 */
  hits: number;
}

/**
 * 같은 y 줄에서 5칸 등간격 고리 줄을 찾는다.
 *
 * 5개 고리가 모두 잡히면 그대로 쓰고, 한두 칸이 임계값 아래로 떨어져 4개·3개만 잡혀도
 * 등간격 가정으로 빠진 자리를 채워 **5칸 줄로 복원**한다. (한 칸 때문에 줄 전체를 버리지 않는다)
 */
function findRowCandidates(picked: Candidate[], mask: Uint8Array, W: number, H: number): RowCandidate[] {
  const rows: RowCandidate[] = [];
  const seen: string[] = [];
  for (const c of picked) {
    const same = picked.filter((p) => Math.abs(p.y - c.y) < 0.03 * W).sort((a, b) => a.x - b.x);
    const r0 = c.r ?? RING_R_FRAC * W;
    const offs = ringOffsets(r0);
    /* 5개 연속 창과, 4개·3개 창(빠진 칸 복원)을 모두 시도한다 */
    const windows: Candidate[][] = [];
    for (let i = 0; i + 4 < same.length; i++) windows.push(same.slice(i, i + 5));
    for (let i = 0; i + 3 < same.length; i++) windows.push(same.slice(i, i + 4));
    for (let i = 0; i + 2 < same.length; i++) windows.push(same.slice(i, i + 3));
    for (const win of windows) {
      const xs = win.map((p) => p.x);
      const gaps: number[] = [];
      for (let k = 0; k < xs.length - 1; k++) gaps.push(xs[k + 1] - xs[k]);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      if (mean < 0.13 * W || mean > 0.17 * W) continue;
      if (gaps.some((v) => Math.abs(v - mean) > 0.03 * W)) continue;
      /* 등간격 가정으로 5칸 위치를 만든다(창의 첫 칸을 0번으로 두고, 앞쪽 빈칸은 당겨서 채움) */
      let xs5: number[] = [];
      if (win.length === 5) {
        xs5 = xs.slice();
      } else {
        xs5 = xs.slice();
        while (xs5.length < 5) xs5.push(xs5[xs5.length - 1] + mean);
      }
      if (Math.abs((xs5[0] + xs5[4]) / 2 - W / 2) > 0.12 * W) continue;
      const key = `${Math.round(c.y)}:${Math.round(xs5[0])}:${Math.round(mean)}`;
      if (seen.includes(key)) continue;
      /* 중심을 ±4px 안에서 고리 점수가 가장 높은 위치로 보정 */
      const centers: { x: number; y: number }[] = [];
      let q = 0;
      let hits = 0;
      for (const x of xs5) {
        let best = { x, y: c.y, s: -1 };
        for (let oy = -4; oy <= 4; oy++) {
          for (let ox = -4; ox <= 4; ox++) {
            const s = ringScoreAt(mask, W, H, x + ox, c.y + oy, offs);
            if (s > best.s) best = { x: x + ox, y: c.y + oy, s };
          }
        }
        centers.push({ x: best.x, y: best.y });
        q += best.s;
        if (best.s >= 0.5) hits++;
      }
      /* 고리가 확인된 칸이 3개 미만이면 줄로 보지 않는다 */
      if (hits < 3) continue;
      seen.push(key);
      rows.push({ y: c.y, xs: xs5, centers, score: q / 5, r: r0, hits });
    }
  }
  return rows;
}

/** 고리 픽셀(HSV)로 등급 판정 — radius 는 그 줄의 고리 반지름(px) */
function detectGrade(
  rgb: Uint8Array | Buffer,
  W: number,
  H: number,
  cx: number,
  cy: number,
  radius: number = RING_R_FRAC * W,
): { grade: PassiveGradeName | null; hue: number | null; pixels: number } {
  const rad = radius * 1.17;
  const rMin = radius * 0.8;
  const rMax = radius * 1.16;
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(H - 1, Math.ceil(cy + rad));
  let sx = 0;
  let sy = 0;
  let sw = 0;
  let n = 0;
  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dd = Math.sqrt(dx * dx + dy * dy);
      if (dd < rMin || dd > rMax) continue;
      const p = (y * W + x) * 3;
      const r = rgb[p];
      const g = rgb[p + 1];
      const b = rgb[p + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const V = mx / 255;
      if (V <= 0.35) continue;
      const S = mx > 0 ? (mx - mn) / mx : 0;
      if (S <= 0.39) continue;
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
  if (n < 25 || sw <= 1e-6) return { grade: null, hue: null, pixels: n };
  let hue = (Math.atan2(sy, sx) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  let grade: PassiveGradeName | null = null;
  if (hue >= 15 && hue <= 75) grade = "Orange";
  else if (hue >= 110 && hue <= 178) grade = "Green";
  else if (hue > 178 && hue <= 250) grade = "Blue";
  else if (hue > 250 && hue <= 340) grade = "Purple";
  return { grade, hue: Math.round(hue * 10) / 10, pixels: n };
}

/** 아이콘 안쪽 패치를 48×48 정규화(z-score)로 샘플링 */
function extractPatch(gray: Float32Array, W: number, H: number, cx: number, cy: number, R: number, mask: Int32Array): Float32Array {
  const n = TPL_N;
  const half = (n - 1) / 2;
  const scale = (R * INNER_FRAC * 2) / (n - 1);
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

/** 모든 템플릿의 점수(진단용) */
export function templateScores(
  gray: Float32Array,
  W: number,
  H: number,
  cx: number,
  cy: number,
  R: number,
): { id: number; ko: string; score: number }[] {
  const { tpl, mask } = getTemplates();
  const scales = [0.94, 0.97, 1.0, 1.03, 1.06];
  const best = new Float32Array(tpl.length);
  best.fill(-2);
  for (const k of scales) {
    const z = extractPatch(gray, W, H, cx, cy, R * k, mask);
    for (let t = 0; t < tpl.length; t++) {
      const tp = tpl[t];
      let s = 0;
      for (let m = 0; m < mask.length; m++) s += z[m] * tp[mask[m]];
      s /= mask.length;
      if (s > best[t]) best[t] = s;
    }
  }
  return PASSIVE_LABELS.map((l, t) => ({ id: l.id, ko: l.ko, score: Math.round(best[t] * 1000) / 1000 })).sort(
    (a, b) => b.score - a.score,
  );
}

function matchTemplate(
  gray: Float32Array,
  W: number,
  H: number,
  cx: number,
  cy: number,
  R: number,
): { id: number | null; label: string | null; score: number; margin: number; scaleMargin: number } {
  const { tpl, mask } = getTemplates();
  const scales = [0.94, 0.97, 1.0, 1.03, 1.06];
  const best = new Float32Array(tpl.length);
  const second = new Float32Array(tpl.length);
  best.fill(-2);
  second.fill(-2);
  for (const k of scales) {
    const z = extractPatch(gray, W, H, cx, cy, R * k, mask);
    for (let t = 0; t < tpl.length; t++) {
      const tp = tpl[t];
      let s = 0;
      for (let m = 0; m < mask.length; m++) s += z[m] * tp[mask[m]];
      s /= mask.length;
      if (s > best[t]) {
        second[t] = best[t];
        best[t] = s;
      } else if (s > second[t]) {
        second[t] = s;
      }
    }
  }
  /*
   * 2026-12-22 수정(F2): margin 은 "우승 템플릿 − 2등 *다른* 템플릿" 의 계열 간 차이다.
   * 예전에는 같은 템플릿의 2등 '스케일' 점수와의 차이(스케일 뾰족함)를 margin 으로 썼는데,
   * 광폭 타격(#15)처럼 같은 템플릿이 스케일 2등이 가까우면(0.944 vs 0.917 → 0.027 < 0.03)
   * 정답인데도 탈락했다(19640 궁수자리 ④ · 거문고자리 ⑤).
   * 계열 간 차이(0.944 − 2등 계열 0.885 = 0.059)는 뚜렷하므로 그 값을 문턱으로 쓴다.
   * 같은 템플릿 2등 스케일 차이는 scaleMargin 으로 따로 남긴다(진단용).
   */
  let bi = 0;
  let bs = -2;
  let secondTpl = -2;
  for (let t = 0; t < best.length; t++) {
    if (best[t] > bs) {
      secondTpl = bs;
      bs = best[t];
      bi = t;
    } else if (best[t] > secondTpl) {
      secondTpl = best[t];
    }
  }
  const def = LABEL_BY_ID.get(bi + 1) ?? null;
  return {
    id: bi + 1,
    label: def ? def.ko : null,
    score: Math.round(bs * 1000) / 1000,
    margin: Math.round((bs - secondTpl) * 1000) / 1000,
    scaleMargin: Math.round((bs - second[bi]) * 1000) / 1000,
  };
}

/** 한 장의 RGB 버퍼에서 드론 패시브 5칸 줄을 찾아 판독한다(순수 함수 — 테스트용) */
export function detectDronePassiveRowsFromRgb(rgb: Uint8Array | Buffer, W: number, H: number): Omit<DroneVisionRow, "frame">[] {
  if (W < 240 || H < 240) return [];
  const mask = colorfulMask(rgb, W, H);
  const gray = toGray(rgb, W, H);

  /* 기본 반지름 → 안 되면 다른 반지름으로 한 번 더 (캐프처 배율이 다른 경우) */
  const rowCands: RowCandidate[] = [];
  for (const rFrac of RING_R_CANDIDATES) {
    const picked = findRingPeaks(mask, W, H, rFrac);
    if (picked.length < 3) continue;
    for (const rc of findRowCandidates(picked, mask, W, H)) {
      /* 다른 반지름에서 같은 줄을 다시 찾은 경우는 품질이 높은 것만 남긴다 */
      const dup = rowCands.findIndex(
        (x) => Math.abs(x.y - rc.y) < 0.04 * W && Math.abs(x.xs[0] - rc.xs[0]) < 0.05 * W,
      );
      if (dup < 0) rowCands.push(rc);
      else if (rc.score > rowCands[dup].score) rowCands[dup] = rc;
    }
    if (rowCands.some((rc) => rc.hits >= 5)) break;
  }

  const out: Omit<DroneVisionRow, "frame">[] = [];
  for (const rc of rowCands) {
    /* 5칸을 항상 만들되, 실패한 칸은 null(등급·이름 미확인)으로 남겨 다른 장/모델 값과 합칠 수 있게 한다 */
    const slots: DroneVisionSlot[] = [];
    let q = 0;
    let labels = 0;
    let grades = 0;
    for (let i = 0; i < 5; i++) {
      const { x, y } = rc.centers[i];
      const g = detectGrade(rgb, W, H, x, y, rc.r);
      const m = matchTemplate(gray, W, H, x, y, rc.r);
      /* 계열 간 margin 이 뚜렷하면 통과하고, 고득점(0.90+)은 0.02 차이까지 허용한다 */
      const confident = m.score >= 0.62 && (m.margin >= 0.03 || (m.margin >= 0.02 && m.score >= 0.9));
      if (g.grade) grades++;
      if (g.grade && m.label && confident) {
        labels++;
        q += m.score;
      }
      slots.push({
        index: i,
        cx: x,
        cy: y,
        grade: g.grade,
        hue: g.hue,
        label: g.grade && m.label && confident ? m.label : null,
        templateId: g.grade && m.label && confident ? m.id : null,
        templateScore: m.score,
        templateMargin: m.margin,
        /* 레벨은 600px 에서는 읽을 수 없어 호출부가 원본 해상도로 채운다(readDroneRowLevels) */
        level: null,
      });
    }
    /* 등급 4칸 이상·이름 3칸 이상이면 그 줄은 드론 패시브 줄이다 */
    if (grades < 4 || labels < 3) continue;
    out.push({
      y: rc.centers[0].y,
      slots,
      quality: Math.round((q / Math.max(1, labels)) * 1000) / 1000,
    });
  }
  return out;
}

/**
 * 패시브 칸의 레벨 숫자(1~7)를 **원본 해상도**에서 읽어 슬롯에 채운다.
 *
 * 줄·아이콘·등급은 폭 600px 정규화 이미지에서 찾지만, 레벨 배지 숫자는 600px 에서 5×9px 밖에 되지 않아
 * 글리프가 뭉개진다. 그래서 같은 이미지를 폭 `LEVEL_MAX_WIDTH`(원본이 더 작으면 원본 폭)로 다시 디코드해
 * 검출된 중심을 비율로 옮기고, 배지 원 안의 숫자를 `level-digits` 템플릿과 대조한다.
 *
 * - 확실할 때만 쓴다: 한 자리(1~7) + 점수·여유 문턱 통과. 못 넘으면 null 로 두어 모델이 읽은 레벨이 남는다.
 * - 실측(2026-12-17): 945px 스크린샷 5/5, 590px 영상 프레임 15/15, 1080px 영상 5/5.
 * @returns 실제로 레벨을 채운 칸 수
 */
export async function readDroneRowLevels(
  img: VisionImage,
  rows: Omit<DroneVisionRow, "frame">[] | DroneVisionRow[],
  detectedWidth = VISION_WIDTH,
): Promise<number> {
  if (!rows.length) return 0;
  let detail: Buffer;
  let W = 0;
  let H = 0;
  try {
    const buf = Buffer.from(img.data, "base64");
    if (!buf.length) return 0;
    const meta = await sharp(buf).metadata();
    const nativeW = meta.width ?? detectedWidth;
    const res = await sharp(buf)
      .resize({ width: Math.min(nativeW, LEVEL_MAX_WIDTH), withoutEnlargement: false })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    detail = res.data;
    W = res.info.width;
    H = res.info.height;
    if (res.info.channels < 3 || W < 240 || H < 240) return 0;
  } catch {
    return 0;
  }
  const k = W / detectedWidth;
  const R = RING_R_FRAC * W;
  const rb = BADGE_R_FRAC * R;
  let gray: Float32Array | null = null;
  let filled = 0;
  for (const row of rows) {
    for (const slot of row.slots) {
      if (slot.level !== null) continue;
      const bx = slot.cx * k - BADGE_OFF_X * R;
      const by = slot.cy * k + BADGE_OFF_Y * R;
      if (bx - rb < 1 || by - rb < 1 || bx + rb > W - 1 || by + rb > H - 1) continue;
      try {
        if (!gray) gray = toGrayBuffer(detail, W, H);
        const read = readBadgeLevel(detail, W, H, bx, by, rb, gray);
        if (read.value === null || read.value < 1 || read.value > 7) continue;
        if (read.score < LEVEL_MIN_SCORE || read.margin < LEVEL_MIN_MARGIN) continue;
        slot.level = read.value;
        filled++;
      } catch {
        /* 한 칸 판독 실패가 줄 전체를 막지 않게 */
      }
    }
  }
  return filled;
}

function signatureOf(row: Omit<DroneVisionRow, "frame"> | DroneVisionRow): string {
  return row.slots.map((s) => `${s.label}|${s.grade}`).join(",");
}

/**
 * 프레임 목록(최대 26장)에서 드론 패시브 줄을 찾는다.
 * 같은 5칸 구성이 여러 장에 반복되면 품질이 가장 높은 한 줄만 남긴다.
 * sharp 로 읽을 수 없는 이미지는 조용히 건너뛴다(판독 자체는 계속).
 */
export async function analyzeDroneVision(images: VisionImage[]): Promise<DroneVisionRow[]> {
  const all: DroneVisionRow[] = [];
  for (let i = 0; i < images.length; i++) {
    let rgb: Buffer;
    let W = 0;
    let H = 0;
    if (images[i].decoded !== undefined) {
      /* 호출부가 공유한 600px RGB 버퍼 — 센티넬 판독과 같은 디코드를 한 번만 쓴다 */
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
          .resize({ width: VISION_WIDTH })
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
      const rows = detectDronePassiveRowsFromRgb(rgb, W, H);
      if (rows.length) {
        /* 레벨 숫자는 600px 에서 읽을 수 없다 — 같은 이미지를 원본 해상도로 한 번 더 디코드해 채운다 */
        await readDroneRowLevels(images[i], rows, W);
      }
      for (const r of rows) all.push({ ...r, frame: i });
    } catch {
      /* 한 장의 분석 오류가 전체 판독을 막지 않게 */
    }
  }
  /* 같은 5칸(이름·등급) 구성 중복 제거 — 품질 높은 것 우선 */
  const bySig = new Map<string, DroneVisionRow>();
  for (const r of all) {
    const sig = signatureOf(r);
    const prev = bySig.get(sig);
    if (!prev || r.quality > prev.quality) bySig.set(sig, r);
  }
  return [...bySig.values()].sort((a, b) => a.frame - b.frame);
}

/* ────────────────────────── 모델 결과 보정 ────────────────────────── */

/**
 * 패시브 줄만 잘라 확대한 이미지(레벨 숫자 판독용).
 *
 * 아이콘 왼쪽 아래 검은 원 안의 레벨 숫자는 600px 기준 폭 5×높이 9px 밖에 되지 않아 픽셀 매칭으로는
 * 읽을 수 없다(23종 아이콘처럼 생김새가 다른 대상이 아니라 같은 글꼴 숫자라 더 어렵다).
 * 대신 줌인 이미지를 모델에 따로 보내면 5칸 레벨을 정확히 읽는다 — 이때는 **장 순서 = 줄 순서**로
 * 1:1 대응되므로 어느 드론인지 섞일 여지가 없다.
 */
export async function cropPassiveRows(
  images: VisionImage[],
  rows: DroneVisionRow[],
  width = VISION_WIDTH,
): Promise<{ mime: string; data: string }[]> {
  const out: { mime: string; data: string }[] = [];
  for (const row of rows) {
    const img = images[row.frame];
    if (!img) continue;
    try {
      const base = await sharp(Buffer.from(img.data, "base64"))
        .resize({ width })
        .toColourspace("srgb")
        .removeAlpha()
        .png();
      const W = width;
      const R = RING_R_FRAC * W;
      const left = Math.max(0, Math.round(row.slots[0].cx - 1.3 * R));
      const right = Math.min(W - 1, Math.round(row.slots[4].cx + 1.3 * R));
      const top = Math.max(0, Math.round(row.slots[0].cy - 1.25 * R));
      const bottom = Math.round(row.slots[0].cy + 1.25 * R);
      const cropW = Math.max(40, right - left);
      const cropH = Math.max(40, bottom - top);
      const buf = await sharp(await base.toBuffer())
        .extract({ left, top, width: cropW, height: cropH })
        .resize({ width: Math.min(1400, cropW * 3), kernel: "lanczos3" })
        .jpeg({ quality: 92 })
        .toBuffer();
      out.push({ mime: "image/jpeg", data: buf.toString("base64") });
    } catch {
      /* 자를 수 없는 줄은 건너뛴다 */
    }
  }
  return out;
}

function normLabel(s: string): string {
  return s.replace(/\s+/g, "").replace(/[·・\-_()]/g, "").toLowerCase();
}

function labelSimilar(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return 0;
  const x = normLabel(a);
  const y = normLabel(b);
  if (!x || !y) return 0;
  if (x === y) return 2;
  if (x.includes(y) || y.includes(x)) return 1;
  return 0;
}

function pairScore(d: ParsedHiddenDrone, r: DroneVisionRow): number {
  let s = 0;
  for (let i = 0; i < 5; i++) {
    const mp = d.passives[i];
    const vs = r.slots[i];
    if (!mp || !vs) continue;
    s += labelSimilar(mp.label, vs.label);
    if (mp.grade && vs.grade && mp.grade === vs.grade) s += 0.5;
    if (mp.level !== null && vs.level !== null && mp.level === vs.level) s += 1;
  }
  return s;
}

/**
 * 드론 → 패시브 줄 할당.
 *
 * 2026-12-17 사고: 모델이 세 드론의 상세 화면을 볼 때 **이름·등급은 다른 드론 화면 것과 섞어서** 읽었다
 * (궁수자리 자리에 거문고자리 아이콘). 그 상태로 이름 유사도로 줄을 맞추면 픽셀 판독이 오히려
 * 엉뚱한 드론에 붙는다. 그래서 줄 수와 드론 수가 같으면 **영상에 나온 순서(프레임 순) ↔ 드론 배열 순서**로
 * 맞추고, 수가 다를 때만 이름 유사도 할당을 쓴다.
 */
function bestAssignment(drones: ParsedHiddenDrone[], rows: DroneVisionRow[]): { drone: number; row: number }[] {
  const D = drones.length;
  const R = rows.length;
  if (D === R && R > 0) return drones.map((_, i) => ({ drone: i, row: i }));
  let bestScore = -1;
  let best: number[] = [];
  const cur: number[] = new Array(D).fill(-1);
  const used = new Array(R).fill(false);
  const rec = (di: number, score: number, assigned: number) => {
    if (di === D) {
      if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) < 1e-9 && assigned > best.filter((x) => x >= 0).length)) {
        bestScore = score;
        best = cur.slice();
      }
      return;
    }
    cur[di] = -1;
    rec(di + 1, score, assigned);
    for (let ri = 0; ri < R; ri++) {
      if (used[ri]) continue;
      used[ri] = true;
      cur[di] = ri;
      rec(di + 1, score + pairScore(drones[di], rows[ri]), assigned + 1);
      used[ri] = false;
    }
    cur[di] = -1;
  };
  rec(0, 0, 0);
  const pairs: { drone: number; row: number }[] = [];
  for (let di = 0; di < D; di++) if (best[di] >= 0) pairs.push({ drone: di, row: best[di] });
  /* 모델이 이름·등급을 모두 틀려 점수가 0이면, 줄 수와 드론 수가 같을 때 등장 순서대로 맞춘다 */
  if (bestScore <= 0 && D === R) return drones.map((_, i) => ({ drone: i, row: i }));
  return pairs;
}

/**
 * 모델이 읽은 플레이어의 드론 패시브를 픽셀 판독 결과로 덮어쓴다.
 *
 * 2026-12-22 수정(F1) — "5칸 고정 골격":
 * - 픽셀 판독 줄은 항상 5칸이다. 픽셀이 이름을 못 본 칸(label null)은 `continue` 로 버리지 않고
 *   `label: ""` placeholder 로 남겨 칸 수·순서를 지킨다(5→4 조용한 소실 방지).
 * - 모델 값(이름·등급·레벨)은 **모델이 정확히 5칸을 준 경우에만** 같은 순번에 합친다.
 *   모델이 4칸만 주면(1번째 칸을 건너뛰거나 중복 이름으로 4칸이 된 경우) 순번이 한 칸씩 밀려
 *   엉뚱한 칸에 붙으므로 인덱스 병합을 하지 않는다.
 * - 예전 `next.length >= 3` 의 조용한 통과는 없앴다 — 줄을 채택하면 항상 5칸 골격을 쓴다.
 *   (이름을 못 채운 칸 수는 호출부가 meta.vision.nulls 로 남기고 UI 가 "k/5칸만 확정" 으로 보여 준다)
 * @returns 실제로 보정한 드론 수
 */
export function applyDroneVision(players: { hidden?: { drones?: ParsedHiddenDrone[] } }[], rows: DroneVisionRow[]): number {
  if (!rows.length) return 0;
  const usedRows = new Set<number>();
  let corrected = 0;
  for (const p of players) {
    const drones = p.hidden?.drones;
    if (!drones || !drones.length) continue;
    const avail = rows.map((r, i) => ({ r, i })).filter((x) => !usedRows.has(x.i));
    if (!avail.length) continue;
    const pairs = bestAssignment(
      drones,
      avail.map((x) => x.r),
    );
    for (const { drone, row } of pairs) {
      const d = drones[drone];
      const r = avail[row].r;
      const labelled = r.slots.filter((s) => s.label).length;
      if (labelled < 3) continue;
      const model = d.passives.slice(0, 5);
      const aligned = model.length === 5;
      const next: ParsedHiddenPassive[] = [];
      for (let i = 0; i < 5; i++) {
        const vs = r.slots[i];
        const mp = aligned ? model[i] : undefined;
        const label = vs?.label ?? mp?.label ?? "";
        const grade = vs?.grade ?? mp?.grade ?? null;
        const level = vs?.level ?? mp?.level ?? null;
        next.push({ label, grade, level });
      }
      d.passives = next;
      corrected++;
      usedRows.add(avail[row].i);
    }
  }
  return corrected;
}
