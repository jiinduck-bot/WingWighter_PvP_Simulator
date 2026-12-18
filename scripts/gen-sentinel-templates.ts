/**
 * 센티넬 패시브 계열 템플릿 생성 — '센티넬 패시브 도감' 스프라이트에서 48×48 정규화 패치를 뽑아 JSON 으로 저장.
 *
 *   npx tsx scripts/gen-sentinel-templates.ts [스프라이트경로] [셀좌표JSON]
 *
 * 기본 입력(둘 다 저장소에 들어 있다 — 재생성 가능):
 *   - `scripts/fixtures/sentinel-catalog-sprite.jpg` : 2026-12-17 영상 `1000018970` 의 센티넬 패시브 도감
 *     54칸(18계열 × 주황·보라·파랑). 4열 × 14행, 칸 76×76, 원본 폭 590px.
 *   - `scripts/fixtures/sentinel-catalog-cells.json` : 칸 번호·원본 프레임·중심 좌표(칸 순서 = 도감 순서).
 *
 * 도감 목록 순서 = 게임 내부 계열 번호 내림차순(치료 약화 → … → 공격력) — 18계열 1:1.
 * 같은 계열이 등급만 다르게 3번 나오므로 3장을 정렬·평균해 템플릿 1개로 만든다(등급 무관 판독의 근거).
 *
 * 2026-12-18 수정: 스프라이트 칸을 **육각형 정중심**으로 다시 잘라 놓았다(이전 칸은
 * 기준점이 아이콘 중심에서 오른쪽+아래로 ~5px 어긋나 템플릿이 줌인·치우쳐 있었다 →
 * 상세 화면 NCC가 0.3~0.5로 낮아 판독이 모델값으로 남았다). cells.json 의 x,y 는
 * 원본 도감 영상(590px 폭) 프레임 안의 아이콘 중심 좌표다.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  SENTINEL_VISION_WIDTH,
  SENTINEL_GLYPH_R_FRAC,
  extractGlyphPatch,
  glyphTemplateMask,
  grayOfRgb,
} from "../src/lib/sentinel-vision";

const SIZE = 48;
const SCALE = 50;
const SHIFTS = [-2, -1, 0, 1, 2];

const LABELS: { grp: number; ko: string; en: string; art: string }[] = [
  { grp: 18, ko: "치료 약화", en: "Healing Decrease", art: "원형 화살표(순환) 고리 안 십자(+) + 오른쪽 아래 화살표" },
  { grp: 17, ko: "치료 강화", en: "Healing Enhancement", art: "원형 화살표(순환) 고리 안 십자(+) + 위쪽 화살표" },
  { grp: 16, ko: "센티넬 약화", en: "Sentinel Decrease", art: "육각 안 센티넬(로봇 머리) 형상 + 아래쪽 화살표" },
  { grp: 15, ko: "센티넬 강화", en: "Sentinel Enhancement", art: "육각 안 센티넬(로봇 머리) 형상 + 위쪽 화살표" },
  { grp: 14, ko: "명중률", en: "Hit Rate", art: "원형 조준선(십자 눈금) + 위쪽 화살표" },
  { grp: 13, ko: "회피율", en: "Dodge Rate", art: "성벽(성곽) 형상 + 오른쪽으로 뻗는 속도선" },
  { grp: 12, ko: "크리티컬 저항", en: "Crit Resistance", art: "수류탄(육각 알갱이) 폭발 + 폭발 별" },
  { grp: 11, ko: "크리티컬률", en: "Crit Rate", art: "폭발 별 속 탄환(충격)" },
  { grp: 10, ko: "반사 약화", en: "Reflect Decrease", art: "육각 방패 + 아래쪽 화살표" },
  { grp: 9, ko: "반사 강화", en: "Reflect Enhancement", art: "육각 방패 + 위쪽 화살표" },
  { grp: 8, ko: "연소 약화", en: "Burning Decrease", art: "불꽃 + 아래쪽 화살표" },
  { grp: 7, ko: "연소 강화", en: "Burning Enhancement", art: "불꽃 + 위쪽 화살표" },
  { grp: 6, ko: "전기 약화", en: "Electric Decrease", art: "번개 + 아래쪽 화살표" },
  { grp: 5, ko: "전기 강화", en: "Electric Enhancement", art: "번개 + 위쪽 화살표" },
  { grp: 4, ko: "크리티컬 피해 감소", en: "Crit Damage Reduction", art: "원형 화살표 고리 안 폭발 별 + 아래쪽 화살표" },
  { grp: 3, ko: "크리티컬 피해", en: "Crit Damage", art: "원형 화살표 고리 안 폭발 별 + 위쪽 화살표" },
  { grp: 2, ko: "최대 HP", en: "HP", art: "하트" },
  { grp: 1, ko: "공격력", en: "Attack", art: "로켓(미사일) 형상" },
];

interface CellMeta {
  index: number;
  file: string;
  /** 원본 프레임(590px 폭) 안 아이콘 중심 좌표 */
  x: number;
  y: number;
}

interface Gray {
  gray: Float32Array;
  W: number;
  H: number;
}

function zscore(v: Float32Array): Float32Array {
  let mu = 0;
  for (const x of v) mu += x;
  mu /= v.length;
  let s2 = 0;
  for (const x of v) s2 += (x - mu) * (x - mu);
  const sd = Math.sqrt(Math.max(1e-6, s2 / v.length));
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = (v[i] - mu) / sd;
  return out;
}

async function main() {
  const spritePath = process.argv[2] ?? path.join("scripts", "fixtures", "sentinel-catalog-sprite.jpg");
  const cellsPath = process.argv[3] ?? path.join("scripts", "fixtures", "sentinel-catalog-cells.json");
  if (!fs.existsSync(spritePath) || !fs.existsSync(cellsPath)) {
    throw new Error(`입력이 없습니다: ${spritePath} / ${cellsPath}`);
  }
  const spec = JSON.parse(fs.readFileSync(cellsPath, "utf8")) as {
    cell: number;
    cols: number;
    sourceWidth: number;
    cells: CellMeta[];
  };
  const cell = spec.cell;
  const cols = spec.cols;
  const patchR = SENTINEL_GLYPH_R_FRAC * SENTINEL_VISION_WIDTH;
  const k = SENTINEL_VISION_WIDTH / spec.sourceWidth;

  /* 칸 → 밝기 버퍼 (한 번만 디코드) */
  const images: Gray[] = [];
  for (const c of spec.cells) {
    const row = Math.floor(c.index / cols);
    const col = c.index % cols;
    const res = await sharp(spritePath)
      .extract({ left: col * cell, top: row * cell, width: cell, height: cell })
      .resize({ width: Math.round(cell * k), kernel: "lanczos3" })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const W = res.info.width;
    const H = res.info.height;
    images[c.index] = { gray: grayOfRgb(res.data, W, H), W, H };
  }

  const mask = glyphTemplateMask();
  const q = new Int8Array(LABELS.length * SIZE * SIZE);
  LABELS.forEach((_, i) => {
    const idxs = [i, i + 18, i + 36];
    const cen = idxs.map((index) => {
      const im = images[index];
      return { index, cx: im.W / 2, cy: im.H / 2 };
    });
    let mean = zscore(extractGlyphPatch(images[idxs[0]].gray, images[idxs[0]].W, images[idxs[0]].H, cen[0].cx, cen[0].cy, patchR));
    /* 평균에 맞춰 ±2px 정렬 → 평균, 2회 반복 */
    for (let it = 0; it < 2; it++) {
      const aligned: Float32Array[] = idxs.map((index, n) => {
        const im = images[index];
        let best: { s: number; p: Float32Array } | null = null;
        for (const dx of SHIFTS) {
          for (const dy of SHIFTS) {
            const p = extractGlyphPatch(im.gray, im.W, im.H, cen[n].cx + dx, cen[n].cy + dy, patchR);
            let s = 0;
            for (let m = 0; m < p.length; m++) s += p[m] * mean[m];
            s /= p.length;
            if (!best || s > best.s) best = { s, p };
          }
        }
        return (best as { p: Float32Array }).p;
      });
      const acc = new Float32Array(aligned[0].length);
      for (const p of aligned) for (let m = 0; m < acc.length; m++) acc[m] += p[m] / aligned.length;
      mean = zscore(acc);
    }
    const grid = new Float32Array(SIZE * SIZE);
    for (let m = 0; m < mask.length; m++) grid[mask[m]] = mean[m] ?? 0;
    for (let idx = 0; idx < SIZE * SIZE; idx++) {
      const v = Math.max(-1, Math.min(1, grid[idx] ?? 0));
      q[i * SIZE * SIZE + idx] = Math.round(v * SCALE);
    }
  });

  const labels = LABELS.map((l, i) => ({ id: i + 1, ko: l.ko, en: l.en, grp: l.grp, art: l.art, order: i + 1 }));

  /* ── 라이브 UI 보강(센티넬 상세 4칸) ────────────────────────────────
     도감 화면과 상세 화면은 아이콘 배율·배지 크기가 달라, 자주 보는 4계열은
     상세 화면 픽스처(2026-12-17 유저 확인값)에서 뽑은 예시를 하나씩 더 넣는다. */
  const liveFixture = path.join("scripts", "fixtures", "sentinel-18960.jpg");
  /* 좌표는 육각형 수직 변의 중점으로 잡은 **아이콘 중심**(2026-12-18 보정).
     예전 좌표(1011~1014)는 덩어리 무게중심이라 아이콘 중심보다 ~6px 위였고,
     그 예시를 그대로 쓰면 같은 화면에서도 정렬이 어긋났다. */
  const LIVE: { cx: number; cy: number; family: number }[] = [
    { cx: 136.5, cy: 1017.5, family: 4 }, // 센티넬 강화 Blue 10
    { cx: 244, cy: 1017.5, family: 4 }, // 센티넬 강화 Orange 10
    { cx: 351.5, cy: 1018, family: 2 }, // 치료 강화 Orange 10
    { cx: 458.5, cy: 1017.5, family: 1 }, // 치료 약화 Orange 10
  ];
  const liveVecs: { vec: Float32Array; family: number }[] = [];
  if (fs.existsSync(liveFixture)) {
    const res = await sharp(liveFixture)
      .resize({ width: SENTINEL_VISION_WIDTH })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const W = res.info.width;
    const H = res.info.height;
    const gray = grayOfRgb(res.data, W, H);
    for (const l of LIVE) liveVecs.push({ vec: extractGlyphPatch(gray, W, H, l.cx, l.cy, patchR), family: l.family });
  }

  const total = LABELS.length + liveVecs.length;
  const qq = new Int8Array(total * SIZE * SIZE);
  qq.set(q);
  liveVecs.forEach((lv, i) => {
    const grid = new Float32Array(SIZE * SIZE);
    for (let m = 0; m < mask.length; m++) grid[mask[m]] = lv.vec[m] ?? 0;
    for (let idx = 0; idx < SIZE * SIZE; idx++) {
      const v = Math.max(-1, Math.min(1, grid[idx] ?? 0));
      qq[(LABELS.length + i) * SIZE * SIZE + idx] = Math.round(v * SCALE);
    }
  });
  const exemplars = [
    ...LABELS.map((_, i) => ({ family: i + 1, source: "catalog" })),
    ...liveVecs.map((lv) => ({ family: lv.family, source: "live" })),
  ];
  const out = {
    version: 3,
    size: SIZE,
    scale: SCALE,
    glyphRFrac: SENTINEL_GLYPH_R_FRAC,
    badgeExclude: { bx: 0.88, by: 0.68, br: 0.62 },
    source: `${spritePath} (도감 18계열×3등급) + ${path.basename(liveFixture)} (상세 4칸, 유저 확인값)`,
    labels,
    exemplars,
    data: Buffer.from(qq.buffer).toString("base64"),
  };
  const dest = path.join("src", "lib", "wf-data", "sentinel-passive-templates.json");
  fs.writeFileSync(dest, JSON.stringify(out) + "\n");
  console.log(`saved ${dest} — 템플릿 ${labels.length}개`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
