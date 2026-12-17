/**
 * 인게임(한국어) 이름 ↔ 공식 데이터(영문) 이름 매핑 사전.
 *
 * 채워 넣은 근거는 두 가지뿐이다.
 *  1) 유저가 실제로 쓰는 이름 (성사·수령·광룡·무당벌레·용제, 아크 라이트·격노의 살육·천공의 기기)
 *  2) 2026-12-15 유저가 올린 기혼 상세 화면 영상(`attachments/2026-12-15/1000018704-…mp4`) —
 *     카드의 이름·등급 색(UR+ 적색 / UR 금색 / SSR 보라 / SR 파랑 / R 초록)·스킬명·스킬 수치를
 *     `wfdb.json` 의 45종과 1:1 대조해 확인한 것만 넣었다. 표시된 수치가 해당 스킬 단계 값과
 *     소수점까지 일치하는지로 검증했고, 맞지 않으면 넣지 않았다.
 *  3) 같은 영상에서 읽은 드론 이름(공수자리)과 드론 패시브 이름.
 *
 *  4) 2026-12-15 유저가 직접 알려 준 나머지 15종 이름(불꽃 송곳·금익·폭룡·마안·피 박쥐·암아·암학·
 *     잠자리·코뿔소·영양·가시·적영·청난·푸딩·불덩이) — 이로써 기혼 45종이 전부 한국어로 매핑된다.
 *  5) 2026-12-15 도감 스크린샷 2장 — 드론 27종 이름. 도감 순서가 드론 id 순서와 같아 27종 전부 확정.
 *  6) 2026-12-15 드론 패시브 영상(`attachments/2026-12-15/1000018728-…mp4`)의 툴팁 13장 +
 *     드론 업그레이드 영상(`1000018703-…mp4`)의 툴팁 — 툴팁의 `이름 Lv.n` 과 효과 문장을
 *     `wfdb.json` 의 패시브 desc(영문)와 대조. 이 영상들에 툴팁이 뜨지 않은 계열은
 *     같은 표기 규칙(‘~ 데미지 향상’ · ‘~ 실험형’)을 따르는 유저 제공 목록으로 채워 23계열 전부 확정.
 *  7) 2026-12-15 센티넬 조합 스크린샷 3장(`1000018731`, `1000018729`, `1000018733`) — 조합 카드에
 *     한국어 센티넬 이름이 그대로 보여 21종 전부 확정(가시=Thornspike, 신속한 깃털=Swiftplume 등).
 * 확인되지 않은 이름은 영문명 그대로 표시하고 추측 번역은 넣지 않는다.
 */

/** 기혼 45종 중 확인된 한국어명 */
export const KO_SPIRIT_NAME: Record<string, string> = {
  "Phantom Dog": "환령견", // 영상 Lv.9 · 탄도 연산 Lv.2 · 3.6%
  "Flame Stinger": "불꽃 송곳", // 유저 제공(2026-12-15)
  "Golden Wing": "금익", // 유저 제공
  Tyrant: "폭룡", // 유저 제공
  "Evil Eye": "마안", // 유저 제공
  "Blood Bat": "피 박쥐", // 유저 제공
  "Dark Crow": "암아", // 유저 제공
  "Shadow Crane": "암학", // 유저 제공
  Dragonfly: "잠자리", // 유저 제공
  Rhino: "코뿔소", // 유저 제공
  Antelope: "영양", // 유저 제공
  Spike: "가시", // 유저 제공
  "Crimson Shadow": "적영", // 유저 제공
  "Azure Phoenix": "청난", // 유저 제공
  Pudding: "푸딩", // 유저 제공
  Fireball: "불덩이", // 유저 제공
  "Dragon Emperor": "용제", // 영상 Lv.8 · 포화 사격 Lv.2 · 60%/16.5%
  "Battle Diva": "전희", // 영상 Lv.7 · 방어 강화 Lv.2 · 24%
  "Aqua Spirit": "수령", // 영상 Lv.17 · 비상 실드 Lv.4 · 46.5%/35%
  Faeling: "선령", // 영상 Lv.11 · 다중 사격 Lv.3 · 405%
  "Star Envoy": "성사", // 유저 사용명 · 열에너지 난류
  "Gloom Moon": "암월", // 영상 Lv.9 · 올라운더 Lv.2 · 24%
  "Magic Armor": "마갑", // 영상 Lv.5 · 고급 열에너지 강화 Lv.2 · 7.8%
  "Snow Maiden": "설녀", // 영상 Lv.7 · 방깎 Lv.2 · 10초/150
  "Toad Lord": "와황", // 영상 Lv.12 · 오버히트 Lv.3 · 10.5%/8중첩
  Wyvern: "익룡", // 영상 Lv.16 · 협동 작전 Lv.4 · 10%/3%/24%
  Octopus: "문어", // 영상 Lv.19 · 드론 오버클럭 Lv.4 · 20%
  "Steel Claw": "강철 발톱", // 영상 Lv.16 · 고급 센티넬 오버로드 Lv.4 · 8%
  "Berserk Dragon": "광룡", // 유저 사용명 · 방어 역장
  Howler: "포효", // 영상 Lv.15 · 지능형 반격 Lv.4 · 460%
  "Blade Wing": "칼날 날개", // 영상 Lv.14 · 전술 연산 Lv.3 · 17.5%
  Cheetah: "치타", // 영상 Lv.17 · 전자기 공진 Lv.4 · 460%
  Dolphin: "돌고래", // 영상 Lv.22 · 이중 사격 Lv.5 · 390%
  "Savage Wolf": "광랑", // 영상 Lv.22 · 중급 반사 역장 Lv.5 · 6.2%
  Mammoth: "매머드", // 영상 Lv.25 · 중급 지능 회피 Lv.6 · 30%/16%/32%
  "God Warrior": "거신병", // 영상 Lv.23 · 무기 과부하 Lv.5 · 7%/27%/6초
  Lantern: "초롱", // 영상 Lv.35 · 리페어 강화 Lv.8 · 4초/38%
  Salamander: "화석", // 영상 Lv.36 · 장갑 강화 Lv.8 · 7.7%
  "Venom Scorpion": "독갈", // 영상 Lv.28 · 오버로드 Lv.6 · 30%
  Ladybug: "무당벌레", // 유저 사용명 · 비상 리페어
  "War Eagle": "전응", // 영상 Lv.35 · 내폭 장갑 Lv.8 · 17.3%
  Obsidian: "혹요석", // 영상 Lv.45 · 차지 Lv.10 · 15.8%
  Stargazer: "생동", // 영상 Lv.48 · 열에너지 강화 Lv.10 · 15.8%
  Dango: "단자", // 영상 Lv.46 · 초급 반사 역장 Lv.10 · 15.8%
  Guru: "그루", // 영상 Lv.49 · 초급 지능 회피 Lv.10 · 15.8%
};

/**
 * 센티넬 21종 — 2026-12-15 유저 조합 스크린샷 3장(`1000018731`·`1000018729`·`1000018733`)의
 * 조합 카드에 적힌 이름 그대로. 21종 전부 확인됐다.
 * (아크 라이트·격노의 살육·천공의 기기는 앞서 유저 사용명으로 먼저 확인된 것)
 */
export const KO_SENTINEL_NAME: Record<string, string> = {
  Rendclaw: "갈퀴 발톱", // 조합 '종언의 서곡'
  Onslaught: "기습", // 조합 '종언의 서곡'
  Ironhide: "헤비 갑옷", // 조합 '종언의 서곡'
  Swiftplume: "신속한 깃털", // 조합 '종언의 서곡'
  Doomblast: "격노의 살육", // 조합 '양자 분노' · 유저 사용명
  "Celestial Array": "천공의 기기", // 조합 '환상 장벽' · 유저 사용명
  Rageflame: "분노의 화염", // 조합 '양자 분노'
  Bedrock: "반석", // 조합 '공간속에 용의 숭결'
  Whirlblade: "회전 칼날", // 조합 '그림자 협죽곡'
  Glimshade: "흐르는 그림자", // 조합 '그림자 협죽곡'
  Arcglow: "아크 라이트", // 조합 '그림자 협죽곡' · 엔진 키 arc
  Dragontooth: "드래곤 치아", // 조합 '공간속에 용의 숭결'
  Azurewing: "푸른 날개", // 조합 '환상 장벽'
  Aegis: "성스러운 방패", // 조합 '트윈 스타 펄스'
  Shadeguard: "그림자 수호자", // 조합 '심연에 용의 숭결'
  Miragestar: "환상스타", // 조합 '별빛 순례'
  Thornspike: "가시", // 조합 '트윈 스타 펄스' (기혼 Spike 와 같은 표기지만 다른 항목)
  Savageplate: "야만의 갑", // 조합 '강철 창궁'
  Flashstrike: "섬광 타격", // 조합 '심연에 용의 숭결'
  Stormquill: "폭풍의 날개", // 조합 '강철 창궁'
  Gridstar: "규격의 별", // 조합 '별빛 순례'
};

/**
 * 드론 27종 — 2026-12-15 유저가 올린 도감 스크린샷 2장
 * (`attachments/2026-12-15/1000018724-….jpg`, `1000018726-….jpg`) 에서 읽은 이름.
 * 도감의 1~27번 순서가 `wfdb.json` 드론 id 1~27 과 100% 일치해 27종 전부 확정됐다.
 * (궁수자리만 앞서 영상에서 먼저 확인된 것)
 */
export const KO_DRONE_NAME: Record<string, string> = {
  Draco: "용자리", // 1 · 도감 1번
  Orion: "오리온자리", // 2
  Aquila: "독수리자리", // 3
  Pavo: "공작자리", // 4
  Apus: "극락조자리", // 5
  Grus: "두루미자리", // 6
  Sagittarius: "궁수자리", // 7 · SR · 연소 · 액티브 6급 260% (영상)
  Lyra: "거문고자리", // 8
  Fornax: "화로자리", // 9
  Cyclops: "키클롭스", // 10
  Hydra: "히드라", // 11
  Harpy: "하피", // 12
  Naga: "나가", // 13
  Unicorn: "유니콘", // 14
  Medusa: "메두사", // 15
  Lich: "리치", // 16
  Cerberus: "지옥견", // 17
  "Scorpion lion": "만티코어", // 18 · 영문과 인게임명이 다른 유일한 예
  Hunter: "사냥꾼", // 19
  Courier: "사절", // 20
  Scout: "척후", // 21
  Sentry: "초병", // 22
  Guard: "수비수", // 23
  Knight: "기사", // 24
  Gladiator: "검투사", // 25
  Ranger: "레인져", // 26 · 인게임 표기가 '레인져'
  Ninja: "닌자", // 27
};

/**
 * 드론 패시브 23계열 — 인게임 표기 그대로(23/23).
 * 툴팁은 `이름 Lv.n` + 효과 한 줄로 뜬다. 주석은 그 이름이 어떤 효과인지(wfdb.json desc) 근거다.
 */
export const KO_PASSIVE_NAME: Record<string, string> = {
  "Skill Boost": "스킬 데미지 향상", // 드론 스킬 직접 데미지 +35%
  "Reflect Boost": "반사 데미지 향상",
  "Drone Damage Boost": "드론 데미지 향상",
  "Resistance Boost": "드론에 받은 데미지 감소",
  "Cheating Death": "구사일생",
  "Overload Strike": "보스에게 데미지 증가",
  "Physical Boost": "물리 피해 증가",
  "Energy Boost": "에너지 피해 증가",
  "Trajectory Refined": "탄도 개량",
  "Experimental Trajectory Refined": "탄환 증폭 실험형", // 전투 시작 5초 이내 탄도 +1 · 49%
  "Experimental Quick Reload": "폭발 장전 실험형", // 전투 시작 5초 후 공격 속도 +18%
  "Explosive Shell": "고폭 탄환",
  "Burning Boost": "연소 데미지 향상", // 드론 연소 데미지(연소 드론 전용)
  "Cooldown Cut": "쿨타임 감축", // 드론 스킬 쿨타임 −
  "Normal Attack Boost": "일반 공격 데미지 증가", // 드론 일반 공격 피해 +
  "Precision Strike": "정밀 타격", // 드론 일반 공격 명중률 +
  "Spot Weakness": "약점 정위", // 드론 일반 공격 크리티컬률 +24.5%
  "Raging Assault": "광폭 타격", // 드론 일반 공격 크리티컬 데미지 +50%
  "Quick Reload": "폭발 장전", // 드론 일반 공격 속도 +
  "Giant Bullet": "탄환 증폭", // 일반 공격 총알 크기 +50% (PvP 미적용)
  "Armor Piercer": "철갑탄", // 일반 공격 관통 (PvP 미적용)
  "Tracking Bomb": "추적탄", // 명중 후 3회 도탄 · 205% (PvP 미적용)
  "Jamming Shot": "방해 사격", // 명중 시 목표 이동속도 −20% (PvP 미적용)
};

/** 영문 속성 라벨 → 한국어 (카드의 '속성 보너스' 줄과 같은 표기) */
export const KO_ATTR_LABEL: Record<string, string> = {
  Dodge: "회피율",
  "DMG reduction vs Bosses": "보스에 받은 피해 감소",
  "DMG increase vs Bosses": "보스에 대한 데미지 증가",
  "Crit DMG": "크리티컬 데미지",
  "Final DMG increase": "최종 피해 증가",
  "Final DMG decrease": "최종 피해 감소",
  "Crit rate": "크리티컬률",
  "Crit resistance": "크리티컬 저항",
  "Crit DMG reduction": "크리티컬 피해 감소",
  "Reflect decrease": "반사 약화",
  "Reflect enhancement": "반사 강화",
  "Sentinel decrease": "센티넬 약화",
  "Sentinel enhancement": "센티넬 강화",
  "Healing enhancement": "치료 강화",
  "Healing decrease": "치료 약화",
  "Burning enhancement": "연소 강화",
  "Burning decrease": "연소 약화",
  "Electric enhancement": "전기 강화",
  "Electric decrease": "전기 약화",
  "Physical attack": "물리 공격",
  "Energy attack": "에너지 공격",
  "Physical defense": "물리 방어",
  "Energy defense": "에너지 방어",
  "Hit rate": "명중률",
};

/**
 * 센티넬 rider(패시브)의 영문 키 → 한국어.
 * `wfdb.json` 센티넬 `buff` 블록은 기혼 속성 라벨과 철자가 달라(대문자·'Final Damage Decrease') 따로 둔다.
 */
export const KO_SENTINEL_ATTR: Record<string, string> = {
  "Crit Rate": "크리티컬률",
  "Dodge Rate": "회피율",
  "Electric Enhancement": "전기 강화",
  "Reflect Enhancement": "반사 강화",
  "Burning Enhancement": "연소 강화",
  "Healing Enhancement": "치료 강화",
  "Final Damage Decrease": "최종 피해 감소",
  "Damage Boost": "피해 증가",
};

/** 등급 색 — 영상에서 확인: UR+ 적색 / UR 금색 / SSR 보라 / SR 파랑 / R 초록 */
export const GRADE_COLOR_KO: Record<string, string> = {
  "UR+": "적색",
  UR: "금색",
  SSR: "보라",
  SR: "파랑",
  R: "초록",
};

/**
 * 센티넬 패시브 스킬 18계열 — 인게임 속성 화면의 한국어 표기(KO_ATTR_LABEL)와 같은 말.
 * `wfdb.json`의 `sentinelPassives[].name`(영문)과 1:1.
 */
export const KO_SENTINEL_PASSIVE_NAME: Record<string, string> = {
  Attack: "공격력",
  HP: "최대 HP",
  "Crit Damage": "크리티컬 피해",
  "Crit Damage Reduction": "크리티컬 피해 감소",
  "Electric Enhancement": "전기 강화",
  "Electric Decrease": "전기 약화",
  "Burning Enhancement": "연소 강화",
  "Burning Decrease": "연소 약화",
  "Reflect Enhancement": "반사 강화",
  "Reflect Decrease": "반사 약화",
  "Crit Rate": "크리티컬률",
  "Crit Resistance": "크리티컬 저항",
  "Dodge Rate": "회피율",
  "Hit Rate": "명중률",
  "Sentinel Enhancement": "센티넬 강화",
  "Sentinel Decrease": "센티넬 약화",
  "Healing Enhancement": "치료 강화",
  "Healing Decrease": "치료 약화",
};

export type NameKind = "spirit" | "sentinel" | "drone" | "passive" | "sentinelPassive";

/** 종류 구분 없이 쓰는 평면 사전 (기혼·센티넬·드론) */
export const KO_NAME: Record<string, string> = {
  ...KO_SPIRIT_NAME,
  ...KO_SENTINEL_NAME,
  ...KO_DRONE_NAME,
};

export function koName(en: string): string | null {
  return KO_NAME[en] ?? null;
}

/** `한국어 (영문)` — 확인된 한국어명이 없으면 영문만 */
export function displayName(en: string): string {
  const ko = KO_NAME[en];
  return ko ? `${ko} (${en})` : en;
}

export const NAME_DICT: Record<NameKind, Record<string, string>> = {
  spirit: KO_SPIRIT_NAME,
  sentinel: KO_SENTINEL_NAME,
  drone: KO_DRONE_NAME,
  passive: KO_PASSIVE_NAME,
  sentinelPassive: KO_SENTINEL_PASSIVE_NAME,
};

/**
 * 같은 대상의 다른 표기 — 읽은 이름 → 영문 정본 이름.
 *
 * 2026-12-17 영상(1000018960)의 드론 탭에서 **공수자리**로 찍혔다(아쿠일라=독수리자리와 같은 드론).
 * 도감에는 '독수리자리'로 적혀 있어 그대로 두면 상대 드론 1기가 통째로 빠진다.
 */
export const KO_NAME_ALIAS: Record<NameKind, Record<string, string>> = {
  spirit: {},
  sentinel: {},
  drone: { 공수자리: "Aquila" },
  passive: {},
  sentinelPassive: {},
};

/** 영문 이름 → 한국어 이름 */
export function koOf(kind: NameKind, en: string): string | null {
  return NAME_DICT[kind][en] ?? null;
}

/** 한국어 이름 → 영문 이름 (없으면 null) */
export function enOf(kind: NameKind, ko: string): string | null {
  const q = String(ko || "").replace(/\s+/g, "");
  for (const [en, k] of Object.entries(NAME_DICT[kind])) {
    if (k.replace(/\s+/g, "") === q) return en;
  }
  return null;
}

/** 원본 데이터의 전체 개수 — 한국어명 커버리지 검증에 쓴다 */
export const NAME_TOTALS: Record<NameKind, number> = {
  spirit: 45,
  sentinel: 21,
  drone: 27,
  passive: 23,
  sentinelPassive: 18,
};

/** 확인된 한국어명 개수 (보고·UI 표기용) */
export function koCoverage(): Record<NameKind, number> {
  return {
    spirit: Object.keys(KO_SPIRIT_NAME).length,
    sentinel: Object.keys(KO_SENTINEL_NAME).length,
    drone: Object.keys(KO_DRONE_NAME).length,
    passive: Object.keys(KO_PASSIVE_NAME).length,
    sentinelPassive: Object.keys(KO_SENTINEL_PASSIVE_NAME).length,
  };
}
