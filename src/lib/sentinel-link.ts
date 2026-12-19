/**
 * 센티넬 패시브 [변경분 스탯 연동] — 기준점(baseline) 대비 차이(Δ)만 `01/02 스탯`에 가산한다.
 *
 * 2026-12-18 유저 확정 동작:
 *  - 자동 추출(스샷·영상)이 들어오면 그때 읽은 패시브 4칸이 초기 기준점(baseline) → 연동 ON · Δ=0.
 *  - 연동 ON 상태에서 패시브를 바꾸면 `(현재 효과) − (기준점 효과)` 차이(Δ)만 대응 스탯 필드에 반영.
 *    (인게임 속성 총람에 이미 들어 있는 값이 두 번 더해지지 않게 — 기존 Δ는 되돌리고 새 Δ를 적용)
 *  - 연동 OFF → 가산돼 있던 Δ를 전부 되돌리고, OFF 상태의 수기 수정은 스탯을 건드리지 않는다.
 *  - 다시 ON → 그 순간 화면의 패시브 4칸이 새 기준점(0점). 이후 바꾼 만큼만 Δ 반영.
 *
 * 매핑: `wfdb.json` `sentinelPassives` 18계열 중 01/02 속성 정보 창(StatGrid)에 같은 이름의
 * 필드가 있는 16계열만 직접 대응한다. `공격력`(grp 1)·`최대 HP`(grp 2)는 센티넬 자체 스탯
 * (센티넬 화면 상단 4,911 / 19,644)이라 스탯창 대응 칸이 없다 — 연동 대상에서 제외.
 */

import type { Draft } from "./draft";
import type { FieldKey } from "./fields";
import type { SentinelKey } from "./sim-engine";
import { SENTINEL_PASSIVE_BY_GRP, round2, sentinelPassiveVal } from "./wf-db";
import { engineKeyOfSentinel, type SentinelPassivePick } from "./wf-engine-link";

/** 센티넬 패시브 계열 grp → 01/02 스탯창(StatGrid) 필드 키 */
export const SENTINEL_PASSIVE_FIELD: Record<number, FieldKey> = {
  3: "critDmg", // 크리티컬 피해
  4: "critDmgRes", // 크리티컬 피해 감소
  5: "viewElecUp", // 전기 강화
  6: "viewElecDown", // 전기 약화
  7: "burnUp", // 연소 강화
  8: "burnDown", // 연소 약화
  9: "reflectUp", // 반사 강화
  10: "viewReflectDown", // 반사 약화
  11: "crit", // 크리티컬률
  12: "critRes", // 크리티컬 저항
  13: "dodge", // 회피율
  14: "acc", // 명중률
  15: "sentUp", // 센티넬 강화
  16: "sentDown", // 센티넬 약화
  17: "healUp", // 치료 강화
  18: "healDown", // 치료 약화
};

/** 스탯창에 직접 대응하는 칸이 없는 계열 — 센티넬 자체 공격력·최대 HP */
export const SENTINEL_PASSIVE_UNMAPPED: Record<number, string> = {
  1: "공격력",
  2: "최대 HP",
};

export type SentinelEffectMap = Partial<Record<FieldKey, number>>;

/** 패시브 4칸의 총 효과 — 스탯창 표시 단위(%p)로 환산한 필드별 합계 */
export function sentinelPassiveEffects(passives: SentinelPassivePick[] | undefined | null): SentinelEffectMap {
  const out: SentinelEffectMap = {};
  for (const p of passives ?? []) {
    if (p.grp === null || p.grp === undefined) continue;
    const key = SENTINEL_PASSIVE_FIELD[p.grp];
    if (!key) continue;
    const fam = SENTINEL_PASSIVE_BY_GRP.get(p.grp);
    if (!fam) continue;
    const v = sentinelPassiveVal(fam, p.grade, p.level);
    if (v === null) continue;
    const amount = fam.pct ? round2(v * 100) : round2(v);
    if (!amount) continue;
    out[key] = round2((out[key] ?? 0) + amount);
  }
  return out;
}

/** Δ = 현재 효과 − 기준점 효과 (0인 필드는 생략) */
export function sentinelDelta(
  current: SentinelPassivePick[] | undefined | null,
  baseline: SentinelPassivePick[] | undefined | null,
): SentinelEffectMap {
  const cur = sentinelPassiveEffects(current);
  const base = sentinelPassiveEffects(baseline);
  const out: SentinelEffectMap = {};
  const keys = new Set<FieldKey>([...Object.keys(cur), ...Object.keys(base)] as FieldKey[]);
  for (const k of keys) {
    const d = round2((cur[k] ?? 0) - (base[k] ?? 0));
    if (d !== 0) out[k] = d;
  }
  return out;
}

function fieldNum(raw: string | undefined): number {
  const s = (raw ?? "").replace(/,/g, "").trim();
  if (s === "") return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** 스탯 필드 문자열 표기 — 불필요한 소수점 꼬리 없이 */
export function fmtFieldNum(n: number): string {
  const r = Math.round(n * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
}

/** 스탯에 가산돼 있는 Δ를 전부 되돌려 원래(Δ 적용 전) 값으로 복원 */
export function revertSentinelDelta(draft: Draft): Draft {
  const base = draft.sentinelFieldBase;
  if (!base || Object.keys(base).length === 0) {
    const d = { ...draft };
    delete d.sentinelFieldBase;
    return d;
  }
  const fields = { ...draft.fields };
  for (const [k, orig] of Object.entries(base)) fields[k as FieldKey] = orig;
  const d: Draft = { ...draft, fields };
  delete d.sentinelFieldBase;
  return d;
}

/** 연동 토글 ON/OFF */
export function setSentinelLink(draft: Draft, on: boolean): Draft {
  const cur = draft.sentinelPick?.passives ?? [];
  if (on) {
    if (draft.sentinelLink !== false) return draft;
    /* 다시 켜는 순간의 패시브 4칸 = 새 기준점(0점). 스탯은 OFF 때 되돌려 둔 원래 값 그대로 */
    const next: Draft = {
      ...draft,
      sentinelLink: true,
      baselineSentinelPassives: cur.map((p) => ({ ...p })),
    };
    delete next.sentinelFieldBase;
    return next;
  }
  if (draft.sentinelLink === false) return draft;
  /* 끄는 순간: 가산돼 있던 Δ를 전부 되돌린다 */
  const reverted = revertSentinelDelta(draft);
  const next: Draft = { ...reverted, sentinelLink: false };
  delete next.baselineSentinelPassives;
  delete next.sentinelFieldBase;
  return next;
}

/**
 * 기준점 대비 Δ를 `prevPassives` → `nextPassives` 로 바꿔 준다.
 * `sentinelFieldBase`(Δ 적용 전 원본)를 유지해 이전 Δ를 되돌리고 새 Δ를 씌운다.
 */
function syncSentinelDeltaFields(
  draft: Draft,
  prevPassives: SentinelPassivePick[],
  nextPassives: SentinelPassivePick[],
  baseline: SentinelPassivePick[],
): Draft {
  const prevTotal = sentinelDelta(prevPassives, baseline);
  const nextTotal = sentinelDelta(nextPassives, baseline);

  const fields = { ...draft.fields };
  const baseFields: Record<string, string> = { ...(draft.sentinelFieldBase ?? {}) };
  const keys = new Set<FieldKey>([...Object.keys(prevTotal), ...Object.keys(nextTotal)] as FieldKey[]);
  for (const k of keys) {
    const was = prevTotal[k] ?? 0;
    const now = nextTotal[k] ?? 0;
    if (now === was) continue;
    let orig = baseFields[k];
    if (orig === undefined) {
      orig = fields[k] ?? "";
      if (now !== 0) baseFields[k] = orig; // Δ 적용 전 원본 문자열 보관
    }
    if (now === 0) {
      fields[k] = orig;
      delete baseFields[k];
    } else {
      fields[k] = fmtFieldNum(fieldNum(orig) + now);
    }
  }

  const out: Draft = { ...draft, fields };
  if (Object.keys(baseFields).length > 0) out.sentinelFieldBase = baseFields;
  else delete out.sentinelFieldBase;
  return out;
}

/**
 * 패시브 4칸을 수정했을 때 호출 — 연동 ON이면 기준점 대비 Δ를 스탯 필드에 동기화한다.
 * 연동 OFF이면 패시브 칸만 바뀌고 스탯은 그대로.
 */
export function applySentinelPassiveEdit(draft: Draft, nextPassives: SentinelPassivePick[]): Draft {
  const pick = draft.sentinelPick;
  if (!pick?.id) return draft;
  const cur = pick.passives ?? [];
  if (draft.sentinelLink === false) {
    return { ...draft, sentinelPick: { ...pick, passives: nextPassives } };
  }

  /* 기준점이 아직 없으면(구 저장값·수기 입력) '수정 직전 상태'가 기준점 — 초기 스탯에 포함된 값으로 보고 Δ=0에서 출발 */
  const baseline = draft.baselineSentinelPassives ?? cur;
  const synced = syncSentinelDeltaFields(draft, cur, nextPassives, baseline);

  return {
    ...synced,
    sentinelPick: { ...pick, passives: nextPassives },
    baselineSentinelPassives: baseline.map((p) => ({ ...p })),
  };
}

/**
 * 센티넬 종류 변경 — 2026-12-19 버그 수정.
 *
 * 예전에는 종류를 바꿀 때 기준점·Δ를 지워 버려서 ① 초기 스탯에 이미 포함된 이전 센티넬의
 * 패시브가 차감되지 않았고 ② 이후 새 패시브를 넣으면 이전 패시브 위에 이중으로 더해졌다.
 *
 * 이제는 연동 ON이면 기준점(`baselineSentinelPassives`)을 유지(없으면 '변경 직전 패시브'로 고정)한 채
 * 새 센티넬의 패시브 4칸을 비운다 — 비워진 만큼 `sentinelDelta([], baseline)`이 스탯에서 즉시 차감된다.
 * 이후 새 패시브를 입력하면 `새 패시브 − 기존 기준점`으로 정확히 연동된다.
 * 연동 OFF면 스탯은 건드리지 않고 픽만 교체(패시브 비움).
 */
export function changeSentinel(draft: Draft, id: number | null, engineKey?: SentinelKey): Draft {
  const prev = draft.sentinelPick;
  const prevId = prev?.id ?? null;
  const nextId = id ?? null;
  /* 같은 센티넬을 다시 고른 경우 — 아무것도 바꾸지 않는다 */
  if (prevId === nextId) return draft;

  const prevPassives = prev?.passives ?? [];
  const nextSentinel: SentinelKey = nextId === null ? "none" : engineKey ?? engineKeyOfSentinel(nextId);
  const nextPick = nextId === null ? null : { id: nextId, level: prev?.level ?? 150, passives: [] as SentinelPassivePick[] };

  if (draft.sentinelLink === false) {
    /* 연동 OFF — 스탯 무변동, 픽만 교체하고 패시브를 비운다 */
    const next: Draft = { ...draft, sentinel: nextSentinel, sentinelPick: nextPick };
    delete next.baselineSentinelPassives;
    delete next.sentinelFieldBase;
    return next;
  }

  /* 연동 ON — 기준점 유지(없으면 변경 직전 패시브로 고정) · 패시브 4칸 비움 → 기존 패시브만큼 차감 */
  const baseline = (draft.baselineSentinelPassives ?? prevPassives).map((p) => ({ ...p }));
  const synced = syncSentinelDeltaFields(draft, prevPassives, [], baseline);
  return {
    ...synced,
    sentinel: nextSentinel,
    sentinelPick: nextPick,
    baselineSentinelPassives: baseline,
  };
}

/** 지금 스탯에 반영돼 있는 Δ(필드별) — UI 표시용 */
export function sentinelAppliedDelta(draft: Draft): SentinelEffectMap {
  const base = draft.baselineSentinelPassives;
  const cur = draft.sentinelPick?.passives ?? [];
  if (draft.sentinelLink === false) return {};
  if (!base) return {};
  return sentinelDelta(cur, base);
}
