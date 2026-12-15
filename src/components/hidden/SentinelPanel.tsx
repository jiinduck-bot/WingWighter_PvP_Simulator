"use client";

import type { Draft } from "@/lib/draft";
import { engineKeyOfSentinel, officialDronePatch, officialSentinelRows, sentinelSkillLevel } from "@/lib/wf-engine-link";
import { SENTINEL_BY_ID, WF, displayName, round2 } from "@/lib/wf-db";
import { KO_ATTR_LABEL } from "@/lib/wf-names";
import { CD_QUICKS, SENTINEL_OPTIONS } from "@/lib/fields";
import { CD_SLOTS, cdProb } from "@/lib/sim-engine";
import { DataTable, PvpBadge } from "./DataTable";

/** 센티넬 21종 — 스킬 1~5단계(Lv.1/20/40/60/80) + 엔진 연결 */
export default function SentinelPanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const pick = draft.sentinelPick;
  const focus = pick?.id ? SENTINEL_BY_ID.get(pick.id) ?? null : null;
  const skillLv = pick ? sentinelSkillLevel(pick.level) : 1;
  const rows = officialSentinelRows(pick);

  const choose = (id: number) => {
    onDraft({ ...draft, sentinel: engineKeyOfSentinel(id), sentinelPick: { id, level: pick?.level ?? 150 } });
  };

  return (
    <div>
      <div className="fld-label" style={{ marginBottom: 6 }}>
        ① 센티넬 <span className="unit">21종 · 스킬 1~5단계 (Lv.1/20/40/60/80)</span>
      </div>

      <select
        className="fld-input"
        value={pick?.id ?? ""}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (!v) onDraft({ ...draft, sentinelPick: null, sentinel: "other" });
          else choose(v);
        }}
        aria-label="센티넬 선택"
      >
        <option value="">센티넬 없음 · 미장착</option>
        {["SSR", "SR", "R", "N", "G"].map((g) => (
          <optgroup key={g} label={g}>
            {WF.sentinels
              .filter((s) => s.grade === g)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {displayName(s.name)} · {s.isHeal ? "회복" : "피해"} {s.dam[s.dam.length - 1]}% · {s.cd}초
                </option>
              ))}
          </optgroup>
        ))}
      </select>

      {pick?.id && (
        <div className="row" style={{ gap: 8, marginTop: 7 }}>
          <label className="numfield" style={{ flex: 1 }}>
            센티넬 Lv.
            <input
              className="fld-input"
              type="number"
              min={1}
              max={150}
              value={pick.level}
              onChange={(e) =>
                onDraft({
                  ...draft,
                  sentinelPick: { id: pick.id as number, level: Math.max(1, Math.min(150, Math.round(Number(e.target.value)))) },
                })
              }
              aria-label="센티넬 레벨"
            />
          </label>
          <span className="mini">스킬 {skillLv}단계</span>
        </div>
      )}

      <div className="fld-label" style={{ margin: "11px 0 5px" }}>
        엔진 분류 <span className="unit">계산에 쓰는 힐·피감 모델</span>
      </div>
      <div className="pills" role="group" aria-label="센티넬 엔진 분류">
        {SENTINEL_OPTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`pill${draft.sentinel === s.key ? " on" : ""}`}
            onClick={() => onDraft({ ...draft, sentinel: s.key })}
            aria-pressed={draft.sentinel === s.key}
          >
            {s.label}
            <small>{s.hint}</small>
          </button>
        ))}
      </div>
      <p className="note" style={{ whiteSpace: "normal", marginTop: 5 }}>
        공식 센티넬을 고르면 엔진 분류가 자동으로 맞춰집니다(아크 라이트→아크, 격노의 살육→격노, 천공의 기기→천공, 나머지는
        기타). 직접 바꿔도 됩니다.
      </p>

      {focus && (
        <div className="card">
          <div className="cardhead">
            <b>{displayName(focus.name)}</b>
            <span className="mini">{focus.grade}</span>
            <span className="mini">{focus.family}</span>
            <PvpBadge flag={focus.pvp} note={focus.pvpNote} />
          </div>
          <p className="cardline">
            <span className="unit">스킬</span> {focus.cd}초마다 {focus.isHeal ? "회복" : "피해"} · {skillLv}단계
          </p>
          <p className="cardtext">
            {focus.cd}초마다 공격력의 {focus.dam[skillLv - 1] ?? focus.dam[0]}% {focus.isHeal ? "회복" : "피해"}
          </p>
          <p className="carden">{focus.descL5}</p>

          <DataTable
            head={["스킬", "해제 Lv", focus.isHeal ? "회복 %" : "피해 %"]}
            rows={focus.dam.map((d, i) => [`L${i + 1}`, [1, 20, 40, 60, 80][i], `${round2(d)}%`])}
            active={skillLv - 1}
            caption="원본 데이터의 스킬 1~5단계 값입니다. 레벨 게이트는 Lv.1 / 20 / 40 / 60 / 80."
          />

          {focus.buff && Object.keys(focus.buff.effective).length > 0 && (
            <div className="attrrow">
              {Object.entries(focus.buff.effective).map(([k, v]) => (
                <span key={k} className="mini">
                  {KO_ATTR_LABEL[k] ?? k} +{round2(v * 100)}%
                  {focus.buff?.maxStack && focus.buff.maxStack > 1 ? ` ×${focus.buff.maxStack}` : ""}
                  {focus.buff?.uptime !== null && focus.buff?.uptime !== undefined && focus.buff.uptime < 1
                    ? " (업타임 평균)"
                    : ""}
                </span>
              ))}
              {focus.buff.duration !== null && <span className="mini">지속 {focus.buff.duration}s</span>}
            </div>
          )}

          {rows.length > 0 && (
            <div className="linkbox">
              {rows.map((r, i) => (
                <p key={i} className={`linkline ${r.kind}`}>
                  <span className="lk">{r.kind === "applied" ? "반영" : r.kind === "note" ? "주의" : "참고"}</span>
                  <b>{r.label}</b> — {r.official} → <span className="mono">{r.engine}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      <CdBand draft={draft} onDraft={onDraft} />
    </div>
  );
}

/** 구사일생 — 드론 픽이 Cheating Death 를 주면 그 값이 우선한다 */
function CdBand({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const fromDrones = (draft.dronePicks ?? []).some((p) => p.passives.some((x) => x.cat === 7));
  /* 드론 픽이 구사일생을 주면 그 계산값이 실제 엔진 입력이므로 화면도 그 값을 보여 준다 */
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
          드론 픽의 <b>Cheating Death</b> 패시브에서 계산했습니다 — {slots.map((v) => `${v}%`).join(" / ")} (실효{" "}
          {round2(prob * 100)}%). 값을 바꾸려면 드론 탭에서 패시브를 수정하세요.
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
