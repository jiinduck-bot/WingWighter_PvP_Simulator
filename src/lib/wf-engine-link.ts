/**
 * 공식 데이터 → 시뮬레이터 엔진(`sim-engine.ts`) 연결.
 *
 * 원칙
 *  1) 엔진에 **같은 의미의 입력 칸이 있는 효과만** 자동 반영한다. 숫자는 공식값을 그대로 쓴다.
 *     - 수령(Aqua Spirit)  최종 피해 감소 → `battleDr`
 *     - 광룡(Berserk Dragon) 최종 피해 감소 → `battleDr`
 *     - 무당벌레(Ladybug)  HP 30% 이하 1회 회복 → `repair`
 *     - 성사(Star Envoy)   연소 드론 연소 스택 → `seongsa` (+ `droneCd`)
 *     - 적영 등 모든 적 데미지 증가 → `allDmgUp`
 *     - 마안(Evil Eye)    무기 크리 0(연소 치환) · 연소 데미지 +% · 크리 초과분 10%당 연소 치명타 +%
 *                         → `critOff` · `burnBoost` · `burnCritPer10` (v5.3, 2026-12-17 18927 실측)
 *     - 드론 Cooldown Cut   스킬 쿨 −x% → `droneCd`
 *     - 드론 Cheating Death 사망 회피 확률 → `cdSlots`
 *     - 센티넬 아크/격노/천공 → 엔진 센티넬 키(`arc`/`rage`/`sky`)
 *  2) 엔진에 채널이 없는 효과(피증·치료·센티넬 강화 등 41종)는 **숫자를 억지로 넣지 않고** 참고로만 보여 준다.
 *  3) 기존 실측 보정값(수령 +35 / 광룡 +18 / 무당벌레 패시브 +22)은 그대로 남겨 두어 프리셋 12/12 가 바뀌지 않는다.
 *     공식값은 그 위에 겹치지 않는다 — 픽이 있으면 픽 쪽을 쓴다.
 */

import {
  DRONE_BY_ID,
  PASSIVE_BY_CAT,
  SENTINEL_BY_ID,
  SPIRIT_BY_ID,
  displayName,
  passiveRow,
  round2,
  spiritSkillRow,
} from "./wf-db";
import type { PassiveGrade, SentinelPassiveGrade } from "./wf-db";
import { CONST, type SentinelKey, type SentinelMods } from "./sim-engine";
import { koOf, KO_SENTINEL_ATTR } from "./wf-names";
import { droneRider, spiritEffect, spiritSkillLv, sentinelSkillLv } from "./wf-official";

/** 패시브 계열 표시명 — 인게임 한국어명이 있으면 `한국어 (English)` */
function passiveLabel(en: string): string {
  const ko = koOf("passive", en);
  return ko ? `${ko} (${en})` : en;
}

export interface SpiritPick {
  id: number;
  /** 기혼 레벨 Lv.0~60 (스킬 단계는 5레벨마다 +1) */
  level: number;
}

export interface DronePassivePick {
  /** null = 계열 미확인 placeholder(자동 판독이 이름을 못 채운 칸 — 5칸 골격 유지용) */
  cat: number | null;
  grade: PassiveGrade | null;
  level: number | null;
}

export interface DronePick {
  /** null = 빈 슬롯 */
  id: number | null;
  /** 액티브 스킬 레벨 1~8 (★5마다 +1) */
  activeLv: number;
  passives: DronePassivePick[];
  /** 드론 레벨 1~200 — 개별 공격/HP 를 표에서 계산한다 */
  level?: number;
  /** 성급 1~35 (성급당 +10%) */
  star?: number;
  /** 화면에 찍힌 개별 공격/HP (있으면 계산값과 나란히 보여 준다) */
  shownAtk?: number | null;
  shownHp?: number | null;
  /**
   * 성급을 화면 숫자·표시 공격/HP 로 확정하지 못하고 액티브 급수 구간으로 '추정'한 경우 true.
   * (별 5칸만 보이는 상대 드론 화면 — 2026-12-17)
   */
  starEstimated?: boolean;
  /** 추정일 때 실제 가능 범위 [lo, hi] (예: 7급 → [30, 34]) */
  starBand?: [number, number];
}

export interface SentinelPassivePick {
  /** 센티넬 패시브 18계열(`wfdb.json` sentinelPassives[].grp) — null = 계열 미확인 */
  grp: number | null;
  grade: SentinelPassiveGrade;
  /** 1~10 */
  level: number;
}

export interface SentinelPick {
  id: number | null;
  /** 센티넬 레벨 (스킬 단계는 Lv.1/20/40/60/80) */
  level: number;
  /**
   * 장착한 센티넬 패시브 스킬 칸 — **UI 입력·표시 전용**.
   * 패시브 수치는 인게임 속성 총람에 이미 합산되어 스탯 입력으로 들어오므로
   * `sentinelApply`/`draftToRaw` 는 이 값을 읽지 않는다(이중 합산 방지 · 2026-12-16 확정).
   */
  passives?: SentinelPassivePick[];
}

export interface LinkRow {
  /** applied = 엔진에 반영, ref = 참고(엔진 채널 없음), note = 주의 */
  kind: "applied" | "ref" | "note";
  label: string;
  official: string;
  engine: string;
}

/** 센티넬 레벨 → 스킬 단계 (Lv.1/20/40/60/80 → 1~5) */
export function sentinelSkillLevel(level: number): number {
  const lv = Math.max(1, Math.round(level));
  if (lv >= 80) return 5;
  if (lv >= 60) return 4;
  if (lv >= 40) return 3;
  if (lv >= 20) return 2;
  return 1;
}

const NUM = (tok: string | undefined): number => {
  if (!tok) return 0;
  const n = Number(String(tok).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** 엔진이 직접 모델링하는 기혼 — 2·4·7·15·19·36·37 (v6: 용제·독갈 추가) */
export const ENGINE_SPIRIT_IDS = [2, 4, 7, 15, 19, 36, 37] as const;

/** 「모든 적에 대한 데미지 증가」를 주는 기혼 — 상시인 34(적영)만 상시 가산, 2(용제)는 HP 60% 조건부 */
export const ALL_DMG_UP_SPIRITS = new Set([1, 2, 5, 23, 31, 34]);

export function isEngineSpirit(id: number): boolean {
  return (ENGINE_SPIRIT_IDS as readonly number[]).includes(id);
}

/** 픽에서 파생되는 엔진 기혼 키 */
export function engineKeyOfSpirit(id: number): "seongsa" | "suryeong" | "gwangryong" | "ladybug" | null {
  if (id === 7) return "seongsa";
  if (id === 4) return "suryeong";
  if (id === 19) return "gwangryong";
  if (id === 37) return "ladybug";
  return null;
}

export interface OfficialPatch {
  battleDr?: number;
  repair?: number;
  seongsa?: number;
  /** v7.3 성사 「열에너지 난류」 연소 데미지 증가 %/중첩 (스킬 Lv.3 = 35%) */
  seongsaBoost?: number;
  droneCd?: number;
  cdSlots?: number[];
  /** 모든 적에 대한 데미지 증가 — 최종 피해 증가와 같은 분자 풀(2026-12-16) */
  allDmgUp?: number;
  /** 반사 %(층당) — 초병 등 반격 드론 */
  reflectPct?: number;
  /** 마안 — 무기 크리 0(연소 치환) · 연소 데미지 +% · 크리 초과분 10%당 연소 치명타 +% */
  critOff?: number;
  burnBoost?: number;
  burnCritPer10?: number;
  sentinel?: SentinelKey;
  /* ── v6 (12/18 새 실전 7판) ───────────────────────────
   * ② 수령 — 0초부터 battleDr가 아니라 HP 문턱에서 동적 발동(비연소 채널 ×(1−shield)×(1−광룡)) */
  shield?: number;
  /** 수령 발동 문턱(최대 HP 비율) — 스킬1급 0.30 · 2급 0.355 */
  shieldTrig?: number;
  /** 광룡 방어 역장(%) — battleDr에 합산되고 실드 배율의 (1−광룡) 항에도 쓰인다 */
  gwangryong?: number;
  /** ③ 독갈 「오버로드」 — 전투 시작 크리티컬 피해 +%p */
  dokgal?: number;
  /** ⑤ 용제 「포화 사격」 — 적 HP 60% 이상일 때 모든 적 피해 +% */
  yongje?: number;
  /* ── v6.2 공개데이터(속성 총람 밖) 전수 선반영 ──
     기혼 45종의 전투 중 발동효과를 유형별로 옮긴다. */
  /** 전투 시작 시 스탯 가산(전투 속성·저항) — 기혼 3·8·30·35·38·39·40·41·42·43·45 등 */
  critAdd?: number;
  critResAdd?: number;
  dodgeAdd?: number;
  accAdd?: number;
  burnUpAdd?: number;
  elecUpAdd?: number;
  reflectUpAdd?: number;
  sentUpAdd?: number;
  healUpAdd?: number;
  /** 최대 HP +% — 화석(35) */
  maxHpPct?: number;
  /** 크리티컬 피해 +%p — 독갈(36)·와황(13) 등 */
  critDmgAdd?: number;
  /** 주기 피해 %(선령 6 = 290% / 2초) */
  spDmg?: number;
  spDmgCd?: number;
  /* ── v6.4 와황(13) 「오버히트」 ──
     2초마다 첫 공격 크리 시 크리티컬 피해 +%(층당), 최대 8층 */
  toadPct?: number;
  toadPeriod?: number;
  toadMax?: number;
  /* ── v7.19 강철 발톱(18) 「고급 센티넬 오버로드」 — 틱별 동적 스택 ──
     period초마다 센티넬 강화 +clawPct%(층당), 최대 clawMaxStack층(0.00초 첫 발동 포함).
     40초 정적 평균(sentUpAdd) 대신 엔진 simulate 가 틱마다 n(t)=min(max,1+⌊t/period⌋) 로 힐 이벤트·공격형 센티넬 sentAddF 에 가산한다. */
  clawPct?: number;
  clawPeriod?: number;
  clawMaxStack?: number;
}

export interface OfficialResult {
  patch: OfficialPatch;
  rows: LinkRow[];
}

/**
 * 기혼 픽 → 엔진 패치.
 * @param picks 선택한 기혼(최대 3)
 * @param dronePicks 드론 픽(성사의 "연소 드론 3기" 조건 확인용)
 */
export function officialSpiritPatch(picks: SpiritPick[], dronePicks: DronePick[]): OfficialResult {
  const patch: OfficialPatch = {};
  const rows: LinkRow[] = [];
  let battleDr = 0;

  for (const pick of picks) {
    const s = SPIRIT_BY_ID.get(pick.id);
    if (!s) continue;
    const skillLv = Math.max(1, Math.min(13, Math.floor(Math.max(0, Math.min(60, pick.level)) / 5) + 1));
    const vals = spiritSkillRow(s, skillLv);

    if (pick.id === 4) {
      /* v6 ②: 수령 비상 실드 — 0초부터 정적 battleDr로 넣지 않는다. HP가 문턱 이하로 내려간 시점부터
         비연소 채널만 (1−shield/100)×(1−광룡/100) 감소(19050·56·59 ×0.5846 정합). */
      const v = NUM(vals[1]);
      const trig = NUM(vals[0]) / 100;
      if (v > 0) {
        patch.shield = v;
        patch.shieldTrig = trig > 0 ? trig : 0.3;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 최종 피해 감소 ${v}%`,
          official: `스킬 ${skillLv} · HP ${vals[0]} 이하에서 발동(전투 종료까지)`,
          engine: `HP ${vals[0]} 이하 첫 통과 시 동적 발동 · 비연소 채널 ×(1−0.${v})×(1−광룡)`,
        });
      }
    } else if (pick.id === 19) {
      const v = NUM(vals[0]);
      if (v > 0) {
        battleDr += v;
        patch.gwangryong = v;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 최종 피해 감소 ${v}%`,
          official: `스킬 ${skillLv} · 전투 시작부터`,
          engine: "전투 피감 + 수령 실드 배율의 (1−광룡) 항",
        });
      }
    } else if (pick.id === 36) {
      /* v6 ③: 독갈 오버로드 — 전투 시작 크리티컬 피해 가산. 19056/19059 LV.4 +24%p → 2.381/2.402 */
      const v = NUM(vals[0]);
      if (v > 0) {
        patch.dokgal = v;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 크리티컬 피해 +${v}%p`,
          official: `스킬 ${skillLv} · 전투 시작 시(전투 종료까지)`,
          engine: `크리 배율 확정식에 +${round2(v / 100)} 가산`,
        });
      }
    } else if (pick.id === 2) {
      /* v6 ⑤: 용제 포화 사격 — 적 HP 60% 이상일 때 모든 적 데미지 증가 */
      const v = NUM(vals[1]);
      const thr = NUM(vals[0]);
      if (v > 0) {
        patch.yongje = v;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 모든 적에 대한 데미지 증가 +${v}%`,
          official: `스킬 ${skillLv} · 적 HP ${vals[0]} 이상일 때`,
          engine: `조건부(allDmgUp 풀) — 적 HP ${thr || 60}% 이상 틱에서만 가산`,
        });
      }
    } else if (pick.id === 37) {
      const v = NUM(vals[1]);
      if (v > 0) {
        patch.repair = v;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 최대 HP의 ${v}% 회복`,
          official: `스킬 ${skillLv} · HP ${vals[0]} 이하에서 1회 (PvP 전용)`,
          engine: "비상 리페어(HP 30% 이하 1회)",
        });
      }
    } else if (pick.id === 7) {
      const burnDrones = dronePicks.filter((d) => d.id && DRONE_BY_ID.get(d.id)?.element === "Burning").length;
      const ok = burnDrones >= 3;
      /* v6 ④: 성사 조건 — 연소 드론 3기 미만이면 발동 0 */
      patch.seongsa = ok ? 1 : 0;
      const saBoost = NUM(vals[0]);
      if (ok && saBoost > 0) patch.seongsaBoost = saBoost;
      rows.push({
        kind: ok ? "applied" : "note",
        label: `${displayName(s.name)} · 연소 피해 증가 ${vals[0]} (최대 ${vals[1]}중첩)`,
        official: `스킬 ${skillLv} · 연소 드론 3기 조건 · 연소 강화가 약화보다 ${vals[2]} 앞설 때마다 확률 +${vals[3]} (최대 ${vals[4]})`,
        engine: ok
          ? "성사 연소 스택 ON (연소 드론 3기)"
          : `연소 드론 ${burnDrones}/3기 — 조건 미충족으로 발동 0`,
      });
    } else if (pick.id === 15) {
      /* 마안(Evil Eye) — 2026-12-17 18927 A/B 실측으로 확정.
         전투 시작 시 ① 무기 크리티컬률 0(상대 크리저항 초과분을 연소 쪽으로 넘긴다)
         ② 연소 데미지 +스킬% ③ 크리 초과분 10%당 연소 치명타 +스킬%(연소 치명타 배율 3.0).
         실측: 무기 67발 전부 비크리 · 연소 정상상태 틱 12,663 → 23,526(×1.858). */
      const boost = NUM(vals[0]);
      const per10 = NUM(vals[2]);
      patch.critOff = 1;
      if (boost > 0) patch.burnBoost = boost;
      if (per10 > 0) patch.burnCritPer10 = per10;
      rows.push({
        kind: "applied",
        label: `${displayName(s.name)} · 무기 크리티컬률 0(연소 치환)`,
        official: `스킬 ${skillLv} · 전투 시작 시`,
        engine: "무기 크리 0 → 연소 치명타",
      });
      rows.push({
        kind: "applied",
        label: `${displayName(s.name)} · 연소 데미지 +${boost}%`,
        official: `스킬 ${skillLv} · 전투 시작 시`,
        engine: `연소 데미지 ×${round2(1 + boost / 100)}`,
      });
      rows.push({
        kind: "applied",
        label: `${displayName(s.name)} · 크리 초과분 ${vals[1] ?? "10%"}당 연소 치명타 +${per10}%`,
        official: `스킬 ${skillLv} · 내 크리 − 상대 크리저항 초과분`,
        engine: `연소 치명타 배율 ×3.0 · 초과 (내 크리−상대 크리저항)/10 × ${per10}%`,
      });
      if (picks.some((p) => p.id === 37)) {
        rows.push({
          kind: "note",
          label: "무당벌레 비상 리페어",
          official: "기혼 3장착 제한으로 마안과 함께 쓸 수 없음",
          engine: "리페어 힐 0",
        });
      }
    } else if (pick.id === 13) {
      /* v6.4 와황 「오버히트」 — 19153 실측: 2초마다 첫 공격 크리가 터지면 크리 피해 +10.5%(Lv.12)씩 최대 8층,
         연소 3층 해제. 크리 배율 2.615 → 3.455(×8층) 0.00% 일치. */
      const period = NUM(vals[0]) || 2;
      const per = NUM(vals[1]);
      const maxS = NUM(vals[2]) || 8;
      if (per > 0) {
        patch.toadPct = per;
        patch.toadPeriod = period;
        patch.toadMax = maxS;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 크리티컬 피해 +${per}%×${maxS}층`,
          official: `스킬 ${skillLv} · ${period}초마다 첫 전투기·메인건·윙건·미사일 공격이 크리이면 연소 3층 해제 + 크리 피해 +${per}%`,
          engine: `2초 주기 · 최대 ${maxS}층 · 크리 배율 +${per / 100}/층`,
        });
      }
    } else if (pick.id === 34) {
      /* 적영 — 전투 시작부터 영구 「모든 적에 대한 데미지 증가」.
         2026-12-16 풀 구조 확정: 최종 피해 증가와 **같은 분자 풀**에 가산한다. */
      const v = NUM(vals[0]);
      if (v > 0) {
        patch.allDmgUp = round2((patch.allDmgUp ?? 0) + v);
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 모든 적에 대한 데미지 증가 +${v}%`,
          official: `스킬 ${skillLv} · 전투 시작부터 전투 종료까지`,
          engine: "최종 피해 증가와 같은 분자 풀",
        });
      }
    } else if (pick.id === 18) {
      /* v7.19 강철 발톱(Steel Claw) 「고급 센티넬 오버로드」 — 2초마다 센티넬 강화 +pct%(최대 maxS층).
         구식: SPIRIT_META[18].token=0 이 주기 "2" 를 수치로 읽어 40초 정적 평균 +5(2×5×0.5) 가산 — 값·시점 둘 다 틀렸다.
         실측 20156 B(Lv14 7%): 4.00초 힐 3층(+21) · 8.00/12.00초 5층(+35) → 696,009 vs 694,076 (0.9972).
         실측 19321 B(Lv15 8%): 4~40초 힐 10회 2,492,058 vs 2,490,193 (0.9993).
         → 엔진 입력은 상수 sentUpAdd 가 아니라 동적 입력(clawPct·clawPeriod·clawMaxStack)으로 넘긴다. */
      const period = NUM(vals[0]) || 2;
      const pct = NUM(vals[1]);
      const maxS = NUM(vals[2]) || 5;
      if (pct > 0) {
        patch.clawPct = pct;
        patch.clawPeriod = period;
        patch.clawMaxStack = maxS;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 센티넬 강화 +${pct}%×${maxS}층(동적 스택)`,
          official: `스킬 ${skillLv} · ${vals[0]}초마다 센티넬 강화 +${vals[1]}, 최대 ${vals[2]}중첩(전투 종료까지)`,
          engine: `틱별 n_claw(t)=min(${maxS}, 1+⌊t/${period}⌋) — 힐 이벤트·공격형 센티넬 sentAddF 에 +${pct}%×n 동적 가산`,
        });
      }
    } else if (ALL_DMG_UP_SPIRITS.has(pick.id)) {
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · 모든 적에 대한 데미지 증가`,
        official: `스킬 ${skillLv} · ${s.skillName}`,
        engine: "조건부(회피·HP 구간·크리 발동) — 업타임 근거가 없어 엔진에 넣지 않음",
      });
    } else {
      /* v6.2 — 공개 데이터 기혼 45종 전수 선반영.
         SPIRIT_META 의 분류(stat/stack/delayed/dmg/heal/조건부)로 엔진 입력을 만든다. */
      const eff = spiritEffect(pick.id, skillLv);
      const meta = eff?.meta;
      if (!eff || !meta) {
        rows.push({
          kind: "ref",
          label: `${displayName(s.name)} · ${s.skillName}`,
          official: `스킬 ${skillLv}`,
          engine: "엔진 미반영(참고)",
        });
      } else if (meta.kind === "stat" && meta.field) {
        const v = eff.value;
        if (v > 0) {
          if (meta.field === "crit") patch.critAdd = round2((patch.critAdd ?? 0) + v);
          else if (meta.field === "critRes") patch.critResAdd = round2((patch.critResAdd ?? 0) + v);
          else if (meta.field === "dodge") patch.dodgeAdd = round2((patch.dodgeAdd ?? 0) + v);
          else if (meta.field === "acc") patch.accAdd = round2((patch.accAdd ?? 0) + v);
          else if (meta.field === "burnUp") patch.burnUpAdd = round2((patch.burnUpAdd ?? 0) + v);
          else if (meta.field === "elecUp") patch.elecUpAdd = round2((patch.elecUpAdd ?? 0) + v);
          else if (meta.field === "reflectUp") patch.reflectUpAdd = round2((patch.reflectUpAdd ?? 0) + v);
          else if (meta.field === "sentUp") patch.sentUpAdd = round2((patch.sentUpAdd ?? 0) + v);
          else if (meta.field === "healUp") patch.healUpAdd = round2((patch.healUpAdd ?? 0) + v);
          else if (meta.field === "maxHpPct") patch.maxHpPct = round2((patch.maxHpPct ?? 0) + v);
          else if (meta.field === "critDmg") patch.critDmgAdd = round2((patch.critDmgAdd ?? 0) + v);
          rows.push({
            kind: "applied",
            label: `${displayName(s.name)} · ${s.skillName} +${v}%`,
            official: `스킬 ${skillLv} · 전투 시작 시 (전투 종료까지)`,
            engine: `${meta.field} +${v}`,
          });
        }
      } else if (meta.kind === "stack" && meta.field) {
        /* 주기마다 스택 — 40초 평균 스택을 잡는다(2초마다 1스택, 최대 N) */
        const v = eff.value;
        const nMax = meta.maxStack ?? 3;
        const avg = round2(v * nMax * 0.5);
        if (v > 0) {
          if (meta.field === "burnUp") patch.burnUpAdd = round2((patch.burnUpAdd ?? 0) + avg);
          else if (meta.field === "reflectUp") patch.reflectUpAdd = round2((patch.reflectUpAdd ?? 0) + avg);
          else if (meta.field === "sentUp") patch.sentUpAdd = round2((patch.sentUpAdd ?? 0) + avg);
          rows.push({
            kind: "applied",
            label: `${displayName(s.name)} · ${s.skillName} +${v}%×${nMax}중첩 (40초 평균 +${avg}%)`,
            official: `스킬 ${skillLv} · ${meta.period ?? 2}초마다 (최대 ${nMax}중첩)`,
            engine: `${meta.field} 평균 +${avg}`,
          });
        }
      } else if (meta.kind === "delayed" && meta.field) {
        const v = eff.value;
        if (v > 0 && meta.field === "healUp") patch.healUpAdd = round2((patch.healUpAdd ?? 0) + v);
        else if (v > 0 && meta.field === "sentUp") patch.sentUpAdd = round2((patch.sentUpAdd ?? 0) + v);
        rows.push({
          kind: "ref",
          label: `${displayName(s.name)} · ${s.skillName} +${v}%`,
          official: `스킬 ${skillLv} · ${meta.period ?? 0}초 후`,
          engine: "발동 시각 조건부 — 40초 상시 환산에서 제외(참고)",
        });
      } else if (meta.kind === "dmg") {
        const v = eff.value;
        const cd = meta.period ?? 2;
        if (v > 0) {
          patch.spDmg = round2((patch.spDmg ?? 0) + v);
          patch.spDmgCd = cd;
          rows.push({
            kind: "applied",
            label: `${displayName(s.name)} · ${s.skillName} ${v}%`,
            official: `스킬 ${skillLv} · ${cd}초마다 공격력 ${v}% 피해`,
            engine: `기혼 주기 피해 ${v}% / ${cd}초`,
          });
        }
      } else {
        rows.push({
          kind: "ref",
          label: `${displayName(s.name)} · ${s.skillName}`,
          official: `스킬 ${skillLv} · ${meta.note ?? "조건부"}`,
          engine: "조건부 — 검증 로그 없음(참고)",
        });
      }
    }
  }

  if (battleDr > 0) patch.battleDr = battleDr;
  /* v6: 성사가 드론 쿨을 줄이지는 않는다 — 19058 성사 Lv.1의 드론 스킬 간격 3.0초(0.20→3.20) 실측.
     구 엔진의 `seongsa → droneCd 1.9` 가정은 걷어냈다. */

  return { patch, rows };
}

/**
 * 드론 픽 → 엔진 패치.
 *  - Cooldown Cut(4) 합계 → 드론 스킬 쿨(3.0초 기준)
 *  - Cheating Death(7) → 슬롯별 사망 회피 확률
 */
/** Cooldown Cut(4) 패시브 합계 (%) */
export function cooldownCutSum(picks: DronePick[]): number {
  let sum = 0;
  for (const pick of picks) {
    if (!pick.id) continue;
    for (const p of pick.passives) {
      if (p.cat !== 4 || !p.grade || p.level === null) continue;
      const fam = PASSIVE_BY_CAT.get(4);
      const row = fam ? passiveRow(fam, p.grade, p.level) : null;
      if (row) sum += round2(NUM(row.vals[0]));
    }
  }
  return round2(sum);
}

export function officialDronePatch(picks: DronePick[]): OfficialResult {
  const patch: OfficialPatch = {};
  const rows: LinkRow[] = [];
  const cdCut = cooldownCutSum(picks);
  const cdSlots: number[] = [0, 0, 0];

  picks.forEach((pick, i) => {
    if (!pick.id) return;
    const d = DRONE_BY_ID.get(pick.id);
    if (!d) return;
    for (const p of pick.passives) {
      if (p.cat === null || !p.grade || p.level === null) continue;
      const fam = PASSIVE_BY_CAT.get(p.cat);
      const row = fam ? passiveRow(fam, p.grade, p.level) : null;
      if (!fam || !row) continue;
      if (p.cat === 4) {
        rows.push({
          kind: "applied",
          label: `${displayName(d.name)} · 스킬 쿨 −${row.vals[0]}`,
          official: `${passiveLabel(fam.name)} · ${p.grade} L${p.level}${row.interp ? " (보간)" : ""}`,
          engine: "드론 쿨",
        });
      } else if (p.cat === 7) {
        const chance = NUM(row.vals[0]);
        /* v7.5: 같은 드론에 같은 계열(cat7 구사일생)이 중복되면 **높은 등급/확률만** 적용한다.
           공개 규칙(drones.html) `only the highest-grade copy of an effect works`.
           구 코드는 같은 슬롯 i 를 뒤 칸이 덮어써 19317 세라핌 궁수(Purple6 12% → Green4 4.5%)처럼 역전됐다. */
        if (i < 3) cdSlots[i] = Math.max(cdSlots[i] ?? 0, chance);
        rows.push({
          kind: "applied",
          label: `${displayName(d.name)} · 사망 회피 ${row.vals[0]}`,
          official: `${passiveLabel(fam.name)} · ${p.grade} L${p.level}${row.interp ? " (보간)" : ""} · 회복 ${row.vals[1]}`,
          engine: `구사일생 슬롯 ${i + 1}`,
        });
      }
    }
  });

  if (cdCut > 0) {
    const cd = round2(3.0 * (1 - Math.min(90, cdCut) / 100));
    patch.droneCd = Math.max(1.0, cd);
    rows.push({
      kind: "applied",
      label: `드론 스킬 쿨 합계 −${round2(cdCut)}%`,
      official: "쿨감 패시브 합계",
      engine: `드론 쿨 ${Math.max(1.0, cd)}초 (기본 3.0초)`,
    });
  }
  if (cdSlots.some((v) => v > 0)) patch.cdSlots = cdSlots;

  /* 반격 드론 — 공개 rider 값(층당 %)을 반사 채널에 그대로 넣는다.
     초병 10%/층은 2026-12-16 실측 10.00%로 확인됐고, 나머지는 공개 데이터 값이다. */
  let refl = 0;
  picks.forEach((pick) => {
    if (!pick.id) return;
    const v = DRONE_REFLECT_PCT[pick.id];
    if (v && v > refl) refl = v;
  });
  if (refl > 0) {
    patch.reflectPct = refl;
    const who = picks
      .filter((p) => p.id && DRONE_REFLECT_PCT[p.id])
      .map((p) => displayName(DRONE_BY_ID.get(p.id as number)?.name ?? ""))
      .join(" · ");
    rows.push({
      kind: "applied",
      label: `${who} · 적 드론 스킬 피해의 ${refl}% 반사(최대 3층)`,
      official: "드론 액티브 rider",
      engine: `반사 ${refl}% × 층(1~3)`,
    });
  }

  return { patch, rows };
}

/** 반격(반사) 드론 — 공개 rider의 층당 반사 % */
export const DRONE_REFLECT_PCT: Record<number, number> = {
  4: 17, // 공작자리
  5: 17, // 극락조자리
  6: 17, // 두루미자리
  13: 13, // 나가
  22: 10, // 초병 — 2026-12-16 실측 10.00%
};

/** v6.2: 드론 픽에서 파생되는 액티브·구성 효과 — 27종 전종의 액티브 rider 를 공개 데이터에서 전수 선반영 */
export interface DroneActivePatch {
  /** 연소 드론 수(0~3) — 성사 조건(3기)과 연소 채널 발생 여부 */
  burnDrones: number;
  /** 전기 드론 수(0~3) — 문어·치타·익룡의 3기 조건 */
  electricDrones: number;
  /** 반사(반격) 드론 수(0~3) — 반사 층(발동당 +1, 최대 3) */
  reflectDrones: number;
  /** 오리온자리 액티브 — 자기 드론 전기 피해 +45% (0.2초 첫 스킬 후 상시) */
  orionUp?: number;
  /** 독수리 25 + 키클롭스 15 — 전기 드론 피해 증가(오리온과 같은 풀) */
  elecUp?: number;
  /** 용자리 감전 — 감전 층당 용자리 스킬 피해 +90% */
  dracoShock?: number;
  /** 독수리 '전기 폭상' — 드론 전기 크리티컬 피해 +50%p (드론 크리 2.0 → 2.50) */
  aquilaCritDmg?: number;
  /** 화로자리 액티브 — 모든 드론 스킬 쿨 −10% (전투 지속) */
  fornaxCdCut?: number;
  /** 리치 — 모든 드론 연소 피해 +15% (전투 지속) */
  lichBurnUp?: number;
  /** 궁수자리 가연성 — 연소 데미지 +%/층 (25 · 최대 6층) */
  sagFlame?: number;
  /** 거문고자리 — 연소층당 액티브 피해 +5% */
  lyraStack?: number;
  /** 지옥견 — 연소층당 액티브 피해 +3.5% */
  cerbStack?: number;
  /** 연소 드론의 적 1층 실드(반사층) 해제 확률(0~1) */
  dispel?: number;
  /** 공작자리 — 드론 반사 피해 +30%/층 (3중첩) */
  reflectUpDrone?: number;
  /** 극락조자리 — 전투기 최대 HP +5%/층 (최대 6층 — v6.4) */
  apusHp?: number;
  /** v6.4 극락조자리 초기 층 — activeLv−1 을 0~3 으로(19050 3급→2층 · 19153 7급→3층) */
  apusInit?: number;
  /** 두루미자리 — 물리·에너지 방어 +100/층 (3중첩) */
  grusDef?: number;
  /** 유니콘 20 · 수비수 10 — 받는 물리 피해 감소% */
  physShield?: number;
  /** 메두사 20 · 기사 10 — 받는 에너지 피해 감소% */
  engShield?: number;
  /** 사냥꾼·닌자 — 「이 드론의 크리티컬 +10%p」(그 드론 한정 · 일반공격 · 3기 평균으로 들어간다: v7.11) */
  droneCritUp?: number;
  /** 사절 — 드론 물리 방격 +100 */
  physBreakFlat?: number;
  /** 척후 — 드론 에너지 방격 +100 */
  engBreakFlat?: number;
  /** 3기 평균 액티브 계수(1~8급) — 정보용 */
  activeMultAvg?: number;
}

export function droneActivePatch(picks: DronePick[]): DroneActivePatch {
  const out: DroneActivePatch = { burnDrones: 0, electricDrones: 0, reflectDrones: 0 };
  let multSum = 0;
  let multN = 0;
  let droneN = 0;
  for (const pick of picks) {
    if (!pick.id) continue;
    const d = DRONE_BY_ID.get(pick.id);
    if (!d) continue;
    droneN++;
    const r = droneRider(pick.id);
    if (d.element === "Burning") out.burnDrones++;
    if (d.element === "Electric") out.electricDrones++;
    if (r?.reflectPct) out.reflectDrones++;
    /* 액티브 계수(급수) */
    const mm = d.activeMults[Math.max(0, Math.min(7, (pick.activeLv ?? 1) - 1))];
    if (mm > 0) {
      multSum += mm;
      multN++;
    }
    if (!r) continue;
    if (pick.id === 2 && r.elecUp) out.orionUp = Math.max(out.orionUp ?? 0, r.elecUp);
    else if (r.elecUp) out.elecUp = (out.elecUp ?? 0) + r.elecUp;
    if (r.shock) out.dracoShock = Math.max(out.dracoShock ?? 0, r.shock);
    if (r.critDmg) out.aquilaCritDmg = Math.max(out.aquilaCritDmg ?? 0, r.critDmg);
    if (r.cdCut) out.fornaxCdCut = Math.max(out.fornaxCdCut ?? 0, r.cdCut);
    if (r.burnUp) out.lichBurnUp = Math.max(out.lichBurnUp ?? 0, r.burnUp);
    if (r.flame && (pick.activeLv ?? 1) >= 8) out.sagFlame = Math.max(out.sagFlame ?? 0, r.flame);
    if (r.stackBonus && pick.id === 8) out.lyraStack = r.stackBonus;
    if (r.stackBonus && pick.id === 17) out.cerbStack = r.stackBonus;
    if (r.dispel) out.dispel = Math.max(out.dispel ?? 0, r.dispel);
    if (r.reflectUp) out.reflectUpDrone = Math.max(out.reflectUpDrone ?? 0, r.reflectUp);
    if (r.hpPct) {
      out.apusHp = Math.max(out.apusHp ?? 0, r.hpPct);
      out.apusInit = Math.max(out.apusInit ?? 0, Math.min(3, Math.max(0, (pick.activeLv ?? 1) - 1)));
    }
    if (r.defFlat) out.grusDef = Math.max(out.grusDef ?? 0, r.defFlat);
    if (r.physShield) out.physShield = Math.max(out.physShield ?? 0, r.physShield);
    if (r.engShield) out.engShield = Math.max(out.engShield ?? 0, r.engShield);
    if (r.critUp) out.droneCritUp = (out.droneCritUp ?? 0) + r.critUp;
    if (r.physBreak) out.physBreakFlat = (out.physBreakFlat ?? 0) + r.physBreak;
    if (r.engBreak) out.engBreakFlat = (out.engBreakFlat ?? 0) + r.engBreak;
  }
  /* v7.11: 「이 드론의 크리티컬 +10%」(사냥꾼 19 · 닌자 27)는 그 드론 자기 한정 — 드론별 패시브(cat13·14 등)처럼
     보유 기수 평균으로 넣는다(19702 B 닌자 2기 → +6.67%p · 실측 일반타 크리 22/80 = 27.5% vs 약점정위 22.2% + 6.7%p = 28.8%).
     구식은 합산(+20%p, 3기 전체)·스킬타·연소까지 적용해 드론·연소를 +27~29% 부풀렸다(19702). */
  if (out.droneCritUp) out.droneCritUp = round2(out.droneCritUp / Math.max(1, droneN));
  if (multN > 0) out.activeMultAvg = round2(multSum / multN);
  return out;
}

/** v6.4: 드론 패시브 전종(공개 데이터 `passives` cat1~23) — 19153 판독분 포함 15종을 엔진 입력으로.
 *  · 전역 최고 1개(공개 규칙 `only the highest-grade copy of an effect works`): cat5 · 18 · 19 · 6 · 1 · 2 · 3
 *    ─ 19153 내 드론 3기 일반타가 모두 ×1.12(첫 5초 탄도 G4) · 5초 후 모두 0.68초(전역 최고 O7 49% 속도)
 *  · 드론별 적용(3기 평균): cat9 · 10 · 11 · 12 · 13 · 14 · 15 · 17
 *    ─ 19153 내 일반타 3472/2324/2605 가 「본인 탄도/속도」로만 설명되고, 약점 정위는 붙은 드론만 크리(궁수 0/62)
 *  · PvP 미적용(cat8 · 16 · 20~23)과 cat4 · 7(쿨·구사일생 기존 경로)은 제외한다. */
export interface DronePassivePatch {
  droneDmgBoost: number;
  droneNormalPct: number;
  dronePhysPct: number;
  droneEngPct: number;
  droneTrajPct: number;
  droneExpTrajPct: number;
  droneReloadPct: number;
  droneExpReloadPct: number;
  /** 약점 정위 — 일반 공격 크리티컬률(3기 평균, 0~1) */
  droneCritP: number;
  droneCritDmgPct: number;
  dronePrecisionPct: number;
  droneResistPct: number;
  droneSkillBoostPct: number;
  droneReflectBoostPct: number;
  droneBurnBoostPct: number;
  rows: LinkRow[];
}

export function dronePassivePatch(picks: DronePick[]): DronePassivePatch {
  const out: DronePassivePatch = {
    droneDmgBoost: 0,
    droneNormalPct: 0,
    dronePhysPct: 0,
    droneEngPct: 0,
    droneTrajPct: 0,
    droneExpTrajPct: 0,
    droneReloadPct: 0,
    droneExpReloadPct: 0,
    droneCritP: 0,
    droneCritDmgPct: 0,
    dronePrecisionPct: 0,
    droneResistPct: 0,
    droneSkillBoostPct: 0,
    droneReflectBoostPct: 0,
    droneBurnBoostPct: 0,
    rows: [],
  };
  const occupied = (picks || []).filter((p) => p.id && DRONE_BY_ID.get(p.id));
  const n = occupied.length;
  if (n === 0) return out;
  /* v7.13: cat5 「드론 데미지 향상」은 드론 간 합산(같은 드론 안 중복만 max) — 18845→18847 통제 실험(1.12/1.19=0.9412). GLOBAL(max)에서 제외 */
  const GLOBAL = new Set([6, 18, 19, 1, 2, 3]);
  const PER_DRONE = [9, 10, 11, 12, 13, 14, 15, 17];
  const gmax: Record<number, number> = {};
  const per: Record<number, number[]> = {};
  const labels: Record<number, { name: string; max: number }> = {};
  for (const pick of occupied) {
    const byCat: Record<number, number> = {};
    for (const p of pick.passives) {
      if (p.cat === null || !p.grade || p.level === null) continue;
      const fam = PASSIVE_BY_CAT.get(p.cat);
      const row = fam ? passiveRow(fam, p.grade, p.level) : null;
      if (!fam || !row) continue;
      /* cat17 「탄도 개량」은 vals[0]=탄도 수(1), vals[1]=피해 % */
      const v = p.cat === 17 ? NUM(row.vals[1]) : NUM(row.vals[0]);
      if (!(v > 0)) continue;
      if (p.cat === 5) {
        byCat[5] = Math.max(byCat[5] ?? 0, v);
        labels[5] = { name: fam.name, max: Math.max(labels[5]?.max ?? 0, v) };
      } else if (GLOBAL.has(p.cat)) {
        gmax[p.cat] = Math.max(gmax[p.cat] ?? 0, v);
        labels[p.cat] = { name: fam.name, max: gmax[p.cat] };
      } else if (PER_DRONE.includes(p.cat)) {
        byCat[p.cat] = Math.max(byCat[p.cat] ?? 0, v);
        labels[p.cat] = { name: fam.name, max: Math.max(labels[p.cat]?.max ?? 0, v) };
      }
    }
    for (const cat of PER_DRONE) (per[cat] ??= []).push(byCat[cat] ?? 0);
    (per[5] ??= []).push(byCat[5] ?? 0);
  }
  const avg = (cat: number) => {
    const a = per[cat] ?? [];
    return a.length ? round2(a.reduce((x, y) => x + y, 0) / a.length) : 0;
  };
  /* v7.13: 같은 드론 내 중복은 max(위 byCat[5]), 드론 간은 합산 */
  out.droneDmgBoost = round2((per[5] ?? []).reduce((x, y) => x + y, 0));
  out.droneExpTrajPct = round2(gmax[18] ?? 0);
  out.droneExpReloadPct = round2(gmax[19] ?? 0);
  out.droneResistPct = round2(gmax[6] ?? 0);
  out.droneSkillBoostPct = round2(gmax[1] ?? 0);
  out.droneReflectBoostPct = round2(gmax[2] ?? 0);
  out.droneBurnBoostPct = round2(gmax[3] ?? 0);
  out.droneNormalPct = avg(9);
  out.dronePhysPct = avg(10);
  out.droneEngPct = avg(11);
  out.dronePrecisionPct = avg(12);
  out.droneCritP = round2(avg(13) / 100);
  out.droneCritDmgPct = avg(14);
  out.droneReloadPct = avg(15);
  out.droneTrajPct = avg(17);
  /* 표시용 행 */
  const fmt: [number, string, string][] = [
    [5, "드론 전체 피해(드론 간 합산)", `+${out.droneDmgBoost}%`],
    [9, "일반 공격 피해(3기 평균)", `+${out.droneNormalPct}%`],
    [10, "일반 공격 물리 피해(3기 평균)", `+${out.dronePhysPct}%`],
    [11, "일반 공격 에너지 피해(3기 평균)", `+${out.droneEngPct}%`],
    [17, "탄도 개량(3기 평균)", `+${out.droneTrajPct}%`],
    [18, "첫 5초 탄도(최고)", `+${out.droneExpTrajPct}%`],
    [15, "일반 공격 속도(3기 평균)", `+${out.droneReloadPct}%`],
    [19, "5초 후 일반 공격 속도(최고)", `+${out.droneExpReloadPct}%`],
    [13, "약점 정위(3기 평균)", `${round2(out.droneCritP * 100)}%`],
    [14, "일반 공격 크리 피해(3기 평균)", `+${out.droneCritDmgPct}%`],
    [12, "일반 공격 명중(3기 평균)", `+${out.dronePrecisionPct}%`],
    [6, "적 드론 피해 감소(최고)", `-${out.droneResistPct}%`],
    [1, "전기 드론 스킬 피해", `+${out.droneSkillBoostPct}%`],
    [2, "반사 드론 반사 피해", `+${out.droneReflectBoostPct}%`],
    [3, "연소 드론 연소 피해", `+${out.droneBurnBoostPct}%`],
  ];
  for (const [cat, label, val] of fmt) {
    if (!labels[cat] && !(parseFloat(val.replace(/[^0-9.\-]/g, "")) > 0)) continue;
    out.rows.push({
      kind: "applied",
      label: `드론 패시브 · ${label}`,
      official: `${labels[cat]?.name ?? `cat${cat}`} (공개 데이터)`,
      engine: val,
    });
  }
  return out;
}

/* ── 센티넬: 공개 데이터 21종 → 엔진 ─────────────────────────
   2026-12-16 확정 구조
     · 액티브: `cd`초마다 공격력의 `dam[스킬단계]`% 회복(회복형) 또는 피해(공격형)
     · 패시브(rider): `buff.effective`(업타임 평균) 를 엔진 스탯 가산으로 옮긴다
     · 엔진에 채널이 없는 항목(전기 강화 등)은 숫자를 억지로 넣지 않고 참고로만 보여 준다
*/

/** 센티넬 rider 영문 키 → 엔진 스탯 필드 */
const SENT_RIDER_FIELD: Record<string, "crit" | "dodge" | "burnUp" | "reflectUp" | "healUp" | "dmgUp" | "dmgRed"> = {
  "Crit Rate": "crit",
  "Dodge Rate": "dodge",
  "Burning Enhancement": "burnUp",
  "Reflect Enhancement": "reflectUp",
  "Healing Enhancement": "healUp",
  "Damage Boost": "dmgUp",
};

/** rider 가산이 붙는 스탯의 한국어 표기 */
const SENT_FIELD_KO: Record<string, string> = {
  crit: "크리티컬률",
  dodge: "회피율",
  burnUp: "연소 강화",
  reflectUp: "반사 강화",
  healUp: "치료 강화",
  dmgUp: "최종 피해 증가",
  dmgRed: "최종 피해 감소",
};

/** 실측으로 확정된 센티넬 값 — 공개 데이터 계산보다 우선한다 */
const SENT_MEASURED: Record<number, SentinelMods> = {
  // 격노의 살육: 아크 대비 힐 ×1.29 (2026-11-27 실측, 공개 비율 4.8/3.6=1.33)
  5: { healBase: 1.29 },
};

export interface SentinelApply {
  /** 엔진 센티넬 키(감소 창·자체 딜 채널 선택) */
  key: SentinelKey;
  /** 엔진 센티넬 정의에 덮어쓸 값 */
  mods: SentinelMods;
  /** rider 를 스탯 가산으로 옮긴 값(%) */
  adds: { crit?: number; dodge?: number; burnUp?: number; reflectUp?: number; healUp?: number; dmgUp?: number; dmgRed?: number };
  rows: LinkRow[];
  /** 액티브 스킬 값(표시용) */
  active: { cd: number; dam: number; isHeal: boolean; skillLv: number; gate: number };
}

/** 센티넬 공식 id → 엔진 키. 감소 창(아크)·자체 딜(천공)만 전용 채널을 쓴다. */
export function engineKeyOfSentinel(id: number | null): SentinelKey {
  if (id === 11) return "arc"; // 아크 라이트 — 4초마다 회복 + 최종 피해 감소 창
  if (id === 5) return "rage"; // 격노의 살육 — 회복 + 치료 강화
  if (id === 6) return "sky"; // 천공의 기기 — 자체 피해 + 상대 치유 감소
  if (id === 20) return "storm"; // 폭풍의 날개 — 힐 없이 피해
  return "other";
}

/**
 * 고른 센티넬의 액티브·패시브를 공개 데이터 값 그대로 엔진 입력으로 바꾼다.
 * 회복형은 아크 기준 회복량 비율(`dam/아크dam`)을 힐 기준으로 쓰고, 공격형은 힐 0.
 */
export function sentinelApply(pick: SentinelPick | null): SentinelApply | null {
  if (!pick || !pick.id) return null;
  const s = SENTINEL_BY_ID.get(pick.id);
  if (!s) return null;
  const key = engineKeyOfSentinel(pick.id);
  const skillLv = sentinelSkillLevel(pick.level);
  const gate = [1, 20, 40, 60, 80][skillLv - 1];
  const dam = round2(s.dam[skillLv - 1] ?? s.dam[0] ?? 0);
  const arc = SENTINEL_BY_ID.get(11);
  const arcDam = arc?.dam[skillLv - 1] ?? 3.6;

  const mods: SentinelMods = {};
  const adds: SentinelApply["adds"] = {};
  const rows: LinkRow[] = [];

  /* ── 액티브 ── */
  if (s.isHeal) {
    const ratio = SENT_MEASURED[pick.id]?.healBase ?? (arcDam > 0 ? round2(dam / arcDam) : 1);
    mods.healBase = ratio;
    rows.push({
      kind: "applied",
      label: `${displayName(s.name)} · ${s.cd}초마다 공격력의 ${dam}% 회복`,
      official: `스킬 ${skillLv}단계(해제 Lv.${gate}) · 아크 대비 회복 ${ratio}`,
      engine: `센티넬 힐 기준 ×${ratio}`,
    });
  } else {
    mods.healBase = 0;
    if (key === "sky") {
      mods.skill = CONST.SKY_K;
      mods.healCut = CONST.SKY_HEAL_CUT;
      rows.push({
        kind: "applied",
        label: `${displayName(s.name)} · ${s.cd}초마다 공격력의 ${dam}% 피해`,
        official: `스킬 ${skillLv}단계(해제 Lv.${gate}) · 대상 치료 효과 −50% / 2초`,
        engine: `자체 딜 ${CONST.SKY_K}/s · 상대 치유 −${round2(CONST.SKY_HEAL_CUT * 100)}%`,
      });
    } else {
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · ${s.cd}초마다 공격력의 ${dam}% 피해`,
        official: `스킬 ${skillLv}단계(해제 Lv.${gate})`,
        engine: "공격형 자체 딜은 실측 근거가 없어 엔진에 넣지 않음(힐 0으로 계산)",
      });
    }
  }

  /* ── 패시브(rider) ── */
  const buff = s.buff;
  if (buff) {
    for (const [k, v] of Object.entries(buff.effective)) {
      const pct = round2(v * 100);
      if (pct === 0) continue;
      if (k === "Final Damage Decrease") {
        /* 아크는 창(4초 주기·2.3초)으로 이미 모델링된다 */
        rows.push({
          kind: key === "arc" ? "applied" : "ref",
          label: `${displayName(s.name)} · 최종 피해 감소 +${round2((buff.self[k] ?? v) * 100)}%`,
          official: `${buff.duration ?? "?"}초 지속 · ${s.cd ?? "?"}초 주기(업타임 평균 ${pct}%)`,
          engine: key === "arc" ? "아크 감소 창(역수합산 풀 · 기본 20%)" : "감소 창 채널 없음",
        });
        continue;
      }
      /* v7.10: 주기형 자기 「피해 증가」 버프(규격의 별 +10%·2.1초/6초 · 섬광 타격 +20%·2.1초/8초) —
         업타임 평균을 dmgUp 정적 가산(+3.5)으로 넣으면 0.00초 1타부터 오염된다(19628 B→A 1타 +7.37~7.71%).
         창 안 표기%(buff.self)·주기(s.cd)·지속(buff.duration)을 엔진 타임라인 창으로 넘긴다(19628 실측 6.00~8.00 ×1.0756). */
      if (k === "Damage Boost" && !buff.permanent && !(buff.maxStack && buff.maxStack > 1) && buff.duration && (buff.uptime ?? 1) < 1) {
        const inWin = round2(((buff.self && buff.self[k]) ?? v) * 100);
        mods.boostPct = inWin;
        mods.boostCd = s.cd ?? 0;
        mods.boostDur = buff.duration;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · ${KO_SENTINEL_ATTR[k] ?? k} +${inWin}%`,
          official: `패시브 · ${buff.duration}초 지속 · ${s.cd ?? "?"}초 주기(업타임 평균 ${pct}%)`,
          engine: `${s.cd ?? "?"}초 주기·${buff.duration}초 지속 타임라인 창(창 안 ×${(1 + (inWin / 100) * CONST.BOOST_WIN_K).toFixed(4)}) — 정적 가산 제외`,
        });
        continue;
      }
      const field = SENT_RIDER_FIELD[k];
      if (field) {
        /* v7.1: 격노의 살육(Doomblast) 「치료 강화 +10%×5중첩(영구)」 은 엔진이 사건마다 doomStack 으로
           굴린다(첫 발동 0 → 발동 후 +1, 19153 221,400→269,873 4자리 일치). 같은 값을 정적
           stat(+50)으로도 넣으면 이중 합산된다 — 19153 상대 힐 +18.7%(첫 이벤 283,062 vs 221,400).
           maxStack>1 인 Healing Enhancement 만 정적 가산에서 뺀다. */
        if (k === "Healing Enhancement" && buff.maxStack && buff.maxStack > 1) {
          rows.push({
            kind: "applied",
            label: `${displayName(s.name)} · ${KO_SENTINEL_ATTR[k] ?? k} +${pct}%`,
            official: `패시브 · 최대 ${buff.maxStack}중첩(최대 +${pct}%) · ${buff.permanent ? "전투 종료까지" : ""}`.trim(),
            engine: `엔진 격노 중첩(발동마다 +10%p, 최대 ${buff.maxStack}중첩) — 정적 가산 제외`,
          });
          continue;
        }
        /* v7.16: 영구·발동형 「연소 강화 +%」(신속한 깃털 30%) — 스킬 발동 때 붙는다(공개 문구 "공격력 3110%의 데미지를 주고
           자신의 연소 강화를 30% 증가"). 0초 정적 가산하면 4.00초 이전 드론·성사가 +19.9% 과대(19956 B 실측 확인). */
        if (k === "Burning Enhancement" && buff.permanent && (s.cd ?? 0) > 0) {
          mods.burnUpLate = round2((mods.burnUpLate ?? 0) + pct);
          mods.burnUpLateAt = s.cd ?? 0;
          rows.push({
            kind: "applied",
            label: `${displayName(s.name)} · ${KO_SENTINEL_ATTR[k] ?? k} +${pct}%`,
            official: `패시브 · 최대 ${buff.maxStack ?? 1}중첩 · ${buff.permanent ? "전투 종료까지" : ""}`.trim(),
            engine: `v7.16: 센티넬 첫 발동(${s.cd ?? 0}초)부터 ${SENT_FIELD_KO[field]} +${pct} (0초 정적 가산 제외)`,
          });
          continue;
        }
        adds[field] = round2((adds[field] ?? 0) + pct);
        const stackTxt = buff.maxStack && buff.maxStack > 1 ? ` · 최대 ${buff.maxStack}중첩(최대 +${round2((buff.self[k] ?? v) * 100)}%)` : "";
        const durTxt = buff.permanent ? "전투 종료까지" : buff.duration ? `${buff.duration}초` : "";
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · ${KO_SENTINEL_ATTR[k] ?? k} +${pct}%`,
          official: `패시브 · ${[durTxt, stackTxt.trim()].filter(Boolean).join(" ")}`.replace(/\s+/g, " ").trim(),
          engine: `${SENT_FIELD_KO[field]} +${pct}`,
        });
        continue;
      }
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · ${KO_SENTINEL_ATTR[k] ?? k} +${pct}%`,
        official: `패시브 · 업타임 평균`,
        engine: "엔진 채널 없음(참고)",
      });
    }
    /* 상대에게 거는 디버프 */
    for (const [k, v] of Object.entries(buff.enemy)) {
      const pct = round2(v * 100);
      if (pct === 0) continue;
      if (k === "Healing Enhancement") {
        const cut = round2(Math.abs(pct) * (buff.uptime ?? 1));
        mods.healCut = cut / 100;
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 대상 치료 효과 ${pct}%`,
          official: `${buff.duration ?? "?"}초 · 업타임 평균 ${cut}%`,
          engine: `상대 치유 −${cut}%`,
        });
        continue;
      }
      if (k === "Damage Boost" && pct < 0) {
        if (key === "storm") {
          /* v6: 폴풍의 날개 — 6초마다 2.1초 대상 피해 증가 감소. 실효 ×0.908 창으로 엔진이 직접 굴린다 */
          rows.push({
            kind: "applied",
            label: `${displayName(s.name)} · 대상 피해 증가 ${pct}%`,
            official: `${buff.duration ?? "?"}초 · ${s.cd ?? "6"}초 주기`,
            engine: `폴풍 창(6초 주기·2.1초, 실효 ×0.908)`,
          });
          continue;
        }
        /* 상대 피해 증가를 깎는 디버프 = 내가 그만큼 덜 맞는 것 → 최종 피해 감소로 환산 */
        const add = round2(Math.abs(pct) * (buff.uptime ?? 1));
        adds.dmgRed = round2((adds.dmgRed ?? 0) + add);
        rows.push({
          kind: "applied",
          label: `${displayName(s.name)} · 대상 피해 증가 ${pct}%`,
          official: `${buff.duration ?? "?"}초 · 업타임 평균 ${add}%`,
          engine: `최종 피해 감소 +${add} (환산)`,
        });
        continue;
      }
      rows.push({
        kind: "ref",
        label: `${displayName(s.name)} · 대상 ${KO_SENTINEL_ATTR[k] ?? k} ${pct}%`,
        official: `패시브 · 업타임 평균`,
        engine: "엔진 채널 없음(참고)",
      });
    }
  }

  return { key, mods, adds, rows, active: { cd: s.cd ?? 0, dam, isHeal: s.isHeal, skillLv, gate } };
}

/** 종전 호출부 호환 — 센티넬 연동 줄만 */
export function officialSentinelRows(pick: SentinelPick | null): LinkRow[] {
  return sentinelApply(pick)?.rows ?? [];
}

/** 엔진 키 → 공식 센티넬 id (역방향, 표시용) */
export const ENGINE_SENTINEL_ID: Partial<Record<SentinelKey, number>> = {
  arc: 11,
  rage: 5,
  sky: 6,
};
