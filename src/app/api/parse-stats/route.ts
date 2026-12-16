import { NextResponse } from "next/server";
import { SHEET_PROMPT, extractJson, sanitizePlayer, type SanitizedPlayer } from "@/lib/gemini-prompt";
import { SHEET_KEYS, type FieldKey } from "@/lib/fields";
import { MAX_PARSE_IMAGES, type ApiError, type Confidence, type ParseSuccess, type ParsedSide } from "@/lib/parse-types";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
/** 스크린샷 + 동영상 추출 프레임 합계 상한 (클라이언트 ImageDrop 과 동일) */
const MAX_IMAGES = MAX_PARSE_IMAGES;
const MAX_CHARS_PER_IMAGE = 1_800_000;
/** Vercel 무료 티어 요청 본문 4.5MB 아래 안전치 */
const MAX_TOTAL_CHARS = 4_200_000;
const GEMINI_TIMEOUT_MS = 52_000;
/** 셀프호스트·프록시·테스트용 엔드포인트 오버라이드 (기본: Google 공식) */
const GEMINI_BASE = (process.env.GEMINI_API_BASE_URL || "https://generativelanguage.googleapis.com").replace(/\/$/, "");

interface Frame {
  mime: string;
  data: string;
}

function fail(status: number, error: string, message: string) {
  return NextResponse.json({ ok: false, error, message } satisfies ApiError, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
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
    atkType: p.atkType,
    sentinel: p.sentinel,
    sentinelLabel: p.sentinelLabel,
    hidden: p.hidden,
  };
}

function hasHidden(p: ParsedSide): boolean {
  const h = p.hidden;
  if (!h) return false;
  return h.spirits.length > 0 || Boolean(h.sentinelLabel) || (h.sentinelPassives?.length ?? 0) > 0 || h.drones.length > 0;
}

function missingOf(side: ParsedSide | null): FieldKey[] {
  if (!side) return [];
  return SHEET_KEYS.filter((k) => side[k] === null);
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

/** 좌/우 비교 화면이면 왼쪽=본인, 오른쪽=상대. 한 사람만 보이면 상대로 채운다. */
function deriveSides(players: SanitizedPlayer[]): { self: ParsedSide | null; enemy: ParsedSide | null } {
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
    maxOutputTokens: 4096,
    responseMimeType: "application/json",
    ...thinkingConfigFor(model),
  };
  if (!/^gemini-[34]/.test(model)) return { temperature: 0.1, topP: 0.9, ...config };
  return config;
}

async function callGemini(apiKey: string, model: string, frames: Frame[]) {
  const parts: Record<string, unknown>[] = [{ text: SHEET_PROMPT }];
  for (const f of frames) parts.push({ inlineData: { mimeType: f.mime, data: f.data } });

  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig: generationConfigFor(model),
  };

  const url = `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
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

export async function GET() {
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  return NextResponse.json(
    {
      ok: true,
      configured: Boolean((process.env.GEMINI_API_KEY || "").trim()),
      model,
      maxImages: MAX_IMAGES,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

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
  let result: Awaited<ReturnType<typeof callGemini>>;
  try {
    result = await callGemini(apiKey, model, frames);
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || e.message.includes("abort"));
    return fail(
      aborted ? 504 : 502,
      aborted ? "timeout" : "upstream",
      aborted
        ? "Gemini 응답이 52초 안에 오지 않았습니다. 장수를 줄여 다시 시도해 주세요."
        : `Gemini 호출에 실패했습니다: ${e instanceof Error ? e.message : String(e)}`,
    );
  }

  if (!result.ok) {
    if (result.status === 401 || result.status === 403) return fail(401, "bad_key", `API 키가 거부되었습니다: ${result.message}`);
    if (result.status === 429) return fail(429, "quota", "Gemini 할당량이 초과되었습니다. 잠시 뒤 다시 시도해 주세요.");
    if (result.status === 400) return fail(400, "upstream", `Gemini 요청이 거부되었습니다: ${result.message}`);
    return fail(502, "upstream", result.message);
  }

  const parsed = extractJson(result.text) as
    | { players?: unknown; confidence?: unknown; screens?: unknown; notes?: unknown }
    | null;
  if (!parsed || typeof parsed !== "object") {
    return fail(502, "upstream", "Gemini가 JSON이 아닌 응답을 보냈습니다.");
  }

  const rawPlayers = Array.isArray(parsed.players) ? parsed.players : [];
  const players = rawPlayers
    .slice(0, 4)
    .map((p) => sanitizePlayer(p as Record<string, unknown>))
    /* 스탯이 없어도 기혼·센티넬·드론 화면만 올라온 경우는 남긴다(숨은 변수만 자동 입력) */
    .filter((p) => p.cp !== null || p.hp !== null || hasHidden(p));

  const sides = deriveSides(players);

  const confRaw = String(parsed.confidence ?? "").toLowerCase();
  const confidence: Confidence = confRaw === "high" || confRaw === "medium" || confRaw === "low" ? confRaw : "medium";

  const payload: ParseSuccess = {
    ok: true,
    model,
    images: frames.length,
    stats: sides,
    meta: {
      confidence,
      notes: typeof parsed.notes === "string" ? parsed.notes.slice(0, 300) : "",
      screens: Array.isArray(parsed.screens)
        ? parsed.screens.slice(0, 12).map((s) => String(s).slice(0, 30))
        : [],
      missing: { self: missingOf(sides.self), enemy: missingOf(sides.enemy) },
      ms: Date.now() - started,
    },
  };

  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}
