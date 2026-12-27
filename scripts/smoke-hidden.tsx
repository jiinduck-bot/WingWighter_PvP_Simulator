/**
 * 숨은 변수 UI 스모크 테스트 — 브라우저 없이 3탭을 서버 렌더해 런타임 오류를 잡는다.
 *   npx tsx scripts/smoke-hidden.tsx
 *
 * 2026-12-17 유저 기준: "모든건 스샷/동영상에서 추출해서 입력하되, 잘못 입력되거나 누락된 게 있으면
 * 수기로 수정할 수 있는 창만 살려두고, 부수적인 정보 테이블과 설명은 다 삭제" — 세 탭에 입력창 말고
 * 남는 것은 드론의 계산 공격/HP·3기 합산·구사일생뿐이다.
 */
import React from "react";
import { renderToString } from "react-dom/server";
import HiddenVars from "../src/components/HiddenVars";
import ImageDrop from "../src/components/ImageDrop";
import SpiritPanel from "../src/components/hidden/SpiritPanel";
import DronePanel from "../src/components/hidden/DronePanel";
import SentinelPanel from "../src/components/hidden/SentinelPanel";
import { changeSentinel } from "../src/lib/sentinel-link";
import { draftToRaw, emptyDraft, loadMyDraft } from "../src/lib/draft";
import { visionSummary } from "../src/lib/parse-types";
import Simulator from "../src/components/Simulator";

let failed = 0;
/** React 가 텍스트 노드 사이에 넣는 `<!-- -->` 를 지워 문장 검사가 되게 한다 */
const plain = (html: string) => html.replace(/<!-- -->/g, "");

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

/** 공개 데이터 표·영문 원문·반영/설명 카드가 남아 있지 않은지 — 세 탭 공통 */
const BANNED = [
  "wtbl",
  "cardtext",
  "carden",
  "linkbox",
  "linkline",
  "badge off",
  "badge only",
  "PvP 미적용",
  "공식 데이터:",
  "wingfighter.uy.sg",
];
function assertLean(html: string, where: string) {
  for (const gone of BANNED) {
    if (html.includes(gone)) throw new Error(`${where}에 정보 표/설명/출처 '${gone}' 이 남아 있음`);
  }
}

const draft = emptyDraft("나");
draft.spiritPicks = [{ id: 7, level: 13 }, { id: 4, level: 17 }, { id: 19, level: 23 }];
draft.dronePicks[0] = {
  id: 8,
  activeLv: 6,
  passives: [
    { cat: 7, grade: "Orange", level: 4 },
    { cat: 4, grade: "Green", level: 7 },
    /* 2026-12-17 PvP 미적용 라벨 제거 검사용 — pvp="off" 계열 */
    { cat: 20, grade: "Green", level: 3 },
  ],
};
draft.sentinelPick = { id: 11, level: 150 };
draft.sentinel = "arc";
draft.cdSlots = [35, 7.5, 0];

const noop = () => {};

console.log("숨은 변수 렌더");
check("HiddenVars 전체 (입력창만)", () => {
  const html = renderToString(React.createElement(HiddenVars, { draft, onDraft: noop }));
  assertLean(html, "숨은 변수");
  /* 효과 요약 pill 줄·출처 줄은 없앴다 */
  for (const gone of ["PvP 채널", "→ Lv.", "원문에 표기된"]) {
    if (html.includes(gone)) throw new Error(`숨은 변수에 요약/출처 '${gone}' 이 남아 있음`);
  }
  if (!html.includes("① 센티넬") || !html.includes("② 기혼") || !html.includes("③ 드론")) {
    throw new Error("3탭이 렌더되지 않음");
  }
  return html;
});
check("5세트 효과 체크박스 — 기본 해제 / true 면 체크", () => {
  const offHtml = plain(renderToString(React.createElement(HiddenVars, { draft: emptyDraft("나"), onDraft: noop })));
  if (!/aria-label="5세트 효과"/.test(offHtml)) throw new Error("5세트 효과 체크박스가 없음");
  if (/<input[^>]*aria-label="5세트 효과"[^>]*checked=""/.test(offHtml)) throw new Error("기본값인데 체크되어 있음");
  const onHtml = plain(
    renderToString(React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), set5: true }, onDraft: noop })),
  );
  if (!/<input[^>]*aria-label="5세트 효과"[^>]*checked=""/.test(onHtml)) throw new Error("set5=true 인데 체크가 안 됨");
  return onHtml;
});
check("정복자 주무기 ×10 자동 판정 한 줄 — 체크박스 없음 (v7.17)", () => {
  const none = plain(renderToString(React.createElement(HiddenVars, { draft: emptyDraft("나"), onDraft: noop })));
  if (!none.includes("정복자 주무기 자동 감지 없음")) throw new Error("미판독 상태 문구가 없음");
  if (!none.includes("×10 미적용")) throw new Error("미적용 안내가 없음");
  if (/aria-label="정복자 메인건 ×10 기대값"/.test(none)) throw new Error("정복자 ×10 체크박스가 아직 남아 있음");
  if (/<input[^>]*type="checkbox"[^>]*>/.test(none.replace(/<input[^>]*aria-label="5세트 효과"[^>]*>/g, ""))) {
    throw new Error("5세트 효과 말고 다른 체크박스가 남아 있음");
  }

  const conqYellow = plain(
    renderToString(React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), setName: "conqueror", mainGrade: "yellow", conqX10: true }, onDraft: noop })),
  );
  if (!conqYellow.includes("정복자 주무기 자동 적용 — 정복자 세트 · 주무기 노랑 등급 → 메인건 ×10 자동 적용")) {
    throw new Error("정복자+노랑 자동 적용 문구가 없음");
  }
  if (/aria-label="정복자 메인건 ×10 기대값"/.test(conqYellow)) throw new Error("자동 적용 상태에 체크박스가 남아 있음");

  const conqRed = plain(
    renderToString(React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), setName: "conqueror", mainGrade: "red", conqX10: true }, onDraft: noop })),
  );
  if (!conqRed.includes("주무기 빨강 등급 → 메인건 ×10 자동 적용")) throw new Error("정복자+빨강 자동 적용 문구가 없음");

  const conqRainbow = plain(
    renderToString(React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), setName: "conqueror", mainGrade: "rainbow", conqX10: true }, onDraft: noop })),
  );
  if (!conqRainbow.includes("주무기 무지개 등급 → 메인건 ×10 자동 적용")) throw new Error("정복자+무지개 자동 적용 문구가 없음");

  const conqPurple = plain(
    renderToString(React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), setName: "conqueror", mainGrade: "purple", conqX10: false }, onDraft: noop })),
  );
  if (!conqPurple.includes("정복자 세트 감지 · 주무기 보라 등급 → ×10 미적용 (노랑 이상에서 자동 적용)")) {
    throw new Error("정복자+보라 미적용 문구가 없음");
  }

  const conqUnknown = plain(
    renderToString(React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), setName: "conqueror", conqX10: false }, onDraft: noop })),
  );
  if (!conqUnknown.includes("정복자 세트 감지 · 주무기 등급 미판독 → ×10 미적용")) throw new Error("정복자+등급 미판독 문구가 없음");

  const other = plain(
    renderToString(React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), setName: "destroyer", mainGrade: "yellow", conqX10: false }, onDraft: noop })),
  );
  if (!other.includes("파멸자 세트 감지 → ×10 미적용")) throw new Error("다른 세트 미적용 문구가 없음");
  if (/aria-label="정복자 메인건 ×10 기대값"/.test(other)) throw new Error("파멸자인데 체크박스가 남아 있음");
  return conqYellow + other + conqUnknown;
});
check("슬롯별 공격 속성 UI — 전체 기본 + 4슬롯 × 기본(전체)/물리/에너지 · 드론 안내", () => {
  /* 2026-12-19: 진형·장비 상세 자동 판독 값을 수기 확인·수정하는 박스
     2026-12-20: 01·02에 있던 공격 속성 선택을 이 박스의 '전체 기본'으로 이동 */
  const offHtml = plain(renderToString(React.createElement(HiddenVars, { draft: emptyDraft("나"), onDraft: noop })));
  for (const need of ["슬롯별 공격 속성", "전체 기본", "주무기", "윙건", "미사일", "전투기(드론)", "기본(전체)", "드론은 전투기 속성을 따릅니다"]) {
    if (!offHtml.includes(need)) throw new Error(`슬롯별 공격 속성 UI에 '${need}' 가 없음`);
  }
  if (!offHtml.includes('aria-label="전체 기본 속성"')) throw new Error("전체 기본 속성 그룹이 없음");
  if (!/<button[^>]*aria-pressed="true"[^>]*aria-label="전체 기본 물리"/.test(offHtml)) {
    throw new Error("전체 기본: 기본값인데 '물리' 가 선택 상태가 아님");
  }
  if (!offHtml.includes('aria-label="전체 기본 에너지"')) throw new Error("전체 기본 에너지 버튼이 없음");
  if (!offHtml.includes("위 전체 기본 속성(현재 물리)을 따름")) throw new Error("기본(전체) 이 따르는 전체 기본 안내가 없음");
  for (const slot of ["주무기", "윙건", "미사일", "전투기(드론)"]) {
    if (!offHtml.includes(`aria-label="${slot} 속성"`)) throw new Error(`${slot} 속성 그룹이 없음`);
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`<button[^>]*aria-pressed="true"[^>]*aria-label="${esc(slot)} 기본\\(전체\\)"`).test(offHtml)) {
      throw new Error(`${slot}: 기본값인데 '기본(전체)' 가 선택 상태가 아님`);
    }
    if (!offHtml.includes(`aria-label="${slot} 물리"`) || !offHtml.includes(`aria-label="${slot} 에너지"`)) {
      throw new Error(`${slot}: 물리/에너지 버튼이 없음`);
    }
  }
  /* mainAtkType=energy · 나머지 기본(전체) → 그 슬롯만 에너지 선택, 나머지는 기본(전체) 유지 */
  const onHtml = plain(
    renderToString(
      React.createElement(HiddenVars, { draft: { ...emptyDraft("나"), atkType: "energy", mainAtkType: "energy" }, onDraft: noop }),
    ),
  );
  if (!/<button[^>]*aria-pressed="true"[^>]*aria-label="주무기 에너지"/.test(onHtml)) throw new Error("mainAtkType=energy 인데 주무기 에너지가 선택 상태가 아님");
  if (/<button[^>]*aria-pressed="true"[^>]*aria-label="주무기 기본\(전체\)"/.test(onHtml)) throw new Error("주무기 에너지인데 기본(전체)도 선택 상태로 보임");
  if (!/<button[^>]*aria-pressed="true"[^>]*aria-label="윙건 기본\(전체\)"/.test(onHtml)) throw new Error("윙건은 기본(전체)여야 하는데 아님");
  if (!/<button[^>]*aria-pressed="true"[^>]*aria-label="전체 기본 에너지"/.test(onHtml)) throw new Error("atkType=energy 인데 전체 기본 에너지가 선택 상태가 아님");
  if (/<button[^>]*aria-pressed="true"[^>]*aria-label="전체 기본 물리"/.test(onHtml)) throw new Error("atkType=energy 인데 전체 기본 물리도 선택 상태로 보임");
  if (!onHtml.includes("위 전체 기본 속성(현재 에너지)을 따름")) throw new Error("기본(전체) 이 따르는 전체 공격 속성 안내가 없음");
  return onHtml;
});
check("기혼 패널 (픽 3 · 종류/레벨만)", () => {
  const html = plain(renderToString(React.createElement(SpiritPanel, { draft, onDraft: noop })));
  assertLean(html, "기혼 패널");
  /* 공개 데이터 스킬 설명(한글/영문 원문)·PvP 배지 카드·L1~L13 테이블·반영 줄 삭제 */
  for (const gone of ["스킬 1~13단계 전부", "엔진 연동", "자리표시자", "인연:", "조각"]) {
    if (html.includes(gone)) throw new Error(`기혼 패널에 상세 카드 '${gone}' 이 남아 있음`);
  }
  if (!html.includes("기혼 검색") || !html.includes("기혼") || !html.includes("Lv.")) {
    throw new Error("기혼 검색·레벨 입력이 렌더되지 않음");
  }
  if (!html.includes("성사") || !html.includes("Star Envoy")) throw new Error("기혼 픽 목록이 렌더되지 않음");
  if (!html.includes("스킬 3")) throw new Error("기혼 레벨에서 나온 스킬 단계가 표시되지 않음");
  return html;
});
check("드론 패널 (패시브 3)", () => {
  const html = plain(renderToString(React.createElement(DronePanel, { draft, onDraft: noop })));
  assertLean(html, "드론 패널");
  /* 3기 합산 카드의 수동 대조 입력창·문구·반영 버튼은 UI에서 제거. 계산값 박스는 유지 */
  for (const gone of ["화면 표시 총공격", "화면 표시 총 HP", "무기 공격에", "계산값과 화면 표시가 같습니다"]) {
    if (html.includes(gone)) throw new Error(`3기 합산 카드에 '${gone}' 이 남아 있음`);
  }
  for (const gone of ["표시 공격", "액티브 8단계 피해 배율", "기본 ", "영상 20지점", "프리셋으로 불러온 값"]) {
    if (html.includes(gone)) throw new Error(`드론 패널에 설명 '${gone}' 이 남아 있음`);
  }
  if (!html.includes("계산") || !html.includes("총 공격력")) throw new Error("계산 공격/HP 또는 3기 합산 계산값이 렌더되지 않음");
  /* 3기 합산 카드가 드론 탭의 마지막 요소 */
  const iSum = html.indexOf("3기 합산");
  const iCd = html.indexOf("구사일생");
  if (iSum < 0 || iCd < 0 || iSum < iCd) throw new Error("3기 합산 카드가 마지막 요소가 아님");
  const tail = html.slice(html.indexOf("총 HP"));
  if (tail.length > 400) throw new Error(`3기 합산 카드 뒤에 다른 내용이 남아 있음 (${tail.length}자)`);
  return html;
});
check("드론 패시브 placeholder — 계열 미확인 · 'k/5칸만 확정' 표시 (F3)", () => {
  const d = emptyDraft("나");
  d.dronePicks[0] = {
    id: 8,
    activeLv: 5,
    level: 133,
    star: 24,
    passives: [
      { cat: 7, grade: "Orange", level: 4 },
      { cat: null, grade: "Green", level: 2 },
      { cat: null, grade: null, level: null },
    ],
  };
  const html = plain(renderToString(React.createElement(DronePanel, { draft: d, onDraft: noop })));
  if (!html.includes("패시브 1/5칸만 확정")) throw new Error("'k/5칸만 확정' 표시가 없음");
  if (!html.includes("계열 미확인")) throw new Error("'계열 미확인' 선택지가 없음");
  if (!html.includes("등급 미확인") || !html.includes("Lv.?")) throw new Error("등급/레벨 미확인 선택지가 없음");
  if (!html.includes("미확인 — 계열·등급·레벨을 골라 주세요")) throw new Error("미확인 칸 안내가 없음");
  return html;
});
check("센티넬 패널 (아크 라이트 · 종류/레벨/패시브)", () => {
  const html = plain(renderToString(React.createElement(SentinelPanel, { draft, onDraft: noop })));
  assertLean(html, "센티넬 패널");
  /* 공개 액티브/고유 카드·DataTable·반영 줄 삭제, 패시브 입력 UI 신설 */
  for (const gone of ["공개 데이터의 스킬 1~5단계", "패시브 스킬 슬롯(아이콘)은", "초마다 공격력의"]) {
    if (html.includes(gone)) throw new Error(`센티넬 패널에 공개 데이터 카드 '${gone}' 이 남아 있음`);
  }
  if (!html.includes("센티넬 Lv.") || !html.includes("스킬 5단계")) throw new Error("센티넬 레벨·스킬 단계가 렌더되지 않음");
  /* 아크 라이트는 SR이지만 2026-12-17부터 전 등급 4칸 고정 */
  if (!html.includes("+ 패시브 칸 추가 (0/4)")) throw new Error("센티넬 패시브 슬롯 추가 버튼(SR 4칸 고정)이 없음");
  if (html.includes("(0/3)")) throw new Error("SR 센티넬에 3칸 제한이 남아 있음");
  /* 2026-12-18 유저 지시: '스탯총람 포함(계산 미반영)' 자리를 [변경분 스탯 연동] 토글 + 심플 안내 2줄로 교체 */
  if (html.includes("스탯총람 포함(계산 미반영)")) throw new Error("옛 문구 '스탯총람 포함(계산 미반영)'이 남아 있음");
  if (!html.includes("변경분 스탯 연동")) throw new Error("'변경분 스탯 연동' 토글이 없음");
  if (!/aria-label="변경분 스탯 연동"/.test(html)) throw new Error("변경분 스탯 연동 체크박스의 aria-label 이 없음");
  if (!/<input[^>]*type="checkbox"[^>]*aria-label="변경분 스탯 연동"[^>]*checked=""/.test(html)) throw new Error("변경분 스탯 연동 기본값이 ON(checked)이 아님");
  for (const need of [
    "초기 스탯에 포함된 값입니다. 여기서 바꾸면 기존 대비 차이(Δ)만 스탯에 반영됩니다.",
    "오인식 수정: 연동 끄기 → 실제 패시브 입력 → 연동 다시 켜기(새 기준점) 후 비교하세요.",
    "기준점과 같음 (Δ 0) — 스탯 변화 없음",
  ]) {
    if (!html.includes(need)) throw new Error(`스탯 연동 안내 문구 '${need}' 가 없음`);
  }
  return html;
});
check("센티넬 패시브 Δ 연동 — 바꾸면 Δ가 화면에 표시된다", () => {
  const base = emptyDraft("나");
  base.fields.healUp = "50";
  base.fields.healDown = "120";
  base.sentinelPick = {
    id: 11,
    level: 150,
    passives: [
      { grp: 17, grade: "Orange" as const, level: 10 },
      { grp: 17, grade: "Purple" as const, level: 10 },
      { grp: 14, grade: "Purple" as const, level: 10 },
      { grp: 18, grade: "Orange" as const, level: 10 },
    ],
  };
  base.baselineSentinelPassives = base.sentinelPick.passives!.map((p) => ({ ...p }));
  base.sentinelLink = true;
  /* 4번 칸 치료 약화(주황10 +100) → 치료 강화(주황10 +100): Δ 치료 강화 +100 · 치료 약화 −100 */
  const changed = {
    ...base,
    sentinelPick: {
      ...base.sentinelPick,
      passives: base.sentinelPick.passives!.map((p, i) => (i === 3 ? { grp: 17, grade: "Orange" as const, level: 10 } : p)),
    },
  };
  const html = plain(renderToString(React.createElement(SentinelPanel, { draft: changed, onDraft: noop })));
  if (!html.includes("스탯 반영 Δ:")) throw new Error("Δ 반영 요약이 표시되지 않음");
  if (!html.includes("치료 강화 +100%p") || !html.includes("치료 약화 -100%p")) {
    throw new Error("Δ 요약 값이 기대와 다름");
  }
  const offHtml = plain(
    renderToString(React.createElement(SentinelPanel, { draft: { ...changed, sentinelLink: false }, onDraft: noop })),
  );
  if (!offHtml.includes("연동 꺼짐 — 패시브를 고쳐도 스탯은 변하지 않습니다")) throw new Error("연동 OFF 안내가 없음");
  if (!/<input[^>]*type="checkbox"[^>]*aria-label="변경분 스탯 연동"/.test(offHtml)) throw new Error("OFF 상태 체크박스가 없음");
  if (/<input[^>]*aria-label="변경분 스탯 연동"[^>]*checked=""/.test(offHtml)) throw new Error("연동 OFF인데 체크박스가 켜져 있음");
  return html + offHtml.slice(0, 0);
});
check("센티넬 종류 변경 → 스탯 반영 Δ에 음수(−%p) 표시", () => {
  /* 2026-12-19 버그 수정: 종류를 바꾸면 기존 패시브만큼 스탯에서 즉시 차감되고 Δ에 −로 표시된다 */
  const base = emptyDraft("나");
  base.fields.healUp = "50";
  base.fields.healDown = "120";
  base.fields.crit = "30";
  base.sentinelPick = {
    id: 11,
    level: 150,
    passives: [
      { grp: 17, grade: "Orange" as const, level: 10 },
      { grp: 17, grade: "Purple" as const, level: 10 },
      { grp: 14, grade: "Purple" as const, level: 10 },
      { grp: 18, grade: "Orange" as const, level: 10 },
    ],
  };
  base.baselineSentinelPassives = base.sentinelPick.passives!.map((p) => ({ ...p }));
  base.sentinelLink = true;
  const changed = changeSentinel(base, 5, "rage");
  if (changed.fields.healUp !== "-130" || changed.fields.healDown !== "20") {
    throw new Error(`변경 직후 스탯 차감이 아님: healUp=${changed.fields.healUp} healDown=${changed.fields.healDown}`);
  }
  if ((changed.sentinelPick?.passives ?? []).length !== 0) throw new Error("변경 후 패시브 칸이 비워지지 않음");
  const html = plain(renderToString(React.createElement(SentinelPanel, { draft: changed, onDraft: noop })));
  for (const need of ["스탯 반영 Δ:", "치료 강화 -180%p", "명중률 -25%p", "치료 약화 -100%p", "+ 패시브 칸 추가 (0/4)"]) {
    if (!html.includes(need)) throw new Error(`종류 변경 후 UI에 '${need}' 가 없음`);
  }
  if (html.includes("기준점과 같음 (Δ 0)")) throw new Error("차감 뒤인데 'Δ 0' 문구가 보임");
  return html;
});
check("센티넬 패시브 4칸 (SSR) + 입력값 표시", () => {
  const d = {
    ...draft,
    sentinelPick: { id: 1, level: 150, passives: [{ grp: 2, grade: "Orange" as const, level: 10 }] },
    sentinel: "arc" as const,
  };
  const html = plain(renderToString(React.createElement(SentinelPanel, { draft: d, onDraft: noop })));
  if (!html.includes("+ 패시브 칸 추가 (1/4)")) throw new Error("SSR 센티넬 패시브 4칸이 아님");
  if (!html.includes("최대 HP +4000")) throw new Error("패시브 공개 수치(최대 HP 주황 Lv.10 +4000)가 표시되지 않음");
  if (!/aria-label="센티넬 패시브 1 계열"/.test(html)) throw new Error("패시브 계열 선택이 없음");
  if (!/aria-label="센티넬 패시브 1 등급"/.test(html)) throw new Error("패시브 등급 선택이 없음");
  if (!/aria-label="센티넬 패시브 1 레벨"/.test(html)) throw new Error("패시브 레벨 선택이 없음");
  return html;
});
check("센티넬 패시브 4칸 고정 (전 등급 — R·N·G)", () => {
  /* 2026-12-17 유저 지시: 등급(slots)과 무관하게 전 등급 4칸 고정 */
  for (const [id, slots] of [
    [12, 2],
    [17, 1],
    [20, 1],
  ] as const) {
    const d = { ...draft, sentinelPick: { id, level: 150 } };
    const html = plain(renderToString(React.createElement(SentinelPanel, { draft: d, onDraft: noop })));
    if (!html.includes("+ 패시브 칸 추가 (0/4)")) throw new Error(`센티넬 ${id}(slots ${slots})이 4칸 고정이 아님`);
    if (html.includes(`(0/${slots})`)) throw new Error(`센티넬 ${id}에 ${slots}칸 제한이 남아 있음`);
  }
  return "1".repeat(210);
});
check("센티넬·기혼 픽이 없어도 렌더", () => {
  const empty = emptyDraft("빈");
  const html =
    plain(renderToString(React.createElement(SentinelPanel, { draft: empty, onDraft: noop }))) +
    plain(renderToString(React.createElement(SpiritPanel, { draft: empty, onDraft: noop })));
  if (html.length < 400) throw new Error("빈 초안에서 렌더가 비었음");
  return html;
});
check("센티넬 패시브는 엔진 합산에 들어가지 않음", () => {
  const withP = {
    ...draft,
    sentinelPick: { id: 1, level: 150, passives: [{ grp: 2, grade: "Orange" as const, level: 10 }] },
  };
  const without = { ...draft, sentinelPick: { id: 1, level: 150 } };
  const a = JSON.stringify(draftToRaw(withP));
  const b = JSON.stringify(draftToRaw(without));
  if (a !== b) throw new Error("패시브 입력이 엔진 입력(raw)을 바꿈 — 이중 합산 위험");
  return "1".repeat(210);
});
check("로컬 저장값의 패시브 칸 복원", () => {
  /* loadMyDraft → 정규화 경로에서 패시브 칸이 살아남는지 */
  const store: Record<string, string> = {
    "wfpvp.me.v1": JSON.stringify({
      name: "나",
      fields: { cp: "1000000", hp: "500000" },
      sentinelPick: { id: 1, level: 150, passives: [{ grp: 2, grade: "Orange", level: 10 }] },
      sentinelLink: false,
      baselineSentinelPassives: [{ grp: 2, grade: "Orange", level: 10 }],
      sentinelFieldBase: { healUp: "50" },
      set5: true,
      setName: "conqueror",
      mainGrade: "yellow",
      conqX10: true,
      mainAtkType: "energy",
      wingAtkType: "weird",
    }),
  };
  const w = { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: () => {}, removeItem: () => {} } };
  const g = globalThis as unknown as { window?: unknown };
  g.window = w;
  try {
    const d = loadMyDraft();
    const p = d?.sentinelPick?.passives?.[0];
    if (!p || p.grp !== 2 || p.grade !== "Orange" || p.level !== 10) throw new Error("패시브 칸이 복원되지 않음");
    if (d?.sentinelPick?.id !== 1) throw new Error("센티넬 픽이 복원되지 않음");
    /* 2026-12-18: 센티넬 패시브 변경분 연동 상태도 저장·복원된다 */
    if (d?.sentinelLink !== false) throw new Error("연동 OFF 상태가 복원되지 않음");
    if (d?.baselineSentinelPassives?.[0]?.grp !== 2) throw new Error("연동 기준점이 복원되지 않음");
    if (d?.sentinelFieldBase?.healUp !== "50") throw new Error("Δ 원본값(fieldBase)이 복원되지 않음");
    /* 2026-12-18: 자동 판독으로 켜진 5세트 토글도 저장·복원된다 */
    if (d?.set5 !== true) throw new Error("5세트 토글 상태가 복원되지 않음");
    /* 2026-12-27 v7.17: 판독된 세트 이름·주무기 등급으로 정복자 ×10 자동 판정이 저장·복원된다 */
    if (d?.setName !== "conqueror" || d?.mainGrade !== "yellow" || d?.conqX10 !== true) {
      throw new Error("정복자 자동 판정(setName·mainGrade·conqX10)이 복원되지 않음");
    }
    /* 2026-12-19: 슬롯별 공격 속성도 저장·복원 — 이상한 값은 버리고 필드를 두지 않는다 */
    if (d?.mainAtkType !== "energy") throw new Error("슬롯별 공격 속성(mainAtkType)이 복원되지 않음");
    if (d?.wingAtkType !== undefined || "wingAtkType" in (d ?? {})) throw new Error("이상한 슬롯 값이 남음");
  } finally {
    delete g.window;
  }
  return "1".repeat(210);
});

check("업로드 화면 조건 안내 (해상도 무관·비율/가림 주의)", () => {
  /* 2026-12-17 유저 요청: 일반 폰은 해상도가 달라도 되고, 넓은 비율·분할/팝업·가림만 경고 */  const html = plain(
    renderToString(
      React.createElement(ImageDrop, {
        target: "me",
        title: "내 스탯 스샷·영상 올리기",
        sub: "스샷 2~3장 또는 비교 동영상 1개",
        onParsed: noop,
        aiConfigured: true,
      }),
    ),
  );
  for (const need of [
    "아이폰·갤럭시 세로 화면",
    "19:9~21:9",
    "해상도가 달라도 정상 인식",
    "폴드 펼친 화면",
    "태블릿",
    "화면 분할·팝업",
    "알림·플로팅 버튼",
  ]) {
    if (!html.includes(need)) throw new Error(`업로드 안내 문구에 '${need}' 가 없음`);
  }
  if (!html.includes("cap-hint-me")) throw new Error("안내 문구가 업로드 버튼의 aria-describedby 에 연결되지 않음");
  /* 경고는 짧은 안내 줄이어야 한다 — 큰 alert 박스로 올리지 않는다 */
  if (html.includes("alert warn")) throw new Error("안내가 alert 박스로 렌더됨(과함)");
  return html;
});

check("첫 화면 기본 탭 = 01 내 스탯 (2026-12-22 유저 지시)", () => {
  const html = plain(renderToString(React.createElement(Simulator)));
  if (!/<button[^>]*aria-current="step"[^>]*><b>01<\/b><span>내 스탯<\/span><\/button>/.test(html)) {
    throw new Error("첫 렌더에서 01 내 스탯 탭이 활성(aria-current=step)이 아님");
  }
  if (!html.includes("<i>01</i> 내 스탯") || !html.includes("내 스탯 스샷·영상 올리기")) {
    throw new Error("01 내 스탯 패널이 기본으로 보이지 않음");
  }
  if (html.includes("<i>02</i> 상대 스탯")) throw new Error("첫 화면에 02 상대 스탯 패널이 보임");
  return html;
});
check("픽셀 보정 요약 한 줄 (visionSummary — F5)", () => {
  const full = visionSummary({ vision: { rows: 3, corrected: 3, levels: "ok" }, sentinelVision: { rows: 1, corrected: 2 } });
  if (full !== "픽셀 보정 — 드론 3줄·3기 보정 · 센티넬 1줄·2칸 보정") throw new Error(`요약이 다름: ${full}`);
  const none = visionSummary({});
  if (none !== "픽셀 보정 — 드론 보정 0줄 · 센티넬 보정 0줄") throw new Error(`미보정 요약이 다름: ${none}`);
  const partial = visionSummary({ vision: { rows: 3, corrected: 3, nulls: 2 } });
  if (!partial.includes("미확인 2칸")) throw new Error(`미확인 칸 수가 요약에 없음: ${partial}`);
  return (full + " | " + none + " | " + partial).repeat(2);
});

console.log("");
if (failed) {
  console.log(`결과: ${failed}건 실패`);
  process.exit(1);
}
console.log("결과: 렌더 전부 통과");
