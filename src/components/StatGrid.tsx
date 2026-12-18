"use client";

import { SECTIONS, windowRowsOf, type FieldDef, type FieldKey } from "@/lib/fields";
import type { Draft } from "@/lib/draft";
import type { AtkType } from "@/lib/sim-engine";

interface Props {
  draft: Draft;
  onDraft: (d: Draft) => void;
  /** 판독에서 빠진 창 67행 — PvP 영향 여부와 무관하게 빈 칸이면 같은 노란 박스로 표시 */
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
 * 2026-12-17 유저 지시: "스탯입력창에서 참고라는 라벨은 다 빼. 일단 인게임 스탯을 모두다
 * 읽어와서 있는 그대로 보여줘" — 67행을 구분 표시 없이 같은 모양으로 보여 준다.
 * (계산에 들어가는 행 구분은 `fields.ts`의 ref 플래그로 그대로 유지된다.)
 * 2026-12-18 유저 지시: "영상으로 판독하지 못한 스탯값은 pvp 영향 없더라도 노란색 박스는 동일하게 표기" —
 * 누락 표시(`miss`)를 참고 행에도 똑같이 적용한다. 단, 판독 전 초기 상태(missing 비어 있음)와
 * 이미 값이 채워진 칸에는 붙이지 않는다.
 */
export default function StatGrid({ draft, onDraft, missing = [], side }: Props) {
  const setField = (key: FieldKey, value: string) => {
    onDraft({ ...draft, fields: { ...draft.fields, [key]: value } });
  };

  const renderRow = (f: FieldDef) => {
    const value = draft.fields[f.key] ?? "";
    const filled = value.trim() !== "";
    /* 판독에서 빠지고 아직 비어 있는 칸이면 PvP 영향 여부와 무관하게 노란 박스 */
    const isMiss = !filled && missing.includes(f.key);
    const id = `${side}-${f.key}`;
    return (
      <label
        key={f.key}
        htmlFor={id}
        data-k={f.key}
        className={`srow${isMiss ? " miss" : ""}`}
      >
        <span className="srow-label">{f.label}</span>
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
        인게임 <b>속성 정보</b> 창과 같은 순서입니다. 스샷을 위에서 아래로 그대로 대조하세요.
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
        역수 × 방격 1+Δ/1,000 × 무기별 피감(1−x/100) × 5세트 1.30)으로 직접 계산하고, 아크·폭풍 창·수령 동적 실드·반사·연소 면제를
        굴립니다. 비우면 기존 전투력 기반 추정을 그대로 씁니다.
      </p>
    </div>
  );
}
