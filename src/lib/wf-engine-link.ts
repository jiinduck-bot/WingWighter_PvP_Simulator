/**
 * 공식 데이터 → 시뮬레이터 엔진(`sim-engine.ts`) 연결.
 *
 * 원칙
 *  1) 엔진에 **같은 의미의 입력 칸이 있는 효과만** 자동 반영한다. 숫자는 공식값을 그대로 쓴다.
 *     - 수령(Aqua Spirit)  최종 피해 감소 → `battleDr`
 *     - 광룡(Berserk Dragon) 최종 피해 감소 → `battleDr`
 *     - 무당벌레(Ladybug)  HP 30% 이하 1회 회복 → `repair`
 *     - 성사(Star Envoy)   연소 드론 연소 스택 → `seongsa` (+ `droneCd`)
 *     - 드론 Cooldown Cut   스킬 쿨 −x% → `droneCd`
 *     - 드론 Cheating Death 사망 회피 확률 → `cdSlots`
 *     - 센티넬 아크/격노/천공 → 엔진 센티넬 키(`arc`/`rage`/`sky`)
 *  2) 엔진에 채널이 없는 효과(피증·치료·센티넬 강화 등 41종)는 **숫자를 억지로 넣지 않고** 참고로만 보여 준다.
 *  3) 기존 실측 보정값(수령 +35 / 광룡 +18 / 무당벌레 패시브 +22)은 그대로 남겨 두어 프리셋 12/12 가 바뀌지 않는다.
 *     공식값은 그 위에 겹치지 않는다 — 픽이 있으면 픽 쪽을 쓴다.
 */

import {
  DRONE_BY_ID,
  PASSIVE_BY_CAT,
  SENTINEL_BY_ID,
  SPIRIT_BY_ID,
  displayName,
  passiveRow,
  round2,
  spiritSkillRow,
} from "./wf-db";
import type { PassiveGrade } from "./wf-db";
import type { SentinelKey } from "./sim-engine";
import { koOf } from "./wf-names";

/** 패시브 계열 표시명 — 인게임 한국어명이 있으면 `한국어 (English)` */
function passiveLabel(en: string): string {
  const ko = koOf("passive", en);
  return ko ? `${ko} (${en})` : en;
}

export interface SpiritPick {
  id: number;
  /** 기혼 레벨 Lv.0~60 (스킬 단계는 5레벨마다 +1) */
  level: number;
}

export interface DronePassivePick {
  cat: number;
  grade: PassiveGrade;
  level: number;
}

export interface DronePick {
  /** null = 빈 슬롯 */
  id: number | null;
  /** 액티브 스킬 레벨 1~8 (★5마다 +1) */
  activeLv: number;
  passives: DronePassivePick[];
}

export interface SentinelPick {
  id: number | null;
  /** 센티넬 레벨 (스킬 단계는 Lv.1/20/40/60/80) */
  level: number;
}

export interface LinkRow {
  /** applied = 엔진에 반영, ref = 참고(엔진 채널 없음), note = 주의 */
  kind: "applied" | "ref" | "note";
  label: string;
  official: string;
  engine: string;
}

/** 센티넬 레벨 → 스킬 단계 (Lv.1/20/40/60/80 → 1~5) */
export function sentinelSkillLevel(level: number): number {
  const lv = Math.max(1, Math.round(level));
  if (lv >= 80) return 5;
  if (lv >= 60) return 4;
  if (lv >= 40) return 3;
  if (lv >= 20) return 2;
  return 1;
}

const NUM = (tok: string | undefined): number => {
  if (!tok) return 0;
  const n = Number(String(tok).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** 엔진이 직접 모델링하는 기혼 4종 */
export const ENGINE_SPIRIT_IDS = [4, 7, 19, 37] as const;

export function isEngineSpirit(id: number): boolean {
  return (ENGINE_SPIRIT_IDS as readonly number[]).includes(id);
}

/** 픽에서 파생되는 엔진 기혼 키 */
export function engineKeyOfSpirit(id: number): "seongsa" | "suryeong" | "gwangryong" | "ladybug" | null {
  if (id === 7) return "seongsa";
  if (id === 4) return "suryeong";
  if (id === 19) return "gwangryong";
  if (id === 37) return "ladybug";
  return null;
}

export interface OfficialPatch {
  battleDr?: number;
  repair?: number;
  seongsa?: number;
  droneCd?: number;
  cdSlots?: number[];
  sentinel?: SentinelKey;
}

export interface OfficialResult {
  patch: OfficialPatch;
  rows: LinkRow[];
}

/**
 * 기혼 픽 → 엔진 패치.
 * @param picks 선택한 기혼(최대 3)
 * @param dronePicks 드론 픽(성사의 "연소 드론 3기" 조건 확인용)
 */
export function officialSpiritPatch(picks: SpiritPick[], dronePicks: DronePick[]): OfficialResult {
  const patch: OfficialPatch = {};
  const rows: LinkRow[] = [];
  let battleDr = 0;

  for (const pick of picks) {
    const s = SPIRIT_BY_ID.get(pick.id);
    if (!s) continue;
    const skillLv = Math.max(1, Math.min(13, Math.floor(Math.max(0, Math.min(60, pick.level)) / 5) + 1));
    const vals = spiritSkillRow(s, skillLv);

    if (pick.id === 4) {
      const v = NUM(vals[1]);
      if (v > 0) {
        battleDr += v;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 최종 피해 감소 ${v}%`,
          official: `스킬 ${skillLv} · HP ${vals[0]} 이하에서 발동(전투 종료까지)`,
          engine: "전투 피감(최상시 가정)",
        });
      }
    } else if (pick.id === 19) {
      const v = NUM(vals[0]);
      if (v > 0) {
        battleDr += v;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 최종 피해 감소 ${v}%`,
          official: `스킬 ${skillLv} · 전투 시작부터`,
          engine: "전투 피감",
        });
      }
    } else if (pick.id === 37) {
      const v = NUM(vals[1]);
      if (v > 0) {
        patch.repair = v;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 최대 HP의 ${v}% 회복`,
          official: `스킬 ${skillLv} · HP ${vals[0]} 이하에서 1회 (PvP 전용)`,
          engine: "비상 리페어(HP 30% 이하 1회)",
        });
      }
    } else if (pick.id === 7) {
      const burnDrones = dronePicks.filter((d) => d.id && DRONE_BY_ID.get(d.id)?.element === "Burning").length;
      const ok = burnDrones >= 3;
      patch.seongsa = 1;
      rows.push({
        kind: ok ? "applied" : "note",
        label: `${displayName(s.name)} · 연소 피해 증가 ${vals[0]} (최대 ${vals[1]}중첩)`,
        official: `스킬 ${skillLv} · 연소 드론 3기 조건 · 연소 강화가 약화보다 ${vals[2]} 앞설 때마다 확률 +${vals[3]} (최대 ${vals[4]})`,
        engine: ok
          ? "성사 연소 스택 ON"
          : `연소 드론 ${burnDrones}/3기 — 조건 미충족이면 발동하지 않음(엔진은 연소 강화·약화 차이로 확률 계산)`,
      });
    } else {
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · ${s.skillName}`,
        official: `스킬 ${skillLv}`,
        engine: "엔진 미반영(참고)",
      });
    }
  }

  if (battleDr > 0) patch.battleDr = battleDr;
  /* 성사는 실측 드론 쿨 1.9초와 함께 굴러간다(프리셋 real4·real5 와 동일) */
  if (patch.seongsa) patch.droneCd = 1.9;

  return { patch, rows };
}

/**
 * 드론 픽 → 엔진 패치.
 *  - Cooldown Cut(4) 합계 → 드론 스킬 쿨(3.0초 기준)
 *  - Cheating Death(7) → 슬롯별 사망 회피 확률
 */
/** Cooldown Cut(4) 패시브 합계 (%) */
export function cooldownCutSum(picks: DronePick[]): number {
  let sum = 0;
  for (const pick of picks) {
    if (!pick.id) continue;
    for (const p of pick.passives) {
      if (p.cat !== 4) continue;
      const fam = PASSIVE_BY_CAT.get(4);
      const row = fam ? passiveRow(fam, p.grade, p.level) : null;
      if (row) sum += round2(NUM(row.vals[0]));
    }
  }
  return round2(sum);
}

export function officialDronePatch(picks: DronePick[]): OfficialResult {
  const patch: OfficialPatch = {};
  const rows: LinkRow[] = [];
  const cdCut = cooldownCutSum(picks);
  const cdSlots: number[] = [0, 0, 0];

  picks.forEach((pick, i) => {
    if (!pick.id) return;
    const d = DRONE_BY_ID.get(pick.id);
    if (!d) return;
    for (const p of pick.passives) {
      const fam = PASSIVE_BY_CAT.get(p.cat);
      const row = fam ? passiveRow(fam, p.grade, p.level) : null;
      if (!fam || !row) continue;
      if (p.cat === 4) {
        rows.push({
          kind: "applied",
          label: `${displayName(d.name)} · 스킬 쿨 −${row.vals[0]}`,
          official: `${passiveLabel(fam.name)} · ${p.grade} L${p.level}${row.interp ? " (보간)" : ""}`,
          engine: "드론 쿨",
        });
      } else if (p.cat === 7) {
        const chance = NUM(row.vals[0]);
        if (i < 3) cdSlots[i] = chance;
        rows.push({
          kind: "applied",
          label: `${displayName(d.name)} · 사망 회피 ${row.vals[0]}`,
          official: `${passiveLabel(fam.name)} · ${p.grade} L${p.level}${row.interp ? " (보간)" : ""} · 회복 ${row.vals[1]}`,
          engine: `구사일생 슬롯 ${i + 1}`,
        });
      }
    }
  });

  if (cdCut > 0) {
    const cd = round2(3.0 * (1 - Math.min(90, cdCut) / 100));
    patch.droneCd = Math.max(1.0, cd);
    rows.push({
      kind: "applied",
      label: `드론 스킬 쿨 합계 −${round2(cdCut)}%`,
      official: "쿨감 패시브 합계",
      engine: `드론 쿨 ${Math.max(1.0, cd)}초 (기본 3.0초)`,
    });
  }
  if (cdSlots.some((v) => v > 0)) patch.cdSlots = cdSlots;

  return { patch, rows };
}

/** 센티넬 공식 id → 엔진 키. 효과 구조가 일치하는 3종만 연결한다. */
export function engineKeyOfSentinel(id: number | null): SentinelKey {
  if (id === 11) return "arc"; // Arcglow — 4초마다 회복 + 최종 피해 감소 창
  if (id === 5) return "rage"; // Doomblast — 회복 + 치료 강화 중첩
  if (id === 6) return "sky"; // Celestial Array — 자체 피해 + 상대 치유 감소
  return "other";
}

export function officialSentinelRows(pick: SentinelPick | null): LinkRow[] {
  if (!pick || !pick.id) return [];
  const s = SENTINEL_BY_ID.get(pick.id);
  if (!s) return [];
  const skillLv = sentinelSkillLevel(pick.level);
  const dam = s.dam[skillLv - 1] ?? s.dam[0] ?? 0;
  const key = engineKeyOfSentinel(pick.id);
  const rows: LinkRow[] = [];
  if (key === "arc") {
    const drPct = Math.round((s.buff?.effective["Final Damage Decrease"] ?? 0) * 100);
    rows.push({
      kind: "applied",
      label: `${displayName(s.name)} · ${s.cd}초마다 ${s.isHeal ? "회복" : "피해"} ${dam}%`,
      official: `스킬 ${skillLv} · 최종 피해 감소 ${drPct}% / 2초`,
      engine: "아크 감소 창(실측 18.7~24.3% 기본 20%)",
    });
  } else if (key === "rage") {
    rows.push({
      kind: "applied",
      label: `${displayName(s.name)} · ${s.cd}초마다 회복 ${dam}%`,
      official: `스킬 ${skillLv} · 치료 강화 중첩 ${s.buff?.maxStack ?? 1}`,
      engine: "격노 힐 ×1.29 · 치강 +50%",
    });
  } else if (key === "sky") {
    rows.push({
      kind: "applied",
      label: `${displayName(s.name)} · ${s.cd}초마다 피해 ${dam}%`,
      official: `스킬 ${skillLv} · 대상 치료 효과 −50% / 2초`,
      engine: "천공 자체딜·상대 치유 −28%",
    });
  } else {
    rows.push({
      kind: "ref",
      label: `${displayName(s.name)} · ${s.cd ?? "?"}초마다 ${s.isHeal ? "회복" : "피해"} ${dam}%`,
      official: `스킬 ${skillLv}`,
      engine: "엔진은 '기타'(힐 ×1.00·감소창 없음)로 계산",
    });
  }
  return rows;
}

/** 엔진 키 → 공식 센티넬 id (역방향, 표시용) */
export const ENGINE_SENTINEL_ID: Partial<Record<SentinelKey, number>> = {
  arc: 11,
  rage: 5,
  sky: 6,
};
