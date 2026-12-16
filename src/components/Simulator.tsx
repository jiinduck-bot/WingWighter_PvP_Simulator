"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ImageDrop from "./ImageDrop";
import HiddenVars from "./HiddenVars";
import StatGrid from "./StatGrid";
import ResultView from "./ResultView";
import FeedbackModal, { type FeedbackSnapshot } from "./FeedbackModal";
import Mark from "./Mark";
import { matchup, whatIfs } from "@/lib/sim-engine";
import { SHEET_KEYS, type FieldKey } from "@/lib/fields";
import {
  draftToRaw,
  emptyDronePick,
  emptyDraft,
  isReady,
  loadMyDraft,
  saveMyDraft,
  type Draft,
} from "@/lib/draft";
import type { ParsedSide, ParseSuccess } from "@/lib/parse-types";
import { matchDrone, matchPassive, matchSentinel, matchSentinelPassive, matchSpirit } from "@/lib/wf-match";
import { engineKeyOfSentinel, type SentinelPassivePick, type SpiritPick } from "@/lib/wf-engine-link";

/** 스샷·영상에서 함께 읽힌 기혼·센티넬·드론을 숨은 변수에 채운다 */
function applyHidden(base: Draft, side: ParsedSide): { draft: Draft; notes: string[] } {
  const h = side.hidden;
  const notes: string[] = [];
  if (!h) return { draft: base, notes };

  const draft: Draft = { ...base, fields: { ...base.fields } };

  if (h.spirits.length > 0) {
    const picks: SpiritPick[] = [];
    for (const s of h.spirits) {
      const id = matchSpirit(s.label);
      if (!id) {
        notes.push(`기혼 '${s.label}' — 공식 목록에 없는 이름`);
        continue;
      }
      picks.push({ id, level: s.level ?? 0 });
    }
    if (picks.length > 0) draft.spiritPicks = picks;
  }

  if (h.sentinelLabel) {
    const id = matchSentinel(h.sentinelLabel);
    if (id) {
      const passives: SentinelPassivePick[] = [];
      for (const p of h.sentinelPassives ?? []) {
        const grp = matchSentinelPassive(p.label);
        if (!grp) {
          notes.push(`센티넬 패시브 '${p.label}' — 공식 목록에 없는 이름`);
          continue;
        }
        if (!p.grade || p.grade === "Green" || !p.level) {
          notes.push(
            `센티넬 패시브 '${p.label}' ${p.grade && p.grade !== "Green" ? "레벨" : "등급"} 미확인 — 직접 골라 주세요`,
          );
          continue;
        }
        passives.push({ grp, grade: p.grade, level: p.level });
      }
      draft.sentinelPick = { id, level: h.sentinelLevel ?? 150, passives };
      draft.sentinel = engineKeyOfSentinel(id);
    } else {
      notes.push(`센티넬 '${h.sentinelLabel}' — 공식 목록에 없는 이름`);
    }
  }

  if (h.drones.length > 0) {
    const picks = [emptyDronePick(), emptyDronePick(), emptyDronePick()];
    h.drones.slice(0, 3).forEach((d, i) => {
      const id = matchDrone(d.label);
      if (!id) {
        notes.push(`드론 '${d.label}' — 공식 목록에 없는 이름`);
        return;
      }
      for (const p of d.passives) {
        if (!p.grade) notes.push(`'${d.label}' 패시브 '${p.label}' 등급 미확인 — 등급을 골라 주세요`);
      }
      const passives = d.passives
        .map((p) => {
          const cat = matchPassive(p.label);
          return cat && p.grade && p.level ? { cat, grade: p.grade, level: p.level } : null;
        })
        .filter((x): x is { cat: number; grade: "Green" | "Blue" | "Purple" | "Orange"; level: number } => Boolean(x));
      picks[i] = {
        id,
        activeLv: d.activeLv ?? 1,
        passives,
        level: d.level ?? 1,
        star: d.star ?? 1,
        shownAtk: d.atk,
        shownHp: d.hp,
      };
    });
    draft.dronePicks = picks;
    if (h.droneTotals?.atk) draft.fields.droneAtkTotal = String(h.droneTotals.atk);
    if (h.droneTotals?.hp) draft.fields.droneHpTotal = String(h.droneTotals.hp);
  }

  return { draft, notes };
}

type Step = 1 | 2 | 3 | 4;
type Tab = "me" | "enemy";

const STEPS: { n: Step; name: string }[] = [
  { n: 1, name: "내 스탯" },
  { n: 2, name: "상대 스탯" },
  { n: 3, name: "숨은 변수" },
  { n: 4, name: "결과" },
];

function mergeParsed(base: Draft, side: ParsedSide): { draft: Draft; notes: string[] } {
  const next: Draft = { ...base, fields: { ...base.fields } };
  for (const k of SHEET_KEYS) {
    const v = side[k];
    if (v !== null && v !== undefined) next.fields[k] = String(v);
  }
  if (side.name) next.name = side.name;
  if (side.atkType === "phys" || side.atkType === "energy") next.atkType = side.atkType;
  if (side.sentinel && side.sentinel !== "other") next.sentinel = side.sentinel;
  return applyHidden(next, side);
}

export default function Simulator() {
  const [step, setStep] = useState<Step>(1);
  const [hiddenTab, setHiddenTab] = useState<Tab>("enemy");
  const [me, setMe] = useState<Draft>(() => emptyDraft(""));
  const [enemy, setEnemy] = useState<Draft>(() => emptyDraft("상대"));
  const [missing, setMissing] = useState<{ me: FieldKey[]; enemy: FieldKey[] }>({ me: [], enemy: [] });
  const [hiddenNotes, setHiddenNotes] = useState<{ me: string[]; enemy: string[] }>({ me: [], enemy: [] });
  /* 판독 콜백이 최신 초안을 보도록 ref 로 따라잡는다 */
  const meRef = useRef(me);
  const enemyRef = useRef(enemy);
  useEffect(() => {
    meRef.current = me;
  }, [me]);
  useEffect(() => {
    enemyRef.current = enemy;
  }, [enemy]);
  const [hydrated, setHydrated] = useState(false);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  /* ── 첫 방문: 저장된 내 스탯이 있으면 ②부터 ── */
  useEffect(() => {
    const saved = loadMyDraft();
    if (saved) {
      setMe(saved);
      setStep(2);
    }
    setHydrated(true);
    fetch("/api/parse-stats")
      .then((r) => r.json())
      .then((j: { configured?: boolean }) => setAiConfigured(Boolean(j.configured)))
      .catch(() => setAiConfigured(null));
  }, []);

  /* ── 내 스탯은 이 기기에 저장 ── */
  useEffect(() => {
    if (!hydrated) return;
    saveMyDraft(me);
    if (isReady(me)) setJustSaved(true);
  }, [me, hydrated]);

  const meRaw = useMemo(() => draftToRaw(me), [me]);
  const enemyRaw = useMemo(() => draftToRaw(enemy), [enemy]);
  const readyMe = isReady(me);
  const readyEnemy = isReady(enemy);

  const m = useMemo(() => {
    if (!readyMe || !readyEnemy) return null;
    return matchup(meRaw, enemyRaw);
  }, [readyMe, readyEnemy, meRaw, enemyRaw]);

  const rx = useMemo(() => (m && m.valid ? whatIfs(m) : null), [m]);

  const goStep = useCallback((n: Step) => {
    setStep(n);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleParsed = useCallback((res: ParseSuccess, target: "me" | "enemy") => {
    const side = target === "me" ? res.stats.self ?? res.stats.enemy : res.stats.enemy ?? res.stats.self;
    if (!side) return;
    const miss = SHEET_KEYS.filter((k) => side[k] === null);
    const merged = mergeParsed(target === "me" ? meRef.current : enemyRef.current, side);
    if (target === "me") {
      setMe(merged.draft);
      setMissing((prev) => ({ ...prev, me: miss }));
      setHiddenNotes((prev) => ({ ...prev, me: merged.notes }));
    } else {
      setEnemy(merged.draft);
      setMissing((prev) => ({ ...prev, enemy: miss }));
      setHiddenNotes((prev) => ({ ...prev, enemy: merged.notes }));
    }
  }, []);

  const snapshot: FeedbackSnapshot = m
    ? {
        winRate: m.winRate,
        ceiling: m.ceiling,
        myName: me.name || "나",
        enemyName: enemy.name || "상대",
        myCp: m.A.cp,
        enemyCp: m.B.cp,
        mySentinel: me.sentinel,
        enemySentinel: enemy.sentinel,
        myCd: m.A.cd,
        enemyCd: m.B.cd,
      }
    : {};

  const canNext = step === 1 ? readyMe : step === 2 ? readyEnemy : true;

  return (
    <div className="wrap">
      <header className="hud">
        <div className="brand">
          <Mark className="brand-mark" />
          <div style={{ minWidth: 0 }}>
            <h1>
              빨뚜 <em>PvP 시뮬레이터</em>
              <span className="by">by 빨뚜</span>
            </h1>
            <p>윙파이터 40초 전투 예측 · 스샷·비교 영상 자동 입력 · 실측 보정</p>
          </div>
        </div>
      </header>

      <nav className="stepbar" aria-label="단계">
        {STEPS.map((s) => (
          <button
            key={s.n}
            type="button"
            className={`stepbtn${step === s.n ? " on" : ""}${step > s.n ? " done" : ""}`}
            onClick={() => goStep(s.n)}
            aria-current={step === s.n ? "step" : undefined}
          >
            <b>{`0${s.n}`}</b>
            <span>{s.name}</span>
          </button>
        ))}
      </nav>

      {/* ── ① 내 스탯 ───────────────────────────── */}
      {step === 1 && (
        <>
          <section className="panel">
            <div className="panel-head">
              <h2>
                <i>01</i> 내 스탯
              </h2>
              <span className="note">이 기기에 저장</span>
            </div>
            <p className="lead">
              내 ‘속성 정보’ 스샷 2~3장 또는 비교 동영상 1개를 올리면 스탯 33개 항목을 자동으로 채웁니다(무기 공격력·공속·반사 강화 포함). 기혼·센티넬·드론 화면이 함께 있으면 그 이름·레벨도 ③ 숨은 변수에 채워집니다. 동영상은 원본을 보내지 않고 브라우저에서 화면을 고르게 훑어 장면만 뽑아 읽습니다. 한 번만 채우면 다음부터는 ②부터 시작해요.
            </p>
            <ImageDrop
              target="me"
              title="내 스탯 스샷·영상 올리기"
              sub="스샷 2~3장 또는 비교 동영상 1개 · 스크롤 화면도 합쳐서 읽습니다"
              onParsed={handleParsed}
              aiConfigured={aiConfigured}
            />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>
                <i>✎</i> 직접 입력
              </h2>
              <span className="note">{justSaved ? "자동 저장됨" : "입력하면 자동 저장"}</span>
            </div>
            <StatGrid draft={me} onDraft={setMe} side="me" missing={missing.me} />
          </section>
        </>
      )}

      {/* ── ② 상대 스탯 ─────────────────────────── */}
      {step === 2 && (
        <>
          <section className="panel">
            <div className="panel-head">
              <h2>
                <i>02</i> 상대 스탯
              </h2>
              <span className="note">AI 자동 판독</span>
            </div>
            <p className="lead">
              상대 스탯 스샷 2~3장 또는 비교 동영상 1개를 고르세요. 33개 항목을 읽어 채우고, 스샷에 없던 항목은 점선으로 표시합니다. 기혼·센티넬·드론 화면도 함께 올리면 ③ 숨은 변수까지 채워집니다. 동영상(MP4·MOV·WebM)은 스크롤 화면을 놓치지 않게 영상 전체에서 최대 12장을 골라 자동 추출합니다.
            </p>
            <ImageDrop
              target="enemy"
              title="상대 스탯 스샷·영상 올리기"
              sub="속성 비교 · 속성 정보 · 전투 기록 / 스샷 또는 비교 동영상"
              onParsed={handleParsed}
              aiConfigured={aiConfigured}
            />
            {missing.enemy.length > 0 && (
              <div className="alert warn">
                스샷에 없던 <b>{missing.enemy.length}개</b> 항목이 점선입니다. 비워 두면 엔진 기본값으로 계산하고, ③ 숨은
                변수에서 센티넬·기혼·구사일생을 채우면 정확도가 올라갑니다.
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>
                <i>✎</i> 확인 · 수정
              </h2>
              <span className="note">{enemy.name || "상대"}</span>
            </div>
            <StatGrid draft={enemy} onDraft={setEnemy} side="enemy" missing={missing.enemy} />
          </section>
        </>
      )}

      {/* ── ③ 숨은 변수 ─────────────────────────── */}
      {step === 3 && (
        <section className="panel">
          <div className="panel-head">
            <h2>
              <i>03</i> 숨은 변수
            </h2>
            <span className="note">기혼 45 · 드론 27 · 센티넬 21</span>
          </div>
          <p className="lead" style={{ marginBottom: 10 }}>
            스탯 화면에 없는 값입니다. 게임 설정에서 디코딩한 공식 데이터(wingfighter.uy.sg)를 그대로 실었습니다.
            센티넬은 고르면 그 센티넬의 액티브·패시브가 공개 데이터 값으로 바로 적용되고, 드론은 등급·레벨·성급만
            고르면 개별 공격/HP 와 3기 합산(표시 드론 DPS)이 계산됩니다. 스샷·영상에 이 화면들이 함께 있으면
            자동으로 채워집니다.
          </p>
          {(hiddenNotes.me.length > 0 || hiddenNotes.enemy.length > 0) && (
            <div className="alert warn" style={{ marginBottom: 8 }}>
              자동 판독에서 이름을 못 맞춘 항목: {[...hiddenNotes.me, ...hiddenNotes.enemy].join(" · ")} — 아래에서 직접
              골라 주세요.
            </div>
          )}
          <div className="tabs">
            <button type="button" className={`tab${hiddenTab === "me" ? " on" : ""}`} onClick={() => setHiddenTab("me")}>
              {me.name || "내 쪽"}
            </button>
            <button
              type="button"
              className={`tab${hiddenTab === "enemy" ? " on" : ""}`}
              onClick={() => setHiddenTab("enemy")}
            >
              {enemy.name || "상대"}
            </button>
          </div>
          <HiddenVars
            draft={hiddenTab === "me" ? me : enemy}
            onDraft={hiddenTab === "me" ? setMe : setEnemy}
          />
        </section>
      )}

      {/* ── ④ 결과 ──────────────────────────────── */}
      {step === 4 &&
        (m && rx && m.valid ? (
          <ResultView
            m={m}
            rx={rx}
            onFeedback={() => setFeedbackOpen(true)}
            onEditMe={() => goStep(1)}
            onEditEnemy={() => goStep(2)}
          />
        ) : (
          <section className="panel">
            <div className="panel-head">
              <h2>
                <i>04</i> 결과
              </h2>
              <span className="note">입력 대기</span>
            </div>
            <p className="lead">
              계산하려면 양쪽의 <b>전투력</b>과 <b>최대 HP</b>가 필요합니다.
              {!readyMe && " · 내 스탯이 비어 있어요."}
              {!readyEnemy && " · 상대 스탯이 비어 있어요."}
            </p>
            <div className="row">
              <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={() => goStep(1)}>
                ① 내 스탯
              </button>
              <button type="button" className="btn primary" style={{ flex: 1 }} onClick={() => goStep(2)}>
                ② 상대 스탯
              </button>
            </div>
          </section>
        ))}

      {/* ── 하단 액션 ───────────────────────────── */}
      <div className="actionbar">
        {step > 1 && (
          <button type="button" className="btn ghost" onClick={() => goStep((step - 1) as Step)}>
            이전
          </button>
        )}
        {step < 4 ? (
          <button
            type="button"
            className="btn primary next"
            onClick={() => goStep((step + 1) as Step)}
            disabled={!canNext}
          >
            {step === 1 ? "다음: 상대 스탯" : step === 2 ? "다음: 숨은 변수" : "결과 보기"}
          </button>
        ) : m && rx ? (
          <button type="button" className="btn primary next" onClick={() => setFeedbackOpen(true)}>
            실전 결과 제보하기
          </button>
        ) : (
          <button type="button" className="btn primary next" onClick={() => goStep(!readyMe ? 1 : 2)}>
            {!readyMe ? "① 내 스탯 입력" : "② 상대 스탯 입력"}
          </button>
        )}
      </div>

      <footer className="foot">
        <p className="sign">
          Made by <b>빨뚜</b> · 비공식 팬 툴 (Unofficial Fan Tool)
        </p>
        <p>
          게임사와 무관한 비공식 팬 도구입니다. 공식 이미지·아이콘·데이터 파일을 쓰지 않았고 모든 도형은 직접 그린
          SVG입니다.
        </p>
        <p>엔진 v2026.12.16.2 (검증공식 반영 · D=2,000 · 피감창 역수합산 · 크리 확정식) · 상수는 실전 로그 역산값(오차 ±10%p)</p>
      </footer>

      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} snapshot={snapshot} />
    </div>
  );
}
