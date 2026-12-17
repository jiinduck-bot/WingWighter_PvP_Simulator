import type { Draft } from "./draft";
import { emptyDronePick } from "./draft";
import type { ParsedSide } from "./parse-types";
import { matchDrone, matchPassive, matchSentinel, matchSpirit } from "./wf-match";
import { engineKeyOfSentinel, type SpiritPick } from "./wf-engine-link";
import { DRONE_BY_ID } from "./wf-db";
import { inferDroneStar, droneStat, starActiveLv, DRONE_STAR_MAX } from "./drone-stats";

/** 목록 요약 — 같은 이름은 한 번만, 앞 3개 + '등 N개' */
function summarizeNames(names: string[], max = 3): string {
  const uniq = Array.from(new Set(names));
  const head = uniq.slice(0, max).join("·");
  return uniq.length > max ? `${head} 등 ${uniq.length}개` : head;
}

type DronePickLike = Draft["dronePicks"][number];

/**
 * 표시 공격/HP 를 못 읽은 드론의 성급을 "3기 합산 − 나머지 두 기" 로 역산한다.
 *
 * 드론 탭의 `공격`·`HP` 합계는 세 기의 표시값 합이다(2026-12-16 실측 1원 단위 일치).
 * 한 기만 공격을 못 읽었으면 남는 값이 그 기의 표시 공격이므로, 등급·레벨 표와 맞춰 성급을 되찾는다.
 * 오차 3% 를 넘으면 추정하지 않고 기존 값을 둔다(오판 방지).
 */
function resolveStarsFromTotals(
  picks: DronePickLike[],
  totals: { atk: number | null; hp: number | null } | null | undefined,
): void {
  if (!totals) return;
  const withId = picks.filter((p) => p.id);
  if (withId.length < 2) return;
  const unknown = withId.filter((p) => !p.shownAtk && !p.shownHp);
  if (unknown.length !== 1) return;
  const target = unknown[0];
  const dr = DRONE_BY_ID.get(target.id as number);
  if (!dr) return;
  const level = target.level ?? 1;
  const atkOf = (p: DronePickLike): number =>
    droneStat(DRONE_BY_ID.get(p.id as number)?.grade ?? dr.grade, p.level ?? 1, p.star ?? 1)?.atk ?? 0;
  const hpOf = (p: DronePickLike): number =>
    droneStat(DRONE_BY_ID.get(p.id as number)?.grade ?? dr.grade, p.level ?? 1, p.star ?? 1)?.hp ?? 0;
  const others = withId.filter((p) => p !== target);
  const wantAtk = totals.atk !== null && totals.atk > 0 ? totals.atk - others.reduce((s, p) => s + atkOf(p), 0) : null;
  const wantHp = totals.hp !== null && totals.hp > 0 ? totals.hp - others.reduce((s, p) => s + hpOf(p), 0) : null;
  if (!wantAtk && !wantHp) return;
  let best: number | null = null;
  let bestErr = Number.POSITIVE_INFINITY;
  for (let star = 1; star <= DRONE_STAR_MAX; star++) {
    const s = droneStat(dr.grade, level, star);
    if (!s) continue;
    let err = 0;
    let n = 0;
    if (wantAtk && s.atk > 0) {
      err += Math.abs(s.atk - wantAtk) / wantAtk;
      n++;
    }
    if (wantHp && s.hp > 0) {
      err += Math.abs(s.hp - wantHp) / wantHp;
      n++;
    }
    if (!n) continue;
    err /= n;
    if (err < bestErr) {
      bestErr = err;
      best = star;
    }
  }
  if (best === null || bestErr > 0.03) return;
  const derivedActive = target.activeLv === null || target.activeLv === starActiveLv(target.star ?? 1);
  target.star = best;
  if (derivedActive) target.activeLv = starActiveLv(best);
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
    /* 성급 미정 드론을 3기 합산(드론 탭 표시 공격/HP)에서 역산한다.
       2026-12-17 제보: 거문고자리 상세 화면이 프레임에 없어 표시 공격을 못 읽고 '별 5개 = 5성(+40%)'으로
       잡혀 합산이 -3,024 어긋났다. 다른 두 기의 공격을 합계에서 빼면 남는 값이 그 드론의 공격이므로
       등급·레벨로 성급을 되찾을 수 있다. */
    resolveStarsFromTotals(picks, h.droneTotals);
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
