"use client";

import type { Draft } from "@/lib/draft";
import {
  engineKeyOfSentinel,
  sentinelApply,
  sentinelSkillLevel,
  type SentinelPassivePick,
} from "@/lib/wf-engine-link";
import {
  SENTINEL_BY_ID,
  SENTINEL_PASSIVE_BY_GRP,
  SENTINEL_PASSIVE_GRADES,
  SENTINEL_PASSIVE_GRADE_KO,
  WF,
  displayName,
  sentinelPassiveText,
} from "@/lib/wf-db";
import type { SentinelPassiveGrade } from "@/lib/wf-db";
import { KO_SENTINEL_PASSIVE_NAME } from "@/lib/wf-names";
import LevelInput from "./LevelInput";

/** 센티넬 패시브 슬롯 수 — 등급과 무관하게 전 등급 4칸 고정 (2026-12-17 유저 지시) */
const PASSIVE_SLOTS = 4;

/**
 * 센티넬 21종 — 종류 · 레벨 · 패시브 슬롯(최대 4칸)만 입력한다.
 *
 * 2026-12-16 유저 지시: "센티넬 창에 불필요한 적용엔진, 구사일생 등은 빼고 말 그대로 센티넬 선택
 * (혹은 스탯 입력 동영상에서 자동 입력)하면 그에 맞는 액티브 스킬과 패시브 스킬을 공개 데이터에
 * 있는 값으로 적용하는걸로 수정" — 엔진 분류 수동 선택과 구사일생은 이 창에서 없앴다.
 *
 * 2026-12-17 유저 지시: "센티넬 종류와 레벨만 입력하게 두고 아래 공개 데이터 스킬 설명·원문·액티브/
 * 고유 테이블은 전부 삭제. 드론처럼 센티넬 패시브 스킬을 선택해서 입력할 수 있는 UI(최대 4칸,
 * 계열·등급 파랑/보라/주황·Lv.1~10)를 추가. 단 패시브 수치는 인게임 속성 총람에 이미 포함되어
 * 있으므로 계산식에서 이중 합산하지 말고 입력·표시만 할 것."
 * — 아래 공개 액티브/고유 카드와 DataTable·반영 줄을 지우고, 패시브 슬롯은 `wfdb.json`
 * `sentinelPassives`(18계열 × Blue/Purple/Orange × Lv.1~10)의 수치를 **보여 주기만** 한다.
 * `sentinelApply`·`draftToRaw`는 `pick.passives`를 읽지 않으므로 엔진 합산에는 들어가지 않는다.
 *
 * 2026-12-17 유저 지시: 센티넬 패시브 슬롯은 등급(`wfdb.json` `slots`)과 무관하게 전 등급 4칸 고정.
 */
export default function SentinelPanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const pick = draft.sentinelPick;
  const focus = pick?.id ? SENTINEL_BY_ID.get(pick.id) ?? null : null;
  const skillLv = pick ? sentinelSkillLevel(pick.level) : 1;
  const apply = sentinelApply(pick);
  const passives = pick?.passives ?? [];
  const slots = PASSIVE_SLOTS;

  const write = (next: SentinelPassivePick[]) => {
    if (!pick?.id) return;
    onDraft({ ...draft, sentinelPick: { id: pick.id, level: pick.level, passives: next } });
  };

  const choose = (id: number | null) => {
    if (!id) {
      onDraft({ ...draft, sentinelPick: null, sentinel: "none" });
      return;
    }
    onDraft({ ...draft, sentinel: engineKeyOfSentinel(id), sentinelPick: { id, level: pick?.level ?? 150 } });
  };

  const setPassive = (idx: number, patch: Partial<SentinelPassivePick>) => {
    write(passives.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const addPassive = () => {
    if (passives.length >= slots) return;
    /* 기본값: 크리티컬률 · 파랑 · Lv.1 */
    write([...passives, { grp: 11, grade: "Blue", level: 1 }]);
  };

  const delPassive = (idx: number) => {
    write(passives.filter((_, i) => i !== idx));
  };

  return (
    <div>
      <div className="fld-label" style={{ marginBottom: 6 }}>
        ① 센티넬 <span className="unit">21종 · 종류·레벨·패시브</span>
      </div>

      <select
        className="fld-input"
        value={String(pick?.id ?? "")}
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

      {focus && pick?.id && (
        <div style={{ marginTop: 13 }}>
          <div className="fld-label" style={{ marginBottom: 6 }}>
            패시브 스킬{" "}
            <span className="unit">
              슬롯 {passives.length}/{slots} · 파랑/보라/주황 · Lv.1~10 · 스탯총람 포함(계산 미반영)
            </span>
          </div>

          <div className="passlist">
            {passives.map((pp, idx) => {
              const fam = pp.grp === null ? null : SENTINEL_PASSIVE_BY_GRP.get(pp.grp);
              const ko = fam ? KO_SENTINEL_PASSIVE_NAME[fam.name] ?? fam.name : "—";
              return (
                <div key={idx} className="passrow">
                  <select
                    className="fld-input"
                    value={pp.grp === null ? "" : String(pp.grp)}
                    onChange={(e) => setPassive(idx, { grp: e.target.value === "" ? null : Number(e.target.value) })}
                    aria-label={`센티넬 패시브 ${idx + 1} 계열`}
                  >
                    <option value="">계열 미확인</option>
                    {WF.sentinelPassives?.map((x) => (
                      <option key={x.grp} value={x.grp}>
                        {KO_SENTINEL_PASSIVE_NAME[x.name] ?? x.name}
                        {x.name !== (KO_SENTINEL_PASSIVE_NAME[x.name] ?? x.name) ? ` (${x.name})` : ""}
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
                      {ko} {sentinelPassiveText(fam, pp.grade, pp.level)}
                    </span>
                  )}
                  {!fam && <span className="passval">계열 미확인 · 등급·레벨만 입력됨</span>}
                </div>
              );
            })}
            {passives.length < slots && (
              <button type="button" className="btn ghost" style={{ width: "100%", marginTop: 5 }} onClick={addPassive}>
                + 패시브 칸 추가 ({passives.length}/{slots})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
