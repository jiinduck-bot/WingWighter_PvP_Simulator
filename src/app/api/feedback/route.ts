import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

const ENGINE_VERSION = "2026.12.12-r1";

interface Snapshot {
  winRate?: unknown;
  ceiling?: unknown;
  myName?: unknown;
  enemyName?: unknown;
  myCp?: unknown;
  enemyCp?: unknown;
  mySentinel?: unknown;
  enemySentinel?: unknown;
  myCd?: unknown;
  enemyCd?: unknown;
}

interface Record0 {
  createdAt: string;
  engineVersion: string;
  outcome: "win" | "loss";
  durationSec: number | null;
  remainingHpPct: number | null;
  note: string | null;
  contact: string | null;
  payload: Record<string, unknown>;
}

function num(v: unknown, lo: number, hi: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < lo || n > hi) return null;
  return Math.round(n * 100) / 100;
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

function configuredMode(): "supabase" | "webhook" | "local_only" {
  if ((process.env.SUPABASE_URL || "").trim() && (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim()) return "supabase";
  if ((process.env.FEEDBACK_WEBHOOK_URL || "").trim()) return "webhook";
  return "local_only";
}

export async function GET() {
  return NextResponse.json({ ok: true, mode: configuredMode(), engineVersion: ENGINE_VERSION }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: Request) {
  let body: Record<string, unknown> | null = null;
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  } catch {
    body = null;
  }
  if (!body) {
    return NextResponse.json({ ok: false, error: "bad_body", message: "JSON 본문이 필요합니다." }, { status: 400 });
  }

  const outcomeRaw = String(body.outcome ?? "").toLowerCase();
  if (outcomeRaw !== "win" && outcomeRaw !== "loss") {
    return NextResponse.json(
      { ok: false, error: "bad_outcome", message: "outcome은 win 또는 loss여야 합니다." },
      { status: 400 },
    );
  }

  const snap = (body.snapshot && typeof body.snapshot === "object" ? body.snapshot : {}) as Snapshot;
  const record: Record0 = {
    createdAt: new Date().toISOString(),
    engineVersion: ENGINE_VERSION,
    outcome: outcomeRaw,
    durationSec: num(body.durationSec, 0, 120),
    remainingHpPct: num(body.remainingHpPct, 0, 100),
    note: str(body.note, 600),
    contact: str(body.contact, 120),
    payload: {
      winRate: num(snap.winRate, 0, 1),
      ceiling: num(snap.ceiling, 0, 1),
      myName: str(snap.myName, 32),
      enemyName: str(snap.enemyName, 32),
      myCp: num(snap.myCp, 0, 2e12),
      enemyCp: num(snap.enemyCp, 0, 2e12),
      mySentinel: str(snap.mySentinel, 24),
      enemySentinel: str(snap.enemySentinel, 24),
      myCd: num(snap.myCd, 0, 1),
      enemyCd: num(snap.enemyCd, 0, 1),
      userAgent: str(req.headers.get("user-agent"), 180),
    },
  };

  const mode = configuredMode();

  if (mode === "supabase") {
    const base = (process.env.SUPABASE_URL || "").trim().replace(/\/$/, "");
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    const table = (process.env.SUPABASE_FEEDBACK_TABLE || "pvp_feedback").trim();
    try {
      const res = await fetch(`${base}/rest/v1/${encodeURIComponent(table)}`, {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          created_at: record.createdAt,
          engine_version: record.engineVersion,
          outcome: record.outcome,
          duration_s: record.durationSec,
          remaining_hp_pct: record.remainingHpPct,
          note: record.note,
          contact: record.contact,
          payload: record.payload,
        }),
        cache: "no-store",
      });
      if (!res.ok) {
        const detail = await res.text();
        console.error("[feedback] supabase insert failed", res.status, detail.slice(0, 300), JSON.stringify(record));
        return NextResponse.json({
          ok: true,
          mode: "local_only",
          warning: "store_failed",
          message: "제보는 접수됐지만 저장소 기록에 실패해 서버 로그로만 남았습니다.",
        });
      }
      return NextResponse.json({ ok: true, mode: "supabase" });
    } catch (e) {
      console.error("[feedback] supabase error", e, JSON.stringify(record));
      return NextResponse.json({ ok: true, mode: "local_only", warning: "store_failed" });
    }
  }

  if (mode === "webhook") {
    const url = (process.env.FEEDBACK_WEBHOOK_URL || "").trim();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "pvp_feedback", ...record }),
        cache: "no-store",
      });
      if (!res.ok) {
        console.error("[feedback] webhook failed", res.status, JSON.stringify(record));
        return NextResponse.json({ ok: true, mode: "local_only", warning: "store_failed" });
      }
      return NextResponse.json({ ok: true, mode: "webhook" });
    } catch (e) {
      console.error("[feedback] webhook error", e, JSON.stringify(record));
      return NextResponse.json({ ok: true, mode: "local_only", warning: "store_failed" });
    }
  }

  console.log("[feedback] local_only", JSON.stringify(record));
  return NextResponse.json({ ok: true, mode: "local_only" });
}
