"use client";

import type { PvpFlag } from "@/lib/wf-db";
import { pvpBadge } from "@/lib/wf-db";

/** 공식 데이터 표 — 행/열 머리글과 현재 값 강조 */
export function DataTable({
  head,
  rows,
  active,
  label,
  caption,
}: {
  head: string[];
  rows: (string | number)[][];
  /** 0-based 로 강조할 행 */
  active?: number;
  /** 첫 열 머리글 앞에 붙는 단위 */
  label?: string;
  caption?: string;
}) {
  return (
    <div className="scrollbox">
      <table className="wtbl">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} className={i === 0 ? "lh" : undefined}>
                {i === 0 && label ? `${label} ` : ""}
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className={ri === active ? "on" : undefined}>
              {r.map((c, ci) => (
                <td key={ci}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {caption && <p className="note" style={{ marginTop: 5 }}>{caption}</p>}
    </div>
  );
}

export function PvpBadge({ flag, note }: { flag: PvpFlag; note?: string }) {
  const b = pvpBadge(flag);
  if (!b.text) return null;
  return (
    <span className={`badge ${b.tone}`} title={note || b.text}>
      {b.text}
    </span>
  );
}

export function SourceNote() {
  return null;
}
