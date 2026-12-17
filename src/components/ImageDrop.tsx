"use client";

import { useRef, useState } from "react";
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

/** JSON 봉투·헤더를 감안해 Vercel 4.5MB 본문 아래로 잡는 프레임 문자 합계 상한 */
const CLIENT_CHAR_BUDGET = 4_100_000;
const VIDEO_RE = /\.(mp4|mov|webm|m4v)$/i;
const IMAGE_RE = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i;

const isVideoFile = (f: File) => f.type.startsWith("video/") || VIDEO_RE.test(f.name);
const isImageFile = (f: File) => f.type.startsWith("image/") || IMAGE_RE.test(f.name);

export default function ImageDrop({ target, title, sub, onParsed, aiConfigured }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [note, setNote] = useState<Note | null>(null);
  const [progress, setProgress] = useState("");
  const [dragging, setDragging] = useState(false);

  async function handleFiles(files: FileList | File[] | null) {
    const all = files ? Array.from(files as ArrayLike<File>) : [];
    if (inputRef.current) inputRef.current.value = "";
    if (all.length === 0) return;

    if (aiConfigured === false) {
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
      setNote({
        tone: "bad",
        text: "이미지(JPG·PNG·WebP) 또는 동영상(MP4·MOV·WebM)만 올릴 수 있어요.",
      });
      return;
    }

    setBusy(true);
    setNote(null);
    setProgress("");
    setThumbs([]);

    const collected: string[] = [];
    let videoFrames = 0;
    let videoError = "";
    let imageError = "";

    try {
      /* 1) 스크린샷 먼저 */
      for (const f of images.slice(0, MAX_PARSE_IMAGES)) {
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
          const res = await extractVideoFrames(f, {
            maxFrames: perVideo,
            maxTotalChars: budget,
            onProgress: (p) => {
              setProgress(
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

      /* 4) 바로 AI 판독 */
      setProgress("AI가 스탯을 읽는 중…");
      const res = await fetch("/api/parse-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: collected }),
      });
      const data = (await res.json().catch(() => null)) as ParseSuccess | ApiError | null;

      if (!res.ok || !data || !data.ok) {
        const err = (data ?? {}) as ApiError;
        setNote({
          tone: err.error === "missing_api_key" || err.error === "busy" ? "warn" : "bad",
          text: err.message || "판독에 실패했어요. 직접 입력해도 같은 계산이 됩니다.",
        });
        return;
      }

      const success = data as ParseSuccess;
      const found = target === "me" ? success.stats.self ?? success.stats.enemy : success.stats.enemy ?? success.stats.self;
      if (!found) {
        setNote({ tone: "bad", text: "선수 정보를 읽지 못했어요. 스탯 화면이 더 크게 보이는 스샷으로 다시 시도해 주세요." });
        return;
      }
      onParsed(success, target);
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
      setNote({
        tone: "bad",
        text: e instanceof Error ? e.message : "네트워크 오류로 판독하지 못했어요. 직접 입력해도 같은 계산이 됩니다.",
      });
    } finally {
      setBusy(false);
      setProgress("");
      if (inputRef.current) inputRef.current.value = "";
    }
  }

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
        <b>{busy ? progress || "AI가 스탯을 읽는 중…" : title}</b>
        <span id={`upload-hint-${target}`}>{sub}</span>
        {aiConfigured === false && (
          <span className="mini" style={{ color: "#ffb64d" }}>
            서버 AI 키 미설정 · 직접 입력 가능
          </span>
        )}
      </button>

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

      {busy && progress && (
        <p className="note" style={{ marginTop: 7 }}>
          {progress}
        </p>
      )}

      {note && <div className={`alert ${note.tone}`}>{note.text}</div>}
    </div>
  );
}
