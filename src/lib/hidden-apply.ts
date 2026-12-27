import type { Draft } from "./draft";
import { emptyDronePick } from "./draft";
import type { ParsedSide } from "./parse-types";
import { isMainGrade, isMainGradeYellowOrAbove, isSetKind } from "./parse-types";
import { matchDrone, matchPassive, matchSentinel, matchSentinelPassive, matchSpirit } from "./wf-match";
import { engineKeyOfSentinel, type SpiritPick } from "./wf-engine-link";
import { DRONE_BY_ID, displayName } from "./wf-db";
import { inferDroneStar, droneStat, starActiveLv, starBandOfActiveLv, starEstimateFromActiveLv, DRONE_STAR_MAX } from "./drone-stats";

/** 목록 요약 — 같은 이름은 한 번만, 앞 3개 + '등 N개' */
function summarizeNames(names: string[], max = 3): string {
  const uniq = Array.from(new Set(names));
  const head = uniq.slice(0, max).join("·");
  return uniq.length > max ? `${head} 등 ${uniq.length}개` : head;
}

type DronePickLike = Draft["dronePicks"][number];

/**
 * 표시 공격/HP 를 못 읽은 드론의 성급을 "3기 합산 − 나머지 기" 로 역산한다.
 *
 * 드론 탭의 `공격`·`HP` 합계는 세 기의 표시값 합이다(2026-12-16 실측 1원 단위 일치).
 * 한 기만 공격을 못 읽었으면 남는 값이 그 기의 표시 공격이므로, 등급·레벨 표와 맞춰 성급을 되찾는다.
 * 여러 기를 못 읽었으면 **액티브 급수 구간**(7급 → 30~34성) 안에서 조합을 전부 따져 합계와 맞는
 * 한 조합만 있을 때 채택한다(125조합 이하 — 가볍다).
 * 오차 1% 를 넘으면 추정하지 않고 기존 값을 둔다(오판 방지).
 */
function resolveStarsFromTotals(
  picks: DronePickLike[],
  totals: { atk: number | null; hp: number | null } | null | undefined,
  pinned?: Set<number>,
): void {
  if (!totals) return;
  if (!totals.atk && !totals.hp) return;
  const withId = picks.filter((p) => p.id && !pinned?.has(p.id as number));
  if (withId.length < 1) return;
  const unknown = withId.filter((p) => !p.shownAtk && !p.shownHp);
  if (!unknown.length) return;
  const known = picks.filter((p) => p.id && !unknown.includes(p));
  const atkOf = (p: DronePickLike, star: number): number =>
    droneStat(DRONE_BY_ID.get(p.id as number)?.grade ?? "N", p.level ?? 1, star)?.atk ?? 0;
  const hpOf = (p: DronePickLike, star: number): number =>
    droneStat(DRONE_BY_ID.get(p.id as number)?.grade ?? "N", p.level ?? 1, star)?.hp ?? 0;
  const othersAtk = known.reduce((s, p) => s + atkOf(p, p.star ?? 1), 0);
  const othersHp = known.reduce((s, p) => s + hpOf(p, p.star ?? 1), 0);
  const wantAtk = totals.atk !== null && totals.atk > 0 ? totals.atk - othersAtk : null;
  const wantHp = totals.hp !== null && totals.hp > 0 ? totals.hp - othersHp : null;
  if (wantAtk === null && wantHp === null) return;
  if ((wantAtk ?? 0) <= 0 && (wantHp ?? 0) <= 0) return;

  /* 각 기의 후보 성급 — 액티브 급수를 읽었으면 그 구간 안에서만 고른다 */
  const cands = unknown.map((p) => {
    const band = p.activeLv ? starBandOfActiveLv(p.activeLv) : null;
    const lo = band ? band[0] : 1;
    const hi = band ? band[1] : DRONE_STAR_MAX;
    const out: number[] = [];
    for (let s = lo; s <= hi; s++) out.push(s);
    return out;
  });

  let bestCombo: number[] | null = null;
  let bestErr = Number.POSITIVE_INFINITY;
  let secondErr = Number.POSITIVE_INFINITY;
  const cur: number[] = new Array(unknown.length).fill(1);
  const rec = (i: number, sumA: number, sumH: number) => {
    if (i === unknown.length) {
      let err = 0;
      let n = 0;
      if (wantAtk !== null && wantAtk > 0) {
        err += Math.abs(sumA - wantAtk) / wantAtk;
        n++;
      }
      if (wantHp !== null && wantHp > 0) {
        err += Math.abs(sumH - wantHp) / wantHp;
        n++;
      }
      if (!n) return;
      err /= n;
      if (err < bestErr) {
        secondErr = bestErr;
        bestErr = err;
        bestCombo = cur.slice();
      } else if (err < secondErr) secondErr = err;
      return;
    }
    for (const s of cands[i]) {
      cur[i] = s;
      rec(i + 1, sumA + atkOf(unknown[i], s), sumH + hpOf(unknown[i], s));
    }
  };
  rec(0, 0, 0);
  if (!bestCombo) return;
  /* 정답은 1% 이내, 그리고 2등 조합과도 충분히 벌어져야 신뢰한다 */
  if (bestErr > 0.01) return;
  if (secondErr <= bestErr * 3 + 0.002) return;
  unknown.forEach((p, i) => {
    const star = (bestCombo as number[])[i];
    p.star = star;
    p.starEstimated = false;
    p.starBand = undefined;
    p.activeLv = p.activeLv ?? starActiveLv(star);
  });
}

export const SLOT_ATK_KEYS = ["mainAtkType", "wingAtkType", "missileAtkType", "fighterAtkType"] as const;
export type SlotAtkKey = (typeof SLOT_ATK_KEYS)[number];

/**
 * 슬롯별 공격 속성 자동 판독 반영 (2026-12-19).
 * - "phys"·"energy" 로 오면 해당 슬롯에 저장한다.
 * - null·undefined·그 밖의 값이면 해당 슬롯 필드를 지워 전체 `atkType` 을 따르게 한다(추측 금지).
 */
export function applySlotAtkTypes(
  base: Draft,
  side: Partial<Pick<ParsedSide, SlotAtkKey>>,
): Draft {
  const next: Draft = { ...base };
  for (const k of SLOT_ATK_KEYS) {
    const v = side[k];
    if (v === "phys" || v === "energy") next[k] = v;
    else delete next[k];
  }
  return next;
}

/** 수기 UI용 — 슬롯 하나를 바꾼다. null(기본(전체))이면 필드를 지워 전체 atkType 을 따르게 한다 */
export function setSlotAtkType(d: Draft, key: SlotAtkKey, value: "phys" | "energy" | null): Draft {
  const next: Draft = { ...d };
  if (value === "phys" || value === "energy") next[key] = value;
  else delete next[key];
  return next;
}

/**
 * 5세트 자동 판독 반영 — `set5` 가 true/false 로 확인된 경우에만 초안의 값을 덮어쓴다.
 * null/undefined(진형·장비 세트 화면이 없는 입력)이면 사용자가 수동으로 켜 둔 값을 그대로 유지한다(2026-12-18).
 */
export function applySet5(base: Draft, side: Pick<ParsedSide, "set5">): Draft {
  if (side.set5 !== true && side.set5 !== false) return base;
  if (base.set5 === side.set5) return base;
  return { ...base, set5: side.set5 };
}

/**
 * 5세트 이름·주무기 등급 자동 판독 반영 (v7.17, 2026-12-27 유저 지시 — ×10 수동 체크박스 제거)
 * 정복자(Conqueror) 세트이면서 **주무기(메인건) 테두리 등급이 노랑 이상**(yellow | red | rainbow)일 때만
 * 메인건 ×10 기댓값(`conqX10`)을 자동으로 켜고, 파랑·보라·다른 세트·미판독은 모두 자동으로 끈다.
 * 이번 응답에 setName·mainGrade 가 둘 다 없으면(세트·장비 화면이 없는 입력) 이전 판독값을 그대로 유지한다.
 * setName 이 정복자로 잡혔는데 mainGrade 가 미판독(null)이면 “노란색 이상 인식될 때만” 규칙에 따라 꺼진다.
 */
export function applySetGrade(base: Draft, side: Pick<ParsedSide, "setName" | "mainGrade">): Draft {
  const nameIn = isSetKind(side.setName) ? side.setName : undefined;
  const gradeIn = isMainGrade(side.mainGrade) ? side.mainGrade : undefined;
  if (nameIn === undefined && gradeIn === undefined) return base;
  const name = nameIn ?? base.setName;
  const grade = gradeIn ?? base.mainGrade;
  const conq = name === "conqueror" && isMainGradeYellowOrAbove(grade);
  if (base.setName === name && base.mainGrade === grade && !!base.conqX10 === conq) return base;
  const next: Draft = { ...base, conqX10: conq };
  if (name !== undefined) next.setName = name;
  if (grade !== undefined) next.mainGrade = grade;
  return next;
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
  /* 5세트 자동 판독 — true/false 로 확인됐을 때만 반영하고 null/undefined 면 수동 설정을 유지한다 */
  const withSet5 = applySet5(base, side);
  /* v7.17 5세트 이름·주무기 등급 — 정복자 + 주무기 노랑 이상일 때만 ×10 자동 ON, 나머지는 자동 OFF */
  const withSet = applySetGrade(withSet5, side);
  const h = side.hidden;
  const notes: string[] = [];
  if (!h) return { draft: withSet, notes };

  const draft: Draft = { ...withSet, fields: { ...withSet.fields } };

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
      /* 새 자동 추출 = 초기 기준점(0점) · 연동 ON — 이전에 가산했던 Δ는 없다 */
      draft.sentinelLink = true;
      draft.baselineSentinelPassives = [];
      delete draft.sentinelFieldBase;
    } else {
      notes.push(`센티넬 '${h.sentinelLabel}' — 공식 목록에 없는 이름`);
    }
  }

  /* ── 센티넬 패시브 스킬 칸(최대 4) ─────────────────────────────
     UI 표시·수기 수정용으로만 채운다. 수치는 속성 총람에 이미 들어와 있으므로 엔진에 다시 더하지 않는다
     (`sentinelApply`·`draftToRaw` 가 pick.passives 를 읽지 않는다 — 2026-12-16 확정). */
  const sentinelPassives = h.sentinelPassives ?? [];
  if (sentinelPassives.length > 0 && draft.sentinelPick?.id) {
    const senPick = draft.sentinelPick;
    const senRows: NonNullable<typeof senPick.passives> = [];
    const unknownName: string[] = [];
    let noGrade = 0;
    let noLevel = 0;
    for (const p of sentinelPassives.slice(0, 4)) {
      const grp = p.label ? matchSentinelPassive(p.label) : null;
      if (p.label && grp === null) unknownName.push(p.label);
      if (!p.grade) noGrade++;
      if (!p.level) noLevel++;
      /* 계열을 못 맞춰도 등급·레벨은 살려서 '계열 미확인' 칸으로 넣는다(수기 수정 대상) */
      if (!grp && !p.grade && !p.level) continue;
      const grade = p.grade === "Blue" || p.grade === "Purple" || p.grade === "Orange" ? p.grade : "Blue";
      senRows.push({ grp, grade, level: p.level ?? 1 });
    }
    if (senRows.length > 0) {
      draft.sentinelPick = { ...senPick, passives: senRows };
      /* 자동 추출된 패시브 4칸이 초기 기준점 — 연동 ON · Δ=0 (2026-12-18) */
      draft.sentinelLink = true;
      draft.baselineSentinelPassives = senRows.map((p) => ({ ...p }));
      delete draft.sentinelFieldBase;
    }
    if (unknownName.length) {
      notes.push(`센티넬 패시브 계열 미확인 ${unknownName.length}칸(${summarizeNames(unknownName)}) — 계열을 골라 주세요`);
    } else if (senRows.some((x) => x.grp === null)) {
      notes.push(`센티넬 패시브 계열 미확인 ${senRows.filter((x) => x.grp === null).length}칸 — 계열을 골라 주세요`);
    }
    if (noGrade) notes.push(`센티넬 패시브 등급 미확인 ${noGrade}칸 — 등급을 골라 주세요`);
    if (noLevel) notes.push(`센티넬 패시브 레벨 미확인 ${noLevel}칸`);
  } else if (sentinelPassives.length > 0 && !draft.sentinelPick?.id) {
    notes.push(`센티넬 패시브 ${sentinelPassives.length}칸을 읽었지만 센티넬 종류를 못 읽어 넣지 못했습니다`);
  }

  if (h.drones.length > 0) {
    const picks = [emptyDronePick(), emptyDronePick(), emptyDronePick()];
    const slotOf = new Map<number, number>();
    const passivesBySlot: { label: string; grade: "Green" | "Blue" | "Purple" | "Orange" | null; level: number | null }[][] = [[], [], []];
    const gradeMissing: string[] = [];
    const nameMissing: string[] = [];
    const levelMissing: string[] = [];
    const partials: string[] = [];
    let noLabel = 0;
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
        /* 성급: ①표시 공격/HP 역산 → ②화면에 찍힌 숫자 → ③액티브 급수 구간의 가운데(추정) */
        let star = 1;
        let starEstimated = false;
        let starBand: [number, number] | null = null;
        if (inferred !== null) {
          star = inferred;
        } else if (d.star !== null && (d.activeLv === null || starActiveLv(d.star) === d.activeLv)) {
          star = Math.max(1, Math.min(DRONE_STAR_MAX, d.star));
        } else if (d.activeLv !== null) {
          const est = starEstimateFromActiveLv(d.activeLv);
          if (est !== null) {
            star = est;
            starEstimated = true;
            starBand = starBandOfActiveLv(d.activeLv);
          }
        } else if (d.star !== null) {
          star = Math.max(1, Math.min(DRONE_STAR_MAX, d.star));
        }
        picks[at] = {
          id,
          activeLv: Math.max(1, Math.min(8, d.activeLv ?? starActiveLv(star))),
          passives: [],
          level,
          star,
          shownAtk: d.atk,
          shownHp: d.hp,
          ...(starEstimated ? { starEstimated: true, starBand: starBand ?? undefined } : {}),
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
        if (inferred !== null) {
          cur.star = inferred;
          cur.starEstimated = false;
          cur.starBand = undefined;
        } else if (d.star !== null) cur.star = d.star;
      }
      /* 이 드론의 패시브를 **슬롯 순서 그대로** 담는다(2026-12-22 F3).
         같은 이름이 두 번 와도 두 칸이고, 이름이 비어도(placeholder) 버리지 않는다.
         한 드론이 h.drones 에 반복 구조로 두 번 들어오는 경우에만 같은 이름의 빈 등급·레벨을 채운다. */
      const rp = passivesBySlot[at];
      const hadSlots = rp.length > 0;
      for (const p of d.passives) {
        if (rp.length >= 5) break;
        const label = p.label ?? "";
        if (hadSlots && label) {
          const prev = rp.find((q) => q.label === label);
          if (prev) {
            if (!prev.grade && p.grade) prev.grade = p.grade;
            if (prev.level === null && p.level !== null) prev.level = p.level;
            continue;
          }
        }
        rp.push({ label, grade: p.grade ?? null, level: p.level ?? null });
      }
    }
    draft.dronePicks = picks;
    const pinned = new Set<number>();
    /* 패시브 확정 + 미확인 경고 집계 — 등급·레벨·계열이 비어도 칸을 버리지 않고 placeholder 로 남긴다 */
    for (const g of picks) {
      if (!g.id) continue;
      const at = slotOf.get(g.id);
      if (at === undefined) continue;
      const finalPassives: { cat: number | null; grade: "Green" | "Blue" | "Purple" | "Orange" | null; level: number | null }[] = [];
      let confirmed = 0;
      for (const p of passivesBySlot[at].slice(0, 5)) {
        const cat = p.label ? matchPassive(p.label) : null;
        if (p.label && cat === null) nameMissing.push(p.label);
        if (!p.label) noLabel++;
        else {
          if (!p.grade) gradeMissing.push(p.label);
          if (p.level === null) levelMissing.push(p.label);
        }
        finalPassives.push({ cat, grade: p.grade, level: p.level });
        if (cat !== null && p.grade && p.level !== null) confirmed++;
      }
      g.passives = finalPassives;

      /* 5칸 미달·미확인 칸은 조용히 넘기지 않고 드론별로 "k/5칸만 확정" 을 남긴다 */
      if (confirmed < 5) {
        const nm = DRONE_BY_ID.get(g.id)?.name ?? "드론";
        partials.push(`${displayName(nm)} ${confirmed}/5칸만 확정`);
      }

      /* ── 성급 = 패시브 5칸 레벨의 합 (2026-12-17 유저 확정) ──
         표시 공격/HP 가 없는 상대 드론 화면에서 성급을 정확히 되살리는 길이다.
         검증: 화로자라 6+7+7+4+7=31 · 궁수자리 6+6+6+7+4=29 · 거문고자리 6+7+4+4+4=25 (전부 실측 일치).
         2026-12-22: 5칸 모두 계열·등급·레벨이 확인된 때만 합을 성급으로 쓴다(placeholder 칸이 섞인 추정 금지). */
      if (
        !g.shownAtk &&
        !g.shownHp &&
        g.passives.length === 5 &&
        g.passives.every((p) => p.cat !== null && p.grade !== null && p.level !== null)
      ) {
        const sum = g.passives.reduce((s, p) => s + Math.max(1, Math.min(7, p.level as number)), 0);
        if (sum >= 1 && sum <= DRONE_STAR_MAX) {
          g.star = sum;
          g.starEstimated = false;
          g.starBand = undefined;
          /* 성급 → 액티브 급수는 원본 표의 고정 관계(★5마다 +1)라, 성급이 확정되면 액티브도 맞춘다 */
          g.activeLv = starActiveLv(sum);
          pinned.add(g.id as number);
        }
      }
    }
    /* 남은 미정 드론(패시브 5칸을 다 못 읽은 경우)은 3기 합산(드론 탭 표시 공격/HP)에서 역산한다. */
    resolveStarsFromTotals(picks, h.droneTotals, pinned);

    /* 끝까지 확정하지 못한 성급만 한 줄로 알린다(패시브 레벨 합으로 풀린 드론은 알리지 않는다) */
    const stillEstimated = picks.filter((p) => p.id && p.starEstimated);
    if (stillEstimated.length) {
      const parts = stillEstimated.map((p) => {
        const label = DRONE_BY_ID.get(p.id as number)?.name ?? "드론";
        const band = p.starBand ? ` (${p.starBand[0]}~${p.starBand[1]}성)` : "";
        return `${displayName(label)} ${p.star}성 추정${band}`;
      });
      notes.push(`드론 성급 미확인 — ${parts.join(" · ")} · 패시브 5칸 레벨을 채우면 정확해집니다`);
    }
    if (h.droneTotals?.atk) draft.fields.droneAtkTotal = String(h.droneTotals.atk);
    if (h.droneTotals?.hp) draft.fields.droneHpTotal = String(h.droneTotals.hp);

    /* 경고는 중복을 지우고 한 줄 요약으로 묶는다 */
    if (partials.length) {
      notes.push(`드론 패시브 ${partials.join(" · ")} — 계열·등급·레벨을 확인해 주세요`);
    }
    if (noLabel) {
      notes.push(`드론 패시브 계열 미확인 ${noLabel}칸 — 계열을 골라 주세요`);
    }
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
