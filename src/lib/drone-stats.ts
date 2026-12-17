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

/** 성급 → 액티브 스킬 레벨(1~8) — ★5마다 +1, ★35에서 8 (원본 표의 activeLvl) */
export function starActiveLv(star: number): number {
  const s = DRONE_STATS.stars[clampInt(star, 1, DRONE_STAR_MAX) - 1];
  return s ? s.activeLvl : 1;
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

/**
 * 액티브 스킬 급수(1~8)가 가리키는 성급 구간 [lo, hi].
 *
 * 드론 탭·상세 화면에는 성급 숫자가 없고 별 5칸만 그려지지만, `액티브 스킬 (N급)` 은 원본 표의
 * `activeLvl`(성급 4~5당 +1)이라 급수 하나로 성급을 4~5칸 폭으로 좁힐 수 있다.
 * 예) 7급 → 30~34성, 6급 → 25~29성, 1급 → 1~4성.
 */
export function starBandOfActiveLv(activeLv: number): [number, number] | null {
  const lv = clampInt(activeLv, 1, 8);
  const stars = DRONE_STATS.stars.filter((s) => s.activeLvl === lv).map((s) => s.star);
  if (!stars.length) return null;
  return [Math.min(...stars), Math.max(...stars)];
}

/** 성급 하나가 속한 액티브 급수 구간 [lo, hi] */
export function starBandOfStar(star: number): [number, number] | null {
  const row = DRONE_STATS.stars[clampInt(star, 1, DRONE_STAR_MAX) - 1];
  if (!row) return null;
  return starBandOfActiveLv(row.activeLvl);
}

/**
 * 화면에 성급 숫자도 표시 공격/HP 도 없을 때 쓰는 대표 성급 — 액티브 급수 구간의 가운데.
 * (7급 → 32성) 오차는 구간 폭의 절반(±2성 = ±20%p)이고, 호출부가 '추정'으로 표시한다.
 */
export function starEstimateFromActiveLv(activeLv: number): number | null {
  const band = starBandOfActiveLv(activeLv);
  if (!band) return null;
  return Math.round((band[0] + band[1]) / 2);
}

/**
 * 화면에 찍힌 표시 공격/HP 와 등급·레벨로 성급(1~35)을 역산한다.
 *
 * 표시값 = round(레벨 기본값 × (1 + 성급 statPct/100)) 이므로, 레벨 기본치 대비 비율이 곧 성급 배율이다.
 * 예: 궁수자리 SR Lv.102 기본 공격 1,880 · 표시 7,144 → 7144 / 1880 = 3.80 → 29성(+280%).
 * 화면에 성급 숫자가 없어 별 개수(최대 5개)만으로 5성(+40%)이라 잡히던 오인식을 바로잡는다.
 * 표시 공격·HP 가 없으면 null(추정하지 않는다). 가장 가까운 성급과의 오차가 3%를 넘으면 null.
 */
export function inferDroneStar(
  grade: string,
  level: number,
  shownAtk: number | null | undefined,
  shownHp: number | null | undefined,
): number | null {
  const hasAtk = typeof shownAtk === "number" && Number.isFinite(shownAtk) && shownAtk > 0;
  const hasHp = typeof shownHp === "number" && Number.isFinite(shownHp) && shownHp > 0;
  if (!hasAtk && !hasHp) return null;
  let best: number | null = null;
  let bestErr = Number.POSITIVE_INFINITY;
  for (let star = 1; star <= DRONE_STAR_MAX; star++) {
    const s = droneStat(grade, level, star);
    if (!s) return null;
    let err = 0;
    let n = 0;
    if (hasAtk && s.atk > 0) {
      err += Math.abs(s.atk - (shownAtk as number)) / (shownAtk as number);
      n++;
    }
    if (hasHp && s.hp > 0) {
      err += Math.abs(s.hp - (shownHp as number)) / (shownHp as number);
      n++;
    }
    if (!n) continue;
    err /= n;
    if (err < bestErr) {
      bestErr = err;
      best = star;
    }
  }
  if (best === null || bestErr > 0.03) return null;
  return best;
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
