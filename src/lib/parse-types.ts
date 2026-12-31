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

/**
 * 5세트 이름(정복자/파멸자/토르/옵티머스 프라임/메가트론) — v7.15 자동 감지.
 * 판독 프롬프트·정규화·초안·UI 가 같은 키를 쓴다. 정복자면 메인건 ×10 기댓값을 자동으로 켜고,
 * 다른 세트면 자동으로 끈다(세트 미판독이면 수동 설정 유지).
 */
export const SET_KINDS = ["conqueror", "destroyer", "thor", "optimus", "megatron"] as const;
export type SetKind = (typeof SET_KINDS)[number];
export const SET_LABELS: Record<SetKind, string> = {
  conqueror: "정복자",
  destroyer: "파멸자",
  thor: "토르",
  optimus: "옵티머스 프라임",
  megatron: "메가트론",
};
export function isSetKind(v: unknown): v is SetKind {
  return typeof v === "string" && (SET_KINDS as readonly string[]).includes(v);
}

/**
 * 주무기(메인건) 카드 테두리 등급 — v7.17 자동 판독(2026-12-27).
 * 게임 장비 카드 아래쪽 테두리(하단 띠·밝은 밑줄) 색: 파랑 < 보라 < 노랑 < 빨강 < 무지개.
 * 정복자 세트 메인건 ×10 은 주무기 등급이 **노랑 이상**(yellow | red | rainbow)일 때만 자동 적용한다.
 */
export const MAIN_GRADES = ["blue", "purple", "yellow", "red", "rainbow"] as const;
export type MainGrade = (typeof MAIN_GRADES)[number];
export const MAIN_GRADE_LABELS: Record<MainGrade, string> = {
  blue: "파랑",
  purple: "보라",
  yellow: "노랑",
  red: "빨강",
  rainbow: "무지개",
};
export function isMainGrade(v: unknown): v is MainGrade {
  return typeof v === "string" && (MAIN_GRADES as readonly string[]).includes(v);
}
/** 노랑 이상(노랑·빨강·무지개) — 정복자 주무기 ×10 자동 적용 조건. 미판독(null/undefined)은 false */
export function isMainGradeYellowOrAbove(g: unknown): boolean {
  return g === "yellow" || g === "red" || g === "rainbow";
}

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
   * 5세트 이름 — set5 와 같은 진형·장비 상세의 'OO 세트(N/5)' 글자에서 판독(v7.15).
   * null/undefined = 세트 화면이 없거나 이름을 못 읽음 → ×10 자동 판정에는 세트 미판독으로 취급(v7.17).
   */
  setName?: SetKind | null;
  /**
   * 주무기(메인건) 카드 등급 — 진형 화면 왼쪽 위 메인건 카드(또는 장비 상세의 메인건 카드)의
   * 배경 그라데이션·하단 띠·밝은 밑줄·별에서 판독(v7.17, 2026-12-27 · rainbow 기준 정정 2026-12-31).
   * blue < purple < yellow < red < rainbow. 파스텔 하늘~연보라~흰빛 그라데이션 + 흰빛 밑줄 + 금별 = rainbow, 단색 어두운 보라 = purple.
   * null/undefined = 미판독 → 노란색 이상으로 인식되지 않았으므로 ×10 미적용.
   */
  mainGrade?: MainGrade | null;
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
  /**
   * 판독을 두 호출로 나눠 읽은 결과 (2026-12-31 v5.5) — ①핵심(39행+숨은 변수) / ②참고(28행).
   * `view` 가 "failed"·"unparsed" 면 ② 호출이 실패해 참고 행이 빈칸일 수 있다.
   */
  split?: { core: string; view: string };
  /** 드론 패시브 픽셀 보정(고리 색·아이콘 템플릿) 결과 — 보정한 줄이 있을 때만 */
  vision?: {
    rows: number;
    corrected: number;
    /** 줄 확대 레벨 판독 상태: ok(읽음) · empty(빈 응답) · skipped(예산 부족 등) · unneeded(픽셀로 충분) */
    levels?: string;
    /** 보정한 드론들에서 계열을 못 채운 칸(placeholder) 수 — 0이면 5/5 확정 */
    nulls?: number;
  };
  /** 센티넬 패시브 픽셀 보정(육각 테두리 색·계열 템플릿) 결과 — 보정한 줄이 있을 때만 */
  sentinelVision?: { rows: number; corrected: number; /** 계열을 못 채운 칸 수 */ nulls?: number };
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

/**
 * 판독 응답의 픽셀 보정 결과(meta.vision · meta.sentinelVision)를 UI 노트 한 줄로 요약한다(2026-12-22 F5).
 * 보정이 어느 줄에 몇 칸 적용됐는지, 미확인 칸이 있는지 화면에서 바로 보이게 한다.
 * (예: "픽셀 보정 — 드론 3줄·3기 보정 · 센티넬 1줄·4칸 보정")
 */
export function visionSummary(meta: Pick<ParseMeta, "vision" | "sentinelVision">): string {
  const v = meta.vision;
  const s = meta.sentinelVision;
  const drone = v
    ? `드론 ${v.rows}줄·${v.corrected}기 보정${v.nulls ? `(미확인 ${v.nulls}칸)` : ""}`
    : "드론 보정 0줄";
  const sen = s
    ? `센티넬 ${s.rows}줄·${s.corrected}칸 보정${s.nulls ? `(미확인 ${s.nulls}칸)` : ""}`
    : "센티넬 보정 0줄";
  return `픽셀 보정 — ${drone} · ${sen}`;
}

export interface ApiError {
  ok: false;
  error: string;
  message: string;
  /** 실패 시도 흔적 — 모델별 상태(예: "gemini-2.5-flash:404") */
  triedModels?: string[];
}
