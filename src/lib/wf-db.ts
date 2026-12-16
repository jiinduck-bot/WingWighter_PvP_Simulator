/**
 * `숨은 변수` 공식 데이터 레이어 — wingfighter.uy.sg 디코딩 데이터(wfdb.json)를 타입 있는 형태로 읽는다.
 *
 * 숫자는 `scripts/gen-wfdb.mjs` 가 원본에서 그대로 옮긴 값이고,
 * 여기 있는 한국어 문장은 원문(영문) 효과 설명을 옮긴 것이다. 이름은 검증된 것만 한국어로 둔다(아래 KO_NAME).
 *
 * 원본에 없는 값은 만들지 않는다. 유일한 예외가 드론 패시브 1~7레벨의 중간값으로,
 * 원본이 등급별 L1·L7 만 주기 때문에 선형 보간하고 `interp` 로 표시한다.
 */

import raw from "./wf-data/wfdb.json";
import { KO_ATTR_LABEL, KO_NAME, displayName, koName } from "./wf-names";

export type PvpFlag = "on" | "off" | "only";

export interface WfMeta {
  source: string;
  pages: string[];
  gameVersion: string | null;
  dataUpdated: string | null;
  fetchedAt: string;
  counts: { spirits: number; drones: number; passives: number; sentinels: number; sentinelPassives?: number };
  pvp: { channels: number | null; live: number | null; dead: number | null; constants: Record<string, unknown> | null };
  measuredPassivePoints?: number;
}

export interface WfAttr {
  key: string;
  pool: string;
  label: string;
  pct: boolean;
  pvp: PvpFlag;
}

export interface WfSpirit {
  id: number;
  name: string;
  grade: string;
  skillName: string;
  /** `{0}~{4}` 자리표시자를 가진 원문 문장 */
  skillDesc: string;
  skillL1: string;
  skillMax: string;
  /** 13행(스킬 1~13단계) × 열 */
  skillLevels: string[][];
  attrs: WfAttr[];
  fetter: string;
  totalShards: number;
  /** [lv, skillLevel, a0, a1, a2, a3] */
  levels: (number | null)[][];
  pvp: PvpFlag;
  pvpNote: string;
}

export interface WfDrone {
  id: number;
  name: string;
  grade: string;
  element: "Electric" | "Reflect" | "Burning" | string;
  set: number;
  activeCd: number;
  activeDesc: string;
  activeMults: number[];
  atkOutPvP: number;
  atkOutPvE: number;
}

export type PassiveGrade = "Green" | "Blue" | "Purple" | "Orange";

export interface WfPassiveGrade {
  l1: string[];
  l7: string[];
  rows: { lv: number; vals: string[]; interp: boolean; measured?: boolean }[];
}

export interface WfPassive {
  cat: number;
  name: string;
  desc: string;
  onlyType: string | null;
  grades: Partial<Record<PassiveGrade, WfPassiveGrade>>;
  pvp: PvpFlag;
  pvpNote: string;
}

export interface WfSentinel {
  id: number;
  name: string;
  grade: string;
  family: string;
  /** 패시브 스킬 슬롯 수 — G1 · N1 · R2 · SR3 · SSR4 */
  slots: number;
  cd: number | null;
  dam: number[];
  isHeal: boolean;
  descL1: string;
  descL5: string;
  buff: {
    stats: string[];
    effective: Record<string, number>;
    maxStack: number | null;
    duration: number | null;
    permanent: boolean;
    uptime: number | null;
    self: Record<string, number>;
    enemy: Record<string, number>;
  } | null;
  pvp: PvpFlag;
  pvpNote: string;
}

export interface WfDb {
  meta: WfMeta;
  spirits: WfSpirit[];
  drones: WfDrone[];
  passives: WfPassive[];
  sentinels: WfSentinel[];
  /** 센티넬 패시브 스킬 18계열 — 등급 Blue/Purple/Orange × 1~10레벨 */
  sentinelPassives?: WfSentinelPassive[];
}

/** 센티넬 패시브 등급 — 드론 패시브와 달리 초록(Green)은 없다 */
export type SentinelPassiveGrade = "Blue" | "Purple" | "Orange";

export interface WfSentinelPassive {
  grp: number;
  name: string;
  attr: string;
  stat: string;
  side: string;
  pvpOnly: boolean;
  /** true 면 vals 가 비율(0.03 = 3%), false 면 평면 수치(atk·HP) */
  pct: boolean;
  vals: Partial<Record<SentinelPassiveGrade, number[]>>;
}

export const WF: WfDb = raw as unknown as WfDb;

export const META = WF.meta;

/* ── 조회 ─────────────────────────────────────────────────── */

export const SPIRIT_BY_ID = new Map(WF.spirits.map((s) => [s.id, s]));
export const DRONE_BY_ID = new Map(WF.drones.map((d) => [d.id, d]));
export const PASSIVE_BY_CAT = new Map(WF.passives.map((p) => [p.cat, p]));
export const SENTINEL_BY_ID = new Map(WF.sentinels.map((s) => [s.id, s]));
export const SENTINEL_PASSIVES: WfSentinelPassive[] = WF.sentinelPassives ?? [];
export const SENTINEL_PASSIVE_BY_GRP = new Map(SENTINEL_PASSIVES.map((p) => [p.grp, p]));
export const SENTINEL_PASSIVE_GRADES: SentinelPassiveGrade[] = ["Blue", "Purple", "Orange"];

/** 센티넬 패시브 한 칸의 값 — 등급·레벨(1~10)의 공개 데이터 수치 */
export function sentinelPassiveVal(
  p: WfSentinelPassive,
  grade: SentinelPassiveGrade,
  level: number,
): number | null {
  const arr = p.vals[grade];
  if (!arr || arr.length === 0) return null;
  const v = arr[Math.max(0, Math.min(arr.length - 1, Math.round(level) - 1))];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** `+50%` / `+200` 같은 표기용 문장 */
export function sentinelPassiveText(p: WfSentinelPassive, grade: SentinelPassiveGrade, level: number): string {
  const v = sentinelPassiveVal(p, grade, level);
  if (v === null) return "—";
  return p.pct ? `+${round2(v * 100)}%` : `+${round2(v)}`;
}

/** 센티넬 패시브 등급 한국어 (파랑·보라·주황) */
export const SENTINEL_PASSIVE_GRADE_KO: Record<SentinelPassiveGrade, string> = {
  Blue: "파랑",
  Purple: "보라",
  Orange: "주황",
};

export const PASSIVE_GRADES: PassiveGrade[] = ["Green", "Blue", "Purple", "Orange"];

export const GRADE_KO: Record<string, string> = {
  G: "G",
  N: "N",
  R: "R",
  SR: "SR",
  SSR: "SSR",
  UR: "UR",
  "UR+": "UR+",
};

export const PASSIVE_GRADE_KO: Record<PassiveGrade, string> = {
  Green: "초록",
  Blue: "파랑",
  Purple: "보라",
  Orange: "주황",
};

export const ELEMENT_KO: Record<string, string> = {
  Electric: "전기",
  Reflect: "반사",
  Burning: "연소",
};

/** 기혼 레벨 → 스킬 단계 (5레벨마다 1단계, Lv.0~60 → 스킬 1~13) */
export function skillLevelOf(spiritLevel: number): number {
  const lv = Math.max(0, Math.min(60, Math.round(spiritLevel)));
  return Math.max(1, Math.min(13, Math.floor(lv / 5) + 1));
}

/** `{0}` 자리표시자를 값 배열로 채운다 (원문·한국어 문장 공용) */
export function fill(template: string, vals: (string | number)[]): string {
  return String(template).replace(/\{(\d+)\}/g, (m, i: string) => {
    const v = vals[Number(i)];
    return v === undefined || v === null ? m : String(v);
  });
}

/** 기혼 스킬 원문 문장 (해당 스킬 단계) */
export function spiritSkillText(s: WfSpirit, skillLevel: number): string {
  const row = s.skillLevels[Math.max(0, Math.min(12, skillLevel - 1))] || [];
  return fill(s.skillDesc, row);
}

/** 기혼 스킬 수치 행 (스킬 1~13) */
export function spiritSkillRow(s: WfSpirit, skillLevel: number): string[] {
  return s.skillLevels[Math.max(0, Math.min(12, skillLevel - 1))] || [];
}

/** 해당 레벨의 4개 속성 라인 값 */
export function spiritAttrsAt(s: WfSpirit, level: number): { attr: WfAttr; value: number | null; text: string }[] {
  const row = s.levels.find((r) => r[0] === Math.max(0, Math.min(60, Math.round(level)))) || s.levels[0];
  return s.attrs.map((attr, i) => {
    const v = row ? (row[2 + i] as number | null) : null;
    return { attr, value: v, text: fmtAttr(v, attr) };
  });
}

export function attrLabelKo(attr: WfAttr): string {
  return KO_ATTR_LABEL[attr.label] ?? attr.label;
}

export function fmtAttr(v: number | null, attr: WfAttr): string {
  if (v === null || v === undefined) return "—";
  if (attr.pct) return `+${round2(v * 100)}%`;
  return `+${round2(v)}`;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** 패시브 한 등급의 1~7레벨 값 (L1·L7 은 원본, 중간은 보간) */
export function passiveRow(p: WfPassive, grade: PassiveGrade, level: number) {
  const g = p.grades[grade];
  if (!g) return null;
  return g.rows[Math.max(0, Math.min(6, Math.round(level) - 1))] || g.rows[0];
}

/** 패시브 값 문장 (원문/한국어 템플릿 공용) */
export function passiveText(template: string, vals: string[]): string {
  return fill(template, vals);
}

/** 센티넬 스킬의 피해(회복) %-of-ATK (스킬 1~5단계) */
export function sentinelDam(s: WfSentinel, skillLevel: number): number | null {
  const i = Math.max(0, Math.min(4, skillLevel - 1));
  return s.dam[i] ?? null;
}

/* ── 한국어 표기 ────────────────────────────────────────────
   이름 사전은 `wf-names.ts` 하나만 쓴다(인게임 화면에서 확인된 것만 채워져 있다). */
export { KO_NAME, koName, displayName };

/* ── 한국어 효과 문장 (원문 번역, {n} 자리표시자 유지) ── */
export const KO_SPIRIT_SKILL: Record<number, string> = {
  1: "{0}초마다, 받는 첫 공격을 회피하면 모든 적 피해 증가 {1}와 치료 강화 {2}를 얻는다. 최대 {3}중첩, 전투 종료까지 지속.",
  2: "적 HP가 {0} 이상일 때 모든 적 피해 증가 {1}.",
  3: "전투 시작 시 크리티컬 저항·전기 약화·연소 약화 {0}. 전투 종료까지 지속.",
  4: "HP가 처음으로 {0} 이하가 되면 최종 피해 감소 {1}. 전투 종료까지 지속.",
  5: "적 HP가 {0} 이하일 때 모든 적 피해 증가 {1}.",
  6: "{0}초마다 공격력의 {1} 피해를 준다.",
  7: "연소 드론 3기를 배치하면 그 드론들의 세 번째 스킬마다 확률로 연소 피해 증가 {0}를 얻는다(최대 {1}중첩). 대상의 연소 약화보다 연소 강화가 {2} 앞설 때마다 확률 +{3}, 최대 {4}.",
  8: "전투 시작 시 명중률 {0}과 반사 약화.",
  9: "{0}초마다 연소 강화 {1} 상승, 최대 {2}중첩. 전투 종료까지 지속.",
  10: "{0}초마다 반사 강화 {1} 상승, 최대 {2}중첩. 전투 종료까지 지속.",
  11: "전투 시작 {0}초 후 물리 방어 격파·에너지 방어 격파 {1}. 전투 종료까지 지속.",
  12: "전투 시작 시 전기 강화 {0}, {1}초간.",
  13: "{0}초마다 전투기·메인건·윙건·미사일의 첫 공격이 크리티컬이면 내 연소 3중첩을 해제하고 크리티컬 피해 {1} 상승. 최대 {2}중첩, 전투 종료까지 지속.",
  14: "반사 드론 3기를 배치하면 그 드론들의 세 번째 스킬마다 센티넬 협동 공격 확률이 생긴다. 대상의 반사 약화보다 반사 강화가 {0} 앞설 때마다 확률 +{1}, 최대 {2}.",
  15: "전투 시작 시 연소 피해 증가 {0}, 대상의 크리티컬 저항을 넘는 내 크리티컬률을 연소 크리티컬률로 전환. 크리티컬률 {1}당 연소 크리티컬률 {2}.",
  16: "전기 드론 3기를 배치하면 그 드론들의 세 번째 스킬마다 확률로 스킬 쿨타임 {0} 감소, 최대 {1}중첩(전투 종료까지). 대상의 전기 약화보다 전기 강화가 {2} 앞설 때마다 확률 +{3}, 최대 {4}.",
  17: "{0}초마다 받는 첫 공격을 회피하면 잃은 HP의 {1} 회복. (PvP 전용)",
  18: "{0}초마다 센티넬 강화 {1}, 최대 {2}중첩. 전투 종료까지 지속.",
  19: "전투 시작 후 최종 피해 감소 {0}. 전투 종료까지 지속.",
  20: "{0}초마다 받는 첫 공격을 회피하면 공격력의 {1} 피해를 준다.",
  21: "{0}초마다 {1} 확률로 공격력의 {2}만큼 HP 회복. (PvP 전용)",
  22: "{0}초마다 받는 첫 공격을 회피하면 센티넬 강화 {1}, 최대 {2}중첩. 전투 종료까지 지속.",
  23: "{0}초마다 전투기·메인건·윙건·미사일의 첫 공격이 크리티컬이면 모든 적 피해 증가 {1}, {2}초간.",
  24: "전기 드론 3기를 배치하면 그 드론들의 세 번째 스킬마다 확률로 추가 {0} 피해. 대상의 전기 약화보다 전기 강화가 {1} 앞설 때마다 확률 +{2}, 최대 {3}.",
  25: "{0}초마다 확률로 {1} 피해. 대상의 연소 약화보다 연소 강화가 {2} 앞설 때마다 확률 +{3}, 최대 {4}.",
  26: "센티넬이 액티브 스킬을 쓰면 추가 {0} 피해.",
  27: "{0}초마다 반사 강화 {1}, 최대 {2}중첩.",
  28: "센티넬이 액티브 스킬을 쓰면 추가 {0} 피해와 연소 강화 {1}, 최대 {2}중첩. 전투 종료까지 지속.",
  29: "HP가 {0} 이하가 되면 회피율 {1}, 치료 강화 {2}. 전투 종료까지 지속.",
  30: "전투 시작 시 센티넬 강화 {0}. 전투 종료까지 지속.",
  31: "HP가 처음으로 {0} 이하가 되면 모든 적 피해 증가 {1}, {2}초간.",
  32: "{0}초마다 공격력의 {1}만큼 HP 회복. (PvP 전용)",
  33: "전투 시작 {0}초 후 치료 강화 {1}. 전투 종료까지 지속.",
  34: "전투 시작 시 모든 적 피해 증가 {0}. 전투 종료까지 지속.",
  35: "전투 시작 시 최대 HP {0}. 전투 종료까지 지속. (PvP 전용)",
  36: "전투 시작 시 크리티컬 피해 {0}. 전투 종료까지 지속.",
  37: "HP가 처음으로 {0} 이하가 되면 최대 HP의 {1} 회복. (PvP 전용)",
  38: "전투 시작 시 크리티컬 저항 {0}. 전투 종료까지 지속.",
  39: "전투 시작 시 명중률 {0}. 전투 종료까지 지속.",
  40: "전투 시작 후 크리티컬률 {0}. 전투 종료까지 지속.",
  41: "전투 시작 후 전기 강화 {0}. 전투 종료까지 지속.",
  42: "전투 시작 후 연소 강화 {0}. 전투 종료까지 지속.",
  43: "전투 시작 후 반사 강화 {0}. 전투 종료까지 지속.",
  44: "전투 시작 시 보스 피해 증가 {0}. 전투 종료까지 지속.",
  45: "전투 시작 시 회피율 {0}. 전투 종료까지 지속.",
};

/** 드론 액티브 — 피해 %는 activeMults 로 단계별 표시, 아래는 고정 rider 효과 */
export const KO_DRONE_RIDER: Record<number, string> = {
  1: "전기 감전 부여 · 중첩마다 Draco 스킬 피해 +90% (최대 3중첩·5초)",
  2: "장착 드론 전체 전기 피해 +45% (전투 종료까지)",
  3: "장착 드론 전체 전기 피해 +25% · 전기 크리티컬 피해 +50% (전투 종료까지)",
  4: "적 드론 스킬 피해의 17% 반사(최대 3중첩·5초) · 드론 반사 피해 +30%(최대 3중첩·전투 종료까지)",
  5: "적 드론 스킬 피해의 17% 반사(최대 3중첩·5초) · 전투기 최대 HP +5%(최대 3중첩·전투 종료까지)",
  6: "반격 부여: 적 드론 스킬 피해의 17% 반사(최대 3중첩·5초) · 물리·에너지 방어 +100(최대 3중첩·전투 종료까지)",
  7: "연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 화염: 연소 피해 +25%×중첩(최대 6중첩·5초) · 적 실드 1중첩 해제",
  8: "피해량에 연소 중첩당 +5% · 연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 적 실드 1중첩 해제",
  9: "연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 모든 드론 스킬 쿨 −10%(전투 종료까지) · 적 실드 1중첩 해제",
  10: "장착 드론 전체 전기 피해 +15% (전투 종료까지)",
  11: "50% 확률로 2차 피해",
  12: "내가 연소 상태면 스킬 피해 +15%",
  13: "반격: 적 드론 스킬 피해의 13% 반사(최대 3중첩·5초)",
  14: "물리 실드: 받는 물리 피해 −20% (전투 종료까지)",
  15: "에너지 실드: 받는 에너지 피해 −20% (전투 종료까지)",
  16: "연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 모든 드론 연소 피해 +15%(전투 종료까지) · 70% 확률로 적 실드 1중첩 해제",
  17: "피해량에 연소 중첩당 +3.5% · 연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 70% 확률로 적 실드 1중첩 해제",
  18: "연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 적이 반격 상태면 연소 1중첩 추가 · 70% 확률로 적 실드 1중첩 해제",
  19: "이 드론 크리티컬률 +10% (전투 종료까지)",
  20: "이 드론 물리 방어 격파 +100 (전투 종료까지)",
  21: "이 드론 에너지 방어 격파 +100 (전투 종료까지)",
  22: "반격: 적 드론 스킬 피해의 10% 반사(최대 3중첩·5초)",
  23: "물리 실드: 받는 물리 피해 −10% (전투 종료까지)",
  24: "에너지 실드: 받는 에너지 피해 −10% (전투 종료까지)",
  25: "연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 이 드론 공격력 +100 · 50% 확률로 적 실드 1중첩 해제",
  26: "연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 20% 확률로 연소 1중첩 추가 · 50% 확률로 적 실드 1중첩 해제",
  27: "연소 부여(초당 70%×중첩, 최대 6중첩·5초) · 이 드론 크리티컬률 +10% · 50% 확률로 적 실드 1중첩 해제",
};

export const KO_PASSIVE: Record<number, string> = {
  1: "드론 스킬 피해 +{0} (전기 드론 전용)",
  2: "드론 반사 피해 +{0} (반사 드론 전용)",
  3: "드론 연소 피해 +{0} (연소 드론 전용)",
  4: "드론 스킬 쿨타임 −{0}",
  5: "장착 드론 전체 피해 +{0}",
  6: "적 드론에게 받는 피해 −{0}",
  7: "드론이 치명타를 받으면 {0} 확률로 사망 회피, 받은 피해의 {1} 회복 (PvP에서만·1회)",
  8: "보스에게 주는 드론 피해 +{0} (PvP 미적용)",
  9: "드론 일반 공격 피해 +{0}",
  10: "드론 일반 공격의 물리 피해 +{0}",
  11: "드론 일반 공격의 에너지 피해 +{0}",
  12: "드론 일반 공격 명중률 +{0}",
  13: "드론 일반 공격 크리티컬률 +{0}",
  14: "드론 일반 공격 크리티컬 피해 +{0}",
  15: "드론 일반 공격 속도 +{0}",
  16: "드론 일반 공격 탄환 크기 +{0} (PvP 미적용)",
  17: "드론 일반 공격 탄도 +{0}개 추가, 일반 공격 피해의 {1}",
  18: "전투 시작 {2}초간 드론 일반 공격 탄도 +{1}개, 일반 공격 피해의 {0}",
  19: "전투 시작 {1}초 후 드론 일반 공격 속도 +{0}",
  20: "드론 일반 공격이 소형 폭발을 일으킴 — 일반 공격·폭발 피해 +{0} (PvP 미적용)",
  21: "드론 일반 공격이 적 {1}명 관통, 일반 공격 피해의 {0} (PvP 미적용)",
  22: "드론 일반 공격이 {1}회 도탄, 일반 공격 피해의 {0} (PvP 미적용)",
  23: "드론 일반 공격이 대상 이동 속도 −{0} (PvP 미적용)",
};

/** 센티넬 rider (레벨에 따라 변하지 않는 고정값) */
export const KO_SENTINEL_RIDER: Record<number, string> = {
  1: "크리티컬률 +5% (최대 5중첩·전투 종료까지)",
  2: "전기 강화 +30% (전투 종료까지)",
  3: "반사 강화 +30% (전투 종료까지)",
  4: "연소 강화 +30%",
  5: "치료 강화 +10% (최대 5중첩·전투 종료까지) · 회복은 PvP 전용",
  6: "대상 치료 효과 −50%, 2초간",
  7: "",
  8: "회피율 +20% · 반사 강화 +20%, 2초간",
  9: "2초간 적 전기 강화 −30%, 내 전기 강화 +20%",
  10: "적이 연소 상태면 준 피해의 30% 회복 (PvP 전용)",
  11: "최종 피해 감소 +15%, 2초간 · 회복은 PvP 전용",
  12: "크리티컬률 +20%, 2초간",
  13: "연소 강화 +20%, 2초간",
  14: "반사 강화 +20%, 2초간 · 회복은 PvP 전용",
  15: "전기 강화 +20%, 2초간",
  16: "회피율 +20%, 2초간 · 회복은 PvP 전용",
  17: "대상 피해 증가 −20%, 2초간",
  18: "",
  19: "피해 증가 +20%, 2초간",
  20: "대상 피해 증가 −15%, 2초간",
  21: "피해 증가 +10%, 2초간 · 회복은 PvP 전용",
};

export function pvpBadge(flag: PvpFlag): { text: string; tone: "off" | "only" | "on" } {
  if (flag === "off") return { text: "PvP 미적용", tone: "off" };
  if (flag === "only") return { text: "PvP 전용", tone: "only" };
  return { text: "", tone: "on" };
}
