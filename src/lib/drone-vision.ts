/**
 * 드론 패시브 5칸 '픽셀 판독 보정' (서버 전용, sharp 사용)
 *
 * 프롬프트만으로는 드론 패시브 아이콘 계열과 등급 고리 색을 자주 오인식한다.
 * (2026-12-17 유저 제보: 화로자리 5칸 중 이름 4칸·등급 4칸이 실제와 달랐다.)
 * 그래서 서버에서 이미지를 직접 훑어:
 *   1) 아이콘 5개가 가로로 등간격으로 놓인 '드론 패시브 줄'을 찾고,
 *   2) 각 아이콘의 원형 테두리 고리 픽셀(HSV)의 색상을 계산해 등급을 내고,
 *   3) 아이콘 안 그림을 23종 기준 템플릿(2026-12-17 도감·툴팁 확정)과 대조해 계열 이름을 정한다.
 * 그리고 모델이 읽은 드론 패시브를 이 결과로 덮어쓴다(레벨은 모델이 읽은 값을 순서대로 쓰되,
 * 같은 이름이 있으면 그 레벨을 우선 사용한다).
 *
 * - 기준 템플릿: `src/lib/wf-data/passive-templates.json`
 *   (downloads/wf_1215_passives_4fps/f_060.jpg 23칸 표 에서 48×48 정규화 패치로 추출,
 *    downloads/wf_drone_23_passives.csv 의 2026-12-17 툴팁 확정 순번 그대로)
 * - 모든 이미지는 폭 600px 로 정규화해 처리한다(프레임·스크린샷 해상도 무관).
 * - Vercel 서버리스(Node)에서 동작. 이미지당 수십~수백 ms, 26장 상한.
 */

import sharp from "sharp";
import templateData from "./wf-data/passive-templates.json";
import type { ParsedHiddenDrone, ParsedHiddenPassive, PassiveGradeName } from "./parse-types";

export const VISION_WIDTH = 600;
/** 고리 중심 반지름 — 폭 대비(참조 스크린샷 945px에서 50px, 590px 프레임에서 31.5px 실측) */
const RING_R_FRAC = 0.0532;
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
}

function findRingPeaks(mask: Uint8Array, W: number, H: number): Candidate[] {
  const r0 = RING_R_FRAC * W;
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
      if (s >= 0.55) cands.push({ x: xs[xi], y: yStart + yi * step, score: s });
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
}

function findRowCandidates(picked: Candidate[], mask: Uint8Array, W: number, H: number): RowCandidate[] {
  const r0 = RING_R_FRAC * W;
  const offs = ringOffsets(r0);
  const rows: RowCandidate[] = [];
  const seen: string[] = [];
  for (const c of picked) {
    const same = picked.filter((p) => Math.abs(p.y - c.y) < 0.03 * W).sort((a, b) => a.x - b.x);
    for (let i = 0; i + 4 < same.length; i++) {
      const five = same.slice(i, i + 5);
      const xs5 = five.map((p) => p.x);
      const d: number[] = [];
      for (let k = 0; k < 4; k++) d.push(xs5[k + 1] - xs5[k]);
      const mean = d.reduce((a, b) => a + b, 0) / 4;
      if (mean < 0.13 * W || mean > 0.17 * W) continue;
      if (d.some((v) => Math.abs(v - mean) > 0.025 * W)) continue;
      if (Math.abs((xs5[0] + xs5[4]) / 2 - W / 2) > 0.12 * W) continue;
      const key = `${five[0].y}:${xs5[0]}`;
      if (seen.includes(key)) continue;
      /* 중심을 ±3px 안에서 고리 점수가 가장 높은 위치로 보정 */
      const centers: { x: number; y: number }[] = [];
      let q = 0;
      for (const p of five) {
        let best = { x: p.x, y: p.y, s: -1 };
        for (let oy = -3; oy <= 3; oy++) {
          for (let ox = -3; ox <= 3; ox++) {
            const s = ringScoreAt(mask, W, H, p.x + ox, p.y + oy, offs);
            if (s > best.s) best = { x: p.x + ox, y: p.y + oy, s };
          }
        }
        centers.push({ x: best.x, y: best.y });
        q += best.s;
      }
      seen.push(key);
      rows.push({ y: five[0].y, xs: xs5, centers, score: q / 5 });
    }
  }
  return rows;
}

/** 고리 픽셀(HSV)로 등급 판정 */
function detectGrade(
  rgb: Uint8Array | Buffer,
  W: number,
  H: number,
  cx: number,
  cy: number,
): { grade: PassiveGradeName | null; hue: number | null; pixels: number } {
  const rad = 0.062 * W;
  const rMin = 0.043 * W;
  const rMax = 0.061 * W;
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

function matchTemplate(
  gray: Float32Array,
  W: number,
  H: number,
  cx: number,
  cy: number,
  R: number,
): { id: number | null; label: string | null; score: number; margin: number } {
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
  let bi = 0;
  let bs = -2;
  for (let t = 0; t < best.length; t++) {
    if (best[t] > bs) {
      bs = best[t];
      bi = t;
    }
  }
  const def = LABEL_BY_ID.get(bi + 1) ?? null;
  return {
    id: bi + 1,
    label: def ? def.ko : null,
    score: Math.round(bs * 1000) / 1000,
    margin: Math.round((bs - second[bi]) * 1000) / 1000,
  };
}

/** 한 장의 RGB 버퍼에서 드론 패시브 5칸 줄을 찾아 판독한다(순수 함수 — 테스트용) */
export function detectDronePassiveRowsFromRgb(rgb: Uint8Array | Buffer, W: number, H: number): Omit<DroneVisionRow, "frame">[] {
  if (W < 240 || H < 240) return [];
  const mask = colorfulMask(rgb, W, H);
  const gray = toGray(rgb, W, H);
  const picked = findRingPeaks(mask, W, H);
  if (picked.length < 5) return [];
  const rowCands = findRowCandidates(picked, mask, W, H);
  const out: Omit<DroneVisionRow, "frame">[] = [];
  const R = RING_R_FRAC * W;
  for (const rc of rowCands) {
    const slots: DroneVisionSlot[] = [];
    let ok = true;
    let q = 0;
    for (let i = 0; i < 5; i++) {
      const { x, y } = rc.centers[i];
      const g = detectGrade(rgb, W, H, x, y);
      const m = matchTemplate(gray, W, H, x, y, R);
      if (!g.grade || !m.label || m.score < 0.62 || m.margin < 0.03) {
        ok = false;
        break;
      }
      slots.push({
        index: i,
        cx: x,
        cy: y,
        grade: g.grade,
        hue: g.hue,
        label: m.label,
        templateId: m.id,
        templateScore: m.score,
        templateMargin: m.margin,
        level: null,
      });
      q += m.score;
    }
    if (!ok || slots.length !== 5) continue;
    out.push({ y: rc.centers[0].y, slots, quality: Math.round((q / 5) * 1000) / 1000 });
  }
  return out;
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
    try {
      const rows = detectDronePassiveRowsFromRgb(rgb, W, H);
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

/** 드론 → 패시브 줄 할당: 가능한 모든 대응 중 점수가 가장 높은 것(드론·줄 최대 3) */
function bestAssignment(drones: ParsedHiddenDrone[], rows: DroneVisionRow[]): { drone: number; row: number }[] {
  const D = drones.length;
  const R = rows.length;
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
 * 레벨은 모델이 읽은 같은 이름의 값을 우선 쓰고, 없으면 같은 자리(순서)의 레벨을 쓴다.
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
      const prev = d.passives.slice(0, 5);
      /* 레벨은 모델이 읽은 '같은 자리(왼쪽부터 순서)' 값을 그대로 쓴다.
         모델은 이름·등급을 틀려도 레벨은 칸 순서대로 정확히 읽는 경우가 많다(2026-12-17 제보 사례). */
      const next: ParsedHiddenPassive[] = [];
      for (let i = 0; i < 5; i++) {
        const vs = r.slots[i];
        const mp = prev[i];
        const label = vs.label ?? mp?.label ?? null;
        if (!label) continue;
        const grade = vs.grade ?? mp?.grade ?? null;
        const level = mp?.level ?? vs.level ?? null;
        next.push({ label, grade, level });
      }
      if (next.length === 5) {
        d.passives = next;
        corrected++;
        usedRows.add(avail[row].i);
      }
    }
  }
  return corrected;
}
