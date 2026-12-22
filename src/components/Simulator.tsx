"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ImageDrop from "./ImageDrop";
import HiddenVars from "./HiddenVars";
import StatGrid from "./StatGrid";
import ResultView from "./ResultView";
import FeedbackModal, { type FeedbackSnapshot } from "./FeedbackModal";
import Mark from "./Mark";
import { matchup, whatIfs } from "@/lib/sim-engine";
import { SHEET_KEYS, VIEW_KEYS, WINDOW_KEYS, type FieldKey } from "@/lib/fields";
import {
  draftToRaw,
  emptyDronePick,
  emptyDraft,
  isReady,
  loadMyDraft,
  saveMyDraft,
  type Draft,
} from "@/lib/draft";
import { missingWindowKeys, visionSummary, type ParsedSide, type ParseSuccess } from "@/lib/parse-types";
import { applyHidden, applySlotAtkTypes } from "@/lib/hidden-apply";
import { revertSentinelDelta } from "@/lib/sentinel-link";

type Step = 1 | 2 | 3 | 4;
type Tab = "me" | "enemy";

const STEPS: { n: Step; name: string }[] = [
  { n: 1, name: "내 스탯" },
  { n: 2, name: "상대 스탯" },
  { n: 3, name: "숨은 변수" },
  { n: 4, name: "결과" },
];

function mergeParsed(base: Draft, side: ParsedSide): { draft: Draft; notes: string[] } {
  /* 새 스샷·영상 = 인게임 실제 스탯으로 덮어쓰는 것 — 이전에 가산돼 있던 센티넬 Δ를 먼저 원래 값으로 되돌린다 */
  const reverted = revertSentinelDelta(base);
  const next: Draft = { ...reverted, fields: { ...reverted.fields } };
  for (const k of SHEET_KEYS) {
    const v = side[k];
    if (v !== null && v !== undefined) next.fields[k] = String(v);
  }
  /* 인게임 창의 참고 행(PvP 미반영) — 채우기만 하고 엔진에는 넣지 않는다 */
  for (const k of VIEW_KEYS) {
    const v = side.view?.[k];
    if (v !== null && v !== undefined) next.fields[k] = String(v);
  }
  if (side.name) next.name = side.name;
  if (side.atkType === "phys" || side.atkType === "energy") next.atkType = side.atkType;
  /* 슬롯별 속성 — 값이 있으면 반영, null 이면 슬롯 필드를 지워 전체 atkType 을 따르게 한다 */
  const withSlots = applySlotAtkTypes(next, side);
  if (side.sentinel && side.sentinel !== "other") withSlots.sentinel = side.sentinel;
  /* applyHidden 이 5세트 자동 판독(set5 true/false)도 반영한다 — null/undefined 면 수동 설정 유지 */
  const res = applyHidden(withSlots, side);
  const out: Draft = { ...res.draft };
  /* 새 판독의 스탯은 실제 값 — 현재 패시브 4칸을 새 기준점(0점)으로 다시 잡는다(연동 ON · Δ=0) */
  if (out.sentinelPick?.id) {
    out.sentinelLink = true;
    out.baselineSentinelPassives = (out.sentinelPick.passives ?? []).map((p) => ({ ...p }));
    delete out.sentinelFieldBase;
  }
  return { draft: out, notes: res.notes };
}

export default function Simulator() {
  const [step, setStep] = useState<Step>(1);
  const [hiddenTab, setHiddenTab] = useState<Tab>("enemy");
  const [me, setMe] = useState<Draft>(() => emptyDraft(""));
  const [enemy, setEnemy] = useState<Draft>(() => emptyDraft("상대"));
  const [missing, setMissing] = useState<{ me: FieldKey[]; enemy: FieldKey[] }>({ me: [], enemy: [] });
  const [hiddenNotes, setHiddenNotes] = useState<{ me: string[]; enemy: string[] }>({ me: [], enemy: [] });
  /* 2026-12-22 F5: 응답 meta.vision·sentinelVision 픽셀 보정 결과 — 03 숨은 변수 노트에 한 줄로 보여 준다 */
  const [visionNotes, setVisionNotes] = useState<{ me: string; enemy: string }>({ me: "", enemy: "" });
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

  /* ── 첫 방문·새로고침: 저장된 내 스탯은 불러오되, 활성 탭은 항상 01 내 스탯으로 시작(2026-12-22 유저 지시) ── */
  useEffect(() => {
    const saved = loadMyDraft();
    if (saved) setMe(saved);
    setStep(1);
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
    /* 판독 누락은 PvP 영향 여부와 무관하게 창 67행 전부를 같은 노란 박스로 표시한다 */
    const miss = missingWindowKeys(side);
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
    /* 방금 판독한 쪽을 03 숨은 변수의 기본 탭으로 — 내 스탯을 올렸는데 빈 '상대' 탭이 먼저 보여 누락으로 오해하지 않게 */
    setHiddenTab(target);
    /* 픽셀 보정 요약(드론 줄·기, 센티넬 줄·칸) — 모델 원값이 그대로 왔는지 사후 추적 가능 */
    const vs = visionSummary(res.meta);
    setVisionNotes((prev) => (target === "me" ? { ...prev, me: vs } : { ...prev, enemy: vs }));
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
              내 ‘속성 정보’ 스샷 2~3장 또는 비교 동영상 1개를 올리면 인게임 ‘속성 정보’ 창의 {WINDOW_KEYS.length}행을
              같은 순서 그대로 채웁니다(1:1). 기혼·센티넬·드론 화면이 함께 있으면 그 이름·레벨도 ③ 숨은 변수에
              채워집니다. 동영상은 원본을 보내지 않고 브라우저에서 화면을 고르게 훑어 장면만 뽑아 읽습니다. 한 번만
              채우면 그 값은 이 기기에 저장되어 다음에도 남습니다.
            </p>
            <ImageDrop
              target="me"
              title="내 스탯 스샷·영상 올리기"
              sub="스샷 2~3장 또는 비교 동영상 1개 · 스크롤 화면도 합쳐서 읽습니다"
              onParsed={handleParsed}
              aiConfigured={aiConfigured}
            />
          </section>

          <section className="panel" id="manual-entry-me">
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
              상대 스탯 스샷 2~3장 또는 비교 동영상 1개를 고르세요. 인게임 ‘속성 정보’ 창의 {WINDOW_KEYS.length}행을 같은
              순서 그대로 읽어 채우고, 판독에서 빠진 항목은 PvP 영향 여부와 무관하게 노란 박스로 표시합니다. 기혼·센티넬·드론
              화면도 함께 올리면 ③ 숨은 변수까지 채워집니다. 동영상(MP4·MOV·WebM)은 스크롤 화면을 놓치지 않게 영상 전체에서
              최대 26장을 골라 자동 추출합니다.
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
                스샷에 없던 <b>{missing.enemy.length}개</b> 항목이 노란 박스입니다. 비워 둔 항목은 PvP 계산 항목이면 엔진 기본값으로
                계산하고, ③ 숨은 변수에서 센티넬·기혼·구사일생을 채우면 정확도가 올라갑니다.
              </div>
            )}
          </section>

          <section className="panel" id="manual-entry-enemy">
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
            <span className="note">수기 수정</span>
          </div>
          <p className="lead" style={{ marginBottom: 10 }}>
            스샷·영상에서 자동으로 채워진 값입니다. 잘못 들어갔거나 빠진 것만 여기서 고치세요.
          </p>
          {(hiddenNotes.me.length > 0 || hiddenNotes.enemy.length > 0) && (
            <div className="alert warn" style={{ marginBottom: 8 }}>
              자동 판독에서 이름을 못 맞춘 항목: {[...hiddenNotes.me, ...hiddenNotes.enemy].join(" · ")} — 아래에서 직접
              골라 주세요.
            </div>
          )}
          {(visionNotes.me || visionNotes.enemy) && (
            <div className="mini" style={{ marginBottom: 8 }}>
              {visionNotes.me && <div>내 쪽 {visionNotes.me}</div>}
              {visionNotes.enemy && <div>상대 {visionNotes.enemy}</div>}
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
            side={hiddenTab}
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
        <p>엔진 v2026.12.22.2 (v7.10 — 힐 1포인트 하한 통일 · 규격의 별 피해증가 타임라인 창 · 연소 스택 기준 정정 · 드론/연소 계수 분리) · 상수는 실전 로그 역산값(오차 ±10%p)</p>
      </footer>

      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} snapshot={snapshot} />
    </div>
  );
}
