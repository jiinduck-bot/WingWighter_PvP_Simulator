/**
 * 드론 레벨·성급 → 개별 공격/HP 계산.
 *
 * 근거: `src/lib/wf-data/drone-stats.json` (원본 `window.WF` data.js 의 drone_levels·drone_stars,
 * `scripts/gen-drone-stats.mjs` 로 생성). 표시값 = round(레벨 기본값 × (1 + 성급 statPct/100)).
 *
 * 2026-12-16 대조 — 실전 로그의 드론 탭 `공격`·`HP` 합계와 1원 단위 일치
 *   궁수자리 SR Lv.102 29성 → 7,144 / 42,864
 *   화로자리 SR Lv.200 31성 → 20,160 / 120,960
 *   거문고자리 SR Lv.82 25성 → 5,141 / 30,845   (합 32,445 / 194,669 = 18845 탭 표시)
 *   초병     N  Lv.1   26성 → 1,071 / 4,284     (합 28,375 / 168,108 = 18847 탭 표시)
 */

import raw from "./wf-data/drone-stats.json";

export type DroneGrade = "N" | "R" | "SR";

interface DroneStatTable {
  meta: { source: string; fetchedAt: string; note: string };
  levels: Record<DroneGrade, [number, number][]>;
  stars: { star: number; statPct: number; activeLvl: number; cells: number }[];
}

export const DRONE_STATS = raw as unknown as DroneStatTable;

export const DRONE_GRADES: DroneGrade[] = ["SR", "R", "N"];

export const DRONE_LEVEL_MAX = 200;
export const DRONE_STAR_MAX = DRONE_STATS.stars.length;

/** 성급 → statPct(%) */
export function starStatPct(star: number): number {
  const s = DRONE_STATS.stars[clampInt(star, 1, DRONE_STAR_MAX) - 1];
  return s ? s.statPct : 0;
}

/** 성급 → 액티브 스킬 레벨(1~8) */
export function starActiveLv(star: number): number {
  const s = DRONE_STATS.stars[clampInt(star, 1, DRONE_STAR_MAX) - 1];
  return s ? s.activeLvl : 1;
}

/** 성급 색 구간 — 35성을 5칸 × 7단계 색으로 나눈 게임 표기(1~7 노랑 … 29~35 빨강) */
export function starColorKo(star: number): string {
  const s = clampInt(star, 1, DRONE_STAR_MAX);
  if (s <= 7) return "노랑";
  if (s <= 14) return "초록";
  if (s <= 21) return "파랑";
  if (s <= 28) return "보라";
  return "빨강";
}

function clampInt(v: number, lo: number, hi: number): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

/** 개별 드론 표시 공격/HP (원본 표 × 성급 %) */
export function droneStat(grade: string, level: number, star: number): { atk: number; hp: number } | null {
  const g = (grade === "SR" || grade === "R" || grade === "N" ? grade : null) as DroneGrade | null;
  if (!g) return null;
  const rows = DRONE_STATS.levels[g];
  if (!rows || rows.length === 0) return null;
  const lv = clampInt(level, 1, Math.min(DRONE_LEVEL_MAX, rows.length));
  const [hp, atk] = rows[lv - 1];
  const k = 1 + starStatPct(star) / 100;
  return { atk: Math.round(atk * k), hp: Math.round(hp * k) };
}

/** 여러 드론의 합산 — 드론 탭에 찍히는 `공격`·`HP`(= 게임이 말하는 드론 DPS) */
export function droneTotals(
  picks: { grade: string; level: number; star: number }[],
): { atk: number; hp: number; count: number } {
  let atk = 0;
  let hp = 0;
  let count = 0;
  for (const p of picks) {
    const s = droneStat(p.grade, p.level, p.star);
    if (!s) continue;
    atk += s.atk;
    hp += s.hp;
    count += 1;
  }
  return { atk, hp, count };
}
