"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import SentinelPanel from "./hidden/SentinelPanel";
import SpiritPanel from "./hidden/SpiritPanel";
import DronePanel from "./hidden/DronePanel";

type Sec = "sentinel" | "spirit" | "drone";

const SECS: { key: Sec; label: string }[] = [
  { key: "sentinel", label: "① 센티넬" },
  { key: "spirit", label: "② 기혼" },
  { key: "drone", label: "③ 드론" },
];

interface Props {
  draft: Draft;
  onDraft: (d: Draft) => void;
}

/**
 * 숨은 변수 — 스샷·동영상에서 자동으로 채워지는 값의 **수기 수정 창**.
 *
 * 2026-12-17 유저 지시: "기본 컨셉은 모든건 스샷이나 동영상에서 추출해서 입력하되, 잘못입력되거나
 * 누락된게 있으면 수기로 수정할수있는 창만 살려두고, 부수적인 정보테이블과 설명은 다 삭제"
 * — 세 탭 모두 입력창(과 드론의 계산 공격/HP·3기 합산·구사일생)만 남기고, 공개 데이터 표·원문
 * 설명·반영 줄·출처 줄은 화면에 싣지 않는다. 자동 추출 파이프라인과 엔진 계산은 그대로다.
 */
export default function HiddenVars({ draft, onDraft }: Props) {
  const [sec, setSec] = useState<Sec>("spirit");

  return (
    <div>
      <div className="tabs tabs3">
        {SECS.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`tab${sec === s.key ? " on" : ""}`}
            onClick={() => setSec(s.key)}
            aria-pressed={sec === s.key}
          >
            {s.label}
          </button>
        ))}
      </div>

      {sec === "sentinel" && <SentinelPanel draft={draft} onDraft={onDraft} />}
      {sec === "spirit" && <SpiritPanel draft={draft} onDraft={onDraft} />}
      {sec === "drone" && <DronePanel draft={draft} onDraft={onDraft} />}
    </div>
  );
}
