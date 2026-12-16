"use client";

import { useState } from "react";

/**
 * 숫자 칸(레벨 등) — 입력 중에는 친 글자를 그대로 보여 주고, 확정된 값만 위로 올린다.
 *
 * controlled number input 을 키 입력마다 clamp 하면 "1" 위에 "102" 를 치면 "1102" 가 되어
 * 200 으로 튄다(2026-12-16 라이브 확인). 그래서 편집 중 문자열을 따로 들고, blur 에서 정리한다.
 */
export default function LevelInput({
  value,
  onCommit,
  label,
  min = 1,
  max = 200,
  digits = 3,
}: {
  value: number;
  onCommit: (n: number) => void;
  label: string;
  min?: number;
  max?: number;
  digits?: number;
}) {
  const [txt, setTxt] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));

  return (
    <input
      className="fld-input"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={txt ?? String(value)}
      aria-label={label}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9]/g, "").slice(0, digits);
        setTxt(raw);
        const n = Number(raw);
        if (raw !== "" && Number.isFinite(n) && n >= min && n <= max) onCommit(n);
      }}
      onBlur={() => {
        if (txt !== null) {
          onCommit(clamp(Number(txt)));
          setTxt(null);
        }
      }}
    />
  );
}
