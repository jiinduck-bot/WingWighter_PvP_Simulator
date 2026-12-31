/**
 * v6.2 — 공개 데이터(`wfdb.json` = wingfighter.uy.sg `data.js` 디코딩)의 **속성 총람 밖 전투 효과** 선반영 레이어.
 *
 * 여기에는 인게임 `속성 정보`(스탯 총람)에 나오지 않는 세 가지가 전부 들어간다.
 *   1) 드론 액티브 스킬 — 27종 × 1~8급 계수(`activeMults`) + 문장에 적힌 부가효과(rider)
 *   2) 센티넬 액티브 — 21종 × 5단계 계수(`dam`) · 주기(`cd`) · 회복/피해 여부 · 전투 중 버프
 *   3) 기혼(스피릿) 45종 — 13단계 스킬 수치 행(`skillLevels`)의 전투 중 발동효과
 *
 * 숫자는 원문에서 그대로 읽고, 해석(어떤 엔진 입력에 대응하는지)만 이 파일에 적는다.
 * 문장 해석 결과는 `auditDroneRiders()` / `auditSentinel()` / `auditSpirits()` 로 뽑아 점검표에 쓴다.
 */

import { DRONE_BY_ID, SENTINEL_BY_ID, SPIRIT_BY_ID, skillLevelOf, spiritSkillRow } from "./wf-db";
import type { WfSpirit } from "./wf-db";

/* ─────────────────────────────────────────────────────────────
   1. 드론 액티브 rider (27종) — activeDesc 문장에서 숫자를 읽는다
   ───────────────────────────────────────────────────────────── */

export interface DroneRider {
  /** 종류 */
  element: string;
  /** 액티브 1회 피해 배수(1~8급) */
  mults: number[];
  /** 전기 드론 피해 증가 % — 오리온 45 · 독수리 25 · 키클롭스 15 */
  elecUp?: number;
  /** 전기 드론 크리티컬 피해 +%p — 독수리 50 */
  critDmg?: number;
  /** 용자리 감전: 층당 자기 스킬 피해 +% — 90 */
  shock?: number;
  /** 반사: 적 드론 스킬 피해의 % 반사(층당) — 공작·극락조·두루미 17 · 나가 13 · 초병 10 */
  reflectPct?: number;
  /** 공작자리: 드론 반사 피해 +%(층, 전투 지속) — 30 */
  reflectUp?: number;
  /** 극락조자리: 전투기 최대 HP +%(층) — 5 (3층) */
  hpPct?: number;
  /** 두루미자리: 물리·에너지 방어 +점(층) — 100 (3층) */
  defFlat?: number;
  /** 유니콘 20 · 수비수 10 : 물리 피해 감소 % */
  physShield?: number;
  /** 메두사 20 · 기사 10 : 에너지 피해 감소 % */
  engShield?: number;
  /** 리치: 모든 드론 연소 피해 +% — 15 */
  burnUp?: number;
  /** 궁수자리: 가연성 — 연소 데미지 +25%/층(최대 6층, 5초) */
  flame?: number;
  /** 거문고자리 5 · 지옥견 3.5 : 연소층당 액티브 피해 +% */
  stackBonus?: number;
  /** 적 1층 실드(반사층) 해제 확률(0~1). 문장에 확률이 없으면 1 */
  dispel?: number;
  /** 화로자리: 아군 드론 스킬 쿨 −% — 10 (전투 지속) */
  cdCut?: number;
  /** 사냥꾼·닌자: 「이 드론의 크리티컬 +%p」 — 10 (그 드론 한정 · 일반공격 · v7.11) */
  critUp?: number;
  /** 사절: 자기 드론 물리 방격 + — 100 */
  physBreak?: number;
  /** 척후: 자기 드론 에너지 방격 + — 100 */
  engBreak?: number;
  /** 하피: 연소 상태일 때 스킬 피해 +% — 15 */
  harpy?: number;
  /** 히드라: 50% 확률 2차 피해 */
  hydra?: number;
  /** 검투사: 자기 공격력 + — 100 */
  atkFlat?: number;
  /** 레인져: 20% 확률 연소 1층 추가 */
  extraStack?: number;
  /** 검투사 50 · 레인져 50 · 닌자 50 등 해제 확률 문장 없음 */
  dispelNote?: string;
}

function n1(s: string, re: RegExp): number | undefined {
  const m = re.exec(s);
  if (!m) return undefined;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : undefined;
}

/** 드론 id → rider. 문장은 `wfdb.json` 의 `activeDesc`(data.js `activeL1` 원문)에서 읽는다 */
export function parseDroneRider(id: number): DroneRider | null {
  const d = DRONE_BY_ID.get(id);
  if (!d) return null;
  const t = String(d.activeDesc || "");
  const r: DroneRider = { element: d.element, mults: d.activeMults.slice() };
  r.elecUp = n1(t, /Increase (\d+)% electric damage/);
  r.critDmg = n1(t, /(\d+)% electric critical damage/);
  r.shock = n1(t, /increase (\d+)% skill damage of Draco/);
  r.reflectPct =
    n1(t, /reflects (\d+)% of enemy drone skill damage/) ??
    n1(t, /reflecting (\d+)% skill damage/) ??
    n1(t, /rebound skill damage from the enemy's drone of (\d+)%/) ??
    n1(t, /rebound skill damage from enemy drone of (\d+)%/);
  r.reflectUp = n1(t, /increases drone reflect damage by (\d+)%/);
  r.hpPct = n1(t, /boosts the fighter's max HP by (\d+)%/);
  r.defFlat = n1(t, /increasing both physical and energy defense by (\d+)/);
  r.physShield =
    n1(t, /reduce (\d+)% received physical damage/) ?? n1(t, /reduce (\d+)% physical damage/) ?? undefined;
  r.engShield =
    n1(t, /reduce (\d+)% received energy damage/) ?? n1(t, /reduce (\d+)% energy damage/) ?? undefined;
  r.burnUp = n1(t, /Increase all drones' burning damage by (\d+)%/);
  r.flame = n1(t, /increasing burning damage by (\d+)% per stack/);
  r.stackBonus = n1(t, /\+(\d+(?:\.\d+)?)%\* burning stacks/);
  r.cdCut = n1(t, /Reduce skill cooldowns of all drones by (\d+)%/);
  r.critUp = n1(t, /increase (\d+)% critical rate of this drone/) ?? n1(t, /crit rate by (\d+)%/);
  r.physBreak = n1(t, /increase (\d+) Physical Defense Break/i);
  r.engBreak = n1(t, /increase (\d+) Energy Defense Break/i);
  r.harpy = n1(t, /increase the skill damage by (\d+)%/);
  r.hydra = n1(t, /(\d+)% chance of dealing secondary damage/);
  r.atkFlat = n1(t, /Increase this drone's attack by (\d+)/);
  r.extraStack = n1(t, /(\d+)% chance to apply 1 additional burning stack/);
  if (/Dispel 1 stack/i.test(t) && !/% chance to dispel/i.test(t)) r.dispel = 1;
  else r.dispel = n1(t, /(\d+)% chance to dispel/) !== undefined ? (n1(t, /(\d+)% chance to dispel/) as number) / 100 : undefined;
  if (/recoil status, apply 1 additional burning stack/i.test(t)) r.extraStack = r.extraStack ?? 1;
  return r;
}

const RIDER_CACHE = new Map<number, DroneRider | null>();
export function droneRider(id: number): DroneRider | null {
  if (!RIDER_CACHE.has(id)) RIDER_CACHE.set(id, parseDroneRider(id));
  return RIDER_CACHE.get(id) ?? null;
}

/* ─────────────────────────────────────────────────────────────
   2. 센티넬 액티브 (21종) — wfdb `sentinels` (cd · dam[5] · isHeal · buff)
   ───────────────────────────────────────────────────────────── */

export interface SentinelActive {
  id: number;
  name: string;
  grade: string;
  cd: number;
  /** 스킬 1~5단계 피해/회복 배율(%) */
  dam: number[];
  isHeal: boolean;
  /** buff.effective 는 업타임 평균 가산(%) — v6.1 엔진 입력으로 이미 쓰는 값 */
  buff: {
    self?: Record<string, number>;
    enemy?: Record<string, number>;
    duration?: number | null;
    permanent?: boolean | null;
    uptime?: number | null;
    maxStack?: number | null;
    special?: Record<string, unknown> | null;
  } | null;
  /** 스킬 단계(1~5) 기준 현재 피해 배율(%) */
  damAt: (skillLv: number) => number;
}

export function sentinelActive(id: number): SentinelActive | null {
  const s = SENTINEL_BY_ID.get(id);
  if (!s) return null;
  const dam = (s.dam || []).map((x) => Number(x));
  return {
    id: s.id,
    name: s.name,
    grade: s.grade,
    cd: Number(s.cd ?? 0),
    dam,
    isHeal: !!s.isHeal,
    buff: (s.buff as SentinelActive["buff"]) ?? null,
    damAt: (lv: number) => dam[Math.max(0, Math.min(dam.length - 1, Math.round(lv) - 1))] ?? dam[0] ?? 0,
  };
}

/** 센티넬 레벨 → 스킬 단계 (Lv.1/20/40/60/80 → 1~5) */
export function sentinelSkillLv(level: number): number {
  const lv = Math.max(1, Math.round(level));
  if (lv >= 80) return 5;
  if (lv >= 60) return 4;
  if (lv >= 40) return 3;
  if (lv >= 20) return 2;
  return 1;
}

/* ─────────────────────────────────────────────────────────────
   3. 기혼(스피릿) 45종 — 전투 중 발동효과 분류
   ───────────────────────────────────────────────────────────── */

/**
 * 기혼 스킬 종류.
 *  - stat      : 전투 시작 시 영구 스탯 가산 (crit·critRes·dodge·hit·burnUp·elecUp·reflectUp·sentUp·allDmgUp·healUp·maxHp·critDmg)
 *  - stack     : 주기마다 스탯 누적 (매 t초마다 +v%, 최대 n스택)
 *  - delayed   : t초 후 스탯 가산
 *  - dmg       : 주기 피해 (매 t초 v% 피해)
 *  - dmgCond   : 조건부 피해 (회피/3전기/센티넬 액티브)
 *  - heal      : 회복
 *  - thresh    : HP 문턱 버프
 *  - dodge     : 회피 시 발동
 *  - crit      : 크리 시 발동
 *  - synergy   : 드론 3기 조건 (성사·문어·치타·익룡…)
 *  - existing  : v6.1 엔진이 이미 직접 반영 (수령·성사·광룡·무당벌레·독갈·마안·용제·적영)
 */
export type SpiritKind =
  | "stat"
  | "stack"
  | "delayed"
  | "dmg"
  | "heal"
  | "thresh"
  | "dodge"
  | "crit"
  | "synergy"
  | "conditionalDmg"
  | "existing";

export interface SpiritMeta {
  kind: SpiritKind;
  /** stat/stack/delayed/dmg/heal 등에서 읽을 값(token index) */
  token: number;
  /** 가산될 엔진 스탯 키(있으면) */
  field?: "crit" | "critRes" | "dodge" | "acc" | "burnUp" | "elecUp" | "reflectUp" | "sentUp" | "allDmgUp" | "healUp" | "maxHpPct" | "critDmg";
  /** 주기(초)·지속(초) — 문장의 숫자(스킬 1단계 기준) */
  period?: number;
  maxStack?: number;
  /** 엔진에 한 줄로 표현할 수 없는 것(조건·확률이 얽힘)은 메모 */
  note?: string;
}

/** 기혼 id → 분류. 문장(`skillL1`)을 직접 확인해 넣었다 (2026-12-18 전수 45종). */
export const SPIRIT_META: Record<number, SpiritMeta> = {
  1: { kind: "dodge", token: 1, field: "allDmgUp", period: 2, maxStack: 3, note: "회피 시 공격·치유 강화, 3중첩" },
  2: { kind: "existing", token: 1 }, // 용제 — 적 HP 60%↑ 모든 적 피증
  3: { kind: "stat", token: 0, field: "critRes", note: "전투 시작 시 크리 저항·전기 약화·연소 약화" },
  4: { kind: "existing", token: 1 }, // 수령 — 비상 실드
  5: { kind: "conditionalDmg", token: 1, field: "allDmgUp", note: "적 HP 35%↓ 모든 적 피증" },
  6: { kind: "dmg", token: 1, period: 2 }, // 선령 — 2초마다 290%×
  7: { kind: "existing", token: 0 }, // 성사
  8: { kind: "stat", token: 0, field: "acc", note: "전투 시작 시 명중률·반사 약화" },
  9: { kind: "stack", token: 1, field: "burnUp", period: 2, maxStack: 3 }, // v7.19 token 0→1: row=["2","6.4%","3"] — 0 은 주기 "2"(수치 아님)
  10: { kind: "stack", token: 1, field: "reflectUp", period: 2, maxStack: 3 }, // v7.19 token 0→1: row=["2","6.4%","3"]
  11: { kind: "delayed", token: 1, field: "critRes", period: 10, note: "10초 후 물리·에너지 방격 가산" },
  12: { kind: "delayed", token: 0, field: "elecUp", period: 0, note: "전투 시작 15초간 전기 강화" },
  13: { kind: "crit", token: 1, field: "critDmg", period: 2, maxStack: 8, note: "크리 시 연소 3층 해제 + 크리 피해" },
  14: { kind: "synergy", token: 0, note: "반사 드론 3기: 센티넬 협동 공격 확률" },
  15: { kind: "existing", token: 0 }, // 마안
  16: { kind: "synergy", token: 0, note: "전기 드론 3기: 3번째 스킬마다 쿨감 확률" },
  17: { kind: "dodge", token: 1, field: "healUp", period: 2, note: "회피 시 잃은 HP 회복" }, // v7.19 token 0→1: row=["2","1.9%"]
  18: { kind: "stack", token: 1, field: "sentUp", period: 2, maxStack: 5 }, // v7.19 token 0→1: row=["2","7%","5"] (동적 스택은 wf-engine-link 전용 분기)
  19: { kind: "existing", token: 0 }, // 광룡
  20: { kind: "dodge", token: 1, period: 2, note: "회피 시 290%× 피해" },
  21: { kind: "heal", token: 1, period: 2, note: "2초마다 30% 확률 공격력 215%× 회복" },
  22: { kind: "dodge", token: 1, field: "sentUp", period: 2, maxStack: 3, note: "회피 시 센티넬 강화" }, // v7.19 token 0→1: row=["2","12.5%","3"]
  23: { kind: "crit", token: 1, field: "allDmgUp", period: 2, note: "크리 시 4초간 모든 적 피증" }, // v7.19 token 0→1: row=["2","6.25%","4"]
  24: { kind: "synergy", token: 0, note: "전기 드론 3기: 3번째 스킬마다 추가 피해 확률" },
  25: { kind: "dmg", token: 1, period: 2, note: "2초마다 확률 피해(연소 강화 기반)" },
  26: { kind: "synergy", token: 0, note: "센티넬 액티브 시 추가 피해" },
  27: { kind: "stack", token: 1, field: "reflectUp", period: 2, maxStack: 5 }, // v7.19 token 0→1: row=["2","3.4%","5"]
  28: { kind: "synergy", token: 0, field: "burnUp", note: "센티넬 액티브 시 추가 피해 + 연소 강화 5중첩" },
  29: { kind: "thresh", token: 1, field: "dodge", note: "HP 30%↓ 회피·치유 강화" },
  30: { kind: "stat", token: 0, field: "sentUp" },
  31: { kind: "thresh", token: 1, field: "allDmgUp", note: "HP 5%↓ 6초간 모든 적 피증" },
  32: { kind: "heal", token: 1, period: 2, note: "2초마다 공격력 43%× 회복" }, // v7.19 token 0→1: row=["2","43%"]
  33: { kind: "delayed", token: 1, field: "healUp", period: 4 }, // v7.19 token 0→1: row=["4","17%"] — 0 은 지연 "4"초
  34: { kind: "existing", token: 0 }, // 적영
  35: { kind: "stat", token: 0, field: "maxHpPct" },
  36: { kind: "existing", token: 0 }, // 독갈(오버로드)
  37: { kind: "existing", token: 1 }, // 무당벌레
  38: { kind: "stat", token: 0, field: "critRes" },
  39: { kind: "stat", token: 0, field: "acc" },
  40: { kind: "stat", token: 0, field: "crit" },
  41: { kind: "stat", token: 0, note: "전기 강화 — 엔진에 전기 강화 채널 없음(참고)" },
  42: { kind: "stat", token: 0, field: "burnUp" },
  43: { kind: "stat", token: 0, field: "reflectUp" },
  44: { kind: "stat", token: 0, note: "보스 전용 — PvP 미적용" },
  45: { kind: "stat", token: 0, field: "dodge" },
};

/** 토큰 `12.5%` → 12.5 */
export function pctToken(tok: string | undefined): number {
  if (!tok) return 0;
  const m = /-?\d+(?:\.\d+)?/.exec(String(tok));
  return m ? Number(m[0]) : 0;
}

export interface SpiritEffect {
  id: number;
  name: string;
  skillLv: number;
  meta: SpiritMeta;
  /** 그 단계의 수치(토큰) */
  tokenText: string;
  value: number;
  row: string[];
}

export function spiritEffect(id: number, skillLevel: number): SpiritEffect | null {
  const s = SPIRIT_BY_ID.get(id) as WfSpirit | undefined;
  if (!s) return null;
  const meta = SPIRIT_META[id];
  if (!meta) return null;
  const row = spiritSkillRow(s, skillLevel) || [];
  const tok = row[meta.token] ?? "";
  return { id, name: s.name, skillLv: skillLevel, meta, tokenText: tok, value: pctToken(tok), row };
}

export function spiritSkillLv(level: number): number {
  return skillLevelOf(level);
}

/* ─────────────────────────────────────────────────────────────
   점검표(raw) — 보고용 전수 목록
   ───────────────────────────────────────────────────────────── */

export function auditDroneRiders(): { id: number; name: string; element: string; inGame: string; riders: DroneRider }[] {
  return Array.from(DRONE_BY_ID.values()).map((d) => ({
    id: d.id,
    name: d.name,
    element: d.element,
    inGame: `${d.name}`,
    riders: droneRider(d.id) as DroneRider,
  }));
}

/* ─────────────────────────────────────────────────────────────
   4. 드론 패시브 (cat1~23) — wfdb `passives` 표에서 읽는다 (v6.4)
   ─────────────────────────────────────────────────────────────
   · 수치: `wf-db.PASSIVE_BY_CAT` / `passiveRow(가문, 등급, 레벨)` → vals (G/B/P/O × 레벨)
   · 적용 규범(19153 실측으로 확정):
       - 전역 최고 1개(같은 효과 중복 시 최고값만): cat5 전체 피해 · cat18 첫 5초 탄도 ·
         cat19 5초 후 속도 · cat6 저항 · cat1/2/3 원소 전용 스킬·반사·연소
       - 드론별(3기 평균): cat9 일반 피해 · cat10/11 물리/에너지 · cat12 명중 · cat13 약점 정위(일반타 크리) ·
         cat14 크리 피해 · cat15 속도 · cat17 탄도
       - 특수 경로: cat4 쿨감(드론별) · cat7 구사일생(cdSlots)
       - PvP 미적용: cat8 · 16 · 20 ~ 23
   · 19153 대조: 내 드론 0~5초 일반타 ×1.12(전역 cat18 12%) · 5초 후 0.68초(전역 cat19 49%) ·
     상대 드론 크리는 약점 정위(cat13)가 붙은 드론에만 ×2.0 발동(궁수자리 0/62)
*/

export type DronePassiveScope = "global" | "per-drone" | "special" | "off";

export interface DronePassiveMeta {
  cat: number;
  name: string;
  scope: DronePassiveScope;
  /** 엔진 입력으로 연결되는 필드명(참고) */
  engine?: string;
  note?: string;
}

/** cat1~23 → 엔진 적용 범위·입력 매핑 (수치는 wfdb grades/레벨 표에서 읽는다) */
export const DRONE_PASSIVE_META: Record<number, DronePassiveMeta> = {
  1: { cat: 1, name: "Skill Boost", scope: "global", engine: "droneSkillBoostPct", note: "전기 드론 전용" },
  2: { cat: 2, name: "Reflect Boost", scope: "global", engine: "droneReflectBoostPct", note: "반사 드론 전용" },
  3: { cat: 3, name: "Burning Boost", scope: "global", engine: "droneBurnBoostPct", note: "연소 드론 전용" },
  4: { cat: 4, name: "Cooldown Cut", scope: "special", engine: "droneCd(드론별 쿨감)", note: "드론별 max(자기 쿨감, 화로 −10%) 후 발동률 평균" },
  5: { cat: 5, name: "Drone Damage Boost", scope: "global", engine: "droneDmgBoost" },
  6: { cat: 6, name: "Resistance Boost", scope: "global", engine: "droneResistPct", note: "적 드론에게 받는 피해 −%" },
  7: { cat: 7, name: "Cheating Death", scope: "special", engine: "cdSlots(구사일생)" },
  8: { cat: 8, name: "Overload Strike", scope: "off", note: "보스 전용 — PvP 미적용" },
  9: { cat: 9, name: "Normal Attack Boost", scope: "per-drone", engine: "droneNormalPct" },
  10: { cat: 10, name: "Physical Boost", scope: "per-drone", engine: "dronePhysPct", note: "전투기 속성이 물리일 때" },
  11: { cat: 11, name: "Energy Boost", scope: "per-drone", engine: "droneEngPct", note: "전투기 속성이 에너지일 때" },
  12: { cat: 12, name: "Precision Strike", scope: "per-drone", engine: "dronePrecisionPct" },
  13: { cat: 13, name: "Spot Weakness", scope: "per-drone", engine: "droneCritP", note: "일반 공격 크리티컬 ×2.0(크리 피해 100%) — 19153 확인" },
  14: { cat: 14, name: "Raging Assault", scope: "per-drone", engine: "droneCritDmgPct" },
  15: { cat: 15, name: "Quick Reload", scope: "per-drone", engine: "droneReloadPct" },
  16: { cat: 16, name: "Giant Bullet", scope: "off", note: "not effective in PvP" },
  17: { cat: 17, name: "Trajectory Refined", scope: "per-drone", engine: "droneTrajPct", note: "vals[1]=피해 % (vals[0]=탄도 수)" },
  18: { cat: 18, name: "Experimental Trajectory Refined", scope: "global", engine: "droneExpTrajPct", note: "첫 5초 · vals[0]=피해 %" },
  19: { cat: 19, name: "Experimental Quick Reload", scope: "global", engine: "droneExpReloadPct", note: "5초 이후 · vals[0]=속도 %" },
  20: { cat: 20, name: "Explosive Shell", scope: "off", note: "not effective in PvP" },
  21: { cat: 21, name: "Armor Piercer", scope: "off", note: "not effective in PvP" },
  22: { cat: 22, name: "Tracking Bomb", scope: "off", note: "not effective in PvP" },
  23: { cat: 23, name: "Jamming Shot", scope: "off", note: "not effective in PvP" },
};
