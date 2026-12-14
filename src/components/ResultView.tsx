"use client";

import { useState } from "react";
import Gauge from "./Gauge";
import HpChart from "./HpChart";
import { fmtM, fmtPct, fmtSec, fmtSigned } from "@/lib/format";
import type { Matchup, WhatIfResult } from "@/lib/sim-engine";

interface Props {
  m: Matchup;
  rx: WhatIfResult;
  onFeedback: () => void;
  onEditMe: () => void;
  onEditEnemy: () => void;
}

function toneOf(winRate: number): { key: "good" | "mid" | "bad"; label: string; color: string } {
  if (winRate >= 0.6) return { key: "good", label: "우세", color: "#4fe08a" };
  if (winRate >= 0.4) return { key: "mid", label: "백중세", color: "#ffb64d" };
  return { key: "bad", label: "열세", color: "#ff6b78" };
}

/** 채널 분해 — 무기 · 드론 · 연소 · 센티넬 자체딜 (v4) */
function chanText(ch: { w: number; d: number; b: number; s: number }): string {
  const parts = `무기 ${fmtM(ch.w)} · 드론 ${fmtM(ch.d)} · 연소 ${fmtM(ch.b)}`;
  return ch.s > 0 ? `${parts} · 센티넬 ${fmtM(ch.s)}` : parts;
}

export default function ResultView({ m, rx, onFeedback, onEditMe, onEditEnemy }: Props) {
  const [view, setView] = useState("none");
  const branch = m.branches.find((b) => b.id === view) ?? m.base;
  const tone = toneOf(m.winRate);

  const meName = m.A.name || "나";
  const enemyName = m.B.name || "상대";
  const top3 = rx.rows.slice(0, 3);
  const rest = rx.rows.slice(3);
  const tied = Math.abs(rx.rows[0].delta - rx.rows[2].delta) < 1e-9;

  return (
    <>
      {/* ── 승률 ─────────────────────────────── */}
      <section className="panel">
        <div className="panel-head">
          <h2>
            <i>04</i> 40초 승률
          </h2>
          <span className="note">실측 보정 엔진</span>
        </div>

        <div className="hero">
          <div className="hero-g">
            <Gauge value={m.winRate} valid={m.valid} tone={tone.key} />
            <div className="hero-num">
              <b style={{ color: tone.color }}>{fmtPct(m.winRate)}</b>
              <span>%</span>
            </div>
            <div className="hero-cap">Win rate</div>
          </div>
          <div className="hero-t">
            <div className={`verdict ${m.winRate >= 0.6 ? "v-good" : m.winRate >= 0.4 ? "v-mid" : "v-bad"}`}>{tone.label}</div>
            <p>40초 안에 {enemyName} 님 격추 확률</p>
            <p className="meta">
              상한 {fmtPct(m.ceiling)}% · 상대 구사일생 미발동 {fmtPct(1 - m.B.cd)}%
            </p>
          </div>

          <div className="kpis">
            <div className="kpi a">
              <b>{fmtM(m.base.dealA)}</b>
              <small>총 딜 · {meName}</small>
            </div>
            <div className="kpi a">
              <b>{fmtM(m.base.healA)}</b>
              <small>총 치료 · {meName}</small>
            </div>
            <div className="kpi b">
              <b>{fmtM(m.base.dealB)}</b>
              <small>총 딜 · {enemyName}</small>
            </div>
            <div className="kpi b">
              <b>{fmtM(m.base.healB)}</b>
              <small>총 치료 · {enemyName}</small>
            </div>
            <div className="kpi">
              <b>{fmtSec(m.base.deadB)}</b>
              <small>상대 격추 시각</small>
            </div>
            <div className="kpi">
              <b>{fmtSec(m.base.deadA)}</b>
              <small>내 격추 시각</small>
            </div>
          </div>

          <div className="chans">
            <div className="chrow">
              <i className="a" />
              <b>{meName}</b>
              <span>{chanText(m.base.chA)}</span>
            </div>
            <div className="chrow">
              <i className="b" />
              <b>{enemyName}</b>
              <span>{chanText(m.base.chB)}</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── HP 곡선 ──────────────────────────── */}
      <section className="panel">
        <div className="panel-head">
          <h2>
            <i>40s</i> HP 커브
          </h2>
          <span className="note">
            {branch.label} · {fmtPct(branch.p)}% · {branch.win ? "승" : "패"}
          </span>
        </div>

        <div className="chips wrap" role="group" aria-label="구사일생 분기">
          {m.branches.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`chip${b.id === branch.id ? " on" : ""}`}
              onClick={() => setView(b.id)}
              aria-pressed={b.id === branch.id}
            >
              {b.label} <span style={{ opacity: 0.6 }}>{fmtPct(b.p)}%</span>
            </button>
          ))}
        </div>

        <HpChart branch={branch} meName={meName} enemyName={enemyName} />

        <div className="legend">
          <span>
            <i style={{ background: "#ffb64d" }} />
            {meName}
          </span>
          <span>
            <i style={{ background: "#5fd9ff" }} />
            {enemyName}
          </span>
          <span>40.0초 룰 · 이후 생존 시 수비자(오른쪽) 승</span>
        </div>

        <div className="alert" style={{ marginTop: 9 }}>
          <b>{branch.label}</b> 분기 — {branch.deadB !== null ? `${enemyName} 격추 ${fmtSec(branch.deadB)}` : "상대 생존"}
          {branch.deadA !== null ? ` · ${meName} 격추 ${fmtSec(branch.deadA)}` : ""} · 40초 잔여 {meName}{" "}
          {branch.endA.toFixed(1)}% / {enemyName} {branch.endB.toFixed(1)}%
        </div>
      </section>

      {/* ── 4분기 ────────────────────────────── */}
      <section className="panel">
        <div className="panel-head">
          <h2>
            <i>CD</i> 구사일생 4분기
          </h2>
          <span className="note">총 승률 {fmtPct(m.winRate)}%</span>
        </div>

        {m.branches.map((b) => {
          let when: string;
          if (b.win) when = `${enemyName} 격추 ${fmtSec(b.deadB)}`;
          else if (b.deadA !== null) when = `${meName} 사망 ${fmtSec(b.deadA)}`;
          else when = "40초 양쪽 생존";

          let gap = "";
          if (!b.win && b.deadA !== null && b.killTime !== null) {
            const gapS = b.killTime - b.deadA;
            if (gapS > 0 && gapS <= 8) gap = `상대 격추까지 ${gapS.toFixed(1)}초 부족`;
          }

          return (
            <div key={b.id} className={`branch ${b.win ? "w" : "l"}`}>
              <div className="bl">
                <b>{b.label}</b>
                <span>{fmtPct(b.p)}%</span>
              </div>
              <div className="when">
                <span className={`tag ${b.win ? "w" : "l"}`}>{b.win ? "승" : "패"}</span>
              </div>
              <div className="bar">
                <i style={{ width: `${Math.max(0, Math.min(100, b.p * 100))}%` }} />
              </div>
              <div className="when2">{when}</div>
              {gap && <div className="hint">{gap}</div>}
            </div>
          );
        })}
      </section>

      {/* ── 처방 ─────────────────────────────── */}
      <section className="panel">
        <div className="panel-head">
          <h2>
            <i>RX</i> 역전 처방
          </h2>
          <span className="note">상위 3개 · Δ승률</span>
        </div>

        {top3.map((r, i) => (
          <div key={r.id} className="rx top">
            <div className="rxrank">{i + 1}</div>
            <div>
              <h4>
                {r.title}
                <span className={Math.abs(r.delta) < 0.005 ? "zero" : ""}>{fmtSigned(r.delta)}</span>
              </h4>
              <p>{r.why}</p>
              <div className="pillrow">
                <span className="mini">승률 {fmtPct(r.winRate)}%</span>
                <span className="mini">40초 잔여 {r.margin.toFixed(0)}%</span>
                {r.ceilingHit && <span className="mini">상한 도달</span>}
              </div>
            </div>
          </div>
        ))}

        {rest.length > 0 && (
          <details className="adv">
            <summary>나머지 {rest.length}개 처방 보기</summary>
            {rest.map((r, i) => (
              <div key={r.id} className="rx">
                <div className="rxrank">{i + 4}</div>
                <div>
                  <h4>
                    {r.title}
                    <span className={Math.abs(r.delta) < 0.005 ? "zero" : ""}>{fmtSigned(r.delta)}</span>
                  </h4>
                  <p>{r.why}</p>
                </div>
              </div>
            ))}
          </details>
        )}

        <div className="ceil">
          <span className="lbl">천장</span>
          힐 계열을 아무리 올려도 승률 상한은 <b>{fmtPct(m.ceiling)}%</b>입니다. {enemyName} 님 구사일생이 터진 판(
          <b>{fmtPct(rx.oppCd)}%</b>)은 힐 강화로 40초 안에 격추되지 않습니다. 그 판까지 잡으려면 40초 화력{" "}
          <b>+{(m.dpsGap * 100).toFixed(1)}%</b>(DPS {fmtM(m.pa.dps)} → {fmtM(m.needDps)})가 필요합니다.
          {tied && <div style={{ marginTop: 6 }}>상위 3개가 모두 상한까지 도달 — 순서는 40초 생존 여유(잔여 HP) 순입니다.</div>}
        </div>
      </section>

      {/* ── 액션 ─────────────────────────────── */}
      <section className="panel">
        <button type="button" className="btn primary block" onClick={onFeedback}>
          실전 결과 제보하기
        </button>
        <p className="note" style={{ whiteSpace: "normal", marginTop: 8, lineHeight: 1.5, textAlign: "center" }}>
          실제 전투 결과(승/패·시간·남은 HP)를 남겨 주면 다음 버전 보정에 씁니다. 개인정보는 받지 않습니다.
        </p>
        <div className="row" style={{ marginTop: 9 }}>
          <button type="button" className="btn ghost sm" style={{ flex: 1 }} onClick={onEditMe}>
            내 스탯 수정
          </button>
          <button type="button" className="btn ghost sm" style={{ flex: 1 }} onClick={onEditEnemy}>
            상대 스탯 수정
          </button>
        </div>
        <p className="note" style={{ whiteSpace: "normal", marginTop: 9, lineHeight: 1.5 }}>
          실제 전투 코드는 암호화되어 있어 상수는 2026-12-09·10·12 실전 로그 역산값입니다. 오차 ±10%p를 감안해 읽어 주세요.
        </p>
      </section>
    </>
  );
}
