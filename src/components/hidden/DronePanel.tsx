"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import { dronePickStat, dronePickTotals, emptyDronePick, shiftWeaponAtk, starToActiveLv } from "@/lib/draft";
import { officialDronePatch, type DronePick } from "@/lib/wf-engine-link";
import {
  DRONE_BY_ID,
  ELEMENT_KO,
  KO_DRONE_RIDER,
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
import { DRONE_STAR_MAX, droneStat, inferDroneStar, starActiveLv, starStatPct } from "@/lib/drone-stats";
import { CD_QUICKS, type FieldKey } from "@/lib/fields";
import { CD_SLOTS, cdProb } from "@/lib/sim-engine";
import { DataTable, PvpBadge } from "./DataTable";
import LevelInput from "./LevelInput";

/** 패시브 계열 표시명 — 인게임 이름이 확인된 것은 `한국어 (English)` */
function passiveName(cat: number, en: string): string {
  const ko = KO_PASSIVE_NAME[en];
  return ko ? `${ko} (${en})` : en;
}

const numOf = (v: string | undefined): number | null => {
  const raw = (v ?? "").replace(/,/g, "").trim();
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

/**
 * 드론 27종 — 액티브 1~8 · 패시브 23계열 × 4등급 × 1~7레벨.
 * 2026-12-16: 레벨(1~200)·성급(1~35)만 고르면 개별 공격/HP 와 3기 합산(게임 표시 드론 DPS)이
 * 원본 표(`drone-stats.json`)로 바로 계산된다 — 상대 팝업처럼 숫자가 안 보이는 화면도 이것으로 채운다.
 */
export default function DronePanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const picks = draft.dronePicks ?? [];
  const [focusSlot, setFocusSlot] = useState(0);
  const focusPick = picks[focusSlot];
  const focus = focusPick?.id ? DRONE_BY_ID.get(focusPick.id) ?? null : null;
  const sum = officialDronePatch(picks);
  const total = dronePickTotals(picks);

  const shownAtk = numOf(draft.fields.droneAtkTotal);
  const shownHp = numOf(draft.fields.droneHpTotal);
  const dAtk = shownAtk !== null && total.atk > 0 ? total.atk - shownAtk : null;

  const setPick = (slot: number, patch: Partial<DronePick>) => {
    const next = picks.map((p, i) => (i === slot ? { ...p, ...patch } : p));
    onDraft({ ...draft, dronePicks: next });
  };

  /** 성급을 바꾸면 액티브 단계도 원본 표(activeLvl)에 맞춘다 */
  const setStar = (slot: number, star: number) => {
    setPick(slot, { star, activeLv: starToActiveLv(star) });
  };

  const setTotal = (key: FieldKey, value: string) => {
    onDraft({ ...draft, fields: { ...draft.fields, [key]: value } });
  };

  /** 드론 총공격 차이를 무기 표시 공격에 1:1 반영 — W = 기본 + Σ드론 (2026-12-16 확정) */
  const applyDelta = () => {
    if (dAtk === null || dAtk === 0) return;
    const next = shiftWeaponAtk(draft, dAtk);
    onDraft({ ...next, fields: { ...next.fields, droneAtkTotal: String(total.atk), droneHpTotal: total.hp ? String(total.hp) : next.fields.droneHpTotal } });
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
        /* 표시 공격/HP 가 함께 있으면 등급·레벨로 성급을 역산한다 (별 5개=5성 오인식 방지) */
        const inferred = d ? inferDroneStar(d.grade, p.level ?? 1, p.shownAtk, p.shownHp) : null;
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
                    <span className="fld-label">성급</span>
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
                      </span>
                      {inferred !== null && inferred !== (p.star ?? 1) && (
                        <button type="button" className="btn sm" onClick={() => setStar(slot, inferred)}>
                          표시 공격 기준 {inferred}성(+{starStatPct(inferred)}%)로 맞추기
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="mini">등급·레벨·성급으로 계산할 수 없음</span>
                  )}
                  {(p.shownAtk || p.shownHp) && (
                    <span className="mini off">
                      표시 공격 {p.shownAtk ? fmt(p.shownAtk) : "—"} · HP {p.shownHp ? fmt(p.shownHp) : "—"}
                      {p.shownAtk && calc && Math.abs(p.shownAtk - calc.atk) > 1 ? ` (계산과 ${fmt(p.shownAtk - calc.atk)} 차)` : ""}
                    </span>
                  )}
                  <span className="mini">피해 {round2((d.activeMults[p.activeLv - 1] ?? 0) * 100)}%</span>
                </div>

                <div className="passlist">
                  {p.passives.map((pp, idx) => {
                    const fam = PASSIVE_BY_CAT.get(pp.cat);
                    const row = fam ? passiveRow(fam, pp.grade, pp.level) : null;
                    return (
                      <div key={idx} className="passrow">
                        <select
                          className="fld-input"
                          value={String(pp.cat)}
                          onChange={(e) => setPassive(slot, idx, { cat: Number(e.target.value) })}
                          aria-label={`드론 ${slot + 1} 패시브 ${idx + 1} 계열`}
                        >
                          {WF.passives.map((x) => (
                            <option key={x.cat} value={x.cat}>
                              {passiveName(x.cat, x.name)}
                              {x.onlyType ? ` · ${ELEMENT_KO[x.onlyType] ?? x.onlyType}` : ""}
                            </option>
                          ))}
                        </select>
                        <select
                          className="fld-input"
                          value={pp.grade}
                          onChange={(e) => setPassive(slot, idx, { grade: e.target.value as DronePick["passives"][number]["grade"] })}
                          aria-label={`드론 ${slot + 1} 패시브 ${idx + 1} 등급`}
                        >
                          {PASSIVE_GRADES.map((g) => (
                            <option key={g} value={g}>
                              {PASSIVE_GRADE_KO[g]}
                            </option>
                          ))}
                        </select>
                        <select
                          className="fld-input"
                          value={String(pp.level)}
                          onChange={(e) => setPassive(slot, idx, { level: Number(e.target.value) })}
                          aria-label={`드론 ${slot + 1} 패시브 ${idx + 1} 레벨`}
                        >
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
                            {fill(KO_PASSIVE[fam.cat] ?? fam.desc, row.vals)}
                            {row.measured ? " (인게임 실측)" : row.interp ? " (선형 보간 추정)" : ""}
                          </span>
                        )}
                        {fam && <PvpBadge flag={fam.pvp} note={fam.pvpNote} />}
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

      {/* ── 3기 합산 — 게임 드론 탭의 `공격`·`HP` ── */}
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
        <div className="grid2" style={{ marginTop: 8 }}>
          <label className="fld">
            <span className="fld-label">
              화면 표시 총공격 <span className="unit">드론 탭</span>
            </span>
            <input
              className="fld-input"
              type="text"
              inputMode="numeric"
              value={draft.fields.droneAtkTotal ?? ""}
              placeholder="예: 28475"
              onChange={(e) => setTotal("droneAtkTotal", e.target.value)}
              aria-label="드론 탭 표시 총공격"
            />
          </label>
          <label className="fld">
            <span className="fld-label">
              화면 표시 총 HP <span className="unit">드론 탭</span>
            </span>
            <input
              className="fld-input"
              type="text"
              inputMode="numeric"
              value={draft.fields.droneHpTotal ?? ""}
              placeholder="예: 168108"
              onChange={(e) => setTotal("droneHpTotal", e.target.value)}
              aria-label="드론 탭 표시 총 HP"
            />
          </label>
        </div>

        {dAtk !== null && dAtk !== 0 && (
          <div className="alert warn" style={{ marginTop: 8 }}>
            계산 총공격 <b>{fmt(total.atk)}</b> · 화면 표시 <b>{fmt(shownAtk as number)}</b> — 차이{" "}
            <b>
              {dAtk > 0 ? "+" : ""}
              {fmt(dAtk)}
            </b>
            . 레벨·성급이 맞다면 무기 표시 공격도 1:1로 그만큼 달라집니다(전투기 공격 = 기본 + Σ드론).
            <div className="row" style={{ marginTop: 6 }}>
              <button type="button" className="btn sm" onClick={applyDelta}>
                무기 공격에 {dAtk > 0 ? "+" : ""}
                {fmt(dAtk)} 반영
              </button>
            </div>
          </div>
        )}
        {dAtk === 0 && (
          <p className="note" style={{ whiteSpace: "normal", marginTop: 6 }}>
            계산값과 화면 표시가 같습니다 — 레벨·성급 판독이 맞습니다.
          </p>
        )}
        {dAtk === null && total.atk > 0 && (
          <p className="note" style={{ whiteSpace: "normal", marginTop: 6 }}>
            드론 탭의 총공격·총 HP를 넣으면 계산값과 대조합니다. 화면에 숫자가 없어도 레벨·성급만으로 계산됩니다.
          </p>
        )}
      </div>

      {focus && (
        <div className="card">
          <div className="cardhead">
            <b>{displayName(focus.name)}</b>
            <span className="mini">{focus.grade}</span>
            <span className="mini">{ELEMENT_KO[focus.element] ?? focus.element}</span>
            <span className="mini">세트 {focus.set}</span>
          </div>
          <p className="cardline">
            <span className="unit">액티브</span> {focus.activeCd}초 충전 · 액티브 {focusPick.activeLv}단계
          </p>
          <p className="cardtext">{KO_DRONE_RIDER[focus.id] ?? focus.activeDesc}</p>
          <p className="carden">{focus.activeDesc}</p>
          <DataTable
            head={["액티브", "피해 %"]}
            rows={focus.activeMults.map((m, i) => [`L${i + 1}`, `${round2(m * 100)}%`])}
            active={focusPick.activeLv - 1}
            caption="액티브 8단계 피해 배율(공격력 대비 %). rider 효과는 레벨에 따라 변하지 않습니다. PvP에서는 드론 피해 출력이 PvE의 2.5%로 조정됩니다(atkOutPvP)."
          />
          {(() => {
            const s = dronePickStat(focusPick);
            if (!s) return null;
            const lvRow = droneStat(focus.grade, focusPick.level ?? 1, 1);
            return (
              <p className="note" style={{ whiteSpace: "normal", marginTop: 6, lineHeight: 1.5 }}>
                {focus.grade} Lv.{focusPick.level ?? 1} 기본 {lvRow ? `${fmt(lvRow.atk)} / ${fmt(lvRow.hp)}` : "—"} × 성급{" "}
                {focusPick.star ?? 1}성(+{starStatPct(focusPick.star ?? 1)}%) = <b>공격 {fmt(s.atk)} · HP {fmt(s.hp)}</b>
              </p>
            );
          })()}
        </div>
      )}

      {sum.rows.length > 0 && (
        <div className="linkbox">
          {sum.rows.map((r, i) => (
            <p key={i} className={`linkline ${r.kind}`}>
              <span className="lk">{r.kind === "applied" ? "반영" : "참고"}</span>
              <b>{r.label}</b> — {r.official} → <span className="mono">{r.engine}</span>
            </p>
          ))}
        </div>
      )}

      <CdBand draft={draft} onDraft={onDraft} />

      <p className="note" style={{ whiteSpace: "normal", marginTop: 8, lineHeight: 1.5 }}>
        패시브 1~7레벨: 원본 데이터는 등급별 L1·L7 만 줍니다. 유저 영상 20지점과 대조해 보니 대부분은 선형 보간과
        정확히 일치했고, 파랑 L4 두 곳만 선형보다 낮았습니다 — 그 지점은 인게임 실측값으로 덮었습니다.
        <b> (인게임 실측)</b>은 영상에서 확인한 값, <b>(선형 보간 추정)</b>은 L1·L7 사이를 선형으로 채운 값입니다.
      </p>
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
          드론 픽의 <b>구사일생</b> 패시브에서 계산했습니다 — {slots.map((v) => `${v}%`).join(" / ")} (실효{" "}
          {round2(prob * 100)}%). 값을 바꾸려면 위에서 그 드론의 패시브를 수정하세요.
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
      <p className="note" style={{ whiteSpace: "normal", marginTop: 6, lineHeight: 1.5 }}>
        발동 시 최대 HP 30% 회복 · 3기 확률 1−∏(1−p). 프리셋으로 불러온 값은 이미 기혼 효과가 반영돼 있으니 중복 선택하지
        마세요.
      </p>
    </div>
  );
}
