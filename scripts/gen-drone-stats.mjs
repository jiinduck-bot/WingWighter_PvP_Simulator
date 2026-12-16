/**
 * 드론 레벨·성급 표 생성기 — `window.WF` 데이터(data.js)에서 드론 기본 공격/HP 표를 뽑아
 * `src/lib/wf-data/drone-stats.json` 으로 옮긴다.
 *
 *   node scripts/gen-drone-stats.mjs ../.tmp/wfpub/data.js
 *
 * 원본 구조
 *   drone_levels[등급].levels[] = { level, hp, atk, ... }               (등급 N·R·SR, 각 1~200)
 *   drone_stars[star-1]        = { star, statPct, activeLvl, cells }    (1~35성, 성급당 +10%)
 * 표시 공격/HP = round(레벨 기본값 × (1 + statPct/100))
 * 2026-12-16 대조: 궁수자리 SR Lv.102 29성 = 7,144 / 42,864 · 화로자리 SR Lv.200 31성 = 20,160 / 120,960 ·
 *                거문고자리 SR Lv.82 25성 = 5,141 / 30,845 · 초병 N Lv.1 26성 = 1,071 / 4,284 (전부 1원 단위 일치)
 */
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2] || "../.tmp/wfpub/data.js";
const out = process.argv[3] || path.resolve(process.cwd(), "src/lib/wf-data/drone-stats.json");

const text = fs.readFileSync(src, "utf8");
const start = text.indexOf("{");
const json = JSON.parse(text.slice(start).replace(/;\s*$/, ""));

const dl = json.drone_levels;
const ds = json.drone_stars;
if (!dl || !ds) throw new Error("data.js 에 drone_levels / drone_stars 가 없습니다.");

const levels = {};
for (const grade of ["N", "R", "SR"]) {
  const g = dl[grade];
  if (!g) throw new Error(`drone_levels.${grade} 없음`);
  levels[grade] = g.levels.map((r) => [r.hp, r.atk]);
}

const stars = ds.map((r) => ({ star: r.star, statPct: r.statPct, activeLvl: r.activeLvl, cells: r.cells }));

const payload = {
  meta: {
    source: "window.WF (wingfighter.uy.sg data.js)",
    fetchedAt: "2026-12-16",
    note: "표시 공격/HP = round(레벨 기본값 × (1 + statPct/100)). 성급당 statPct +10%p, activeLvl 은 4성마다 +1.",
  },
  levels,
  stars,
};

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(payload));
const n = Object.values(levels).reduce((a, v) => a + v.length, 0);
console.log(`저장: ${out} — 등급 ${Object.keys(levels).join("/")} × 레벨 ${n}행 · 성급 ${stars.length}`);
