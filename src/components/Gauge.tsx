interface Props {
  value: number;
  valid: boolean;
  tone: "good" | "mid" | "bad" | "none";
}

const COLORS: Record<Props["tone"], string> = {
  good: "#4fe08a",
  mid: "#ffb64d",
  bad: "#ff6b78",
  none: "#6e7c8c",
};

export default function Gauge({ value, valid, tone }: Props) {
  const cx = 105;
  const cy = 82;
  const r = 78;
  const accent = COLORS[tone];

  const pt = (t: number): [number, number] => {
    const th = ((150 + 240 * t) * Math.PI) / 180;
    return [cx + r * Math.cos(th), cy + r * Math.sin(th)];
  };

  const arc = (t0: number, t1: number): string => {
    if (t1 <= t0) return "";
    const p0 = pt(t0);
    const p1 = pt(t1);
    const large = 240 * (t1 - t0) > 180 ? 1 : 0;
    return `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)}A${r} ${r} 0 ${large} 1 ${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`;
  };

  const ticks = Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    const th = ((150 + 240 * t) * Math.PI) / 180;
    const big = i % 5 === 0;
    const r0 = big ? r - 12 : r - 8;
    const r1 = r - 5;
    return (
      <line
        key={i}
        x1={(cx + r0 * Math.cos(th)).toFixed(2)}
        y1={(cy + r0 * Math.sin(th)).toFixed(2)}
        x2={(cx + r1 * Math.cos(th)).toFixed(2)}
        y2={(cy + r1 * Math.sin(th)).toFixed(2)}
        stroke="#33424f"
        strokeOpacity={big ? 0.85 : 0.45}
        strokeWidth={1}
      />
    );
  });

  const tip = pt(valid ? value : 0);

  return (
    <svg viewBox="0 0 210 126" width="114" height="68" aria-hidden="true" style={{ overflow: "visible" }}>
      <path d={arc(0, 1)} fill="none" stroke="#33424f" strokeOpacity={0.5} strokeWidth={7} strokeLinecap="round" />
      {valid && value > 0 && (
        <path d={arc(0, Math.max(0.004, value))} fill="none" stroke={accent} strokeWidth={7} strokeLinecap="round" />
      )}
      {ticks}
      {valid && (
        <>
          <line
            x1={cx}
            y1={cy}
            x2={tip[0].toFixed(2)}
            y2={tip[1].toFixed(2)}
            stroke={accent}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <circle cx={cx} cy={cy} r={4.5} fill={accent} />
          <circle cx={cx} cy={cy} r={9} fill="none" stroke={accent} strokeOpacity={0.35} />
        </>
      )}
    </svg>
  );
}
