import type { FieldKey } from "./fields";
import type { AtkType, SentinelKey } from "./sim-engine";

export type Confidence = "high" | "medium" | "low";

/** 한 번에 판독할 수 있는 최대 장수 (스크린샷 + 동영상 추출 프레임 합계) */
export const MAX_PARSE_IMAGES = 12;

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
  /** 성급 1~35 (별 색·개수로 판단) */
  star: number | null;
  /** 화면에 찍힌 개별 공격/HP (있으면 계산값과 나란히 보여 준다) */
  atk: number | null;
  hp: number | null;
  passives: ParsedHiddenPassive[];
}

export type PassiveGradeName = "Green" | "Blue" | "Purple" | "Orange";

export interface ParsedHidden {
  spirits: ParsedHiddenSpirit[];
  sentinelLabel: string | null;
  sentinelLevel: number | null;
  /** 센티넬 패시브 스킬 슬롯 — 이름·등급(Blue/Purple/Orange)·레벨(1~10) */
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
  sentinel: SentinelKey;
  sentinelLabel: string | null;
  /** 기혼·센티넬·드론 화면이 함께 있으면 채워진다(없으면 빈 값) */
  hidden?: ParsedHidden;
}

export interface ParseMeta {
  confidence: Confidence;
  notes: string;
  screens: string[];
  missing: { self: FieldKey[]; enemy: FieldKey[] };
  ms: number;
}

export interface ParseSuccess {
  ok: true;
  model: string;
  images: number;
  stats: { self: ParsedSide | null; enemy: ParsedSide | null };
  meta: ParseMeta;
}

export interface ApiError {
  ok: false;
  error: string;
  message: string;
}
