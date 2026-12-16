/**
 * 숨은 변수 공식 데이터 검증 — `npm run verify:wfdb`
 *
 * 확인하는 것
 *  1) 원본 개수(기혼 45 · 드론 27 · 패시브 23 · 센티넬 21)와 PvP 플래그
 *  2) 기혼 레벨→스킬 단계, 원문 문장의 {n} 치환값
 *  3) 실측과 맞아떨어지는지: 수령 Lv17=35%, 광룡 Lv23=18%, 성사 Lv13=스킬3·35%, 무당벌레 Lv32=13.75%
 *  4) 공식 픽 → 엔진 입력(전투 피감·비상 리페어·성사·드론 쿨·구사일생·센티넬 키)
 *  5) 스샷/영상 이름 매칭(한국어·영문) — 기혼 45 · 드론 27 · 센티넬 21 · 패시브 23 전수 한글 매핑
 *  6) 프리셋 12개가 이 데이터 레이어 때문에 바뀌지 않았는지(초안 없이 만든 raw 와 무관)
 */

import assert from "node:assert/strict";
import { draftToRaw, emptyDraft } from "../src/lib/draft";
import {
  DRONE_BY_ID,
  PASSIVE_BY_CAT,
  SENTINEL_BY_ID,
  SENTINEL_PASSIVES,
  SPIRIT_BY_ID,
  WF,
  passiveRow,
  sentinelPassiveText,
  sentinelPassiveVal,
  skillLevelOf,
  spiritSkillText,
} from "../src/lib/wf-db";
import {
  cooldownCutSum,
  engineKeyOfSentinel,
  officialDronePatch,
  officialSpiritPatch,
  sentinelSkillLevel,
  type DronePick,
} from "../src/lib/wf-engine-link";
import { matchDrone, matchPassive, matchSentinel, matchSentinelPassive, matchSpirit } from "../src/lib/wf-match";
import {
  KO_DRONE_NAME,
  KO_PASSIVE_NAME,
  KO_SENTINEL_NAME,
  KO_SENTINEL_PASSIVE_NAME,
  KO_SPIRIT_NAME,
  NAME_TOTALS,
} from "../src/lib/wf-names";
import { DRONE_GRADES, DRONE_STATS, droneStat, starActiveLv, starStatPct } from "../src/lib/drone-stats";
import { dronePickTotals } from "../src/lib/draft";
import { sentinelApply } from "../src/lib/wf-engine-link";
import { matchup, reduceS } from "../src/lib/sim-engine";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
function near(a: number | undefined, b: number, eps = 1e-9) {
  return a !== undefined && Math.abs(a - b) <= eps;
}

console.log("1. 원본 개수·출처");
check("기혼 45", WF.spirits.length === 45, String(WF.spirits.length));
check("드론 27", WF.drones.length === 27, String(WF.drones.length));
check("패시브 23", WF.passives.length === 23, String(WF.passives.length));
check("센티넬 21", WF.sentinels.length === 21, String(WF.sentinels.length));
check("출처 표기", WF.meta.source.includes("wingfighter.uy.sg"));
check("PvP 채널 63/142", WF.meta.pvp.live === 63 && WF.meta.pvp.channels === 142, JSON.stringify(WF.meta.pvp));

console.log("2. PvP 적용 여부 (원문 문구 기준)");
check("Fireball(보스 피해) = PvP 미적용", SPIRIT_BY_ID.get(44)?.pvp === "off");
check("Ladybug = PvP 전용", SPIRIT_BY_ID.get(37)?.pvp === "only");
check("성사 = PvP 적용", SPIRIT_BY_ID.get(7)?.pvp === "on");
const offPassives = WF.passives.filter((p) => p.pvp === "off").map((p) => p.name);
check(
  "드론 패시브 5종 미적용 (Giant Bullet·Explosive Shell·Armor Piercer·Tracking Bomb·Jamming Shot)",
  ["Giant Bullet", "Explosive Shell", "Armor Piercer", "Tracking Bomb", "Jamming Shot"].every((n) => offPassives.includes(n)),
  offPassives.join(","),
);
check("Overload Strike(보스) = 미적용", PASSIVE_BY_CAT.get(8)?.pvp === "off");
check("Cheating Death = 적용(PvP 전용 문구)", PASSIVE_BY_CAT.get(7)?.pvp === "on");
check("Arcglow 힐 = PvP 전용 표기", SENTINEL_BY_ID.get(11)?.pvp === "only");
check("Celestial Array = PvP 적용", SENTINEL_BY_ID.get(6)?.pvp === "on");

console.log("3. 기혼 레벨 → 스킬 단계·문장");
check("Lv0 → 스킬1", skillLevelOf(0) === 1);
check("Lv4 → 스킬1", skillLevelOf(4) === 1);
check("Lv13 → 스킬3", skillLevelOf(13) === 3);
check("Lv60 → 스킬13", skillLevelOf(60) === 13);
const star = SPIRIT_BY_ID.get(7)!;
check("성사 스킬3 = 연소 피해 35%", star.skillLevels[2][0] === "35%", star.skillLevels[2][0]);
check("성사 스킬13 = 85%", star.skillLevels[12][0] === "85%", star.skillLevels[12][0]);
check("성사 Lv13 문장에 35%·5중첩", spiritSkillText(star, 3).includes("35% burning damage boost") && spiritSkillText(star, 3).includes("up to 5 times"));
check("성사 스킬 13단계", star.skillLevels.length === 13);

console.log("4. 실측 보정값과 공식값 일치");
const aqua = SPIRIT_BY_ID.get(4)!;
const berserk = SPIRIT_BY_ID.get(19)!;
const ladybug = SPIRIT_BY_ID.get(37)!;
check("수령 스킬4( Lv17 ) = 최종 피해 감소 35%", aqua.skillLevels[3][1] === "35%", aqua.skillLevels[3][1]);
check("광룡 스킬5( Lv23 ) = 18%", berserk.skillLevels[4][0] === "18%", berserk.skillLevels[4][0]);
check("광룡 스킬13 = 34%", berserk.skillLevels[12][0] === "34%");
check("무당벌레 스킬7( Lv32 ) = 13.75%", ladybug.skillLevels[6][1] === "13.75%", ladybug.skillLevels[6][1]);

console.log("5. 공식 픽 → 엔진 입력");
const d = emptyDraft("나");
d.spiritPicks = [
  { id: 4, level: 17 },
  { id: 19, level: 23 },
];
const raw = draftToRaw(d);
check("수령35 + 광룡18 = 전투 피감 53", raw.battleDr === 53, String(raw.battleDr));
check("성사 없으면 seongsa 미설정", raw.seongsa === undefined);
check("드론 없으면 쿨 3.0", raw.droneCd === 3.0, String(raw.droneCd));

const d2 = emptyDraft("나");
d2.spiritPicks = [{ id: 7, level: 13 }];
d2.dronePicks[0] = { id: 8, activeLv: 8, passives: [{ cat: 7, grade: "Orange", level: 7 }] };
const raw2 = draftToRaw(d2);
check("성사 → seongsa 1", raw2.seongsa === 1);
check("성사 → 드론쿨 1.9", raw2.droneCd === 1.9, String(raw2.droneCd));
check("구사일생 35%(주황7)", Array.isArray(raw2.cdSlots) && raw2.cdSlots[0] === 35, JSON.stringify(raw2.cdSlots));

const d3 = emptyDraft("나");
d3.spiritPicks = [{ id: 37, level: 32 }];
check("무당벌레 → 비상 리페어 13.75", draftToRaw(d3).repair === 13.75, String(draftToRaw(d3).repair));

const d4 = emptyDraft("나");
d4.dronePicks[0] = { id: 8, activeLv: 1, passives: [{ cat: 4, grade: "Orange", level: 7 }] };
const raw4 = draftToRaw(d4);
check("쿨감 35% → 드론 쿨 1.95", near(raw4.droneCd as number, 1.95), String(raw4.droneCd));

console.log("6. 드론 패시브 1~7레벨 (원본 L1·L7 + 보간 표시)");
const cd = PASSIVE_BY_CAT.get(7)!;
const orangeL1 = passiveRow(cd, "Orange", 1)!;
const orangeL7 = passiveRow(cd, "Orange", 7)!;
check("Cheating Death 주황 L1 = 15%", orangeL1.vals[0] === "15%", orangeL1.vals[0]);
check("Cheating Death 주황 L7 = 35%", orangeL7.vals[0] === "35%", orangeL7.vals[0]);
check("L1·L7 은 보간 아님", !orangeL1.interp && !orangeL7.interp);
const blueL2 = passiveRow(cd, "Blue", 2)!;
check("파랑 L2 는 보간값 표시", blueL2.interp === true, JSON.stringify(blueL2));
check("파랑 L4 는 인게임 실측 7.5%", passiveRow(cd, "Blue", 4)!.vals[0] === "7.5%" && passiveRow(cd, "Blue", 4)!.measured === true);
check("파랑 L5 는 인게임 실측 8%", passiveRow(cd, "Blue", 5)!.vals[0] === "8%");
check("보라 L6 는 인게임 실측 12%", passiveRow(cd, "Purple", 6)!.vals[0] === "12%", passiveRow(cd, "Purple", 6)!.vals[0]);
check("초록 L6 은 인게임 실측 5.5%", passiveRow(cd, "Green", 6)!.vals[0] === "5.5%");
const cooldownCut = PASSIVE_BY_CAT.get(4)!;
check("Cooldown Cut 초록 L1 2% / L7 14%", passiveRow(cooldownCut, "Green", 1)!.vals[0] === "2%" && passiveRow(cooldownCut, "Green", 7)!.vals[0] === "14%");
check("Cooldown Cut 초록 L4 = 8%(정수 보간)", passiveRow(cooldownCut, "Green", 4)!.vals[0] === "8%", passiveRow(cooldownCut, "Green", 4)!.vals[0]);
const picks: DronePick[] = [{ id: 8, activeLv: 1, passives: [{ cat: 4, grade: "Green", level: 7 }, { cat: 4, grade: "Blue", level: 7 }] }];
check("쿨감 합계 14+21=35", cooldownCutSum(picks) === 35, String(cooldownCutSum(picks)));

console.log("6b. 인게임 실측 대조 (유저 드론 영상 20지점)");
const dmgBoost = PASSIVE_BY_CAT.get(5)!;
check("드론 데미지 향상 초록 L3 = 4%", passiveRow(dmgBoost, "Green", 3)!.vals[0] === "4%");
check("드론 데미지 향상 파랑 L4 = 7% (선형 8% → 실측 채택)", passiveRow(dmgBoost, "Blue", 4)!.vals[0] === "7%");
check("고폭 탄환 주황 L6 = 190%", passiveRow(PASSIVE_BY_CAT.get(20)!, "Orange", 6)!.vals[0] === "190%");
check("고폭 탄환 보라 L5 = 160%", passiveRow(PASSIVE_BY_CAT.get(20)!, "Purple", 5)!.vals[0] === "160%");
check("물리 피해 증가 파랑 L4 = 16%", passiveRow(PASSIVE_BY_CAT.get(10)!, "Blue", 4)!.vals[0] === "16%");
check("물리 피해 증가 초록 L5 = 15%", passiveRow(PASSIVE_BY_CAT.get(10)!, "Green", 5)!.vals[0] === "15%");
check("에너지 피해 증가 파랑 L5 = 20%", passiveRow(PASSIVE_BY_CAT.get(11)!, "Blue", 5)!.vals[0] === "20%");
check("에너지 피해 증가 초록 L3 = 9%", passiveRow(PASSIVE_BY_CAT.get(11)!, "Green", 3)!.vals[0] === "9%");
check("반사 데미지 향상 파랑 L6 = 18%", passiveRow(PASSIVE_BY_CAT.get(2)!, "Blue", 6)!.vals[0] === "18%");
check("반사 데미지 향상 초록 L3 = 6%", passiveRow(PASSIVE_BY_CAT.get(2)!, "Green", 3)!.vals[0] === "6%");
check("드론에 받은 데미지 감소 주황 L4 = 14%", passiveRow(PASSIVE_BY_CAT.get(6)!, "Orange", 4)!.vals[0] === "14%");
check("탄도 개량 초록 L4 = 10%", passiveRow(PASSIVE_BY_CAT.get(17)!, "Green", 4)!.vals[1] === "10%");
check("탄환 증폭 초록 L4 = 12%", passiveRow(PASSIVE_BY_CAT.get(18)!, "Green", 4)!.vals[0] === "12%");
check("탄환 증폭 파랑 L3 = 12%", passiveRow(PASSIVE_BY_CAT.get(18)!, "Blue", 3)!.vals[0] === "12%");
check("폭발 장전 초록 L6 = 18%", passiveRow(PASSIVE_BY_CAT.get(19)!, "Green", 6)!.vals[0] === "18%");
check("보스 데미지 증가 초록 L6 = 9%", passiveRow(PASSIVE_BY_CAT.get(8)!, "Green", 6)!.vals[0] === "9%");
check("실측 지점 20개 표기", WF.meta.measuredPassivePoints === 20, String(WF.meta.measuredPassivePoints));

console.log("7. 센티넬 → 엔진 키");
check("Arcglow → arc (아크 라이트)", engineKeyOfSentinel(11) === "arc");
check("Doomblast → rage (격노의 살육)", engineKeyOfSentinel(5) === "rage");
check("Celestial Array → sky (천공의 기기)", engineKeyOfSentinel(6) === "sky");
check("Rageflame → other", engineKeyOfSentinel(7) === "other");
check("스킬 게이트 Lv.1/20/40/60/80", [1, 20, 40, 60, 80].map(sentinelSkillLevel).join(",") === "1,2,3,4,5");
check("Arcglow 스킬5 = 회복 600%", SENTINEL_BY_ID.get(11)!.dam[4] === 6, String(SENTINEL_BY_ID.get(11)!.dam[4]));
check("Celestial Array 스킬5 = 피해 2330%", SENTINEL_BY_ID.get(6)!.dam[4] === 23.3);

console.log("7b. 기혼 한국어명 (영상 30종 + 유저 제공 15종 = 45종 전부)");
check("환령견 → Phantom Dog", matchSpirit("환령견") === 1, String(matchSpirit("환령견")));
check("용제 → 2", matchSpirit("용제") === 2);
check("전희 → 3", matchSpirit("전희") === 3);
check("선령 → Faeling(6)", matchSpirit("선령") === 6, String(matchSpirit("선령")));
check("암월 → 8", matchSpirit("암월") === 8);
check("설녀 → 11", matchSpirit("설녀") === 11);
check("와황 → Toad Lord(13)", matchSpirit("와황") === 13, String(matchSpirit("와황")));
check("익룡 → 14", matchSpirit("익룡") === 14);
check("강철 발톱 → 18", matchSpirit("강철 발톱") === 18);
check("칼날 날개 → 22", matchSpirit("칼날 날개") === 22);
check("거신병 → 31", matchSpirit("거신병") === 31);
check("혹요석 → 40", matchSpirit("혹요석") === 40);
check("궁수자리 → Sagittarius(7)", matchDrone("궁수자리") === 7, String(matchDrone("궁수자리")));
check("구사일생 → Cheating Death(7)", matchPassive("구사일생") === 7, String(matchPassive("구사일생")));
check("고폭 탄환 → Explosive Shell(20)", matchPassive("고폭 탄환") === 20);
check("한국어명 45종(전부)", Object.keys(KO_SPIRIT_NAME).length === 45, String(Object.keys(KO_SPIRIT_NAME).length));
check("불꽃 송곳 → Flame Stinger(5)", matchSpirit("불꽃 송곳") === 5, String(matchSpirit("불꽃 송곳")));
check("금익 → 10", matchSpirit("금익") === 10);
check("폭룡 → 12", matchSpirit("폭룡") === 12);
check("마안 → 15", matchSpirit("마안") === 15);
check("피 박쥐 → 17", matchSpirit("피 박쥐") === 17);
check("암아 → 21", matchSpirit("암아") === 21);
check("암학 → 23", matchSpirit("암학") === 23);
check("잠자리 → 25", matchSpirit("잠자리") === 25);
check("코뿔소 → 28", matchSpirit("코뿔소") === 28);
check("영양 → 30", matchSpirit("영양") === 30);
check("가시 → 32", matchSpirit("가시") === 32);
check("적영 → 34", matchSpirit("적영") === 34);
check("청난 → 39", matchSpirit("청난") === 39);
check("푸딩 → 41", matchSpirit("푸딩") === 41);
check("불덩이 → 44", matchSpirit("불덩이") === 44);
check("기혼 45종 모두 한국어명 존재", WF.spirits.every((x) => Boolean(KO_SPIRIT_NAME[x.name])));

console.log("7c. 드론 한국어명 (도감 스크린샷 27종 전부 · 도감 순서 = id 순서)");
check("한국어명 27종(전부)", Object.keys(KO_DRONE_NAME).length === 27, String(Object.keys(KO_DRONE_NAME).length));
check("드론 27종 모두 한국어명 존재", WF.drones.every((x) => Boolean(KO_DRONE_NAME[x.name])));
/** 도감에 보이는 순서 그대로 — 이 배열의 n번째가 드론 id n 이어야 한다 */
const DOKAM_ORDER = [
  "용자리", "오리온자리", "독수리자리", "공작자리", "극락조자리", "두루미자리", "궁수자리", "거문고자리",
  "화로자리", "키클롭스", "히드라", "하피", "나가", "유니콘", "메두사", "리치", "지옥견", "만티코어",
  "사냥꾼", "사절", "척후", "초병", "수비수", "기사", "검투사", "레인져", "닌자",
];
check(
  "도감 1~27번 = 드론 id 1~27 (이름 순서 일치)",
  WF.drones.length === 27 && WF.drones.every((d, i) => KO_DRONE_NAME[d.name] === DOKAM_ORDER[i]),
  WF.drones.map((d, i) => `${i + 1}:${d.name}=${KO_DRONE_NAME[d.name] ?? "?"}`).join(" "),
);
check("용자리 → Draco(1)", matchDrone("용자리") === 1, String(matchDrone("용자리")));
check("지옥견 → Cerberus(17)", matchDrone("지옥견") === 17, String(matchDrone("지옥견")));
check("만티코어 → Scorpion lion(18)", matchDrone("만티코어") === 18, String(matchDrone("만티코어")));
check("사냥꾼 → Hunter(19)", matchDrone("사냥꾼") === 19, String(matchDrone("사냥꾼")));
check("사절 → Courier(20)", matchDrone("사절") === 20, String(matchDrone("사절")));
check("척후 → Scout(21)", matchDrone("척후") === 21, String(matchDrone("척후")));
check("수비수 → Guard(23)", matchDrone("수비수") === 23, String(matchDrone("수비수")));
check("레인져 → Ranger(26)", matchDrone("레인져") === 26, String(matchDrone("레인져")));
check("닌자 → Ninja(27)", matchDrone("닌자") === 27, String(matchDrone("닌자")));

console.log("7d. 센티넬 한국어명 (조합 스크린샷 3장 · 21종 전부)");
check("한국어명 21종(전부)", Object.keys(KO_SENTINEL_NAME).length === 21, String(Object.keys(KO_SENTINEL_NAME).length));
check("센티넬 21종 모두 한국어명 존재", WF.sentinels.every((s) => Boolean(KO_SENTINEL_NAME[s.name])));
check(
  "센티넬 한글명에 중복 없음",
  new Set(Object.values(KO_SENTINEL_NAME)).size === 21,
  Object.values(KO_SENTINEL_NAME).join(" "),
);
/** 조합 카드에 적힌 이름 → wfdb.json 센티넬 id */
const SENTINEL_KO: [string, number][] = [
  ["갈퀴 발톱", 1], ["기습", 2], ["헤비 갑옷", 3], ["신속한 깃털", 4], ["격노의 살육", 5],
  ["천공의 기기", 6], ["분노의 화염", 7], ["반석", 8], ["회전 칼날", 9], ["흐르는 그림자", 10],
  ["아크 라이트", 11], ["드래곤 치아", 12], ["푸른 날개", 13], ["성스러운 방패", 14],
  ["그림자 수호자", 15], ["환상스타", 16], ["가시", 17], ["야만의 갑", 18], ["섬광 타격", 19],
  ["폭풍의 날개", 20], ["규격의 별", 21],
];
for (const [ko, id] of SENTINEL_KO) {
  const en = WF.sentinels[id - 1]?.name;
  check(`센티넬 ${ko} → ${en}(${id})`, matchSentinel(ko) === id && KO_SENTINEL_NAME[en] === ko, String(matchSentinel(ko)));
}

console.log("7e. 드론 패시브 한국어명 (툴팁 영상 + 유저 제공 · 23계열 전부)");
check("한국어명 23계열(전부)", Object.keys(KO_PASSIVE_NAME).length === 23, String(Object.keys(KO_PASSIVE_NAME).length));
check("패시브 23계열 모두 한국어명 존재", WF.passives.every((p) => Boolean(KO_PASSIVE_NAME[p.name])));
check(
  "패시브 한글명에 중복 없음",
  new Set(Object.values(KO_PASSIVE_NAME)).size === 23,
  Object.values(KO_PASSIVE_NAME).join(" "),
);
/** 인게임 툴팁에 적힌 이름 → wfdb.json 패시브 cat */
const PASSIVE_KO: [string, number][] = [
  ["스킬 데미지 향상", 1], ["반사 데미지 향상", 2], ["연소 데미지 향상", 3], ["쿨타임 감축", 4],
  ["드론 데미지 향상", 5], ["드론에 받은 데미지 감소", 6], ["구사일생", 7], ["보스에게 데미지 증가", 8],
  ["일반 공격 데미지 증가", 9], ["물리 피해 증가", 10], ["에너지 피해 증가", 11], ["정밀 타격", 12],
  ["약점 정위", 13], ["광폭 타격", 14], ["폭발 장전", 15], ["탄환 증폭", 16],
  ["탄도 개량", 17], ["탄환 증폭 실험형", 18], ["폭발 장전 실험형", 19], ["고폭 탄환", 20],
  ["철갑탄", 21], ["추적탄", 22], ["방해 사격", 23],
];
for (const [ko, cat] of PASSIVE_KO) {
  const en = WF.passives[cat - 1]?.name;
  check(`패시브 ${ko} → ${en}(${cat})`, matchPassive(ko) === cat && KO_PASSIVE_NAME[en] === ko, String(matchPassive(ko)));
}
check("‘탄환 증폭’과 ‘탄환 증폭 실험형’ 구분", matchPassive("탄환 증폭") === 16 && matchPassive("탄환 증폭 실험형") === 18);
check("‘폭발 장전’과 ‘폭발 장전 실험형’ 구분", matchPassive("폭발 장전") === 15 && matchPassive("폭발 장전 실험형") === 19);
check("전체 커버리지 = 원본 개수 (기혼45·센티넬21·드론27·패시브23)", NAME_TOTALS.spirit === 45 && NAME_TOTALS.sentinel === 21 && NAME_TOTALS.drone === 27 && NAME_TOTALS.passive === 23);

console.log("8. 이름 매칭 (스샷·영상 판독 → 데이터)");
check("'성사' → Star Envoy", matchSpirit("성사") === 7, String(matchSpirit("성사")));
check("'Star Envoy' → 7", matchSpirit("Star Envoy") === 7);
check("'수령' → 4", matchSpirit("수령") === 4);
check("'광룡' → 19", matchSpirit("광룡") === 19);
check("'무당벌레' → 37", matchSpirit("무당벌레") === 37);
check("'용제' → Dragon Emperor(2)", matchSpirit("용제") === 2, String(matchSpirit("용제")));
check("'아크 라이트' → Arcglow(11)", matchSentinel("아크 라이트") === 11, String(matchSentinel("아크 라이트")));
check("'천공의 기기' → Celestial Array(6)", matchSentinel("천공의 기기") === 6);
check("'Sagittarius' → 7", matchDrone("Sagittarius") === 7);
check("'Cheating Death' → 7", matchPassive("Cheating Death") === 7);
check("모르는 이름 → null", matchSpirit("없는기혼이름") === null && matchDrone("XXX") === null);

console.log("9. 데이터 결손 없음");
check("모든 기혼에 스킬 13행", WF.spirits.every((s) => s.skillLevels.length === 13));
check("모든 기혼에 레벨 0~60(61행)", WF.spirits.every((s) => s.levels.length === 61));
check("모든 드론에 액티브 8단계", WF.drones.every((x) => x.activeMults.length === 8));
check("모든 패시브에 4등급", WF.passives.every((p) => ["Green", "Blue", "Purple", "Orange"].every((g) => p.grades[g as "Green"])));
check("모든 센티넬에 스킬 5단계", WF.sentinels.every((s) => s.dam.length === 5));
check("모든 드론 id 가 가격표에 존재", WF.drones.every((x) => DRONE_BY_ID.has(x.id)));

console.log("10. 엔진 함수가 공식 픽 없이는 예전과 동일");
const dLegacy = emptyDraft("나");
dLegacy.spirits = ["suryeong", "gwangryong"];
const rawLegacy = draftToRaw(dLegacy);
check("예전 키만 있으면 +35/+18", rawLegacy.battleDr === 53, String(rawLegacy.battleDr));
const dEmpty = emptyDraft("나");
check("아무 픽도 없으면 droneCd 3.0 · battleDr 없음", draftToRaw(dEmpty).droneCd === 3 && draftToRaw(dEmpty).battleDr === undefined);

console.log("11. 드론 레벨·성급 표 (개별 공격/HP · 3기 합산)");
check("표 크기 N/R/SR × 200", DRONE_GRADES.every((g) => DRONE_STATS.levels[g].length === 200));
check("성급 35단계·성급당 +10%", DRONE_STATS.stars.length === 35 && starStatPct(2) === 10 && starStatPct(31) === 300, `${DRONE_STATS.stars.length} / ${starStatPct(31)}`);
check("성급→액티브 단계 35성 = 8", starActiveLv(1) === 1 && starActiveLv(5) === 2 && starActiveLv(35) === 8);
check("궁수자리 SR Lv.102 29성 = 7,144 / 42,864", droneStat("SR", 102, 29)?.atk === 7144 && droneStat("SR", 102, 29)?.hp === 42864, JSON.stringify(droneStat("SR", 102, 29)));
check("화로자리 SR Lv.200 31성 = 20,160 / 120,960", droneStat("SR", 200, 31)?.atk === 20160 && droneStat("SR", 200, 31)?.hp === 120960, JSON.stringify(droneStat("SR", 200, 31)));
check("거문고자리 SR Lv.82 25성 = 5,141 / 30,845", droneStat("SR", 82, 25)?.atk === 5141 && droneStat("SR", 82, 25)?.hp === 30845, JSON.stringify(droneStat("SR", 82, 25)));
check("초병 N Lv.1 26성 = 1,071 / 4,284", droneStat("N", 1, 26)?.atk === 1071 && droneStat("N", 1, 26)?.hp === 4284, JSON.stringify(droneStat("N", 1, 26)));
const t18845 = dronePickTotals([
  { id: 7, activeLv: 6, passives: [], level: 102, star: 29 },
  { id: 9, activeLv: 6, passives: [], level: 200, star: 31 },
  { id: 8, activeLv: 6, passives: [], level: 82, star: 25 },
]);
check("18845 드론 탭 합계 32,445 / 194,669", t18845.atk === 32445 && t18845.hp === 194669, JSON.stringify(t18845));
const t18847 = dronePickTotals([
  { id: 7, activeLv: 6, passives: [], level: 102, star: 29 },
  { id: 9, activeLv: 6, passives: [], level: 200, star: 31 },
  { id: 22, activeLv: 1, passives: [], level: 1, star: 26 },
]);
check("18847 드론 탭 합계 28,375 / 168,108", t18847.atk === 28375 && t18847.hp === 168108, JSON.stringify(t18847));

console.log("12. 센티넬 공개 데이터 → 엔진 적용");
const arcApply = sentinelApply({ id: 11, level: 150 });
check("아크 라이트 → arc · 힐 기준 1.00", arcApply?.key === "arc" && arcApply?.mods.healBase === 1, JSON.stringify(arcApply?.mods));
const rageApply = sentinelApply({ id: 5, level: 150 });
check("격노의 살육 → rage · 힐 기준 1.29(실측)", rageApply?.key === "rage" && rageApply?.mods.healBase === 1.29, JSON.stringify(rageApply?.mods));
const clawApply = sentinelApply({ id: 1, level: 150 });
check("갈퀴 발톱(공격형) → 힐 0 · 크리 +25", clawApply?.mods.healBase === 0 && clawApply?.adds.crit === 25, JSON.stringify(clawApply?.adds));
const skyApply = sentinelApply({ id: 6, level: 80 });
check("천공의 기기 → sky · 자체딜 0.33 · 상대 치유 −26%", skyApply?.key === "sky" && skyApply?.mods.skill === 0.33 && (skyApply?.mods.healCut ?? 0) > 0.2, JSON.stringify(skyApply?.mods));
const reflApply = officialDronePatch([{ id: 22, activeLv: 1, passives: [] }]);
check("초병 반사 10%/층", reflApply.patch.reflectPct === 10, String(reflApply.patch.reflectPct));
const spiritApply = officialSpiritPatch([{ id: 34, level: 0 }], []);
check("적영 → 모든 적 데미지 증가 7%(스킬1)", spiritApply.patch.allDmgUp === 7, String(spiritApply.patch.allDmgUp));
const spiritApply2 = officialSpiritPatch([{ id: 34, level: 5 }], []);
check("적영 Lv.5 → 스킬2 = 8.5%", spiritApply2.patch.allDmgUp === 8.5, String(spiritApply2.patch.allDmgUp));

console.log("12b. 센티넬 패시브 스킬 슬롯 (sentinel_passives 18계열 · 등급 3 · 레벨 1~10)");
check("센티넬 패시브 18계열", SENTINEL_PASSIVES.length === 18, String(SENTINEL_PASSIVES.length));
check(
  "18계열 모두 Blue/Purple/Orange × 10레벨",
  SENTINEL_PASSIVES.every((p) => ["Blue", "Purple", "Orange"].every((g) => (p.vals[g as "Blue"] ?? []).length === 10)),
  SENTINEL_PASSIVES.map((p) => p.name + ":" + (p.vals.Orange ?? []).length).join(","),
);
check("센티넬 21종 모두 한국어명 + 패시브 슬롯", WF.sentinels.every((s) => Boolean(KO_SENTINEL_NAME[s.name]) && s.slots >= 1));
check("슬롯 수 등급별 G1 · N1 · R2 · SR3 · SSR4", SENTINEL_BY_ID.get(20)?.slots === 1 && SENTINEL_BY_ID.get(17)?.slots === 1 && SENTINEL_BY_ID.get(12)?.slots === 2 && SENTINEL_BY_ID.get(11)?.slots === 3 && SENTINEL_BY_ID.get(1)?.slots === 4, `${SENTINEL_BY_ID.get(20)?.slots}/${SENTINEL_BY_ID.get(12)?.slots}/${SENTINEL_BY_ID.get(11)?.slots}/${SENTINEL_BY_ID.get(1)?.slots}`);
check("공개 수치 그대로 — Attack 주황 L10 = +1000", sentinelPassiveText(SENTINEL_PASSIVES[0], "Orange", 10) === "+1000", sentinelPassiveText(SENTINEL_PASSIVES[0], "Orange", 10));
check("치료 강화 주황 L10 = +100% (원본 문자열 `1` 누락 교정 · 수치 표 기준)", sentinelPassiveText(SENTINEL_PASSIVES.find((p) => p.name === "Healing Enhancement")!, "Orange", 10) === "+100%", sentinelPassiveText(SENTINEL_PASSIVES.find((p) => p.name === "Healing Enhancement")!, "Orange", 10));
check("크리티컬률 주황 L10 = +25%", sentinelPassiveText(SENTINEL_PASSIVES.find((p) => p.grp === 11)!, "Orange", 10) === "+25%");
check("센티넬 패시브 한국어명 18계열", Object.keys(KO_SENTINEL_PASSIVE_NAME).length === 18 && SENTINEL_PASSIVES.every((p) => Boolean(KO_SENTINEL_PASSIVE_NAME[p.name])));
check("'크리티컬률' → 11", matchSentinelPassive("크리티컬률") === 11, String(matchSentinelPassive("크리티컬률")));
check("'전기 강화' → 5", matchSentinelPassive("전기 강화") === 5, String(matchSentinelPassive("전기 강화")));
check("'치료 약화' → 18", matchSentinelPassive("치료 약화") === 18, String(matchSentinelPassive("치료 약화")));
check("'크리티컬 피해 감소' → 4 (크리티컬 피해 3과 구분)", matchSentinelPassive("크리티컬 피해 감소") === 4 && matchSentinelPassive("크리티컬 피해") === 3);
const senPassive = sentinelApply({
  id: 11,
  level: 150,
  passives: [
    { grp: 11, grade: "Orange", level: 10 }, // 크리티컬률 +25%
    { grp: 7, grade: "Purple", level: 5 }, // 연소 강화 +10%
    { grp: 1, grade: "Blue", level: 1 }, // 공격력 +50 → 엔진 채널 없음(참고)
  ],
});
check("패시브 슬롯 → adds (크리 +25 · 연소 +10)", senPassive?.adds.crit === 25 && senPassive?.adds.burnUp === 10, JSON.stringify(senPassive?.adds));
check("엔진 채널 없는 공격력은 참고 행", senPassive?.rows.some((r) => r.kind === "ref" && r.label.includes("공격력")) === true);
const senAdd = emptyDraft("나");
senAdd.fields.crit = "181";
senAdd.fields.critDmg = "257.1";
senAdd.sentinelPick = {
  id: 1,
  level: 150,
  passives: [
    { grp: 11, grade: "Orange", level: 10 },
    { grp: 3, grade: "Purple", level: 5 },
    { grp: 4, grade: "Blue", level: 10 },
    { grp: 18, grade: "Orange", level: 10 },
  ],
};
const senRaw = draftToRaw(senAdd);
check("draftToRaw — 크리 181 + rider 25 + 패시브 25 = 231", senRaw.crit === 231, String(senRaw.crit));
check("draftToRaw — 크피 257.1+20=277.1", senRaw.critDmg === 277.1, String(senRaw.critDmg));
check("draftToRaw — 크피감 +30 · 치료약화 +100", senRaw.critDmgRes === 30 && senRaw.healDown === 100, `${senRaw.critDmgRes}/${senRaw.healDown}`);
check("슬롯 초과는 무시 (id 11 SR 3칸인데 4칸 넣음)", sentinelApply({ id: 11, level: 150, passives: [
  { grp: 11, grade: "Blue", level: 1 },
  { grp: 11, grade: "Blue", level: 1 },
  { grp: 11, grade: "Blue", level: 1 },
  { grp: 11, grade: "Orange", level: 10 },
] })?.adds.crit === 4.5, String(sentinelApply({ id: 11, level: 150, passives: [
  { grp: 11, grade: "Blue", level: 1 },
  { grp: 11, grade: "Blue", level: 1 },
  { grp: 11, grade: "Blue", level: 1 },
  { grp: 11, grade: "Orange", level: 10 },
] })?.adds.crit));
check("HP 주황 L10 → hp +4000", sentinelApply({ id: 11, level: 150, passives: [{ grp: 2, grade: "Orange", level: 10 }] })?.adds.hp === 4000);
check("치료 강화 주황 L10 수치 = 1 (100%)", sentinelPassiveVal(SENTINEL_PASSIVES.find((p) => p.grp === 17)!, "Orange", 10) === 1);

console.log("13. 2026-12-16 검증 공식 (크리 배율 · 피감 창 역수합산)");
const critM = matchup({ cp: 6e7, hp: 1e6, critDmg: 257.1, critStack: 1 }, { cp: 5e7, hp: 1e6 });
check("크리 배율 2.571+0.105 = 2.676(n=1)", near(critM.pa.critMult, 2.676, 1e-9), String(critM.pa.critMult));
const pool = 1 / (1 + reduceS(18.7) + reduceS(39.5));
check("아크+실드 역수합산 0.531 (실측 0.5186 인접)", Math.abs(pool - 0.5311) < 5e-4, String(pool));
const measured = 1 / (1 + (1 / 0.7822 - 1) + (1 / 0.6051 - 1));
check("실측 쌍 0.7822·0.6051 → 0.5179 (실측 0.5186)", Math.abs(measured - 0.5186) < 0.001, String(measured));

console.log("");
if (failed) {
  console.log(`결과: ${failed}건 실패`);
  process.exit(1);
}
console.log("결과: 전부 통과");
void officialSpiritPatch;
void officialDronePatch;
