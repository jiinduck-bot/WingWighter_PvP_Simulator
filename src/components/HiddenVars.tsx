"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import { SCRAMBLE_ITEMS, normalizeScrambleItem, type AtkType } from "@/lib/sim-engine";
import { SET_LABELS } from "@/lib/parse-types";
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
  /** 이 탭이 어느 쪽 숨은 변수창인가 — 스타 쟁탈전 방어 아이템 임시 스위치는 상대(B)에만 노출한다 */
  side?: "me" | "enemy";
}

/** v7.15: 세트 이름 자동 감지 한 줄 — 정복자면 ×10 자동 ON, 다른 세트면 자동 OFF, 미판독이면 수동 유지 */
function conqAutoLine(d: Draft): string {
  if (d.setName === "conqueror") {
    return d.conqX10
      ? "정복자 자동 감지 — 정복자 세트 판독 → 메인건 ×10 자동 적용"
      : "정복자 자동 감지 — 정복자 세트 판독 · ×10 수동 해제됨";
  }
  if (d.setName) {
    return `${SET_LABELS[d.setName]} 자동 감지 — 정복자 세트가 아니라 ×10 자동 해제${d.conqX10 ? " · 수동 켬" : ""}`;
  }
  return "정복자 자동 감지 없음 — 세트 미판독 · 체크박스 수동 설정 유지";
}

/**
 * 숨은 변수 — 스샷·동영상에서 자동으로 채워지는 값의 **수기 수정 창**.
 *
 * 2026-12-17 유저 지시: "기본 컨셉은 모든건 스샷이나 동영상에서 추출해서 입력하되, 잘못입력되거나
 * 누락된게 있으면 수기로 수정할수있는 창만 살려두고, 부수적인 정보테이블과 설명은 다 삭제"
 * — 세 탭 모두 입력창(과 드론의 계산 공격/HP·3기 합산·구사일생)만 남기고, 공개 데이터 표·원문
 * 설명·반영 줄·출처 줄은 화면에 싣지 않는다. 자동 추출 파이프라인과 엔진 계산은 그대로다.
 */
export default function HiddenVars({ draft, onDraft, side = "me" }: Props) {
  const [sec, setSec] = useState<Sec>("spirit");
  const scramble = normalizeScrambleItem(draft.scrambleItem);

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

      {/* v7.15: 정복자 세트 메인건 ×10 기댓값 — 실측 3/420(0.71%) · 공개 툴팁 Star 14~15 1% → Star 19 5% · 세트 이름 자동 감지로 ON/OFF, 체크박스 수동 오버라이드 */}
      <label className="row" style={{ gap: 8, alignItems: "center", marginBottom: 4, fontSize: 12, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={!!draft.conqX10}
          onChange={(e) => onDraft({ ...draft, conqX10: e.target.checked })}
          aria-label="정복자 메인건 ×10 기대값"
        />
        <span>
          정복자 세트 메인건 ×10 기대값 <span className="mini">— 메인건 평균 ×1.064 (실측 3/420 = 0.71%, Wilson 95% CI 0.24~2.08%)</span>
        </span>
      </label>
      <p className="mini conq-auto" style={{ marginBottom: 8 }}>
        {conqAutoLine(draft)}
      </p>

      {/* 스타 쟁탈전(Star Scramble) 방어 아이템 14종 — 임시 스위치 (상대 B 전용·미검증, 2026-12-22) */}
      {side === "enemy" && (
        <div className="scramble" role="group" aria-label="스타 쟁탈전 방어 아이템 (임시 · 미검증)">
          <label className="scramble-head" htmlFor="scramble-item">
            <b>스타 쟁탈전 방어 아이템 (임시 · 미검증)</b>
          </label>
          <select
            id="scramble-item"
            className="fld-input scramble-select"
            aria-label="스타 쟁탈전 방어 아이템 (임시 · 미검증)"
            value={scramble}
            onChange={(e) => onDraft({ ...draft, scrambleItem: normalizeScrambleItem(e.target.value) })}
          >
            {SCRAMBLE_ITEMS.map((it) => (
              <option key={it.key} value={it.key}>
                {it.key === "none"
                  ? "없음"
                  : `${it.ko} (${it.en}${it.translated ? ", 번역" : ""}) — ${it.effect}`}
              </option>
            ))}
          </select>
          <p className="mini slotatk-note">임시·실전 로그 미검증 (합/곱·고정피해·반사 범위 추정)</p>
          {scramble === "nano_repair" && (
            <p className="mini slotatk-note">나노 수리 로봇: 전투 종료 후 HP &gt; 70% 시 풀회복 (전투 중 효과 없음 — 표기만)</p>
          )}
        </div>
      )}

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
