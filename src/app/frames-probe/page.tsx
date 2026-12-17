"use client";

import { useState } from "react";
import { extractVideoFrames } from "@/lib/video-frames";

export default function FramesProbe() {
  const [info, setInfo] = useState<string>("");
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [vision, setVision] = useState<string>("");
  const [parse, setParse] = useState<string>("");
  const [busy, setBusy] = useState(false);

  async function onFile(f: File | null) {
    if (!f) return;
    setBusy(true);
    setInfo("추출 중…");
    setThumbs([]);
    setVision("");
    setParse("");
    try {
      const res = await extractVideoFrames(f, {
        onProgress: (p) =>
          setInfo(p.phase === "scan" ? `scan ${p.scanned}/${p.total}` : `fit ${p.picked}`),
      });
      setInfo(
        `duration=${res.duration.toFixed(2)} scanned=${res.scanned} picked=${res.picked} quality=${res.quality} truncated=${res.truncated}`,
      );
      setThumbs(res.frames);
      const [r1, r2] = await Promise.all([
        fetch("/api/vision-probe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ images: res.frames }),
        }),
        fetch("/api/parse-stats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ images: res.frames }),
        }),
      ]);
      setVision(JSON.stringify(await r1.json(), null, 1));
      setParse(JSON.stringify(await r2.json(), null, 1));
    } catch (e) {
      setInfo(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ padding: 16, background: "#0b1220", color: "#eee", minHeight: "100vh" }}>
      <h1 style={{ fontSize: 18 }}>frame probe</h1>
      <input
        type="file"
        accept="video/*,.mp4"
        disabled={busy}
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      <pre id="probe-info" style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>
        {info}
      </pre>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {thumbs.map((t, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={t} alt={`f${i}`} style={{ width: 120, border: "1px solid #444" }} />
        ))}
      </div>
      <pre id="probe-vision" style={{ whiteSpace: "pre-wrap", fontSize: 11 }}>
        {vision}
      </pre>
      <pre id="probe-parse" style={{ whiteSpace: "pre-wrap", fontSize: 11 }}>
        {parse}
      </pre>
    </main>
  );
}
