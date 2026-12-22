"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import { dronePickStat, dronePickTotals, emptyDronePick, starToActiveLv } from "@/lib/draft";
import { officialDronePatch, type DronePick } from "@/lib/wf-engine-link";
import {
  DRONE_BY_ID,
  ELEMENT_KO,
  KO_PASSIVE,
  PASSIVE_BY_CAT,
  PASSIVE_GRADES,
  PASSIVE_GRADE_KO,
  WF,
  displayName,
  fill,
  passiveRow,
  round2,
} from "@/lib/wf-db";
import { KO_PASSIVE_NAME } from "@/lib/wf-names";
import { DRONE_STAR_MAX, inferDroneStar, starActiveLv, starStatPct } from "@/lib/drone-stats";
import { CD_QUICKS } from "@/lib/fields";
import { CD_SLOTS, cdProb } from "@/lib/sim-engine";
import LevelInput from "./LevelInput";

/** 패시브 계열 표시명 — 인게임 이름이 확인된 것은 `한국어 (English)` */
function passiveName(cat: number, en: string): string {
  const ko = KO_PASSIVE_NAME[en];
  return ko ? `${ko} (${en})` : en;
}

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

/**
 * 2026-12-17 유저 지시 — 패시브 설명문 끝에 붙던 `(PvP 미적용)` 표기까지 화면에서 제거.
 * 원본 데이터(wf-db)·엔진의 pvp 플래그는 그대로 두고 표시 문자열만 다듬는다.
 */
const stripPvpTag = (s: string) => s.replace(/\s*\(PvP 미적용\)\s*$/, "");

/**
 * 드론 27종 — 액티브 1~8 · 패시브 23계열 × 4등급 × 1~7레벨.
 * 2026-12-16: 레벨(1~200)·성급(1~35)만 고르면 개별 공격/HP 와 3기 합산(게임 표시 드론 DPS)이
 * 원본 표(`drone-stats.json`)로 바로 계산된다 — 상대 팝업처럼 숫자가 안 보이는 화면도 이것으로 채운다.
 */
export default function DronePanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const picks = draft.dronePicks ?? [];
  const [focusSlot, setFocusSlot] = useState(0);
  const total = dronePickTotals(picks);

  const setPick = (slot: number, patch: Partial<DronePick>) => {
    const next = picks.map((p, i) => (i === slot ? { ...p, ...patch } : p));
    onDraft({ ...draft, dronePicks: next });
  };

  /** 성급을 바꾸면 액티브 단계도 원본 표(activeLvl)에 맞춘다 */
  const setStar = (slot: number, star: number) => {
    setPick(slot, { star, activeLv: starToActiveLv(star) });
  };

  const addPassive = (slot: number) => {
    const p = picks[slot];
    if (!p || p.passives.length >= 5) return;
    setPick(slot, { passives: [...p.passives, { cat: 5, grade: "Green", level: 1 }] });
  };

  const setPassive = (slot: number, idx: number, patch: Partial<DronePick["passives"][number]>) => {
    const p = picks[slot];
    if (!p) return;
    setPick(slot, { passives: p.passives.map((x, i) => (i === idx ? { ...x, ...patch } : x)) });
  };

  const delPassive = (slot: number, idx: number) => {
    const p = picks[slot];
    if (!p) return;
    setPick(slot, { passives: p.passives.filter((_, i) => i !== idx) });
  };

  return (
    <div>
      <div className="fld-label" style={{ marginBottom: 6 }}>
        ③ 드론 <span className="unit">27종 · 레벨 1~200 · 성급 1~35</span>
      </div>

      {[0, 1, 2].map((slot) => {
        const p = picks[slot] ?? emptyDronePick();
        const d = p.id ? DRONE_BY_ID.get(p.id) : null;
        const calc = dronePickStat(p);
        /* 계열·등급·레벨이 모두 확인된 칸 — 5칸 미달이면 "k/5칸만 확정" 으로 드러낸다 */
        const confirmed = p.passives.filter((q) => q.cat !== null && q.grade !== null && q.level !== null).length;
        return (
          <div key={slot} className={`slotbox${focusSlot === slot ? " on" : ""}`} onClick={() => setFocusSlot(slot)}>
            <div className="slothead">
              <b>드론 {slot + 1}</b>
              {d && <span className="mini">{d.grade} · {ELEMENT_KO[d.element] ?? d.element}</span>}
              {d && p.activeLv > 0 && <span className="mini">액티브 {p.activeLv}</span>}
            </div>
            <select
              className="fld-input"
              value={p.id ?? ""}
              onChange={(e) => {
                const v = Number(e.target.value);
                setFocusSlot(slot);
                setPick(slot, { id: v ? v : null, passives: [], level: p.level ?? 1, star: p.star ?? 1 });
              }}
              aria-label={`드론 ${slot + 1} 선택`}
            >
              <option value="">비어 있음</option>
              {["SR", "R", "N"].map((g) => (
                <optgroup key={g} label={g}>
                  {WF.drones
                    .filter((x) => x.grade === g)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {displayName(x.name)} · {ELEMENT_KO[x.element] ?? x.element}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>

            {d && (
              <>
                <div className="grid3" style={{ marginTop: 6 }}>
                  <label className="fld">
                    <span className="fld-label">레벨</span>
                    <LevelInput
                      label={`드론 ${slot + 1} 레벨`}
                      value={p.level ?? 1}
                      onCommit={(n) => {
                        const inf = d ? inferDroneStar(d.grade, n, p.shownAtk, p.shownHp) : null;
                        if (inf !== null) setPick(slot, { level: n, star: inf, activeLv: starActiveLv(inf) });
                        else setPick(slot, { level: n });
                      }}
                    />
                  </label>
                  <label className="fld">
                    <span className="fld-label">
                      성급
                      {p.starEstimated && (
                        <span className="unit"> 추정{p.starBand ? ` ${p.starBand[0]}~${p.starBand[1]}` : ""}</span>
                      )}
                    </span>
                    <select
                      className="fld-input"
                      value={String(p.star ?? 1)}
                      onChange={(e) => setStar(slot, Number(e.target.value))}
                      aria-label={`드론 ${slot + 1} 성급`}
                    >
                      {Array.from({ length: DRONE_STAR_MAX }, (_, i) => i + 1).map((s) => (
                        <option key={s} value={s}>
                          {s}성 (+{starStatPct(s)}%)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="fld">
                    <span className="fld-label">액티브</span>
                    <select
                      className="fld-input"
                      value={String(p.activeLv)}
                      onChange={(e) => setPick(slot, { activeLv: Number(e.target.value) })}
                      aria-label={`드론 ${slot + 1} 액티브 단계`}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((lv) => (
                        <option key={lv} value={lv}>
                          Lv.{lv}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="attrrow">
                  {calc ? (
                    <>
                      <span className="mini">
                        계산 <b>공격 {fmt(calc.atk)}</b> · HP {fmt(calc.hp)}
                      </span>
                      <span className="mini">
                        {d.grade} Lv.{p.level ?? 1} · {p.star ?? 1}성(+{starStatPct(p.star ?? 1)}%)
                        {p.starEstimated && p.starBand ? ` · 추정 ${p.starBand[0]}~${p.starBand[1]}성` : ""}
                      </span>
                    </>
                  ) : (
                    <span className="mini">등급·레벨·성급으로 계산할 수 없음</span>
                  )}
                  <span className="mini">피해 {round2((d.activeMults[p.activeLv - 1] ?? 0) * 100)}%</span>
                </div>

                <div className="passlist">
                  {d && confirmed < 5 && (
                    <div className="mini" style={{ marginBottom: 4 }}>
                      패시브 {confirmed}/5칸만 확정
                    </div>
                  )}
                  {p.passives.map((pp, idx) => {
                    const fam = pp.cat === null ? null : PASSIVE_BY_CAT.get(pp.cat);
                    const row = fam && pp.grade !== null && pp.level !== null ? passiveRow(fam, pp.grade, pp.level) : null;
                    return (
                      <div key={idx} className="passrow">
                        <select
                          className="fld-input"
                          value={pp.cat === null ? "" : String(pp.cat)}
                          onChange={(e) => setPassive(slot, idx, { cat: e.target.value === "" ? null : Number(e.target.value) })}
                          aria-label={`드론 ${slot + 1} 패시브 ${idx + 1} 계열`}
                        >
                          <option value="">계열 미확인</option>
                          {WF.passives.map((x) => (
                            <option key={x.cat} value={x.cat}>
                              {passiveName(x.cat, x.name)}
                              {x.onlyType ? ` · ${ELEMENT_KO[x.onlyType] ?? x.onlyType}` : ""}
                            </option>
                          ))}
                        </select>
                        <select
                          className="fld-input"
                          value={pp.grade ?? ""}
                          onChange={(e) =>
                            setPassive(slot, idx, {
                              grade: e.target.value === "" ? null : (e.target.value as DronePick["passives"][number]["grade"]),
                            })
                          }
                          aria-label={`드론 ${slot + 1} 패시브 ${idx + 1} 등급`}
                        >
                          <option value="">등급 미확인</option>
                          {PASSIVE_GRADES.map((g) => (
                            <option key={g} value={g}>
                              {PASSIVE_GRADE_KO[g]}
                            </option>
                          ))}
                        </select>
                        <select
                          className="fld-input"
                          value={pp.level === null ? "" : String(pp.level)}
                          onChange={(e) => setPassive(slot, idx, { level: e.target.value === "" ? null : Number(e.target.value) })}
                          aria-label={`드론 ${slot + 1} 패시브 ${idx + 1} 레벨`}
                        >
                          <option value="">Lv.?</option>
                          {[1, 2, 3, 4, 5, 6, 7].map((lv) => (
                            <option key={lv} value={lv}>
                              Lv.{lv}
                            </option>
                          ))}
                        </select>
                        <button type="button" className="xbtn" onClick={() => delPassive(slot, idx)} aria-label="패시브 빼기">
                          ×
                        </button>
                        {fam && row && (
                          <span className={`passval${row.interp ? " interp" : ""}`}>
                            {stripPvpTag(fill(KO_PASSIVE[fam.cat] ?? fam.desc, row.vals))}
                            {row.measured ? " (인게임 실측)" : row.interp ? " (선형 보간 추정)" : ""}
                          </span>
                        )}
                        {!row && <span className="passval">미확인 — 계열·등급·레벨을 골라 주세요</span>}
                      </div>
                    );
                  })}
                  {p.passives.length < 5 && (
                    <button type="button" className="btn ghost" style={{ width: "100%", marginTop: 5 }} onClick={() => addPassive(slot)}>
                      + 패시브 칸 추가 ({p.passives.length}/5)
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })}

      <CdBand draft={draft} onDraft={onDraft} />

      {/* ── 3기 합산 — 게임 드론 탭의 `공격`·`HP`. 2026-12-17 유저 지시로 드론 탭의 마지막 요소 ── */}
      <div className="card">
        <div className="cardhead">
          <b>3기 합산 (표시 드론 DPS)</b>
          <span className="mini">{total.count}기</span>
        </div>
        <div className="kpis" style={{ marginTop: 4 }}>
          <div className="kpi a">
            <span className="mini">총 공격력</span>
            <b className="mono">{total.atk > 0 ? fmt(total.atk) : "—"}</b>
          </div>
          <div className="kpi b">
            <span className="mini">총 HP</span>
            <b className="mono">{total.hp > 0 ? fmt(total.hp) : "—"}</b>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 구사일생 — 드론 패시브(치명타 피해 시 확률 사망 회피)에서 나오는 값.
 * 2026-12-16 센티넬 창에서 이 자리로 옮겼다(센티넬과 무관한 드론 항목).
 */
function CdBand({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const fromDrones = (draft.dronePicks ?? []).some((p) => p.passives.some((x) => x.cat === 7));
  const derived = officialDronePatch(draft.dronePicks ?? []).patch.cdSlots;
  const slots = fromDrones && derived ? derived : draft.cdSlots;
  const prob = cdProb(slots);

  const setSlot = (i: number, value: number) => {
    const cdSlots: [number, number, number] = [...draft.cdSlots] as [number, number, number];
    cdSlots[i] = value;
    onDraft({ ...draft, cdSlots });
  };

  return (
    <div style={{ marginTop: 13 }}>
      <div className="fld-label" style={{ marginBottom: 6 }}>
        구사일생 <span className="unit">드론 3기 독립 · 실효 {round2(prob * 100)}%</span>
      </div>
      {fromDrones ? (
        <div className="alert good">
          드론 패시브에서 계산: {slots.map((v) => `${v}%`).join(" / ")} (실효 {round2(prob * 100)}%)
        </div>
      ) : (
        <>
          <div className="pills" role="group" aria-label="구사일생 조합">
            {CD_QUICKS.map((q) => {
              const on = q.slots[0] === slots[0] && q.slots[1] === slots[1] && q.slots[2] === slots[2];
              return (
                <button
                  key={q.label}
                  type="button"
                  className={`pill${on ? " on" : ""}`}
                  onClick={() => onDraft({ ...draft, cdSlots: [...q.slots] as [number, number, number] })}
                  aria-pressed={on}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
          <div className="grid3" style={{ marginTop: 7 }}>
            {[0, 1, 2].map((i) => (
              <label key={i} className="fld">
                <span className="fld-label">드론 {i + 1}</span>
                <select
                  className="fld-input"
                  value={String(slots[i] ?? 0)}
                  onChange={(e) => setSlot(i, Number(e.target.value))}
                  aria-label={`구사일생 드론 ${i + 1}`}
                >
                  {CD_SLOTS.map((s) => (
                    <option key={s.label} value={String(s.p)}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
