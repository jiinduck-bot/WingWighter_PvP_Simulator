"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import { META } from "@/lib/wf-db";
import SentinelPanel from "./hidden/SentinelPanel";
import SpiritPanel from "./hidden/SpiritPanel";
import DronePanel from "./hidden/DronePanel";
import { droneEffects, spiritEffects } from "@/lib/draft";

type Sec = "sentinel" | "spirit" | "drone";

const SECS: { key: Sec; label: string; hint: string }[] = [
  { key: "sentinel", label: "① 센티넬", hint: "21종" },
  { key: "spirit", label: "② 기혼", hint: "45종" },
  { key: "drone", label: "③ 드론", hint: "27종" },
];

interface Props {
  draft: Draft;
  onDraft: (d: Draft) => void;
}

/**
 * 숨은 변수 — 스탯 화면에 없는 값.
 * 공식 데이터(wingfighter.uy.sg)를 그대로 싣고, 엔진이 모델링하는 효과만 자동 반영한다.
 */
export default function HiddenVars({ draft, onDraft }: Props) {
  const [sec, setSec] = useState<Sec>("spirit");
  const sp = spiritEffects(draft);
  const dr = droneEffects(draft);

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
            <small>{s.hint}</small>
          </button>
        ))}
      </div>

      {sec === "sentinel" && <SentinelPanel draft={draft} onDraft={onDraft} />}
      {sec === "spirit" && <SpiritPanel draft={draft} onDraft={onDraft} />}
      {sec === "drone" && <DronePanel draft={draft} onDraft={onDraft} />}

      {(sp.length > 0 || dr.length > 0) && (
        <div className="pillrow" style={{ marginTop: 10 }}>
          {sp.map((e, i) => (
            <span key={`s${i}`} className="mini">
              {e.label} → {e.value}
            </span>
          ))}
          {dr.map((e, i) => (
            <span key={`d${i}`} className="mini">
              {e.label} → {e.value}
            </span>
          ))}
          <span className="mini">
            센티넬 → {draft.sentinelPick?.id ? `${draft.sentinelPick.id} · ${draft.sentinel}` : draft.sentinel}
          </span>
        </div>
      )}

      <p className="note" style={{ whiteSpace: "normal", marginTop: 8, lineHeight: 1.5 }}>
        공식 데이터: wingfighter.uy.sg (게임 v{META.gameVersion ?? "?"} · 데이터 갱신 {META.dataUpdated ?? "?"} · 수집{" "}
        {META.fetchedAt}) — 기혼 {META.counts.spirits} · 드론 {META.counts.drones} · 패시브 {META.counts.passives} · 센티넬{" "}
        {META.counts.sentinels}. PvP 채널은 {META.pvp.channels}개 중 {META.pvp.live}개만 적용됩니다. 원문에 표기된
        미적용 항목은 <b>(PvP 미적용)</b>, PvP 전용은 <b>(PvP 전용)</b>으로 표시합니다.
      </p>
    </div>
  );
}
