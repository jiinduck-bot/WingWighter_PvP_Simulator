"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import type { AtkType } from "@/lib/sim-engine";
import { setSlotAtkType } from "@/lib/hidden-apply";
import SentinelPanel from "./hidden/SentinelPanel";
import SpiritPanel from "./hidden/SpiritPanel";
import DronePanel from "./hidden/DronePanel";

type Sec = "sentinel" | "spirit" | "drone";

const SECS: { key: Sec; label: string }[] = [
  { key: "sentinel", label: "① 센티넬" },
  { key: "spirit", label: "② 기혼" },
  { key: "drone", label: "③ 드론" },
];

type SlotKey = "mainAtkType" | "wingAtkType" | "missileAtkType" | "fighterAtkType";
const SLOTS: { key: SlotKey; label: string }[] = [
  { key: "mainAtkType", label: "주무기" },
  { key: "wingAtkType", label: "윙건" },
  { key: "missileAtkType", label: "미사일" },
  { key: "fighterAtkType", label: "전투기(드론)" },
];
const SLOT_OPTIONS: { value: AtkType | null; label: string }[] = [
  { value: null, label: "기본(전체)" },
  { value: "phys", label: "물리" },
  { value: "energy", label: "에너지" },
];
/* 2026-12-20: 01·02에 있던 공격 속성 선택을 이 박스의 '전체 기본'으로 옮김 — draft.atkType 제어 */
const ATK_OPTIONS: { key: AtkType; label: string; hint: string }[] = [
  { key: "phys", label: "물리", hint: "물리 방어 격파 ↔ 상대 물리 방어" },
  { key: "energy", label: "에너지", hint: "에너지 방어 격파 ↔ 상대 에너지 방어" },
];

interface Props {
  draft: Draft;
  onDraft: (d: Draft) => void;
}

/**
 * 숨은 변수 — 스샷·동영상에서 자동으로 채워지는 값의 **수기 수정 창**.
 *
 * 2026-12-17 유저 지시: "기본 컨셉은 모든건 스샷이나 동영상에서 추출해서 입력하되, 잘못입력되거나
 * 누락된게 있으면 수기로 수정할수있는 창만 살려두고, 부수적인 정보테이블과 설명은 다 삭제"
 * — 세 탭 모두 입력창(과 드론의 계산 공격/HP·3기 합산·구사일생)만 남기고, 공개 데이터 표·원문
 * 설명·반영 줄·출처 줄은 화면에 싣지 않는다. 자동 추출 파이프라인과 엔진 계산은 그대로다.
 */
export default function HiddenVars({ draft, onDraft }: Props) {
  const [sec, setSec] = useState<Sec>("spirit");

  return (
    <div>
      {/* v6: 5세트(Conqueror/Thor/Destroyer/Optimus/Megatron) — 최종 피해 ×1.30 별도 곱 */}
      <label className="row" style={{ gap: 8, alignItems: "center", marginBottom: 8, fontSize: 12, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={!!draft.set5}
          onChange={(e) => onDraft({ ...draft, set5: e.target.checked })}
          aria-label="5세트 효과"
        />
        <span>
          5세트 효과 <span className="mini">— 최종 피해 ×1.30 (0.00초~종료 상시, 무기·전투기·드론·연소·반사)</span>
        </span>
      </label>

      {/* v6.4 슬롯별 공격 속성 — 자동 판독 + 수기 확인·수정 (2026-12-19) · 전체 기본(01·02에서 이동, 2026-12-20) */}
      <div className="slotatk" role="group" aria-label="슬롯별 공격 속성">
        <div className="slotatk-head">
          <b>슬롯별 공격 속성</b>
        </div>
        <div className="slotatk-row slotatk-base" role="group" aria-label="전체 기본 속성">
          <span className="slotatk-label">전체 기본</span>
          <div className="pills">
            {ATK_OPTIONS.map((o) => (
              <button
                key={o.key}
                type="button"
                className={`pill${draft.atkType === o.key ? " on" : ""}`}
                aria-pressed={draft.atkType === o.key}
                aria-label={`전체 기본 ${o.label}`}
                title={o.hint}
                onClick={() => onDraft({ ...draft, atkType: o.key })}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mini slotatk-hint">
          기본(전체) = 위 전체 기본 속성(현재 {draft.atkType === "energy" ? "에너지" : "물리"})을 따름
        </p>
        {SLOTS.map((s) => {
          const cur: AtkType | null = draft[s.key] ?? null;
          return (
            <div key={s.key} className="slotatk-row" role="group" aria-label={`${s.label} 속성`}>
              <span className="slotatk-label">{s.label}</span>
              <div className="pills">
                {SLOT_OPTIONS.map((o) => (
                  <button
                    key={o.label}
                    type="button"
                    className={`pill${cur === o.value ? " on" : ""}`}
                    aria-pressed={cur === o.value}
                    aria-label={`${s.label} ${o.label}`}
                    onClick={() => onDraft(setSlotAtkType(draft, s.key, o.value))}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        <p className="mini slotatk-note">
          진형·장비 상세에서 세트가 확실히 보일 때만 자동으로 채워지고, 애매한 슬롯은 기본(전체)로 둡니다. 드론은 전투기 속성을 따릅니다.
        </p>
      </div>

      <div className="tabs tabs3">
        {SECS.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`tab${sec === s.key ? " on" : ""}`}
            onClick={() => setSec(s.key)}
            aria-pressed={sec === s.key}
          >
            {s.label}
          </button>
        ))}
      </div>

      {sec === "sentinel" && <SentinelPanel draft={draft} onDraft={onDraft} />}
      {sec === "spirit" && <SpiritPanel draft={draft} onDraft={onDraft} />}
      {sec === "drone" && <DronePanel draft={draft} onDraft={onDraft} />}
    </div>
  );
}
