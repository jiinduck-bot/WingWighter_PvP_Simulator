import { CONST, type AtkType, type RawSide, type SentinelKey } from "./sim-engine";
import { ALL_KEYS, FIELDS, type FieldKey, type SpiritKey } from "./fields";
import {
  cooldownCutSum,
  officialDronePatch,
  officialSpiritPatch,
  type DronePick,
  type SentinelPick,
  type SpiritPick,
} from "./wf-engine-link";
import { DRONE_BY_ID, PASSIVE_BY_CAT, SPIRIT_BY_ID, SENTINEL_BY_ID, displayName, round2 } from "./wf-db";

export interface Draft {
  name: string;
  /** 공격 속성 — 물리(phys) / 에너지(energy). 방어 격파 얼굴을 고른다 */
  atkType: AtkType;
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
}

export function emptyDronePick(): DronePick {
  return { id: null, activeLv: 1, passives: [] };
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
  };
}

export function draftFromRaw(raw: RawSide, fallbackName = ""): Draft {
  const d = emptyDraft(raw.name ?? fallbackName);
  d.atkType = raw.atkType === "energy" ? "energy" : "phys";
  for (const f of FIELDS) {
    const v = raw[f.key];
    d.fields[f.key] = v === undefined || v === null || v === "" ? "" : String(v);
  }
  const sentinel = raw.sentinel as SentinelKey | undefined;
  d.sentinel = sentinel ?? "other";
  d.cdSlots = [
    Number(raw.cdSlots?.[0] ?? 0),
    Number(raw.cdSlots?.[1] ?? 0),
    Number(raw.cdSlots?.[2] ?? 0),
  ];
  return d;
}

/**
 * 초안 → 엔진 입력.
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

  for (const f of FIELDS) {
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

  if (battleDr !== 0) out.battleDr = battleDr;
  if (seongsa) out.seongsa = seongsa;

  /* ── 드론 ── 쿨감·구사일생은 공식 패시브 값이 직접 계산한다 */
  const dronePatch = officialDronePatch(d.dronePicks ?? []);
  if (typeof out.droneCd !== "number") {
    /* 기준 쿨: 성사 연소 스택이면 1.9초(실측), 아니면 3.0초 — 쿨감 패시브를 곱해 내린다 */
    const base = seongsa ? 1.9 : 3.0;
    const cut = cooldownCutSum(d.dronePicks ?? []);
    out.droneCd = Math.max(1.0, round2(base * (1 - Math.min(90, cut) / 100)));
  }

  if (dronePatch.patch.cdSlots && dronePatch.patch.cdSlots.some((v) => v > 0)) {
    out.cdSlots = dronePatch.patch.cdSlots;
  }

  return out as RawSide;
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
    const o = input[i] as { id?: unknown; activeLv?: unknown; passives?: unknown } | undefined;
    if (!o) continue;
    const id = o.id === null || o.id === undefined ? null : Number(o.id);
    const pick: DronePick = {
      id: id !== null && DRONE_BY_ID.has(id) ? id : null,
      activeLv: Math.round(clampNum(o.activeLv, 1, 8, 1)),
      passives: [],
    };
    if (Array.isArray(o.passives)) {
      for (const p of o.passives) {
        const q = p as { cat?: unknown; grade?: unknown; level?: unknown };
        const cat = Number(q?.cat);
        const grade = String(q?.grade ?? "");
        if (!PASSIVE_BY_CAT.has(cat)) continue;
        if (!["Green", "Blue", "Purple", "Orange"].includes(grade)) continue;
        pick.passives.push({
          cat,
          grade: grade as DronePick["passives"][number]["grade"],
          level: Math.round(clampNum(q?.level, 1, 7, 1)),
        });
      }
    }
    base[i] = pick;
  }
  return base;
}

function parseSentinelPick(input: unknown): SentinelPick | null {
  const o = input as { id?: unknown; level?: unknown } | null | undefined;
  if (!o || o.id === null || o.id === undefined) return null;
  const id = Number(o.id);
  if (!SENTINEL_BY_ID.has(id)) return null;
  return { id, level: Math.round(clampNum(o.level, 1, 150, 1)) };
}

function normalize(input: unknown): Draft {
  const base = emptyDraft();
  if (!input || typeof input !== "object") return base;
  const o = input as Partial<Draft> & { fields?: Record<string, unknown> };
  const d = emptyDraft(typeof o.name === "string" ? o.name : "");
  if (o.atkType === "energy" || o.atkType === "phys") d.atkType = o.atkType;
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
