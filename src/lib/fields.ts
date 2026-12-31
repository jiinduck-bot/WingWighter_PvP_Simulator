import type { SentinelKey } from "./sim-engine";

/**
 * 인게임 '속성 정보' 창의 섹션 — 2026-12-16 유저 스샷 4장으로 확정한 순서.
 * 창은 항상 `기본 속성 → 전투 속성 → 전투 저항 → 특수 속성` 순으로 나온다.
 */
export type SectionKey = "basic" | "combat" | "resist" | "special";

export interface SectionDef {
  key: SectionKey;
  label: string;
}

/** 화면·판독 모두 이 순서 하나만 쓴다 (인게임과 1:1) */
export const SECTIONS: SectionDef[] = [
  { key: "basic", label: "기본 속성" },
  { key: "combat", label: "전투 속성" },
  { key: "resist", label: "전투 저항" },
  { key: "special", label: "특수 속성" },
];

/** PvP 계산에 실제로 들어가는 항목 (기존 엔진 입력 그대로) */
export type CoreKey =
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
  | "mainCritDmg"
  | "wingCritDmg"
  | "missileCritDmg"
  | "mainCritDmgRes"
  | "wingCritDmgRes"
  | "missileCritDmgRes";

/**
 * 표시·저장만 하고 PvP 계산에는 넣지 않는 참고 행 (인게임 창에는 있는 행).
 * 2026-12-16 유저 지시: "실제 pvp계산에 들어가든 안들어가든 이 스탯창은 이 순서대로 읽어서 디스플레이".
 * 값은 초안에 그대로 저장되지만 `draftToRaw`가 엔진 입력에서 제외한다(계산 결과 불변).
 */
export type ViewKey =
  | "viewElecUp"
  | "viewElecDown"
  | "viewReflectDown"
  | "viewAllDmgUp"
  | "viewAirDmgUp"
  | "viewAirDmgDown"
  | "viewGroundDmgUp"
  | "viewGroundDmgDown"
  | "viewBossDmgUp"
  | "viewBossDmgDown"
  | "viewMissileTakenDown"
  | "viewEliteDmgUp"
  | "viewEliteDmgDown"
  | "viewNormalDmgUp"
  | "viewNormalDmgDown"
  | "viewMainTakenDown"
  | "viewWingTakenDown"
  | "viewMainCritRate"
  | "viewMainCritRes"
  | "viewWingCritRate"
  | "viewWingCritRes"
  | "viewMissileCritRate"
  | "viewMissileCritRes"
  | "viewAirAtk"
  | "viewGroundAtk"
  | "viewBossAtk"
  | "viewEliteAtk"
  | "viewNormalAtk";

/** 게임 창에는 없고 엔진·화면 내부에서만 쓰는 값 (예전 UI 호환 — 값이 있으면 그대로 엔진에 들어간다) */
export type EngineOnlyKey =
  | "allDmgUp"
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
  | "critStack"
  | "droneAtkTotal"
  | "droneHpTotal";

export type FieldKey = CoreKey | ViewKey | EngineOnlyKey;

export interface FieldDef {
  key: FieldKey;
  /** 인게임 '속성 정보' 창에 찍히는 표기 그대로 */
  label: string;
  /** 좁은 칸용 짧은 표기 */
  short: string;
  /** 게임 '속성 정보' 창의 행인지 (AI 판독 대상) */
  sheet: boolean;
  /** 게임 창의 섹션 — 없으면 창에 없는 내부 값 */
  section?: SectionKey;
  /** 표시·저장만 하는 참고 행(PvP 미반영) */
  ref?: boolean;
  int?: boolean;
  advanced?: boolean;
  unit?: string;
}

/** 배열 순서 = 인게임 '속성 정보' 창의 위→아래 순서.
 * 화면(`StatGrid`)과 판독 프롬프트가 이 순서를 그대로 써서 스샷과 1:1로 대조된다. */
export const FIELDS: FieldDef[] = [
  /* ── 헤더 ───────────────────────────────────────────── */
  { key: "cp", label: "전투력", short: "전투력", sheet: true, int: true },

  /* ── 기본 속성 ──────────────────────────────────────── */
  { key: "mainAtk", label: "메인건 공격", short: "메인공", sheet: true, section: "basic", int: true },
  { key: "wingAtk", label: "윙건 공격", short: "윙공", sheet: true, section: "basic", int: true },
  { key: "missileAtk", label: "미사일 공격", short: "미사일공", sheet: true, section: "basic", int: true },
  { key: "hp", label: "HP", short: "HP", sheet: true, section: "basic", int: true },

  /* ── 전투 속성 ──────────────────────────────────────── */
  { key: "crit", label: "크리티컬률", short: "크리", sheet: true, section: "combat", unit: "%" },
  { key: "dodge", label: "회피율", short: "회피", sheet: true, section: "combat", unit: "%" },
  { key: "viewElecUp", label: "전기 강화", short: "전강", sheet: true, section: "combat", ref: true, unit: "%" },
  { key: "burnUp", label: "연소 강화", short: "연강", sheet: true, section: "combat", unit: "%" },
  { key: "reflectUp", label: "반사 강화", short: "반강", sheet: true, section: "combat", unit: "%" },

  /* ── 전투 저항 ──────────────────────────────────────── */
  { key: "critRes", label: "크리티컬 저항", short: "크리저항", sheet: true, section: "resist", unit: "%" },
  { key: "acc", label: "명중률", short: "명중", sheet: true, section: "resist", unit: "%" },
  { key: "viewElecDown", label: "전기 약화", short: "전약", sheet: true, section: "resist", ref: true, unit: "%" },
  { key: "burnDown", label: "연소 약화", short: "연약", sheet: true, section: "resist", unit: "%" },
  { key: "viewReflectDown", label: "반사 약화", short: "반약", sheet: true, section: "resist", ref: true, unit: "%" },

  /* ── 특수 속성 (인게임 52행 순서 그대로) ─────────────── */
  { key: "physBreak", label: "물리 방어 격파", short: "물격파", sheet: true, section: "special" },
  { key: "physDef", label: "물리 방어", short: "물방", sheet: true, section: "special" },
  { key: "engBreak", label: "에너지 방어 격파", short: "에격파", sheet: true, section: "special" },
  { key: "engDef", label: "에너지 방어", short: "에방", sheet: true, section: "special" },
  { key: "dmgUp", label: "최종 피해 증가", short: "피증", sheet: true, section: "special", unit: "%" },
  { key: "dmgRed", label: "최종 피해 감소", short: "피감", sheet: true, section: "special", unit: "%" },
  { key: "sentUp", label: "센티넬 강화", short: "센강", sheet: true, section: "special", unit: "%" },
  { key: "sentDown", label: "센티넬 약화", short: "센약", sheet: true, section: "special", unit: "%" },
  { key: "healUp", label: "치료 강화", short: "치강", sheet: true, section: "special", unit: "%" },
  { key: "healDown", label: "치료 약화", short: "치약", sheet: true, section: "special", unit: "%" },
  /* 적영 등 기혼의 「모든 적에 대한 데미지 증가」는 ③ 숨은 변수에서 엔진 `allDmgUp`으로 들어간다.
     이 창의 행은 0.00%처럼 찍히는 표시값이라 계산과 분리해 참고 행으로 둔다(이중 합산 방지). */
  { key: "viewAllDmgUp", label: "모든 적 대한 데미지 증가", short: "모든적피증", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "allDmgDown", label: "모든 적에서 받은 데미지 감소", short: "모든적피감", sheet: true, section: "special", unit: "%" },
  { key: "pvpUp", label: "PVP 데미지", short: "PVP데미지", sheet: true, section: "special", unit: "%" },
  { key: "pvpDown", label: "PVP 데미지 감소", short: "PVP피감", sheet: true, section: "special", unit: "%" },
  { key: "viewAirDmgUp", label: "대공 데미지 증가", short: "대공피증", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewAirDmgDown", label: "공중 적에서 받은 데미지 감소", short: "공중피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewGroundDmgUp", label: "대지/대해 데미지 증가", short: "지해피증", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewGroundDmgDown", label: "지면/해면 적에서 받은 데미지 감소", short: "지해피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewBossDmgUp", label: "보스에 대한 데미지 증가", short: "보스피증", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewBossDmgDown", label: "보스에서 받은 데미지 감소", short: "보스피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewMissileTakenDown", label: "미사일에서 받은 데미지 감소", short: "미사일피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewEliteDmgUp", label: "엘리트 적에 대한 데미지 증가", short: "엘리트피증", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewEliteDmgDown", label: "엘리트 적에서 받은 데미지 감소", short: "엘리트피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewNormalDmgUp", label: "일반 적에 대한 데미지 증가", short: "일반피증", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewNormalDmgDown", label: "일반 적에서 받은 데미지 감소", short: "일반피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "mainDmgUp", label: "메인건 데미지 증가", short: "메인피증", sheet: true, section: "special", unit: "%" },
  { key: "viewMainTakenDown", label: "메인건에서 받은 데미지 감소", short: "메인피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "wingDmgUp", label: "윙건 데미지 증가", short: "윙피증", sheet: true, section: "special", unit: "%" },
  { key: "viewWingTakenDown", label: "윙건에서 받은 데미지 감소", short: "윙피감", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "missileDmgUp", label: "미사일 데미지 증가", short: "미사일피증", sheet: true, section: "special", unit: "%" },
  { key: "mainAs", label: "메인건 공격 속도", short: "메인공속", sheet: true, section: "special", unit: "%" },
  { key: "wingAs", label: "윙건 공격 속도", short: "윙공속", sheet: true, section: "special", unit: "%" },
  { key: "missileAs", label: "미사일 공격 속도", short: "미사일공속", sheet: true, section: "special", unit: "%" },
  { key: "critDmg", label: "크리티컬 피해", short: "크피해", sheet: true, section: "special", unit: "%" },
  { key: "critDmgRes", label: "크리티컬 피해 감소", short: "크피감", sheet: true, section: "special", unit: "%" },
  { key: "viewMainCritRate", label: "메인건 크리티컬률", short: "메인크률", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewMainCritRes", label: "메인 크리티컬 저항", short: "메인크저", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewWingCritRate", label: "윙건 크리티컬률", short: "윙크률", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewWingCritRes", label: "윙건 크리티컬 저항", short: "윙크저", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewMissileCritRate", label: "미사일 크리티컬률", short: "미사일크률", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "viewMissileCritRes", label: "미사일 크리티컬 저항", short: "미사일크저", sheet: true, section: "special", ref: true, unit: "%" },
  { key: "mainCritDmg", label: "메인건 크리티컬 데미지", short: "메인크피", sheet: true, section: "special", unit: "%" },
  { key: "mainCritDmgRes", label: "메인건 크리티컬 데미지 감소", short: "메인크피감", sheet: true, section: "special", unit: "%" },
  { key: "wingCritDmg", label: "윙건 크리티컬 데미지", short: "윙크피", sheet: true, section: "special", unit: "%" },
  { key: "wingCritDmgRes", label: "윙건 크리티컬 데미지 감소", short: "윙크피감", sheet: true, section: "special", unit: "%" },
  { key: "missileCritDmg", label: "미사일 크리티컬 데미지", short: "미사일크피", sheet: true, section: "special", unit: "%" },
  { key: "missileCritDmgRes", label: "미사일 크리티컬 데미지 감소", short: "미사일크피감", sheet: true, section: "special", unit: "%" },
  { key: "viewAirAtk", label: "대공 공격", short: "대공공", sheet: true, section: "special", ref: true, int: true },
  { key: "viewGroundAtk", label: "대지/대해 공격", short: "지해공", sheet: true, section: "special", ref: true, int: true },
  { key: "viewBossAtk", label: "보스에 대한 공격", short: "보스공", sheet: true, section: "special", ref: true, int: true },
  { key: "viewEliteAtk", label: "엘리트 적에 대한 공격", short: "엘리트공", sheet: true, section: "special", ref: true, int: true },
  { key: "viewNormalAtk", label: "일반 적에 대한 공격", short: "일반공", sheet: true, section: "special", ref: true, int: true },

  /* ── 게임 창에 없는 내부 값 (화면에 띄우지 않는다) ──── */
  /** 모든 적에 대한 데미지 증가 — 적영 등 기혼이 이 분자 풀에 합산된다 */
  { key: "allDmgUp", label: "모든 적에 대한 데미지 증가", short: "모든적피증", sheet: false, advanced: true, unit: "%" },
  { key: "battleDr", label: "전투 피감버프", short: "피감버프", sheet: false, advanced: true, unit: "%" },
  { key: "seongsa", label: "성사 (0/1)", short: "성사", sheet: false, advanced: true },
  { key: "droneCd", label: "연소 드론 쿨", short: "드론쿨", sheet: false, advanced: true, unit: "s" },
  { key: "passive", label: "패시브 회복", short: "패시브", sheet: false, advanced: true, unit: "HP%" },
  { key: "shield", label: "수령 실드", short: "수령실드", sheet: false, advanced: true, unit: "%" },
  { key: "repair", label: "비상 리페어", short: "리페어", sheet: false, advanced: true, unit: "%" },
  { key: "reflectPct", label: "스킬타 반사", short: "반사%", sheet: false, advanced: true, unit: "%" },
  { key: "arcDr", label: "아크창 피감", short: "아크창", sheet: false, advanced: true, unit: "%" },
  /* v5.1 빈 슬롯 — 무기 슬롯을 비우고 전투기 본체만 쏘는 세팅 */
  { key: "fighterOnly", label: "무기 미장착 (0/1)", short: "빈슬롯", sheet: false, advanced: true, int: true },
  { key: "fighterDmg", label: "전투기 1발 피해", short: "전투기1발", sheet: false, advanced: true, int: true },
  { key: "fighterGap", label: "전투기 주기", short: "전투기주기", sheet: false, advanced: true, unit: "s" },
  /* 2026-12-16 확정 크리 배율 — 화면에는 띄우지 않는다(직접 입력 대신 무기 상세값으로 계산) */
  { key: "critStack", label: "와랑 중첩 (크리 +0.105/중첩)", short: "와랑", sheet: false, advanced: true, int: true },
  /* 드론 탭에 찍히는 합계(공격 = 게임이 말하는 드론 DPS). 레벨·성급을 알면 계산값이 이 자리를 대신한다 */
  { key: "droneAtkTotal", label: "드론 총공격 (탭 합계)", short: "드론총공", sheet: false, advanced: true, int: true },
  { key: "droneHpTotal", label: "드론 총 HP (탭 합계)", short: "드론총HP", sheet: false, advanced: true, int: true },
];

export const FIELD_MAP: Record<FieldKey, FieldDef> = FIELDS.reduce(
  (acc, f) => {
    acc[f.key] = f;
    return acc;
  },
  {} as Record<FieldKey, FieldDef>,
);

/** 게임 '속성 정보' 창의 행 전체(참고 행 포함) — 배열 순서가 곧 인게임 순서 */
export const WINDOW_FIELDS = FIELDS.filter((f) => f.sheet) as (FieldDef & { key: CoreKey | ViewKey })[];
export const WINDOW_KEYS = WINDOW_FIELDS.map((f) => f.key);

/** PvP 계산에 들어가는 창 행 (누락 점선·판독 개수 기준) */
export type SheetKey = CoreKey;
export const SHEET_FIELDS = FIELDS.filter((f) => f.sheet && !f.ref) as (FieldDef & { key: CoreKey })[];
export const SHEET_KEYS: CoreKey[] = SHEET_FIELDS.map((f) => f.key);

/** 표시·저장만 하는 참고 행 */
export const VIEW_FIELDS = FIELDS.filter((f) => f.sheet && f.ref) as (FieldDef & { key: ViewKey })[];
export const VIEW_KEYS: ViewKey[] = VIEW_FIELDS.map((f) => f.key);

/** 섹션별 창 행 (인게임 순서 유지) */
export function windowRowsOf(section: SectionKey): (FieldDef & { key: CoreKey | ViewKey })[] {
  return WINDOW_FIELDS.filter((f) => f.section === section);
}

export const ALL_KEYS = FIELDS.map((f) => f.key);

/* ────────────────────────── 판독값 경계·오독 차단 (2026-12-31, v5.5) ────────────────────────── */

/**
 * 판독 % 행의 상한. 인게임 실측 최고치는 명중률 **437.51** · 연소 강화 385.63 · 크리티컬률 372.02 이고,
 * 100%를 넘는 % 행은 흔하다(크리티컬률 372% 등). 그 2배가 넘는 % 값은 오독이다.
 * 영상 20145(2026-12-31)에서 '엘리트 적에 대한 데미지 증가'가 43.20% 대신 65행의 정수 값
 * '엘리트 적에 대한 공격 2598'을 그대로 받아 **2598%** 로 표시됐다 — 예전 상한(3000~5000)은 이걸 통과시켰다.
 */
export const PERCENT_MAX = 1000;

/** 화면에 정수로 찍히는 행(전투력·공격·방어) — % 행이 이 값을 복사해 오면 오독이다 */
export const INT_ROW_KEYS: FieldKey[] = FIELDS.filter((f) => f.sheet && f.int).map((f) => f.key);

/** 이 행이 % 로 찍히는 행인가 */
export function isPercentKey(key: FieldKey): boolean {
  return FIELD_MAP[key]?.unit === "%";
}

/**
 * % 행 값이 같은 사이드의 정수 행(>1000) 값을 **정확히 그대로** 받아온 오독인지.
 * 예: `엘리트 적에 대한 데미지 증가 = 2598` ← `엘리트 적에 대한 공격 2598` → 폐기.
 * (104.49 → 104.1 같은 부분 오독, 43.2 같은 정상 값은 여기에 걸리지 않는다.)
 */
export function isCopiedPercent(value: number | null, bigInts: number[]): boolean {
  if (value === null || !Number.isFinite(value) || value === 0) return false;
  return bigInts.some((v) => Math.abs(v - value) < 0.005);
}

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
