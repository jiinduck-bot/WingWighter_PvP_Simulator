import type { SentinelKey } from "./sim-engine";

export type FieldKey =
  | "cp"
  | "hp"
  | "physBreak"
  | "physDef"
  | "engBreak"
  | "engDef"
  | "mainAtk"
  | "wingAtk"
  | "missileAtk"
  | "mainDmgUp"
  | "wingDmgUp"
  | "missileDmgUp"
  | "mainAs"
  | "wingAs"
  | "missileAs"
  | "acc"
  | "dodge"
  | "crit"
  | "critRes"
  | "critDmg"
  | "critDmgRes"
  | "dmgUp"
  | "dmgRed"
  | "pvpUp"
  | "pvpDown"
  | "allDmgDown"
  | "healUp"
  | "healDown"
  | "sentUp"
  | "sentDown"
  | "burnUp"
  | "burnDown"
  | "reflectUp"
  | "battleDr"
  | "seongsa"
  | "droneCd"
  | "passive"
  | "reflectPct"
  | "shield"
  | "repair"
  | "arcDr"
  | "fighterOnly"
  | "fighterDmg"
  | "fighterGap"
  | "allDmgUp"
  | "critStack"
  | "mainCritDmg"
  | "wingCritDmg"
  | "missileCritDmg"
  | "mainCritDmgRes"
  | "wingCritDmgRes"
  | "missileCritDmgRes"
  | "droneAtkTotal"
  | "droneHpTotal";

export interface FieldDef {
  key: FieldKey;
  /** 게임 스탯 화면 표기 */
  label: string;
  /** 좁은 칸용 짧은 표기 */
  short: string;
  /** 스탯 화면에 실제로 찍히는 항목 (AI 판독 대상) */
  sheet: boolean;
  int?: boolean;
  advanced?: boolean;
  unit?: string;
  /** v5 무기 정밀 입력 묶음 */
  group?: "weapon";
}

export const FIELDS: FieldDef[] = [
  { key: "cp", label: "전투력", short: "전투력", sheet: true, int: true },
  { key: "hp", label: "최대 HP", short: "HP", sheet: true, int: true },
  { key: "physBreak", label: "물리 방어 격파", short: "물격파", sheet: true },
  { key: "physDef", label: "물리 방어", short: "물방", sheet: true },
  { key: "engBreak", label: "에너지 방어 격파", short: "에격파", sheet: true },
  { key: "engDef", label: "에너지 방어", short: "에방", sheet: true },
  { key: "mainAtk", label: "메인건 공격", short: "메인공", sheet: true, int: true, group: "weapon" },
  { key: "wingAtk", label: "윙건 공격", short: "윙공", sheet: true, int: true, group: "weapon" },
  { key: "missileAtk", label: "미사일 공격", short: "미사일공", sheet: true, int: true, group: "weapon" },
  { key: "mainDmgUp", label: "메인건 피해 증가", short: "메인피증", sheet: true, unit: "%", group: "weapon" },
  { key: "wingDmgUp", label: "윙건 피해 증가", short: "윙피증", sheet: true, unit: "%", group: "weapon" },
  { key: "missileDmgUp", label: "미사일 피해 증가", short: "미사일피증", sheet: true, unit: "%", group: "weapon" },
  { key: "mainAs", label: "메인건 공격 속도", short: "메인공속", sheet: true, unit: "%", group: "weapon" },
  { key: "wingAs", label: "윙건 공격 속도", short: "윙공속", sheet: true, unit: "%", group: "weapon" },
  { key: "missileAs", label: "미사일 공격 속도", short: "미사일공속", sheet: true, unit: "%", group: "weapon" },
  { key: "acc", label: "명중률", short: "명중", sheet: true, unit: "%" },
  { key: "dodge", label: "회피율", short: "회피", sheet: true, unit: "%" },
  { key: "crit", label: "크리티컬률", short: "크리", sheet: true, unit: "%" },
  { key: "critRes", label: "크리티컬 저항", short: "크리저항", sheet: true, unit: "%" },
  { key: "critDmg", label: "크리티컬 피해", short: "크피해", sheet: true, unit: "%" },
  { key: "critDmgRes", label: "크리티컬 피해 감소", short: "크피감", sheet: true, unit: "%" },
  { key: "dmgUp", label: "최종 피해 증가", short: "피증", sheet: true, unit: "%" },
  { key: "dmgRed", label: "최종 피해 감소", short: "피감", sheet: true, unit: "%" },
  { key: "pvpUp", label: "PVP 데미지", short: "PVP데미지", sheet: true, unit: "%" },
  { key: "pvpDown", label: "PVP 피해 감소", short: "PVP피감", sheet: true, unit: "%" },
  { key: "allDmgDown", label: "모든 적 피해 감소", short: "모든적피감", sheet: true, unit: "%" },
  /** 모든 적에 대한 데미지 증가 — 적영 등 기혼이 이 분자 풀에 합산된다(판독 대상 아님) */
  { key: "allDmgUp", label: "모든 적에 대한 데미지 증가", short: "모든적피증", sheet: false, advanced: true, unit: "%" },
  { key: "healUp", label: "치료 강화", short: "치강", sheet: true, unit: "%" },
  { key: "healDown", label: "치료 약화", short: "치약", sheet: true, unit: "%" },
  { key: "sentUp", label: "센티넬 강화", short: "센강", sheet: true, unit: "%" },
  { key: "sentDown", label: "센티넬 약화", short: "센약", sheet: true, unit: "%" },
  { key: "burnUp", label: "연소 강화", short: "연강", sheet: true, unit: "%" },
  { key: "burnDown", label: "연소 약화", short: "연약", sheet: true, unit: "%" },
  { key: "reflectUp", label: "반사 강화", short: "반강", sheet: true, unit: "%" },
  { key: "battleDr", label: "전투 피감버프", short: "피감버프", sheet: false, advanced: true, unit: "%" },
  { key: "seongsa", label: "성사 (0/1)", short: "성사", sheet: false, advanced: true },
  { key: "droneCd", label: "연소 드론 쿨", short: "드론쿨", sheet: false, advanced: true, unit: "s" },
  { key: "passive", label: "패시브 회복", short: "패시브", sheet: false, advanced: true, unit: "HP%" },
  { key: "shield", label: "수령 실드", short: "수령실드", sheet: false, advanced: true, unit: "%" },
  { key: "repair", label: "비상 리페어", short: "리페어", sheet: false, advanced: true, unit: "%" },
  { key: "reflectPct", label: "스킬타 반사", short: "반사%", sheet: false, advanced: true, unit: "%" },
  { key: "arcDr", label: "아크창 피감", short: "아크창", sheet: false, advanced: true, unit: "%" },
  // v5.1 빈 슬롯 — 무기 슬롯을 비우고 전투기 본체만 쏘는 세팅
  { key: "fighterOnly", label: "무기 미장착 (0/1)", short: "빈슬롯", sheet: false, int: true, group: "weapon" },
  { key: "fighterDmg", label: "전투기 1발 피해", short: "전투기1발", sheet: false, int: true, group: "weapon" },
  { key: "fighterGap", label: "전투기 주기", short: "전투기주기", sheet: false, unit: "s", group: "weapon" },
  /* 2026-12-16 확정 크리 배율 — 무기별 크리티컬 피해 / 피해 감소(무기 상세 화면) */
  { key: "critStack", label: "와랑 중첩 (크리 +0.105/중첩)", short: "와랑", sheet: false, advanced: true, int: true, group: "weapon" },
  { key: "mainCritDmg", label: "메인건 크리티컬 피해", short: "메인크피", sheet: false, unit: "%", group: "weapon" },
  { key: "wingCritDmg", label: "윙건 크리티컬 피해", short: "윙크피", sheet: false, unit: "%", group: "weapon" },
  { key: "missileCritDmg", label: "미사일 크리티컬 피해", short: "미사일크피", sheet: false, unit: "%", group: "weapon" },
  { key: "mainCritDmgRes", label: "메인건 크리 피해 감소", short: "메인크피감", sheet: false, unit: "%", group: "weapon" },
  { key: "wingCritDmgRes", label: "윙건 크리 피해 감소", short: "윙크피감", sheet: false, unit: "%", group: "weapon" },
  { key: "missileCritDmgRes", label: "미사일 크리 피해 감소", short: "미사일크피감", sheet: false, unit: "%", group: "weapon" },
  /* 드론 탭에 찍히는 합계(공격 = 게임이 말하는 드론 DPS). 레벨·성급을 알면 계산값이 이 자리를 대신한다 */
  { key: "droneAtkTotal", label: "드론 총공격 (탭 합계)", short: "드론총공", sheet: false, int: true },
  { key: "droneHpTotal", label: "드론 총 HP (탭 합계)", short: "드론총HP", sheet: false, int: true },
];

export const FIELD_MAP: Record<FieldKey, FieldDef> = FIELDS.reduce(
  (acc, f) => {
    acc[f.key] = f;
    return acc;
  },
  {} as Record<FieldKey, FieldDef>,
);

/** 스탯 화면에 찍히는 항목 (AI 판독·누락 표시 대상) */
export type SheetKey = Exclude<
  FieldKey,
  | "battleDr"
  | "seongsa"
  | "droneCd"
  | "passive"
  | "reflectPct"
  | "shield"
  | "repair"
  | "arcDr"
  | "fighterOnly"
  | "fighterDmg"
  | "fighterGap"
  | "allDmgUp"
  | "critStack"
  | "mainCritDmg"
  | "wingCritDmg"
  | "missileCritDmg"
  | "mainCritDmgRes"
  | "wingCritDmgRes"
  | "missileCritDmgRes"
  | "droneAtkTotal"
  | "droneHpTotal"
>;

export const SHEET_FIELDS = FIELDS.filter((f) => f.sheet) as (FieldDef & { key: SheetKey })[];
export const SHEET_KEYS: SheetKey[] = SHEET_FIELDS.map((f) => f.key);
export const ALL_KEYS = FIELDS.map((f) => f.key);

export const SENTINEL_OPTIONS: { key: SentinelKey; label: string; hint: string }[] = [
  { key: "arc", label: "아크 라이트", hint: "힐 기준 ×1.00" },
  { key: "rage", label: "격노의 살육", hint: "힐 기준 ×1.29 · 치강 +50%" },
  { key: "storm", label: "폭풍의 날개", hint: "힐 0 · 피증 +6%" },
  { key: "sky", label: "천공의 기기", hint: "자체 딜 · 상대 힐 −28%" },
  { key: "other", label: "기타 · 미장착", hint: "힐 기준 ×1.00" },
  { key: "none", label: "센티넬 없음", hint: "힐 0 · 아크 창 없음" },
];

export type SpiritKey = "seongsa" | "ladybug" | "suryeong" | "gwangryong";

export interface SpiritDef {
  key: SpiritKey;
  label: string;
  effect: string;
  detail: string;
}

/**
 * 기혼 4종 → 엔진 파라미터 환산.
 * 성사: 연소 드론 스택(seongsa=1, 드론 쿨 1.9s) — 실측 프리셋 real4·real5와 동일
 * 무당벌레: 패시브 회복 +22%p — 엔진 역전 처방의 실측 보정 상수
 * 수령: 전투 피감 +35% (Lv.17) — 2026-11-23 4조합 실측
 * 광룡: 전투 피감 +18% (Lv.22) — 2026-11-23 4조합 실측
 */
export const SPIRITS: SpiritDef[] = [
  { key: "seongsa", label: "성사", effect: "연소 스택 ON · 드론쿨 1.9s", detail: "열에너지 난류 — 드론 스킬 3회마다 연소 피해 +35% (최대 5중첩)" },
  { key: "ladybug", label: "무당벌레", effect: "패시브 회복 +22%p", detail: "전투 중 상시 회복. 빠지면 같은 딜에도 유지력으로 격추된다" },
  { key: "suryeong", label: "수령", effect: "전투 피감 +35%", detail: "Lv.17 기준. 2026-11-23 수령 유무 4조합 실측값" },
  { key: "gwangryong", label: "광룡", effect: "전투 피감 +18%", detail: "Lv.22 기준. 2026-11-23 4조합 실측값" },
];

export interface CdQuick {
  label: string;
  slots: [number, number, number];
}

/** 실측에 나온 구사일생 조합 바로가기 */
export const CD_QUICKS: CdQuick[] = [
  { label: "없음 0%", slots: [0, 0, 0] },
  { label: "파랑4 7.5%", slots: [7.5, 0, 0] },
  { label: "보라7 14%", slots: [14, 0, 0] },
  { label: "주황7 35%", slots: [35, 0, 0] },
  { label: "주황7+파랑4 39.9%", slots: [35, 7.5, 0] },
  { label: "주황7+보라7 44.1%", slots: [35, 14, 0] },
];
