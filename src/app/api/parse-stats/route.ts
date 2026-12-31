import { NextResponse } from "next/server";
import { CORE_PROMPT, VIEW_PROMPT, extractJson, sanitizePlayer, type SanitizedPlayer } from "@/lib/gemini-prompt";
import { VIEW_KEYS, type FieldKey, type ViewKey } from "@/lib/fields";
import { analyzeDroneVision, applyDroneVision, cropPassiveRows, type DroneVisionRow } from "@/lib/drone-vision";
import { analyzeSentinelVision, applySentinelVision, type SentinelVisionRow } from "@/lib/sentinel-vision";
import { decodeVisionFrame } from "@/lib/vision-decode";
import { MAX_PARSE_IMAGES, missingWindowKeys, type ApiError, type Confidence, type ParseSuccess, type ParsedSide } from "@/lib/parse-types";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/**
 * 혼잡(503) 때 순서대로 넘어갈 예비 모델.
 * - 3.5 계열이 혼잡하면 같은 계열 일반형 → 이전 세대 lite → 일반형 순으로 내려간다.
 * - 계정에서 못 쓰는 모델(400/403/404)은 그 자리에서 건너뛰고 다음 후보로 간다.
 * - 환경변수 GEMINI_FALLBACK_MODELS(쉼표 구분)로 앞쪽에 끼워 넣을 수 있다.
 */
const FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash-lite"];
/** 혼잡 후 다음 모델을 부르기 전 짧은 지연 (연속 스파이크 회피) */
const FALLBACK_DELAY_MS = 600;
/** 요청 전체 예산 — Vercel maxDuration(60초) 안쪽 */
const OVERALL_BUDGET_MS = 55_000;
/** 후보를 하나 더 시도할 최소 잔여 예산 */
const MIN_ATTEMPT_MS = 8_000;
/** 1차 시도 상한 — 장수가 많은 판독을 고려 */
const PRIMARY_TIMEOUT_MS = 45_000;
/**
 * 예비 모델 1회 상한.
 * 예비 모델이 응답 없이 매달리면(혼잡·지연) 전체 시간을 다 써서 뒤 후보를 못 부르므로,
 * 짧게 끊고 다음 후보로 넘어간다. 정상 판독은 보통 몇 초 안에 끝난다.
 */
const FALLBACK_TIMEOUT_MS = 14_000;
/** 혼잡 응답 판별 (상태코드가 429/5xx여도 메시지로 한 번 더 확인) */
const CONGESTION_RE = /high demand|overloaded|currently experiencing|try again later|resource exhausted|temporarily unavailable/i;
const BUSY_MESSAGE = "Google AI 무료 서버가 일시적으로 혼잡합니다. 10~20초 뒤 다시 눌러 주세요.";
/** 스크린샷 + 동영상 추출 프레임 합계 상한 (클라이언트 ImageDrop 과 동일) */
const MAX_IMAGES = MAX_PARSE_IMAGES;
const MAX_CHARS_PER_IMAGE = 1_800_000;
/** Vercel 무료 티어 요청 본문 4.5MB 아래 안전치 */
const MAX_TOTAL_CHARS = 4_200_000;
const GEMINI_TIMEOUT_MS = 52_000;
/** 셀프호스트·프록시·테스트용 엔드포인트 오버라이드 (기본: Google 공식) */
const GEMINI_BASE = (process.env.GEMINI_API_BASE_URL || "https://generativelanguage.googleapis.com").replace(/\/$/, "");

/** 드론 패시브 줄 확대 사진에서 5칸 레벨만 읽는 요청 */
const ROW_LEVEL_PROMPT = `아래 이미지는 게임 '윙파이터' 드론의 '드론 패시브 스킬' 5칸 줄을 잘라 확대한 것입니다.
각 이미지마다 아이콘 5개의 **왼쪽 아래 검은 원 안의 숫자(레벨 1~7)** 를 왼쪽부터 순서대로 읽으세요.
- 장 순서와 rows 배열 순서를 반드시 맞추세요(첫 번째 이미지 → rows[0]).
- 숫자가 정말 안 보이면 null로 두세요(추측 금지).
- 다른 설명 없이 JSON만 출력하세요.

{"rows": [{"levels": [숫자|null, 숫자|null, 숫자|null, 숫자|null, 숫자|null]}]}`;

interface Frame {
  mime: string;
  data: string;
}

function fail(status: number, error: string, message: string, triedModels?: string[]) {
  const body: ApiError = { ok: false, error, message, ...(triedModels?.length ? { triedModels } : {}) };
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 기본 모델(환경변수 우선) → 예비 모델 순서의 후보 목록. 중복은 제거한다. */
function candidateModels(): string[] {
  const primary = (process.env.GEMINI_MODEL || "").trim() || DEFAULT_MODEL;
  const extra = (process.env.GEMINI_FALLBACK_MODELS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([primary, ...extra, ...FALLBACK_MODELS])].slice(0, 6);
}

function toSide(p: SanitizedPlayer): ParsedSide {
  return {
    name: p.name,
    cp: p.cp,
    hp: p.hp,
    physBreak: p.physBreak,
    physDef: p.physDef,
    engBreak: p.engBreak,
    engDef: p.engDef,
    mainAtk: p.mainAtk,
    wingAtk: p.wingAtk,
    missileAtk: p.missileAtk,
    mainDmgUp: p.mainDmgUp,
    wingDmgUp: p.wingDmgUp,
    missileDmgUp: p.missileDmgUp,
    mainAs: p.mainAs,
    wingAs: p.wingAs,
    missileAs: p.missileAs,
    acc: p.acc,
    dodge: p.dodge,
    crit: p.crit,
    critRes: p.critRes,
    critDmg: p.critDmg,
    critDmgRes: p.critDmgRes,
    dmgUp: p.dmgUp,
    dmgRed: p.dmgRed,
    pvpUp: p.pvpUp,
    pvpDown: p.pvpDown,
    allDmgDown: p.allDmgDown,
    healUp: p.healUp,
    healDown: p.healDown,
    sentUp: p.sentUp,
    sentDown: p.sentDown,
    burnUp: p.burnUp,
    burnDown: p.burnDown,
    reflectUp: p.reflectUp,
    mainCritDmg: p.mainCritDmg,
    wingCritDmg: p.wingCritDmg,
    missileCritDmg: p.missileCritDmg,
    mainCritDmgRes: p.mainCritDmgRes,
    wingCritDmgRes: p.wingCritDmgRes,
    missileCritDmgRes: p.missileCritDmgRes,
    atkType: p.atkType,
    /* 슬롯별 공격 속성 — 진형·장비 상세에서 확실히 보인 경우만 값, 아니면 null(전체 atkType fallback) */
    mainAtkType: p.mainAtkType ?? null,
    wingAtkType: p.wingAtkType ?? null,
    missileAtkType: p.missileAtkType ?? null,
    fighterAtkType: p.fighterAtkType ?? null,
    sentinel: p.sentinel,
    sentinelLabel: p.sentinelLabel,
    /* 5세트 자동 판독 — 진형/장비 세트 화면이 없으면 null */
    set5: p.set5,
    /* v7.15 5세트 이름 자동 판독 — ×10 자동 적용 후보(v7.17: 주무기 노랑 이상일 때만 적용) */
    setName: p.setName ?? null,
    /* v7.17 주무기(메인건) 카드 테두리 등급 — 정복자 + 노랑 이상일 때만 ×10 자동 적용 */
    mainGrade: p.mainGrade ?? null,
    /* 인게임 '속성 정보' 창의 참고 행(PvP 미반영) — 표시·저장용으로 같이 넘긴다 */
    view: p.view ?? null,
    hidden: p.hidden,
  };
}

function hasSlotAtkType(p: ParsedSide): boolean {
  return [p.mainAtkType, p.wingAtkType, p.missileAtkType, p.fighterAtkType].some((v) => v === "phys" || v === "energy");
}

function hasHidden(p: ParsedSide): boolean {
  const h = p.hidden;
  if (!h) return false;
  return h.spirits.length > 0 || Boolean(h.sentinelLabel) || h.drones.length > 0 || h.sentinelPassives.length > 0;
}

/** 창 67행 중 판독에서 빠진 행 — PvP 영향 여부와 무관하게 모두 노란 박스 대상(2026-12-18) */
function missingOf(side: ParsedSide | null): FieldKey[] {
  return missingWindowKeys(side);
}

/**
 * 숨은 변수(드론·기혼·센티넬) 화면이 **누구 것인지** 바로잡는다.
 *
 * 2026-12-17 제보(영상 1000018960): '속성 비교' 왼쪽=본인·오른쪽=상대인 영상에서
 * 모델이 상대(圭비도圭)의 드론·센티넬 화면을 본인 쪽 player 객체에 붙였다.
 * 그 화면들 위쪽 닉네임(hidden.ownerName)을 읽어 오므로, 두 플레이어 이름과 대조해
 * 다른 사람 것이면 hidden 을 그 사람 객체로 옮긴다(결정적).
 */
function reattributeHidden(players: SanitizedPlayer[]): void {
  const norm = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
  /** 창 제목('유저'·'사용자'·'user' …)은 닉네임이 아니다 — 이걸 ownerName 으로 쓰면 이름 대조가 엉뚱하게 붙으므로 무효 처리한다(2026-12-31, 영상 20106) */
  const WINDOW_TITLES = new Set(["유저", "사용자", "유저프로필", "사용자프로필", "user", "player", "플레이어"]);
  const holders = players.filter((p) => hasHidden(p));
  if (holders.length !== 1) return;
  const src = holders[0];
  const owner = src.hidden?.ownerName;
  if (!owner) return;
  const q = norm(owner);
  if (q.length < 2) return;
  if (WINDOW_TITLES.has(q)) return;
  const target = players.find((p) => {
    if (p === src) return false;
    const n = norm(p.name);
    return n.length >= 2 && (n.includes(q) || q.includes(n));
  });
  if (!target) return;
  /* 빈 쪽으로 옮긴다(양쪽에 내용이 있으면 그대로 둔다) */
  if (target.hidden && hasHidden(target)) return;
  target.hidden = src.hidden;
  src.hidden = {
    spirits: [],
    ownerName: null,
    sentinelLabel: null,
    sentinelLevel: null,
    sentinelPassives: [],
    drones: [],
    droneTotals: null,
  };
  /* 센티넬 종류·공격 속성도 화면에서 온 값이면 같이 옮긴다 */
  if (src.sentinelLabel && !target.sentinelLabel) {
    target.sentinelLabel = src.sentinelLabel;
    target.sentinel = src.sentinel;
    src.sentinelLabel = null;
  }
}

function parseFrame(value: unknown): Frame | null {
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (s.length > MAX_CHARS_PER_IMAGE) return null;
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(s);
  if (!m) return null;
  let mime = m[1].toLowerCase();
  if (mime === "image/jpg") mime = "image/jpeg";
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return null;
  const data = m[2].replace(/\s+/g, "");
  if (data.length < 200) return null;
  return { mime, data };
}

/** 좌/우 비교 화면이면 왼쪽=본인, 오른쪽=상대. 한 사람만 보이면 상대로 채운다. */function deriveSides(players: SanitizedPlayer[]): { self: ParsedSide | null; enemy: ParsedSide | null } {
  if (!players.length) return { self: null, enemy: null };
  const left = players.find((p) => p.position === "left");
  const right = players.find((p) => p.position === "right");
  const only = players.find((p) => p.position === "only");
  if (left && right) return { self: toSide(left), enemy: toSide(right) };
  if (right) return { self: left ? toSide(left) : null, enemy: toSide(right) };
  if (left && !right) return { self: toSide(left), enemy: null };
  if (only) return { self: null, enemy: toSide(only) };
  return { self: null, enemy: toSide(players[0]) };
}

/**
 * 모델 계열별 thinking 설정.
 * - gemini-2.5 계열: thinkingBudget: 0 으로 추론을 끈다.
 * - gemini-3/4 계열: thinkingBudget 은 deprecated 이고 3.5-flash-lite 는 0 을 400(INVALID_ARGUMENT)으로 거부한다.
 *   대신 thinkingLevel 을 쓴다(MINIMAL = 3.5-flash-lite 기본값, 구조화 JSON 추출용).
 */
function thinkingConfigFor(model: string): Record<string, unknown> {
  if (/^gemini-2\.5/.test(model)) return { thinkingConfig: { thinkingBudget: 0 } };
  if (/^gemini-[34]/.test(model)) return { thinkingConfig: { thinkingLevel: "MINIMAL" } };
  return {};
}

/**
 * 판독용 생성 설정. temperature/topP 는 gemini-3 이후 deprecated(무시되고 향후 400)라 2.5 계열에만 보낸다.
 */
function generationConfigFor(model: string): Record<string, unknown> {
  const config: Record<string, unknown> = {
    maxOutputTokens: 8192,
    responseMimeType: "application/json",
    ...thinkingConfigFor(model),
  };
  if (!/^gemini-[34]/.test(model)) return { temperature: 0.1, topP: 0.9, ...config };
  return config;
}

/**
 * 드론 패시브 줄 확대 사진으로 5칸 레벨을 읽는다(장 순서 = 줄 순서).
 * 실패하면 null — 그러면 모델이 읽은 레벨을 그대로 쓴다.
 */
async function readRowLevels(
  apiKey: string,
  model: string,
  frames: Frame[],
  rows: Awaited<ReturnType<typeof analyzeDroneVision>>,
  started: number,
): Promise<(number | null)[][] | null> {
  try {
    const crops = await cropPassiveRows(frames, rows);
    if (!crops.length) return null;
    const budget = OVERALL_BUDGET_MS - (Date.now() - started);
    if (budget < 6_000) return null;
    const res = await callGeminiWithPrompt(
      apiKey,
      model,
      crops.map((c) => ({ mime: c.mime, data: c.data })),
      ROW_LEVEL_PROMPT,
      Math.min(12_000, budget - 2_000),
    );
    if (!res.ok) return null;
    const parsed = extractJson(res.text) as { rows?: { levels?: unknown }[] } | null;
    const list = parsed?.rows;
    if (!Array.isArray(list)) return null;
    const out: (number | null)[][] = [];
    for (let i = 0; i < rows.length; i++) {
      const raw = list[i]?.levels;
      const arr = Array.isArray(raw) ? raw : [];
      out.push(
        Array.from({ length: 5 }, (_, j) => {
          const n = Number(arr[j]);
          return Number.isFinite(n) && n >= 1 && n <= 7 ? Math.round(n) : null;
        }),
      );
    }
    return out;
  } catch {
    return null;
  }
}

async function callGeminiWithPrompt(
  apiKey: string,
  model: string,
  frames: Frame[],
  prompt: string,
  timeoutMs: number = GEMINI_TIMEOUT_MS,
) {
  const parts: Record<string, unknown>[] = [{ text: prompt }];
  for (const f of frames) parts.push({ inlineData: { mimeType: f.mime, data: f.data } });

  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig: generationConfigFor(model),
  };

  const url = `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs));
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });
    text = await response.text();
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let message = text;
    try {
      const err = JSON.parse(text) as { error?: { message?: string } };
      if (err?.error?.message) message = err.error.message;
    } catch {
      /* keep raw */
    }
    return { ok: false as const, status: response.status, message: String(message || "").slice(0, 300) };
  }

  let data: {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    usageMetadata?: unknown;
  } | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  const cand = data?.candidates?.[0];
  const out = (cand?.content?.parts ?? []).map((p) => (typeof p.text === "string" ? p.text : "")).join("");
  if (!cand || !out.trim()) {
    return {
      ok: false as const,
      status: 502,
      code: "no_model_text",
      message: `본문이 비었습니다. finishReason=${cand?.finishReason ?? "?"}`,
    };
  }
  return { ok: true as const, text: out, finishReason: cand.finishReason ?? null };
}

export async function GET(req: Request) {
  const models = candidateModels();
  const probe = new URL(req.url).searchParams.get("probe") === "1";
  if (probe) {
    /* 키에 실제로 열려 있는 모델 목록 (메타데이터 조회 — 생성·과금 없음). 폴백 후보 점검용 */
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) return fail(503, "missing_api_key", "서버에 GEMINI_API_KEY가 없습니다.");
    let available: string[] = [];
    let detail: { name: string; methods: string[] }[] = [];
    let probeStatus = 0;
    try {
      const res = await fetch(`${GEMINI_BASE}/v1beta/models?pageSize=200`, {
        headers: { "x-goog-api-key": apiKey },
        cache: "no-store",
      });
      probeStatus = res.status;
      const body = (await res.json().catch(() => null)) as
        | { models?: { name?: string; supportedGenerationMethods?: string[] }[] }
        | null;
      detail = (body?.models ?? []).map((m) => ({
        name: String(m.name ?? "").replace(/^models\//, ""),
        methods: m.supportedGenerationMethods ?? [],
      }));
      available = detail.filter((m) => m.methods.includes("generateContent")).map((m) => m.name);
    } catch (e) {
      return fail(502, "upstream", `모델 목록 조회에 실패했습니다: ${e instanceof Error ? e.message : String(e)}`);
    }
    return NextResponse.json(
      {
        ok: probeStatus === 200,
        providerStatus: probeStatus,
        candidates: models,
        candidateAvailability: models.map((m) => ({ model: m, available: available.includes(m) })),
        availableCount: available.length,
        available,
        detail,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(
    {
      ok: true,
      configured: Boolean((process.env.GEMINI_API_KEY || "").trim()),
      model: models[0],
      models,
      maxImages: MAX_IMAGES,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * ①핵심 / ②참고 판독 한 번을 위해 모델 후보를 순서대로 시도한다.
 * 두 호출이 같은 규칙(혼잡 503/429 → 짧은 지연 후 다음 후보, 400/403/404 → 즉시 다음 후보,
 * 401 → 즉시 중단)을 공유하되 각자 독립적으로 폴백한다 — 한쪽이 혼잡해도 다른 쪽 결과는 살아남는다.
 */
type ReadOk = { ok: true; text: string; model: string; finishReason: string | null; tried: string[] };
type ReadFail = {
  ok: false;
  error: { status: number; code: string; message: string };
  tried: string[];
  congested: number;
};
async function readWithFallback(
  apiKey: string,
  models: string[],
  frames: Frame[],
  prompt: string,
  started: number,
): Promise<ReadOk | ReadFail> {
  const tried: string[] = [];
  let congested = 0;
  let lastError: { status: number; code: string; message: string } | null = null;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    if (i > 0) {
      if (OVERALL_BUDGET_MS - (Date.now() - started) < MIN_ATTEMPT_MS + FALLBACK_DELAY_MS) break;
      await sleep(FALLBACK_DELAY_MS);
    }
    const cap = i === 0 ? PRIMARY_TIMEOUT_MS : FALLBACK_TIMEOUT_MS;
    const timeoutMs = Math.max(MIN_ATTEMPT_MS, Math.min(cap, OVERALL_BUDGET_MS - (Date.now() - started)));

    let result: Awaited<ReturnType<typeof callGeminiWithPrompt>>;
    try {
      result = await callGeminiWithPrompt(apiKey, model, frames, prompt, timeoutMs);
    } catch (e) {
      const aborted = e instanceof Error && (e.name === "AbortError" || e.message.includes("abort"));
      tried.push(`${model}:${aborted ? "timeout" : "network"}`);
      lastError = aborted
        ? { status: 504, code: "timeout", message: "Gemini 응답이 제한 시간 안에 오지 않았습니다. 장수를 줄여 다시 시도해 주세요." }
        : { status: 502, code: "upstream", message: `Gemini 호출에 실패했습니다: ${e instanceof Error ? e.message : String(e)}` };
      continue;
    }

    if (result.ok) {
      if (i > 0) console.warn(`[parse-stats] 혼잡 폴백: ${tried.join(" → ")} → ${model} 성공`);
      return { ok: true, text: result.text, model, finishReason: result.finishReason, tried };
    }

    tried.push(`${model}:${result.status}`);
    /* 키가 거부되면 다른 모델도 마찬가지이므로 즉시 중단 */
    if (result.status === 401) {
      return { ok: false, error: { status: 401, code: "bad_key", message: `API 키가 거부되었습니다: ${result.message}` }, tried, congested };
    }
    /* 혼잡(503/429·high demand·overloaded) → 짧게 쉬고 다음 후보 */
    if (result.status === 429 || result.status === 503 || CONGESTION_RE.test(result.message)) {
      congested++;
      console.warn(`[parse-stats] ${model} 혼잡(${result.status}): ${result.message}`);
      lastError = { status: 503, code: "busy", message: BUSY_MESSAGE };
      continue;
    }
    /* 이 계정에서 못 쓰는 모델(400/403/404) → 지연 없이 다음 후보 */
    if (result.status === 400 || result.status === 403 || result.status === 404) {
      console.warn(`[parse-stats] ${model} 사용 불가(${result.status}): ${result.message}`);
      lastError = { status: 502, code: "upstream", message: `이 계정에서 ${model} 모델을 쓸 수 없습니다: ${result.message}` };
      continue;
    }
    /* 그 밖의 업스트림 오류·빈 본문 → 다음 후보도 시도 */
    console.warn(`[parse-stats] ${model} 실패(${result.status}): ${result.message}`);
    lastError = { status: 502, code: "upstream", message: result.message };
  }

  const err = lastError ?? { status: 502, code: "upstream", message: "Gemini 판독에 실패했습니다." };
  return { ok: false, error: err, tried, congested };
}

/** 이름 비교용 — 공백·군단 태그·기호를 무시한다 */
function looseName(s: string | null | undefined): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[^0-9a-z가-힣]/g, "");
}

/**
 * ①(핵심) 결과에 ②(참고 행) 결과를 붙인다 — 2026-12-31 v5.5.
 *
 * 두 호출은 서로 다른 필드만 읽으므로 값이 충돌하지 않는다. 붙이는 규칙:
 *  - 두 사람 이상이면 position(left/right)으로 먼저 맞추고, 없으면 닉네임 → 전투력 순으로 맞춘다.
 *  - 한 사람만 있으면(프로필·속성 정보 한 장) 그 사람에게 붙인다.
 *  - ①이 아예 놓친 사람이면 그 사람 객체를 새로 만들어 참고 값만이라도 보여 준다
 *    (두 사람이 이미 있으면 세 번째 객체를 만들지 않는다 — 좌우 판정이 흐려진다).
 *  - 참고 값은 빈 칸만 채운다(한쪽이 null 인 경우 다른 쪽 값 채택).
 */
function mergeViewPlayers(core: SanitizedPlayer[], extra: SanitizedPlayer[]): SanitizedPlayer[] {
  const out: SanitizedPlayer[] = core.map((p) => ({ ...p, view: { ...(p.view ?? {}) } as Record<ViewKey, number | null> }));
  for (const vp of extra) {
    let target: SanitizedPlayer | undefined;
    if (out.length === 1) target = out[0];
    else {
      target = out.find((p) => p.position === vp.position);
      if (!target && looseName(vp.name).length >= 2) {
        const q = looseName(vp.name);
        target = out.find((p) => {
          const n = looseName(p.name);
          return n.length >= 2 && (n.includes(q) || q.includes(n));
        });
      }
      if (!target && vp.cp !== null) target = out.find((p) => p.cp === vp.cp);
    }
    if (!target) {
      if (out.length >= 2) continue;
      out.push({ ...vp, view: { ...(vp.view ?? {}) } as Record<ViewKey, number | null> });
      continue;
    }
    const tv = (target.view ?? (target.view = {} as Record<ViewKey, number | null>)) as Record<ViewKey, number | null>;
    for (const k of VIEW_KEYS) if ((tv[k] ?? null) === null) tv[k] = vp.view?.[k] ?? null;
    if (!target.name && vp.name) target.name = vp.name;
    if (target.cp === null && vp.cp !== null) target.cp = vp.cp;
  }
  return out;
}

export async function POST(req: Request) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const models = candidateModels();

  if (!apiKey) {
    return fail(
      503,
      "missing_api_key",
      "서버에 GEMINI_API_KEY가 설정되어 있지 않습니다. 스크린샷 자동 판독을 쓰려면 배포 환경 변수에 키를 추가해 주세요. 지금은 직접 입력으로 계산할 수 있습니다.",
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "bad_body", "JSON 본문이 필요합니다.");
  }
  const images = (body as { images?: unknown } | null)?.images;
  if (!Array.isArray(images) || images.length === 0) {
    return fail(400, "bad_images", "images 배열에 스크린샷 data URL을 담아 보내 주세요.");
  }

  const frames: Frame[] = [];
  let total = 0;
  for (const raw of images.slice(0, MAX_IMAGES)) {
    const f = parseFrame(raw);
    if (!f) continue;
    total += f.data.length;
    frames.push(f);
  }
  if (!frames.length) {
    return fail(400, "bad_images", "이미지 data URL을 하나도 읽지 못했습니다. JPEG·PNG·WebP만 지원합니다.");
  }
  if (total > MAX_TOTAL_CHARS) {
    return fail(
      413,
      "too_big",
      `화면 용량 합계가 너무 큽니다(약 ${Math.round(total / 1000)}k자). 장수를 줄이거나 다시 캡처해 주세요.`,
    );
  }

  const started = Date.now();
  const tried: string[] = [];

  /* ── 세 작업을 동시에 시작 ────────────────────────────────────────────────
     ① ①핵심 판독 + ②참고 행 판독(두 호출 병렬) ③ 드론 패시브 픽셀 보정 ④ 센티넬 패시브 픽셀 보정.
     서로 독립이라 병렬로 돌린다. 결과 적용·병합 순서는 기존과 100% 동일하게 유지한다.
     - 2026-12-31 v5.5: 한 호출에 26장 + 67행×2열 + 숨은 변수 JSON 을 한꺼번에 시키면 행을 건너뛰고
       회차마다 결과가 달라졌다(영상 20137·20145). ①39행+숨은변수 / ②28행 두 호출로 나눠 병렬로 부른다.
     - 프레임 JPEG(600px RGB) 디코드는 한 번만 해서 두 판독이 공유한다.
     - 한쪽 예외가 전체를 깨지 않도록 각 작업은 스스로 잡아 결과로 돌려준다. */
  const decodedFrames = frames.map((f) => decodeVisionFrame(f));
  const visionImages = frames.map((f, i) => ({ ...f, decoded: decodedFrames[i] }));
  type DroneWork =
    | { ok: true; rows: DroneVisionRow[]; rowLevels: (number | null)[][] | null; needLevels: boolean }
    | { ok: false; error: unknown };
  const droneTask: Promise<DroneWork> = (async () => {
    try {
      const visionRows = await analyzeDroneVision(visionImages);
      if (!visionRows.length) return { ok: true, rows: visionRows, rowLevels: null, needLevels: false };
      /* 픽셀 판독이 5칸 레벨을 다 채웠으면 줄 확대 판독을 부를 필요가 없다 */
      const needLevels = visionRows.some((r) => r.slots.some((s) => s.level === null));
      const rowLevels = needLevels ? await readRowLevels(apiKey, models[0], frames, visionRows, started) : null;
      if (rowLevels) {
        for (let i = 0; i < visionRows.length; i++) {
          const lv = rowLevels[i];
          if (!lv) continue;
          for (let j = 0; j < 5; j++) if (lv[j] != null) visionRows[i].slots[j].level = lv[j];
        }
      }
      return { ok: true, rows: visionRows, rowLevels, needLevels };
    } catch (e) {
      return { ok: false, error: e };
    }
  })();
  const sentinelTask: Promise<{ ok: true; rows: SentinelVisionRow[] } | { ok: false; error: unknown }> = (async () => {
    try {
      return { ok: true, rows: await analyzeSentinelVision(visionImages) };
    } catch (e) {
      return { ok: false, error: e };
    }
  })();

  /* ①핵심 / ②참고 두 호출을 병렬로 — 각자 혼잡·미제공이면 다음 모델 후보로 폴백한다(전체 55초 예산 공유) */
  const [coreRead, viewRead] = await Promise.all([
    readWithFallback(apiKey, models, frames, CORE_PROMPT, started),
    readWithFallback(apiKey, models, frames, VIEW_PROMPT, started),
  ]);
  for (const t of [...coreRead.tried, ...viewRead.tried]) if (!tried.includes(t)) tried.push(t);

  if (!coreRead.ok) {
    const err = coreRead.error;
    /* 키가 거부되면 다른 호출도 마찬가지이므로 즉시 안내 */
    if (err.status === 401) return fail(401, "bad_key", err.message, tried);
    if (coreRead.congested > 0 && err.code !== "timeout") return fail(503, "busy", BUSY_MESSAGE, tried);
    return fail(err.status, err.code, err.message, tried);
  }
  const model = coreRead.model;

  const parsed = extractJson(coreRead.text) as
    | { players?: unknown; confidence?: unknown; screens?: unknown; notes?: unknown }
    | null;
  if (!parsed || typeof parsed !== "object") {
    return fail(502, "upstream", "Gemini가 JSON이 아닌 응답을 보냈습니다.");
  }

  const rawPlayers = Array.isArray(parsed.players) ? parsed.players : [];
  const corePlayers = rawPlayers
    .slice(0, 4)
    .map((p) => sanitizePlayer(p as Record<string, unknown>))
    /* 스탯이 없어도 기혼·센티넬·드론 화면만 올라온 경우는 남긴다(숨은 변수만 자동 입력) */
    .filter((p) => p.cp !== null || p.hp !== null || p.set5 !== null || p.setName !== null || p.mainGrade !== null || hasSlotAtkType(p) || hasHidden(p));

  /* ── ② 참고 행 응답 병합 ────────────────────────────────────────────────
     참고 호출이 실패해도 ① 결과는 그대로 살린다(빈칸으로 남고 앱에서 노란 박스로 드러난다).
     position 기준으로 붙이고, 같은 사이드가 없으면 닉네임·전투력으로 맞춘다. */
  let viewState: "ok" | "failed" | "unparsed" = viewRead.ok ? "ok" : "failed";
  let players = corePlayers;
  if (viewRead.ok) {
    const viewParsed = extractJson(viewRead.text) as { players?: unknown } | null;
    if (viewParsed && typeof viewParsed === "object" && Array.isArray(viewParsed.players)) {
      const viewPlayers = (viewParsed.players as Record<string, unknown>[])
        .slice(0, 4)
        .map((p) => sanitizePlayer(p))
        .filter((p) => VIEW_KEYS.some((k) => (p.view?.[k] ?? null) !== null));
      players = mergeViewPlayers(corePlayers, viewPlayers);
    } else {
      viewState = "unparsed";
      console.warn("[parse-stats] 참고 행 응답이 JSON 이 아님 — ① 결과만 사용");
    }
  } else {
    console.warn(`[parse-stats] 참고 행 판독 실패(${viewRead.error.status}): ${viewRead.error.message}`);
  }

  /* 숨은 변수 화면의 닉네임으로 본인/상대 귀속을 바로잡는다 */
  reattributeHidden(players);
  /* ── 드론 패시브 픽셀 보정 (고리 색·아이콘 템플릿) ─────────────────────
     모델이 읽은 이름·등급은 드론 상세/탭 화면에서 자주 틀린다. 서버에서 이미지를 직접 훑어
     아이콘 5칸 줄을 찾고 고리 HSV 색과 23종 아이콘 템플릿으로 계열·등급을 덮어쓴다.
     레벨(1~7)도 원본 해상도에서 배지 숫자 픽셀 판독으로 먼저 채우고,
     그래도 빈 칸이 남을 때만 줄 확대 사진을 모델에 보낸다(응답 시간·쿼터 절약). */
  let vision: { rows: number; corrected: number; levels?: string; nulls?: number } | undefined;
  try {
    const drone = await droneTask;
    if (!drone.ok) throw drone.error;
    const visionRows = drone.rows;
    if (visionRows.length) {
      const rowLevels = drone.rowLevels;
      const needLevels = drone.needLevels;
      const corrected = applyDroneVision(players, visionRows);
      /* 계열을 못 채운 placeholder 칸(label "") 수 — 5칸 만점 대비 미확인 칸 (UI "k/5칸만 확정") */
      let nulls = 0;
      for (const p of players) for (const d of p.hidden?.drones ?? []) for (const q of d.passives) if (!q.label) nulls++;
      vision = {
        rows: visionRows.length,
        corrected,
        ...(rowLevels ? { levels: rowLevels.filter(Boolean).length ? "ok" : "empty" } : { levels: needLevels ? "skipped" : "unneeded" }),
        ...(nulls ? { nulls } : {}),
      };
      if (corrected) console.log(`[parse-stats] 드론 패시브 픽셀 보정: 줄 ${visionRows.length}개 중 ${corrected}기 덮어씀`);
    }
  } catch (e) {
    console.warn(`[parse-stats] 드론 패시브 픽셀 보정 건너뜀: ${e instanceof Error ? e.message : String(e)}`);
  }

  const sides = deriveSides(players);

  /* ── 센티넬 패시브 4칸 픽셀 보정 ───────────────────────────────────
     무료 flash 모델은 육각 테두리 색(등급)·배지 숫자(레벨)는 잘 읽지만, 그림이 같은
     강화/약화 쌍의 화살표 방향을 뒤집어 읽는다(2026-12-17 제보: 센티넬 약화↔강화, 치료 강화↔약화).
     서버에서 아이콘 그림을 확인된 계열 템플릿과 대조해 계열만 덮어쓴다(레벨·등급은 모델 값 유지). */
  let sentinelVision: { rows: number; corrected: number; nulls?: number } | undefined;
  try {
    if (players.some((p) => (p.hidden?.sentinelPassives ?? []).length > 0)) {
      const sentinel = await sentinelTask;
      if (!sentinel.ok) throw sentinel.error;
      const senRows = sentinel.rows;
      if (senRows.length) {
        const corrected = applySentinelVision(players, senRows);
        const nulls = senRows.reduce((s, r) => s + r.slots.filter((x) => !x.label).length, 0);
        sentinelVision = { rows: senRows.length, corrected, ...(nulls ? { nulls } : {}) };
        if (corrected) console.log(`[parse-stats] 센티넬 패시브 픽셀 보정: ${corrected}칸 덮어씀`);
      }
    }
  } catch (e) {
    console.warn(`[parse-stats] 센티넬 패시브 픽셀 보정 건너뜀: ${e instanceof Error ? e.message : String(e)}`);
  }

  const confRaw = String(parsed.confidence ?? "").toLowerCase();
  const confidence: Confidence = confRaw === "high" || confRaw === "medium" || confRaw === "low" ? confRaw : "medium";

  const payload: ParseSuccess = {
    ok: true,
    model,
    images: frames.length,
    ...(tried.length ? { fallback: true, triedModels: tried } : {}),
    stats: sides,
    meta: {
      confidence,
      notes: [
        typeof parsed.notes === "string" ? parsed.notes.slice(0, 240) : "",
        viewState === "ok" ? "" : "참고 행(②) 판독이 이번에 실패해 빈칸이 있을 수 있어요. 한 번 더 올려 주세요.",
      ]
        .filter(Boolean)
        .join(" ")
        .slice(0, 300),
      screens: Array.isArray(parsed.screens)
        ? parsed.screens.slice(0, 12).map((s) => String(s).slice(0, 30))
        : [],
      missing: { self: missingOf(sides.self), enemy: missingOf(sides.enemy) },
      ms: Date.now() - started,
      /* ①핵심·②참고 두 호출로 나눠 읽었다 — 어느 모델로 성공했는지 남긴다 */
      split: { core: coreRead.model, view: viewRead.ok ? viewRead.model : viewState },
      ...(vision ? { vision } : {}),
      ...(sentinelVision ? { sentinelVision } : {}),
    },
  };

  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}
