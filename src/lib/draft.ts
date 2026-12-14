import { CONST, type AtkType, type RawSide, type SentinelKey } from "./sim-engine";
import { ALL_KEYS, FIELDS, type FieldKey, type SpiritKey } from "./fields";

export interface Draft {
  name: string;
  /** 공격 속성 — 물리(phys) / 에너지(energy). 방어 격파 얼굴을 고른다 */
  atkType: AtkType;
  fields: Record<FieldKey, string>;
  sentinel: SentinelKey;
  spirits: SpiritKey[];
  cdSlots: [number, number, number];
}

export function emptyDraft(name = ""): Draft {
  const fields = {} as Record<FieldKey, string>;
  for (const k of ALL_KEYS) fields[k] = "";
  return { name, atkType: "phys", fields, sentinel: "other", spirits: [], cdSlots: [0, 0, 0] };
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

  const spirits = new Set(d.spirits);

  let battleDr = typeof out.battleDr === "number" ? out.battleDr : 0;
  if (spirits.has("suryeong")) battleDr += 35;
  if (spirits.has("gwangryong")) battleDr += 18;
  if (spirits.has("suryeong") || spirits.has("gwangryong") || battleDr !== 0) out.battleDr = battleDr;

  if (spirits.has("ladybug")) {
    const base = typeof out.passive === "number" ? out.passive : CONST.DEFAULT_PASSIVE;
    out.passive = base + 22;
  }
  if (spirits.has("seongsa")) {
    out.seongsa = 1;
    if (typeof out.droneCd !== "number") out.droneCd = 1.9;
  }

  return out as RawSide;
}

/** 기혼 선택이 실제로 바꾸는 값 — UI에 그대로 보여 주기 위한 요약 */
export function spiritEffects(d: Draft): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const s = new Set(d.spirits);
  if (s.has("seongsa")) out.push({ label: "성사", value: "성사 1 · 드론쿨 1.9s" });
  if (s.has("ladybug")) {
    const base = Number(d.fields.passive) > 0 ? Number(d.fields.passive) : CONST.DEFAULT_PASSIVE;
    out.push({ label: "무당벌레", value: `패시브 ${base} → ${base + 22}%` });
  }
  let dr = Number(d.fields.battleDr) || 0;
  const parts: string[] = [];
  if (s.has("suryeong")) {
    dr += 35;
    parts.push("+35");
  }
  if (s.has("gwangryong")) {
    dr += 18;
    parts.push("+18");
  }
  if (parts.length) out.push({ label: "피감버프", value: `전투 피감 ${dr}%` });
  return out;
}

export function isReady(d: Draft): boolean {
  const cp = Number((d.fields.cp ?? "").replace(/,/g, ""));
  const hp = Number((d.fields.hp ?? "").replace(/,/g, ""));
  return Number.isFinite(cp) && cp > 0 && Number.isFinite(hp) && hp > 0;
}

/* ── localStorage ─────────────────────────────────── */
const ME_KEY = "wfpvp.me.v1";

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
