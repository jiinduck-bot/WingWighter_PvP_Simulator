export function fmtM(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 1e8) return `${(v / 1e8).toFixed(2)}억`;
  if (Math.abs(v) >= 1e4) return `${(v / 1e4).toFixed(1)}만`;
  return Math.round(v).toLocaleString("ko-KR");
}

export function fmtPct(v: number, d = 1): string {
  return (v * 100).toFixed(d);
}

export function fmtSec(t: number | null | undefined): string {
  return t === null || t === undefined ? "생존" : `${t.toFixed(1)}s`;
}

export function fmtSigned(v: number, d = 1): string {
  const x = v * 100;
  if (Math.abs(x) < 0.05) return "±0%p";
  return `${x > 0 ? "+" : ""}${x.toFixed(d)}%p`;
}
