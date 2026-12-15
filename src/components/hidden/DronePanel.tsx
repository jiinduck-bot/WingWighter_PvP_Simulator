"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import { emptyDronePick } from "@/lib/draft";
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
import { DataTable, PvpBadge } from "./DataTable";

/** 패시브 계열 표시명 — 인게임 이름이 확인된 것은 `한국어 (English)` */
function passiveName(cat: number, en: string): string {
  const ko = KO_PASSIVE_NAME[en];
  return ko ? `${ko} (${en})` : en;
}

/** 드론 27종 액티브 1~8 + 패시브 23계열 × 4등급 × 1~7레벨 */
export default function DronePanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const picks = draft.dronePicks ?? [];
  const [focusSlot, setFocusSlot] = useState(0);
  const focusPick = picks[focusSlot];
  const focus = focusPick?.id ? DRONE_BY_ID.get(focusPick.id) ?? null : null;
  const sum = officialDronePatch(picks);

  const setPick = (slot: number, patch: Partial<DronePick>) => {
    const next = picks.map((p, i) => (i === slot ? { ...p, ...patch } : p));
    onDraft({ ...draft, dronePicks: next });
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
        ③ 드론 <span className="unit">27종 · 액티브 1~8단계 · 패시브 5칸</span>
      </div>

      {[0, 1, 2].map((slot) => {
        const p = picks[slot] ?? emptyDronePick();
        const d = p.id ? DRONE_BY_ID.get(p.id) : null;
        return (
          <div key={slot} className={`slotbox${focusSlot === slot ? " on" : ""}`} onClick={() => setFocusSlot(slot)}>
            <div className="slothead">
              <b>드론 {slot + 1}</b>
              {d && <span className="mini">{ELEMENT_KO[d.element] ?? d.element}</span>}
              {d && p.activeLv > 0 && <span className="mini">액티브 {p.activeLv}</span>}
            </div>
            <select
              className="fld-input"
              value={p.id ?? ""}
              onChange={(e) => {
                const v = Number(e.target.value);
                setFocusSlot(slot);
                setPick(slot, { id: v ? v : null, passives: [] });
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
                <div className="row" style={{ gap: 8, marginTop: 6 }}>
                  <label className="numfield" style={{ flex: 1 }}>
                    액티브 스킬 단계
                    <select
                      className="fld-input"
                      value={String(p.activeLv)}
                      onChange={(e) => setPick(slot, { activeLv: Number(e.target.value) })}
                      aria-label={`드론 ${slot + 1} 액티브 단계`}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((lv) => (
                        <option key={lv} value={String(lv)}>
                          Lv.{lv}
                          {lv > 1 ? "" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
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

      <p className="note" style={{ whiteSpace: "normal", marginTop: 8, lineHeight: 1.5 }}>
        패시브 1~7레벨: 원본 데이터는 등급별 L1·L7 만 줍니다. 유저 영상 20지점과 대조해 보니 대부분은 선형 보간과
        정확히 일치했고, 파랑 L4 두 곳만 선형보다 낮았습니다 — 그 지점은 인게임 실측값으로 덮었습니다.
        <b> (인게임 실측)</b>은 영상에서 확인한 값, <b>(선형 보간 추정)</b>은 L1·L7 사이를 선형으로 채운 값입니다.
      </p>
    </div>
  );
}
