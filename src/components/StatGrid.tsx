"use client";

import { FIELDS, type FieldKey } from "@/lib/fields";
import type { Draft } from "@/lib/draft";
import type { AtkType } from "@/lib/sim-engine";

interface Props {
  draft: Draft;
  onDraft: (d: Draft) => void;
  missing?: FieldKey[];
  side: "me" | "enemy";
}

const SHEET = FIELDS.filter((f) => f.sheet && f.group !== "weapon");
const WEAPON = FIELDS.filter((f) => f.group === "weapon");
const ADVANCED = FIELDS.filter((f) => f.advanced);

const ATK_OPTIONS: { key: AtkType; label: string; hint: string }[] = [
  { key: "phys", label: "물리", hint: "물리 방어 격파 ↔ 상대 물리 방어" },
  { key: "energy", label: "에너지", hint: "에너지 방어 격파 ↔ 상대 에너지 방어" },
];

export default function StatGrid({ draft, onDraft, missing = [], side }: Props) {
  const setField = (key: FieldKey, value: string) => {
    onDraft({ ...draft, fields: { ...draft.fields, [key]: value } });
  };

  const renderField = (f: (typeof FIELDS)[number]) => {
    const value = draft.fields[f.key] ?? "";
    const filled = value.trim() !== "";
    const isMiss = !filled && missing.includes(f.key);
    const id = `${side}-${f.key}`;
    return (
      <label key={f.key} className={`fld${isMiss ? " miss" : ""}`} htmlFor={id}>
        <span className="fld-label">
          <i className={`fld-dot${filled ? "" : isMiss ? " off" : " none"}`} />
          {f.label}
          {f.unit ? <span className="unit">{f.unit}</span> : null}
        </span>
        <input
          id={id}
          className="fld-input"
          type="text"
          inputMode={f.int ? "numeric" : "decimal"}
          autoComplete="off"
          enterKeyHint="next"
          value={value}
          placeholder="—" 
          onChange={(e) => setField(f.key, e.target.value)}
          aria-label={f.label}
        />
      </label>
    );
  };

  return (
    <div>
      <label className="fld" htmlFor={`${side}-name`} style={{ marginBottom: 9 }}>
        <span className="fld-label">닉네임</span>
        <input
          id={`${side}-name`}
          className="fld-input"
          type="text"
          autoComplete="off"
          value={draft.name}
          placeholder={side === "me" ? "내 닉네임" : "상대 닉네임"}
          onChange={(e) => onDraft({ ...draft, name: e.target.value })}
          aria-label="닉네임"
        />
      </label>

      <div className="fld" style={{ marginBottom: 9 }}>
        <span className="fld-label">공격 속성</span>
        <div className="pills" role="group" aria-label="공격 속성">
          {ATK_OPTIONS.map((o) => (
            <button
              key={o.key}
              type="button"
              className={`pill${draft.atkType === o.key ? " on" : ""}`}
              onClick={() => onDraft({ ...draft, atkType: o.key })}
              aria-pressed={draft.atkType === o.key}
              title={o.hint}
            >
              {o.label}
              <small>{o.hint}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="grid2">{SHEET.map(renderField)}</div>

      <details className="adv">
        <summary>무기 정밀 입력 · v5.1 (메인건 · 윙건 · 미사일 · 빈 슬롯)</summary>
        <div className="grid2">{WEAPON.map(renderField)}</div>
        <p className="note" style={{ whiteSpace: "normal", marginTop: 6, lineHeight: 1.5 }}>
          세 무기 공격력 중 하나라도 넣으면 무기 채널을 실측 검증식(1발 = 무기공격력 × 계수 × 피증 × PVP상성 ×
          피감 역수 × 방격 max(Δ/2,000, 1/(1+|Δ|/900)))으로 직접 계산하고, 아크창·수령 실드·반사·연소 면제를
          굴립니다. 비우면 기존 전투력 기반 추정을 그대로 씁니다. <b>무기 미장착 1</b>이면 3무기·갑옷 없이 전투기
          본체만 쏘고(1발 피해·주기 입력), <b>연소 드론 쿨 99</b>면 드론이 없는 것으로 봅니다.
        </p>
      </details>

      <details className="adv">
        <summary>고급 · 스탯 화면에 없는 값</summary>
        <div className="grid2">{ADVANCED.map(renderField)}</div>
        <p className="note" style={{ whiteSpace: "normal", marginTop: 6, lineHeight: 1.5 }}>
          비어 있으면 엔진 기본값(피감버프 0 · 패시브 18% · 드론쿨 3.0s · 아크창 피감 20%)으로 계산합니다. 숨은
          변수에서 기혼을 고르면 여기에 반영됩니다. 센티넬은 <b>‘센티넬 없음’</b>을 고르면 힐 0 · 아크 창 없음이 됩니다.
        </p>
      </details>
    </div>
  );
}
