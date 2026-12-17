"use client";

import { useMemo, useState } from "react";
import type { Draft } from "@/lib/draft";
import type { SpiritPick } from "@/lib/wf-engine-link";
import { SPIRIT_BY_ID, WF, koName, skillLevelOf } from "@/lib/wf-db";

const GRADES = ["전체", "UR+", "UR", "SSR", "SR", "R"];

/**
 * 기혼 45종 — 종류(3슬롯) · 레벨 입력만.
 *
 * 2026-12-17 유저 지시: "기혼은 기혼 종류 선택과 레벨 입력만 남기고, 공개 데이터 스킬 설명(한글/영문
 * 원문)·PvP 전용 배지 카드·L1~L13 테이블·하단 반영 줄은 전부 삭제" — 아래 공개 데이터 상세 카드를
 * 통째로 없앴다. 엔진으로 넘어가는 공식 픽(`spiritPicks`)과 그 계산(`officialSpiritPatch`)은 그대로다.
 */
export default function SpiritPanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const picks = draft.spiritPicks ?? [];
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState("전체");

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WF.spirits.filter((s) => {
      if (grade !== "전체" && s.grade !== grade) return false;
      if (!q) return true;
      const ko = koName(s.name) ?? "";
      return `${s.name} ${ko} ${s.skillName}`.toLowerCase().includes(q);
    });
  }, [query, grade]);

  const toggle = (id: number) => {
    const has = picks.some((p) => p.id === id);
    let next: SpiritPick[];
    if (has) next = picks.filter((p) => p.id !== id);
    else if (picks.length >= 3) next = [...picks.slice(1), { id, level: 0 }];
    else next = [...picks, { id, level: 0 }];
    onDraft({ ...draft, spiritPicks: next });
  };

  const setLevel = (id: number, lv: number) => {
    const v = Math.max(0, Math.min(60, Math.round(lv)));
    onDraft({ ...draft, spiritPicks: picks.map((p) => (p.id === id ? { ...p, level: v } : p)) });
  };

  return (
    <div>
      <div className="fld-label" style={{ marginBottom: 6 }}>
        ② 기혼 <span className="unit">45종 · 최대 3장착 · Lv.0~60</span>
      </div>

      {picks.length > 0 ? (
        <div className="picklist">
          {picks.map((p) => {
            const s = SPIRIT_BY_ID.get(p.id);
            if (!s) return null;
            return (
              <div key={p.id} className="pickrow">
                <span className="pickname">
                  {koName(s.name) ? <b>{koName(s.name)}</b> : null} {s.name}
                  <small>
                    {s.grade} · 스킬 {skillLevelOf(p.level)}
                  </small>
                </span>
                <label className="numfield">
                  Lv.
                  <input
                    className="fld-input"
                    type="number"
                    min={0}
                    max={60}
                    value={p.level}
                    onChange={(e) => setLevel(p.id, Number(e.target.value))}
                    aria-label={`${s.name} 레벨`}
                  />
                </label>
                <button type="button" className="xbtn" onClick={() => toggle(p.id)} aria-label={`${s.name} 빼기`}>
                  ×
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        <input
          className="fld-input"
          placeholder="이름으로 찾기 (예: 성사 / Star Envoy / 연소)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="기혼 검색"
        />
      </div>
      <div className="chips" style={{ marginTop: 6 }}>
        {GRADES.map((g) => (
          <button key={g} type="button" className={`chip${grade === g ? " on" : ""}`} onClick={() => setGrade(g)}>
            {g}
          </button>
        ))}
      </div>

      <div className="scrollbox" style={{ marginTop: 7, maxHeight: 260 }}>
        <div className="pills">
          {list.map((s) => {
            const on = picks.some((p) => p.id === s.id);
            return (
              <button
                key={s.id}
                type="button"
                className={`pill sm${on ? " on" : ""}`}
                onClick={() => toggle(s.id)}
                aria-pressed={on}
              >
                {koName(s.name) ? `${koName(s.name)} ` : ""}
                {s.name}
                <small>{s.grade}</small>
              </button>
            );
          })}
          {list.length === 0 && <span className="mini">검색 결과 없음</span>}
        </div>
      </div>
    </div>
  );
}
