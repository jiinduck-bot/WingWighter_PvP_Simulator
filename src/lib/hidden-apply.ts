import type { Draft } from "./draft";
import { emptyDronePick } from "./draft";
import type { ParsedSide } from "./parse-types";
import { matchDrone, matchPassive, matchSentinel, matchSpirit } from "./wf-match";
import { engineKeyOfSentinel, type SpiritPick } from "./wf-engine-link";
import { DRONE_BY_ID } from "./wf-db";
import { inferDroneStar, starActiveLv } from "./drone-stats";

/** 목록 요약 — 같은 이름은 한 번만, 앞 3개 + '등 N개' */
function summarizeNames(names: string[], max = 3): string {
  const uniq = Array.from(new Set(names));
  const head = uniq.slice(0, max).join("·");
  return uniq.length > max ? `${head} 등 ${uniq.length}개` : head;
}

/**
 * 스샷·영상에서 함께 읽힌 기혼·센티넬·드론을 숨은 변수에 채운다.
 *
 * - 드론 성급: 등급·레벨과 표시 공격(또는 표시 HP)이 함께 있으면 `inferDroneStar` 로 역산한다.
 *   화면에 성급 숫자가 없어 '별 5개 = 5성(+40%)'으로 잘못 잡히던 것을 바로잡는다
 *   (예: 궁수자리 SR Lv.102 · 공격 7,144 → 29성(+280%)).
 * - 경고(notes): 같은 패시브 이름·등급 미확인을 여러 줄로 늘어놓지 않고 드론별로 묶어 한 줄로 요약한다.
 */
export function applyHidden(base: Draft, side: ParsedSide): { draft: Draft; notes: string[] } {
  const h = side.hidden;
  const notes: string[] = [];
  if (!h) return { draft: base, notes };

  const draft: Draft = { ...base, fields: { ...base.fields } };

  if (h.spirits.length > 0) {
    const picks: SpiritPick[] = [];
    for (const s of h.spirits) {
      const id = matchSpirit(s.label);
      if (!id) {
        notes.push(`기혼 '${s.label}' — 공식 목록에 없는 이름`);
        continue;
      }
      if (picks.some((p) => p.id === id)) continue;
      picks.push({ id, level: s.level ?? 0 });
    }
    if (picks.length > 0) draft.spiritPicks = picks.slice(0, 3);
  }

  if (h.sentinelLabel) {
    const id = matchSentinel(h.sentinelLabel);
    if (id) {
      draft.sentinelPick = { id, level: h.sentinelLevel ?? 150 };
      draft.sentinel = engineKeyOfSentinel(id);
    } else {
      notes.push(`센티넬 '${h.sentinelLabel}' — 공식 목록에 없는 이름`);
    }
  }

  if (h.drones.length > 0) {
    const picks = [emptyDronePick(), emptyDronePick(), emptyDronePick()];
    const slotOf = new Map<number, number>();
    const passivesBySlot: { label: string; grade: "Green" | "Blue" | "Purple" | "Orange" | null; level: number | null }[][] = [[], [], []];
    const gradeMissing: string[] = [];
    const nameMissing: string[] = [];
    const levelMissing: string[] = [];
    let slot = 0;
    for (const d of h.drones) {
      const id = matchDrone(d.label);
      if (!id) {
        notes.push(`드론 '${d.label}' — 공식 목록에 없는 이름`);
        continue;
      }
      if (slot >= 3 && !slotOf.has(id)) break;
      const existing = slotOf.get(id);
      /* 같은 드론이 여러 프레임에 겹쳐 들어오면 새 슬롯을 쓰지 않고 빈 값·패시브만 합친다 */
      const at = existing !== undefined ? existing : slot;
      if (existing === undefined) {
        const dr = DRONE_BY_ID.get(id);
        const level = d.level ?? 1;
        const inferred = dr ? inferDroneStar(dr.grade, level, d.atk, d.hp) : null;
        const star = inferred ?? d.star ?? 1;
        picks[at] = {
          id,
          activeLv: Math.max(1, Math.min(8, d.activeLv ?? starActiveLv(star))),
          passives: [],
          level,
          star,
          shownAtk: d.atk,
          shownHp: d.hp,
        };
        slotOf.set(id, at);
        slot++;
      } else {
        const cur = picks[at];
        if (cur.shownAtk === null && d.atk !== null) cur.shownAtk = d.atk;
        if (cur.shownHp === null && d.hp !== null) cur.shownHp = d.hp;
        if (d.activeLv !== null) cur.activeLv = Math.max(1, Math.min(8, d.activeLv));
        const dr = DRONE_BY_ID.get(id);
        const inferred = dr ? inferDroneStar(dr.grade, cur.level ?? 1, cur.shownAtk, cur.shownHp) : null;
        if (inferred !== null) cur.star = inferred;
        else if (d.star !== null) cur.star = d.star;
      }
      /* 이 드론의 패시브를 이름 기준으로 합친다(빈 등급·레벨은 뒤 프레임 값으로 채움) */
      const rp = passivesBySlot[at];
      for (const p of d.passives) {
        const cat = matchPassive(p.label);
        if (!cat) {
          nameMissing.push(p.label);
          continue;
        }
        const prev = rp.find((q) => q.label === p.label);
        if (prev) {
          if (!prev.grade && p.grade) prev.grade = p.grade;
          if (prev.level === null && p.level !== null) prev.level = p.level;
        } else if (rp.length < 5) {
          rp.push({ label: p.label, grade: p.grade, level: p.level });
        }
      }
    }
    draft.dronePicks = picks;
    /* 패시브 확정 + 등급·레벨 미확인 경고 집계 */
    for (const g of picks) {
      if (!g.id) continue;
      const at = slotOf.get(g.id);
      if (at === undefined) continue;
      const finalPassives: { cat: number; grade: "Green" | "Blue" | "Purple" | "Orange"; level: number }[] = [];
      for (const p of passivesBySlot[at]) {
        const cat = matchPassive(p.label);
        if (!cat) continue;
        if (!p.grade) gradeMissing.push(p.label);
        if (!p.level) {
          levelMissing.push(p.label);
          continue;
        }
        if (!p.grade) continue;
        if (finalPassives.some((q) => q.cat === cat)) continue;
        finalPassives.push({ cat, grade: p.grade, level: p.level });
      }
      g.passives = finalPassives.slice(0, 5);
    }
    if (h.droneTotals?.atk) draft.fields.droneAtkTotal = String(h.droneTotals.atk);
    if (h.droneTotals?.hp) draft.fields.droneHpTotal = String(h.droneTotals.hp);

    /* 경고는 중복을 지우고 한 줄 요약으로 묶는다 */
    if (gradeMissing.length) {
      notes.push(`드론 패시브 등급 미확인 ${new Set(gradeMissing).size}개(${summarizeNames(gradeMissing)}) — 등급을 골라 주세요`);
    }
    if (levelMissing.length) {
      notes.push(`드론 패시브 레벨 미확인 ${new Set(levelMissing).size}개(${summarizeNames(levelMissing)})`);
    }
    if (nameMissing.length) {
      notes.push(`드론 패시브 이름 미확인 ${new Set(nameMissing).size}개(${summarizeNames(nameMissing)})`);
    }
  }

  return { draft, notes: Array.from(new Set(notes)) };
}
