/**
 * 인게임 '속성 정보' 창 1:1 순서 검증
 *
 *   npm run verify:sheet
 *
 * 2026-12-16 유저 스샷 4장으로 확정한 행 순서를 코드·화면·판독 프롬프트가
 * 모두 같은 순서로 쓰는지, 그리고 참고 행(PvP 미반영)이 엔진 계산에
 * 새어 들어가지 않는지 확인한다.
 *
 *  [1] 창 행 66개 = PvP 39 + 참고 28 (헤더 전투력 포함)
 *  [2] `FIELDS` 배열 순서 = 인게임 순서(정본) · 라벨도 화면 표기 그대로
 *  [3] StatGrid 서버 렌더의 data-k 순서 = 인게임 순서, 섹션 표시줄 순서도 동일
 *  [4] 스탯 입력판에 '참고' 라벨 없음(2026-12-17 유저 지시) — 67행 모두 같은 모양,
 *      판독 누락 노란 박스는 2026-12-18 유저 지시로 PvP 항목뿐 아니라 67행 전부에 동일하게 적용(초기 빈 상태·채운 칸 제외)
 *  [5] 참고 값은 draftToRaw → 엔진 입력에 들어가지 않는다(계산 불변)
 *  [6] 판독 프롬프트 ①/② 표가 같은 순서·같은 표기를 쓴다
 *  [7] '와랑 중첩'은 화면에 없다
 */

import React from "react";
import { renderToString } from "react-dom/server";
import StatGrid from "../src/components/StatGrid";
import { draftToRaw, emptyDraft } from "../src/lib/draft";
import {
  FIELDS,
  VIEW_FIELDS,
  VIEW_KEYS,
  WINDOW_FIELDS,
  WINDOW_KEYS,
  windowRowsOf,
  type FieldKey,
} from "../src/lib/fields";
import { SHEET_KEYS } from "../src/lib/fields";
import { NUM_KEYS, SHEET_PROMPT, VIEW_NUM_KEYS, sanitizePlayer, sanitizeView } from "../src/lib/gemini-prompt";
import { missingWindowKeys } from "../src/lib/parse-types";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/**
 * 정본(canonical) — 인게임 '속성 정보' 창을 위에서 아래로 읽은 순서.
 * 2026-12-16 첨부 스샷 4장(1000018873 / 1000018875 / 1000018877 / 1000018879)의 표기 그대로.
 */
const CANON: { key: FieldKey; label: string; ref?: boolean }[] = [
  { key: "cp", label: "전투력" },
  // 기본 속성
  { key: "mainAtk", label: "메인건 공격" },
  { key: "wingAtk", label: "윙건 공격" },
  { key: "missileAtk", label: "미사일 공격" },
  { key: "hp", label: "HP" },
  // 전투 속성
  { key: "crit", label: "크리티컬률" },
  { key: "dodge", label: "회피율" },
  { key: "viewElecUp", label: "전기 강화", ref: true },
  { key: "burnUp", label: "연소 강화" },
  { key: "reflectUp", label: "반사 강화" },
  // 전투 저항
  { key: "critRes", label: "크리티컬 저항" },
  { key: "acc", label: "명중률" },
  { key: "viewElecDown", label: "전기 약화", ref: true },
  { key: "burnDown", label: "연소 약화" },
  { key: "viewReflectDown", label: "반사 약화", ref: true },
  // 특수 속성
  { key: "physBreak", label: "물리 방어 격파" },
  { key: "physDef", label: "물리 방어" },
  { key: "engBreak", label: "에너지 방어 격파" },
  { key: "engDef", label: "에너지 방어" },
  { key: "dmgUp", label: "최종 피해 증가" },
  { key: "dmgRed", label: "최종 피해 감소" },
  { key: "sentUp", label: "센티넬 강화" },
  { key: "sentDown", label: "센티넬 약화" },
  { key: "healUp", label: "치료 강화" },
  { key: "healDown", label: "치료 약화" },
  { key: "viewAllDmgUp", label: "모든 적 대한 데미지 증가", ref: true },
  { key: "allDmgDown", label: "모든 적에서 받은 데미지 감소" },
  { key: "pvpUp", label: "PVP 데미지" },
  { key: "pvpDown", label: "PVP 데미지 감소" },
  { key: "viewAirDmgUp", label: "대공 데미지 증가", ref: true },
  { key: "viewAirDmgDown", label: "공중 적에서 받은 데미지 감소", ref: true },
  { key: "viewGroundDmgUp", label: "대지/대해 데미지 증가", ref: true },
  { key: "viewGroundDmgDown", label: "지면/해면 적에서 받은 데미지 감소", ref: true },
  { key: "viewBossDmgUp", label: "보스에 대한 데미지 증가", ref: true },
  { key: "viewBossDmgDown", label: "보스에서 받은 데미지 감소", ref: true },
  { key: "viewMissileTakenDown", label: "미사일에서 받은 데미지 감소", ref: true },
  { key: "viewEliteDmgUp", label: "엘리트 적에 대한 데미지 증가", ref: true },
  { key: "viewEliteDmgDown", label: "엘리트 적에서 받은 데미지 감소", ref: true },
  { key: "viewNormalDmgUp", label: "일반 적에 대한 데미지 증가", ref: true },
  { key: "viewNormalDmgDown", label: "일반 적에서 받은 데미지 감소", ref: true },
  { key: "mainDmgUp", label: "메인건 데미지 증가" },
  { key: "viewMainTakenDown", label: "메인건에서 받은 데미지 감소", ref: true },
  { key: "wingDmgUp", label: "윙건 데미지 증가" },
  { key: "viewWingTakenDown", label: "윙건에서 받은 데미지 감소", ref: true },
  { key: "missileDmgUp", label: "미사일 데미지 증가" },
  { key: "mainAs", label: "메인건 공격 속도" },
  { key: "wingAs", label: "윙건 공격 속도" },
  { key: "missileAs", label: "미사일 공격 속도" },
  { key: "critDmg", label: "크리티컬 피해" },
  { key: "critDmgRes", label: "크리티컬 피해 감소" },
  { key: "viewMainCritRate", label: "메인건 크리티컬률", ref: true },
  { key: "viewMainCritRes", label: "메인 크리티컬 저항", ref: true },
  { key: "viewWingCritRate", label: "윙건 크리티컬률", ref: true },
  { key: "viewWingCritRes", label: "윙건 크리티컬 저항", ref: true },
  { key: "viewMissileCritRate", label: "미사일 크리티컬률", ref: true },
  { key: "viewMissileCritRes", label: "미사일 크리티컬 저항", ref: true },
  { key: "mainCritDmg", label: "메인건 크리티컬 데미지" },
  { key: "mainCritDmgRes", label: "메인건 크리티컬 데미지 감소" },
  { key: "wingCritDmg", label: "윙건 크리티컬 데미지" },
  { key: "wingCritDmgRes", label: "윙건 크리티컬 데미지 감소" },
  { key: "missileCritDmg", label: "미사일 크리티컬 데미지" },
  { key: "missileCritDmgRes", label: "미사일 크리티컬 데미지 감소" },
  { key: "viewAirAtk", label: "대공 공격", ref: true },
  { key: "viewGroundAtk", label: "대지/대해 공격", ref: true },
  { key: "viewBossAtk", label: "보스에 대한 공격", ref: true },
  { key: "viewEliteAtk", label: "엘리트 적에 대한 공격", ref: true },
  { key: "viewNormalAtk", label: "일반 적에 대한 공격", ref: true },
];

console.log("[1] 창 행 구성");
check(`창 행(헤더 전투력 포함) ${CANON.length}개 = WINDOW_FIELDS ${WINDOW_FIELDS.length}개`, WINDOW_FIELDS.length === CANON.length, `${WINDOW_FIELDS.length}`);
check(`PvP 항목 ${SHEET_KEYS.length}개 (39 기대)`, SHEET_KEYS.length === 39, String(SHEET_KEYS.length));
check(`참고 항목 ${VIEW_KEYS.length}개 (28 기대)`, VIEW_KEYS.length === 28, String(VIEW_KEYS.length));
check(
  `PvP ${SHEET_KEYS.length} + 참고 ${VIEW_KEYS.length} = 창 ${WINDOW_KEYS.length}`,
  SHEET_KEYS.length + VIEW_KEYS.length === WINDOW_KEYS.length,
  `${SHEET_KEYS.length}+${VIEW_KEYS.length}`,
);
check(
  `참고 행 ${CANON.filter((c) => c.ref).length}개가 CANON과 일치`,
  CANON.filter((c) => c.ref).length === VIEW_KEYS.length,
  String(CANON.filter((c) => c.ref).length),
);

console.log("\n[2] FIELDS 배열 순서 = 인게임 순서");
check(
  `키 순서 일치 (${WINDOW_KEYS.length}개)`,
  JSON.stringify(WINDOW_KEYS) === JSON.stringify(CANON.map((c) => c.key)),
  WINDOW_KEYS.map((k, i) => (k === CANON[i]?.key ? null : `${i}:${k}≠${CANON[i]?.key}`)).filter(Boolean).join(","),
);
const labelMiss = WINDOW_FIELDS.map((f, i) => (f.label === CANON[i].label ? null : `${f.key}: '${f.label}' ≠ '${CANON[i].label}'`)).filter(
  Boolean,
);
check("라벨이 인게임 표기 그대로", labelMiss.length === 0, labelMiss.slice(0, 4).join(" / "));
check(
  "참고 플래그 = CANON과 일치",
  WINDOW_FIELDS.every((f, i) => Boolean(f.ref) === Boolean(CANON[i].ref)),
);
check(
  `섹션 배정 (기본 ${windowRowsOf("basic").length} · 전투 ${windowRowsOf("combat").length} · 저항 ${
    windowRowsOf("resist").length
  } · 특수 ${windowRowsOf("special").length})`,
  windowRowsOf("basic").length === 4 &&
    windowRowsOf("combat").length === 5 &&
    windowRowsOf("resist").length === 5 &&
    windowRowsOf("special").length === CANON.length - 1 - 14,
);
const dupKeys = FIELDS.map((f) => f.key).filter((k, i, a) => a.indexOf(k) !== i);
check("키 중복 없음", dupKeys.length === 0, dupKeys.join(","));

console.log("\n[3] StatGrid 렌더 = 인게임 순서");
const draft = emptyDraft("나");
draft.fields.viewElecUp = "65.8"; // 참고 값이 있어도 계산에는 안 들어간다
const html = renderToString(React.createElement(StatGrid, { draft, onDraft: () => {}, side: "me" }));
const rendered = Array.from(html.matchAll(/data-k="([^"]+)"/g)).map((m) => m[1]);
check(
  `렌더 순서 = 닉네임 → 전투력 → 창 ${CANON.length}행`,
  JSON.stringify(rendered) === JSON.stringify(["name", ...CANON.map((c) => c.key)]),
  `${rendered.length}행: ${rendered.slice(0, 4).join(",")}…`,
);
const secOrder = Array.from(html.matchAll(/class="secbar"[\s\S]{0,200}?>([^<]+)</g)).map((m) => m[1].trim());
const secNames = Array.from(html.matchAll(/aria-label="(기본 속성|전투 속성|전투 저항|특수 속성)"/g)).map((m) => m[1]);
check(
  `섹션 표시줄 순서 (${secNames.join(" → ")})`,
  JSON.stringify(secNames) === JSON.stringify(["기본 속성", "전투 속성", "전투 저항", "특수 속성"]),
  secOrder.join(","),
);

console.log("\n[4] 스탯 입력판에 '참고' 라벨 없음");
const refChips = (html.match(/refchip/g) ?? []).length;
check("참고 칩 0개 (2026-12-17 라벨 제거)", refChips === 0, String(refChips));
check("ref 클래스 행 0개 — 67행 같은 모양", (html.match(/class="srow ref"/g) ?? []).length === 0);
check("StatGrid HTML에 '참고' 글자 없음", !html.includes("참고"));
const refRow = html.slice(html.indexOf('data-k="viewElecUp"') - 60, html.indexOf('data-k="viewElecUp"') + 400);
check("전기 강화 행은 라벨과 입력칸만", refRow.includes("전기 강화") && refRow.includes("srow-input") && !refRow.includes("참고"));
check("창 67행 모두 data-k 렌더", rendered.length === WINDOW_KEYS.length + 1, `${rendered.length}행`);

/* 누락 노란 박스는 PvP 영향 여부와 무관하게 창 67행 전부에 같은 모양으로 붙는다 (2026-12-18 유저 지시) */
const missOf = (html: string) =>
  Array.from(html.matchAll(/<(?:label|div)[^>]*>/g))
    .map((m) => m[0])
    .filter((tag) => /class="[^"]*\bsrow\b[^"]*\bmiss\b/.test(tag))
    .map((tag) => /data-k="([^"]+)"/.exec(tag)?.[1] ?? "?");
const missHtml = renderToString(
  React.createElement(StatGrid, { draft: emptyDraft("상대"), onDraft: () => {}, side: "enemy", missing: [...WINDOW_KEYS] }),
);
const missRows = missOf(missHtml);
check(
  `누락 노란 박스 = 창 ${WINDOW_KEYS.length}행 전부(PvP ${SHEET_KEYS.length} + 참고 ${VIEW_KEYS.length})`,
  missRows.length === WINDOW_KEYS.length &&
    VIEW_KEYS.some((k) => missRows.includes(k)) &&
    SHEET_KEYS.some((k) => missRows.includes(k)),
  `${missRows.length}개`,
);
/* 초기 빈 상태(missing 없음 — 업로드 전)에는 노란 박스가 없다 */
const initialHtml = renderToString(React.createElement(StatGrid, { draft: emptyDraft("상대"), onDraft: () => {}, side: "enemy" }));
check("초기 빈 상태(missing 없음) 노란 박스 0개", missOf(initialHtml).length === 0, String(missOf(initialHtml).length));
/* 이미 값이 채워진 칸은 missing 목록에 있어도 노란 박스가 아니다 */
const filledMissDraft = emptyDraft("상대");
filledMissDraft.fields.viewElecUp = "65.8";
const filledMissHtml = renderToString(
  React.createElement(StatGrid, { draft: filledMissDraft, onDraft: () => {}, side: "enemy", missing: [...WINDOW_KEYS] }),
);
const filledMissRows = missOf(filledMissHtml);
check(
  `채워진 칸(전기 강화)은 노란 박스 제외 — ${WINDOW_KEYS.length - 1}개`,
  filledMissRows.length === WINDOW_KEYS.length - 1 && !filledMissRows.includes("viewElecUp"),
  `${filledMissRows.length}개`,
);
/* 라우트·클라이언트가 쓰는 누락 계산도 창 67행 기준(PvP 39 + 참고 28) */
const missSide = sanitizePlayer({ position: "only", cp: 100, view: { viewElecUp: 65.8 } });
const missKeys = missingWindowKeys(missSide);
check(
  `missingWindowKeys = 창 67행 중 채워진 2행 제외 ${WINDOW_KEYS.length - 2}개`,
  missKeys.length === WINDOW_KEYS.length - 2 && !missKeys.includes("cp") && !missKeys.includes("viewElecUp") && missKeys.includes("viewElecUp") === false,
  `${missKeys.length}개`,
);
check("missingWindowKeys 에 참고 행(viewAirAtk) 포함", missKeys.includes("viewAirAtk"), String(missKeys.length));

console.log("\n[5] 참고 값은 엔진 입력에 들어가지 않는다 (v6: 무기별 피감 3행 · v6.1: 무기별 크리률·저항 6행은 엔진 반영)");
const filled = emptyDraft("나");
for (const f of FIELDS) filled.fields[f.key] = f.int ? "1234" : "12.5";
const rawFilled = draftToRaw(filled) as Record<string, unknown>;
const leak = VIEW_KEYS.filter((k) => k in rawFilled);
check("draftToRaw 결과에 참고 키 없음", leak.length === 0, leak.join(","));
/* v6 ⑥: ‘메인/윙/미사일에서 받은 데미지 감소’ 3행은 PvP 계산에 실제로 들어간다.
   v6.1: 무기별 크리티컬률·저항 6행도 특수속성 항으로 엔진에 들어간다. */
const ENGINE_VIEW_KEYS: string[] = [
  "viewMainTakenDown", "viewWingTakenDown", "viewMissileTakenDown",
  "viewMainCritRate", "viewWingCritRate", "viewMissileCritRate",
  "viewMainCritRes", "viewWingCritRes", "viewMissileCritRes",
  /* v7.0: 공개 PvP 피해식의 대공 쌍(대공 피증·공중 피감)·모든 적 피증 행 → 엔진 입력(airUp/airDown/pubAllUp) */
  "viewAirDmgUp", "viewAirDmgDown", "viewAllDmgUp",
  /* v7.3: 드론 원소 강화·약화(전기 강화·전기 약화) · 반사 약화 → 엔진 입력(panelElecUp/elecDown/reflectDown) */
  "viewElecUp", "viewElecDown", "viewReflectDown",
];
const refOnlyView = (VIEW_KEYS as string[]).filter((k) => !ENGINE_VIEW_KEYS.includes(k));
const base = emptyDraft("나");
for (const k of SHEET_KEYS) base.fields[k] = filled.fields[k];
const withView = { ...base, fields: { ...base.fields } };
for (const k of refOnlyView) (withView.fields as Record<string, string>)[k] = "999";
check(
  "참고 값만 바꿔도 엔진 입력 동일(무기별 피감·크리률·저항 + v7.0 대공·전체 + v7.3 전기·반사 12행 제외)",
  JSON.stringify(draftToRaw(base)) === JSON.stringify(draftToRaw(withView)),
);
const withDown = { ...base, fields: { ...base.fields, viewMainTakenDown: "3", viewWingTakenDown: "5", viewMissileTakenDown: "8" } };
const rawDown = draftToRaw(withDown) as Record<string, unknown>;
check(
  "v6: 무기별 받는 피해 감소 3행 → 엔진 입력(main/wing/missile)",
  rawDown.mainDmgDown === 3 && rawDown.wingDmgDown === 5 && rawDown.missileDmgDown === 8,
  `${String(rawDown.mainDmgDown)}/${String(rawDown.wingDmgDown)}/${String(rawDown.missileDmgDown)}`,
);
const withCrit = { ...base, fields: { ...base.fields, viewMainCritRate: "38.4", viewWingCritRate: "18.6", viewMissileCritRate: "37.8", viewMainCritRes: "23", viewWingCritRes: "0", viewMissileCritRes: "22" } };
const rawCrit = draftToRaw(withCrit) as Record<string, unknown>;
check(
  "v6.1: 무기별 크리티컬률·저항 6행 → 엔진 입력(main/wing/missile)",
  rawCrit.mainCritRate === 38.4 && rawCrit.wingCritRate === 18.6 && rawCrit.missileCritRate === 37.8 &&
    rawCrit.mainCritRes === 23 && rawCrit.missileCritRes === 22,
  `${String(rawCrit.mainCritRate)}/${String(rawCrit.wingCritRate)}/${String(rawCrit.missileCritRate)} · ${String(rawCrit.mainCritRes)}/${String(rawCrit.wingCritRes)}/${String(rawCrit.missileCritRes)}`,
);
check(`참고 값은 초안에 저장된다 (${filled.fields.viewElecUp})`, filled.fields.viewElecUp === "12.5");

console.log("\n[6] 판독 프롬프트 = 같은 순서·같은 표기");
check("VIEW_NUM_KEYS 순서 = VIEW_KEYS", JSON.stringify(VIEW_NUM_KEYS) === JSON.stringify(VIEW_KEYS));
const coreOrderInPrompt = CANON.filter((c) => !c.ref).map((c) => c.label);
let cursor = -1;
const outOfOrder = coreOrderInPrompt.filter((label) => {
  const at = SHEET_PROMPT.indexOf(label, cursor + 1);
  if (at <= cursor) return true;
  cursor = at;
  return false;
});
check("프롬프트 ① 표가 인게임 순서", outOfOrder.length === 0, outOfOrder.join(", "));
const viewOrderInPrompt = CANON.filter((c) => c.ref).map((c) => c.label);
cursor = SHEET_PROMPT.indexOf("## ② 참고 항목");
const viewOut = viewOrderInPrompt.filter((label) => {
  const at = SHEET_PROMPT.indexOf(label, cursor + 1);
  if (at <= cursor) return true;
  cursor = at;
  return false;
});
check("프롬프트 ② 표가 인게임 순서", viewOut.length === 0, viewOut.join(", "));
check(`프롬프트가 NUM_KEYS ${NUM_KEYS.length}개를 모두 담는다`, NUM_KEYS.every((k) => SHEET_PROMPT.includes(k)));
const parsed = sanitizePlayer({
  position: "only",
  view: { viewElecUp: "65.8", viewAirAtk: 1920, viewGroundAtk: 0 },
});
check(
  "참고 값 정리 (65.8 · 대공공격 1920 · 대지/대해 0)",
  parsed.view?.viewElecUp === 65.8 && parsed.view?.viewAirAtk === 1920 && parsed.view?.viewGroundAtk === 0,
  JSON.stringify(parsed.view?.viewElecUp) + "/" + JSON.stringify(parsed.view?.viewAirAtk),
);
check(
  "참고 행이 비어 있으면 전부 null (28칸)",
  Object.values(sanitizeView(undefined)).every((v) => v === null) && Object.keys(sanitizeView(undefined)).length === VIEW_KEYS.length,
);

console.log("\n[7] 와랑 중첩은 화면에 없다");
check("StatGrid에 '와랑' 없음", !html.includes("와랑"));
check("StatGrid 안내문은 인게임 순서만 안내", html.includes("인게임 <b>속성 정보</b> 창과 같은 순서"));
check("StatGrid에 게임 창에 없는 내부 값(빈 슬롯·전투기 1발) 없음", !html.includes("무기 미장착") && !html.includes("전투기 1발"));
/* 2026-12-20: 공격 속성 [물리 | 에너지] 선택 UI는 01·02에서 빠지고 03 숨은 변수 '전체 기본'으로 이동 */
check(
  "StatGrid에 공격 속성 선택 UI 없음",
  !html.includes('aria-label="공격 속성"') &&
    !html.includes('role="group" aria-label="공격 속성"') &&
    !html.includes("물리 방어 격파 ↔ 상대 물리 방어") &&
    !html.includes("에너지 방어 격파 ↔ 상대 에너지 방어"),
);
check(
  "StatGrid 안내문 다음 바로 기본 속성 섹션",
  html.indexOf("인게임 <b>속성 정보</b> 창과 같은 순서") < html.indexOf('aria-label="기본 속성"'),
);

console.log("");
if (failed) {
  console.log(`결과: ${failed}건 실패`);
  process.exit(1);
}
console.log("결과: 스탯창 순서·참고 행·엔진 분리 전부 통과");
