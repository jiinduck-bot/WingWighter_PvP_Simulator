"use client";

import { SECTIONS, windowRowsOf, type FieldDef, type FieldKey } from "@/lib/fields";
import type { Draft } from "@/lib/draft";
import type { AtkType } from "@/lib/sim-engine";

interface Props {
  draft: Draft;
  onDraft: (d: Draft) => void;
  /** 스샷에 없던 PvP 항목 — 점선으로 표시 */
  missing?: FieldKey[];
  side: "me" | "enemy";
}

const ATK_OPTIONS: { key: AtkType; label: string; hint: string }[] = [
  { key: "phys", label: "물리", hint: "물리 방어 격파 ↔ 상대 물리 방어" },
  { key: "energy", label: "에너지", hint: "에너지 방어 격파 ↔ 상대 에너지 방어" },
];

/**
 * 인게임 '속성 정보' 창과 같은 순서의 입력판 (2026-12-16 유저 스샷 4장 확정).
 *
 * 헤더(닉네임·전투력·공격 속성) → 기본 속성 → 전투 속성 → 전투 저항 → 특수 속성.
 * 배열 순서를 그대로 쓰므로 스샷을 위에서 아래로 훑으며 1:1로 대조할 수 있다.
 * PvP 계산에 들어가지 않는 행은 `PvP 미반영` 칩으로 구분하고, 값은 저장만 한다.
 */
export default function StatGrid({ draft, onDraft, missing = [], side }: Props) {
  const setField = (key: FieldKey, value: string) => {
    onDraft({ ...draft, fields: { ...draft.fields, [key]: value } });
  };

  const renderRow = (f: FieldDef) => {
    const value = draft.fields[f.key] ?? "";
    const filled = value.trim() !== "";
    const isMiss = !filled && !f.ref && missing.includes(f.key);
    const id = `${side}-${f.key}`;
    return (
      <label
        key={f.key}
        htmlFor={id}
        data-k={f.key}
        className={`srow${isMiss ? " miss" : ""}${f.ref ? " ref" : ""}`}
      >
        <span className="srow-label">
          {f.label}
          {f.ref ? (
            <span className="refchip" title="PvP 계산에는 들어가지 않는 참고 값입니다(표시·저장만)">
              참고
            </span>
          ) : null}
        </span>
        <span className="srow-val">
          <input
            id={id}
            className="srow-input"
            type="text"
            inputMode={f.int ? "numeric" : "decimal"}
            autoComplete="off"
            enterKeyHint="next"
            value={value}
            placeholder="—"
            onChange={(e) => setField(f.key, e.target.value)}
            aria-label={f.label}
          />
          {f.unit ? <span className="unit">{f.unit}</span> : null}
        </span>
      </label>
    );
  };

  return (
    <div>
      <div className="srow head" data-k="name">
        <span className="srow-label">닉네임</span>
        <span className="srow-val">
          <input
            id={`${side}-name`}
            className="srow-input"
            type="text"
            autoComplete="off"
            value={draft.name}
            placeholder={side === "me" ? "내 닉네임" : "상대 닉네임"}
            onChange={(e) => onDraft({ ...draft, name: e.target.value })}
            aria-label="닉네임"
          />
        </span>
      </div>

      <div className={`srow head${!(draft.fields.cp ?? "").trim() && missing.includes("cp") ? " miss" : ""}`} data-k="cp">
        <span className="srow-label">전투력</span>
        <span className="srow-val">
          <input
            id={`${side}-cp`}
            className="srow-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={draft.fields.cp ?? ""}
            placeholder="—"
            onChange={(e) => setField("cp", e.target.value)}
            aria-label="전투력"
          />
        </span>
      </div>

      <div className="fld" style={{ margin: "9px 0 4px" }}>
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

      <p className="note" style={{ whiteSpace: "normal", margin: "8px 0 0", lineHeight: 1.5 }}>
        인게임 <b>속성 정보</b> 창과 같은 순서입니다. 스샷을 위에서 아래로 그대로 대조하세요.{" "}
        <span className="refchip">참고</span> 표시는 PvP 승률 계산에 들어가지 않고 표시·저장만 하는 값입니다.
      </p>

      {SECTIONS.map((s) => (
        <section key={s.key} aria-label={s.label}>
          <div className="secbar">
            <i aria-hidden="true" />
            {s.label}
            <span className="secbar-n">{windowRowsOf(s.key).length}</span>
          </div>
          {windowRowsOf(s.key).map(renderRow)}
        </section>
      ))}

      <p className="note" style={{ whiteSpace: "normal", marginTop: 10, lineHeight: 1.5 }}>
        세 무기 공격력 중 하나라도 넣으면 무기 채널을 실측 검증식(1발 = 무기공격력 × 계수 × 피증 × PVP상성 × 피감
        역수 × 방격 max(Δ/2,000, 1/(1+|Δ|/900)))으로 직접 계산하고, 아크창·수령 실드·반사·연소 면제를 굴립니다. 비우면
        기존 전투력 기반 추정을 그대로 씁니다.
      </p>
    </div>
  );
}
