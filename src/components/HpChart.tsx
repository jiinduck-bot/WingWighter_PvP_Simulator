import type { BranchResult } from "@/lib/sim-engine";
import { fmtSec } from "@/lib/format";

const W = 440;
const H = 260;
const L = 38;
const R = 12;
const T = 14;
const B = 30;

const AMBER = "#ffb64d";
const CYAN = "#5fd9ff";
const DIM = "#6e7c8c";
const LINE = "#202b38";

export default function HpChart({ branch, meName, enemyName }: { branch: BranchResult; meName: string; enemyName: string }) {
  const x = (t: number) => L + (t / 40) * (W - L - R);
  const y = (p: number) => T + (1 - p / 100) * (H - T - B);

  const linePath = (key: "a" | "b") =>
    branch.series.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p[key]).toFixed(1)}`).join("");

  const areaPath = (key: "a" | "b") =>
    `${linePath(key)}L${x(40).toFixed(1)} ${y(0).toFixed(1)}L${x(0).toFixed(1)} ${y(0).toFixed(1)}Z`;

  const deathMark = (t: number | null, color: string, label: string, up: boolean) => {
    if (t === null) return null;
    const px = x(t);
    const py = y(0);
    return (
      <g>
        <line x1={px} y1={py - 26} x2={px} y2={py} stroke={color} strokeOpacity={0.45} strokeDasharray="2 3" />
        <circle cx={px} cy={py} r={3.4} fill={color} />
        <text
          x={px + (up ? 6 : -6)}
          y={py - 8}
          textAnchor={up ? "start" : "end"}
          fontSize={11.5}
          fontWeight={700}
          fill={color}
          fontFamily="ui-monospace, monospace"
        >
          {label}
        </text>
      </g>
    );
  };

  return (
    <div className="chartbox">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`${meName} 대 ${enemyName} 40초 HP 곡선`}>
        <defs>
          <linearGradient id="wf-ga" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={AMBER} stopOpacity={0.26} />
            <stop offset="1" stopColor={AMBER} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="wf-gb" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={CYAN} stopOpacity={0.22} />
            <stop offset="1" stopColor={CYAN} stopOpacity={0} />
          </linearGradient>
        </defs>

        {[0, 25, 50, 75, 100].map((pv) => (
          <g key={pv}>
            <line x1={L} y1={y(pv)} x2={W - R} y2={y(pv)} stroke={LINE} strokeOpacity={0.8} />
            <text x={L - 7} y={y(pv) + 4} textAnchor="end" fontSize={11} fill={DIM} fontFamily="ui-monospace, monospace">
              {pv}
            </text>
          </g>
        ))}
        {[0, 5, 10, 15, 20, 25, 30, 35, 40].map((st) => (
          <g key={st}>
            <line x1={x(st)} y1={T} x2={x(st)} y2={H - B} stroke={LINE} strokeOpacity={st % 10 === 0 ? 0.7 : 0.35} />
            {st % 10 === 0 && (
              <text x={x(st)} y={H - B + 17} textAnchor="middle" fontSize={11} fill={DIM} fontFamily="ui-monospace, monospace">
                {st}s
              </text>
            )}
          </g>
        ))}

        <path d={areaPath("b")} fill="url(#wf-gb)" />
        <path d={areaPath("a")} fill="url(#wf-ga)" />
        <path d={linePath("b")} fill="none" stroke={CYAN} strokeWidth={2.2} strokeLinejoin="round" />
        <path d={linePath("a")} fill="none" stroke={AMBER} strokeWidth={2.4} strokeLinejoin="round" />

        {deathMark(branch.deadB, AMBER, fmtSec(branch.deadB), true)}
        {deathMark(branch.deadA, CYAN, fmtSec(branch.deadA), false)}

        <line x1={x(40)} y1={T} x2={x(40)} y2={H - B} stroke={DIM} strokeOpacity={0.5} strokeDasharray="4 4" />
      </svg>
    </div>
  );
}
