/**
 * 숨은 변수 UI 스모크 테스트 — 브라우저 없이 3탭을 서버 렌더해 런타임 오류를 잡는다.
 *   npx tsx scripts/smoke-hidden.tsx
 */
import React from "react";
import { renderToString } from "react-dom/server";
import HiddenVars from "../src/components/HiddenVars";
import SpiritPanel from "../src/components/hidden/SpiritPanel";
import DronePanel from "../src/components/hidden/DronePanel";
import SentinelPanel from "../src/components/hidden/SentinelPanel";
import { emptyDraft } from "../src/lib/draft";

let failed = 0;
function check(name: string, fn: () => string) {
  try {
    const html = fn();
    if (html.length < 200) throw new Error(`렌더 결과가 너무 짧습니다 (${html.length})`);
    console.log(`  ok   ${name} (${html.length}자)`);
  } catch (e) {
    failed++;
    console.log(`  FAIL ${name} — ${e instanceof Error ? e.message : String(e)}`);
  }
}

const draft = emptyDraft("나");
draft.spiritPicks = [{ id: 7, level: 13 }, { id: 4, level: 17 }, { id: 19, level: 23 }];
draft.dronePicks[0] = { id: 8, activeLv: 6, passives: [{ cat: 7, grade: "Orange", level: 4 }, { cat: 4, grade: "Green", level: 7 }] };
draft.sentinelPick = { id: 11, level: 150 };
draft.sentinel = "arc";
draft.cdSlots = [35, 7.5, 0];

const noop = () => {};

console.log("숨은 변수 렌더");
check("HiddenVars 전체", () => renderToString(React.createElement(HiddenVars, { draft, onDraft: noop })));
check("기혼 패널 (픽 3)", () => renderToString(React.createElement(SpiritPanel, { draft, onDraft: noop })));
check("드론 패널 (패시브 2)", () => {
  const html = renderToString(React.createElement(DronePanel, { draft, onDraft: noop }));
  /* 2026-12-17 유저 지시: 3기 합산 카드의 수동 대조 입력창·문구·반영 버튼은 UI에서 제거. 계산값 박스는 유지 */
  for (const gone of ["화면 표시 총공격", "화면 표시 총 HP", "무기 공격에", "계산값과 화면 표시가 같습니다"]) {
    if (html.includes(gone)) throw new Error(`3기 합산 카드에 '${gone}' 이 남아 있음`);
  }
  if (!html.includes("3기 합산") || !html.includes("총 공격력")) throw new Error("3기 합산 계산값 박스가 렌더되지 않음");
  return html;
});
check("센티넬 패널 (아크 라이트 · 종류/레벨만)", () => {
  const html = renderToString(React.createElement(SentinelPanel, { draft, onDraft: noop }));
  /* 2026-12-16 확정: 패시브 스킬은 스탯총람에 포함 → 입력창 없음 */
  if (html.includes("패시브 스킬 추가") || html.includes("센티넬 패시브 1 종류")) {
    throw new Error("패시브 스킬 슬롯 입력창이 남아 있음");
  }
  if (!html.includes("센티넬 Lv.") || !html.includes("스킬 5단계")) throw new Error("센티넬 레벨·스킬 단계가 렌더되지 않음");
  return html;
});
check(
  "빈 초안 렌더",
  () => renderToString(React.createElement(HiddenVars, { draft: emptyDraft("상대"), onDraft: noop })),
);

console.log("");
if (failed) {
  console.log(`결과: ${failed}건 실패`);
  process.exit(1);
}
console.log("결과: 렌더 전부 통과");
