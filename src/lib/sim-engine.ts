/**
 * 윙파이터 PvP 40초 시뮬레이터 — 실측 보정 전투 엔진 v5.3
 *
 * v5.3(2026-12-17): 18927(빨뚜 vs Nebulus · 마안 Lv.16) A/B 판독으로 검증한 안전 보정 3종 + 마안.
 * ① B2 크리 실효식 — 크리 확률 `(내 크리−상대 크리저항)/상대 크리저항`(기존 /100), 기대계수
 *    `1+cc×(무기별 크리 배율−1)`(기존 CRIT_EFF 0.206 고정). 18925 무기 크리율 45.9%·채널별
 *    크리 기대 1.51~1.89를 −2~−7% 안에서 재현한다.
 * ② B3c 연소 감쇠 — 상대 연소약화 절대수준 기준 `exp(−0.00452×max(0, 연소약화−118))`.
 *    실측9(130%)·실측10(521%)·18925/18927(248.6%) 세 수준을 한 식으로 통과시킨다(구 elemDamp 폐기).
 * ③ B5 반사 조건 — 반사 딜은 **반사 스킬/드론 보유** 시에만. 반사 강화 스탯만으로는 생기지 않는다.
 * ④ 마안(Evil Eye) — 장착 시 무기 크리 0(연소 치환) · 연소 데미지 +스킬% · 크리 초과분 10%당
 *    연소 치명타 +스킬%(연소 치명타 배율 3.0). 18927 연소 정상상태 틱 12,663 → 23,526(×1.858) 재현.
 * 12개 프리셋 승률은 전부 그대로이고, 격추 시각만 실측10 27.0 → 28.5초 등 ±1.5초 이내로 움직인다.
 *
 * `mini-apps/wingfighter-pvp-sim/index.html` 의 WF-ENGINE(2026-12-17 v5.3)을
 * 공식·상수·프리셋 하나도 바꾸지 않고 그대로 옮긴 포팅본입니다.
 * `npm run verify`(scripts/verify-parity.ts)가 원본과 모든 숫자가 같은지 검증합니다.
 *
 * v5.1(2026-12-14): 실측10(THE HUMØNGØUƧ전 27.0초 승리)의 극한 구간 보정.
 * ① 무기 모드 방격 배율 = max(1+Δ/2,000, 1/(1+|Δ|/900)) — Δ−1,763에서 0.338(선형 0.119).
 * ② 연소 약화가 강화보다 100%p 넘게 앞서면(elemDiff<−1) 연소·화염 드론에 지수 감쇠
 *    exp(3.24×(elemDiff+1)). 실측10 −154.3%p → ×0.198(연소 1/8·드론 1/6).
 * ③ 빈 슬롯: 드론 쿨 ≥ 99 = 드론 없음, 무기 미장착 = 전투기 본체만(19,746/발),
 *    센티넬 '없음'(힐 0). 피해감소 창은 아크 센티넬만 연다.
 *
 * v4.1(2026-12-14): 실측8 속성 비교창 확인으로 THUNDERKAT `PVP 피해 감소 43.80`
 * (40.00 가정 → 실측 확정). 극락조자리(레프트 윙 드론 5급) 액티브는 "자기 편 전투기
 * 최대 HP +5%·최대 3중첩(+15%)·전투 지속"이고, 증가분이 현재 HP에 가산되어 로그
 * '치료량'으로 집계된다 — `real8` B의 `passive: 40`은 그 8.7초 +10%(2중첩)의 40초 환산 등가치.
 *
 * v4(2026-12-14): 실측8(THUNDERKAT전) 전투 로그로 `공격 채널 분리`.
 * 피해를 무기·드론·연소·센티넬 4채널로 나눠 합산한다 — 방어 격파·명중·크리는
 * 무기 채널에만, 드론은 쿨타임(3.0/드론쿨)과 명중·크리, 연소는 연소 강화/약화만.
 * `천공의 기기`(sky) 센티넬과 그 치유 −28% 디버프, 드론·패시브 회복의 치료약화
 * 내성(1/4만 적용)을 추가했다. 방어 격파 보정은 1/250 · 하한 0.60 · 상한 3.50.
 *
 * v3(2026-12-14): `공격 속성(물리/에너지)` · `물리 방어 격파` · `물리 방어` ·
 * `에너지 방어 격파` · `에너지 방어` 5개 항과 ashpool전 12~15초 패배 로그를 반영.
 *
 * v2(2026-12-13): `PVP 데미지` · `PVP 피해 감소` · `모든 적 피해 감소` 3개 항과
 * 项真전 8초 압승 로그를 반영. CP 지수 0.80→0.72(기준점 화력 유지),
 * 명중/회피 계수 1%p→0.25%p(실측 28발 중 1발 놓침).
 *
 * 실제 전투 코드는 게임사에서 암호화되어 있고, 여기 상수는 2026-12-09·10·12·13·14
 * 실전 로그로 역산한 보정값입니다. 오차 ±10%p를 감안해 읽어야 합니다.
 */

export const TICK = 0.5;
export const DURATION = 40;

export const CONST = {
  /** 전투력(백만)^0.72 당 기준 DPS — 기준 6,067만 화력은 v1과 동일 */
  K_ATK: 4014,
  /** 12/13 실측6: 전투력 +32% 상대가 실제 딜은 -40% → CP 지수 하향 */
  ATK_EXP: 0.72,
  /**
   * 치명타 실효 계수 — v5.3(B2)부터 **쓰지 않는다**. 크리 기대계수는 실제 무기별 크리 배율
   * `1+cc×(배율−1)`로 계산한다. mini-app 원본과 상수를 맞추기 위해 값만 남긴다.
   * @deprecated v5.3 B2 크리 실효식으로 대체
   */
  CRIT_EFF: 0.206,
  /** 와랑(크리 중첩) 1중첩당 크리 배율 +0.105 — 실측 2.571 → 2.676(n=1) */
  CRIT_STACK: 0.105,
  /** 전투력(백만)^0.5 당 센티넬 기준 회복/s */
  K_HEAL: 750,
  /** 구사일생 발동 회복 = 최대HP 30% */
  CD_RATE: 0.3,
  /** 센티넬 외 회복(무당벌레 등): 최대HP 대비 % / 40초 */
  DEFAULT_PASSIVE: 18,
  /** 명중-회피 1%p당 판정 0.25%p — 12/13 실측 28발 중 1발 놓침(96.6%) */
  HIT_W: 0.25,
  /** PVP 데미지 − 상대 PVP 피해감소 1%p당 실효 3%p — 12/13 8초 로그 역산 */
  PVP_W: 3.0,
  /* ── v4 (12/14 실측8 THUNDERKAT) 채널 분리 ─────────────────────────
     실전 로그는 무기·드론·연소·센티넬이 따로 논다. 방어 격파는 무기 채널에만,
     드론은 쿨타임(3.0/드론쿨), 연소는 연소 강화·약화(elemF)로 각자 굴러간다. */
  CH_W: 0.47,
  CH_D: 0.28,
  CH_B: 0.25,
  /** 방어 격파 1당 무기 피해 1/250 — 12/14 실측8 역산 */
  BREAK_DIV: 250,
  /** 무기 채널 방어 격파 하한 */
  BREAK_LO: 0.6,
  /** 무기 채널 방어 격파 상한 — 실측8 상대 +591 → ×3.36 */
  BREAK_HI: 3.5,
  /** 드론 쿨 기준(초). 쿨이 짧을수록 드론 딜이 3.0/CD 배로 */
  DRONE_REF: 3.0,
  /** 천공의 기기 자체 딜 = 기준화력 × 0.33 /s */
  SKY_K: 0.33,
  /** 천공의 기기 치유 감소 — 4초마다 2초간 50%, 평균 −28% */
  SKY_HEAL_CUT: 0.28,
  /** 드론·패시브 회복은 상대 치료약화를 1/4만 받는다 */
  PASSIVE_DOWN_W: 0.25,
  /** 방어 격파·방어 입력이 없을 때 기준값 (기존 프리셋 = 보정 1.00) */
  DEF_BASE: 3000,

  /* ── v5 (12/14 실측9 兵貴神速) 무기 채널 정밀화 ─────────────────────
     무기 공격력·무기별 피증·공속이 입력되면 REPORT2의 검증식
       1발 = 무기공격력 × C_w × (1+(최피증+무기피증)/100) × (1+3.0×PVP차/100)
            × 1/(1+(상대 최피감+모든적피감)/100) × (1+Δ방격/2000)
       주기 = 기본/(1+공속/100)
     으로 무기 채널을 직접 계산하고, 피해감소 창·수령 실드·반사·연소 면제를 틱마다 굴린다.
     무기 공격력이 없는 기존 프리셋(실측1~8·rage·blank)은 v4 경로를 그대로 타
     승패·수치가 바뀌지 않는다. */
  /** 무기별 1발 계수(1 : 1.204 : 3.010) */
  C_MAIN: 0.04021,
  C_WING: 0.0484,
  C_MISSILE: 0.12101,
  /** 무기 기본 발사주기(초) */
  P_MAIN: 0.96,
  P_WING: 1.62,
  P_MISSILE: 4.0,
  /** 전투기·갑옷 화력 / 3무기 화력 — 실측9 5,803÷2.00s ÷ 30,092/s, 7,254÷3.62s */
  FIGHTER_R: 0.0924,
  ARMOR_R: 0.063,
  /** 방격 1점 = 0.05% — 실측 6값 ±0.45% 재현 */
  BREAK_DIV_W: 2000,
  /** 실측 Δ −491~+591 → 0.75~1.30, 클램프 미발동 */
  BREAK_LO_W: 0.25,
  BREAK_HI_W: 4.0,
  /** 아크 라이트 스킬 주기(힐 로그 4.00/8.00/12.00/16.00) */
  ARC_PERIOD: 4.0,
  /** 감소 창 지속 — 4.04~6.16초 실측 */
  ARC_DUR: 2.3,
  /** 아크 창 피감 기본값(%) — 실측 18.7(빨뚜) / 24.3(상대) */
  ARC_DR_DEF: 20,
  /** 수령 비상 실드 발동 HP 비율 */
  SHIELD_TRIG: 0.465,
  /** 비상 리페어 발동 HP 비율 */
  REPAIR_TRIG: 0.3,
  /** CP 기준 드론 화력 보정 — 실측9 양쪽 1.63 / 1.51 */
  DRONE_K_W: 1.57,
  /** 연소 도트 계수 — 포화 틱 60,080 / 29,563 재현 */
  BURN_K_W: 0.411,
  /** (연소강화/연소약화)^0.44 — 실측9 두 채널 ±1% */
  BURN_EXP: 0.44,
  /* ── v5.3 (12/17 18927 마안 A/B) 연소 채널 ─────────────────────────
     상대 연소약화가 118%를 넘으면 그 절대수준만큼 연소가 지수로 깎인다(내 강화와의 차이가 아니다).
     실측9 130% ×0.947 · 실측10 521% ×0.162 · 18925/18927 248.6% ×0.558 — 세 수준을 한 식으로 통과. */
  /** 상대 연소약화 감쇠 시작점(%) — 이 아래는 감쇠 없음 */
  BURN_DN_KNEE: 118,
  /** 상대 연소약화 1%당 감쇠 기울기 */
  BURN_DN_K: 0.00452,
  /** 연소 치명타 1타 배율 — 마안 실측(12,663 → 23,526 = +12% × 1.659, 치명타율 33.3% → ×3.0) */
  BURN_CRIT_M: 3.0,
  /** 드론 스킬타 비중 — 실측9 171,795 / 371,279 */
  SKILL_SHARE: 0.46,
  /** 반사 강화 → 스킬타 반사% (53.30 → 20.57%) */
  REFLECT_K: 0.386,
  /** 반사 중첩 상한 — 20.57/41.14/61.71% 3단계 */
  REFLECT_CAP: 3,
  /** 성사 첫 발동 · 발동 주기(드론 스킬 주기) */
  SEN_FIRST: 0.36,
  SEN_PERIOD: 2.76,
  /** 성사 1중첩당 드론 화력 — 실측9 스킬 ×1.30 / 일반 ×0.893 혼합 1.08 */
  DRONE_STACK: 0.027,
  /** 무기 모드 센티넬 힐 배율 — 실측9 105,268/4s · 90,662/4s */
  HEAL_K_W: 2.0,
  /** 구사일생 회복 = 최대HP 57.1% — 실측 713,743 / 1,250,206 */
  CD_RATE_W: 0.571,

  /* ── v5.1 (12/14 실측10 THE HUMØNGØUƧ) 극한 구간 보정 ──────────────
     상대가 물방 4,750(내 물격 2,987 → Δ −1,763)에 연소약화 521.03%(내 연소강화 366.73
     → Δ −154.3%p)를 들고 무기·드론·센티넬을 전부 비운 판. 27.0초 승리.
     ① 방격이 크게 마이너스일 때도 선형식이 0으로 붕괴하지 않도록 완만 하한을 함께 쓴다.
     ② 연소 약화가 강화를 100%p 넘게 앞서면 연소 도트·화염 드론이 급감한다.
     ③ 드론 쿨 ≥ 99 = 드론 없음, 무기 슬롯 비움 = 전투기 본체만. */
  /** 방격 완만 하한 1/(1+|Δ|/900) — 실측10 Δ−1,763 → 0.338 */
  BREAK_SOFT: 900,
  /** 연소 감쇠 시작점(%p/100) — 실측9 상대 −0.545는 감쇠 없음 */
  ELEM_KNEE: -1.0,
  /** 감쇠 기울기 — 실측10 −1.5 → ×0.198 (연소 1/8·드론 1/6) */
  ELEM_DROP: 3.24,
  /** 전투기 본체 발사 주기(초) — 실측10 19,746/발 · 27초에 10.4발 */
  FIGHTER_GAP: 2.6,
  /** 전투기 1발 = 기준화력 × 이 계수 (fighterDmg 미입력 시) */
  FIGHT_K: 0.339,
  /** 연소 드론 쿨 ≥ 99 → 드론 없음(장비 슬롯 빈 상태) */
  DRONE_OFF: 99,
} as const;

export type AtkType = "phys" | "energy";

export type SentinelKey = "arc" | "rage" | "storm" | "sky" | "other" | "none";

export interface SentinelDef {
  name: string;
  short: string;
  healBase: number;
  healUp: number;
  /** 고정 최종 피해 감소(툴팁 기준). 원본 엔진과 동일하게 profile() 계산에는 쓰지 않는다. */
  dr: number;
  dmgBoost: number;
  /** 센티넬 자체 스킬 딜 배율(천공의 기기). 0이면 자체 딜 없음 */
  skill: number;
  /** 상대 센티넬 치유 감소율(천공의 기기 4초 중 2초 −50% → 평균) */
  healCut: number;
}

/**
 * 공개 데이터(wfdb.json)에서 계산한 센티넬 실값 — 고른 센티넬의 액티브·패시브를 그대로 엔진에 넘긴다.
 * 값이 없으면 종전 `SENTINELS` 기본값을 쓴다(프리셋 12/12 보존).
 */
export interface SentinelMods {
  healBase?: number;
  healUp?: number;
  dmgBoost?: number;
  skill?: number;
  healCut?: number;
  dr?: number;
}

/** 센티넬 키 + 공식 실값 → 엔진 정의 */
export function sentinelDef(key: SentinelKey, mods?: SentinelMods | null): SentinelDef {
  const base = SENTINELS[key] || SENTINELS.other;
  if (!mods) return base;
  const out: SentinelDef = { ...base };
  (["healBase", "healUp", "dmgBoost", "skill", "healCut", "dr"] as const).forEach((k) => {
    const v = mods[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  });
  return out;
}

export const SENTINELS: Record<SentinelKey, SentinelDef> = {
  arc: { name: "아크 라이트", short: "아크", healBase: 1.0, healUp: 0, dr: 0.15, dmgBoost: 0, skill: 0, healCut: 0 },
  rage: { name: "격노의 살육", short: "격노", healBase: 1.29, healUp: 50, dr: 0, dmgBoost: 0, skill: 0, healCut: 0 },
  storm: { name: "폭풍의 날개", short: "폭풍", healBase: 0, healUp: 0, dr: 0, dmgBoost: 0.06, skill: 0, healCut: 0 },
  sky: {
    name: "천공의 기기",
    short: "천공",
    healBase: 0,
    healUp: 0,
    dr: 0,
    dmgBoost: 0,
    skill: CONST.SKY_K,
    healCut: CONST.SKY_HEAL_CUT,
  },
  other: { name: "기타·미장착", short: "기타", healBase: 1.0, healUp: 0, dr: 0, dmgBoost: 0, skill: 0, healCut: 0 },
  none: { name: "센티넬 없음", short: "없음", healBase: 0, healUp: 0, dr: 0, dmgBoost: 0, skill: 0, healCut: 0 },
};

export interface CdSlot {
  label: string;
  p: number;
}

export const CD_SLOTS: CdSlot[] = [
  { label: "없음", p: 0 },
  { label: "초록7 6%", p: 6 },
  { label: "파랑4 7.5%", p: 7.5 },
  { label: "파랑5 8%", p: 8 },
  { label: "보라6 12%", p: 12 },
  { label: "보라7 14%", p: 14 },
  { label: "주황7 35%", p: 35 },
];

export type NumInput = number | string | null | undefined;

export interface RawSide {
  name?: string;
  cp?: NumInput;
  hp?: NumInput;
  atkType?: string;
  physBreak?: NumInput;
  physDef?: NumInput;
  engBreak?: NumInput;
  engDef?: NumInput;
  acc?: NumInput;
  dodge?: NumInput;
  crit?: NumInput;
  critRes?: NumInput;
  critDmg?: NumInput;
  critDmgRes?: NumInput;
  dmgUp?: NumInput;
  /** 모든 적에 대한 데미지 증가 — 최종 피해 증가와 같은 분자 풀에 합산 */
  allDmgUp?: NumInput;
  /** 와랑(크리) 중첩 수 — 크리 배율 +0.105/중첩 */
  critStack?: NumInput;
  /** 무기별 크리티컬 피해 / 크리티컬 피해 감소(%) */
  mainCritDmg?: NumInput;
  wingCritDmg?: NumInput;
  missileCritDmg?: NumInput;
  mainCritDmgRes?: NumInput;
  wingCritDmgRes?: NumInput;
  missileCritDmgRes?: NumInput;
  /** 공개 데이터에서 계산한 센티넬 실값 */
  sentinelMods?: SentinelMods | null;
  dmgRed?: NumInput;
  battleDr?: NumInput;
  pvpUp?: NumInput;
  pvpDown?: NumInput;
  allDmgDown?: NumInput;
  burnUp?: NumInput;
  burnDown?: NumInput;
  seongsa?: NumInput;
  droneCd?: NumInput;
  healUp?: NumInput;
  healDown?: NumInput;
  sentUp?: NumInput;
  sentDown?: NumInput;
  sentinel?: string;
  passive?: NumInput;
  cdSlots?: NumInput[];
  /* v5 무기·반사·실드 */
  mainAtk?: NumInput;
  wingAtk?: NumInput;
  missileAtk?: NumInput;
  mainDmgUp?: NumInput;
  wingDmgUp?: NumInput;
  missileDmgUp?: NumInput;
  mainAs?: NumInput;
  wingAs?: NumInput;
  missileAs?: NumInput;
  reflectUp?: NumInput;
  reflectPct?: NumInput;
  /** 반사 스킬·드론 보유(1) — v5.3 B5: 반사 강화 스탯만으로는 반사 딜이 생기지 않는다 */
  reflectSkill?: NumInput;
  /* v5.3 마안(Evil Eye) */
  /** 무기 크리티컬률 0(연소 치환) — 마안 장착 */
  critOff?: NumInput;
  /** 연소 데미지 증가 %(마안 스킬 값) */
  burnBoost?: NumInput;
  /** 크리 초과분 10%당 연소 치명타 %(마안 스킬 값) */
  burnCritPer10?: NumInput;
  shield?: NumInput;
  repair?: NumInput;
  arcDr?: NumInput;
  /* v5.1 빈 슬롯 */
  fighterOnly?: NumInput;
  fighterDmg?: NumInput;
  fighterGap?: NumInput;
  /* 드론 탭 합계(표시) — 엔진 계산에는 쓰지 않고 화면·리포트용 */
  droneAtkTotal?: NumInput;
  droneHpTotal?: NumInput;
}

export interface Side {
  name: string;
  cp: number;
  hp: number;
  atkType: AtkType;
  physBreak: number;
  physDef: number;
  engBreak: number;
  engDef: number;
  acc: number;
  dodge: number;
  crit: number;
  critRes: number;
  critDmg: number;
  critDmgRes: number;
  dmgUp: number;
  allDmgUp: number;
  critStack: number;
  mainCritDmg: number;
  wingCritDmg: number;
  missileCritDmg: number;
  mainCritDmgRes: number;
  wingCritDmgRes: number;
  missileCritDmgRes: number;
  sentinelMods: SentinelMods | null;
  dmgRed: number;
  battleDr: number;
  pvpUp: number;
  pvpDown: number;
  allDmgDown: number;
  burnUp: number;
  burnDown: number;
  seongsa: number;
  droneCd: number;
  healUp: number;
  healDown: number;
  sentUp: number;
  sentDown: number;
  sentinel: SentinelKey;
  passive: number;
  cdSlots: number[];
  cd: number;
  /* v5 무기·반사·실드 */
  mainAtk: number;
  wingAtk: number;
  missileAtk: number;
  mainDmgUp: number;
  wingDmgUp: number;
  missileDmgUp: number;
  mainAs: number;
  wingAs: number;
  missileAs: number;
  reflectUp: number;
  reflectPct: number;
  /** 반사 스킬·드론 보유(1) */
  reflectSkill: number;
  /** 마안 — 무기 크리 0 · 연소 데미지 +% · 크리 초과분 10%당 연소 치명타 +% */
  critOff: number;
  burnBoost: number;
  burnCritPer10: number;
  shield: number;
  repair: number;
  arcDr: number;
  /* v5.1 빈 슬롯 */
  fighterOnly: boolean;
  fighterDmg: number;
  fighterGap: number;
  weapon: boolean;
}

export interface Profile {
  dps: number;
  dpsW: number;
  dpsD: number;
  dpsB: number;
  dpsS: number;
  hit: number;
  cc: number;
  cdb: number;
  critF: number;
  /** 확정식 크리 1타 배율 — 기본/메인건/윙건/미사일 */
  critMult: number;
  critMultMain: number;
  critMultWing: number;
  critMultMissile: number;
  defF: number;
  pvpF: number;
  breakF: number;
  elemF: number;
  droneF: number;
  myBreak: number;
  foeDef: number;
  seongsaProb: number;
  droneCd: number;
  healUpEff: number;
  healBaseMult: number;
  sentNet: number;
  healMult: number;
  healCut: number;
  passiveMult: number;
  healBaseScale: number;
  sentinelPer40: number;
  passivePer40: number;
  healRate: number;
  cdHeal: number;
  /* v5 무기 모드 */
  weapon: boolean;
  wRate: number;
  wRate3: number;
  shotMain: number;
  shotWing: number;
  shotMissile: number;
  defW: number;
  breakW: number;
  droneW: number;
  burnW: number;
  refPct: number;
  arcS: number;
  healRateW: number;
  /* v5.3 마안·연소 감쇠 */
  /** 크리 초과분에서 나온 연소 치명타율(%). 마안 미장착이면 0 */
  burnCritPct: number;
  /** 상대 연소약화 절대수준 감쇠(×0.16~1.00) */
  burnDamp: number;
  /* v5.1 빈 슬롯 */
  fighterOnly: boolean;
  shotFight: number;
  fighterRate: number;
  elemDamp: number;
}

/** 채널별 누적 피해 */
export interface ChannelDeal {
  w: number;
  d: number;
  b: number;
  s: number;
  r: number;
}

export interface SeriesPoint {
  t: number;
  a: number;
  b: number;
}

export interface BranchDef {
  id: string;
  label: string;
  a: boolean;
  b: boolean;
}

export interface SimResult {
  winner: "A" | "B";
  deadA: number | null;
  deadB: number | null;
  dealA: number;
  dealB: number;
  healA: number;
  healB: number;
  chA: ChannelDeal;
  chB: ChannelDeal;
  endA: number;
  endB: number;
  series: SeriesPoint[];
  pa: Profile;
  pb: Profile;
  shieldAtA?: number | null;
  shieldAtB?: number | null;
}

export interface BranchResult extends SimResult {
  id: string;
  label: string;
  p: number;
  win: boolean;
  killTime: number | null;
  reachable: boolean;
}

export interface Matchup {
  A: Side;
  B: Side;
  pa: Profile;
  pb: Profile;
  branches: BranchResult[];
  winRate: number;
  ceiling: number;
  needDps: number;
  dpsGap: number;
  base: BranchResult;
  valid: boolean;
}

export interface WhatIfDef {
  id: string;
  tag: string;
  title: string;
  why: string;
  apply: (a: Side, b: Side) => void;
}

export interface WhatIfRow {
  id: string;
  tag: string;
  title: string;
  why: string;
  winRate: number;
  delta: number;
  margin: number;
  killA: number | null;
  m: Matchup;
  ceilingHit: boolean;
}

export interface WhatIfResult {
  rows: WhatIfRow[];
  base: number;
  oppCd: number;
}

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function num(v: unknown, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

export function cdProb(slots: NumInput[] | undefined): number {
  let miss = 1;
  let any = false;
  (slots || []).forEach((p) => {
    const v = clamp(num(p, 0) / 100, 0, 1);
    if (v > 0) {
      miss *= 1 - v;
      any = true;
    }
  });
  return any ? 1 - miss : 0;
}

/** 원시 입력 → 정규화된 한쪽 진영 */
export function norm(raw: RawSide | null | undefined): Side {
  const r: RawSide = raw || {};
  const key = r.sentinel as SentinelKey | undefined;
  return {
    name: r.name || "",
    cp: Math.max(0, num(r.cp, 0)),
    hp: Math.max(1, num(r.hp, 1)),
    atkType: r.atkType === "energy" ? "energy" : "phys",
    physBreak: num(r.physBreak, CONST.DEF_BASE),
    physDef: num(r.physDef, CONST.DEF_BASE),
    engBreak: num(r.engBreak, CONST.DEF_BASE),
    engDef: num(r.engDef, CONST.DEF_BASE),
    acc: num(r.acc, 0),
    dodge: num(r.dodge, 0),
    crit: num(r.crit, 0),
    critRes: num(r.critRes, 0),
    critDmg: num(r.critDmg, 0),
    critDmgRes: num(r.critDmgRes, 0),
    dmgUp: num(r.dmgUp, 0),
    allDmgUp: num(r.allDmgUp, 0),
    critStack: clamp(num(r.critStack, 0), 0, 10),
    mainCritDmg: num(r.mainCritDmg, 0),
    wingCritDmg: num(r.wingCritDmg, 0),
    missileCritDmg: num(r.missileCritDmg, 0),
    mainCritDmgRes: num(r.mainCritDmgRes, 0),
    wingCritDmgRes: num(r.wingCritDmgRes, 0),
    missileCritDmgRes: num(r.missileCritDmgRes, 0),
    sentinelMods: r.sentinelMods && typeof r.sentinelMods === "object" ? r.sentinelMods : null,
    dmgRed: num(r.dmgRed, 0),
    battleDr: num(r.battleDr, 0),
    pvpUp: num(r.pvpUp, 0),
    pvpDown: num(r.pvpDown, 0),
    allDmgDown: num(r.allDmgDown, 0),
    burnUp: num(r.burnUp, 100),
    burnDown: num(r.burnDown, 100),
    seongsa: num(r.seongsa, 0),
    droneCd: Math.max(1.0, num(r.droneCd, 3.0)),
    healUp: num(r.healUp, 0),
    healDown: num(r.healDown, 0),
    sentUp: num(r.sentUp, 0),
    sentDown: num(r.sentDown, 0),
    sentinel: key && SENTINELS[key] ? key : "other",
    passive: num(r.passive, CONST.DEFAULT_PASSIVE),
    /* v5 무기·반사·실드 입력 */
    mainAtk: Math.max(0, num(r.mainAtk, 0)),
    wingAtk: Math.max(0, num(r.wingAtk, 0)),
    missileAtk: Math.max(0, num(r.missileAtk, 0)),
    mainDmgUp: num(r.mainDmgUp, 0),
    wingDmgUp: num(r.wingDmgUp, 0),
    missileDmgUp: num(r.missileDmgUp, 0),
    mainAs: num(r.mainAs, 0),
    wingAs: num(r.wingAs, 0),
    missileAs: num(r.missileAs, 0),
    reflectUp: num(r.reflectUp, 0),
    reflectPct: r.reflectPct === undefined || r.reflectPct === null ? -1 : num(r.reflectPct, -1),
    reflectSkill: num(r.reflectSkill, 0) > 0 ? 1 : 0,
    critOff: num(r.critOff, 0) > 0 ? 1 : 0,
    burnBoost: num(r.burnBoost, 0),
    burnCritPer10: num(r.burnCritPer10, 0),
    shield: clamp(num(r.shield, 0), 0, 90),
    repair: clamp(num(r.repair, 0), 0, 90),
    arcDr: num(r.arcDr, CONST.ARC_DR_DEF),
    fighterOnly: num(r.fighterOnly, 0) > 0,
    fighterDmg: Math.max(0, num(r.fighterDmg, 0)),
    fighterGap: Math.max(0.5, num(r.fighterGap, CONST.FIGHTER_GAP)),
    weapon:
      num(r.mainAtk, 0) + num(r.wingAtk, 0) + num(r.missileAtk, 0) > 0 || num(r.fighterOnly, 0) > 0,
    cdSlots: (r.cdSlots || []).slice() as number[],
    cd: clamp(cdProb(r.cdSlots), 0, 0.95),
  };
}

export function cloneSide(s: Side): Side {
  return { ...s, cdSlots: (s.cdSlots || []).slice() };
}

/** 상대별 실효 프로필 */
export function profile(me: Side, foe: Side): Profile {
  const sent = sentinelDef(me.sentinel, me.sentinelMods);
  const foeSent = sentinelDef(foe.sentinel, foe.sentinelMods);
  const healUpEff = me.healUp + sent.healUp;
  /* 최종 피감 + 전투 피감버프 + 모든 적 피해 감소(12/13 신규)를 한 풀로 */
  const foeDefTotal = foe.dmgRed + num(foe.battleDr, 0) + num(foe.allDmgDown, 0);
  const defF = 1 / (1 + Math.max(-0.5, (foeDefTotal - me.dmgUp) / 100));
  /* 명중 판정: 실측(28발 중 1발 놓침)처럼 회피의 영향이 훨씬 완만하다 */
  const hit = clamp(1 + (CONST.HIT_W * (me.acc - foe.dodge)) / 100, 0.2, 1.0);
  /* v5.3 B2: 크리 확률 = (내 크리 − 상대 크리저항) / 상대 크리저항 — 18925 무기 크리율 45.9% 실측.
     마안 장착이면 무기 크리가 0이 된다(그 몫이 연소 치명타로 넘어간다). */
  const ccR = clamp((me.crit - foe.critRes) / Math.max(1, foe.critRes), 0, 0.8);
  const cc = num(me.critOff, 0) > 0 ? 0 : ccR;
  /* 2026-12-16 확정 크리 배율: (크리티컬 피해 + 무기별 크리 데미지 − 상대 크리티컬 피해 감소
     − 상대 무기별 크리 데미지 감소)/100 + 0.105 × 와랑중첩. 실측 2.571+0.105n = 2.676(n=1) 오차 0.00%.
     무기별·중첩 항이 없으면 예전 `(크리피해−크리피해감소)/100`과 같은 값이다(프리셋 보존). */
  const critStackBoost = CONST.CRIT_STACK * num(me.critStack, 0);
  const cdbBase = (me.critDmg - foe.critDmgRes) / 100;
  const cdb = clamp(cdbBase + critStackBoost, 0, 3.0);
  const critF = 1 + cc * Math.max(0, cdb - 1);
  const critMultRaw = (wDmg: number, wRes: number) => clamp(cdbBase + (wDmg - wRes) / 100 + critStackBoost, 0, 3.0);
  const critMultMain = critMultRaw(me.mainCritDmg, foe.mainCritDmgRes);
  const critMultWing = critMultRaw(me.wingCritDmg, foe.wingCritDmgRes);
  const critMultMissile = critMultRaw(me.missileCritDmg, foe.missileCritDmgRes);
  const critFMain = 1 + cc * Math.max(0, critMultMain - 1);
  const critFWing = 1 + cc * Math.max(0, critMultWing - 1);
  const critFMissile = 1 + cc * Math.max(0, critMultMissile - 1);
  const elemDiff = clamp((num(me.burnUp, 100) - num(foe.burnDown, 100)) / 100, -1.5, 3.0);
  /* v5.1 연소 감쇠 — 약화가 강화를 100%p 넘게 앞서면 급감(실측10 −154.3%p → ×0.198).
     v5.3부터 무기 모드 연소(burnW)는 burnDamp를 쓰고, 이 값은 레거시 경로(dpsB)와
     드론 채널(droneW·dpsD)에 남는다(실측10 드론 ×0.198 근거). */
  const elemDamp = elemDiff >= CONST.ELEM_KNEE ? 1 : Math.exp(CONST.ELEM_DROP * (elemDiff - CONST.ELEM_KNEE));
  /* v5.3 B3c: 연소 감쇠는 상대 연소약화 **절대수준** 기준 — 118% 위부터 지수로 깎인다(elemDamp 폐기).
     실측10 521% ×0.162 · 실측9 130% ×0.947 · 18925/18927 248.6% ×0.558. */
  const burnDamp = Math.exp(-CONST.BURN_DN_K * Math.max(0, num(foe.burnDown, 100) - CONST.BURN_DN_KNEE));
  /* 마안: 연소 데미지 +스킬% × 크리 초과분 10%당 연소 치명타 +스킬%(배율 3.0) */
  const burnCritPct = (Math.max(0, me.crit - foe.critRes) / 10) * num(me.burnCritPer10, 0);
  const burnMag = (1 + num(me.burnBoost, 0) / 100) * (1 + (burnCritPct / 100) * (CONST.BURN_CRIT_M - 1));
  const elemF = 1 + 0.25 * Math.max(-0.2, elemDiff - 1.0);
  const seongsaProb =
    num(me.seongsa, 0) > 0 ? clamp((num(me.burnUp, 100) - num(foe.burnDown, 100)) / 100, 0, 1.0) : 0;
  const droneCd = Math.max(1.0, num(me.droneCd, 3.0));
  const atkBase = CONST.K_ATK * Math.pow(me.cp / 1e6, CONST.ATK_EXP);
  /* PVP 전용 상성: 내 PVP 데미지 − 상대 PVP 피해 감소. 일반 피증/피감과 별개로 최종 피해에 곱해진다 */
  const pvpF = clamp(1 + (CONST.PVP_W * (num(me.pvpUp, 0) - num(foe.pvpDown, 0))) / 100, 0.2, 3.0);
  /* 방어 격파(v4): 내 공격 속성의 방어 격파 − 상대의 같은 속성 방어.
     공격 속성이 물리면 물리 격파/방어, 에너지면 에너지 격파/방어를 쓰고, 이 배율은 무기 채널에만 걸린다. */
  const myBreak = me.atkType === "energy" ? num(me.engBreak, CONST.DEF_BASE) : num(me.physBreak, CONST.DEF_BASE);
  const foeDef = me.atkType === "energy" ? num(foe.engDef, CONST.DEF_BASE) : num(foe.physDef, CONST.DEF_BASE);
  const breakF = clamp(1 + (myBreak - foeDef) / CONST.BREAK_DIV, CONST.BREAK_LO, CONST.BREAK_HI);
  /* 드론 채널: 쿨이 빠를수록(성사 1.9초) 더 자주 굴러간다 */
  const droneOff = droneCd >= CONST.DRONE_OFF;
  const droneF = droneOff ? 0 : clamp(CONST.DRONE_REF / droneCd, 0.5, 2.5);

  /* 2026-12-16: 모든 적에 대한 데미지 증가(적영 등 기혼)는 최종 피해 증가와 **같은 분자 풀**에 합산한다. */
  const atkMult = 1 + (me.dmgUp + num(me.allDmgUp, 0)) / 100 + (sent.dmgBoost || 0);
  const core = atkBase * atkMult * defF * pvpF;
  /* 무기: 방어 격파·명중·크리가 모두 걸린다. 드론: 방어 격파 없이 명중·크리만. */
  const dpsW = core * CONST.CH_W * breakF * hit * critF;
  const dpsD = core * CONST.CH_D * droneF * hit * critF * elemDamp;
  /* 연소 도트: 판정(명중·크리) 없음. 연소 강화·약화만 탄다. */
  const dpsB = core * CONST.CH_B * elemF * elemDamp;
  /* 센티넬 자체 스킬딜(천공의 기기 같은 공격형): 방어 격파·크리 없이 최종피감·PVP만 탄다 */
  const dpsS = atkBase * atkMult * defF * pvpF * (sent.skill || 0);
  const dps = dpsW + dpsD + dpsB + dpsS;

  /* ── v5 무기 모드 ────────────────────────────────────────────
     1발 = 무기공격력 × C_w × (1+(최피증+무기피증)/100) × PVP상성
           × 1/(1+(상대 최피감+모든적피감)/100) × (1+Δ방격/2000)
     방격 계수는 2,000(방격 1점 0.05%), 클램프 0.25~4.00.
     전투기·갑옷은 속성 화면에 공격력이 없어 3무기 화력 대비 실측 비율로 넣는다. */
  const defW = 1 / (1 + Math.max(-0.5, (num(foe.dmgRed, 0) + num(foe.battleDr, 0) + num(foe.allDmgDown, 0)) / 100));
  /* v5.1 방격: 선형(1+Δ/2,000)과 완만 하한 1/(1+|Δ|/900) 중 큰 값.
     실측9 Δ−383은 선형 0.809가 커서 그대로, 실측10 Δ−1,763은 0.338로 열린다(선형 0.119). */
  const breakW = clamp(
    Math.max(
      1 + (myBreak - foeDef) / CONST.BREAK_DIV_W,
      1 / (1 + Math.abs(myBreak - foeDef) / CONST.BREAK_SOFT),
    ),
    CONST.BREAK_LO_W,
    CONST.BREAK_HI_W,
  );
  const wDefs: ["main" | "wing" | "missile", number, number, number, number, number][] = [
    ["main", me.mainAtk, me.mainDmgUp, me.mainAs, CONST.C_MAIN, CONST.P_MAIN],
    ["wing", me.wingAtk, me.wingDmgUp, me.wingAs, CONST.C_WING, CONST.P_WING],
    ["missile", me.missileAtk, me.missileDmgUp, me.missileAs, CONST.C_MISSILE, CONST.P_MISSILE],
  ];
  let wRate3 = 0;
  const wShot: Record<"main" | "wing" | "missile", number> = { main: 0, wing: 0, missile: 0 };
  if (!me.fighterOnly) {
    for (const [k, atk, wUp, as, cw, pw] of wDefs) {
      if (!(atk > 0)) continue;
      const shot = atk * cw * (1 + (me.dmgUp + num(me.allDmgUp, 0) + wUp) / 100) * pvpF * defW * breakW;
      wShot[k] = shot;
      const cf = k === "main" ? critFMain : k === "wing" ? critFWing : critFMissile;
      wRate3 += (shot * cf * (1 + as / 100)) / pw;
    }
  }
  /* 빈 무기 슬롯: 3무기·갑옷 없이 전투기 본체만 쏜다. 로그 1발 값(fighterDmg)이 있으면 그 값을 쓴다 */
  const fShot = me.fighterOnly
    ? me.fighterDmg > 0
      ? me.fighterDmg
      : atkBase * atkMult * defW * pvpF * breakW * CONST.FIGHT_K
    : 0;
  const fRate = me.fighterOnly ? (fShot / me.fighterGap) * hit * critF : 0;
  const wRate = me.fighterOnly ? fRate : wRate3 * (1 + CONST.FIGHTER_R + CONST.ARMOR_R) * hit;
  const droneW = droneOff
    ? 0
    : atkBase * atkMult * defW * pvpF * CONST.CH_D * droneF * CONST.DRONE_K_W * hit * critF * elemDamp;
  const burnW = me.fighterOnly
    ? 0
    : CONST.BURN_K_W *
      atkBase *
      atkMult *
      Math.pow(Math.max(1, num(me.burnUp, 100)) / Math.max(1, num(foe.burnDown, 100)), CONST.BURN_EXP) *
      burnDamp *
      burnMag;
  /* v5.3 B5: 반사 딜은 반사 스킬·드론이 있을 때만. 반사 강화 스탯만으로는 생기지 않는다. */
  const refPct = clamp(
    me.reflectPct > 0
      ? me.reflectPct / 100
      : num(me.reflectSkill, 0) > 0
        ? (CONST.REFLECT_K * num(me.reflectUp, 0)) / 100
        : 0,
    0,
    0.5,
  );
  const arcDr = me.sentinel === "arc" ? clamp(num(me.arcDr, CONST.ARC_DR_DEF), 0, 80) / 100 : 0;
  const arcS = arcDr >= 0.999 ? 4 : arcDr / (1 - arcDr);
  const dpsOut = me.weapon ? wRate + droneW + burnW : dps;

  const healBaseMult = 1 + clamp((healUpEff - foe.healDown) / 100, -0.8, 3.0);
  const sentNet = 1 + clamp((me.sentUp - num(foe.sentDown, 0)) / 100, -0.8, 3.0);
  /* 상대가 천공의 기기를 쓰면 내 센티넬 치유가 그만큼 먼저 깎인다 */
  const healCut = 1 - num(foeSent.healCut, 0);
  const healMult = healBaseMult * sentNet * healCut;
  const healBaseScale = CONST.K_HEAL * Math.pow(me.cp / 1e6, 0.5) * sent.healBase;
  const sentinelPer40 = healBaseScale * 40 * healMult;
  /* 드론·패시브 회복(극락조자리·무당벌레)은 상대 치료약화를 1/4만 받는다 */
  const passiveMult = 1 + clamp((healUpEff - foe.healDown * CONST.PASSIVE_DOWN_W) / 100, -0.8, 3.0);
  const passivePer40 = me.hp * (me.passive / 100) * passiveMult;
  const healRate = (sentinelPer40 + passivePer40) / 40;
  /* v5 무기 모드 힐: 센티넬 힐 ×2.0(실측9 105,268/4s·90,662/4s) + 패시브 */
  const healRateW = healBaseScale * healMult * CONST.HEAL_K_W + passivePer40 / 40;
  const cdHeal = (me.weapon ? CONST.CD_RATE_W : CONST.CD_RATE) * me.hp * healBaseMult * (me.weapon ? 1 : healCut);
  return {
    dps: dpsOut,
    dpsW,
    dpsD,
    dpsB,
    dpsS,
    hit,
    cc,
    cdb,
    critF,
    critMult: cdb,
    critMultMain,
    critMultWing,
    critMultMissile,
    defF,
    pvpF,
    breakF,
    elemF,
    droneF,
    myBreak,
    foeDef,
    seongsaProb,
    droneCd,
    healUpEff,
    healBaseMult,
    sentNet,
    healMult,
    healCut,
    passiveMult,
    healBaseScale,
    sentinelPer40,
    passivePer40,
    healRate,
    cdHeal,
    /* v5 무기 모드 */
    weapon: me.weapon,
    wRate,
    wRate3,
    shotMain: wShot.main,
    shotWing: wShot.wing,
    shotMissile: wShot.missile,
    defW,
    breakW,
    droneW,
    burnW,
    refPct,
    arcS,
    healRateW,
    fighterOnly: !!me.fighterOnly,
    shotFight: fShot,
    fighterRate: fRate,
    elemDamp,
    burnCritPct,
    burnDamp,
  };
}

/* ── v5 창·스택 헬퍼 ─────────────────────────────────── */
/** 성사 중첩: 0.36초 첫 발동, 2.76초마다 1중첩, 최대 3 */
export function senSt3(me: Side, t: number): number {
  if (num(me.seongsa, 0) <= 0) return 0;
  if (t < CONST.SEN_FIRST) return 0;
  return Math.min(3, 1 + Math.floor((t - CONST.SEN_FIRST) / CONST.SEN_PERIOD));
}

/** 반사 중첩: 성사 발동에 맞춰 1→2→3 (실측 20.57/41.14/61.71%) */
export function reflSt(t: number): number {
  if (t < CONST.SEN_FIRST) return 1;
  return Math.min(CONST.REFLECT_CAP, 1 + Math.floor((t - CONST.SEN_FIRST) / CONST.SEN_PERIOD));
}

/** 연소 중첩 램프 — 실측9 틱 4,324 → 16,603 → 50,226 → 63,454 */
export function burnRamp(st: number): number {
  if (st <= 0) return 0.10;
  if (st === 1) return 0.265;
  if (st === 2) return 0.72;
  return 1.0;
}

/** 감소 %p → 역수합산 계수 s (1/(1+s) = 1 − pct/100) */
export function reduceS(pct: number): number {
  const p = clamp(num(pct, 0), 0, 95);
  return p / (100 - p);
}

/** 아크 감소 창 점유율 [t0,t1] (0~1) */
export function arcCoverage(p: Profile, t0: number, t1: number): number {
  if (!(p.arcS > 0)) return 0;
  let tot = 0;
  const k0 = Math.floor(t0 / CONST.ARC_PERIOD);
  for (let k = k0; k < k0 + 3; k++) {
    const a = Math.max(t0, k * CONST.ARC_PERIOD);
    const b = Math.min(t1, k * CONST.ARC_PERIOD + CONST.ARC_DUR);
    if (b > a) tot += b - a;
  }
  return tot / (t1 - t0);
}

/** 아크 감소 창(4초 주기·2.3초 지속) 구간 가중 배율 — [t0,t1] 점유율로 계산 */
export function arcWin(p: Profile, t0: number, t1: number): number {
  if (!(p.arcS > 0)) return 1;
  const f = arcCoverage(p, t0, t1);
  /* 감소는 역수 합산 1/(1+Σs): 아크만 걸린 구간과 벗어난 구간의 가중 평균 */
  return f / (1 + p.arcS) + (1 - f);
}

/**
 * 피해감소 창 통합 배율 — 아크 창과 수령 비상 실드는 **역수 합산 풀** `1/(1+Σs)`이다(곱이 아니다).
 * 2026-12-16 실측: 아크 0.7822 · 수령 실드 0.6051 → 겹치면 0.5186 (1/(1+0.2784+0.6526)=0.5179, 0.13%).
 * 창이 없으면 1, 실드만 걸린 구간은 종전과 같은 1−shield/100 이다.
 */
export function winPool(p: Profile, t0: number, t1: number, shieldPct: number): number {
  const sSh = num(shieldPct, 0) > 0 ? reduceS(shieldPct) : 0;
  if (!(p.arcS > 0)) return sSh > 0 ? 1 / (1 + sSh) : 1;
  const f = arcCoverage(p, t0, t1);
  return f / (1 + p.arcS + sSh) + (1 - f) / (1 + sSh);
}

/** 한 분기 시뮬레이션. A = 왼쪽(도전자), B = 오른쪽(수비자) */
export function simulate(A: Side, B: Side, branch: { a: boolean; b: boolean }): SimResult {
  const pa = profile(A, B);
  const pb = profile(B, A);
  let hpA = A.hp;
  let hpB = B.hp;
  let cdA = branch.a ? pa.cdHeal : 0;
  let cdB = branch.b ? pb.cdHeal : 0;
  let repA = A.repair > 0 ? (A.hp * A.repair) / 100 : 0;
  let repB = B.repair > 0 ? (B.hp * B.repair) / 100 : 0;
  const wA = !!A.weapon;
  const wB = !!B.weapon;
  const hasSen = num(A.seongsa, 0) > 0 || num(B.seongsa, 0) > 0;
  let shA = false;
  let shB = false;
  let shieldAtA: number | null = null;
  let shieldAtB: number | null = null;
  let dealA = 0;
  let dealB = 0;
  let healA = 0;
  let healB = 0;
  const chA: ChannelDeal = { w: 0, d: 0, b: 0, s: 0, r: 0 };
  const chB: ChannelDeal = { w: 0, d: 0, b: 0, s: 0, r: 0 };
  let deadA: number | null = null;
  let deadB: number | null = null;
  const steps = Math.round(DURATION / TICK);
  const series: SeriesPoint[] = [{ t: 0, a: 100, b: 100 }];
  let frozenA = 100;
  let frozenB = 100;
  let b4 = 0;

  for (let i = 1; i <= steps; i++) {
    const t = i * TICK;

    if (deadA === null && deadB === null) {
      const stA = pa.seongsaProb > 0 ? Math.min(5, Math.floor(t / pa.droneCd) * pa.seongsaProb) : 0;
      const stB = pb.seongsaProb > 0 ? Math.min(5, Math.floor(t / pb.droneCd) * pb.seongsaProb) : 0;
      /* 성사 5중첩 풀스택 시 전체 DPS 약 +24% (연소 38%->51% 실측 기반, 31.84s 평균 +18.7%) */
      const multA = 1 + 0.048 * stA;
      const multB = 1 + 0.048 * stB;
      let aw: number, ad: number, ab: number, asv: number, bw: number, bd: number, bb: number, bsv: number;
      if (wA || wB) {
        /* v5: 피해감소 창은 ‘맞는 쪽’의 아크·수령만 건다(역수 합산 = 곱) */
        const winB = wB ? winPool(pb, t - TICK, t, shB ? B.shield : 0) : 1;
        const winA = wA ? winPool(pa, t - TICK, t, shA ? A.shield : 0) : 1;
        const topSt = Math.max(senSt3(A, t), senSt3(B, t));
        const ramp = hasSen ? burnRamp(topSt) : 1;
        const rs = hasSen ? reflSt(t) : 1;
        if (wA) {
          aw = pa.wRate * winB * TICK;
          ad = pa.droneW * winB * TICK * (1 + CONST.DRONE_STACK * senSt3(A, t));
          ab = pa.burnW * ramp * TICK; /* 연소는 피해감소 창 면제 */
          asv = 0;
        } else {
          aw = pa.dpsW * multA * TICK;
          ad = pa.dpsD * multA * TICK;
          ab = pa.dpsB * multA * TICK;
          asv = pa.dpsS * multA * TICK;
        }
        if (wB) {
          bw = pb.wRate * winA * TICK;
          bd = pb.droneW * winA * TICK * (1 + CONST.DRONE_STACK * senSt3(B, t));
          bb = pb.burnW * ramp * TICK;
          bsv = 0;
        } else {
          bw = pb.dpsW * multB * TICK;
          bd = pb.dpsD * multB * TICK;
          bb = pb.dpsB * multB * TICK;
          bsv = pb.dpsS * multB * TICK;
        }
        /* 반사 채널: 상대 드론 스킬타 × 내 반사% × 중첩(감소 버프 적용 후 값에 곱) */
        const refA = wA ? pa.droneW * CONST.SKILL_SHARE * winB * TICK * rs * pb.refPct : 0;
        const refB = wB ? pb.droneW * CONST.SKILL_SHARE * winA * TICK * rs * pa.refPct : 0;
        chA.r += refA;
        chB.r += refB;
        const dmgToB = aw + ad + ab + asv + refB;
        const dmgToA = bw + bd + bb + bsv + refA;
        chA.w += aw;
        chA.d += ad;
        chA.b += ab;
        chA.s += asv;
        chB.w += bw;
        chB.d += bd;
        chB.b += bb;
        chB.s += bsv;
        dealA += dmgToB;
        dealB += dmgToA;
        hpB -= dmgToB;
        hpA -= dmgToA;
      } else {
        aw = pa.dpsW * multA * TICK;
        ad = pa.dpsD * multA * TICK;
        ab = pa.dpsB * multA * TICK;
        asv = pa.dpsS * multA * TICK;
        bw = pb.dpsW * multB * TICK;
        bd = pb.dpsD * multB * TICK;
        bb = pb.dpsB * multB * TICK;
        bsv = pb.dpsS * multB * TICK;
        const dmgToB2 = aw + ad + ab + asv;
        const dmgToA2 = bw + bd + bb + bsv;
        chA.w += aw;
        chA.d += ad;
        chA.b += ab;
        chA.s += asv;
        chB.w += bw;
        chB.d += bd;
        chB.b += bb;
        chB.s += bsv;
        dealA += dmgToB2;
        dealB += dmgToA2;
        hpB -= dmgToB2;
        hpA -= dmgToA2;
      }

      const hA = (wA ? pa.healRateW : pa.healRate) * TICK;
      if (hpA > 0) {
        b4 = hpA;
        hpA = Math.min(A.hp, hpA + hA);
        healA += hpA - b4;
      }
      const hB = (wB ? pb.healRateW : pb.healRate) * TICK;
      if (hpB > 0) {
        b4 = hpB;
        hpB = Math.min(B.hp, hpB + hB);
        healB += hpB - b4;
      }

      /* 수령 「비상 실드」: 최대 HP 46.5% 이하 첫 통과 시 발동, 이후 영구 */
      if (!shA && wA && A.shield > 0 && hpA > 0 && hpA / A.hp <= CONST.SHIELD_TRIG) {
        shA = true;
        shieldAtA = t;
      }
      if (!shB && wB && B.shield > 0 && hpB > 0 && hpB / B.hp <= CONST.SHIELD_TRIG) {
        shB = true;
        shieldAtB = t;
      }
      /* 비상 리페어: 30% 이하에서 1회 최대 HP 회복 */
      if (repA > 0 && hpA > 0 && hpA / A.hp <= CONST.REPAIR_TRIG) {
        b4 = hpA;
        hpA = Math.min(A.hp, hpA + repA);
        healA += hpA - b4;
        repA = 0;
      }
      if (repB > 0 && hpB > 0 && hpB / B.hp <= CONST.REPAIR_TRIG) {
        b4 = hpB;
        hpB = Math.min(B.hp, hpB + repB);
        healB += hpB - b4;
        repB = 0;
      }

      if (hpA <= 0) {
        if (cdA > 0) {
          hpA = Math.min(A.hp, cdA);
          healA += hpA;
          cdA = 0;
        } else {
          hpA = 0;
          deadA = t;
        }
      }
      if (hpB <= 0) {
        if (cdB > 0) {
          hpB = Math.min(B.hp, cdB);
          healB += hpB;
          cdB = 0;
        } else {
          hpB = 0;
          deadB = t;
        }
      }
      if (deadA !== null || deadB !== null) {
        frozenA = (hpA / A.hp) * 100;
        frozenB = (hpB / B.hp) * 100;
      }
      series.push({ t, a: (hpA / A.hp) * 100, b: (hpB / B.hp) * 100 });
    } else {
      /* 전투 종료 — 로그 집계처럼 격추 시점에서 멈춘다(차트도 고정). */
      series.push({ t, a: frozenA, b: frozenB });
    }
  }

  /* 남은 시간은 마지막 상태로 채운다(차트용) */
  while (series.length <= steps) {
    series.push({ t: series.length * TICK, a: frozenA, b: frozenB });
  }

  const winner: "A" | "B" =
    deadB !== null && deadB <= DURATION && (deadA === null || deadB < deadA) ? "A" : "B";
  return {
    winner,
    deadA,
    deadB,
    dealA,
    dealB,
    healA,
    healB,
    chA,
    chB,
    shieldAtA,
    shieldAtB,
    endA: (hpA / A.hp) * 100,
    endB: (hpB / B.hp) * 100,
    series,
    pa,
    pb,
  };
}

export const BRANCH_DEFS: BranchDef[] = [
  { id: "none", label: "둘 다 미발동", a: false, b: false },
  { id: "aonly", label: "나만 발동", a: true, b: false },
  { id: "bonly", label: "상대만 발동", a: false, b: true },
  { id: "both", label: "둘 다 발동", a: true, b: true },
];

/** 내가 살아 있다고 가정했을 때 상대를 격추하는 시각(상대 구사일생 분기별) */
export function killTimeOf(A: Side, B: Side, bCdFired: boolean): number | null {
  const Ak = cloneSide(A);
  Ak.hp = 1e12;
  const r = simulate(Ak, B, { a: false, b: !!bCdFired });
  return r.deadB;
}

/** 정규화된 진영 두 개로 전체 계산 */
export function matchupN(A: Side, B: Side): Matchup {
  const pA = clamp(A.cd, 0, 1);
  const pB = clamp(B.cd, 0, 1);
  const probs: Record<string, number> = {
    none: (1 - pA) * (1 - pB),
    aonly: pA * (1 - pB),
    bonly: (1 - pA) * pB,
    both: pA * pB,
  };
  const pa = profile(A, B);
  const pb = profile(B, A);
  const branches: BranchResult[] = BRANCH_DEFS.map((d) => {
    const r = simulate(A, B, d);
    const kt = killTimeOf(A, B, d.b);
    return {
      ...r,
      id: d.id,
      label: d.label,
      p: probs[d.id],
      win: r.winner === "A",
      killTime: kt,
      reachable: kt !== null && kt <= DURATION,
    };
  });
  let winRate = 0;
  let ceiling = 0;
  branches.forEach((b) => {
    if (b.win) winRate += b.p;
    if (b.reachable) ceiling += b.p;
  });
  const needDps = (B.hp + pb.cdHeal + pb.healRate * DURATION) / DURATION;
  return {
    A,
    B,
    pa,
    pb,
    branches,
    winRate,
    ceiling,
    needDps,
    dpsGap: needDps / Math.max(1e-9, pa.dps) - 1,
    base: branches[0],
    valid: A.cp > 0 && B.cp > 0,
  };
}

export function matchup(Araw: RawSide, Braw: RawSide): Matchup {
  return matchupN(norm(Araw), norm(Braw));
}

/* ── 역전 처방 6종 ─────────────────────────────────── */
export const WHATIFS: WhatIfDef[] = [
  {
    id: "rage",
    tag: "01",
    title: "아크 → 격노 + 치약 유지",
    why: "격노 기본 힐 ×1.29 + 패시브 치유강화 +50%p. 치강 한 줄을 치약으로 돌려 상대 힐을 계속 누른다.",
    apply: (a) => {
      a.sentinel = "rage";
      a.healUp = Math.max(0, a.healUp - 50);
    },
  },
  {
    id: "sent",
    tag: "02",
    title: "센티넬 강화 +50%p",
    why: "센티넬 강화는 힐에 그대로 곱해진다(치유강화와 곱연산).",
    apply: (a) => {
      a.sentUp += 50;
    },
  },
  {
    id: "crit",
    tag: "03",
    title: "크리 +40%p",
    why: "크리 확률은 80%가 상한. 이미 포화면 그대로 0%p다.",
    apply: (a) => {
      a.crit += 40;
    },
  },
  {
    id: "acc",
    tag: "04",
    title: "명중 잉여분 → 크리 전환",
    why: "상대 회피를 넘긴 명중만 크리로 돌린다(명중 판정 손실 없이).",
    apply: (a, b) => {
      const surplus = a.acc - b.dodge;
      if (surplus > 0) {
        a.acc -= surplus;
        a.crit += surplus;
      }
    },
  },
  {
    id: "dr",
    tag: "05",
    title: "최종 피감 +10%p",
    why: "역수 점감식이라 10%p가 10% 경감은 아니지만 확실히 붙는다.",
    apply: (a) => {
      a.dmgRed += 10;
    },
  },
  {
    id: "ladybug",
    tag: "06",
    title: "무당벌레·드론 힐 +22%p",
    why: "기혼 무당벌레/드론 회복이 빠지면 같은 딜에도 유지력 차이로 격추된다.",
    apply: (a) => {
      a.passive += 22;
    },
  },
];

export function whatIfs(m: Matchup): WhatIfResult {
  const base = m.winRate;
  const pB = clamp(m.B.cd, 0, 1);
  const rows: WhatIfRow[] = WHATIFS.map((w) => {
    const A2 = cloneSide(m.A);
    const B2 = cloneSide(m.B);
    w.apply(A2, B2);
    const mm = matchupN(A2, B2);
    let marginBranch: BranchResult | null = null;
    mm.branches.forEach((b) => {
      if (b.id === "bonly") marginBranch = b;
    });
    const mb = marginBranch as BranchResult | null;
    return {
      id: w.id,
      tag: w.tag,
      title: w.title,
      why: w.why,
      winRate: mm.winRate,
      delta: mm.winRate - base,
      margin: mb ? mb.endA : 0,
      killA: mm.branches[0].deadB,
      m: mm,
      ceilingHit: Math.abs(mm.winRate - mm.ceiling) < 1e-9 && mm.winRate > 0,
    };
  });
  rows.sort((x, y) => {
    if (Math.abs(y.delta - x.delta) > 1e-9) return y.delta - x.delta;
    return y.margin - x.margin;
  });
  return { rows, base, oppCd: pB };
}

export interface Preset {
  id: string;
  label: string;
  /** 모바일 칩용 짧은 이름 */
  short: string;
  note: string;
  A: RawSide;
  B: RawSide;
}

export const PRESETS: Record<string, Preset> = {
  real: {
    id: "real",
    label: "실측1: 빨뚜 vs 비도",
    short: "실측1 · 비도",
    note: "2026-12-09·10 실전 로그 보정",
    A: {
      name: "빨뚜",
      cp: 59877038,
      hp: 1238560,
      acc: 427.9,
      dodge: 160.0,
      crit: 350.9,
      critRes: 160.0,
      critDmg: 249.8,
      critDmgRes: 30.0,
      dmgUp: 10,
      dmgRed: 57.15,
      battleDr: 0,
      burnUp: 369.7,
      burnDown: 144.8,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentinel: "arc",
      passive: 18,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "비도",
      cp: 66414716,
      hp: 1339150,
      acc: 200.0,
      dodge: 392.34,
      crit: 97.7,
      critRes: 239.09,
      critDmg: 200.0,
      critDmgRes: 38.3,
      dmgUp: 10,
      dmgRed: 50.4,
      battleDr: 18,
      burnUp: 120.8,
      burnDown: 150.0,
      healUp: 160.25,
      healDown: 149.2,
      sentUp: 186.65,
      sentinel: "rage",
      passive: 22,
      cdSlots: [35, 14, 0],
    },
  },
  real2: {
    id: "real2",
    label: "실측2: 빨뚜 vs player627508",
    short: "실측2 · 627508",
    note: "2026-12-12 실전 로그 (크리 0회·연소 45%·무당벌레 격차)",
    A: {
      name: "빨뚜",
      cp: 60483296,
      hp: 1247618,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 413.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      burnUp: 363.93,
      burnDown: 144.8,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "player627508",
      cp: 67610248,
      hp: 1282754,
      acc: 210.65,
      dodge: 106.3,
      crit: 374.96,
      critRes: 248.1,
      critDmg: 269.1,
      critDmgRes: 45.2,
      dmgUp: 16.4,
      dmgRed: 47.8,
      battleDr: 22,
      burnUp: 73.3,
      burnDown: 154.45,
      healUp: 235.45,
      healDown: 111.5,
      sentUp: 66.45,
      sentinel: "arc",
      passive: 28,
      cdSlots: [12, 8, 6],
    },
  },
  real3: {
    id: "real3",
    label: "실측3: 빨뚜 vs 玩玩vs玩玩",
    short: "실측3 · 玩玩",
    note: "2026-12-12 55.66M 격노·연소·센약113%·치약185% 세팅",
    A: {
      name: "빨뚜",
      cp: 60557464,
      hp: 1246390,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 235.0,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      burnUp: 369.72,
      burnDown: 324.06,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "玩玩vs玩玩",
      cp: 55658632,
      hp: 1122184,
      acc: 141.2,
      dodge: 75.0,
      crit: 95.4,
      critRes: 371.42,
      critDmg: 240.1,
      critDmgRes: 44.2,
      dmgUp: 9.45,
      dmgRed: 44.2,
      battleDr: 22,
      burnUp: 340.89,
      burnDown: 124.1,
      healUp: 143.55,
      healDown: 185.05,
      sentUp: 39.9,
      sentDown: 113.15,
      sentinel: "rage",
      passive: 14,
      cdSlots: [0, 0, 0],
    },
  },
  real4: {
    id: "real4",
    label: "실측4: 빨뚜 vs 難方小蘇肉",
    short: "실측4 · 難方",
    note: "2026-12-12 60.63M vs 60.68M (폭풍의 날개 힐0·성사 연소 압승)",
    A: {
      name: "빨뚜",
      cp: 60634264,
      hp: 1247618,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 413.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      burnUp: 363.93,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "難方小蘇肉",
      cp: 60684087,
      hp: 1247466,
      acc: 387.96,
      dodge: 88.8,
      crit: 367.1,
      critRes: 148.0,
      critDmg: 238.5,
      critDmgRes: 39.8,
      dmgUp: 13.5,
      dmgRed: 46.5,
      battleDr: 12,
      burnUp: 68.4,
      burnDown: 135.9,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 34.4,
      healDown: 225.25,
      sentUp: 119.4,
      sentDown: 81.3,
      sentinel: "storm",
      passive: 0,
      cdSlots: [12, 8, 6],
    },
  },
  real5: {
    id: "real5",
    label: "실측5: 빨뚜 vs dajung",
    short: "실측5 · dajung",
    note: "2026-12-12 성사+수령+광룡 · 쌍구사일생 31.84s 2.4만차 승리",
    A: {
      name: "빨뚜(성사)",
      cp: 60634264,
      hp: 1247618,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 413.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 22,
      burnUp: 363.93,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "dajung",
      cp: 64707229,
      hp: 1235196,
      acc: 386.22,
      dodge: 97.0,
      crit: 425.71,
      critRes: 163.1,
      critDmg: 243.3,
      critDmgRes: 51.5,
      dmgUp: 16.15,
      dmgRed: 50.25,
      battleDr: 22,
      burnUp: 87.8,
      burnDown: 161.84,
      healUp: 230.8,
      healDown: 50.2,
      sentUp: 48.7,
      sentDown: 92.3,
      sentinel: "rage",
      passive: 15,
      cdSlots: [12, 8, 0],
    },
  },
  real6: {
    id: "real6",
    label: "실측6: 빨뚜 vs 项真 (8초 승)",
    short: "실측6 · 项真(8초)",
    note: "2026-12-13 8초 압승 로그 · PVP 데미지 42.25 vs 21.10 · PVP 피해감소 40.00 vs 18.20",
    A: {
      name: "빨뚜",
      cp: 60667212,
      hp: 1248104,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 338.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 363.93,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 14, 0],
    },
    B: {
      name: "项真",
      cp: 80039312,
      hp: 1206039,
      acc: 361.78,
      dodge: 194.71,
      crit: 188.62,
      critRes: 267.96,
      critDmg: 251.4,
      critDmgRes: 64.1,
      dmgUp: 29.7,
      dmgRed: 67.45,
      battleDr: 0,
      pvpUp: 21.1,
      pvpDown: 18.2,
      allDmgDown: 14.0,
      burnUp: 173.94,
      burnDown: 213.91,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 79.0,
      healDown: 86.3,
      sentUp: 90.8,
      sentDown: 73.5,
      sentinel: "storm",
      passive: 20,
      cdSlots: [10, 14, 0],
    },
  },
  real7: {
    id: "real7",
    label: "실측7: 빨뚜 vs ashpool",
    short: "실측7 · ashpool",
    note: "2026-12-14 방어 격파·방어 반영 · 12~15초대 패배 (물리 3047 vs 3078 / 에너지 3390 vs 3060)",
    A: {
      name: "빨뚜",
      cp: 61249595,
      hp: 1247124,
      atkType: "phys",
      physBreak: 3047,
      physDef: 2706,
      engBreak: 2513,
      engDef: 3060,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 235.2,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 369.72,
      burnDown: 324.06,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "ashpool",
      cp: 59386468,
      hp: 992375,
      atkType: "energy",
      physBreak: 3064,
      physDef: 3078,
      engBreak: 3390,
      engDef: 3303,
      acc: 170.2,
      dodge: 113.7,
      crit: 110.3,
      critRes: 421.69,
      critDmg: 256.8,
      critDmgRes: 56.4,
      dmgUp: 23.2,
      dmgRed: 62.15,
      battleDr: 0,
      pvpUp: 40.2,
      pvpDown: 38.45,
      allDmgDown: 24.0,
      burnUp: 394.88,
      burnDown: 154.6,
      seongsa: 1,
      droneCd: 2.0,
      healUp: 157.8,
      healDown: 143.15,
      sentUp: 148.0,
      sentDown: 50.15,
      sentinel: "rage",
      passive: 0,
      cdSlots: [35, 14, 14],
    },
  },
  real8: {
    id: "real8",
    label: "실측8: 빨뚜 vs THUNDERKAT",
    short: "실측8 · THUNDERKAT",
    note: "2026-12-14 전투 로그 · 채널 분리(무기·드론·연소·센티넬) · 8.7초 패 (물리 2987 vs 3478 / 상대 3537 vs 2946) · 상대 PVP 피해감소 43.80% 속성창 실측(빨뚜 42.25 → −1.55%p) · 극락조자리 5급: 아군 최대 HP +5%·최대 3중첩(+15%)·전투 지속, 증가분이 현재 HP에 가산돼 치료량 157,276(2중첩 +10%)로 집계 — passive 40은 그 8.7초 +10%의 40초 환산 등가치",
    A: {
      name: "빨뚜",
      cp: 61134902,
      hp: 1250206,
      atkType: "phys",
      physBreak: 2987,
      physDef: 2946,
      engBreak: 2513,
      engDef: 2760,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 416.44,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 369.73,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "THUNDERKAT",
      cp: 65429318,
      hp: 1576212,
      atkType: "phys",
      physBreak: 3537,
      physDef: 3478,
      engBreak: 3140,
      engDef: 3090,
      acc: 368.0,
      dodge: 95.6,
      crit: 85.0,
      critRes: 185.5,
      critDmg: 200.0,
      critDmgRes: 38.5,
      dmgUp: 18.15,
      dmgRed: 60.45,
      battleDr: 16,
      pvpUp: 37.6,
      pvpDown: 43.8,
      allDmgDown: 25.0,
      burnUp: 82.9,
      burnDown: 143.0,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 55.4,
      healDown: 298.2,
      sentUp: 72.55,
      sentDown: 139.4,
      sentinel: "sky",
      passive: 40,
      cdSlots: [35, 0, 0],
    },
  },
  real9: {
    id: "real9",
    label: "실측9: 빨뚜 vs 兵貴神速",
    short: "실측9 · 兵貴神速",
    note: "2026-12-14 兵貴神速전 · 무기 공격력·무기별 피증·공속·방격(D=2,000) 정밀 계산 · 피해감소 창(아크 4초·수령 46.5%) · 반사 스킬타 · 연소 면제 · 구사일생 57.1% · 실측 0~10.24초 로그 재현",
    A: {
      name: "빨뚜",
      cp: 61134902,
      hp: 1250206,
      atkType: "phys",
      physBreak: 2987,
      physDef: 2946,
      engBreak: 2513,
      engDef: 2760,
      mainAtk: 281181,
      wingAtk: 318551,
      missileAtk: 333617,
      mainDmgUp: 14,
      wingDmgUp: 13,
      missileDmgUp: 13,
      mainAs: 41,
      wingAs: 31,
      missileAs: 41,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 416.44,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 366.73,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      reflectUp: 66.5,
      reflectPct: 0,
      shield: 44.3,
      arcDr: 18.7,
      repair: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "兵貴神速",
      cp: 64152364,
      hp: 1247495,
      atkType: "phys",
      physBreak: 3497,
      physDef: 3370,
      engBreak: 2779,
      engDef: 2903,
      mainAtk: 304880,
      wingAtk: 347290,
      missileAtk: 361994,
      mainDmgUp: 17,
      wingDmgUp: 19,
      missileDmgUp: 16,
      mainAs: 41,
      wingAs: 31,
      missileAs: 41,
      acc: 368.0,
      dodge: 95.6,
      crit: 85.0,
      critRes: 185.5,
      critDmg: 200.0,
      critDmgRes: 38.5,
      dmgUp: 10.25,
      dmgRed: 44.15,
      battleDr: 0,
      pvpUp: 47.6,
      pvpDown: 38.65,
      allDmgDown: 27.0,
      burnUp: 90.3,
      burnDown: 130.0,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 214.75,
      healDown: 141.45,
      sentUp: 50.35,
      sentDown: 37.1,
      sentinel: "arc",
      passive: 16,
      reflectUp: 53.3,
      reflectPct: 20.57,
      shield: 35.0,
      arcDr: 24.3,
      repair: 24,
      cdSlots: [0, 0, 0],
    },
  },
  real10: {
    id: "real10",
    label: "실측10: 빨뚜 vs THE HUMØNGØUƧ",
    short: "실측10 · HUMØNGØUƧ",
    note: "2026-12-14 THE HUMØNGØUƧ전 27.0초 승리 · 방격 Δ−1,763 완만 하한 · 연소약화 521% 감쇠 · 무기·드론·센티넬 빈 슬롯(전투기 19,746/발만) · 실측 딜 503,344 / 힐 189,932",
    A: {
      name: "빨뚜",
      cp: 61134904,
      hp: 1248609,
      atkType: "phys",
      physBreak: 2987,
      physDef: 2946,
      engBreak: 2513,
      engDef: 2760,
      mainAtk: 281181,
      wingAtk: 318551,
      missileAtk: 333617,
      mainDmgUp: 14,
      wingDmgUp: 13,
      missileDmgUp: 13,
      mainAs: 41,
      wingAs: 31,
      missileAs: 41,
      acc: 181.0,
      dodge: 98.6,
      crit: 88.9,
      critRes: 416.44,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 366.73,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      /* 로그 1발 값이 이미 창 적용 후 순(net) 값이라 아크 창은 0 — 이중 적용 방지 */
      arcDr: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "THE HUMØNGØUƧ",
      cp: 40114186,
      hp: 500305,
      atkType: "phys",
      physBreak: 4528,
      physDef: 4750,
      engBreak: 4415,
      engDef: 4774,
      mainAtk: 160623,
      wingAtk: 160295,
      missileAtk: 157668,
      mainDmgUp: 20,
      wingDmgUp: 20,
      missileDmgUp: 20,
      mainAs: 31,
      wingAs: 31,
      missileAs: 31,
      acc: 259.5,
      dodge: 163.0,
      crit: 162.1,
      critRes: 262.2,
      critDmg: 286.7,
      critDmgRes: 81.5,
      dmgUp: 37.85,
      dmgRed: 85.0,
      battleDr: 28,
      pvpUp: 49.2,
      pvpDown: 46.2,
      allDmgDown: 32.0,
      burnUp: 149.2,
      burnDown: 521.03,
      seongsa: 0,
      droneCd: 99,
      healUp: 127.4,
      healDown: 112.05,
      sentUp: 135.1,
      sentDown: 110.95,
      sentinel: "none",
      passive: 0,
      /* 무기·드론·센티넬 전부 빈 슬롯 → 전투기 본체 19,746/발(2.6초)만 */
      fighterOnly: 1,
      fighterDmg: 19746,
      fighterGap: 2.6,
      cdSlots: [0, 0, 0],
    },
  },
  rage: {
    id: "rage",
    label: "시뮬: 빨뚜(격노+치약) vs 비도",
    short: "시뮬 · 격노",
    note: "격노 전환 + 치강 1줄을 치약으로 교체",
    A: {
      name: "빨뚜(격노)",
      cp: 59877038,
      hp: 1238560,
      acc: 427.9,
      dodge: 160.0,
      crit: 350.9,
      critRes: 160.0,
      critDmg: 249.8,
      critDmgRes: 30.0,
      dmgUp: 10,
      dmgRed: 57.15,
      battleDr: 0,
      burnUp: 369.7,
      burnDown: 144.8,
      healUp: 181.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentinel: "rage",
      passive: 18,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "비도",
      cp: 66414716,
      hp: 1339150,
      acc: 200.0,
      dodge: 392.34,
      crit: 97.7,
      critRes: 239.09,
      critDmg: 200.0,
      critDmgRes: 38.3,
      dmgUp: 10,
      dmgRed: 50.4,
      battleDr: 18,
      burnUp: 120.8,
      burnDown: 150.0,
      healUp: 160.25,
      healDown: 149.2,
      sentUp: 186.65,
      sentinel: "rage",
      passive: 22,
      cdSlots: [35, 14, 0],
    },
  },
  blank: {
    id: "blank",
    label: "빈 프리셋 (직접 입력)",
    short: "빈 프리셋",
    note: "",
    A: {
      name: "나",
      cp: 0,
      hp: 0,
      acc: 0,
      dodge: 0,
      crit: 0,
      critRes: 0,
      critDmg: 0,
      critDmgRes: 0,
      dmgUp: 0,
      dmgRed: 0,
      battleDr: 0,
      burnUp: 100,
      burnDown: 100,
      healUp: 0,
      healDown: 0,
      sentUp: 0,
      sentinel: "other",
      passive: 18,
      cdSlots: [0, 0, 0],
    },
    B: {
      name: "상대",
      cp: 0,
      hp: 0,
      acc: 0,
      dodge: 0,
      crit: 0,
      critRes: 0,
      critDmg: 0,
      critDmgRes: 0,
      dmgUp: 0,
      dmgRed: 0,
      battleDr: 0,
      burnUp: 100,
      burnDown: 100,
      healUp: 0,
      healDown: 0,
      sentUp: 0,
      sentinel: "other",
      passive: 18,
      cdSlots: [0, 0, 0],
    },
  },
};

/** 프리셋 목록(칩 표시용, blank 제외) */
export const PRESET_LIST: Preset[] = [
  PRESETS.real,
  PRESETS.real2,
  PRESETS.real3,
  PRESETS.real4,
  PRESETS.real5,
  PRESETS.real6,
  PRESETS.real7,
  PRESETS.real8,
  PRESETS.real9,
  PRESETS.real10,
  PRESETS.rage,
];
