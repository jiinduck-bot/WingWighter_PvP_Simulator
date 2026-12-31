import { CONST, normalizeScrambleItem, type AtkType, type RawSide, type SentinelKey } from "./sim-engine";
import { ALL_KEYS, FIELDS, type FieldKey, type SpiritKey } from "./fields";
import {
  cooldownCutSum,
  droneActivePatch,
  dronePassivePatch,
  officialDronePatch,
  officialSpiritPatch,
  sentinelApply,
  type DronePick,
  type SentinelPassivePick,
  type SentinelPick,
  type SpiritPick,
} from "./wf-engine-link";
import { DRONE_BY_ID, PASSIVE_BY_CAT, SENTINEL_BY_ID, SENTINEL_PASSIVE_BY_GRP, SENTINEL_PASSIVE_GRADES, SPIRIT_BY_ID, displayName, passiveRow, round2 } from "./wf-db";
import type { SentinelPassiveGrade } from "./wf-db";
import { DRONE_STAR_MAX, droneStat, droneTotals, starActiveLv } from "./drone-stats";
import { isMainGrade, isMainGradeYellowOrAbove, isSetKind, type MainGrade, type SetKind } from "./parse-types";

export interface Draft {
  name: string;
  /** 공격 속성 — 물리(phys) / 에너지(energy). 방어 격파 얼굴을 고른다 */
  atkType: AtkType;
  /** v6.4 슬롯별 속성(선택) — 없으면 atkType 을 따른다. 드론은 fighterAtkType 상속 */
  mainAtkType?: AtkType;
  wingAtkType?: AtkType;
  missileAtkType?: AtkType;
  fighterAtkType?: AtkType;
  fields: Record<FieldKey, string>;
  sentinel: SentinelKey;
  /**
   * 엔진 기혼 키 — 예전 UI 호환용. `spiritPicks` 가 비어 있을 때만 쓰인다.
   * (공식 픽이 있으면 그쪽이 엔진 값을 계산한다)
   */
  spirits: SpiritKey[];
  /** 공식 데이터 기혼 픽 (최대 3) */
  spiritPicks: SpiritPick[];
  /** 공식 데이터 드론 픽 (3슬롯) */
  dronePicks: DronePick[];
  /** 공식 데이터 센티넬 픽 */
  sentinelPick: SentinelPick | null;
  cdSlots: [number, number, number];
  /** v6: 5세트(Conqueror/Thor/Destroyer/Optimus/Megatron) 효과 — 최종 피해 ×1.30 */
  set5: boolean;
  /** v7.15: 정복자(Conqueror) 세트 메인건 ×10 기댓값 반영 여부 — v7.17 자동 판정 전용(수동 체크 없음).
   * `setName === "conqueror"` 이고 `mainGrade` 가 노랑 이상(yellow | red | rainbow)일 때만 true */
  conqX10?: boolean;
  /** v7.15: 판독된 5세트 이름 — 정복자면 ×10 자동 적용 후보(v7.17) */
  setName?: SetKind;
  /** v7.17: 판독된 주무기(메인건) 카드 테두리 등급 — 노랑 이상일 때만 ×10 자동 적용 */
  mainGrade?: MainGrade;
  /** 스타 쟁탈전 방어 아이템 — 임시 스위치(상대 B 숨은 변수창 전용·미검증). 없으면 'none' */
  scrambleItem?: string;
  /**
   * 센티넬 패시브 [변경분 스탯 연동] — 기본 ON.
   * ON이면 기준점(`baselineSentinelPassives`) 대비 차이(Δ)만 `fields`에 가산된다(2026-12-18).
   */
  sentinelLink: boolean;
  /** 연동 기준점 — 이 시점의 패시브 4칸이 0점(Δ=0). 자동 추출·연동 ON 시점에 잡힌다 */
  baselineSentinelPassives?: SentinelPassivePick[];
  /** 연동으로 `fields`에 Δ를 가산하기 전 원본 문자열(키별) — 되돌릴 때 사용 */
  sentinelFieldBase?: Record<string, string>;
}

export function emptyDronePick(): DronePick {
  return { id: null, activeLv: 1, passives: [], level: 1, star: 1, shownAtk: null, shownHp: null };
}

export function emptyDraft(name = ""): Draft {
  const fields = {} as Record<FieldKey, string>;
  for (const k of ALL_KEYS) fields[k] = "";
  return {
    name,
    atkType: "phys",
    fields,
    sentinel: "other",
    spirits: [],
    spiritPicks: [],
    dronePicks: [emptyDronePick(), emptyDronePick(), emptyDronePick()],
    sentinelPick: null,
    cdSlots: [0, 0, 0],
    set5: false,
    sentinelLink: true,
  };
}

export function draftFromRaw(raw: RawSide, fallbackName = ""): Draft {
  const d = emptyDraft(raw.name ?? fallbackName);
  d.atkType = raw.atkType === "energy" ? "energy" : "phys";
  /* 참고 행(PvP 미반영)은 RawSide에 없다 — 게임 값이 아닌 한 비워 둔다 */
  const raws = raw as Record<string, unknown>;
  for (const f of FIELDS) {
    const v = raws[f.key];
    d.fields[f.key] = v === undefined || v === null || v === "" ? "" : String(v);
  }
  const sentinel = raw.sentinel as SentinelKey | undefined;
  d.sentinel = sentinel ?? "other";
  d.cdSlots = [
    Number(raw.cdSlots?.[0] ?? 0),
    Number(raw.cdSlots?.[1] ?? 0),
    Number(raw.cdSlots?.[2] ?? 0),
  ];
  d.set5 = raw.set5 === true || Number(raw.set5) > 0;
  if (Number(raw.conqMainX10P ?? 0) > 0) d.conqX10 = true;
  const scramble = normalizeScrambleItem(raw.scrambleItem);
  if (scramble !== "none") d.scrambleItem = scramble;
  /* v6.4 슬롯별 속성(선택) — phys/energy 만 옴김 */
  for (const k of ["mainAtkType", "wingAtkType", "missileAtkType", "fighterAtkType"] as const) {
    const v = raw[k];
    if (v === "phys" || v === "energy") d[k] = v;
  }
  return d;
}

/**
 * 초안 → 엔진 입력.
 * (센티넬 패시브 변경분 Δ는 `fields`에 이미 반영돼 있다 — `sentinelLink`·기준점은 UI 상태 전용)
 *
 * 공식 픽(`spiritPicks`·`dronePicks`·`sentinelPick`)이 있으면 그 값이 엔진 입력으로 들어간다.
 * 예전 저장값(엔진 키만 있는 `spirits`)은 픽이 없는 종류에 한해 기존 실측 상수를 그대로 쓴다.
 */
export function draftToRaw(d: Draft): RawSide {
  const out: Record<string, unknown> = {
    name: d.name.trim() || undefined,
    atkType: d.atkType === "energy" ? "energy" : "phys",
    sentinel: d.sentinel,
    cdSlots: [d.cdSlots[0] || 0, d.cdSlots[1] || 0, d.cdSlots[2] || 0],
  };
  /* v6.4 슬롯별 속성(선택) — 입력이 있으면 그대로, 없으면 엔진이 atkType 으로 fallback */
  if (d.mainAtkType) out.mainAtkType = d.mainAtkType === "energy" ? "energy" : "phys";
  if (d.wingAtkType) out.wingAtkType = d.wingAtkType === "energy" ? "energy" : "phys";
  if (d.missileAtkType) out.missileAtkType = d.missileAtkType === "energy" ? "energy" : "phys";
  if (d.fighterAtkType) out.fighterAtkType = d.fighterAtkType === "energy" ? "energy" : "phys";
  /* TODO(unverified): Star Scramble item formula — 상대 B 숨은 변수창의 임시 스위치. 'none' 이면 키를 넣지 않는다 */
  const scramble = normalizeScrambleItem(d.scrambleItem);
  if (scramble !== "none") out.scrambleItem = scramble;

  for (const f of FIELDS) {
    /* 인게임 창의 참고 행(PvP 미반영)은 표시·저장만 한다 — 엔진 입력에 절대 넣지 않는다 */
    if (f.ref) continue;
    const raw = (d.fields[f.key] ?? "").trim();
    if (raw === "") continue;
    const n = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    out[f.key] = n;
  }

  /* ── 기혼 ──────────────────────────────────────────────
     공식 픽이 있으면 공식 수치, 없으면 예전 엔진 키의 실측 상수. */
  const spirits = new Set(d.spirits ?? []);
  const pickedIds = new Set((d.spiritPicks ?? []).map((p) => p.id));
  const pickedKey = (id: number) => (id === 7 ? "seongsa" : id === 4 ? "suryeong" : id === 19 ? "gwangryong" : id === 37 ? "ladybug" : null);
  const pickedKeys = new Set((d.spiritPicks ?? []).map((p) => pickedKey(p.id)).filter(Boolean) as string[]);

  let battleDr = typeof out.battleDr === "number" ? out.battleDr : 0;
  if (spirits.has("suryeong") && !pickedKeys.has("suryeong")) battleDr += 35;
  if (spirits.has("gwangryong") && !pickedKeys.has("gwangryong")) battleDr += 18;
  if (spirits.has("ladybug") && !pickedKeys.has("ladybug")) {
    const base = typeof out.passive === "number" ? out.passive : CONST.DEFAULT_PASSIVE;
    out.passive = base + 22;
  }

  let seongsa = spirits.has("seongsa") && !pickedKeys.has("seongsa") ? 1 : 0;

  const spiritPatch = officialSpiritPatch(d.spiritPicks ?? [], d.dronePicks ?? []);
  if (spiritPatch.patch.battleDr) battleDr += spiritPatch.patch.battleDr;
  if (spiritPatch.patch.repair !== undefined) out.repair = spiritPatch.patch.repair;
  if (spiritPatch.patch.seongsa) seongsa = 1;
  if (spiritPatch.patch.seongsaBoost) out.seongsaBoost = spiritPatch.patch.seongsaBoost;
  /* v6 ② 수령 — 동적 발동(HP 문턱) · 실드 배율 (1−shield)×(1−광룡) */
  if (spiritPatch.patch.shield) {
    out.shield = spiritPatch.patch.shield;
    out.shieldTrig = spiritPatch.patch.shieldTrig ?? 0.3;
  }
  if (spiritPatch.patch.gwangryong) out.gwangryong = spiritPatch.patch.gwangryong;
  /* v6 ③ 독갈 오버로드 — 전투 시작 크리티컬 피해 가산 */
  if (spiritPatch.patch.dokgal) out.dokgal = spiritPatch.patch.dokgal;
  /* v6 ⑤ 용제 포화 사격 — 적 HP 60% 이상 조건부 */
  if (spiritPatch.patch.yongje) out.yongje = spiritPatch.patch.yongje;
  /* 적영 등 「모든 적에 대한 데미지 증가」 — 최종 피해 증가와 같은 분자 풀 */
  if (spiritPatch.patch.allDmgUp) {
    out.allDmgUp = round2((typeof out.allDmgUp === "number" ? out.allDmgUp : 0) + spiritPatch.patch.allDmgUp);
  }
  /* 마안(Evil Eye) — 무기 크리 0 · 연소 +% · 크리 초과분 10%당 연소 치명타 +% */
  if (spiritPatch.patch.critOff) out.critOff = 1;
  if (spiritPatch.patch.burnBoost) {
    out.burnBoost = round2((typeof out.burnBoost === "number" ? out.burnBoost : 0) + spiritPatch.patch.burnBoost);
  }
  if (spiritPatch.patch.burnCritPer10) {
    out.burnCritPer10 = round2((typeof out.burnCritPer10 === "number" ? out.burnCritPer10 : 0) + spiritPatch.patch.burnCritPer10);
  }
  /* v6.2 공개 데이터 기혼 45종 전수 선반영 — 스탯 가산·최대 HP·주기 피해 */
  const addField = (key: string, v: number | undefined) => {
    if (!v) return;
    const cur = typeof out[key] === "number" ? (out[key] as number) : 0;
    out[key] = round2(cur + v);
  };
  addField("crit", spiritPatch.patch.critAdd);
  addField("critRes", spiritPatch.patch.critResAdd);
  addField("dodge", spiritPatch.patch.dodgeAdd);
  addField("acc", spiritPatch.patch.accAdd);
  addField("burnUp", spiritPatch.patch.burnUpAdd);
  addField("reflectUp", spiritPatch.patch.reflectUpAdd);
  addField("sentUp", spiritPatch.patch.sentUpAdd);
  addField("healUp", spiritPatch.patch.healUpAdd);
  if (spiritPatch.patch.elecUpAdd) out.elecUp = round2((typeof out.elecUp === "number" ? (out.elecUp as number) : 0) + spiritPatch.patch.elecUpAdd);
  if (spiritPatch.patch.critDmgAdd) out.dokgal = round2((typeof out.dokgal === "number" ? (out.dokgal as number) : 0) + spiritPatch.patch.critDmgAdd);
  if (spiritPatch.patch.maxHpPct) {
    const hp = typeof out.hp === "number" ? (out.hp as number) : 0;
    if (hp > 0) out.hp = Math.round(hp * (1 + spiritPatch.patch.maxHpPct / 100));
  }
  if (spiritPatch.patch.spDmg) {
    out.spDmg = round2((typeof out.spDmg === "number" ? (out.spDmg as number) : 0) + spiritPatch.patch.spDmg);
    out.spDmgCd = spiritPatch.patch.spDmgCd ?? 2;
  }
  /* v6.4 와황(13) 「오버히트」 — 2초 주기 · 층당 크리 피해 +% · 최대 8층 */
  if (spiritPatch.patch.toadPct) {
    out.toadPct = spiritPatch.patch.toadPct;
    out.toadPeriod = spiritPatch.patch.toadPeriod ?? 2;
    out.toadMax = spiritPatch.patch.toadMax ?? 8;
  }
  /* v7.19 강철 발톱(18) 「고급 센티넬 오버로드」 — period초마다 센티넬 강화 +pct% × 최대 N층.
     40초 정적 평균(sentUpAdd) 대신 엔진이 틱별 동적 스택 n(t)=min(N, 1+⌊t/period⌋) 으로 힐 이벤트·공격형 센티넬에 반영한다. */
  if (spiritPatch.patch.clawPct) {
    out.clawPct = spiritPatch.patch.clawPct;
    out.clawPeriod = spiritPatch.patch.clawPeriod ?? 2;
    out.clawMaxStack = spiritPatch.patch.clawMaxStack ?? 5;
  }

  if (battleDr !== 0) out.battleDr = battleDr;
  if (seongsa) out.seongsa = seongsa;

  /* ── 센티넬 ── 고른 센티넬의 액티브·패시브를 공개 데이터 값으로 적용한다 */
  const sen = sentinelApply(d.sentinelPick ?? null);
  if (sen) {
    out.sentinel = sen.key;
    out.sentinelMods = sen.mods;
    /* v6.2 센티넬 액티브 피해 — 회복형이 아니면 cd·dam% 를 엔진에 넘긴다(천공의 기기는 기존 경로 유지) */
    if (!sen.active.isHeal && sen.active.cd > 0 && sen.active.dam > 0 && sen.active.dam > 0 && sen.key !== "sky") {
      out.sentCd = sen.active.cd;
      out.sentDam = sen.active.dam;
    }
    /* v7.0 회복형 센티넬 액티브 — 공개 표 그대로(stage 별 dam% · cd)를 치유식에 넘긴다 */
    if (sen.active.isHeal && sen.active.cd > 0 && sen.active.dam > 0) {
      out.sentHealDam = sen.active.dam;
      out.sentHealCd = sen.active.cd;
    }
    /* rider(패시브)는 스탯 가산 — 업타임 평균값 */
    for (const [k, v] of Object.entries(sen.adds)) {
      if (!v) continue;
      const cur = typeof out[k] === "number" ? (out[k] as number) : 0;
      out[k] = round2(cur + v);
    }
  } else if (d.sentinelPick === null) {
    /* 미장착을 골랐다면 힐·감소 창이 없다 */
    if (d.sentinel === "none") out.sentinel = "none";
  }

  /* ── 드론 ── 쿨감·구사일생은 공식 패시브 값이 직접 계산한다 */
  const dronePatch = officialDronePatch(d.dronePicks ?? []);
  /* v6 ⑤ 드론 액티브 — 오리온 +45% · 용자리 감전 +90% · 독수리 전기 폭상 +50% · 화로 쿨감 −10% */
  const droneAct = droneActivePatch(d.dronePicks ?? []);
  out.burnDrones = droneAct.burnDrones;
  out.reflectDrones = droneAct.reflectDrones;
  out.electricDrones = droneAct.electricDrones;
  if (droneAct.orionUp) out.orionUp = droneAct.orionUp;
  if (droneAct.dracoShock) out.dracoShock = droneAct.dracoShock;
  if (droneAct.aquilaCritDmg) out.aquilaCritDmg = droneAct.aquilaCritDmg;
  /* v6.2 드론 27종 액티브 rider 전수 */
  if (droneAct.elecUp) out.elecUp = droneAct.elecUp;
  if (droneAct.lichBurnUp) out.lichBurnUp = droneAct.lichBurnUp;
  if (droneAct.sagFlame) out.sagFlame = droneAct.sagFlame;
  if (droneAct.lyraStack) out.lyraStack = droneAct.lyraStack;
  if (droneAct.cerbStack) out.cerbStack = droneAct.cerbStack;
  if (droneAct.dispel) out.dispel = droneAct.dispel;
  if (droneAct.reflectUpDrone) out.reflectUpDrone = droneAct.reflectUpDrone;
  if (droneAct.apusHp) {
    out.apusHp = droneAct.apusHp;
    if (droneAct.apusInit) out.apusInit = droneAct.apusInit;
  }
  if (droneAct.grusDef) out.grusDef = droneAct.grusDef;
  if (droneAct.physShield) out.physShield = droneAct.physShield;
  if (droneAct.engShield) out.engShield = droneAct.engShield;
  if (droneAct.droneCritUp) out.droneCritUp = droneAct.droneCritUp;
  if (droneAct.physBreakFlat) out.physBreakFlat = droneAct.physBreakFlat;
  if (droneAct.engBreakFlat) out.engBreakFlat = droneAct.engBreakFlat;
  /* v6.4 드론 패시브 전종(공개 데이터) — 19153 판독분 포함 */
  const dronePas = dronePassivePatch(d.dronePicks ?? []);
  if (dronePas.droneDmgBoost) out.droneDmgBoost = dronePas.droneDmgBoost;
  if (dronePas.droneNormalPct) out.droneNormalPct = dronePas.droneNormalPct;
  if (dronePas.dronePhysPct) out.dronePhysPct = dronePas.dronePhysPct;
  if (dronePas.droneEngPct) out.droneEngPct = dronePas.droneEngPct;
  if (dronePas.droneTrajPct) out.droneTrajPct = dronePas.droneTrajPct;
  if (dronePas.droneExpTrajPct) out.droneExpTrajPct = dronePas.droneExpTrajPct;
  if (dronePas.droneReloadPct) out.droneReloadPct = dronePas.droneReloadPct;
  if (dronePas.droneExpReloadPct) out.droneExpReloadPct = dronePas.droneExpReloadPct;
  if (dronePas.droneCritP) out.droneCritP = dronePas.droneCritP;
  if (dronePas.droneCritDmgPct) out.droneCritDmgPct = dronePas.droneCritDmgPct;
  if (dronePas.dronePrecisionPct) out.dronePrecisionPct = dronePas.dronePrecisionPct;
  if (dronePas.droneResistPct) out.droneResistPct = dronePas.droneResistPct;
  if (dronePas.droneSkillBoostPct) out.droneSkillBoostPct = dronePas.droneSkillBoostPct;
  if (dronePas.droneReflectBoostPct) out.droneReflectBoostPct = dronePas.droneReflectBoostPct;
  if (dronePas.droneBurnBoostPct) out.droneBurnBoostPct = dronePas.droneBurnBoostPct;
  if (typeof out.droneCd !== "number") {
    /* v6.4 드론 쿨 — 드론별 max(자기 cat4 쿨감, 화로자리 −10%)의 발동률 평균.
       19153: 화로 28% → 2.16초 · 나머지 10% → 2.7초 (평균 3.0/2.49 = 1.204배).
       v6.3의 합산(38% → 1.86초)은 화로 본인에게만 붙는 쿨감까지 전 드론에 적용해 과대했다. */
    const base = 3.0;
    const fornax = droneAct.fornaxCdCut ?? 0;
    let rateSum = 0;
    let nDrone = 0;
    /* v7.7 연소 6층 FIFO 스택용 — 슬롯별(0=레프트·1=디펜더·2=라이트) 스킬 쿨·액티브 계수·궁수 슬롯 */
    const slotCd: number[] = [0, 0, 0];
    const slotMult: number[] = [0, 0, 0];
    /* v7.10 연소 채널 — 슬롯별 cat3 「연소 드론 연소 피해 +%」 · 드론 3기 전체 스킬 발동률 Σ(activeMult/cd) */
    const slotBurn: number[] = [0, 0, 0];
    /* v7.15 드론·연소 기준단위 — 슬롯별 activeMult·쿨·P_own(cat9+cat10/11+cat17)·자기 cat14/13/12/15 */
    const slotV15: { mult: number; cd: number; poolPct: number; critDmgPct: number; critPct: number; precisionPct: number; reloadPct: number }[] = [];
    const ft15: AtkType = (d.fighterAtkType ?? d.atkType) === "energy" ? "energy" : "phys";
    let rateAll = 0;
    let sagSlot = -1;
    (d.dronePicks ?? []).slice(0, 3).forEach((pick, slot) => {
      if (!pick?.id) return;
      let own = 0;
      for (const p of pick.passives ?? []) {
        if (p.cat !== 4 || !p.grade || p.level === null) continue;
        const fam = PASSIVE_BY_CAT.get(4);
        const row = fam ? passiveRow(fam, p.grade, p.level) : null;
        if (row) own = Math.max(own, Number(String(row.vals[0]).replace(/[^0-9.\-]/g, "")) || 0);
      }
      const cut = Math.max(own, fornax);
      const cd = Math.max(1.0, base * (1 - Math.min(90, cut) / 100));
      rateSum += base / cd;
      nDrone++;
      slotCd[slot] = round2(cd);
      const dInfo = DRONE_BY_ID.get(pick.id);
      let am = 0;
      if (dInfo) {
        const lv = Math.max(1, Math.min(8, pick.activeLv ?? 1));
        am = dInfo.activeMults[lv - 1] ?? 0;
        rateAll += am / cd;
        if (dInfo.element === "Burning") {
          slotMult[slot] = am;
          if (pick.id === 7) sagSlot = slot; /* 궁수자리 — 가연성(연소 데미지 +25%/층) */
        }
      }
      for (const p of pick.passives ?? []) {
        if (p.cat !== 3 || !p.grade || p.level === null) continue;
        const fam = PASSIVE_BY_CAT.get(3);
        const row = fam ? passiveRow(fam, p.grade, p.level) : null;
        if (row) slotBurn[slot] = Math.max(slotBurn[slot], Number(String(row.vals[0]).replace(/[^0-9.\-]/g, "")) || 0);
      }
      /* v7.15: 같은 드론 안 중복은 max — 기체별 패시브(cat 9·10·11·12·13·14·15·17)를 슬롯에 묶어 넘긴다 */
      const ownCat: Record<number, number> = {};
      for (const p of pick.passives ?? []) {
        if (p.cat === null || !p.grade || p.level === null) continue;
        if (![9, 10, 11, 12, 13, 14, 15, 17].includes(p.cat)) continue;
        const fam = PASSIVE_BY_CAT.get(p.cat);
        const row = fam ? passiveRow(fam, p.grade, p.level) : null;
        if (!row) continue;
        /* cat17 「탄도 개량」은 vals[1]=피해 % */
        const v = Number(String(row.vals[p.cat === 17 ? 1 : 0] ?? "").replace(/[^0-9.\-]/g, "")) || 0;
        if (v > 0) ownCat[p.cat] = Math.max(ownCat[p.cat] ?? 0, v);
      }
      slotV15[slot] = {
        mult: am,
        cd: round2(cd),
        poolPct: round2((ownCat[9] ?? 0) + (ft15 === "energy" ? ownCat[11] ?? 0 : ownCat[10] ?? 0) + (ownCat[17] ?? 0)),
        critDmgPct: round2(ownCat[14] ?? 0),
        critPct: round2(ownCat[13] ?? 0),
        precisionPct: round2(ownCat[12] ?? 0),
        reloadPct: round2(ownCat[15] ?? 0),
      };
    });
    out.droneCd = nDrone > 0 ? Math.max(1.0, round2(base / (rateSum / nDrone))) : Math.max(1.0, round2(base * (1 - Math.min(90, Math.max(0, fornax)) / 100)));
    if (nDrone > 0) {
      out.droneCds = slotCd;
      out.droneMults = slotMult;
      out.sagSlot = sagSlot;
      out.droneBurnBoosts = slotBurn;
      out.droneRateAll = Math.round(rateAll * 10000) / 10000;
      /* v7.15 슬롯별 입력 — 있으면 엔진이 U_S 기준단위 공식을 쓴다(없으면 v7.13 폴백) */
      out.droneSlots = [0, 1, 2].map(
        (i) => slotV15[i] ?? { mult: 0, cd: 3, poolPct: 0, critDmgPct: 0, critPct: 0, precisionPct: 0, reloadPct: 0 },
      );
      /* 거문고자리(Lyra, id 8) — G(n) 성장 게이트 */
      out.droneHasLyra = (d.dronePicks ?? []).slice(0, 3).some((p) => p?.id === 8) ? 1 : 0;
    }
  }

  if (dronePatch.patch.cdSlots && dronePatch.patch.cdSlots.some((v) => v > 0)) {
    out.cdSlots = dronePatch.patch.cdSlots;
  }

  /* ── v6 ⑥: 인게임 창의 '받는 피해 감소' 행을 PvP 계산에 넣는다 ──
     무기별 피감은 별도 곱 ×(1−x/100)로 확정(19054·19056).
     공중 피감(`airDown`)은 7판 비교에서 방어 풀에 넣으면 1타 오차가 2배로 커져(MAE 43→26%가 아니라 26→43%)
     **기본은 미반영**이고, 엔진에 선택 입력으로만 남긴다. */
  const fieldNum = (k: FieldKey): number => {
    const raw = (d.fields[k] ?? "").trim();
    if (raw === "") return 0;
    const n = Number(raw.replace(/,/g, ""));
    return Number.isFinite(n) ? n : 0;
  };
  /* v7.0 공개 PvP 피해식 입력 — 대공 피증/공중 피감(플레이어=공중 적) · 모든 적 피증 행 */
  const airUp = fieldNum("viewAirDmgUp");
  const airDown = fieldNum("viewAirDmgDown");
  const pubAllUp = fieldNum("viewAllDmgUp");
  if (airUp > 0) out.airUp = airUp;
  if (airDown > 0) out.airDown = airDown;
  if (pubAllUp > 0) out.pubAllUp = pubAllUp;
  /* 공개 드론 표(drone_levels×drone_stars) 3기 공격 합 — 드론 채널 척도 */
  const droneTot = dronePickTotals(d.dronePicks ?? []);
  if (droneTot.atk > 0) out.droneAtkSum = droneTot.atk;
  /* v7.3 드론 원소 강화·약화 패널값 — 전기 강화/약화 · 반사 약화 (드론 원소 배율 · 연소 지수 재산정) */
  const elecUpP = fieldNum("viewElecUp");
  const elecDownP = fieldNum("viewElecDown");
  const reflectDownP = fieldNum("viewReflectDown");
  if (elecUpP > 0) out.panelElecUp = elecUpP;
  if (elecDownP > 0) out.elecDown = elecDownP;
  if (reflectDownP > 0) out.reflectDown = reflectDownP;

  const mainDown = fieldNum("viewMainTakenDown");
  const wingDown = fieldNum("viewWingTakenDown");
  const missileDown = fieldNum("viewMissileTakenDown");
  if (mainDown > 0) out.mainDmgDown = mainDown;
  if (wingDown > 0) out.wingDmgDown = wingDown;
  if (missileDown > 0) out.missileDmgDown = missileDown;

  /* v6.1 특수속성 — 무기별 크리티컬률/저항 6종을 엔진 입력으로 넘긴다.
     전투속성 크리티컬률(상한 80%)과 별개 항으로 합산된다(19058·19070 실측). */
  const mcRate = fieldNum("viewMainCritRate");
  const wcRate = fieldNum("viewWingCritRate");
  const sicRate = fieldNum("viewMissileCritRate");
  const mcRes = fieldNum("viewMainCritRes");
  const wcRes = fieldNum("viewWingCritRes");
  const sicRes = fieldNum("viewMissileCritRes");
  if (mcRate > 0) out.mainCritRate = mcRate;
  if (wcRate > 0) out.wingCritRate = wcRate;
  if (sicRate > 0) out.missileCritRate = sicRate;
  if (mcRes > 0) out.mainCritRes = mcRes;
  if (wcRes > 0) out.wingCritRes = wcRes;
  if (sicRes > 0) out.missileCritRes = sicRes;

  /* 5세트(Conqueror/Thor/Destroyer/Optimus/Megatron) — 최종 피해 ×1.30 */
  if (d.set5) out.set5 = true;
  /* v7.15 정복자 5/5 메인건 ×10 기댓값 — 스위치를 켰을 때만 확률을 넘긴다(기본 0 = 미적용) */
  if (d.conqX10) out.conqMainX10P = CONST.CONQ_MAIN_X10_P;

  /* 반사 — v5.3 B5: 반사 딜은 **반사 스킬·드론 보유** 시에만 생긴다.
     v6.4: 드론 rider %(반사 드론 17%/층)가 있으면 그것을 그대로 쓴다 — 19153 반사 = 스킬타×17%×층(소수점 일치).
     반사 강화 스탯 환산(0.386×반사강화)은 반사 드론이 없을 때만 쓰는 구식 보정이다. */
  const explicitRefl = typeof out.reflectPct === "number" ? (out.reflectPct as number) : 0;
  const fromUp = round2(CONST.REFLECT_K * (typeof out.reflectUp === "number" ? (out.reflectUp as number) : 0));
  const fromDrone = dronePatch.patch.reflectPct ?? 0;
  if (fromDrone > 0) {
    /* v6.4: 반사 드론 rider %(17%/층)가 1순위 — 19153 반사 = 스킬타×17%×층 소수점 일치 */
    out.reflectPct = fromDrone;
    out.reflectSkill = 1;
  } else if (explicitRefl > 0) {
    out.reflectPct = Math.max(explicitRefl, fromUp);
    out.reflectSkill = 1;
  } else if (typeof out.reflectPct === "number") {
    /* 반사 스킬 없이 '스킬타 반사' 값만 있는 경우 — 엔진에 반사 채널을 열지 않는다(v5.3 B5) */
    delete out.reflectPct;
  }

  return out as RawSide;
}

/* ── 드론 레벨·성급 ─────────────────────────────────── */

/** 드론 픽에서 계산한 개별 공격/HP (레벨·성급 표 기준) */
export function dronePickStat(pick: DronePick | undefined | null): { atk: number; hp: number } | null {
  if (!pick?.id) return null;
  const d = DRONE_BY_ID.get(pick.id);
  if (!d) return null;
  return droneStat(d.grade, pick.level ?? 1, pick.star ?? 1);
}

/** 3기 합산 — 게임 드론 탭의 `공격`·`HP`(표시 드론 DPS)와 같은 값 */
export function dronePickTotals(picks: DronePick[]): { atk: number; hp: number; count: number } {
  const rows = (picks ?? [])
    .map((p) => {
      if (!p?.id) return null;
      const d = DRONE_BY_ID.get(p.id);
      if (!d) return null;
      return { grade: d.grade, level: p.level ?? 1, star: p.star ?? 1 };
    })
    .filter((x): x is { grade: string; level: number; star: number } => Boolean(x));
  return droneTotals(rows);
}

/**
 * 드론 구성을 바꿔 표시 공격력이 Δ만큼 달라질 때, 무기 표시 공격을 1:1로 따라 움직인다.
 * 2026-12-16 확정: 전투기 공격 W = 기본 + Σ드론공격 (세 무기 모두 0.10% 이내).
 */
export function shiftWeaponAtk(d: Draft, delta: number): Draft {
  if (!delta) return d;
  const fields = { ...d.fields };
  for (const k of ["mainAtk", "wingAtk", "missileAtk"] as FieldKey[]) {
    const raw = (fields[k] ?? "").replace(/,/g, "").trim();
    if (raw === "") continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    fields[k] = String(Math.max(0, Math.round(n + delta)));
  }
  return { ...d, fields };
}

/** 성급 → 액티브 스킬 단계 (원본 표의 activeLvl) */
export function starToActiveLv(star: number): number {
  return starActiveLv(star);
}

/** 공식 픽이 실제로 바꾸는 값 — UI 요약용 */
export function spiritEffects(d: Draft): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const picks = d.spiritPicks ?? [];

  for (const p of picks) {
    const s = SPIRIT_BY_ID.get(p.id);
    if (!s) continue;
    const skillLv = Math.max(1, Math.min(13, Math.floor(Math.max(0, Math.min(60, p.level)) / 5) + 1));
    out.push({ label: displayName(s.name), value: `Lv.${p.level} · 스킬 ${skillLv}` });
  }

  const patch = officialSpiritPatch(picks, d.dronePicks ?? []).patch;
  if (patch.battleDr) out.push({ label: "전투 피감", value: `+${patch.battleDr}% (공식)` });
  if (patch.repair !== undefined) out.push({ label: "비상 리페어", value: `${patch.repair}%` });
  if (patch.critOff) {
    out.push({
      label: "마안",
      value: `무기 크리 0 · 연소 +${patch.burnBoost ?? 0}% · 크리 초과 10%당 연소 치명타 +${patch.burnCritPer10 ?? 0}%`,
    });
  }
  if (patch.seongsa) {
    const droneInput = (d.dronePicks ?? []).some((x) => x.id);
    const burn = (d.dronePicks ?? []).filter((x) => x.id && DRONE_BY_ID.get(x.id)?.element === "Burning").length;
    out.push({
      label: "성사",
      value: droneInput ? (burn >= 3 ? "연소 스택 ON" : `연소 스택 ON · 연소 드론 ${burn}/3`) : "연소 스택 ON (드론 미입력)",
    });
  }

  /* 픽이 없는 예전 엔진 키 */
  const s = new Set(d.spirits ?? []);
  if (s.has("suryeong") && !picks.some((p) => p.id === 4)) out.push({ label: "수령(구)", value: "전투 피감 +35%" });
  if (s.has("gwangryong") && !picks.some((p) => p.id === 19)) out.push({ label: "광룡(구)", value: "전투 피감 +18%" });
  if (s.has("ladybug") && !picks.some((p) => p.id === 37)) out.push({ label: "무당벌레(구)", value: "패시브 +22%p" });
  if (s.has("seongsa") && !picks.some((p) => p.id === 7)) out.push({ label: "성사(구)", value: "연소 스택 ON" });
  return out;
}

export function droneEffects(d: Draft): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const picks = d.dronePicks ?? [];
  picks.forEach((p, i) => {
    if (!p.id) return;
    const dr = DRONE_BY_ID.get(p.id);
    if (dr) out.push({ label: `드론 ${i + 1}`, value: `${displayName(dr.name)} · 액티브 ${p.activeLv}` });
  });
  const patch = officialDronePatch(picks).patch;
  if (patch.droneCd) out.push({ label: "드론 쿨", value: `${patch.droneCd}s` });
  if (patch.cdSlots?.some((v) => v > 0)) out.push({ label: "구사일생", value: patch.cdSlots.map((v) => `${v}%`).join(" / ") });
  return out;
}

export function sentinelEffects(d: Draft): { label: string; value: string }[] {
  if (!d.sentinelPick?.id) return [];
  const s = SENTINEL_BY_ID.get(d.sentinelPick.id);
  if (!s) return [];
  return [{ label: displayName(s.name), value: `Lv.${d.sentinelPick.level} · 엔진 ${d.sentinel}` }];
}

export function isReady(d: Draft): boolean {
  const cp = Number((d.fields.cp ?? "").replace(/,/g, ""));
  const hp = Number((d.fields.hp ?? "").replace(/,/g, ""));
  return Number.isFinite(cp) && cp > 0 && Number.isFinite(hp) && hp > 0;
}

/* ── localStorage ─────────────────────────────────── */
const ME_KEY = "wfpvp.me.v1";

function clampNum(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

function parsePicks(input: unknown): SpiritPick[] {
  if (!Array.isArray(input)) return [];
  const out: SpiritPick[] = [];
  for (const x of input) {
    const o = x as { id?: unknown; level?: unknown };
    const id = Number(o?.id);
    if (!SPIRIT_BY_ID.has(id)) continue;
    out.push({ id, level: Math.round(clampNum(o?.level, 0, 60, 0)) });
    if (out.length >= 3) break;
  }
  return out;
}

function parseDronePicks(input: unknown): DronePick[] {
  const base = [emptyDronePick(), emptyDronePick(), emptyDronePick()];
  if (!Array.isArray(input)) return base;
  for (let i = 0; i < 3; i++) {
    const o = input[i] as
      | { id?: unknown; activeLv?: unknown; passives?: unknown; level?: unknown; star?: unknown; shownAtk?: unknown; shownHp?: unknown; starEstimated?: unknown; starBand?: unknown }
      | undefined;    if (!o) continue;
    const id = o.id === null || o.id === undefined ? null : Number(o.id);
    const band = Array.isArray(o.starBand) && o.starBand.length === 2 ? o.starBand : null;
    const pick: DronePick = {
      id: id !== null && DRONE_BY_ID.has(id) ? id : null,
      activeLv: Math.round(clampNum(o.activeLv, 1, 8, 1)),
      passives: [],
      level: Math.round(clampNum(o.level, 1, 200, 1)),
      star: Math.round(clampNum(o.star, 1, DRONE_STAR_MAX, 1)),
      shownAtk: o.shownAtk === null || o.shownAtk === undefined ? null : Math.round(clampNum(o.shownAtk, 0, 1e9, 0)),
      shownHp: o.shownHp === null || o.shownHp === undefined ? null : Math.round(clampNum(o.shownHp, 0, 1e9, 0)),
      ...(o.starEstimated === true
        ? {
            starEstimated: true,
            starBand: band
              ? ([Math.round(clampNum(band[0], 1, DRONE_STAR_MAX, 1)), Math.round(clampNum(band[1], 1, DRONE_STAR_MAX, DRONE_STAR_MAX))] as [number, number])
              : undefined,
          }
        : {}),
    };
    if (Array.isArray(o.passives)) {
      for (const p of o.passives) {
        if (pick.passives.length >= 5) break;
        const q = p as { cat?: unknown; grade?: unknown; level?: unknown };
        const catRaw = q?.cat;
        const catNum = catRaw === null || catRaw === undefined || catRaw === "" ? NaN : Number(catRaw);
        const cat = Number.isFinite(catNum) && PASSIVE_BY_CAT.has(catNum) ? catNum : null;
        const gradeRaw = String(q?.grade ?? "");
        const grade = ["Green", "Blue", "Purple", "Orange"].includes(gradeRaw) ? gradeRaw : null;
        const lvRaw = q?.level;
        const level = lvRaw === null || lvRaw === undefined || lvRaw === "" ? null : Math.round(clampNum(lvRaw, 1, 7, 1));
        /* 계열·등급·레벨 모두 비어 있는 칸만 버리고, 하나라도 있으면 placeholder 로 유지한다 */
        if (cat === null && grade === null && level === null) continue;
        pick.passives.push({
          cat,
          grade: grade as DronePick["passives"][number]["grade"],
          level,
        });
      }
    }
    base[i] = pick;
  }
  return base;
}

/** 저장값에서 센티넬 패시브 칸 배열 복원 (최대 4칸 · UI 표시·수기 수정용) */
function parseSentinelPassiveList(input: unknown): SentinelPassivePick[] {
  const rows: SentinelPassivePick[] = [];
  if (!Array.isArray(input)) return rows;
  for (const p of input) {
    const q = p as { grp?: unknown; grade?: unknown; level?: unknown };
    const grpRaw = q?.grp;
    const grp = grpRaw === null || grpRaw === undefined || grpRaw === "" ? null : Number(grpRaw);
    const grade = String(q?.grade ?? "");
    if (grp !== null && !SENTINEL_PASSIVE_BY_GRP.has(grp)) continue;
    if (!(SENTINEL_PASSIVE_GRADES as string[]).includes(grade)) continue;
    rows.push({
      grp,
      grade: grade as SentinelPassiveGrade,
      level: Math.round(clampNum(q?.level, 1, 10, 1)),
    });
    if (rows.length >= 4) break;
  }
  return rows;
}

function parseSentinelPick(input: unknown): SentinelPick | null {
  const o = input as { id?: unknown; level?: unknown; passives?: unknown } | null | undefined;
  if (!o || o.id === null || o.id === undefined) return null;
  const id = Number(o.id);
  if (!SENTINEL_BY_ID.has(id)) return null;
  const pick: SentinelPick = { id, level: Math.round(clampNum(o.level, 1, 150, 1)) };
  /* 패시브 칸은 UI 표시용 — 저장값을 되살리되 엔진 입력에는 쓰지 않는다.
     grp 가 null 이면 '계열 미확인' 칸(자동 판독이 등급·레벨만 읽은 경우) */
  const rows = parseSentinelPassiveList(o.passives);
  if (rows.length > 0) pick.passives = rows;
  return pick;
}

function parseSentinelFieldBase(input: unknown): Record<string, string> | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (v === undefined || v === null) continue;
    out[k] = String(v);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalize(input: unknown): Draft {
  const base = emptyDraft();
  if (!input || typeof input !== "object") return base;
  const o = input as Partial<Draft> & { fields?: Record<string, unknown> };
  const d = emptyDraft(typeof o.name === "string" ? o.name : "");
  if (o.atkType === "energy" || o.atkType === "phys") d.atkType = o.atkType;
  /* v6.4 슬롯별 속성(선택 입력) */
  for (const k of ["mainAtkType", "wingAtkType", "missileAtkType", "fighterAtkType"] as const) {
    const v = o[k];
    if (v === "energy" || v === "phys") d[k] = v;
  }
  /* 5세트 토글도 저장·복원한다 — 내 스탯 자동 판독으로 켜진 값이 새로고침 뒤 풀리지 않게 */
  if (o.set5 === true) d.set5 = true;
  /* v7.17: 판독된 세트 이름·주무기 등급을 복원하고, conqX10 은 저장값이 아니라 두 값에서 다시 계산한다
     (×10 수동 체크박스 없음 — 정복자 세트 + 주무기 노랑 이상일 때만 자동 적용, 미판독은 미적용) */
  if (isSetKind(o.setName)) d.setName = o.setName;
  if (isMainGrade(o.mainGrade)) d.mainGrade = o.mainGrade;
  d.conqX10 = d.setName === "conqueror" && isMainGradeYellowOrAbove(d.mainGrade);
  /* 스타 쟁탈전 방어 아이템(임시 스위치) — B 전용이지만 저장값에 있으면 복원해 둔다 */
  const scramble = normalizeScrambleItem(o.scrambleItem);
  if (scramble !== "none") d.scrambleItem = scramble;
  if (o.fields && typeof o.fields === "object") {
    for (const k of ALL_KEYS) {
      const v = o.fields[k];
      if (v !== undefined && v !== null) d.fields[k] = String(v);
    }
  }
  if (typeof o.sentinel === "string") d.sentinel = o.sentinel as SentinelKey;
  if (Array.isArray(o.spirits)) d.spirits = o.spirits.filter((x): x is SpiritKey => typeof x === "string") as SpiritKey[];
  d.spiritPicks = parsePicks(o.spiritPicks);
  d.dronePicks = parseDronePicks(o.dronePicks);
  d.sentinelPick = parseSentinelPick(o.sentinelPick);
  /* 센티넬 패시브 [변경분 스탯 연동] 상태 — 기본 ON */
  d.sentinelLink = o.sentinelLink === false ? false : true;
  if (Array.isArray(o.baselineSentinelPassives)) {
    const base = parseSentinelPassiveList(o.baselineSentinelPassives);
    if (base.length > 0) d.baselineSentinelPassives = base;
    else if (o.baselineSentinelPassives.length === 0) d.baselineSentinelPassives = [];
  }
  d.sentinelFieldBase = parseSentinelFieldBase(o.sentinelFieldBase);
  if (Array.isArray(o.cdSlots)) {
    d.cdSlots = [
      Number(o.cdSlots[0] ?? 0) || 0,
      Number(o.cdSlots[1] ?? 0) || 0,
      Number(o.cdSlots[2] ?? 0) || 0,
    ];
  }
  return d;
}

export function loadMyDraft(): Draft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ME_KEY);
    if (!raw) return null;
    const d = normalize(JSON.parse(raw));
    return isReady(d) ? d : null;
  } catch {
    return null;
  }
}

export function saveMyDraft(d: Draft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ME_KEY, JSON.stringify(d));
  } catch {
    /* 저장 공간이 없어도 계산은 계속된다 */
  }
}

export function clearMyDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ME_KEY);
  } catch {
    /* noop */
  }
}
