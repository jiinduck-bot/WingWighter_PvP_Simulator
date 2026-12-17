/**
 * 센티넬 패시브 계열 템플릿 생성 — 영상 프레임에서 48×48 정규화 패치를 뽑아 JSON 으로 저장.
 *
 *   npx tsx scripts/gen-sentinel-templates.mjs <이미지경로> [<이미지경로2> ...]
 *
 * 기준(2026-12-17 유저 확인 · 영상 1000018960 센티넬 화면):
 *   ① 센티넬 강화 (Blue 10) ② 센티넬 강화 (Orange 10) ③ 치료 강화 (Orange 10) ④ 치료 약화 (Orange 10)
 * — 같은 계열이 등급만 다르게 두 번 나오므로 ①만 템플릿으로 쓰고, ③④를 각각 넣는다.
 *   (①과 ②의 그림이 같다는 것이 '등급이 달라도 같은 패치로 맞는다'는 교차 검증이 된다.)
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  SENTINEL_VISION_WIDTH,
  SENTINEL_GLYPH_R_FRAC,
  findSentinelCentersFromRgb,
  extractGlyphPatch,
  glyphTemplateMask,
  grayOfRgb,
} from "../src/lib/sentinel-vision";

const SIZE = 48;
const SCALE = 50;

/** 템플릿으로 쓸 칸 — 영상 4칸 중 ①③④ (②는 ①과 같은 그림) */
const PICKS: { slot: number; ko: string; en: string; art: string }[] = [
  { slot: 0, ko: "센티넬 강화", en: "Sentinel Enhancement", art: "육각 안 센티넬(로봇 머리) 형상 + 오른쪽 아래 위쪽 화살표" },
  { slot: 2, ko: "치료 강화", en: "Healing Enhancement", art: "원형 화살표(순환) 고리 안 십자(+) + 위쪽 화살표" },
  { slot: 3, ko: "치료 약화", en: "Healing Decrease", art: "원형 화살표(순환) 고리 안 십자(+) + 아래쪽 화살표" },
];

async function main() {
  const files = process.argv.slice(2);
  if (!files.length) throw new Error("이미지 경로가 필요합니다");
  const patches: Float32Array[] = [];
  let source = "";
  for (const file of files) {
    const res = await sharp(file)
      .resize({ width: SENTINEL_VISION_WIDTH })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const W = res.info.width;
    const H = res.info.height;
    const rows = findSentinelCentersFromRgb(res.data, W, H);
    if (!rows.length) {
      console.log(`  skip (줄 없음) ${path.basename(file)}`);
      continue;
    }
    const centers = rows.sort((a, b) => b.length - a.length)[0];
    const gray = grayOfRgb(res.data, W, H);
    const R = SENTINEL_GLYPH_R_FRAC * W;
    const row: Float32Array[] = centers.map((c) => extractGlyphPatch(gray, W, H, c.x, c.y, R));
    console.log(`  ${path.basename(file)} — ${W}×${H} · 칸 ${centers.length} · x=${centers.map((c) => Math.round(c.x)).join(",")} y=${Math.round(centers[0].y)}`);
    if (row.length < 4) continue;
    patches.push(...row);
    source = file;
    break;
  }
  if (patches.length < 4) throw new Error("칸 4개를 찾은 프레임이 없습니다");
  const labels = PICKS.map((p, i) => ({ id: i + 1, ko: p.ko, en: p.en, art: p.art }));
  const mask = glyphTemplateMask();
  const q = new Int8Array(labels.length * SIZE * SIZE);
  labels.forEach((_, i) => {
    const src = patches[PICKS[i].slot];
    const grid = new Float32Array(SIZE * SIZE);
    for (let m = 0; m < mask.length; m++) grid[mask[m]] = src[m] ?? 0;
    for (let k = 0; k < SIZE * SIZE; k++) {
      const v = Math.max(-1, Math.min(1, grid[k] ?? 0));
      q[i * SIZE * SIZE + k] = Math.round(v * SCALE);
    }
  });
  const out = {
    version: 1,
    size: SIZE,
    scale: SCALE,
    source: `${source} — 2026-12-17 유저 확인(①센티넬 강화 Blue10 ②센티넬 강화 Orange10 ③치료 강화 Orange10 ④치료 약화 Orange10)`,
    labels,
    data: Buffer.from(q.buffer).toString("base64"),
  };
  const dest = path.join("src", "lib", "wf-data", "sentinel-passive-templates.json");
  fs.writeFileSync(dest, JSON.stringify(out) + "\n");
  console.log(`saved ${dest} — 템플릿 ${labels.length}개`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
