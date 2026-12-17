/**
 * 레벨 뱃지 숫자 템플릿 생성 — `src/lib/wf-data/level-digits.json`
 *
 *   npm run gen:level-digits
 *
 * 유저 확인값이 있는 화면만 쓴다(추정 금지):
 *   · 드론 패시브 5칸 — 2026-12-17 스크린샷 1000018978(극락조자리 5·3·2·3·3),
 *     1000018912·1000018914(화로자리 6·7·7·4·7 = 31성, 유저 확정 합 규칙)
 *   · 센티넬 4칸 — scripts/fixtures/sentinel-18960.jpg (모두 Lv.10, 유저 확인값) → 0·1
 * 드론 레벨 숫자는 1~7 이면 충분하고, 센티넬은 10까지라 0·1 이 함께 필요하다.
 *
 * 글리프는 `level-digits.ts` 의 extractBadgeGlyphs 와 **같은 전처리**(높이 정규화 16×24)로 뽑고,
 * 같은 숫자의 여러 예시를 평균해 노이즈를 줄인다.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { detectDronePassiveRowsFromRgb } from "../src/lib/drone-vision";
import { detectSentinelRowsFromRgb } from "../src/lib/sentinel-vision";
import { extractBadgeGlyphs, findBadge, glyphToHex, toGrayBuffer } from "../src/lib/level-digits";

const root = path.resolve(__dirname, "../..");
/** 드론 배지 기하 — 아이콘 고리 반지름 R 기준(2026-12-17 스크린샷 실측) */
const OFF_BX = 0.69;
const OFF_BY = 0.7;
const BADGE_R_FRAC = 0.283;
/** 레벨 숫자를 읽을 해상도 상한 — 이보다 큰 이미지는 줄여서 읽는다 */
const LEVEL_MAX_WIDTH = 1200;

interface DroneSource {
  kind: "drone";
  file: string;
  /** 줄 순서대로 각 줄의 5칸 레벨(유저 확인값) */
  rows: number[][];
}
interface SentinelSource {
  kind: "sentinel";
  file: string;
  /** 칸 순서대로 레벨(유저 확인값) */
  levels: number[];
}
type Source = DroneSource | SentinelSource;

const SOURCES: Source[] = [
  { kind: "drone", file: "attachments/2026-12-17/1000018978-4451d6846270411b871e41aaa0205b98.jpg", rows: [[5, 3, 2, 3, 3]] },
  { kind: "drone", file: "attachments/2026-12-17/1000018912-1a94c97d643a469b9c96f09ae9f4939e.jpg", rows: [[6, 7, 7, 4, 7]] },
  { kind: "sentinel", file: "scripts/fixtures/sentinel-18960.jpg", levels: [10, 10, 10, 10] },
];

function resolveFile(file: string) {
  if (path.isAbsolute(file)) return file;
  /* attachments/ 는 워크스페이스 루트, scripts/ 는 저장소 루트 기준 */
  return file.startsWith("attachments/") ? path.join(root, file) : path.join(__dirname, "..", file);
}

async function decode(file: string, width: number, resize: boolean) {
  const buf = fs.readFileSync(resolveFile(file));
  const pipeline = sharp(buf);
  if (resize) pipeline.resize({ width });
  const res = await pipeline.toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { rgb: res.data, W: res.info.width, H: res.info.height };
}

function normalize(v: Float32Array): Float32Array {
  let mu = 0;
  for (const x of v) mu += x;
  mu /= v.length;
  let n2 = 0;
  for (let i = 0; i < v.length; i++) {
    v[i] -= mu;
    n2 += v[i] * v[i];
  }
  const n = Math.sqrt(Math.max(1e-9, n2));
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

async function main() {
  const perDigit = new Map<number, Float32Array[]>();
  const add = (digit: number, glyphs: Float32Array[], where: string) => {
    if (glyphs.length !== 1) {
      console.log(`  skip ${where} — 글리프 ${glyphs.length}개(한 자리만 쓴다)`);
      return;
    }
    if (!perDigit.has(digit)) perDigit.set(digit, []);
    perDigit.get(digit)!.push(normalize(Float32Array.from(glyphs[0])));
    console.log(`  + ${digit} ← ${where}`);
  };

  for (const src of SOURCES) {
    console.log(`\n[${src.kind}] ${src.file}`);
    /* 줄·칸 검출은 600px 정규화 이미지에서(운영과 같은 경로) */
    const small = await decode(src.file, 600, true);
    if (src.kind === "drone") {
      const rows = detectDronePassiveRowsFromRgb(small.rgb, small.W, small.H);
      console.log(`  rows ${rows.length} (기대 ${src.rows.length})`);
      const big = await decode(src.file, 0, false);
      const width = Math.min(big.W, LEVEL_MAX_WIDTH);
      const level = width === big.W ? big : await decode(src.file, width, true);
      const k = level.W / small.W;
      const R = 0.0532 * level.W;
      const gray = toGrayBuffer(level.rgb, level.W, level.H);
      rows.forEach((row, ri) => {
        const want = src.rows[ri];
        if (!want) return;
        row.slots.forEach((s, si) => {
          const digit = want[si];
          if (!digit) return;
          const bx = s.cx * k - OFF_BX * R;
          const by = s.cy * k + OFF_BY * R;
          const rb = BADGE_R_FRAC * R;
          const glyphs = extractBadgeGlyphs(level.rgb, level.W, level.H, bx, by, rb, gray);
          add(digit, glyphs, `${path.basename(src.file)} 줄${ri} 칸${si}`);
        });
      });
    } else {
      const rows = detectSentinelRowsFromRgb(small.rgb, small.W, small.H);
      console.log(`  rows ${rows.length}`);
      const big = await decode(src.file, 0, false);
      const width = Math.min(big.W, LEVEL_MAX_WIDTH);
      const level = width === big.W ? big : await decode(src.file, width, true);
      const k = level.W / small.W;
      const gray = toGrayBuffer(level.rgb, level.W, level.H);
      rows.forEach((row, ri) => {
        row.slots.forEach((s, si) => {
          const want = src.levels[si];
          if (!want) return;
          const b = findBadge(level.rgb, level.W, level.H, s.cx * k, s.cy * k, 0.62 * 0.05 * level.W, "tl");
          const glyphs = extractBadgeGlyphs(level.rgb, level.W, level.H, b.x, b.y, b.r, gray);
          const text = String(want);
          if (glyphs.length !== text.length) {
            console.log(`  skip ${path.basename(src.file)} 칸${si} — 글리프 ${glyphs.length}개(기대 ${text.length})`);
            return;
          }
          glyphs.forEach((g, gi) => add(Number(text[gi]), [g], `${path.basename(src.file)} 칸${si} '${text[gi]}'`));
        });
      });
    }
  }

  /* 같은 숫자 평균 → 정규화 → int8 hex */
  const digits: Record<string, string> = {};
  const counts: string[] = [];
  for (const digit of [...perDigit.keys()].sort()) {
    const list = perDigit.get(digit)!;
    const sum = new Float32Array(list[0].length);
    for (const v of list) for (let i = 0; i < v.length; i++) sum[i] += v[i] / list.length;
    digits[String(digit)] = glyphToHex(normalize(sum));
    counts.push(`${digit}×${list.length}`);
  }

  const out = {
    w: 16,
    h: 24,
    scale: 100,
    digits,
    source: `2026-12-17 유저 확인 화면 — 드론 패시브(1000018978 5·3·2·3·3, 1000018912·8914 6·7·7·4·7) + 센티넬 Lv.10 → 숫자 ${counts.join(" ")}`,
  };
  const file = path.join(__dirname, "../src/lib/wf-data/level-digits.json");
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(`\nwrote ${path.relative(root, file)} — ${Object.keys(digits).join("·")} (${counts.join(" ")})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
