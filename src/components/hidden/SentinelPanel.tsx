"use client";

import type { Draft } from "@/lib/draft";
import { engineKeyOfSentinel, sentinelApply, sentinelSkillLevel, type SentinelPassivePick } from "@/lib/wf-engine-link";
import {
  KO_SENTINEL_RIDER,
  SENTINEL_BY_ID,
  SENTINEL_PASSIVE_BY_GRP,
  SENTINEL_PASSIVE_GRADES,
  SENTINEL_PASSIVE_GRADE_KO,
  WF,
  displayName,
  round2,
  sentinelPassiveText,
} from "@/lib/wf-db";
import type { SentinelPassiveGrade } from "@/lib/wf-db";
import { KO_SENTINEL_ATTR, KO_SENTINEL_PASSIVE_NAME } from "@/lib/wf-names";
import { DataTable } from "./DataTable";
import LevelInput from "./LevelInput";

/**
 * 센티넬 21종 — 고르기만 하면 공개 데이터의 액티브·패시브가 그대로 엔진에 들어간다.
 *
 * 2026-12-16 유저 지시: "센티넬 창에 불필요한 적용엔진, 구사일생 등은 빼고 말 그대로 센티넬 선택
 * (혹은 스탯 입력 동영상에서 자동 입력)하면 그에 맞는 액티브 스킬과 패시브 스킬을 공개 데이터에
 * 있는 값으로 적용하는걸로 수정" — 엔진 분류 수동 선택과 구사일생은 이 창에서 없앴다.
 *
 * 2026-12-16 추가 지시: "패시브 스킬도 아이콘으로 등급과 레벨 구분해서 공개 데이터에 있는 능력치
 * 적용해줘야해" — 센티넬 등급별 패시브 스킬 슬롯(G1 · N1 · R2 · SR3 · SSR4칸)에서
 * 종류(18계열) · 등급(파랑/보라/주황) · 레벨(1~10)을 고르면 `sentinel_passives` 수치가 적용된다.
 */
export default function SentinelPanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const pick = draft.sentinelPick;
  const focus = pick?.id ? SENTINEL_BY_ID.get(pick.id) ?? null : null;
  const skillLv = pick ? sentinelSkillLevel(pick.level) : 1;
  const apply = sentinelApply(pick);
  const passives = pick?.passives ?? [];
  const slots = focus?.slots ?? 0;

  const choose = (id: number | null) => {
    if (!id) {
      onDraft({ ...draft, sentinelPick: null, sentinel: "none" });
      return;
    }
    onDraft({
      ...draft,
      sentinel: engineKeyOfSentinel(id),
      sentinelPick: { id, level: pick?.level ?? 150, passives: [] },
    });
  };

  const setPassive = (idx: number, patch: Partial<SentinelPassivePick>) => {
    if (!pick?.id) return;
    const next = passives.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onDraft({ ...draft, sentinelPick: { id: pick.id, level: pick.level, passives: next } });
  };

  const addPassive = () => {
    if (!pick?.id || passives.length >= slots) return;
    /* 기본값: 크리티컬률 · 파랑 · Lv.1 (엔진 채널이 있는 계열) */
    const next: SentinelPassivePick[] = [...passives, { grp: 11, grade: "Blue", level: 1 }];
    onDraft({ ...draft, sentinelPick: { id: pick.id, level: pick.level, passives: next } });
  };

  const delPassive = (idx: number) => {
    if (!pick?.id) return;
    const next = passives.filter((_, i) => i !== idx);
    onDraft({ ...draft, sentinelPick: { id: pick.id, level: pick.level, passives: next } });
  };

  return (
    <div>
      <div className="fld-label" style={{ marginBottom: 6 }}>
        ① 센티넬 <span className="unit">21종 · 고르면 액티브·패시브가 자동 적용</span>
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
                onDraft({ ...draft, sentinelPick: { id: pick.id as number, level: n, passives: pick.passives ?? [] } })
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
            <span className="mini">패시브 슬롯 {focus.slots}칸</span>
          </div>

          <p className="cardline">
            <span className="unit">액티브</span> {apply.active.cd}초마다 공격력의 {round2(apply.active.dam)}%{" "}
            {apply.active.isHeal ? "회복" : "피해"}
          </p>
          <p className="cardtext">{KO_SENTINEL_RIDER[focus.id] || "—"}</p>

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

          {/* ── 패시브 스킬 슬롯 — 종류 · 등급 · 레벨 ── */}
          <div className="fld-label" style={{ margin: "11px 0 4px" }}>
            패시브 스킬 <span className="unit">슬롯 {passives.length}/{slots} · 파랑/보라/주황 · Lv.1~10</span>
          </div>
          <div className="passlist">
            {passives.map((pp, idx) => {
              const fam = SENTINEL_PASSIVE_BY_GRP.get(pp.grp);
              const ko = fam ? KO_SENTINEL_PASSIVE_NAME[fam.name] ?? fam.name : "—";
              return (
                <div key={idx} className="passrow">
                  <select
                    className="fld-input"
                    value={String(pp.grp)}
                    onChange={(e) => setPassive(idx, { grp: Number(e.target.value) })}
                    aria-label={`센티넬 패시브 ${idx + 1} 종류`}
                  >
                    {WF.sentinelPassives?.map((x) => (
                      <option key={x.grp} value={x.grp}>
                        {KO_SENTINEL_PASSIVE_NAME[x.name] ?? x.name} ({x.name})
                      </option>
                    ))}
                  </select>
                  <select
                    className="fld-input"
                    value={pp.grade}
                    onChange={(e) => setPassive(idx, { grade: e.target.value as SentinelPassiveGrade })}
                    aria-label={`센티넬 패시브 ${idx + 1} 등급`}
                  >
                    {SENTINEL_PASSIVE_GRADES.map((g) => (
                      <option key={g} value={g}>
                        {SENTINEL_PASSIVE_GRADE_KO[g]}
                      </option>
                    ))}
                  </select>
                  <select
                    className="fld-input"
                    value={String(pp.level)}
                    onChange={(e) => setPassive(idx, { level: Number(e.target.value) })}
                    aria-label={`센티넬 패시브 ${idx + 1} 레벨`}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => (
                      <option key={lv} value={lv}>
                        Lv.{lv}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="xbtn" onClick={() => delPassive(idx)} aria-label="패시브 빼기">
                    ×
                  </button>
                  {fam && (
                    <span className="passval">
                      {ko} {sentinelPassiveText(fam, pp.grade, pp.level)} · {SENTINEL_PASSIVE_GRADE_KO[pp.grade]} Lv.{pp.level}
                      {fam.pvpOnly ? " · PvP 전용" : ""}
                    </span>
                  )}
                </div>
              );
            })}
            {passives.length < slots && (
              <button type="button" className="btn ghost" style={{ width: "100%", marginTop: 5 }} onClick={addPassive}>
                + 패시브 스킬 추가 ({passives.length}/{slots})
              </button>
            )}
          </div>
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
