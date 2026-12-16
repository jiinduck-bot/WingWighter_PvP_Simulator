"use client";

import type { Draft } from "@/lib/draft";
import { engineKeyOfSentinel, sentinelApply, sentinelSkillLevel } from "@/lib/wf-engine-link";
import { KO_SENTINEL_RIDER, SENTINEL_BY_ID, WF, displayName, round2 } from "@/lib/wf-db";
import { KO_SENTINEL_ATTR } from "@/lib/wf-names";
import { DataTable } from "./DataTable";
import LevelInput from "./LevelInput";

/**
 * 센티넬 21종 — 고르기만 하면 공개 데이터의 액티브·고유 효과가 그대로 엔진에 들어간다.
 *
 * 2026-12-16 유저 지시: "센티넬 창에 불필요한 적용엔진, 구사일생 등은 빼고 말 그대로 센티넬 선택
 * (혹은 스탯 입력 동영상에서 자동 입력)하면 그에 맞는 액티브 스킬과 패시브 스킬을 공개 데이터에
 * 있는 값으로 적용하는걸로 수정" — 엔진 분류 수동 선택과 구사일생은 이 창에서 없앴다.
 *
 * 2026-12-16 확정 지시: "센티넬 패시브 스킬 스탯총람에 포함되어있음. 따라서 센티넬 종류랑 레벨이
 * 어떻게 되는지만 반영하면 되겠다. 패시브 스킬 아이콘으로 추출해서 입력하는것(입력창 또한) 삭제"
 * — 패시브 스킬 슬롯 입력창은 **다시 넣지 않는다**. 센티넬 패시브는 게임 스탯총람에 이미 합산되어
 * 스탯 입력에 들어오므로, 여기서 또 더하면 이중 합산이 된다. 이 창은 종류 · 레벨(스킬 단계) ·
 * 공개 액티브/고유 효과 표시만 둔다.
 */
export default function SentinelPanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const pick = draft.sentinelPick;
  const focus = pick?.id ? SENTINEL_BY_ID.get(pick.id) ?? null : null;
  const skillLv = pick ? sentinelSkillLevel(pick.level) : 1;
  const apply = sentinelApply(pick);

  const choose = (id: number | null) => {
    if (!id) {
      onDraft({ ...draft, sentinelPick: null, sentinel: "none" });
      return;
    }
    onDraft({ ...draft, sentinel: engineKeyOfSentinel(id), sentinelPick: { id, level: pick?.level ?? 150 } });
  };

  return (
    <div>
      <div className="fld-label" style={{ marginBottom: 6 }}>
        ① 센티넬 <span className="unit">21종 · 고르면 액티브·고유 효과가 자동 적용</span>
      </div>

      <select
        className="fld-input"
        value={pick?.id ?? ""}
        onChange={(e) => choose(Number(e.target.value) || null)}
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
            <LevelInput
              label="센티넬 레벨"
              value={pick.level}
              min={1}
              max={150}
              digits={3}
              onCommit={(n) =>
                onDraft({ ...draft, sentinelPick: { id: pick.id as number, level: n } })
              }
            />
          </label>
          <span className="mini">스킬 {skillLv}단계 (Lv.{apply?.active.gate ?? 1} 해제)</span>
        </div>
      )}

      {!pick?.id && (
        <p className="note" style={{ whiteSpace: "normal", marginTop: 6, lineHeight: 1.5 }}>
          미장착이면 센티넬 회복 0 · 아크 감소 창 없음으로 계산합니다. 스탯 화면·영상에 센티넬 창이 함께 있으면
          자동으로 채워집니다.
        </p>
      )}

      {focus && apply && (
        <div className="card">
          <div className="cardhead">
            <b>{displayName(focus.name)}</b>
            <span className="mini">{focus.grade}</span>
          </div>

          <p className="cardline">
            <span className="unit">액티브</span> {apply.active.cd}초마다 공격력의 {round2(apply.active.dam)}%{" "}
            {apply.active.isHeal ? "회복" : "피해"}
          </p>
          <p className="cardtext">{KO_SENTINEL_RIDER[focus.id] || "—"}</p>

          <p className="note" style={{ whiteSpace: "normal", margin: "6px 0 0", lineHeight: 1.5 }}>
            패시브 스킬 슬롯(아이콘)은 스탯총람에 이미 포함되어 있어 여기서 입력하지 않습니다(이중 합산 방지).
          </p>

          <DataTable
            head={["스킬", "해제 Lv", focus.isHeal ? "회복 %" : "피해 %"]}
            rows={focus.dam.map((d, i) => [`L${i + 1}`, [1, 20, 40, 60, 80][i], `${round2(d)}%`])}
            active={skillLv - 1}
            caption="공개 데이터의 스킬 1~5단계 값입니다. 레벨 게이트는 Lv.1 / 20 / 40 / 60 / 80."
          />

          {focus.buff && Object.keys(focus.buff.effective).length > 0 && (
            <div className="attrrow">
              {Object.entries(focus.buff.effective).map(([k, v]) => (
                <span key={k} className="mini">
                  {KO_SENTINEL_ATTR[k] ?? k} +{round2(v * 100)}%
                  {focus.buff?.duration ? ` · ${focus.buff.duration}s` : focus.buff?.permanent ? " · 전투 종료까지" : ""}
                  {focus.buff?.uptime !== null && focus.buff?.uptime !== undefined && focus.buff.uptime < 1 ? " (업타임 평균)" : ""}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {apply && apply.rows.length > 0 && (
        <div className="linkbox">
          {apply.rows.map((r, i) => (
            <p key={i} className={`linkline ${r.kind}`}>
              <span className="lk">{r.kind === "applied" ? "반영" : r.kind === "note" ? "주의" : "참고"}</span>
              <b>{r.label}</b> — {r.official} → <span className="mono">{r.engine}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
