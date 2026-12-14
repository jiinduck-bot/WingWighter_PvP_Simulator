"use client";

import { CD_QUICKS, SENTINEL_OPTIONS, SPIRITS, type SpiritKey } from "@/lib/fields";
import { CD_SLOTS, cdProb } from "@/lib/sim-engine";
import { spiritEffects, type Draft } from "@/lib/draft";
import { fmtPct } from "@/lib/format";

interface Props {
  draft: Draft;
  onDraft: (d: Draft) => void;
}

export default function HiddenVars({ draft, onDraft }: Props) {
  const toggleSpirit = (key: SpiritKey) => {
    const has = draft.spirits.includes(key);
    const spirits = has ? draft.spirits.filter((s) => s !== key) : [...draft.spirits, key];
    onDraft({ ...draft, spirits });
  };

  const setSlot = (i: number, value: number) => {
    const cdSlots: [number, number, number] = [...draft.cdSlots] as [number, number, number];
    cdSlots[i] = value;
    onDraft({ ...draft, cdSlots });
  };

  const cd = draft.cdSlots;
  const prob = cdProb(cd);
  const effects = spiritEffects(draft);
  const quickOn = (slots: [number, number, number]) =>
    slots[0] === cd[0] && slots[1] === cd[1] && slots[2] === cd[2];

  return (
    <div>
      {/* 1. 센티넬 */}
      <div className="fld-label" style={{ marginBottom: 6 }}>
        ① 센티넬 <span className="unit">힐·피증의 기준</span>
      </div>
      <div className="pills" role="group" aria-label="센티넬">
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

      {/* 2. 기혼 */}
      <div className="fld-label" style={{ margin: "13px 0 6px" }}>
        ② 기혼 <span className="unit">중복 선택</span>
      </div>
      <div className="pills" role="group" aria-label="기혼">
        {SPIRITS.map((s) => {
          const on = draft.spirits.includes(s.key);
          return (
            <button
              key={s.key}
              type="button"
              className={`pill${on ? " on" : ""}`}
              onClick={() => toggleSpirit(s.key)}
              aria-pressed={on}
              title={s.detail}
            >
              {s.label}
              <small>{s.effect}</small>
            </button>
          );
        })}
      </div>
      {effects.length > 0 && (
        <div className="pillrow">
          {effects.map((e) => (
            <span key={e.label} className="mini">
              {e.label} → {e.value}
            </span>
          ))}
        </div>
      )}

      {/* 3. 구사일생 */}
      <div className="fld-label" style={{ margin: "13px 0 6px" }}>
        ③ 구사일생 <span className="unit">드론 3기 독립 · 실효 {fmtPct(prob)}%</span>
      </div>
      <div className="pills" role="group" aria-label="구사일생 조합">
        {CD_QUICKS.map((q) => (
          <button
            key={q.label}
            type="button"
            className={`pill${quickOn(q.slots) ? " on" : ""}`}
            onClick={() => onDraft({ ...draft, cdSlots: [...q.slots] as [number, number, number] })}
            aria-pressed={quickOn(q.slots)}
          >
            {q.label}
          </button>
        ))}
      </div>
      <div className="grid3" style={{ marginTop: 7 }}>
        {[0, 1, 2].map((i) => (
          <label key={i} className="fld" htmlFor={`cd-${draft.name || "x"}-${i}`}>
            <span className="fld-label">드론 {i + 1}</span>
            <select
              id={`cd-${draft.name || "x"}-${i}`}
              className="fld-input"
              value={String(cd[i] ?? 0)}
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
      <p className="note" style={{ whiteSpace: "normal", marginTop: 7, lineHeight: 1.5 }}>
        발동 시 최대 HP 30% 회복 · 3기 확률 1−∏(1−p). 프리셋으로 불러온 값은 이미 기혼 효과가 반영돼 있으니 중복 선택하지 마세요.
      </p>
    </div>
  );
}
