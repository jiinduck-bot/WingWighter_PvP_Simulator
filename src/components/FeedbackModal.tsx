"use client";

import { useEffect, useState } from "react";

export interface FeedbackSnapshot {
  winRate?: number;
  ceiling?: number;
  myName?: string;
  enemyName?: string;
  myCp?: number;
  enemyCp?: number;
  mySentinel?: string;
  enemySentinel?: string;
  myCd?: number;
  enemyCd?: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  snapshot: FeedbackSnapshot;
}

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "done"; text: string } | { kind: "error"; text: string };

export default function FeedbackModal({ open, onClose, snapshot }: Props) {
  const [outcome, setOutcome] = useState<"win" | "loss" | null>(null);
  const [duration, setDuration] = useState("");
  const [hp, setHp] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const submit = async () => {
    if (!outcome) {
      setStatus({ kind: "error", text: "승리/패배를 먼저 골라 주세요." });
      return;
    }
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          outcome,
          durationSec: duration === "" ? null : Number(duration),
          remainingHpPct: hp === "" ? null : Number(hp),
          note: note.trim() || null,
          snapshot,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok: true; mode: string; warning?: string }
        | { ok: false; message?: string }
        | null;

      if (!res.ok || !data || !data.ok) {
        const message = data && "message" in data ? data.message : undefined;
        setStatus({ kind: "error", text: message || "제보를 보내지 못했어요. 잠시 뒤 다시 시도해 주세요." });
        return;
      }
      const warning = "warning" in data ? data.warning : undefined;
      setStatus({
        kind: "done",
        text:
          data.mode === "supabase" || data.mode === "webhook"
            ? "제보가 저장됐어요. 다음 버전 보정에 쓰겠습니다."
            : warning
              ? "접수는 됐지만 저장소 기록에 실패해 로그로만 남았습니다."
              : "제보 접수 완료. 저장소가 연결되면 계속 쌓입니다.",
      });
    } catch {
      setStatus({ kind: "error", text: "네트워크 오류로 보내지 못했어요." });
    }
  };

  return (
    <div className="backdrop" role="dialog" aria-modal="true" aria-labelledby="fb-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet">
        <div className="row between" style={{ marginBottom: 10 }}>
          <h3 id="fb-title">실전 결과 제보</h3>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label="닫기">
            닫기
          </button>
        </div>

        {status.kind === "done" ? (
          <>
            <div className="alert good">{status.text}</div>
            <p className="note" style={{ whiteSpace: "normal", margin: "10px 0 14px", lineHeight: 1.55 }}>
              {snapshot.myName ?? "나"} vs {snapshot.enemyName ?? "상대"} · 예측 {snapshot.winRate !== undefined ? (snapshot.winRate * 100).toFixed(1) : "—"}%
            </p>
            <button type="button" className="btn primary block" onClick={onClose}>
              확인
            </button>
          </>
        ) : (
          <>
            <p className="lead" style={{ marginBottom: 10 }}>
              실제로 붙어 본 결과를 알려 주세요. 시뮬레이터와 실제가 얼마나 벌어지는지 쌓이면 엔진을 고칩니다.
            </p>

            <div className="fld-label">결과</div>
            <div className="pills" style={{ marginBottom: 11 }}>
              <button
                type="button"
                className={`pill${outcome === "win" ? " on" : ""}`}
                onClick={() => setOutcome("win")}
                aria-pressed={outcome === "win"}
              >
                승리
              </button>
              <button
                type="button"
                className={`pill${outcome === "loss" ? " on" : ""}`}
                onClick={() => setOutcome("loss")}
                aria-pressed={outcome === "loss"}
              >
                패배
              </button>
            </div>

            <div className="grid2" style={{ marginBottom: 11 }}>
              <label className="fld" htmlFor="fb-duration">
                <span className="fld-label">전투 시간 (초)</span>
                <input
                  id="fb-duration"
                  className="fld-input"
                  type="text"
                  inputMode="decimal"
                  placeholder="예: 32.4"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </label>
              <label className="fld" htmlFor="fb-hp">
                <span className="fld-label">남은 HP (%)</span>
                <input
                  id="fb-hp"
                  className="fld-input"
                  type="text"
                  inputMode="decimal"
                  placeholder="예: 8.2"
                  value={hp}
                  onChange={(e) => setHp(e.target.value)}
                />
              </label>
            </div>

            <label className="fld" htmlFor="fb-note">
              <span className="fld-label">메모 (선택)</span>
              <textarea
                id="fb-note"
                className="fld-input"
                rows={3}
                maxLength={600}
                placeholder="구사일생이 터졌는지, 예상과 달랐던 점 등"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                style={{ fontFamily: "var(--sans)", resize: "vertical" }}
              />
            </label>

            {status.kind === "error" && <div className="alert bad">{status.text}</div>}

            <div className="row" style={{ marginTop: 13 }}>
              <button type="button" className="btn ghost" style={{ flex: 1 }} onClick={onClose}>
                취소
              </button>
              <button type="button" className="btn primary" style={{ flex: 1.6 }} onClick={submit} disabled={status.kind === "sending"}>
                {status.kind === "sending" ? "보내는 중…" : "제보 보내기"}
              </button>
            </div>
            <p className="note" style={{ whiteSpace: "normal", marginTop: 9, lineHeight: 1.5 }}>
              닉네임·전투력·승률 같은 계산 맥락만 함께 저장됩니다. 연락처는 받지 않습니다.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
