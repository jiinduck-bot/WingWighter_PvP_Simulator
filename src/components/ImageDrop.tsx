"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fileToDataUrl } from "@/lib/image";
import { extractVideoFrames } from "@/lib/video-frames";
import { SHEET_KEYS, VIEW_KEYS, WINDOW_KEYS } from "@/lib/fields";
import { MAX_PARSE_IMAGES, type ApiError, type ParseSuccess } from "@/lib/parse-types";

interface Props {
  target: "me" | "enemy";
  title: string;
  sub: string;
  onParsed: (res: ParseSuccess, target: "me" | "enemy") => void;
  aiConfigured: boolean | null;
}

type Note = { tone: "good" | "warn" | "bad"; text: string };
/** 업로드 처리 단계: prep(이미지 리사이즈·영상 프레임 추출) → ai(서버 판독) */
type Phase = "idle" | "prep" | "ai";

/** JSON 봉투·헤더를 감안해 Vercel 4.5MB 본문 아래로 잡는 프레임 문자 합계 상한 */
const CLIENT_CHAR_BUDGET = 4_100_000;
const VIDEO_RE = /\.(mp4|mov|webm|m4v)$/i;
const IMAGE_RE = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i;
/** 서버 판독이 이만큼 걸리면 "응답 대기 중" 안심 문구를 띄운다 */
const SLOW_HINT_MS = 5_500;
/** 같은 payload 로 다시 눌러도 소용없는 요청 오류(입력 형식·용량·키 문제) */
const NON_RETRYABLE = new Set(["missing_api_key", "bad_key", "bad_body", "bad_images", "too_big"]);

const isVideoFile = (f: File) => f.type.startsWith("video/") || VIDEO_RE.test(f.name);
const isImageFile = (f: File) => f.type.startsWith("image/") || IMAGE_RE.test(f.name);

export default function ImageDrop({ target, title, sub, onParsed, aiConfigured }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [detail, setDetail] = useState("");
  const [slow, setSlow] = useState(false);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [note, setNote] = useState<Note | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [dragging, setDragging] = useState(false);

  /** 직전 판독 요청 payload(전처리된 data URL 목록) — 재시도 때 파일 재선택 없이 그대로 재호출한다 */
  const lastImagesRef = useRef<string[] | null>(null);
  const lastMetaRef = useRef<{ videoFrames: number; videoError: string }>({ videoFrames: 0, videoError: "" });
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSlowTimer = useCallback(() => {
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearSlowTimer(), [clearSlowTimer]);

  /** 실패 배너의 '직접 입력하기' — 같은 쪽 수기 입력 영역으로 스크롤하고 첫 입력칸에 포커스 */
  const focusManualEntry = useCallback(() => {
    const el = document.getElementById(`manual-entry-${target}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.remove("flash");
    /* 같은 버튼을 연달아 눌러도 강조 애니메이션이 다시 돌도록 리플로우를 한 번 흘린다 */
    void (el as HTMLElement).offsetWidth;
    el.classList.add("flash");
    window.setTimeout(() => el.classList.remove("flash"), 1400);
    window.setTimeout(() => {
      const first = el.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])',
      );
      first?.focus({ preventScroll: true });
    }, 380);
  }, [target]);

  /** 전처리된 화면 목록을 서버 AI로 판독 — 최초 업로드와 '다시 시도'가 같은 함수를 쓴다 */
  const runParse = useCallback(
    async (images: string[], meta: { videoFrames: number; videoError: string }) => {
      setBusy(true);
      setPhase("ai");
      setDetail(`화면 ${images.length}장 판독 중`);
      setSlow(false);
      setCanRetry(false);
      setNote(null);
      clearSlowTimer();
      slowTimerRef.current = setTimeout(() => setSlow(true), SLOW_HINT_MS);

      try {
        const res = await fetch("/api/parse-stats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ images }),
        });
        const data = (await res.json().catch(() => null)) as ParseSuccess | ApiError | null;

        if (!res.ok || !data || !data.ok) {
          const err = (data ?? {}) as ApiError;
          const code = String(err.error ?? "");
          /* 503 busy·429·5xx·업스트림/네트워크 오류는 같은 payload 로 재시도 가능. 400·413·키 문제는 불가 */
          const retryable = !NON_RETRYABLE.has(code) && (res.status >= 500 || res.status === 429 || code !== "");
          setCanRetry(retryable);
          setNote({
            tone: code === "missing_api_key" || code === "busy" ? "warn" : "bad",
            text: err.message || "판독에 실패했어요. 다시 시도하거나 직접 입력해 주세요.",
          });
          return;
        }

        const success = data as ParseSuccess;
        const found = target === "me" ? success.stats.self ?? success.stats.enemy : success.stats.enemy ?? success.stats.self;
        if (!found) {
          setCanRetry(true);
          setNote({ tone: "bad", text: "선수 정보를 읽지 못했어요. 다시 시도하거나 스탯 화면이 더 크게 보이는 스샷으로 올려 주세요." });
          return;
        }
        onParsed(success, target);
        /* 성공하면 보관 중이던 대용량 payload 는 놓아 준다 */
        lastImagesRef.current = null;
        const { videoFrames, videoError } = meta;
        const read = SHEET_KEYS.filter((k) => found[k] !== null).length;
        /* 인게임 창 67행(기본·전투·저항·특수 속성 + 전투력)을 한데 세어 알려 준다 */
        const viewRead = found.view ? VIEW_KEYS.filter((k) => found.view?.[k] !== null).length : 0;
        const windowRead = read + viewRead;
        const conf = success.meta.confidence === "high" ? "높음" : success.meta.confidence === "low" ? "낮음" : "보통";
        const extra = videoFrames > 0 ? ` · 영상에서 ${videoFrames}장 추출` : "";
        /* 숨은 변수(기혼·센티넬·드론)는 스탯과 따로 세어 알려 준다 */
        const h = found.hidden;
        const hiddenCount = h ? h.spirits.length + (h.sentinelLabel ? 1 : 0) + h.drones.length : 0;
        const hiddenNote = hiddenCount > 0 ? ` · 숨은 변수 ${hiddenCount}건(기혼·센티넬·드론) 자동 입력` : "";
        const fallbackNote = success.fallback ? " · AI 혼잡으로 예비 모델로 판독" : "";
        setNote({
          tone: videoError && videoFrames === 0 ? "warn" : "good",
          text: `${success.images}장에서 인게임 속성 정보 ${WINDOW_KEYS.length}행 중 ${windowRead}행을 읽었어요${extra} · 신뢰도 ${conf}${hiddenNote}${fallbackNote}${
            success.meta.notes ? ` · ${success.meta.notes}` : ""
          }${videoError ? ` · ${videoError}` : ""}`,
        });
      } catch (e) {
        const raw = e instanceof Error ? e.message : "";
        const msg =
          !raw || /fetch|network|load failed/i.test(raw)
            ? "네트워크 오류로 판독하지 못했어요. 연결을 확인한 뒤 다시 시도하거나 직접 입력해 주세요."
            : raw;
        setCanRetry(true);
        setNote({ tone: "bad", text: msg });
      } finally {
        clearSlowTimer();
        setBusy(false);
        setPhase("idle");
        setDetail("");
        setSlow(false);
      }
    },
    [clearSlowTimer, onParsed, target],
  );

  const handleRetry = useCallback(() => {
    const images = lastImagesRef.current;
    if (busy || !images || images.length === 0) return;
    void runParse(images, lastMetaRef.current);
  }, [busy, runParse]);

  async function handleFiles(files: FileList | File[] | null) {
    const all = files ? Array.from(files as ArrayLike<File>) : [];
    if (inputRef.current) inputRef.current.value = "";
    if (all.length === 0 || busy) return;

    if (aiConfigured === false) {
      setCanRetry(false);
      setNote({
        tone: "warn",
        text: "서버 AI 키가 설정되어 있지 않아 자동 판독은 지금 동작하지 않아요. 직접 입력해 주세요.",
      });
      return;
    }

    const videos = all.filter(isVideoFile);
    const images = all.filter((f) => !isVideoFile(f) && isImageFile(f));
    const usable = videos.length + images.length;

    if (usable === 0) {
      setCanRetry(false);
      setNote({
        tone: "bad",
        text: "이미지(JPG·PNG·WebP) 또는 동영상(MP4·MOV·WebM)만 올릴 수 있어요.",
      });
      return;
    }

    setBusy(true);
    setPhase("prep");
    setDetail(videos.length > 0 && images.length === 0 ? "동영상에서 판독할 장면 추출 중…" : "");
    setNote(null);
    setCanRetry(false);
    setSlow(false);
    setThumbs([]);

    const collected: string[] = [];
    let videoFrames = 0;
    let videoError = "";
    let imageError = "";
    let handedOff = false;

    try {
      /* 1) 스크린샷 먼저 */
      for (let i = 0; i < images.length && i < MAX_PARSE_IMAGES; i++) {
        const f = images[i];
        setDetail(`스크린샷 ${i + 1}/${Math.min(images.length, MAX_PARSE_IMAGES)} 정리 중`);
        try {
          collected.push(await fileToDataUrl(f));
        } catch (e) {
          imageError = e instanceof Error ? e.message : "스크린샷을 읽지 못했어요.";
        }
      }
      if (collected.length) setThumbs([...collected]);

      /* 2) 동영상은 브라우저 안에서 장면만 추출 (원본 업로드 없음) */
      for (const f of videos) {
        const remaining = MAX_PARSE_IMAGES - collected.length;
        if (remaining <= 0) break;
        const usedChars = collected.reduce((n, s) => n + s.length, 0);
        const budget = CLIENT_CHAR_BUDGET - usedChars;
        if (budget < 250_000) {
          videoError = "스크린샷이 이미 많아 동영상은 넣지 않았어요.";
          break;
        }

        const perVideo = videos.length === 1 ? Math.min(MAX_PARSE_IMAGES, remaining) : Math.min(6, remaining);
        try {
          setDetail("동영상에서 판독할 장면 추출 중…");
          const res = await extractVideoFrames(f, {
            maxFrames: perVideo,
            maxTotalChars: budget,
            onProgress: (p) => {
              setDetail(
                p.phase === "scan"
                  ? `영상에서 화면 훑는 중… (${p.scanned}/${p.total})`
                  : `판독할 장면 고르는 중… ${p.picked}장`,
              );
            },
          });
          collected.push(...res.frames);
          videoFrames += res.frames.length;
          setThumbs([...collected]);
          if (res.truncated) {
            videoError = `영상이 길어 ${res.picked}장으로 줄여 읽었어요.`;
          }
        } catch (e) {
          videoError = e instanceof Error ? e.message : "동영상에서 장면을 뽑지 못했어요.";
        }
      }

      /* 3) 본문 한도 안으로 정리 (넘치면 뒤쪽 프레임부터 덜어낸다) */
      let total = collected.reduce((n, s) => n + s.length, 0);
      while (collected.length > 1 && total > CLIENT_CHAR_BUDGET) {
        total -= collected.pop()?.length ?? 0;
      }
      setThumbs([...collected]);

      if (!collected.length) {
        setNote({
          tone: "bad",
          text: videoError || imageError || "판독할 화면을 만들지 못했어요. 스크린샷으로 다시 시도해 주세요.",
        });
        return;
      }

      /* 4) 바로 AI 판독 — payload 를 보관해 두어 실패 시 '다시 시도'로 재호출 */
      lastImagesRef.current = collected;
      lastMetaRef.current = { videoFrames, videoError };
      handedOff = true;
      await runParse(collected, { videoFrames, videoError });
    } catch (e) {
      if (!handedOff) setNote({ tone: "bad", text: e instanceof Error ? e.message : "업로드 처리 중 오류가 났어요." });
    } finally {
      if (!handedOff) {
        setBusy(false);
        setPhase("idle");
        setDetail("");
        setSlow(false);
      }
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const phaseLabel = phase === "ai" ? "AI 스탯·아이콘 판독 중…" : "이미지/영상 정리 중…";

  return (
    <div>
      <input
        ref={inputRef}
        id={`upload-${target}`}
        className="sr"
        type="file"
        accept="image/*,video/*,.mp4,.mov,.webm"
        multiple
        onChange={(e) => handleFiles(e.target.files)}
      />
      <button
        type="button"
        className="drop"
        style={{ width: "100%", ...(dragging ? { borderColor: "var(--amber)" } : null) }}
        onClick={() => !busy && inputRef.current?.click()}
        onDragEnter={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy) handleFiles(e.dataTransfer?.files ?? null);
        }}
        disabled={busy}
        aria-busy={busy}
        aria-describedby={`upload-hint-${target} cap-hint-${target}`}
      >
        {busy ? (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="animate-spin">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.4" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        ) : (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.7" />
            <circle cx="8.5" cy="10" r="1.6" fill="currentColor" />
            <path d="M4.5 17l4.2-4.2a2 2 0 0 1 2.8 0L16 17.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M14.5 14.8l1.7-1.7a2 2 0 0 1 2.8 0l1.5 1.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        )}
        <b>{busy ? phaseLabel : title}</b>
        <span id={`upload-hint-${target}`}>{sub}</span>
        {aiConfigured === false && (
          <span className="mini" style={{ color: "#ffb64d" }}>
            서버 AI 키 미설정 · 직접 입력 가능
          </span>
        )}
      </button>

      {busy && (
        <div className="phasebox" aria-live="polite">
          <div className="phasebar">
            <span className={`phasechip${phase === "prep" ? " on" : phase === "ai" ? " done" : ""}`}>1 이미지·영상 정리</span>
            <span className="phasearrow" aria-hidden="true">
              →
            </span>
            <span className={`phasechip${phase === "ai" ? " on" : ""}`}>2 AI 판독</span>
          </div>
          <div className="pbar" aria-hidden="true">
            <i />
          </div>
          <p className="phasedetail">
            <b>{phaseLabel}</b>
            {detail ? <span> · {detail}</span> : null}
          </p>
          {phase === "ai" && slow && <p className="slowhint">응답 대기 중… 혼잡 시 예비 모델로 자동 전환됩니다</p>}
        </div>
      )}

      {/* 2026-12-17 유저 요청: 해상도 자체는 괜찮고, 화면 비율·가림이 인식에 영향을 준다는 안내 */}
      <p className="caphint" id={`cap-hint-${target}`}>
        <span className="capok">✓ 아이폰·갤럭시 세로 화면(약 19:9~21:9)은 해상도가 달라도 정상 인식됩니다.</span>
        <span className="capwarn">
          ⚠ 폴드 펼친 화면·태블릿(넓은 화면 비율), 화면 분할·팝업 캡처, 알림·플로팅 버튼이 아이콘·숫자를 가린 화면은 인식이
          흔들릴 수 있어요.
        </span>
      </p>

      {thumbs.length > 0 && (
        <div className="thumbs">
          {thumbs.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} className="thumb" src={src} alt={`판독에 쓰는 화면 ${i + 1}`} />
          ))}
        </div>
      )}

      {note && (
        <div className={`alert ${note.tone}`} role={note.tone === "good" ? "status" : "alert"}>
          <span>{note.text}</span>
          {note.tone !== "good" && (
            <div className="alertacts">
              {canRetry && (
                <button type="button" className="btn sm primary" onClick={handleRetry} disabled={busy}>
                  ↻ 다시 시도
                </button>
              )}
              <button type="button" className="btn sm ghost" onClick={focusManualEntry}>
                직접 입력하기
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
