import { VIEW_KEYS, WINDOW_KEYS, type FieldKey, type ViewKey } from "./fields";
import type { AtkType, SentinelKey } from "./sim-engine";

export type Confidence = "high" | "medium" | "low";

/** 한 번에 판독할 수 있는 최대 장수 (스크린샷 + 동영상 추출 프레임 합계) */
export const MAX_PARSE_IMAGES = 26;

/** 스샷·영상에서 함께 읽는 숨은 변수 (스탯 화면에 없는 값) */
export interface ParsedHiddenSpirit {
  label: string;
  level: number | null;
}

export interface ParsedHiddenPassive {
  label: string;
  grade: PassiveGradeName | null;
  level: number | null;
}

export interface ParsedHiddenDrone {
  label: string;
  element: string | null;
  activeLv: number | null;
  /** 드론 레벨 1~200 */
  level: number | null;
  /** 성급 1~35 — 화면에 숫자가 찍혔을 때만. 별 5칸은 성급이 아니다 */
  star: number | null;
  /** 화면에 찍힌 개별 공격/HP (있으면 계산값과 나란히 보여 준다) */
  atk: number | null;
  hp: number | null;
  passives: ParsedHiddenPassive[];
}

export type PassiveGradeName = "Green" | "Blue" | "Purple" | "Orange";

export interface ParsedHidden {
  spirits: ParsedHiddenSpirit[];
  /**
   * 이 숨은 변수 화면들(드론·기혼·센티넬·프로필) 위쪽에 적힌 닉네임.
   * 비교 화면의 왼쪽/오른쪽 중 **누구 화면인지** 앱이 결정적으로 가르는 데 쓴다(2026-12-17).
   */
  ownerName: string | null;
  sentinelLabel: string | null;
  sentinelLevel: number | null;
  /**
   * 센티넬 패시브 스킬 칸(최대 4: SSR) — **UI 표시·수기 수정용**.
   * 패시브 수치는 인게임 속성 총람에 이미 합산되어 있으므로 엔진에서 다시 더하지 않는다.
   */
  sentinelPassives: ParsedHiddenPassive[];
  drones: ParsedHiddenDrone[];
  /** 드론 탭에 찍힌 합계(공격 = 게임이 말하는 드론 DPS) */
  droneTotals: { atk: number | null; hp: number | null } | null;
}

export interface ParsedSide {
  name: string | null;
  cp: number | null;
  hp: number | null;
  physBreak: number | null;
  physDef: number | null;
  engBreak: number | null;
  engDef: number | null;
  mainAtk: number | null;
  wingAtk: number | null;
  missileAtk: number | null;
  mainDmgUp: number | null;
  wingDmgUp: number | null;
  missileDmgUp: number | null;
  mainAs: number | null;
  wingAs: number | null;
  missileAs: number | null;
  reflectUp: number | null;
  mainCritDmg: number | null;
  wingCritDmg: number | null;
  missileCritDmg: number | null;
  mainCritDmgRes: number | null;
  wingCritDmgRes: number | null;
  missileCritDmgRes: number | null;
  acc: number | null;
  dodge: number | null;
  crit: number | null;
  critRes: number | null;
  critDmg: number | null;
  critDmgRes: number | null;
  dmgUp: number | null;
  dmgRed: number | null;
  pvpUp: number | null;
  pvpDown: number | null;
  allDmgDown: number | null;
  healUp: number | null;
  healDown: number | null;
  sentUp: number | null;
  sentDown: number | null;
  burnUp: number | null;
  burnDown: number | null;
  atkType: AtkType | null;
  /**
   * v6.4 슬롯별 공격 속성 — 진형·장비 상세 화면에서 세트/속성이 확실히 보일 때만 채운다.
   * null/undefined = 판단 불가 → 앱은 전체 atkType 을 따른다(추측 금지, 2026-12-19).
   * fighterAtkType 은 전투기(드론이 이 속성을 상속) 슬롯이다.
   */
  mainAtkType?: AtkType | null;
  wingAtkType?: AtkType | null;
  missileAtkType?: AtkType | null;
  fighterAtkType?: AtkType | null;
  sentinel: SentinelKey;
  sentinelLabel: string | null;
  /**
   * 5세트(정복자/파멸자/토르/옵티머스 프라임/메가트론) 효과 — 진형 화면·장비 상세의 세트 표시에서 판독.
   * true = 5부위 모두 같은 세트(5/5 · 변형 5건 오픈), false = 4세트 이하(섞임·미장착),
   * null = 진형·세트 화면이 없어 판단 불가 → 수동 설정을 덮어쓰지 않는다.
   */
  set5: boolean | null;
  /**
   * 인게임 '속성 정보' 창의 참고 행(PvP 미반영) 값 — 표시·저장만 한다.
   * 판독하지 못한 행은 null.
   */
  view?: Record<ViewKey, number | null> | null;
  /** 기혼·센티넬·드론 화면이 함께 있으면 채워진다(없으면 빈 값) */
  hidden?: ParsedHidden;
}

/**
 * 판독에서 빠진(화면에 없던) 인게임 '속성 정보' 창 67행.
 * 2026-12-18 유저 지시: PvP 영향 여부와 무관하게 판독 누락 칸은 전부 같은 노란 박스로 표시한다.
 */
export function missingWindowKeys(side: ParsedSide | null | undefined): FieldKey[] {
  if (!side) return [];
  return WINDOW_KEYS.filter((k) => {
    if ((VIEW_KEYS as readonly string[]).includes(k)) return (side.view?.[k as ViewKey] ?? null) === null;
    return (side[k as keyof ParsedSide] ?? null) === null;
  });
}

export interface ParseMeta {
  confidence: Confidence;
  notes: string;
  screens: string[];
  missing: { self: FieldKey[]; enemy: FieldKey[] };
  ms: number;
  /** 드론 패시브 픽셀 보정(고리 색·아이콘 템플릿) 결과 — 보정한 줄이 있을 때만 */
  vision?: { rows: number; corrected: number };
  /** 센티넬 패시브 픽셀 보정(육각 테두리 색·계열 템플릿) 결과 — 보정한 줄이 있을 때만 */
  sentinelVision?: { rows: number; corrected: number };
}

export interface ParseSuccess {
  ok: true;
  model: string;
  images: number;
  /** 기본 모델이 혼잡해 예비 모델로 판독했는지 */
  fallback?: boolean;
  /** 성공 전에 시도했던 모델과 결과(예: "gemini-3.5-flash-lite:503") */
  triedModels?: string[];
  stats: { self: ParsedSide | null; enemy: ParsedSide | null };
  meta: ParseMeta;
}

export interface ApiError {
  ok: false;
  error: string;
  message: string;
  /** 실패 시도 흔적 — 모델별 상태(예: "gemini-2.5-flash:404") */
  triedModels?: string[];
}
