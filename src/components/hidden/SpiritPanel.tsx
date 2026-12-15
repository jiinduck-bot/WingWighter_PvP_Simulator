"use client";

import { useMemo, useState } from "react";
import type { Draft } from "@/lib/draft";
import { officialSpiritPatch, isEngineSpirit, type SpiritPick } from "@/lib/wf-engine-link";
import {
  KO_SPIRIT_SKILL,
  SPIRIT_BY_ID,
  WF,
  attrLabelKo,
  fill,
  koName,
  skillLevelOf,
  spiritAttrsAt,
  spiritSkillRow,
} from "@/lib/wf-db";
import { DataTable, PvpBadge } from "./DataTable";

const GRADES = ["전체", "UR+", "UR", "SSR", "SR", "R"];

/** 기혼 45종 — 스킬 1~13단계·발동 조건·PvP 적용 여부 */
export default function SpiritPanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const picks = draft.spiritPicks ?? [];
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState("전체");
  const [focusId, setFocusId] = useState<number>(picks[0]?.id ?? WF.spirits[0].id);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WF.spirits.filter((s) => {
      if (grade !== "전체" && s.grade !== grade) return false;
      if (!q) return true;
      const ko = koName(s.name) ?? "";
      return `${s.name} ${ko} ${s.skillName}`.toLowerCase().includes(q);
    });
  }, [query, grade]);

  const focus = SPIRIT_BY_ID.get(focusId) ?? WF.spirits[0];
  const picked = picks.find((p) => p.id === focus.id);
  const level = picked?.level ?? 0;
  const skillLv = skillLevelOf(level);
  const vals = spiritSkillRow(focus, skillLv);
  const koText = fill(KO_SPIRIT_SKILL[focus.id] ?? focus.skillDesc, vals);
  const attrs = spiritAttrsAt(focus, level);
  const link = officialSpiritPatch(picks, draft.dronePicks ?? []).rows.filter((r) => r.label.startsWith(focus.name));

  const toggle = (id: number) => {
    setFocusId(id);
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
        ② 기혼 <span className="unit">45종 · 최대 3장착 · 스킬 1~13단계</span>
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
                  <small>{s.grade} · 스킬 {skillLevelOf(p.level)}</small>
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
      ) : (
        <p className="note" style={{ whiteSpace: "normal" }}>
          아래 목록에서 장착한 기혼을 최대 3개 고르세요. 레벨을 넣으면 스킬 단계(5레벨마다 +1)가 자동으로 정해집니다.
        </p>
      )}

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

      <div className="scrollbox" style={{ marginTop: 7, maxHeight: 210 }}>
        <div className="pills">
          {list.map((s) => {
            const on = picks.some((p) => p.id === s.id);
            return (
              <button
                key={s.id}
                type="button"
                className={`pill sm${on ? " on" : ""}${focusId === s.id ? " focus" : ""}`}
                onClick={() => toggle(s.id)}
                onFocus={() => setFocusId(s.id)}
                title={`${s.skillName} — ${s.skillMax}`}
              >
                {koName(s.name) ? `${koName(s.name)} ` : ""}
                {s.name}
                <small>
                  {s.grade} · {s.skillName}
                </small>
              </button>
            );
          })}
          {list.length === 0 && <span className="mini">검색 결과 없음</span>}
        </div>
      </div>

      {/* 상세 */}
      <div className="card">
        <div className="cardhead">
          <b>
            {koName(focus.name) ? `${koName(focus.name)} ` : ""}
            {focus.name}
          </b>
          <span className="mini">{focus.grade}</span>
          <PvpBadge flag={focus.pvp} note={focus.pvpNote} />
          {isEngineSpirit(focus.id) && <span className="badge eng">엔진 연동</span>}
        </div>
        <p className="cardline">
          <span className="unit">스킬</span> {focus.skillName}
          {picked ? ` · 스킬 ${skillLv} (Lv.${level})` : " · 레벨 미선택(스킬 1로 표시)"}
        </p>
        <p className="cardtext">{koText}</p>
        <p className="carden">{fill(focus.skillDesc, vals)}</p>

        <DataTable
          head={[
            "스킬",
            ...Array.from({ length: Math.max(...focus.skillLevels.map((r) => r.length)) }, (_, i) => `{${i}}`),
          ]}
          rows={focus.skillLevels.map((r, i) => [`L${i + 1}`, ...r])}
          active={skillLv - 1}
          caption="스킬 1~13단계 전부 — 5레벨마다 +1단계 (Lv.0~60). 열 이름 {0}·{1}… 은 위 문장의 자리표시자와 같은 순서입니다."
        />

        <div className="attrrow">
          {attrs.map((a) => (
            <span key={a.attr.key} className={`mini${a.attr.pvp === "off" ? " off" : ""}`}>
              {attrLabelKo(a.attr)} {a.text}
              {a.attr.pvp === "off" ? " (PvP 미적용)" : ""}
            </span>
          ))}
        </div>
        <p className="note" style={{ whiteSpace: "normal" }}>
          위 4줄은 Lv.{level} 기준 속성 라인입니다. {focus.fetter && `인연: ${focus.fetter} · `}
          최대 30조각으로 소환, Lv.60까지 {focus.totalShards.toLocaleString()}조각.
        </p>

        {link.length > 0 && (
          <div className="linkbox">
            {link.map((r, i) => (
              <p key={i} className={`linkline ${r.kind}`}>
                <span className="lk">{r.kind === "applied" ? "반영" : r.kind === "note" ? "주의" : "참고"}</span>
                <b>{r.label}</b> — {r.official} → <span className="mono">{r.engine}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
