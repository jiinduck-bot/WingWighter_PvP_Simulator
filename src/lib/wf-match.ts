/**
 * 스샷·영상에서 읽은 한국어/영문 이름을 공식 데이터 id 로 맞춘다.
 *
 * 매칭 규칙(보수적): 정규화(공백·기호 제거, 소문자) 후
 *   1) 한국어 이름 정확 일치 (KO_NAME 역방향)
 *   2) 영문 이름 정확 일치
 *   3) 한쪽이 다른 쪽을 포함(3글자 이상) — 예: "아크" → Arcglow, "Sky Fortress"
 * 못 맞추면 null 을 돌려주고 UI 가 "직접 선택"으로 안내한다(추측해서 채우지 않는다).
 */

import { DRONE_BY_ID, PASSIVE_BY_CAT, SENTINEL_BY_ID, SENTINEL_PASSIVES, SPIRIT_BY_ID, WF } from "./wf-db";
import { NAME_DICT, KO_NAME_ALIAS, type NameKind } from "./wf-names";

const norm = (s: string): string =>
  String(s || "")
    .toLowerCase()
    .replace(/[()[\]{}·.,'`"~!@#$%^&*_+=|\\/:;?<>-]/g, "")
    .replace(/\s+/g, "");

const KO_TO_EN: Record<NameKind, Map<string, string>> = {
  spirit: new Map(Object.entries(NAME_DICT.spirit).map(([en, ko]) => [norm(ko), en])),
  sentinel: new Map(Object.entries(NAME_DICT.sentinel).map(([en, ko]) => [norm(ko), en])),
  drone: new Map(Object.entries(NAME_DICT.drone).map(([en, ko]) => [norm(ko), en])),
  passive: new Map(Object.entries(NAME_DICT.passive).map(([en, ko]) => [norm(ko), en])),
  sentinelPassive: new Map(Object.entries(NAME_DICT.sentinelPassive).map(([en, ko]) => [norm(ko), en])),
};

/* 다른 표기(공수자리 → Aquila 등)도 같은 이름으로 받아 준다 */
for (const kind of Object.keys(KO_NAME_ALIAS) as NameKind[]) {
  for (const [ko, en] of Object.entries(KO_NAME_ALIAS[kind])) KO_TO_EN[kind].set(norm(ko), en);
}

function matchByName<T>(
  label: string | null | undefined,
  items: T[],
  nameOf: (t: T) => string,
  kind: NameKind,
): T | null {
  const q = norm(label ?? "");
  if (!q) return null;
  const en = KO_TO_EN[kind].get(q);
  if (en) {
    const hit = items.find((i) => norm(nameOf(i)) === norm(en));
    if (hit) return hit;
  }
  let hit = items.find((i) => norm(nameOf(i)) === q);
  if (hit) return hit;
  if (q.length >= 2) {
    hit = items.find((i) => {
      const n = norm(nameOf(i));
      return n.length >= 3 && (n.includes(q) || q.includes(n));
    });
    if (hit) return hit;
  }
  return null;
}

export function matchSpirit(label: string | null | undefined): number | null {
  const hit = matchByName(label, WF.spirits, (s) => s.name, "spirit");
  return hit ? hit.id : null;
}

export function matchDrone(label: string | null | undefined): number | null {
  const hit = matchByName(label, WF.drones, (d) => d.name, "drone");
  return hit ? hit.id : null;
}

export function matchSentinel(label: string | null | undefined): number | null {
  const hit = matchByName(label, WF.sentinels, (s) => s.name, "sentinel");
  return hit ? hit.id : null;
}

export function matchPassive(label: string | null | undefined): number | null {
  const hit = matchByName(label, WF.passives, (p) => p.name, "passive");
  return hit ? hit.cat : null;
}

/** 센티넬 패시브 스킬 이름 → grp (18계열) */
export function matchSentinelPassive(label: string | null | undefined): number | null {
  const hit = matchByName(label, SENTINEL_PASSIVES, (p) => p.name, "sentinelPassive");
  return hit ? hit.grp : null;
}

/** 표시용 — id → 이름 */
export function spiritName(id: number | null): string | null {
  return id ? SPIRIT_BY_ID.get(id)?.name ?? null : null;
}
export function droneName(id: number | null): string | null {
  return id ? DRONE_BY_ID.get(id)?.name ?? null : null;
}
export function sentinelName(id: number | null): string | null {
  return id ? SENTINEL_BY_ID.get(id)?.name ?? null : null;
}
export function passiveName(cat: number | null): string | null {
  return cat ? PASSIVE_BY_CAT.get(cat)?.name ?? null : null;
}
