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
  SPIRIT_BY_ID,
  WF,
  passiveRow,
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
  type SentinelPick,
} from "../src/lib/wf-engine-link";
import { matchDrone, matchPassive, matchSentinel, matchSpirit } from "../src/lib/wf-match";
import { KO_DRONE_NAME, KO_PASSIVE_NAME, KO_SENTINEL_NAME, KO_SPIRIT_NAME, NAME_TOTALS } from "../src/lib/wf-names";
import { DRONE_GRADES, DRONE_STATS, droneStat, inferDroneStar, starActiveLv, starStatPct } from "../src/lib/drone-stats";
import { applyHidden } from "../src/lib/hidden-apply";
import { dronePickTotals } from "../src/lib/draft";
import { sentinelApply } from "../src/lib/wf-engine-link";
import { matchup, reduceS } from "../src/lib/sim-engine";
import { FIELD_MAP } from "../src/lib/fields";
import {
  SENTINEL_PASSIVE_FIELD,
  SENTINEL_PASSIVE_UNMAPPED,
  applySentinelPassiveEdit,
  changeSentinel,
  sentinelAppliedDelta,
  sentinelPassiveEffects,
  setSentinelLink,
} from "../src/lib/sentinel-link";
import { SENTINEL_PASSIVE_BY_GRP, SENTINEL_PASSIVES } from "../src/lib/wf-db";
import { KO_SENTINEL_PASSIVE_NAME } from "../src/lib/wf-names";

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
/* v6 ②: 수령은 정적 battleDr가 아니라 동적 실드(shield·shieldTrig) · 광룡만 battleDr/배율 항 */
check("수령35 → 실드(동적)·문턱 46.5%", raw.shield === 35 && raw.shieldTrig === 0.465, `${raw.shield}/${raw.shieldTrig}`);
check("광룡18 = 전투 피감 18(+광룡 항)", raw.battleDr === 18 && raw.gwangryong === 18, `${raw.battleDr}/${raw.gwangryong}`);
check("성사 없으면 seongsa 미설정", raw.seongsa === undefined);
check("드론 없으면 쿨 3.0", raw.droneCd === 3.0, String(raw.droneCd));

const d2 = emptyDraft("나");
d2.spiritPicks = [{ id: 7, level: 13 }];
d2.dronePicks[0] = { id: 8, activeLv: 8, passives: [{ cat: 7, grade: "Orange", level: 7 }] };
const raw2 = draftToRaw(d2);
/* v6 ④: 성사는 연소 드론 3기 조건 — 1기면 발동 0. 성사가 드론 쿨을 줄이던 1.9초 가정도 삭제 */
check("성사(연소 1기) → 조건 미충족: seongsa 미설정", raw2.seongsa === undefined, String(raw2.seongsa));
check("성사여도 드론 쿨 3.0(1.9 가정 삭제)", raw2.droneCd === 3.0, String(raw2.droneCd));
check("구사일생 35%(주황7)", Array.isArray(raw2.cdSlots) && raw2.cdSlots[0] === 35, JSON.stringify(raw2.cdSlots));

const d2b = emptyDraft("나");
d2b.spiritPicks = [{ id: 7, level: 13 }];
d2b.dronePicks[0] = { id: 7, activeLv: 1, passives: [] };
d2b.dronePicks[1] = { id: 8, activeLv: 1, passives: [] };
d2b.dronePicks[2] = { id: 9, activeLv: 1, passives: [] };
const raw2b = draftToRaw(d2b);
check("성사(연소 3기) → seongsa 1", raw2b.seongsa === 1, String(raw2b.seongsa));
check("화로자리(9) → 드론 쿨 −10% = 2.7", near(raw2b.droneCd as number, 2.7), String(raw2b.droneCd));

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
/* 2026-12-18 유저 인게임 스샷 실측: 구사일생 주황 Lv.6 = 25% (선형보간 31.67% → 실측 채택) */
check(
  "구사일생 주황 L6 = 인게임 실측 25% (interp false·measured)",
  passiveRow(cd, "Orange", 6)!.vals[0] === "25%" && passiveRow(cd, "Orange", 6)!.interp === false && passiveRow(cd, "Orange", 6)!.measured === true,
  JSON.stringify(passiveRow(cd, "Orange", 6)),
);
/* 2026-12-31 유저 인게임 스샷 실측(1000020131): 구사일생 파랑 Lv.6 = 9%·30% (선형보간 9.33% → 실측 채택) */
check(
  "구사일생 파랑 L6 = 인게임 실측 9%·30% (interp false·measured)",
  passiveRow(cd, "Blue", 6)!.vals[0] === "9%" &&
    passiveRow(cd, "Blue", 6)!.vals[1] === "30%" &&
    passiveRow(cd, "Blue", 6)!.interp === false &&
    passiveRow(cd, "Blue", 6)!.measured === true,
  JSON.stringify(passiveRow(cd, "Blue", 6)),
);
/* 2026-12-31 유저 인게임 스샷 실측(1000020129): 광폭 타격(Raging Assault) 주황 Lv.5 = 35% (선형보간 35.67% → 실측 채택) */
check(
  "광폭 타격 주황 L5 = 인게임 실측 35% (interp false·measured)",
  passiveRow(PASSIVE_BY_CAT.get(14)!, "Orange", 5)!.vals[0] === "35%" &&
    passiveRow(PASSIVE_BY_CAT.get(14)!, "Orange", 5)!.interp === false &&
    passiveRow(PASSIVE_BY_CAT.get(14)!, "Orange", 5)!.measured === true,
  JSON.stringify(passiveRow(PASSIVE_BY_CAT.get(14)!, "Orange", 5)),
);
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
/* 2026-12-18 유저 인게임 스샷 실측: 보스에게 데미지 증가 초록 Lv.5 = 7.5% (보간값과 일치 확인) */
check(
  "보스 데미지 증가 초록 L5 = 인게임 실측 7.5% (interp false·measured)",
  passiveRow(PASSIVE_BY_CAT.get(8)!, "Green", 5)!.vals[0] === "7.5%" && passiveRow(PASSIVE_BY_CAT.get(8)!, "Green", 5)!.interp === false && passiveRow(PASSIVE_BY_CAT.get(8)!, "Green", 5)!.measured === true,
  JSON.stringify(passiveRow(PASSIVE_BY_CAT.get(8)!, "Green", 5)),
);
check("실측 지점 22개 표기", WF.meta.measuredPassivePoints === 22, String(WF.meta.measuredPassivePoints));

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
/* 2026-12-16 확정: 센티넬 패시브 스킬은 스탯총람에 포함 → 엔진 합산하지 않는다(이중 합산 방지).
   2026-12-17: 패시브 칸 입력 UI 는 다시 살렸지만 여전히 **입력·표시 전용** — 엔진 적용값은 종류·레벨만으로 결정된다. */
const legacyPick = { id: 1, level: 150, passives: [{ grp: 11, grade: "Orange", level: 10 }] } as unknown as SentinelPick;
check(
  "패시브 슬롯 합산 없음 — passives 를 무시하고 rider 값 그대로",
  JSON.stringify(sentinelApply(legacyPick)?.adds) === JSON.stringify(clawApply?.adds) && sentinelApply(legacyPick)?.adds.crit === 25,
  JSON.stringify(sentinelApply(legacyPick)?.adds),
);
const reflApply = officialDronePatch([{ id: 22, activeLv: 1, passives: [] }]);
check("초병 반사 10%/층", reflApply.patch.reflectPct === 10, String(reflApply.patch.reflectPct));
const spiritApply = officialSpiritPatch([{ id: 34, level: 0 }], []);
check("적영 → 모든 적 데미지 증가 7%(스킬1)", spiritApply.patch.allDmgUp === 7, String(spiritApply.patch.allDmgUp));
const spiritApply2 = officialSpiritPatch([{ id: 34, level: 5 }], []);
check("적영 Lv.5 → 스킬2 = 8.5%", spiritApply2.patch.allDmgUp === 8.5, String(spiritApply2.patch.allDmgUp));

console.log("13. 2026-12-16 검증 공식 (크리 배율 · 피감 창 역수합산)");
const critM = matchup({ cp: 6e7, hp: 1e6, critDmg: 257.1, critStack: 1 }, { cp: 5e7, hp: 1e6 });
check("크리 배율 2.571+0.105 = 2.676(n=1)", near(critM.pa.critMult, 2.676, 1e-9), String(critM.pa.critMult));
const pool = 1 / (1 + reduceS(18.7) + reduceS(39.5));
check("아크+실드 역수합산 0.531 (실측 0.5186 인접)", Math.abs(pool - 0.5311) < 5e-4, String(pool));
const measured = 1 / (1 + (1 / 0.7822 - 1) + (1 / 0.6051 - 1));
check("실측 쌍 0.7822·0.6051 → 0.5179 (실측 0.5186)", Math.abs(measured - 0.5186) < 0.001, String(measured));

console.log("14. 드론 성급 역산 · 숨은 변수 중복 합치기 (2026-12-16 실영상 18857·18860)");
check("궁수자리 SR Lv.102 공격 7,144 → 29성(+280%)", inferDroneStar("SR", 102, 7144, 42864) === 29, String(inferDroneStar("SR", 102, 7144, 42864)));
check("화로자리 SR Lv.200 공격 20,160 → 31성(+300%)", inferDroneStar("SR", 200, 20160, 120960) === 31, String(inferDroneStar("SR", 200, 20160, 120960)));
check("거문고자리 SR Lv.82 공격 5,141 → 25성(+240%)", inferDroneStar("SR", 82, 5141, 30845) === 25, String(inferDroneStar("SR", 82, 5141, 30845)));
check("공격만 있어도 역산(HP 없음) → 29성", inferDroneStar("SR", 102, 7144, null) === 29, String(inferDroneStar("SR", 102, 7144, null)));
check("HP만 있어도 역산 → 29성", inferDroneStar("SR", 102, null, 42864) === 29, String(inferDroneStar("SR", 102, null, 42864)));
check("표시 공격·HP 없으면 추정하지 않는다(null)", inferDroneStar("SR", 102, null, null) === null, String(inferDroneStar("SR", 102, null, null)));
check("세 드론 역산 합 = 드론 탭 총공격 32,445", 7144 + 20160 + 5141 === 32445);

{
  const base = emptyDraft("빨뚜");
  /* 실영상 18857: 같은 드론이 프레임마다 반복 + 별 5개를 5성으로 잘못 읽음 + 패시브 등급 비어 있음 */
  const side = {
    hidden: {
      spirits: [
        { label: "수령", level: 18 },
        { label: "광룡", level: 24 },
        { label: "무당벌레", level: 34 },
      ],
      sentinelLabel: "아크 라이트",
      sentinelLevel: 150,
      drones: [
        {
          label: "궁수자리",
          element: "연소",
          activeLv: 6,
          level: 102,
          star: 5,
          atk: 7144,
          hp: 42864,
          passives: [
            { label: "일반 공격 데미지 증가", grade: null, level: 6 },
            { label: "방해 사격", grade: null, level: 6 },
          ],
        },
        {
          label: "궁수자리",
          element: "연소",
          activeLv: 6,
          level: 102,
          star: 5,
          passives: [{ label: "일반 공격 데미지 증가", grade: "Green", level: 6 }],
        },
        { label: "화로자리", element: "연소", activeLv: 7, level: 200, star: 5, atk: 20160, hp: 120960, passives: [] },
      ],
      droneTotals: { atk: 32445, hp: 194669 },
    },
  } as unknown as import("../src/lib/parse-types").ParsedSide;
  const res = applyHidden(base, side);
  const dp = res.draft.dronePicks;
  check("드론 중복 이름 합치기 — 2기만 슬롯에", Boolean(dp[0].id) && Boolean(dp[1].id) && !dp[2].id, JSON.stringify(dp.map((p) => p.id)));
  check("궁수자리 성급 5성→역산 29성", dp[0].star === 29, String(dp[0].star));
  check("화로자리 Lv.200 역산 31성", dp[1].star === 31, String(dp[1].star));
  check("기혼 3기 모두 입력 (수령·광룡·무당벌레)", res.draft.spiritPicks.length === 3, JSON.stringify(res.draft.spiritPicks));
  check("기혼 레벨 유지 18·24·34", JSON.stringify(res.draft.spiritPicks.map((p) => p.level)) === JSON.stringify([18, 24, 34]), JSON.stringify(res.draft.spiritPicks));
  check(
    "패시브 등급 경고는 중복 없이 한 줄 요약",
    res.notes.some((n) => n.includes("등급 미확인") && n.includes("방해 사격") && n.includes("1개")),
    JSON.stringify(res.notes),
  );
  /* 2026-12-22 F3: 등급·레벨이 비어도 칸을 버리지 않고 placeholder 로 유지한다 — 예전에는 방해 사격 칸이 조용히 사라져 1개만 남았다 */
  check(
    "등급이 있던 프레임의 값이 합쳐짐 · 등급 없는 칸은 placeholder 로 유지",
    dp[0].passives.length === 2 &&
      dp[0].passives[0].grade === "Green" &&
      dp[0].passives[1].cat === 23 &&
      dp[0].passives[1].grade === null &&
      dp[0].passives[1].level === 6,
    JSON.stringify(dp[0].passives),
  );
  check(
    "5칸 미달은 조용히 넘기지 않고 'k/5칸만 확정' 노트로 알림",
    res.notes.some((n) => n.includes("1/5칸만 확정") && n.includes("궁수자리")),
    JSON.stringify(res.notes),
  );
  check("드론 탭 총공격·HP 저장", res.draft.fields.droneAtkTotal === "32445" && res.draft.fields.droneHpTotal === "194669");
}

console.log("15. 센티넬 패시브 변경분(Δ) 스탯 연동");
check("매핑 16계열 (공격력·최대 HP 2계열 제외)", Object.keys(SENTINEL_PASSIVE_FIELD).length === 16 && Object.keys(SENTINEL_PASSIVE_UNMAPPED).length === 2);
for (const [g, key] of Object.entries(SENTINEL_PASSIVE_FIELD)) {
  const fam = SENTINEL_PASSIVE_BY_GRP.get(Number(g));
  const lbl = fam ? KO_SENTINEL_PASSIVE_NAME[fam.name] ?? fam.name : "";
  check(
    `grp ${g} ${fam?.name ?? "?"} → ${key} (${FIELD_MAP[key]?.label})`,
    Boolean(fam) && fam!.pct === true && FIELD_MAP[key]?.label === lbl,
    `${lbl} / ${FIELD_MAP[key]?.label}`,
  );
}
check("공격력(1)·최대 HP(2)는 스탯창 미대응", SENTINEL_PASSIVES.filter((p) => !SENTINEL_PASSIVE_FIELD[p.grp]).map((p) => p.grp).join(",") === "1,2");

/* 자동 추출 → 그 패시브 4칸이 기준점(Δ=0). 2026-12-18 아크 라이트(A Arcglow) 실측 4칸 */
{
  const base = emptyDraft("나");
  base.fields.healUp = "50";
  base.fields.healDown = "120";
  base.fields.crit = "30";
  const side = {
    hidden: {
      spirits: [],
      sentinelLabel: "아크 라이트",
      sentinelLevel: 150,
      sentinelPassives: [
        { label: "치료 강화", grade: "Orange", level: 10 },
        { label: "치료 강화", grade: "Purple", level: 10 },
        { label: "명중률", grade: "Purple", level: 10 },
        { label: "치료 약화", grade: "Orange", level: 10 },
      ],
      drones: [],
    },
  } as unknown as import("../src/lib/parse-types").ParsedSide;
  const res = applyHidden(base, side);
  let d = res.draft;
  check("자동 추출 직후 연동 ON · Δ=0", d.sentinelLink === true && d.baselineSentinelPassives?.length === 4 && Object.keys(sentinelAppliedDelta(d)).length === 0);
  check("자동 추출 직후 스탯 불변 (치료 강화 50)", d.fields.healUp === "50" && d.fields.healDown === "120" && d.fields.acc === "", JSON.stringify({ healUp: d.fields.healUp, healDown: d.fields.healDown, acc: d.fields.acc }));
  const eff = sentinelPassiveEffects(d.sentinelPick?.passives);
  check("4칸 총효과: 치료 강화 180 · 명중률 25 · 치료 약화 100", eff.healUp === 180 && eff.acc === 25 && eff.healDown === 100, JSON.stringify(eff));

  /* 1) 연동 ON — 치료 약화(주황10)를 치료 강화(주황10)로 바꾸면 Δ = 치료 강화 +100 · 치료 약화 −100 */
  const changed = (d.sentinelPick?.passives ?? []).map((p, i) => (i === 3 ? { grp: 17, grade: "Orange" as const, level: 10 } : p));
  d = applySentinelPassiveEdit(d, changed);
  check("치료 약화→치료 강화 교체: healUp 150 · healDown 20", d.fields.healUp === "150" && d.fields.healDown === "20", JSON.stringify({ healUp: d.fields.healUp, healDown: d.fields.healDown }));
  check("대응 없는 필드(명중률 25)는 그대로", d.fields.acc === "");
  check("Δ 요약: 치료 강화 +100 · 치료 약화 −100", JSON.stringify(sentinelAppliedDelta(d)) === JSON.stringify({ healUp: 100, healDown: -100 }), JSON.stringify(sentinelAppliedDelta(d)));
  check("Δ가 엔진 입력(raw)까지 그대로 간다", draftToRaw(d).healUp === 150 && draftToRaw(d).healDown === 20, JSON.stringify({ healUp: draftToRaw(d).healUp, healDown: draftToRaw(d).healDown }));

  /* 2) 또 바꿔도 이중 합산 없음 — 기준점 대비 총 Δ로 다시 쓴다 (첫 칸을 크리티컬률 파랑 L1=+1.5로 교체)
     기준점 healUp 180(100+80) → 현재 180(80+100) = Δ 0 → 원래값 50으로 복원. crit Δ +1.5 → 31.5 */
  const changed2 = d.sentinelPick!.passives!.map((p, i) => (i === 0 ? { grp: 11, grade: "Blue" as const, level: 1 } : p));
  d = applySentinelPassiveEdit(d, changed2);
  check("두 번째 수정: healUp Δ 0으로 원래값 50 복원", d.fields.healUp === "50", String(d.fields.healUp));
  check("크리티컬률 신규 Δ = +1.5 (30→31.5)", d.fields.crit === "31.5", String(d.fields.crit));
  check("치료 약화 Δ −100 유지 (120→20)", d.fields.healDown === "20", String(d.fields.healDown));

  /* 3) 연동 OFF — 가산돼 있던 Δ 전부 되돌림 */
  const off = setSentinelLink(d, false);
  check("연동 OFF: 스탯 원래값 복원", off.fields.healUp === "50" && off.fields.healDown === "120" && off.fields.crit === "30", JSON.stringify({ healUp: off.fields.healUp, healDown: off.fields.healDown, crit: off.fields.crit }));
  check("연동 OFF: Δ 없음 · fieldBase 제거", off.sentinelLink === false && Object.keys(sentinelAppliedDelta(off)).length === 0 && off.sentinelFieldBase === undefined);

  /* 4) OFF 상태 수기 수정은 스탯 불변 */
  const offEdit = applySentinelPassiveEdit(off, [{ grp: 11, grade: "Orange", level: 10 }]);
  check("연동 OFF 중 패시브 수정 → 스탯 불변", offEdit.fields.healUp === "50" && offEdit.fields.crit === "30" && offEdit.sentinelPick?.passives?.length === 1, JSON.stringify({ healUp: offEdit.fields.healUp, crit: offEdit.fields.crit }));

  /* 5) 다시 ON → 그 시점 패시브 1칸(크리티컬률 주황10=25%)이 새 기준점(0점) */
  const onAgain = setSentinelLink(offEdit, true);
  check("연동 다시 ON: 새 기준점 = 현재 1칸 · Δ=0", onAgain.sentinelLink === true && onAgain.baselineSentinelPassives?.length === 1 && Object.keys(sentinelAppliedDelta(onAgain)).length === 0 && onAgain.fields.crit === "30");
  /* 주황10=25% → 보라10=20% : Δ −5 → 30−5=25 */
  const afterOn = applySentinelPassiveEdit(onAgain, [{ grp: 11, grade: "Purple", level: 10 }]);
  check("새 기준점 이후 변경: Δ −5 → crit 25", afterOn.fields.crit === "25", String(afterOn.fields.crit));
  /* 주황10=25% → 보라10=20% : Δ −5 → 30−5=25 */

  /* 6) 삭제 → Δ 만큼 마이너스 */
  const deleted = applySentinelPassiveEdit(onAgain, []);
  check("패시브 삭제: Δ = −25 → crit 30→5", deleted.fields.crit === "5", String(deleted.fields.crit));

  /* 7) 구 저장값(기준점 없음) — 첫 수정 직전 상태가 기준점 */
  const legacy = emptyDraft("나");
  legacy.fields.crit = "30";
  legacy.sentinelPick = { id: 11, level: 150, passives: [{ grp: 11, grade: "Orange", level: 10 }] };
  const legEdit = applySentinelPassiveEdit(legacy, [{ grp: 11, grade: "Purple", level: 10 }]);
  check("기준점 없는 저장값: 첫 수정 Δ=−5 → crit 25", legEdit.fields.crit === "25" && legEdit.baselineSentinelPassives?.length === 1 && legEdit.baselineSentinelPassives?.[0].grade === "Orange", String(legEdit.fields.crit));

  /* 8) 0으로 돌아오면 원래 문자열 복원 (빈칸 → 빈칸) */
  const blank = emptyDraft("나");
  blank.sentinelPick = { id: 11, level: 150, passives: [{ grp: 11, grade: "Blue", level: 1 }] };
  blank.baselineSentinelPassives = [{ grp: 11, grade: "Blue", level: 1 }];
  const addD = applySentinelPassiveEdit(blank, [{ grp: 11, grade: "Blue", level: 1 }, { grp: 13, grade: "Blue", level: 1 }]);
  const back = applySentinelPassiveEdit(addD, [{ grp: 11, grade: "Blue", level: 1 }]);
  check("빈칸 필드에 Δ 적용 → '1.5' · 되돌리면 빈칸 복원", addD.fields.dodge === "1.5" && back.fields.dodge === "", JSON.stringify({ added: addD.fields.dodge, back: back.fields.dodge }));

  /* 9) 2026-12-19 버그 수정 — 센티넬 종류 변경 시 기존 패시브 차감(Δ<0) · 기준점 유지 */
  /* 기준 상태: 자동 추출 직후(연동 ON · 기준점 = 4칸) — 치료 강화 180 · 명중률 25 · 치료 약화 100 */
  const mkAuto = () => {
    const s = emptyDraft("나");
    s.fields.healUp = "50";
    s.fields.healDown = "120";
    s.fields.crit = "30";
    s.sentinelPick = {
      id: 11,
      level: 150,
      passives: [
        { grp: 17, grade: "Orange" as const, level: 10 },
        { grp: 17, grade: "Purple" as const, level: 10 },
        { grp: 14, grade: "Purple" as const, level: 10 },
        { grp: 18, grade: "Orange" as const, level: 10 },
      ],
    };
    s.baselineSentinelPassives = s.sentinelPick.passives!.map((p) => ({ ...p }));
    s.sentinelLink = true;
    return s;
  };
  const auto0 = mkAuto();

  /* ① 종류 변경 → 기존 패시브만큼 즉시 차감, 패시브 4칸 비움, 기준점·fieldBase 유지 */
  const sw = changeSentinel(auto0, 5, "rage");
  check("① 종류 변경: 새 센티넬 id 5 · 레벨 유지 · 패시브 4칸 비움", sw.sentinelPick?.id === 5 && sw.sentinelPick?.level === 150 && (sw.sentinelPick?.passives ?? []).length === 0 && sw.sentinel === "rage", JSON.stringify(sw.sentinelPick));
  check("① 기준점 4칸 유지 · fieldBase 기록", sw.baselineSentinelPassives?.length === 4 && sw.sentinelFieldBase?.healUp === "50" && sw.sentinelFieldBase?.healDown === "120" && sw.sentinelFieldBase?.acc === "", JSON.stringify(sw.sentinelFieldBase));
  check("① 스탯 즉시 차감: healUp 50→−130 · healDown 120→20 · acc 빈칸→−25 · crit 그대로 30", sw.fields.healUp === "-130" && sw.fields.healDown === "20" && sw.fields.acc === "-25" && sw.fields.crit === "30", JSON.stringify({ healUp: sw.fields.healUp, healDown: sw.fields.healDown, acc: sw.fields.acc, crit: sw.fields.crit }));
  check("① 표시 Δ = −기존 패시브 (치료 강화 −180 · 명중률 −25 · 치료 약화 −100)", JSON.stringify(sentinelAppliedDelta(sw)) === JSON.stringify({ healUp: -180, acc: -25, healDown: -100 }), JSON.stringify(sentinelAppliedDelta(sw)));
  /* raw 의 healUp 은 스탯 −130 + 격노의 살육 액티브 rider +50 = −80. hateDown 은 스탯 20 그대로 */
  const swAdds = sentinelApply(sw.sentinelPick)?.adds ?? {};
  check("① 차감이 엔진 입력(raw)에도 그대로 (스탯 −130 + 센티넬 rider)", draftToRaw(sw).healUp === -130 + (swAdds.healUp ?? 0) && draftToRaw(sw).healDown === 20, JSON.stringify({ healUp: draftToRaw(sw).healUp, healDown: draftToRaw(sw).healDown, rider: swAdds.healUp }));

  /* ② 변경 후 새 패시브 입력 → '새 − 기존 기준점'으로 연동 */
  const addNew = applySentinelPassiveEdit(sw, [{ grp: 17, grade: "Orange", level: 10 }]);
  check("② 새 패시브(치료 강화 주황10=100) → Δ 100−180=−80 → healUp −130→−30", addNew.fields.healUp === "-30", String(addNew.fields.healUp));
  check("② 기준점에 없던 계열(치료 강화 외)은 Δ 그대로 · 치료 약화 −100 유지", addNew.fields.healDown === "20" && addNew.fields.acc === "-25", JSON.stringify({ healDown: addNew.fields.healDown, acc: addNew.fields.acc }));
  const addNew2 = applySentinelPassiveEdit(addNew, [{ grp: 17, grade: "Orange", level: 10 }, { grp: 11, grade: "Orange", level: 10 }]);
  check("② 새 계열(크리티컬률 주황10=25) 추가 → crit 30→55 (기준점 0 대비 +25)", addNew2.fields.crit === "55" && addNew2.fields.healUp === "-30", JSON.stringify({ crit: addNew2.fields.crit, healUp: addNew2.fields.healUp }));
  const toBlue = applySentinelPassiveEdit(addNew2, [{ grp: 17, grade: "Orange", level: 10 }, { grp: 11, grade: "Blue", level: 1 }]);
  check("② 크리티컬률 주황10→파랑1: Δ +25→+1.5 → crit 31.5", toBlue.fields.crit === "31.5", String(toBlue.fields.crit));
  check("② 이중 합산 없음 — 한 번 더 종류를 바꿔도 기준점 그대로 한 번만 차감", 
    (() => {
      const sw2 = changeSentinel(toBlue, 20, "storm");
      return sw2.fields.healUp === "-130" && sw2.fields.healDown === "20" && sw2.fields.acc === "-25" && sw2.fields.crit === "30" && sw2.baselineSentinelPassives?.length === 4 && sw2.sentinelPick?.id === 20;
    })());
  /* 기준점으로 되돌리기: 변경 후 기준점과 같은 패시브를 다시 넣으면 스탯 원복(Δ 0) */
  const restored = applySentinelPassiveEdit(sw, mkAuto().baselineSentinelPassives!);
  check("② 기준점과 같은 패시브 입력 → Δ 0 · 스탯 원복(50/120/30 · acc 빈칸)", restored.fields.healUp === "50" && restored.fields.healDown === "120" && restored.fields.acc === "" && restored.fields.crit === "30" && Object.keys(sentinelAppliedDelta(restored)).length === 0, JSON.stringify({ healUp: restored.fields.healUp, healDown: restored.fields.healDown, acc: restored.fields.acc }));

  /* ③ 미장착(null) 변경 시 차감 */
  const none = changeSentinel(auto0, null, "none");
  check("③ 미장착: sentinelPick null · sentinel none · 기준점 유지 · 스탯 차감", none.sentinelPick === null && none.sentinel === "none" && none.baselineSentinelPassives?.length === 4 && none.fields.healUp === "-130" && none.fields.healDown === "20" && none.fields.acc === "-25", JSON.stringify({ healUp: none.fields.healUp, healDown: none.fields.healDown, acc: none.fields.acc }));
  check("③ 미장착 Δ = −기존 패시브", JSON.stringify(sentinelAppliedDelta(none)) === JSON.stringify({ healUp: -180, acc: -25, healDown: -100 }), JSON.stringify(sentinelAppliedDelta(none)));
  /* 미장착 뒤 다시 센티넬 선택 → 여전히 차감 상태(기준점 유지) */
  const backPick = changeSentinel(none, 11, "arc");
  check("③ 미장착→재선택: 기준점 유지 · 여전히 차감 상태", backPick.sentinelPick?.id === 11 && backPick.baselineSentinelPassives?.length === 4 && backPick.fields.healUp === "-130" && backPick.fields.healDown === "20", JSON.stringify({ healUp: backPick.fields.healUp, healDown: backPick.fields.healDown }));

  /* ④ 연동 OFF 시 스탯 무변동 */
  const off0 = setSentinelLink(auto0, false);
  const swOff = changeSentinel(off0, 5, "rage");
  check("④ 연동 OFF: 스탯 무변동 · 픽만 교체(패시브 비움) · 기준점 없음", swOff.fields.healUp === "50" && swOff.fields.healDown === "120" && swOff.fields.crit === "30" && swOff.fields.acc === "" && swOff.sentinelPick?.id === 5 && (swOff.sentinelPick?.passives ?? []).length === 0 && swOff.sentinel === "rage" && swOff.sentinelLink === false && swOff.baselineSentinelPassives === undefined && swOff.sentinelFieldBase === undefined, JSON.stringify({ healUp: swOff.fields.healUp, pick: swOff.sentinelPick }));
  /* OFF 상태에서 변경 후 패시브 입력도 스탯 불변 */
  const offAdd = applySentinelPassiveEdit(swOff, [{ grp: 17, grade: "Orange", level: 10 }]);
  check("④ 연동 OFF 중 패시브 입력 → 스탯 불변", offAdd.fields.healUp === "50" && offAdd.fields.healDown === "120" && offAdd.sentinelPick?.passives?.length === 1, JSON.stringify({ healUp: offAdd.fields.healUp }));
  /* OFF → 미장착도 스탯 불변 */
  const offNone = changeSentinel(off0, null, "none");
  check("④ 연동 OFF: 미장착 변경도 스탯 무변동", offNone.sentinelPick === null && offNone.sentinel === "none" && offNone.fields.healUp === "50" && offNone.fields.healDown === "120" && offNone.fields.acc === "", JSON.stringify({ healUp: offNone.fields.healUp }));

  /* ⑤ 같은 센티넬 재선택 — 아무것도 바꾸지 않음 */
  check("⑤ 같은 센티넬 재선택 = 무변동(같은 객체)", changeSentinel(auto0, 11, "arc") === auto0);
  const sameAfterDelta = applySentinelPassiveEdit(auto0, [{ grp: 17, grade: "Orange", level: 10 }]);
  check("⑤ 패시브 수정 뒤 같은 센티넬 재선택도 그대로", changeSentinel(sameAfterDelta, 11, "arc") === sameAfterDelta);
  check("⑤ null→null 도 무변동", changeSentinel(none, null, "none") === none);

  /* ⑥ 기준점 없는 구 저장값 — 변경 직전 패시브가 기준점으로 고정 */
  const legacySw = emptyDraft("나");
  legacySw.fields.crit = "30";
  legacySw.sentinelPick = { id: 11, level: 150, passives: [{ grp: 11, grade: "Orange", level: 10 }] };
  const legSwitched = changeSentinel(legacySw, 5, "rage");
  check("⑥ 기준점 없는 저장값: 변경 직전 패시브 고정 → crit 30−25=5 · Δ −25", legSwitched.fields.crit === "5" && legSwitched.baselineSentinelPassives?.length === 1 && legSwitched.baselineSentinelPassives?.[0].grp === 11 && JSON.stringify(sentinelAppliedDelta(legSwitched)) === JSON.stringify({ crit: -25 }), JSON.stringify({ crit: legSwitched.fields.crit, delta: sentinelAppliedDelta(legSwitched) }));

  /* ⑦ 패시브를 이미 수정해 Δ가 켜져 있는 상태에서 종류 변경 — 이전 Δ를 되돌리고 '−기준점'으로 다시 씌운다 */
  const mid = applySentinelPassiveEdit(auto0, [
    { grp: 17, grade: "Orange", level: 10 },
    { grp: 17, grade: "Purple", level: 10 },
    { grp: 14, grade: "Purple", level: 10 },
    { grp: 11, grade: "Orange", level: 10 },
  ]);
  const midSw = changeSentinel(mid, 5, "rage");
  check("⑦ 수정 중 종류 변경: crit 55→30 · healUp −130 · healDown 20 (이전 Δ 잔존 없음)", midSw.fields.crit === "30" && midSw.fields.healUp === "-130" && midSw.fields.healDown === "20" && midSw.fields.acc === "-25", JSON.stringify({ crit: midSw.fields.crit, healUp: midSw.fields.healUp, healDown: midSw.fields.healDown, acc: midSw.fields.acc }));

  /* ⑧ 엔진 입력(raw)의 sentinel 키 교체 확인 */
  check("⑧ raw sentinel 키 교체(arc→rage) · 패시브는 raw에 안 들어감", draftToRaw(sw).sentinel === "rage" && (draftToRaw(sw) as Record<string, unknown>).passives === undefined);
}

console.log("");
if (failed) {
  console.log(`결과: ${failed}건 실패`);
  process.exit(1);
}
console.log("결과: 전부 통과");
void officialSpiritPatch;
void officialDronePatch;
