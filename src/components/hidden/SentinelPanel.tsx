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
import { FIELD_MAP, type FieldKey } from "@/lib/fields";
import {
  SENTINEL_PASSIVE_UNMAPPED,
  applySentinelPassiveEdit,
  revertSentinelDelta,
  sentinelAppliedDelta,
  setSentinelLink,
} from "@/lib/sentinel-link";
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
 *
 * 2026-12-18 유저 지시: 패시브 수치는 초기 스탯(속성 총람)에 이미 포함돼 있다. 그래서 여기서
 * 바꾼 경우에만 기준점 대비 차이(Δ)를 01/02 스탯 필드에 연동한다(`[변경분 스탯 연동]` 토글,
 * 기본 ON). 오인식 수정은 '연동 끄기 → 실제 패시브 입력 → 연동 다시 켜기(새 기준점)'.
 */
export default function SentinelPanel({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const pick = draft.sentinelPick;
  const focus = pick?.id ? SENTINEL_BY_ID.get(pick.id) ?? null : null;
  const skillLv = pick ? sentinelSkillLevel(pick.level) : 1;
  const apply = sentinelApply(pick);
  const passives = pick?.passives ?? [];
  const slots = PASSIVE_SLOTS;
  const linkOn = draft.sentinelLink !== false;
  const deltaEntries = Object.entries(sentinelAppliedDelta(draft)) as [FieldKey, number][];
  const hasUnmapped = passives.some((p) => p.grp !== null && SENTINEL_PASSIVE_UNMAPPED[p.grp] !== undefined);

  /* 패시브 변경 = 연동 ON이면 기준점 대비 Δ만 스탯에 동기화 (OFF면 패시브 칸만) */
  const write = (next: SentinelPassivePick[]) => {
    if (!pick?.id) return;
    onDraft(applySentinelPassiveEdit(draft, next));
  };

  const choose = (id: number | null) => {
    /* 센티넬을 바꾸면 이전 센티넬의 Δ·기준점은 무효 — 스탯을 되돌리고 비운다 */
    const cleared = revertSentinelDelta(draft);
    delete cleared.baselineSentinelPassives;
    delete cleared.sentinelFieldBase;
    if (!id) {
      onDraft({ ...cleared, sentinelPick: null, sentinel: "none" });
      return;
    }
    onDraft({ ...cleared, sentinel: engineKeyOfSentinel(id), sentinelPick: { id, level: pick?.level ?? 150 } });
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
            패시브 스킬 <span className="unit">슬롯 {passives.length}/{slots} · 파랑/보라/주황 · Lv.1~10</span>
          </div>

          {/* 센티넬 패시브 [변경분 스탯 연동] — 초기 스탯에 포함된 값, 바꾼 차이(Δ)만 반영 (2026-12-18) */}
          <div className="sentlink">
            <label className="sentlink-toggle">
              <input
                type="checkbox"
                checked={linkOn}
                onChange={(e) => onDraft(setSentinelLink(draft, e.target.checked))}
                aria-label="변경분 스탯 연동"
              />
              <b>변경분 스탯 연동</b>
            </label>
            <p className="sentlink-note">
              초기 스탯에 포함된 값입니다. 여기서 바꾸면 기존 대비 차이(Δ)만 스탯에 반영됩니다.
            </p>
            <p className="sentlink-note">
              오인식 수정: 연동 끄기 → 실제 패시브 입력 → 연동 다시 켜기(새 기준점) 후 비교하세요.
            </p>
            {linkOn && deltaEntries.length > 0 && (
              <p className="sentlink-delta">
                스탯 반영 Δ:{" "}
                {deltaEntries
                  .map(([k, v]) => `${FIELD_MAP[k]?.label ?? k} ${v > 0 ? "+" : ""}${v}%p`)
                  .join(" · ")}
              </p>
            )}
            {linkOn && deltaEntries.length === 0 && (
              <p className="sentlink-delta off">기준점과 같음 (Δ 0) — 스탯 변화 없음</p>
            )}
            {!linkOn && (
              <p className="sentlink-delta off">연동 꺼짐 — 패시브를 고쳐도 스탯은 변하지 않습니다</p>
            )}
            {hasUnmapped && (
              <p className="sentlink-note">
                공격력·최대 HP는 센티넬 자체 스탯이라 스탯창에 반영되지 않습니다.
              </p>
            )}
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
