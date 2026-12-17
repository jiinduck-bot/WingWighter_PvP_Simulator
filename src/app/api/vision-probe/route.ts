import { NextResponse } from "next/server";
import { analyzeDroneVision, detectDronePassiveRowsFromRgb } from "@/lib/drone-vision";
import sharp from "sharp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json()) as { images?: string[] };
  const images = (body.images ?? []).map((s) => {
    const m = /^data:([^;]+);base64,(.*)$/.exec(s);
    return { mime: m?.[1] ?? "image/jpeg", data: m?.[2] ?? "" };
  });
  const rows = await analyzeDroneVision(images);
  const perFrame: unknown[] = [];
  for (let i = 0; i < images.length; i++) {
    try {
      const res = await sharp(Buffer.from(images[i].data, "base64"))
        .resize({ width: 600 })
        .toColourspace("srgb")
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const r = detectDronePassiveRowsFromRgb(res.data, res.info.width, res.info.height);
      perFrame.push({ frame: i, w: res.info.width, h: res.info.height, rows: r.length, detail: r.map((x) => ({ y: x.y, q: x.quality, slots: x.slots.map((s) => `${s.label}/${s.grade}`) })) });
    } catch {
      perFrame.push({ frame: i, error: true });
    }
  }
  return NextResponse.json({
    count: images.length,
    rows: rows.map((r) => ({ frame: r.frame, y: r.y, q: r.quality, slots: r.slots.map((s) => `${s.label}/${s.grade}`) })),
    perFrame,
  });
}
