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
  SENTINEL_PASSIVE_BY_GRP,
  SENTINEL_PASSIVE_GRADE_KO,
  SPIRIT_BY_ID,
  displayName,
  passiveRow,
  round2,
  sentinelPassiveVal,
  spiritSkillRow,
} from "./wf-db";
import type { PassiveGrade, SentinelPassiveGrade } from "./wf-db";
import { CONST, type SentinelKey, type SentinelMods } from "./sim-engine";
import { koOf, KO_SENTINEL_ATTR, KO_SENTINEL_PASSIVE_NAME } from "./wf-names";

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
  /** 드론 레벨 1~200 — 개별 공격/HP 를 표에서 계산한다 */
  level?: number;
  /** 성급 1~35 (성급당 +10%) */
  star?: number;
  /** 화면에 찍힌 개별 공격/HP (있으면 계산값과 나란히 보여 준다) */
  shownAtk?: number | null;
  shownHp?: number | null;
}

export interface SentinelPick {
  id: number | null;
  /** 센티넬 레벨 (스킬 단계는 Lv.1/20/40/60/80) */
  level: number;
  /** 패시브 스킬 슬롯 — 등급별 G1 · N1 · R2 · SR3 · SSR4 칸 */
  passives?: SentinelPassivePick[];
}

export interface SentinelPassivePick {
  /** sentinel_passives 18계열의 grp (1~18) */
  grp: number;
  /** Blue · Purple · Orange (초록 없음) */
  grade: SentinelPassiveGrade;
  /** 1~10 */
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

/** 「모든 적에 대한 데미지 증가」를 주는 기혼 — 조건 없이 상시인 34(적영)만 엔진에 넣는다 */
export const ALL_DMG_UP_SPIRITS = new Set([1, 2, 5, 23, 31, 34]);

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
  /** 모든 적에 대한 데미지 증가 — 최종 피해 증가와 같은 분자 풀(2026-12-16) */
  allDmgUp?: number;
  /** 반사 %(층당) — 초병 등 반격 드론 */
  reflectPct?: number;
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
    } else if (pick.id === 34) {
      /* 적영 — 전투 시작부터 영구 「모든 적에 대한 데미지 증가」.
         2026-12-16 풀 구조 확정: 최종 피해 증가와 **같은 분자 풀**에 가산한다. */
      const v = NUM(vals[0]);
      if (v > 0) {
        patch.allDmgUp = round2((patch.allDmgUp ?? 0) + v);
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 모든 적에 대한 데미지 증가 +${v}%`,
          official: `스킬 ${skillLv} · 전투 시작부터 전투 종료까지`,
          engine: "최종 피해 증가와 같은 분자 풀",
        });
      }
    } else if (ALL_DMG_UP_SPIRITS.has(pick.id)) {
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · 모든 적에 대한 데미지 증가`,
        official: `스킬 ${skillLv} · ${s.skillName}`,
        engine: "조건부(회피·HP 구간·크리 발동) — 업타임 근거가 없어 엔진에 넣지 않음",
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

  /* 반격 드론 — 공개 rider 값(층당 %)을 반사 채널에 그대로 넣는다.
     초병 10%/층은 2026-12-16 실측 10.00%로 확인됐고, 나머지는 공개 데이터 값이다. */
  let refl = 0;
  picks.forEach((pick) => {
    if (!pick.id) return;
    const v = DRONE_REFLECT_PCT[pick.id];
    if (v && v > refl) refl = v;
  });
  if (refl > 0) {
    patch.reflectPct = refl;
    const who = picks
      .filter((p) => p.id && DRONE_REFLECT_PCT[p.id])
      .map((p) => displayName(DRONE_BY_ID.get(p.id as number)?.name ?? ""))
      .join(" · ");
    rows.push({
      kind: "applied",
      label: `${who} · 적 드론 스킬 피해의 ${refl}% 반사(최대 3층)`,
      official: "드론 액티브 rider",
      engine: `반사 ${refl}% × 층(1~3)`,
    });
  }

  return { patch, rows };
}

/** 반격(반사) 드론 — 공개 rider의 층당 반사 % */
export const DRONE_REFLECT_PCT: Record<number, number> = {
  4: 17, // 공작자리
  5: 17, // 극락조자리
  6: 17, // 두루미자리
  13: 13, // 나가
  22: 10, // 초병 — 2026-12-16 실측 10.00%
};

/* ── 센티넬: 공개 데이터 21종 → 엔진 ─────────────────────────
   2026-12-16 확정 구조
     · 액티브: `cd`초마다 공격력의 `dam[스킬단계]`% 회복(회복형) 또는 피해(공격형)
     · 패시브(rider): `buff.effective`(업타임 평균) 를 엔진 스탯 가산으로 옮긴다
     · 엔진에 채널이 없는 항목(전기 강화 등)은 숫자를 억지로 넣지 않고 참고로만 보여 준다
*/

/** 센티넬 rider 영문 키 → 엔진 스탯 필드 */
const SENT_RIDER_FIELD: Record<string, "crit" | "dodge" | "burnUp" | "reflectUp" | "healUp" | "dmgUp" | "dmgRed"> = {
  "Crit Rate": "crit",
  "Dodge Rate": "dodge",
  "Burning Enhancement": "burnUp",
  "Reflect Enhancement": "reflectUp",
  "Healing Enhancement": "healUp",
  "Damage Boost": "dmgUp",
};

/** rider 가산이 붙는 스탯의 한국어 표기 */
const SENT_FIELD_KO: Record<string, string> = {
  crit: "크리티컬률",
  dodge: "회피율",
  burnUp: "연소 강화",
  reflectUp: "반사 강화",
  healUp: "치료 강화",
  dmgUp: "최종 피해 증가",
  dmgRed: "최종 피해 감소",
};

/** 실측으로 확정된 센티넬 값 — 공개 데이터 계산보다 우선한다 */
const SENT_MEASURED: Record<number, SentinelMods> = {
  // 격노의 살육: 아크 대비 힐 ×1.29 (2026-11-27 실측, 공개 비율 4.8/3.6=1.33)
  5: { healBase: 1.29 },
};

/** 센티넬 패시브 스킬 18계열 → 엔진 스탯 필드. null = 엔진 채널 없음(참고 표시) */
const SENT_PASSIVE_FIELD: Record<number, keyof SentinelAdds | null> = {
  1: null, // Attack — 평면 공격력(atk#tgt70): 엔진에 공격력 합산 채널 없음(전투력·무기 공격 입력)
  2: "hp", // HP — 평면 최대 HP
  3: "critDmg",
  4: "critDmgRes",
  5: null, // Electric Enhancement — 엔진에 전기 채널 없음
  6: null, // Electric Decrease — 엔진에 전기 채널 없음
  7: "burnUp",
  8: "burnDown",
  9: "reflectUp",
  10: null, // Reflect Decrease — 엔진에 반사 피해 감소 채널 없음
  11: "crit",
  12: "critRes",
  13: "dodge",
  14: "acc",
  15: "sentUp",
  16: "sentDown",
  17: "healUp",
  18: "healDown",
};

const SENT_PASSIVE_FIELD_KO: Record<string, string> = {
  hp: "최대 HP",
  critDmg: "크리티컬 피해",
  critDmgRes: "크리티컬 피해 감소",
  burnUp: "연소 강화",
  burnDown: "연소 약화",
  reflectUp: "반사 강화",
  crit: "크리티컬률",
  critRes: "크리티컬 저항",
  dodge: "회피율",
  acc: "명중률",
  sentUp: "센티넬 강화",
  sentDown: "센티넬 약화",
  healUp: "치료 강화",
  healDown: "치료 약화",
};

export interface SentinelAdds {
  crit?: number;
  dodge?: number;
  burnUp?: number;
  reflectUp?: number;
  healUp?: number;
  dmgUp?: number;
  dmgRed?: number;
  hp?: number;
  critDmg?: number;
  critDmgRes?: number;
  burnDown?: number;
  critRes?: number;
  acc?: number;
  sentUp?: number;
  sentDown?: number;
  healDown?: number;
}

export interface SentinelApply {
  /** 엔진 센티넬 키(감소 창·자체 딜 채널 선택) */
  key: SentinelKey;
  /** 엔진 센티넬 정의에 덮어쓸 값 */
  mods: SentinelMods;
  /** rider 를 스탯 가산으로 옮긴 값(%) — 패시브 스킬 슬롯 값 포함 */
  adds: SentinelAdds;
  rows: LinkRow[];
  /** 액티브 스킬 값(표시용) */
  active: { cd: number; dam: number; isHeal: boolean; skillLv: number; gate: number };
}

/** 센티넬 공식 id → 엔진 키. 감소 창(아크)·자체 딜(천공)만 전용 채널을 쓴다. */
export function engineKeyOfSentinel(id: number | null): SentinelKey {
  if (id === 11) return "arc"; // 아크 라이트 — 4초마다 회복 + 최종 피해 감소 창
  if (id === 5) return "rage"; // 격노의 살육 — 회복 + 치료 강화
  if (id === 6) return "sky"; // 천공의 기기 — 자체 피해 + 상대 치유 감소
  if (id === 20) return "storm"; // 폭풍의 날개 — 힐 없이 피해
  return "other";
}

/**
 * 고른 센티넬의 액티브·패시브를 공개 데이터 값 그대로 엔진 입력으로 바꾼다.
 * 회복형은 아크 기준 회복량 비율(`dam/아크dam`)을 힐 기준으로 쓰고, 공격형은 힐 0.
 */
export function sentinelApply(pick: SentinelPick | null): SentinelApply | null {
  if (!pick || !pick.id) return null;
  const s = SENTINEL_BY_ID.get(pick.id);
  if (!s) return null;
  const key = engineKeyOfSentinel(pick.id);
  const skillLv = sentinelSkillLevel(pick.level);
  const gate = [1, 20, 40, 60, 80][skillLv - 1];
  const dam = round2(s.dam[skillLv - 1] ?? s.dam[0] ?? 0);
  const arc = SENTINEL_BY_ID.get(11);
  const arcDam = arc?.dam[skillLv - 1] ?? 3.6;

  const mods: SentinelMods = {};
  const adds: SentinelAdds = {};
  const rows: LinkRow[] = [];

  /* ── 액티브 ── */
  if (s.isHeal) {
    const ratio = SENT_MEASURED[pick.id]?.healBase ?? (arcDam > 0 ? round2(dam / arcDam) : 1);
    mods.healBase = ratio;
    rows.push({
      kind: "applied",
      label: `${displayName(s.name)} · ${s.cd}초마다 공격력의 ${dam}% 회복`,
      official: `스킬 ${skillLv}단계(해제 Lv.${gate}) · 아크 대비 회복 ${ratio}`,
      engine: `센티넬 힐 기준 ×${ratio}`,
    });
  } else {
    mods.healBase = 0;
    if (key === "sky") {
      mods.skill = CONST.SKY_K;
      mods.healCut = CONST.SKY_HEAL_CUT;
      rows.push({
        kind: "applied",
        label: `${displayName(s.name)} · ${s.cd}초마다 공격력의 ${dam}% 피해`,
        official: `스킬 ${skillLv}단계(해제 Lv.${gate}) · 대상 치료 효과 −50% / 2초`,
        engine: `자체 딜 ${CONST.SKY_K}/s · 상대 치유 −${round2(CONST.SKY_HEAL_CUT * 100)}%`,
      });
    } else {
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · ${s.cd}초마다 공격력의 ${dam}% 피해`,
        official: `스킬 ${skillLv}단계(해제 Lv.${gate})`,
        engine: "공격형 자체 딜은 실측 근거가 없어 엔진에 넣지 않음(힐 0으로 계산)",
      });
    }
  }

  /* ── 패시브(rider) ── */
  const buff = s.buff;
  if (buff) {
    for (const [k, v] of Object.entries(buff.effective)) {
      const pct = round2(v * 100);
      if (pct === 0) continue;
      if (k === "Final Damage Decrease") {
        /* 아크는 창(4초 주기·2.3초)으로 이미 모델링된다 */
        rows.push({
          kind: key === "arc" ? "applied" : "ref",
          label: `${displayName(s.name)} · 최종 피해 감소 +${round2((buff.self[k] ?? v) * 100)}%`,
          official: `${buff.duration ?? "?"}초 지속 · ${s.cd ?? "?"}초 주기(업타임 평균 ${pct}%)`,
          engine: key === "arc" ? "아크 감소 창(역수합산 풀 · 기본 20%)" : "감소 창 채널 없음",
        });
        continue;
      }
      const field = SENT_RIDER_FIELD[k];
      if (field) {
        adds[field] = round2((adds[field] ?? 0) + pct);
        const stackTxt = buff.maxStack && buff.maxStack > 1 ? ` · 최대 ${buff.maxStack}중첩(최대 +${round2((buff.self[k] ?? v) * 100)}%)` : "";
        const durTxt = buff.permanent ? "전투 종료까지" : buff.duration ? `${buff.duration}초` : "";
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · ${KO_SENTINEL_ATTR[k] ?? k} +${pct}%`,
          official: `패시브 · ${[durTxt, stackTxt.trim()].filter(Boolean).join(" ")}`.replace(/\s+/g, " ").trim(),
          engine: `${SENT_FIELD_KO[field]} +${pct}`,
        });
        continue;
      }
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · ${KO_SENTINEL_ATTR[k] ?? k} +${pct}%`,
        official: `패시브 · 업타임 평균`,
        engine: "엔진 채널 없음(참고)",
      });
    }
    /* 상대에게 거는 디버프 */
    for (const [k, v] of Object.entries(buff.enemy)) {
      const pct = round2(v * 100);
      if (pct === 0) continue;
      if (k === "Healing Enhancement") {
        const cut = round2(Math.abs(pct) * (buff.uptime ?? 1));
        mods.healCut = cut / 100;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 대상 치료 효과 ${pct}%`,
          official: `${buff.duration ?? "?"}초 · 업타임 평균 ${cut}%`,
          engine: `상대 치유 −${cut}%`,
        });
        continue;
      }
      if (k === "Damage Boost" && pct < 0) {
        /* 상대 피해 증가를 깎는 디버프 = 내가 그만큼 덜 맞는 것 → 최종 피해 감소로 환산 */
        const add = round2(Math.abs(pct) * (buff.uptime ?? 1));
        adds.dmgRed = round2((adds.dmgRed ?? 0) + add);
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 대상 피해 증가 ${pct}%`,
          official: `${buff.duration ?? "?"}초 · 업타임 평균 ${add}%`,
          engine: `최종 피해 감소 +${add} (환산)`,
        });
        continue;
      }
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · 대상 ${KO_SENTINEL_ATTR[k] ?? k} ${pct}%`,
        official: `패시브 · 업타임 평균`,
        engine: "엔진 채널 없음(참고)",
      });
    }
  }

  /* ── 패시브 스킬 슬롯 (센티넬 등급별 G1·N1·R2·SR3·SSR4칸) ──
     공개 데이터(sentinel_passives 18계열 × Blue/Purple/Orange × 1~10레벨)의 수치를 그대로 쓴다.
     엔진에 같은 의미의 스탯 칸이 있으면 가산하고, 없으면 숫자를 억지로 넣지 않고 참고로만 표시한다. */
  const slotCount = s.slots ?? 0;
  (pick.passives ?? []).slice(0, slotCount).forEach((pp, idx) => {
    const fam = SENTINEL_PASSIVE_BY_GRP.get(pp.grp);
    if (!fam) return;
    if (!["Blue", "Purple", "Orange"].includes(pp.grade)) return;
    const val = sentinelPassiveVal(fam, pp.grade as SentinelPassiveGrade, pp.level);
    if (val === null) return;
    const koName = KO_SENTINEL_PASSIVE_NAME[fam.name] ?? fam.name;
    const num = fam.pct ? round2(val * 100) : round2(val);
    const valTxt = fam.pct ? `+${num}%` : `+${num}`;
    const official = `${koName} (${fam.name}) · ${SENTINEL_PASSIVE_GRADE_KO[pp.grade as SentinelPassiveGrade]} L${pp.level}${fam.pvpOnly ? " · PvP 전용" : ""}`;
    const field = SENT_PASSIVE_FIELD[fam.grp] ?? null;
    if (!field) {
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · 패시브 ${idx + 1} ${koName} ${valTxt}`,
        official,
        engine: "엔진 채널 없음(참고)",
      });
      return;
    }
    adds[field] = round2((adds[field] ?? 0) + num);
    rows.push({
      kind: "applied",
      label: `${displayName(s.name)} · 패시브 ${idx + 1} ${koName} ${valTxt}`,
      official,
      engine: `${SENT_PASSIVE_FIELD_KO[field]} +${num}`,
    });
  });

  return { key, mods, adds, rows, active: { cd: s.cd ?? 0, dam, isHeal: s.isHeal, skillLv, gate } };
}

/** 종전 호출부 호환 — 센티넬 연동 줄만 */
export function officialSentinelRows(pick: SentinelPick | null): LinkRow[] {
  return sentinelApply(pick)?.rows ?? [];
}

/** 엔진 키 → 공식 센티넬 id (역방향, 표시용) */
export const ENGINE_SENTINEL_ID: Partial<Record<SentinelKey, number>> = {
  arc: 11,
  rage: 5,
  sky: 6,
};
