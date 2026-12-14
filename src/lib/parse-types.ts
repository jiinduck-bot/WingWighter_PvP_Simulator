import type { FieldKey } from "./fields";
import type { AtkType, SentinelKey } from "./sim-engine";

export type Confidence = "high" | "medium" | "low";

/** 한 번에 판독할 수 있는 최대 장수 (스크린샷 + 동영상 추출 프레임 합계) */
export const MAX_PARSE_IMAGES = 12;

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
