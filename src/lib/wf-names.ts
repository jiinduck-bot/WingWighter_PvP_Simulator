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

/** 센티넬 — 효과 구조로 확인된 3종 + 유저 사용명 */
export const KO_SENTINEL_NAME: Record<string, string> = {
  Arcglow: "아크 라이트",
  Doomblast: "격노의 살육",
  "Celestial Array": "천공의 기기",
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

/** 드론 패시브 23계열 중 영상에서 확인된 이름 */
export const KO_PASSIVE_NAME: Record<string, string> = {
  "Reflect Boost": "반사 데미지 향상",
  "Drone Damage Boost": "드론 데미지 향상",
  "Resistance Boost": "드론에 받은 데미지 감소",
  "Cheating Death": "구사일생",
  "Overload Strike": "보스에게 데미지 증가",
  "Physical Boost": "물리 피해 증가",
  "Energy Boost": "에너지 피해 증가",
  "Trajectory Refined": "탄도 개량",
  "Experimental Trajectory Refined": "탄환 증폭 실험형",
  "Experimental Quick Reload": "폭발 장전 실험형",
  "Explosive Shell": "고폭 탄환",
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

/** 등급 색 — 영상에서 확인: UR+ 적색 / UR 금색 / SSR 보라 / SR 파랑 / R 초록 */
export const GRADE_COLOR_KO: Record<string, string> = {
  "UR+": "적색",
  UR: "금색",
  SSR: "보라",
  SR: "파랑",
  R: "초록",
};

export type NameKind = "spirit" | "sentinel" | "drone" | "passive";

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

/** 확인된 한국어명 개수 (보고·UI 표기용) */
export function koCoverage(): Record<NameKind, number> {
  return {
    spirit: Object.keys(KO_SPIRIT_NAME).length,
    sentinel: Object.keys(KO_SENTINEL_NAME).length,
    drone: Object.keys(KO_DRONE_NAME).length,
    passive: Object.keys(KO_PASSIVE_NAME).length,
  };
}
