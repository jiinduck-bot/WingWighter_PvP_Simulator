import type { MainGrade, ParsedHidden, ParsedHiddenDrone, ParsedHiddenPassive, ParsedHiddenSpirit, ParsedSide, PassiveGradeName, SetKind } from "./parse-types";
import { MAIN_GRADES } from "./parse-types";
import { INT_ROW_KEYS, PERCENT_MAX, VIEW_KEYS, isCopiedPercent, isPercentKey, type ViewKey } from "./fields";
import type { SentinelKey } from "./sim-engine";

/** 스탯 화면에서 읽어 오는 항목 */
export const NUM_KEYS = [
  "cp",
  "hp",
  "physBreak",
  "physDef",
  "engBreak",
  "engDef",
  "mainAtk",
  "wingAtk",
  "missileAtk",
  "mainDmgUp",
  "wingDmgUp",
  "missileDmgUp",
  "mainAs",
  "wingAs",
  "missileAs",
  "acc",
  "dodge",
  "crit",
  "critRes",
  "critDmg",
  "critDmgRes",
  "dmgUp",
  "dmgRed",
  "pvpUp",
  "pvpDown",
  "allDmgDown",
  "healUp",
  "healDown",
  "sentUp",
  "sentDown",
  "burnUp",
  "burnDown",
  "reflectUp",
  "mainCritDmg",
  "wingCritDmg",
  "missileCritDmg",
  "mainCritDmgRes",
  "wingCritDmgRes",
  "missileCritDmgRes",
] as const;

export type NumKey = (typeof NUM_KEYS)[number];

/** 값이 말이 되는 범위를 벗어나면 버린다(오독 방지) — % 행은 상한 PERCENT_MAX(1000) */
export const BOUNDS: Record<NumKey, [number, number]> = {
  cp: [0, 2_000_000_000_000],
  hp: [0, 500_000_000],
  physBreak: [0, 100_000],
  physDef: [0, 100_000],
  engBreak: [0, 100_000],
  engDef: [0, 100_000],
  mainAtk: [0, 100_000_000],
  wingAtk: [0, 100_000_000],
  missileAtk: [0, 100_000_000],
  mainDmgUp: [-200, PERCENT_MAX],
  wingDmgUp: [-200, PERCENT_MAX],
  missileDmgUp: [-200, PERCENT_MAX],
  mainAs: [-200, PERCENT_MAX],
  wingAs: [-200, PERCENT_MAX],
  missileAs: [-200, PERCENT_MAX],
  reflectUp: [-200, PERCENT_MAX],
  acc: [-500, PERCENT_MAX],
  dodge: [-500, PERCENT_MAX],
  crit: [-500, PERCENT_MAX],
  critRes: [-500, PERCENT_MAX],
  critDmg: [-200, PERCENT_MAX],
  critDmgRes: [-200, PERCENT_MAX],
  dmgUp: [-200, PERCENT_MAX],
  dmgRed: [-200, PERCENT_MAX],
  pvpUp: [-200, PERCENT_MAX],
  pvpDown: [-200, PERCENT_MAX],
  allDmgDown: [-200, PERCENT_MAX],
  healUp: [-200, PERCENT_MAX],
  healDown: [-200, PERCENT_MAX],
  sentUp: [-200, PERCENT_MAX],
  sentDown: [-200, PERCENT_MAX],
  burnUp: [-200, PERCENT_MAX],
  burnDown: [-200, PERCENT_MAX],
  mainCritDmg: [0, PERCENT_MAX],
  wingCritDmg: [0, PERCENT_MAX],
  missileCritDmg: [0, PERCENT_MAX],
  mainCritDmgRes: [0, PERCENT_MAX],
  wingCritDmgRes: [0, PERCENT_MAX],
  missileCritDmgRes: [0, PERCENT_MAX],
};

/**
 * 인게임 '속성 정보' 창의 참고 행(PvP 미반영) 28개.
 * `fields.ts`의 창 순서를 그대로 쓴다 — 화면·프롬프트·저장이 모두 이 순서다.
 */
export const VIEW_NUM_KEYS: readonly ViewKey[] = VIEW_KEYS;

export type ViewNumKey = ViewKey;

/**
 * 참고 행은 화면 표시용이라 범위를 넓게 두지만, % 행 상한은 1000 이다(2026-12-31 v5.5).
 * 2598%(= 65행 '엘리트 적에 대한 공격' 정수 복사) 같은 오독이 예전 상한 3000~5000 을 그대로 통과했다.
 */
export const VIEW_BOUNDS: Record<ViewKey, [number, number]> = {
  viewElecUp: [-200, PERCENT_MAX],
  viewElecDown: [-200, PERCENT_MAX],
  viewReflectDown: [-200, PERCENT_MAX],
  viewAllDmgUp: [-200, PERCENT_MAX],
  viewAirDmgUp: [-200, PERCENT_MAX],
  viewAirDmgDown: [-200, PERCENT_MAX],
  viewGroundDmgUp: [-200, PERCENT_MAX],
  viewGroundDmgDown: [-200, PERCENT_MAX],
  viewBossDmgUp: [-200, PERCENT_MAX],
  viewBossDmgDown: [-200, PERCENT_MAX],
  viewMissileTakenDown: [-200, PERCENT_MAX],
  viewEliteDmgUp: [-200, PERCENT_MAX],
  viewEliteDmgDown: [-200, PERCENT_MAX],
  viewNormalDmgUp: [-200, PERCENT_MAX],
  viewNormalDmgDown: [-200, PERCENT_MAX],
  viewMainTakenDown: [-200, PERCENT_MAX],
  viewWingTakenDown: [-200, PERCENT_MAX],
  viewMainCritRate: [-200, PERCENT_MAX],
  viewMainCritRes: [-200, PERCENT_MAX],
  viewWingCritRate: [-200, PERCENT_MAX],
  viewWingCritRes: [-200, PERCENT_MAX],
  viewMissileCritRate: [-200, PERCENT_MAX],
  viewMissileCritRes: [-200, PERCENT_MAX],
  viewAirAtk: [0, 100_000_000],
  viewGroundAtk: [0, 100_000_000],
  viewBossAtk: [0, 100_000_000],
  viewEliteAtk: [0, 100_000_000],
  viewNormalAtk: [0, 100_000_000],
};

/** 판독 프롬프트 공통부 — 두 호출(① 핵심 / ② 참고)이 함께 쓴다 */
const PROMPT_INTRO = `당신은 모바일 게임 '윙파이터(Wing Fighter)'의 PvP 스탯 화면을 읽는 판독기입니다.
첨부된 이미지는 사용자가 고른 스크린샷 또는 비교 동영상에서 자동 추출한 프레임이며, 최대 26장입니다.
각 장은 상대(또는 본인)의 '속성 정보'·'속성 비교'·'전투 기록' 화면이고, 스크롤되어 항목이 장마다 나뉠 수 있습니다.
모든 장을 합쳐 한 사람당 JSON 객체 1개로 병합하세요. 장수만큼 players를 만들지 마세요.

## 여러 장·동영상 프레임 병합 (가장 중요)
- 같은 화면이 여러 장에 겹칠 수 있습니다. 같은 항목은 값 하나만 쓰고, 가장 선명하고 잘리지 않은 장의 값을 씁니다.
- 단, 기혼 '상세 정보' 팝업은 레이아웃(제목·속성 보너스·업그레이드 버튼)이 똑같아 보여도 캐릭터 그림과 이름·LV이 다르면 **서로 다른 기혼**입니다. '같은 화면 겹침'으로 묶어 하나로 합치지 마세요.
- 스크롤로 나뉜 화면(기본 속성 → 전투 속성 → 전투 저항 → 특수 속성 → PVP → 무기별 데미지 증가/공격 속도 → 크리티컬)을 이어 붙여 한 세트로 통합합니다. 한 장에 다 보이지 않아도 누락으로 보지 마세요.
- 동영상 프레임에는 로딩·전환·모션블러·과도기 화면이 섞입니다. UI 글자가 또렷한 프레임만 쓰고, 흐리거나 잘린 장은 무시하세요.
- 프레임마다 왼쪽/오른쪽 인물이 바뀌지 않습니다. 닉네임으로 같은 인물인지 확인하세요.
- 같은 항목의 값이 장마다 다르면(수치가 바뀌는 중) 가장 선명하게 보인 값을 쓰고 notes에 한 줄로 밝히세요.
- 프레임 폭이 800px로 줄어 숫자가 작을 수 있습니다. 확대해서 읽되, 읽을 수 없으면 추측하지 말고 null로 두세요.

## 읽기 누락 금지 (두 번째로 중요)
- 매핑 표의 항목은 어느 한 장에서든 그 행 이름이 보이면 반드시 값을 채우세요. "화면 아래라 잘렸다"·"다른 장에 있겠지" 같은 이유로 비우지 말고, 그 행이 온전히 보이는 다른 장을 찾아 읽으세요.
- 판독을 마치기 전에 각 장을 위에서 아래로 다시 훑으며, 보이는 행 이름이 매핑 표에 있는데 아직 null인 항목이 없는지 확인하세요.
- 화면 아래가 잘린 항목은 같은 장의 위쪽 행 이름과 정렬을 맞춰 읽으세요. 정렬이 어긋나면 그 항목은 null입니다(값을 다른 행에서 가져오지 마세요).

## 속성 비교 화면 — 가려진 행 이름 주의
- '속성 비교' 화면은 스크롤 중 상단 제목·섹션 표시줄(기본 속성·전투 속성·전투 저항·특수 속성)이 맨 위 행의 **이름을 가릴 수 있습니다**. 행 이름(가운데 글자)이 온전히 보이는 장면에서만 그 값을 읽으세요. 이름이 가려진 줄의 숫자를 다른 항목에 짐작해 넣지 마세요(추측 금지).
- 각 행은 [왼쪽 값] [항목명] [오른쪽 값] 순서입니다. 왼쪽 값은 position "left", 오른쪽 값은 position "right" 로 나눠 적으세요.
- 숫자 일부가 반투명한 흰 원(터치 표시)에 가려진 줄은 그 장에서 읽지 말고, 같은 줄이 가려지지 않은 다른 장에서 값을 찾아 읽으세요(다른 행의 값으로 대신 채우지 마세요).
- 한 장에 6줄 안팎만 보입니다. 여러 장을 이어 붙여 모든 행을 채우세요.

## 이름이 비슷한 행 구분 (오독 방지)
- '에너지 방어 격파'(예: 2528)와 '에너지 방어'(예: 3064)처럼 이웃한 두 행은 서로 다른 값입니다. 한 행의 값을 다른 행에 쓰지 말고 각각 따로 읽으세요. 물리 방어 격파 / 물리 방어도 같습니다.
- 이 화면에서 '데미지'와 '피해'는 같은 뜻입니다. 표의 표기와 달라도 같은 항목이면(예: 화면은 '메인건 데미지 증가', 표는 '메인건 피해 증가') 반드시 그 항목으로 읽으세요.
- PVP·모든 적·무기별 데미지 증가·공격 속도 행은 '특수 속성' 블록의 아래쪽(치료·센티넬 행 다음, 대공·보스 행 앞)에 이어서 나옵니다. 이 구간까지 끝까지 확인하세요.

## 플레이어 구분
- 이미지에 보이는 플레이어를 players 배열에 담습니다.
- '속성 비교' 화면: 왼쪽 열 = position "left", 오른쪽 열 = position "right". 각 행은 [왼쪽값] [항목명] [오른쪽값] 순서입니다.
- 창 제목이 '유저' 또는 '사용자'인 프로필 팝업: '유저'는 **창 제목**일 뿐 닉네임이 아닙니다(닉네임·hidden.ownerName 에 '유저'라고 적지 말고, 프로필에 적힌 [군단] 없는 실제 닉네임 예: '이압'을 적으세요).
  · 그 프로필은 '속성 비교'의 두 사람 중 한 사람의 것입니다. 프로필의 전투력이 왼쪽 열과 같으면 position "left" 객체에, '상대편 전투력'과 같으면 position "right" 객체에 병합하세요 — 'only' 플레이어를 새로 만들지 마세요.
  · 프로필의 '속성(PVP)' 8행 값(HP·메인건 공격·윙건 공격·미사일 공격·물리 방어 격파·물리 방어·에너지 방어 격파·에너지 방어)은 비교창에서 그 사람의 열과 같은 값입니다. 반대쪽(왼쪽=본인) 값에 넣지 마세요.
- 한 사람의 프로필/속성 정보만 보이면 position "only".
- '전투 기록' 카드가 위/아래로 있으면 위 = left, 아래 = right.
- 닉네임에서 군단 태그([영웅문] 같은 대괄호)는 빼세요. 예: '[영웅문] ༒빨뚜༒' → '༒빨뚜༒'
- 화면 위/모서리의 효과·버프 표시와 재화(예: '연소_연약', '연소 강화 +', 별·다이아 숫자)는 닉네임이 아닙니다. 닉네임은 프로필·전투 기록·비교 화면에 이름으로 적혀 있을 때만 쓰고, 없으면 null로 두세요.
- 같은 플레이어가 여러 장에 나오면 중복은 무시하고 가장 선명한 값을 씁니다.

## 인게임 '속성 정보' 창의 행 순서 (2026-12-16 스샷 4장으로 확정)
'속성 정보' 창은 항상 이 순서로 나옵니다. 위→아래로 순서대로 읽고, **행 이름**으로 값을 옮기세요.
[헤더]      닉네임 · 전투력 · 공격 속성(물리/에너지)
[기본 속성]  메인건 공격 → 윙건 공격 → 미사일 공격 → HP
[전투 속성]  크리티컬률 → 회피율 → 전기 강화 → 연소 강화 → 반사 강화
[전투 저항]  크리티컬 저항 → 명중률 → 전기 약화 → 연소 약화 → 반사 약화
[특수 속성]  (52행, 순서 고정)
  물리 방어 격파 → 물리 방어 → 에너지 방어 격파 → 에너지 방어 → 최종 피해 증가 → 최종 피해 감소 →
  센티넬 강화 → 센티넬 약화 → 치료 강화 → 치료 약화 → 모든 적 대한 데미지 증가 → 모든 적에서 받은 데미지 감소 →
  PVP 데미지 → PVP 데미지 감소 → 대공 데미지 증가 → 공중 적에서 받은 데미지 감소 → 대지/대해 데미지 증가 →
  지면/해면 적에서 받은 데미지 감소 → 보스에 대한 데미지 증가 → 보스에서 받은 데미지 감소 → 미사일에서 받은 데미지 감소 →
  엘리트 적에 대한 데미지 증가 → 엘리트 적에서 받은 데미지 감소 → 일반 적에 대한 데미지 증가 → 일반 적에서 받은 데미지 감소 →
  메인건 데미지 증가 → 메인건에서 받은 데미지 감소 → 윙건 데미지 증가 → 윙건에서 받은 데미지 감소 → 미사일 데미지 증가 →
  메인건 공격 속도 → 윙건 공격 속도 → 미사일 공격 속도 → 크리티컬 피해 → 크리티컬 피해 감소 →
  메인건 크리티컬률 → 메인 크리티컬 저항 → 윙건 크리티컬률 → 윙건 크리티컬 저항 → 미사일 크리티컬률 → 미사일 크리티컬 저항 →
  메인건 크리티컬 데미지 → 메인건 크리티컬 데미지 감소 → 윙건 크리티컬 데미지 → 윙건 크리티컬 데미지 감소 →
  미사일 크리티컬 데미지 → 미사일 크리티컬 데미지 감소 → 대공 공격 → 대지/대해 공격 → 보스에 대한 공격 →
  엘리트 적에 대한 공격 → 일반 적에 대한 공격
'속성 비교' 화면은 이 중 일부 행만 좌우로 보여 줍니다. 행 이름이 보이면 그 순서 안에서 몇 번째 줄인지로 정렬을 확인하세요.
`;

/** ① PvP 계산 항목 39행 표 — 핵심 판독 호출 전용 */
const PROMPT_CORE_TABLE = `## ① PvP 계산 항목 (39개 — 최우선, 정확도가 승률을 바꿉니다)
표의 표기와 화면 표기가 달라도 같은 항목이면 읽습니다. 이 39개를 **먼저 전부** 채우세요.
| 필드 | 화면 표기 | 형식 |
| cp | 전투력 / 상대편 전투력 (헤더) | 정수 |
| mainAtk | 메인건 공격 / 메인건 공격력 | 정수 |
| wingAtk | 윙건 공격 / 윙건 공격력 | 정수 |
| missileAtk | 미사일 공격 / 미사일 공격력 | 정수 |
| hp | HP / 최대 HP | 정수 |
| crit | 크리티컬률 | % |
| dodge | 회피율 | % |
| burnUp | 연소 강화 | % |
| reflectUp | 반사 강화 | % |
| critRes | 크리티컬 저항 | % |
| acc | 명중률 | % |
| burnDown | 연소 약화 | % |
| physBreak | 물리 방어 격파 | 정수 |
| physDef | 물리 방어 | 정수 |
| engBreak | 에너지 방어 격파 | 정수 |
| engDef | 에너지 방어 | 정수 |
| dmgUp | 최종 피해 증가 | % |
| dmgRed | 최종 피해 감소 | % |
| sentUp | 센티넬 강화 | % |
| sentDown | 센티넬 약화 | % |
| healUp | 치료 강화 / 치유 강화 | % |
| healDown | 치료 약화 / 치유 약화 | % |
| allDmgDown | 모든 적에서 받은 데미지 감소 (= 모든 적 피해 감소) | % |
| pvpUp | PVP 데미지 | % |
| pvpDown | PVP 데미지 감소 (= PVP 피해 감소) | % |
| mainDmgUp | 메인건 데미지 증가 (= 메인건 피해 증가) | % |
| wingDmgUp | 윙건 데미지 증가 (= 윙건 피해 증가) | % |
| missileDmgUp | 미사일 데미지 증가 (= 미사일 피해 증가) | % |
| mainAs | 메인건 공격 속도 | % |
| wingAs | 윙건 공격 속도 | % |
| missileAs | 미사일 공격 속도 | % |
| critDmg | 크리티컬 피해 | % |
| critDmgRes | 크리티컬 피해 감소 | % |
| mainCritDmg | 메인건 크리티컬 데미지 (= 메인건 크리티컬 피해) | % |
| mainCritDmgRes | 메인건 크리티컬 데미지 감소 (= 메인건 크리티컬 피해 감소) | % |
| wingCritDmg | 윙건 크리티컬 데미지 (= 윙건 크리티컬 피해) | % |
| wingCritDmgRes | 윙건 크리티컬 데미지 감소 (= 윙건 크리티컬 피해 감소) | % |
| missileCritDmg | 미사일 크리티컬 데미지 (= 미사일 크리티컬 피해) | % |
| missileCritDmgRes | 미사일 크리티컬 데미지 감소 (= 미사일 크리티컬 피해 감소) | % |
`;

/** ② 참고 항목 28행 표 — 참고 행 판독 호출 전용 */
const PROMPT_VIEW_TABLE = `## ② 참고 항목 (28개 — 인게임 창 그대로 표시용. 화면에 보이면 반드시 채웁니다)
앱은 이 값들을 인게임 창과 같은 자리에 그대로 보여 주기만 합니다.
**②도 필수입니다.** 아래 28행 중 어느 한 장에서든 그 행 이름과 값이 온전히 보이면 반드시 값을 채우세요.
null 은 **어떤 장에도 그 행이 온전히 보이지 않을 때만** 씁니다 — 모델이 아껴 두는 허용이 아닙니다.
②를 비워 두면 앱 화면에 빈칸이 그대로 남습니다(같은 영상에서 매번 다른 행이 비는 원인이 이것이었습니다).
| 필드 | 화면 표기 | 형식 |
| viewElecUp | 전기 강화 (전투 속성) | % |
| viewElecDown | 전기 약화 (전투 저항) | % |
| viewReflectDown | 반사 약화 (전투 저항) | % |
| viewAllDmgUp | 모든 적 대한 데미지 증가 | % |
| viewAirDmgUp | 대공 데미지 증가 | % |
| viewAirDmgDown | 공중 적에서 받은 데미지 감소 | % |
| viewGroundDmgUp | 대지/대해 데미지 증가 | % |
| viewGroundDmgDown | 지면/해면 적에서 받은 데미지 감소 | % |
| viewBossDmgUp | 보스에 대한 데미지 증가 | % |
| viewBossDmgDown | 보스에서 받은 데미지 감소 | % |
| viewMissileTakenDown | 미사일에서 받은 데미지 감소 | % |
| viewEliteDmgUp | 엘리트 적에 대한 데미지 증가 | % |
| viewEliteDmgDown | 엘리트 적에서 받은 데미지 감소 | % |
| viewNormalDmgUp | 일반 적에 대한 데미지 증가 | % |
| viewNormalDmgDown | 일반 적에서 받은 데미지 감소 | % |
| viewMainTakenDown | 메인건에서 받은 데미지 감소 | % |
| viewWingTakenDown | 윙건에서 받은 데미지 감소 | % |
| viewMainCritRate | 메인건 크리티컬률 | % |
| viewMainCritRes | 메인 크리티컬 저항 | % |
| viewWingCritRate | 윙건 크리티컬률 | % |
| viewWingCritRes | 윙건 크리티컬 저항 | % |
| viewMissileCritRate | 미사일 크리티컬률 | % |
| viewMissileCritRes | 미사일 크리티컬 저항 | % |
| viewAirAtk | 대공 공격 | 정수 |
| viewGroundAtk | 대지/대해 공격 (0인 경우가 많음) | 정수 |
| viewBossAtk | 보스에 대한 공격 | 정수 |
| viewEliteAtk | 엘리트 적에 대한 공격 | 정수 |
| viewNormalAtk | 일반 적에 대한 공격 | 정수 |

### ②에서 특히 틀리기 쉬운 쌍 (2026-12-31 영상 20137·20145)
- **'엘리트 적에 대한 데미지 증가'(예: 43.20%) 와 '엘리트 적에 대한 공격'(예: 2598)은 서로 다른 행입니다.**
  공격 행의 정수(2598)를 데미지 증가(%) 행에 절대 쓰지 마세요. 실제로 36행이 65행 값 2598 을 받아 '2598%' 로 표시됐습니다.
- 같은 모양으로 '대공/대지·대해/보스/엘리트/일반 적에 대한 공격' 5행은 **정수**이고,
  '…데미지 증가'·'…에서 받은 데미지 감소' 행은 **%** 입니다. 정수 행과 % 행을 섞지 마세요.
- '지면/해면 적에서 받은 데미지 감소' · '미사일에서 받은 데미지 감소' · '엘리트 적에서 받은 데미지 감소' 는
  '특수 속성' 중간(보스 행 다음, 메인건 행 앞)에 있고, 한 장에 6줄 안팎만 보이므로 **여러 장을 이어 붙여야** 모두 나옵니다.
`;

/** 공통 규칙(하지 말 것·숫자 형식) — 두 호출이 함께 쓴다 */
const PROMPT_RULES = `## 출력 전 마지막 점검 (건너뛰지 마세요)
- 67행 이름을 위→아래로 한 번 훑으며, **화면에 보였는데 아직 null 인 행이 없는지** 확인하세요.
- ② 참고 항목도 같은 점검 대상입니다(28행). 보였으면 채웁니다.
- 확인한 행은 값을, 끝까지 안 보인 행만 null 을 남기세요.

## 절대 하지 말 것
- ②의 값은 ①의 어느 필드에도 넣지 마세요. ①의 값도 ②에 넣지 마세요. 행 이름이 다르면 다른 값입니다.
- '메인건/윙건/미사일 크리티컬률'과 '메인/윙건/미사일 크리티컬 저항'은 ②의 viewMainCritRate·viewMainCritRes·viewWingCritRate·viewWingCritRes·viewMissileCritRate·viewMissileCritRes 에만 적으세요. (예: '메인건 크리티컬률 38.40%'는 crit이 아닙니다.)
  단, 무기별 '크리티컬 데미지'와 '크리티컬 데미지 감소'는 ①의 mainCritDmg·wingCritDmg·missileCritDmg·mainCritDmgRes·wingCritDmgRes·missileCritDmgRes 로 반드시 읽으세요. 이 6개는 critDmg·critDmgRes(전체 크리티컬 피해/감소)와 다른 값입니다.
  예: '메인건 크리티컬 데미지 84.00%' → mainCritDmg 84, '윙건 크리티컬 데미지 감소 29.60%' → wingCritDmgRes 29.6
- 무기별 '데미지 증가'(mainDmgUp·wingDmgUp·missileDmgUp)와 '공격 속도'(mainAs·wingAs·missileAs), '메인건 공격·윙건 공격·미사일 공격' 수치는 반드시 ① 표대로 읽으세요. 이 값들이 있으면 시뮬레이터가 1발 피해를 직접 계산합니다.
- '전기 강화'·'전기 약화'·'반사 약화'는 ②의 viewElecUp·viewElecDown·viewReflectDown 에만. ('반사 강화'는 ①의 reflectUp 입니다.)
- '모든 적 대한 데미지 증가'(0.00% 같은 행)는 ②의 viewAllDmgUp 에만. dmgUp(최종 피해 증가)이 아닙니다.
- 무기별로 받는 피해 감소 행('메인건에서 받은 데미지 감소', '윙건에서 받은 데미지 감소', '미사일에서 받은 데미지 감소')은 ②의 viewMainTakenDown·viewWingTakenDown·viewMissileTakenDown 에만.
- 대상별 행('대공 데미지 증가', '공중 적에서 받은 데미지 감소', '대지/대해 데미지 증가', '지면/해면 적에서 받은 데미지 감소', '보스에 대한 데미지 증가', '보스에서 받은 데미지 감소', '엘리트 적에 대한/에서 받은 데미지 증가·감소', '일반 적에 대한/에서 받은 데미지 증가·감소')은 ②의 해당 view 필드에만.
- 공격력 행('대공 공격', '대지/대해 공격', '보스에 대한 공격', '엘리트 적에 대한 공격', '일반 적에 대한 공격')은 ②의 viewAirAtk·viewGroundAtk·viewBossAtk·viewEliteAtk·viewNormalAtk 에만. mainAtk·wingAtk·missileAtk가 아닙니다.
- '물리 방어 격파 / 물리 방어 / 에너지 방어 격파 / 에너지 방어' 네 줄은 반드시 ①의 physBreak·physDef·engBreak·engDef로 읽으세요. 이 넷은 상대의 공격 속성에 따라 피해를 바꿉니다. 단 '물리 강화/약화'처럼 다른 이름의 행은 쓰지 마세요.
- 'PVP 데미지', 'PVP 데미지 감소', '모든 적에서 받은 데미지 감소'는 반드시 읽어 ①의 pvpUp·pvpDown·allDmgDown에 넣으세요. 이 셋은 승률을 크게 바꿉니다.
- '데미지 데이터'·'전투 데이터' 탭의 피해량 숫자(예: 미사일 125455)는 스탯이 아닙니다. 다만 그 화면 위쪽의 닉네임과 '전투력'은 사용합니다.
- 상단 재화(예: 97.07M, 2054), 레벨, 별 개수, 남은 시간은 무시하세요.
- 화면에 없는 값은 절대 추측하지 말고 null로 두세요.

## 숫자 형식
- 퍼센트는 숫자만: 181.00% → 181.00 (따옴표·%·콤마 금지, 숫자형)
- 전투력·HP는 콤마를 뺀 정수: 60,557,464 → 60557464
- 0.00%는 0으로 적으세요.
`;

/** 숨은 변수(기혼·센티넬·드론)와 세트·공격 속성 — 핵심 판독 호출에만 넣는다 */
const PROMPT_HIDDEN = `## 공격 속성
각 플레이어의 공격 속성이 화면에 글자로 보일 때만 atkType을 적으세요.
('공격 속성: 물리/에너지', '속성: 물리' 같은 행, 또는 프로필 옆 물리/에너지 표기)
보이지 않거나 애매하면 null로 두세요. 추측하지 마세요.
화면에 없어도 이 게임은 공격 속성이 물리와 에너지 둘 중 하나이며, 적힌 글자가 없으면 null입니다.

## 센티넬
센티넬 창이 보이면 sentinelLabel에 이름을 그대로 적고(예: '아크 라이트', '격노의 살육'),
sentinel은 '아크 라이트'→"arc", '격노의 살육'→"rage", '폭풍의 날개'→"storm",
'천공의 기기'→"sky", 그 밖이거나 모르면 "other".
(앱은 이름 21종을 먼저 맞춘 뒤 그 센티넬의 액티브·패시브를 공개 데이터로 적용하므로, 이름이 가장 중요합니다.)
('천공의 기기'는 4초마다 피해를 주고 상대 치유를 50% 깎는 공격형 센티넬입니다. '기기'·'천공'만 보여도 "sky"입니다.)
센티넬은 21종입니다. 이름을 적을 때는 **화면에 적힌 한글 그대로** 쓰세요(영문으로 바꾸지 마세요).
앱이 21종 한글 이름으로 알아서 맞춥니다.

## 센티넬 패시브 스킬 (최대 4칸 — 등급·레벨·계열)
센티넬 화면의 **육각형 아이콘 줄**이 센티넬 패시브 스킬 칸입니다. 화면에 따라 두 가지 모양이 있습니다.
  ⓐ 상세 팝업: '속성 보너스' 아래 나란히 놓인 육각형 아이콘 4개.
     (위에 있는 '패시브 스킬 — 조화의 빛 (Lv.5)' 같은 문장형 스킬은 센티넬 고유 스킬이며 **패시브 칸이 아닙니다.**)
  ⓑ 전체 화면 탭 UI(2026-12-18 이후): '패시브 스킬' 탭 바로 아래 아이콘 줄.
     이 줄은 **맨 앞에 고유 스킬 아이콘(배지 숫자 1~5) 1개 + 그 뒤에 패시브 아이콘(대개 배지 10) 4개**가 붙어 5개로 보입니다.
     **맨 앞 고유 스킬 아이콘은 패시브 칸이 아닙니다 — 반드시 빼고, 뒤의 4개만** hidden.sentinelPassives 에 넣으세요.
- 칸 수: 화면에 보이는 패시브 아이콘 수만큼(최대 4). 고유 스킬 아이콘은 빼고 세세요.
- **grade = 육각형 아이콘의 바깥 테두리 색**: 파랑=Blue, 보라=Purple, 주황·금색·앰버=Orange. (센티넬 패시브에 초록은 없습니다.)
  아이콘 안쪽 그림 색이 아니라 **테두리 선 색**을 보세요. 아이콘 왼쪽 위 검은 원(레벨 배지)과 혼동하지 마세요.
- **level = 아이콘 왼쪽 위(또는 아래) 검은 원 안의 숫자**, 1~10. 드론 패시브의 1~7과 다릅니다.
- **label = 아이콘 그림이 나타내는 계열 이름**. 아래 그림 대조표대로 적으세요:
  · 치료 강화(Healing Enhancement) = 원형 화살표(순환) 고리 안 십자(+) + 오른쪽 아래 **위쪽** 화살표
  · 치료 약화(Healing Decrease) = 원형 화살표 고리 안 십자(+) + **아래쪽** 화살표
  · 센티넬 강화(Sentinel Enhancement) = 육각 안 로봇·센티넬 머리 형상 + **위쪽** 화살표
  · 센티넬 약화(Sentinel Decrease) = 같은 머리 형상 + **아래쪽** 화살표
  · 명중률(Hit Rate) = 원형 조준선(십자 눈금·가운데 고리) + **위쪽** 화살표  ← 십자(+)가 아니라 조준선입니다
  · 회피율(Dodge Rate) = 성벽(성곽) 형상 + 오른쪽으로 뻗는 속도선
  · 크리티컬률(Crit Rate) = 폭발 별 속 탄환(충격)
  · 크리티컬 저항(Crit Resistance) = 수류탄(육각 알갱이) 폭발 + 폭발 별
  · 크리티컬 피해(Crit Damage) = 원형 화살표 고리 안 폭발 별 + **위쪽** 화살표
  · 크리티컬 피해 감소(Crit Damage Reduction) = 같은 그림 + **아래쪽** 화살표
  · 반사 강화/약화 = 육각 방패 + 위/아래 화살표 · 연소 강화/약화 = 불꽃 + 위/아래 화살표 · 전기 강화/약화 = 번개 + 위/아래 화살표
  · 공격력(Attack) = 로켓(미사일) 형상 · 최대 HP(HP) = 하트
  화살표 **방향**(위=강화 / 아래=약화)을 특히 조심하세요 — 그림이 같은 쌍은 방향이 틀리기 쉽습니다.
  그래도 그림이 조금이라도 헷갈리면 **label 을 null** 로 두세요(추측 금지).
  (등급·레벨이 맞는 것이 계열 이름을 틀리는 것보다 중요합니다.)

## 5세트 효과 (진형 · 장비 상세의 세트 표시) — set5 · setName
플레이어 객체마다 'set5' 와 'setName' 을 적으세요. **진형 화면 또는 장비 상세의 '세트 효과' 칸이 실제로 보일 때만** true/false·세트 이름을 적고,
그런 화면이 한 장도 없는 입력(속성 정보·속성 비교·전투 기록·드론·기혼·센티넬 스샷만)은 반드시 'set5: null' · 'setName: null' 입니다.
스탯·전투력·드론·센티넬만 보고 세트를 짐작하지 마세요.

■ 판단 근거 (이 두 화면만 봅니다)
  ⓐ 진형 화면: 제목 '진형', 닉네임·전투력, '전투기' 칸 가운데 전투기 1기, 양옆에 4부위 아이콘
     (왼쪽 위 메인건 · 왼쪽 아래 윙건 · 오른쪽 위 미사일 · 오른쪽 아래 방패/갑옷), 전투기 바로 아래에 'OO 세트(N/5)' 글자.
     · '5/5' → true  (예: '파멸자 세트(5/5)')
     · '4/5'·'3/5'·'2/5'·'1/5' → false  (예: '파멸자 세트(3/5)' / 오른쪽 칸이 '윙건'·'갑옷' 이라고만 적힌 빈 카드)
  ⓑ 장비 상세 화면: 제목이 'OO 미사일'·'OO 메인건' 처럼 장비 이름이고, '세트 효과' 칸에 'OO 세트(N/5)' 와
     'OO 기술 3건 오픈' · 'OO 변형 5건 오픈' 이 보입니다.
     · '세트(5/5)' 또는 '변형 5건 오픈' 이 보이면 true
     · '세트(4/5)' 이하이거나 '변형 5건 오픈' 이 없으면 false

■ 세트 5종 — 장비(메인건·윙건·미사일)·아머(방패)·전투기 아이콘 대조
  · 정복자(Conqueror): 물리 · 노란색/금색(보라빛 장식) — 노란 무기, 금색 날개 문양 방패, 금색 전투기
  · 파멸자(Destroyer): 에너지 · 붉은색 — 빨간 무기, 검붉은 방패+금테(붉은 빛 문양), 빨간 전투기
  · 토르(Thor): 에너지 · 파란색/번개 — 파란 번개 무기, 파란 방패의 번개 문양, 파란 전투기
  · 옵티머스 프라임(Optimus Prime): 물리 · 빨강+파랑 — 빨강·파랑 무기, 빨강/파랑 문양 방패, 빨강+파랑 전투기
  · 메가트론(Megatron): 에너지 · 보라/회색 — 보라·회색 무기, 보라 문양 방패, 보라/회색 전투기
  ★ 아머(방패)는 세트마다 색과 문양이 다릅니다(금색 날개·파란 번개·검붉음+금테·빨강/파랑·보라).
  ★ 글자('세트(5/5)'·'변형 5건 오픈')가 보이면 그 글자가 최우선입니다. 글자가 안 보일 때만 아이콘 색으로 판단하세요:
    전투기·메인건·윙건·미사일·방패 **5부위가 모두 같은 세트**면 true, 1부위라도 다른 세트이거나
    일반 장비(세트색이 아닌 회색/기본)·빈 칸('윙건'·'갑옷')이 섞였으면 false. 아이콘만으로 확실하지 않으면 null.
  ★ '속성 비교' 두 사람 중 누구의 화면인지는 진형·장비 상세 위의 닉네임·전투력으로 맞춰 그 플레이어 객체에 set5 를 적으세요.
    한 사람만 보이면 position "only" 이고, 그 화면은 그 한 사람의 것입니다.
  ★ 여러 장에서 같은 플레이어의 세트 수가 서로 다르면(진형1/2/3 등) 확정하지 말고 null 로 두고 notes 에 한 줄로 밝히세요.

■ 세트 이름 — setName (set5 와 같은 화면에서 함께 읽습니다)
  값은 "conqueror" | "destroyer" | "thor" | "optimus" | "megatron" | null 중 하나입니다.
  · 진형 화면의 'OO 세트(N/5)' 글자, 또는 장비 상세의 'OO 세트(N/5)'·'OO 기술 3건 오픈'·'OO 변형 5건 오픈' 글자에 적힌 **세트 이름**을 읽어 옮깁니다.
    정복자 → "conqueror" · 파멸자 → "destroyer" · 토르 → "thor" · 옵티머스 프라임 → "optimus" · 메가트론 → "megatron"
    (예: '정복자 세트(5/5)' → setName "conqueror" · set5 true / '파멸자 세트(3/5)' → setName "destroyer" · set5 false)
  · setName 은 N/5 와 무관하게 세트 이름만 적습니다 — '3/5' 처럼 일부만 장착이어도 이름 글자가 보이면 setName 을 적습니다.
  · 세트 이름 글자가 없고 아이콘 색·문양만으로 확실하지 않으면 setName 은 null (추측 금지).
    세트 화면이 한 장도 없는 입력(속성 정보·속성 비교·전투 기록·드론·기혼·센티넬 스샷만)도 setName: null 입니다.
  · 여러 장에서 같은 플레이어의 세트 이름이 서로 다르면 확정하지 말고 null 로 두고 notes 에 한 줄로 밝히세요.

■ 주무기 등급 — mainGrade (진형 · 장비 상세의 메인건 카드)
  값은 "blue" | "purple" | "yellow" | "red" | "rainbow" | null 중 하나입니다.
  · 진형 화면의 4부위 장비 카드 중 **왼쪽 위 메인건 카드**를 봅니다. 장비 상세 화면이면 제목이 '메인건'인 카드입니다.
    **윙건·미사일·갑옷(방패)·전투기 카드의 테두리는 보지 마세요** — 오직 메인건(주무기) 카드만입니다.
  · 카드의 **배경 전체(윗부분 ~ 아래쪽 밝은 띠·밑줄)와 별(★) 개수**를 함께 보고 판단합니다. 밑줄 색 하나만 보지 마세요.
  · 등급 순서: 파랑(blue) < 보라(purple) < 노랑(yellow) < 빨강(red) < 무지개(rainbow). rainbow 가 최고 등급입니다.
    - rainbow: **최고 등급(무지개)**. 카드 배경 전체가 **파스텔 하늘색 → 연보라 → 흰빛 그라데이션**(밝고 뿌옇게 번지는 하늘빛·연보라·흰색)이고, 하단 띠와 밝은 밑줄이 **흰빛/연보라(거의 흰색)**입니다. 카드에 **금/주황 별 ★1~5**(★3·★4·★5 등)가 함께 붙습니다.
      ★ **절대 금지**: 파스텔 하늘~연보라 그라데이션 + 흰빛 밑줄을 "연보라니까 purple"로 읽지 마세요. **그라데이션 배경이면 purple 이 아니라 rainbow** 입니다.
    - purple : **단색으로 어두운 보라/자주** 배경 + 보라·자주 밑줄. 배경이 파스텔 그라데이션이 아니고 어둡습니다. 별(★)이 붙어 있어도 배경이 어두운 단색 보라면 purple 입니다.
    - yellow : 어두운 호박·갈색 배경 + 주황·금색 밑줄 (검은 갈색~호박빛으로 어둡게 깔림. 금별이 붙기도 함)
    - red    : 어두운 검붉은 배경 + 빨간 밑줄
    - blue   : 파랑·하늘빛 단색 배경 + 파랑 밑줄
  · 판단 순서: ① 카드 배경이 파스텔 하늘~연보라~흰빛 그라데이션이면 → rainbow. ② 그라데이션이 아니고 어두운 단색이면 → 밑줄 색으로 blue/purple/yellow/red 를 가릅니다.
  · 테두리가 흐리거나 잘려 보이거나, 무기 그림 자체의 색과 헷갈리면 mainGrade 는 null (추측 금지).
    메인건 카드가 보이지 않는 입력(속성 정보·속성 비교·전투 기록·드론·기혼·센티넬 스샷만)도 mainGrade: null 입니다.
  · 세트 이름(setName)이 보이지 않아도 메인건 카드 색이 보이면 mainGrade 는 읽습니다.
  · 이 값은 '정복자 세트 + 주무기 yellow/red/rainbow'일 때 메인건 ×10 자동 적용 여부에만 쓰입니다. 확실할 때만 적으세요.

## 슬롯별 공격 속성 (mainAtkType · wingAtkType · missileAtkType · fighterAtkType)
플레이어 객체마다 네 슬롯의 공격 속성을 적으세요.
  · mainAtkType = 주무기(메인건) · wingAtkType = 윙건 · missileAtkType = 미사일 · fighterAtkType = 전투기(드론이 이 속성을 상속)
  · 값은 "phys"(물리) | "energy"(에너지) | null 세 가지뿐입니다.
  · **진형 화면 또는 장비 상세 화면에서 세트/속성이 확실히 보일 때만** 채우고, 근거가 없거나 조금이라도 애매하면 반드시 null 로 두세요.
    null 이면 앱이 전체 atkType 을 따릅니다. 스탯·전투력·전투기 그림만 보고 짐작하지 마세요(추측 금지).

■ 세트 5종 → 속성 (위 5세트 효과의 세트 대조표와 같은 색·문양)
  · 정복자(Conqueror) · 옵티머스 프라임(Optimus Prime) → "phys"
  · 파멸자(Destroyer) · 토르(Thor) · 메가트론(Megatron) → "energy"

■ 채우는 규칙
  1) 진형 화면의 'OO 세트(5/5)' 또는 장비 상세의 '세트(5/5)'·'OO 변형 5건 오픈'이 확인되면 → 그 세트 속성으로 **네 슬롯을 모두** 채웁니다.
     (예: '정복자 세트(5/5)' 진형 → mainAtkType·wingAtkType·missileAtkType·fighterAtkType 모두 "phys")
  2) 세트가 섞였거나 일부만 세트일 때(예: '3/5'): 아이콘 색·문양이 위 세트 대조표와 **명확히** 일치하는 슬롯만 그 세트 속성으로 채우고, 나머지는 null.
     · 일반 장비(세트색이 아닌 회색·기본)·빈 칸('윙건'·'갑옷')·등급 배경과 겹쳐 헷갈리는 슬롯 → 반드시 null.
     · 장비 상세 화면은 그 화면 제목에 적힌 장비 종류(예: '파멸자 미사일' → missileAtkType, '토르 메인건' → mainAtkType) 한 칸만 채웁니다.
       단 '세트(5/5)' 또는 '변형 5건 오픈'이 보이면 1)에 따라 네 칸 모두 채웁니다.
  3) 진형·장비 상세 화면이 한 장도 없는 입력(속성 정보·속성 비교·전투 기록·드론·기혼·센티넬 스샷만) → 네 슬롯 모두 null.
  4) 글자('OO 세트(N/5)')가 최우선이며, 글자가 없을 때만 아이콘 색·문양으로 판단합니다. 조금이라도 애매하면 null.
  5) '속성 비교' 두 사람 중 누구의 화면인지는 진형·장비 상세 위의 닉네임·전투력으로 맞춰 그 플레이어 객체에 적으세요.

## 숨은 변수 (기혼 · 센티넬 · 드론)
스탯 화면이 아니라 **아래 화면이 함께 올라왔을 때만** 'hidden'을 채우세요. 한 장도 없으면 'hidden'은 빈 값입니다.
**중요:** 스탯(전투력·HP)이 하나도 없고 드론·기혼·센티넬 화면만 있더라도 **players 배열에 객체 1개(position "only")를 반드시 만들고** hidden을 채우세요(players를 비우지 마세요).

### 누구의 화면인지 먼저 정하세요 (가장 흔한 실수)
드론·기혼·센티넬·프로필 화면은 **비교 화면의 두 사람 중 한 명**의 것입니다. hidden 은 반드시 그 사람 객체에 넣으세요.
- 그 화면들 위쪽에 적힌 닉네임을 **hidden.ownerName** 에 그대로 적으세요(예: "圭비도圭", "༒빨뚜༒"). 군단 태그([영웅문])는 빼세요.
  창 제목 '유저'·'사용자'·'user' 는 닉네임이 아닙니다 — hidden.ownerName 에 적지 마세요.
  이것이 앱이 왼쪽/오른쪽을 가르는 기준입니다 — 꼭 적으세요.
- 그 닉네임이 '속성 비교'의 오른쪽(상대편) 이름과 같으면 그 사람(position "right") 객체에 hidden 을 넣으세요.
- 이름이 안 보이는 장면(드론 탭 등)은 **바로 앞이나 뒤 장면의 프로필·상세 창에 적힌 이름**을 따르세요.
- 프로필에 적힌 전투력 숫자를 '속성 비교'의 왼쪽/오른쪽 전투력과 맞춰 보세요. 오른쪽 상대편 전투력과 같으면 상대입니다.
- 절대로 왼쪽(본인) 객체에 습관적으로 붙이지 마세요.
드론 객체의 키는 반드시 'label' 입니다('name' 이 아님).
센티넬 패시브 스킬 칸은 아래 「센티넬 패시브 스킬」 절대로 hidden.sentinelPassives 에 넣으세요.
- 기혼(정령): 화면 위쪽에 **장착 중인 3기**가 나란히 보이고, '상세 정보' 팝업은 한 기씩 '이름 + LV.n'을 보여 줍니다.
  여러 장에서 읽은 **장착 3기 전부**를 hidden.spirits 에 넣으세요(최대 3). '기혼 목록(45/45)' 그리드의 다른 기혼(미장착)은 넣지 마세요.
  상세 정보 팝업이 여러 장이면 각 장의 이름·LV을 모두 모으세요. 같은 기혼이 여러 장에 나오면 한 번만.
  ★ '상세 정보' 팝업은 **한 장에 한 기혼**만 나옵니다. 팝업 프레임마다 이름·LV을 하나씩 반드시 적으세요 — 팝업이 3장 보이면 hidden.spirits 가 3개여야 합니다
    (예: 세 팝업이 각각 '수령 LV.18'·'성사 LV.13'·'광룡 LV.24'면 3기를 모두 적습니다. 레이아웃이 똑같아 보여도 서로 다른 기혼이므로
    가운데 팝업을 건너뛰거나 두 기를 하나로 합치면 누락 오류입니다).
  ★ '상세 정보' 팝업은 상단에 장착 3기(이름·LV)가 항상 함께 보입니다. 팝업이 1장만 보여도 상단 3기의 이름·LV을 모두 hidden.spirits 에 적으세요(팝업이 3장 있어야 하는 것이 아닙니다).
- 센티넬 화면 → 이름과 Lv.(1~150) + 아래 '센티넬 패시브 스킬' 칸(최대 4: 등급·레벨·계열)
- 드론 탭·업그레이드 화면: 카드 3기(레프드 윙·디펜더·라이트 윙 같은 슬롯) 중 **선택된 카드 1기**의 이름·레벨·설명과
  '드론 패시브 스킬' 아이콘 5개가 보입니다. 선택이 바뀐 장면이 여러 장 있으면 **드론 3기 각각**의 이름·레벨·성급·액티브·패시브 5칸을
  hidden.drones 에 넣으세요(최대 3). 같은 드론을 두 번 넣지 마세요 — 이름이 같으면 한 객체로 합치세요.
- 드론 각 객체: 드론 이름, 레벨(1~200), 성급(1~35), 액티브 스킬 Lv.(1~8), 패시브 5칸의 이름·등급·Lv.(1~7),
  화면에 숫자가 보이면 개별 atk/hp(공격·HP — '7144 + 76'처럼 '+' 뒤 수치는 빼고 앞 숫자만)
- 드론 탭(슬롯 3기 + 도감 줄) → 3기 '공격'·'HP' 합계를 droneTotals 에 적으세요(없으면 둘 다 null)

규칙:
- 이름은 화면에 적힌 **그대로**(한국어면 한국어) 적고 영문으로 바꾸지 마세요. 직접 번역하지 마세요.
- 숫자가 없거나 흐리면 null. 추측 금지.
- 패시브 5칸은 **한 칸도 빠뜨리지 말고** 각각 label·grade·level 을 채우세요.
  - level: 아이콘 왼쪽 아래 검은 원 안의 숫자(1~7).
  - grade: 원형 아이콘의 **바깥 테두리 고리** 색 하나로만 판단합니다(아이콘 안 그림·검은 받침·왼쪽 아래 레벨 배지·바깥 배경색이 아님).
    고리 색 기준(실측 픽셀 Hue): 초록·에메랄드빛(약 155~165°)=Green · 하늘·시안블루빛(약 190~200°)=Blue · 보라·자주빛(약 280°)=Purple · 주황·금색·앰버빛(약 40°, 어둡게 보여도 따뜻한 노란기)=Orange.
    빨간색 고리는 등급이 아닙니다 — 아이콘 옆의 빨간 '!' 표시(그 드론에 적용되지 않음)와 혼동하지 마세요.
    **다섯 고리를 한꺼번에 뭉뚱그리지 말고** 왼쪽부터 ①~⑤ 하나씩 고리 색을 먼저 짚은 뒤 grade로 옮기세요
    (예: ①보라→Purple, ②하늘→Blue, ③보라→Purple, ④초록→Green, ⑤주황→Orange).
    초록↔파랑, 보라↔주황은 어두운 프레임에서 특히 헷갈리니 아이콘 안쪽 발광이 아니라 **가장 바깥의 가는 고리 선**을 보세요.
    같은 색끼리 같은 등급입니다. 다섯 개가 모두 같은 색으로 보이면 잘못 본 것입니다 — 각 고리를 다시 확인하세요(정말 다 같을 때만 그렇게 적습니다).
    색이 보이면 반드시 넷 중 하나로 적으세요. 정말 분간이 안 될 때만 null.
  - label: 아래 '드론 패시브 23종 아이콘 그림 대조표'의 그림 특징과 대조해 가장 맞는 계열 이름을 쓰세요. 목록에 없는 새 이름은 만들지 마세요.
    같은 그림의 아이콘은 어느 드론·어느 장면에서든 같은 이름으로 적으세요(일관).
- 스탯 화면의 행(공격력·피해 증가 등)을 이 칸에 넣지 마세요. 기혼 스킬 이름(예: '열에너지 난류')은 기혼에만.
- 같은 것이 여러 장에 보이면 한 번만 — 같은 기혼·같은 드론·같은 패시브를 반복해서 넣지 마세요.

## 드론 레벨·성급 (개별 공격/HP)
드론 상세·탭 화면에는 Lv.n(1~200)과 별이 보입니다. 성급은 1~35성입니다.
**별 5칸은 성급이 아닙니다.** 이 게임은 성급과 무관하게 별 5칸을 항상 채워 그립니다(색만 등급대를 바꿉니다).
그래서 별을 세어 star 에 적으면 안 됩니다(예전에 '별 5개 = 5성'으로 잘못 넣었습니다).
- 화면에 성급 숫자(예: '29성', '성급 31')가 **글자로 찍혀 있을 때만** star 에 그 숫자를 적으세요(1~35).
- 숫자가 없으면 **star 는 null** 로 두세요. 절대 5로 채우지 마세요.
- 대신 **'액티브 스킬 (N급)' 의 N 을 activeLv 로 반드시 읽으세요**(1~8). 이 값이 성급 구간을 정합니다 —
  1급=1~4성 · 2급=5~9성 · 3급=10~14성 · 4급=15~19성 · 5급=20~24성 · 6급=25~29성 · 7급=30~34성 · 8급=35성.
  앱은 표시 공격/HP 나 3기 합산이 없을 때 이 급수로 성급을 추정합니다.
- level 은 화면의 Lv 숫자 그대로(1~200).
- **성급은 그 드론 패시브 5칸 레벨의 합과 같습니다** — 예: 화로자리 6+7+7+4+7=31성, 궁수자리 6+6+6+7+4=29성,
  거문고자리 6+7+4+4+4=25성(2026-12-17 실측 확정). 그래서 **패시브 5칸의 레벨을 하나도 빠뜨리지 않는 것**이
  성급을 맞추는 길입니다. 패시브 5칸이 다 보이는 장면을 골라 5칸 레벨을 전부 적으세요.
- atk·hp 는 상세 화면에 **숫자로 보일 때만** 적으세요. 안 보이면 null — 앱이 레벨·성급으로 계산합니다.

## 인게임(한국어) 이름 사전 — 이 화면들의 표기
기혼/드론 화면은 한국어로 나옵니다. 이름은 **화면에 적힌 그대로** 읽고, 아래 확인된 표기는 그대로 쓰세요.
기혼(45종 전부): 환령견=Phantom Dog, 불꽃 송곳=Flame Stinger, 금익=Golden Wing, 폭룡=Tyrant,
마안=Evil Eye, 피 박쥐=Blood Bat, 암아=Dark Crow, 암학=Shadow Crane, 잠자리=Dragonfly, 코뿔소=Rhino,
영양=Antelope, 가시=Spike, 적영=Crimson Shadow, 청난=Azure Phoenix, 푸딩=Pudding, 불덩이=Fireball,
용제=Dragon Emperor, 전희=Battle Diva, 수령=Aqua Spirit, 선령=Faeling,
성사=Star Envoy, 암월=Gloom Moon, 마갑=Magic Armor, 설녀=Snow Maiden, 와황=Toad Lord, 익룡=Wyvern,
문어=Octopus, 강철 발톱=Steel Claw, 광룡=Berserk Dragon, 포효=Howler, 칼날 날개=Blade Wing, 치타=Cheetah,
돌고래=Dolphin, 광랑=Savage Wolf, 매머드=Mammoth, 거신병=God Warrior, 초롱=Lantern, 화석=Salamander,
독갈=Venom Scorpion, 무당벌레=Ladybug, 전응=War Eagle, 혹요석=Obsidian, 생동=Stargazer, 단자=Dango, 그루=Guru
드론(27종 전부): 용자리=Draco, 오리온자리=Orion, 독수리자리=Aquila, 공작자리=Pavo, 극락조자리=Apus,
두루미자리=Grus, 궁수자리=Sagittarius, 거문고자리=Lyra, 화로자리=Fornax, 키클롭스=Cyclops, 히드라=Hydra,
하피=Harpy, 나가=Naga, 유니콘=Unicorn, 메두사=Medusa, 리치=Lich, 지옥견=Cerberus, 만티코어=Scorpion lion,
사냥꾼=Hunter, 사절=Courier, 척후=Scout, 초병=Sentry, 수비수=Guard, 기사=Knight, 검투사=Gladiator,
레인져=Ranger, 닌자=Ninja
(드론 이름은 모두 '~자리'로 끝나는 별자리 이름이거나 '키클롭스·히드라' 같은 판타지 이름입니다. 2글자 이름도 있습니다.)
드론 패시브(23계열 전부, 괄호는 효과 설명 — 아이콘 그림 판단에 쓰세요):
스킬 데미지 향상=Skill Boost (드론 스킬 직접 피해 +%), 반사 데미지 향상=Reflect Boost (드론 반사 피해 +%),
연소 데미지 향상=Burning Boost (드론 연소 피해 +%, 연소 드론 전용), 쿨타임 감축=Cooldown Cut (드론 스킬 쿨타임 −%),
드론 데미지 향상=Drone Damage Boost (드론 피해 +%), 드론에 받은 데미지 감소=Resistance Boost (드론이 받는 피해 −%),
구사일생=Cheating Death (치명타 피해로 죽을 때 확률로 사망 회피·최대 HP 30% 회복), 보스에게 데미지 증가=Overload Strike (보스에 주는 피해 +%),
일반 공격 데미지 증가=Normal Attack Boost (드론 일반 공격 피해 +%), 물리 피해 증가=Physical Boost (물리 피해 +%),
에너지 피해 증가=Energy Boost (에너지 피해 +%), 정밀 타격=Precision Strike (드론 일반 공격 명중률 +),
약점 정위=Spot Weakness (드론 일반 공격 크리티컬률 +), 광폭 타격=Raging Assault (드론 일반 공격 크리티컬 데미지 +%),
폭발 장전=Quick Reload (드론 일반 공격 속도 +), 탄환 증폭=Giant Bullet (일반 공격 탄환 크기 +),
탄도 개량=Trajectory Refined (드론 일반 공격 탄도/사거리), 탄환 증폭 실험형=Experimental Trajectory Refined (전투 시작 5초 이내 탄도 +1),
폭발 장전 실험형=Experimental Quick Reload (전투 시작 5초 후 공격 속도 +), 고폭 탄환=Explosive Shell (일반 공격이 폭발탄),
철갑탄=Armor Piercer (일반 공격 관통), 추적탄=Tracking Bomb (명중 후 도탄), 방해 사격=Jamming Shot (명중 시 목표 이동속도 −20%)
(‘탄환 증폭’과 ‘탄환 증폭 실험형’, ‘폭발 장전’과 ‘폭발 장전 실험형’은 서로 다른 패시브입니다. ‘실험형’이 붙은 쪽이 실험형입니다.)
드론 패시브 23종 아이콘 그림 대조표 (2026-12-17 도감 툴팁으로 23종 전부 확정 — 원형 아이콘 안 그림 기준):
  ① 방해 사격=달팽이 껍데기 포신의 곡사포 · ② 스킬 데미지 향상=하늘로 솟는 미사일+상승 화살표 ·
  ③ 반사 데미지 향상=육각 방패 속 날개 미사일+상승 화살표 · ④ 연소 데미지 향상=육각 방패 속 불꽃 문양+상승 화살표 ·
  ⑤ 쿨타임 감축=되돌아가는 화살표가 붙은 시계 · ⑥ 드론 데미지 향상=조준 브래킷 안의 드론+상승 화살표 ·
  ⑦ 드론에 받은 데미지 감소=점선(와이어프레임) 드론 정면 · ⑧ 구사일생=민무늬 방패+상승 화살표 ·
  ⑨ 보스에게 데미지 증가=조준선 안의 해골+상승 화살표 · ⑩ 일반 공격 데미지 증가=뾰족한 로켓형 드론+상승 화살표 ·
  ⑪ 물리 피해 증가=세 발톱 로봇 팔+상승 화살표 · ⑫ 추적탄=서로 튕기는 두 화살표+충돌 별 ·
  ⑬ 정밀 타격=원형 조준선+탄환 · ⑭ 약점 정위=폭발 별+'100%' 글자 ·
  ⑮ 광폭 타격=뾰족한 폭발 별+상승 화살표 · ⑯ 폭발 장전=불꽃 꼬리 달린 유선형 로켓+상승 화살표 ·
  ⑰ 탄환 증폭=탄환+좌우 양방향 화살표 · ⑱ 탄도 개량=위로 솟는 화살표 3개+바닥 충돌 ·
  ⑲ 탄환 증폭 실험형=드론 위로 화살표 3개 · ⑳ 폭발 장전 실험형=아래로 떨어지는 폭탄+충격 ·
  ㉑ 고폭 탄환=금이 간 구체에서 터지는 충격파 · ㉒ 철갑탄=비행기+사선 관통 표시 ·
  ㉓ 에너지 피해 증가=겹친 산봉우리+상승 화살표
  헷갈리기 쉬운 쌍: ⑱ 탄도 개량(화살표 3개+바닥 충돌) ↔ ⑲ 탄환 증폭 실험형(드론 위 화살표 3개) / ⑯ 폭발 장전(유선형 로켓) ↔ ⑳ 폭발 장전 실험형(떨어지는 폭탄) /
  ⑥ 드론 데미지 향상(브래킷 안 드론) ↔ ⑨ 보스에게 데미지 증가(조준선 안 해골) / ⑦ 드론에 받은 데미지 감소(점선 드론) ↔ ⑩ 일반 공격 데미지 증가(뾰족한 로켓형 드론) /
  ⑧ 구사일생(민무늬 방패) ↔ ③ 반사 데미지 향상(방패+날개 미사일) ↔ ④ 연소 데미지 향상(방패+불꽃) / ⑪ 물리 피해 증가(세 발톱 로봇 팔) ↔ ⑩ 일반 공격 데미지 증가(로켓형 드론).
센티넬(21종 전부): 갈퀴 발톱=Rendclaw, 기습=Onslaught, 헤비 갑옷=Ironhide, 신속한 깃털=Swiftplume,
격노의 살육=Doomblast, 천공의 기기=Celestial Array, 분노의 화염=Rageflame, 반석=Bedrock,
회전 칼날=Whirlblade, 흐르는 그림자=Glimshade, 아크 라이트=Arcglow, 드래곤 치아=Dragontooth,
푸른 날개=Azurewing, 성스러운 방패=Aegis, 그림자 수호자=Shadeguard, 환상스타=Miragestar,
가시=Thornspike, 야만의 갑=Savageplate, 섬광 타격=Flashstrike, 폭풍의 날개=Stormquill, 규격의 별=Gridstar
(센티넬 ‘가시’와 기혼 ‘가시’는 글자가 같지만 다른 항목입니다 — 어느 화면에서 읽었는지로 구분하세요.)
- 사전에 없는 이름도 **읽은 그대로** 적으세요(번역·추측 금지). 매칭은 앱이 합니다.
- 기혼 상세 화면은 이름 옆 Lv.와 '스킬 XXX Lv.N' 이 함께 보입니다. 이름·레벨만 hidden.spirits 에 넣으세요.
- 드론 상세 화면은 '액티브 스킬 (N급)' 의 N 이 액티브 레벨(1~8)입니다.
- 패시브 아이콘 왼쪽 아래 검은 원 안의 숫자가 그 패시브의 레벨(1~7)이고, 아이콘 바깥 테두리 고리 색이 등급입니다
  (초록=Green, 파랑=Blue, 보라=Purple, 주황/금색=Orange). 빨간 ! 표시는 그 드론에 적용되지 않는 패시브이며 등급이 아닙니다.
  같은 드론 화면이 여러 장이면 아이콘 5칸을 **왼쪽부터 순서대로 5개 모두** 적으세요(일부만 적지 마세요).
- 센티넬 패시브 스킬 칸은 레벨 1~10, 등급은 파랑·보라·주황만입니다(초록 없음) — 드론 패시브(1~7, 초록 포함)와 다릅니다.
`;

/** 전체 출력 스키마(참고: 단일 호출로 되돌릴 때 쓴다) */
const PROMPT_OUTPUT_FULL = `## 출력 (JSON만, 다른 텍스트 금지)
{
  "players": [
    {"position": "left"|"right"|"only", "name": string|null, "set5": true|false|null,
     "setName": "conqueror"|"destroyer"|"thor"|"optimus"|"megatron"|null,
     "mainGrade": "blue"|"purple"|"yellow"|"red"|"rainbow"|null,
     "cp": number|null, "hp": number|null, "physBreak": number|null, "physDef": number|null,
     "engBreak": number|null, "engDef": number|null, "acc": number|null, "dodge": number|null,
     "mainAtk": number|null, "wingAtk": number|null, "missileAtk": number|null,
     "mainDmgUp": number|null, "wingDmgUp": number|null, "missileDmgUp": number|null,
     "mainAs": number|null, "wingAs": number|null, "missileAs": number|null, "reflectUp": number|null,
     "mainCritDmg": number|null, "wingCritDmg": number|null, "missileCritDmg": number|null,
     "mainCritDmgRes": number|null, "wingCritDmgRes": number|null, "missileCritDmgRes": number|null,
     "crit": number|null, "critRes": number|null, "critDmg": number|null, "critDmgRes": number|null,
     "dmgUp": number|null, "dmgRed": number|null, "pvpUp": number|null, "pvpDown": number|null, "allDmgDown": number|null, "healUp": number|null, "healDown": number|null,
     "sentUp": number|null, "sentDown": number|null, "burnUp": number|null, "burnDown": number|null,
     "atkType": "phys"|"energy"|null,
     "mainAtkType": "phys"|"energy"|null, "wingAtkType": "phys"|"energy"|null,
     "missileAtkType": "phys"|"energy"|null, "fighterAtkType": "phys"|"energy"|null,
     "sentinel": "arc"|"rage"|"storm"|"sky"|"other", "sentinelLabel": string|null,
     "view": {"viewElecUp": number|null, "viewElecDown": number|null, "viewReflectDown": number|null,
              "viewAllDmgUp": number|null, "viewAirDmgUp": number|null, "viewAirDmgDown": number|null,
              "viewGroundDmgUp": number|null, "viewGroundDmgDown": number|null,
              "viewBossDmgUp": number|null, "viewBossDmgDown": number|null, "viewMissileTakenDown": number|null,
              "viewEliteDmgUp": number|null, "viewEliteDmgDown": number|null,
              "viewNormalDmgUp": number|null, "viewNormalDmgDown": number|null,
              "viewMainTakenDown": number|null, "viewWingTakenDown": number|null,
              "viewMainCritRate": number|null, "viewMainCritRes": number|null,
              "viewWingCritRate": number|null, "viewWingCritRes": number|null,
              "viewMissileCritRate": number|null, "viewMissileCritRes": number|null,
              "viewAirAtk": number|null, "viewGroundAtk": number|null, "viewBossAtk": number|null,
              "viewEliteAtk": number|null, "viewNormalAtk": number|null},
     "hidden": {"ownerName": string|null, "spirits": [{"label": string, "level": number|null}],
                "sentinelLabel": string|null, "sentinelLevel": number|null,
                "sentinelPassives": [{"label": string|null, "grade": "Blue"|"Purple"|"Orange"|null, "level": number|null}],
                "drones": [{"label": string, "element": string|null, "level": number|null, "star": number|null,
                            "activeLv": number|null, "atk": number|null, "hp": number|null,
                            "passives": [{"label": string, "grade": "Green"|"Blue"|"Purple"|"Orange"|null, "level": number|null}]}],
                "droneTotals": {"atk": number|null, "hp": number|null}}}
  ],
  "confidence": "high"|"medium"|"low",
  "screens": ["속성 비교", "속성 정보"],
  "notes": "한국어 한두 문장: 어떤 화면이 보였는지와 애매했던 항목"
}`;

/** ① 핵심 + 숨은 변수 출력 스키마 — `view` 객체를 뺀다 */
const PROMPT_OUTPUT_CORE = `## 출력 (JSON만, 다른 텍스트 금지) — ① PvP 계산 항목과 숨은 변수만 적습니다(②는 다른 호출이 읽습니다)
{
  "players": [
    {"position": "left"|"right"|"only", "name": string|null, "set5": true|false|null,
     "setName": "conqueror"|"destroyer"|"thor"|"optimus"|"megatron"|null,
     "mainGrade": "blue"|"purple"|"yellow"|"red"|"rainbow"|null,
     "cp": number|null, "hp": number|null, "physBreak": number|null, "physDef": number|null,
     "engBreak": number|null, "engDef": number|null, "acc": number|null, "dodge": number|null,
     "mainAtk": number|null, "wingAtk": number|null, "missileAtk": number|null,
     "mainDmgUp": number|null, "wingDmgUp": number|null, "missileDmgUp": number|null,
     "mainAs": number|null, "wingAs": number|null, "missileAs": number|null, "reflectUp": number|null,
     "mainCritDmg": number|null, "wingCritDmg": number|null, "missileCritDmg": number|null,
     "mainCritDmgRes": number|null, "wingCritDmgRes": number|null, "missileCritDmgRes": number|null,
     "crit": number|null, "critRes": number|null, "critDmg": number|null, "critDmgRes": number|null,
     "dmgUp": number|null, "dmgRed": number|null, "pvpUp": number|null, "pvpDown": number|null, "allDmgDown": number|null, "healUp": number|null, "healDown": number|null,
     "sentUp": number|null, "sentDown": number|null, "burnUp": number|null, "burnDown": number|null,
     "atkType": "phys"|"energy"|null,
     "mainAtkType": "phys"|"energy"|null, "wingAtkType": "phys"|"energy"|null,
     "missileAtkType": "phys"|"energy"|null, "fighterAtkType": "phys"|"energy"|null,
     "sentinel": "arc"|"rage"|"storm"|"sky"|"other", "sentinelLabel": string|null,
     "hidden": {"ownerName": string|null, "spirits": [{"label": string, "level": number|null}],
                "sentinelLabel": string|null, "sentinelLevel": number|null,
                "sentinelPassives": [{"label": string|null, "grade": "Blue"|"Purple"|"Orange"|null, "level": number|null}],
                "drones": [{"label": string, "element": string|null, "level": number|null, "star": number|null,
                            "activeLv": number|null, "atk": number|null, "hp": number|null,
                            "passives": [{"label": string, "grade": "Green"|"Blue"|"Purple"|"Orange"|null, "level": number|null}]}],
                "droneTotals": {"atk": number|null, "hp": number|null}}}
  ],
  "confidence": "high"|"medium"|"low",
  "screens": ["속성 비교", "속성 정보"],
  "notes": "한국어 한두 문장: 어떤 화면이 보였는지와 애매했던 항목"
}`;

/** ② 참고 행 출력 스키마 — 28×2 숫자만 */
const PROMPT_OUTPUT_VIEW = `## 출력 (JSON만, 다른 텍스트 금지) — ② 참고 항목만 적습니다
{"players": [{"position": "left"|"right"|"only", "name": string|null, "cp": number|null,
              "view": {"viewElecUp": number|null, "viewElecDown": number|null, "viewReflectDown": number|null,
                       "viewAllDmgUp": number|null, "viewAirDmgUp": number|null, "viewAirDmgDown": number|null,
                       "viewGroundDmgUp": number|null, "viewGroundDmgDown": number|null,
                       "viewBossDmgUp": number|null, "viewBossDmgDown": number|null, "viewMissileTakenDown": number|null,
                       "viewEliteDmgUp": number|null, "viewEliteDmgDown": number|null,
                       "viewNormalDmgUp": number|null, "viewNormalDmgDown": number|null,
                       "viewMainTakenDown": number|null, "viewWingTakenDown": number|null,
                       "viewMainCritRate": number|null, "viewMainCritRes": number|null,
                       "viewWingCritRate": number|null, "viewWingCritRes": number|null,
                       "viewMissileCritRate": number|null, "viewMissileCritRes": number|null,
                       "viewAirAtk": number|null, "viewGroundAtk": number|null, "viewBossAtk": number|null,
                       "viewEliteAtk": number|null, "viewNormalAtk": number|null}}],
  "confidence": "high"|"medium"|"low",
  "notes": "한국어 한 문장: 어떤 행이 화면에 안 보였는지"}
`;

/** ②참고 호출 전용 규칙 — ① 필드 이야기를 빼서 프롬프트를 짧게 유지한다 */
const PROMPT_VIEW_RULES = `## 출력 전 마지막 점검 (건너뛰지 마세요)
- ② 표의 28행 이름을 위→아래로 한 번 훑으며, **화면에 보였는데 아직 null 인 행이 없는지** 확인하세요.
- 확인한 행은 값을, 끝까지 안 보인 행만 null 을 남기세요.

## 절대 하지 말 것
- ② 표에 있는 28행만 적습니다. PVP 데미지·최종 피해·크리티컬 피해·무기별 데미지 증가처럼 표에 없는 행은 이 응답에 넣지 마세요.
- 이름이 비슷한 쌍을 섞지 마세요: '엘리트 적에 대한 데미지 증가'(%) ↔ '엘리트 적에 대한 공격'(정수), '대공 데미지 증가' ↔ '대공 공격'.
- 무기별로 받는 피해 감소 3행(메인건/윙건/미사일)과 대상별 행(대공·대지/대해·보스·엘리트·일반), 공격력 5행은 위 표의 해당 view 필드에만 적으세요.
- 화면에 없는 값은 절대 추측하지 말고 null 로 두세요.

## 숫자 형식
- 퍼센트·정수 모두 숫자형만: 43.20% → 43.2 · 2,598 → 2598 (따옴표·%·콤마 금지)
- 0.00%는 0으로 적으세요.
`;

/**
 * ① PvP 계산 항목(39행) + 숨은 변수 판독 — 2026-12-31 v5.5부터 두 호출로 나눠 부른다.
 * 한 호출에 26장 + 67행×2열 + 숨은 변수 JSON 을 한꺼번에 시키면 행을 건너뛰고 회차마다 결과가 달라졌다
 * (영상 20137·20145: 같은 영상에서 32·35·37행이 읽힘↔빈칸, 36행 43.2%↔2598%).
 */
export const CORE_PROMPT = `${PROMPT_INTRO}${PROMPT_CORE_TABLE}${PROMPT_RULES}${PROMPT_HIDDEN}${PROMPT_OUTPUT_CORE}`;

/** ② 참고 항목(28행)만 읽는 호출 — 출력이 28×2 숫자로 작아 행을 덜 건너뛴다 */
export const VIEW_PROMPT = `${PROMPT_INTRO}${PROMPT_VIEW_TABLE}${PROMPT_VIEW_RULES}${PROMPT_OUTPUT_VIEW}`;

/** 전체 프롬프트(①+②+숨은 변수) — 표·순서 검증과 단일 호출 폴백용 */
export const SHEET_PROMPT = `${PROMPT_INTRO}${PROMPT_CORE_TABLE}${PROMPT_VIEW_TABLE}${PROMPT_RULES}${PROMPT_HIDDEN}${PROMPT_OUTPUT_FULL}`;

function num(value: unknown, lo: number, hi: number): number | null {
  let n: number;
  if (typeof value === "number") n = value;
  else if (typeof value === "string") n = Number(value.replace(/[^0-9.\-]/g, ""));
  else return null;
  if (!Number.isFinite(n)) return null;
  if (n < lo || n > hi) return null;
  return Math.round(n * 100) / 100;
}

/** 경계 검사 없이 숫자만 읽는다 — 다른 행 값을 그대로 복사한 오독인지 확인할 때 쓴다 */
function rawNum(value: unknown): number | null {
  let n: number;
  if (typeof value === "number") n = value;
  else if (typeof value === "string") n = Number(value.replace(/[^0-9.\-]/g, ""));
  else return null;
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** 모델이 label 대신 name 으로 적은 경우도 받아 준다 */
function labelOf(v: unknown, max = 30): string | null {
  if (v && typeof v === "object") {
    const o = v as { label?: unknown; name?: unknown };
    return str(o.label, max) ?? str(o.name, max);
  }
  return null;
}

function str(value: unknown, max = 40): string | null {
  if (typeof value !== "string") return null;
  const s = value.replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

/** 5세트 자동 판독값 — boolean 또는 "true"/"false" 문자열만 받는다. 그 밖은 null(판단 불가) */
function pickSet5(v: unknown): boolean | null {
  if (v === true || v === false) return v;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "true") return true;
    if (s === "false") return false;
  }
  return null;
}

/** 세트 이름 별칭 — 영문 키·한글 이름·그 이름이 들어간 'OO 세트(5/5)' 문자열을 모두 받는다 */
const SET_NAME_WORDS: { kind: SetKind; words: string[] }[] = [
  { kind: "conqueror", words: ["conqueror", "정복자"] },
  { kind: "destroyer", words: ["destroyer", "파멸자"] },
  { kind: "thor", words: ["thor", "토르"] },
  { kind: "optimus", words: ["optimus", "옵티머스"] },
  { kind: "megatron", words: ["megatron", "메가트론"] },
];

/**
 * 5세트 이름 정규화(v7.15) — "conqueror"·"Conqueror"·"정복자"·"정복자 세트(5/5)" 를 모두 'conqueror' 로.
 * 세트 이름이 하나도 없거나 두 종류 이상 섞여 있으면 null(추측 금지).
 */
export function pickSetName(v: unknown): SetKind | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (!s) return null;
  const hits = Array.from(new Set(SET_NAME_WORDS.filter((x) => x.words.some((w) => s.includes(w))).map((x) => x.kind)));
  return hits.length === 1 ? hits[0] : null;
}

/** 주무기 테두리 등급 별칭 — 영문 키·한글 색 이름·'노란 테두리' 같은 문자열을 모두 받는다 */
const MAIN_GRADE_WORDS: { grade: MainGrade; words: string[] }[] = [
  { grade: "blue", words: ["blue", "rare", "파랑", "파란", "블루"] },
  { grade: "purple", words: ["purple", "epic", "보라", "퍼플", "자주색"] },
  { grade: "yellow", words: ["yellow", "gold", "golden", "legendary", "노랑", "노란", "금색", "황금", "금빛"] },
  { grade: "red", words: ["red", "mythic", "빨강", "빨간", "붉은", "레드"] },
  { grade: "rainbow", words: ["rainbow", "chromatic", "iridescent", "무지개", "무지개빛"] },
];

/**
 * 주무기(메인건) 테두리 등급 정규화 (v7.17, 2026-12-27) —
 * "yellow"·"노랑"·"노란색"·"금색"·"gold"·"legendary"·"yellow border" 등을 모두 'yellow' 로.
 * 등급이 없거나 두 등급 이상이 섞여 있으면 null(추측 금지).
 */
export function pickMainGrade(v: unknown): MainGrade | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (!s) return null;
  const exact = MAIN_GRADES.find((g) => g === s);
  if (exact) return exact;
  const hits = Array.from(new Set(MAIN_GRADE_WORDS.filter((x) => x.words.some((w) => s.includes(w))).map((x) => x.grade)));
  return hits.length === 1 ? hits[0] : null;
}

function pickAtkType(raw: unknown, label: unknown): "phys" | "energy" | null {
  const s = String(label ?? raw ?? "");
  if (s === "phys" || s === "energy") return s;
  if (s.includes("물리")) return "phys";
  if (s.includes("에너지")) return "energy";
  return null;
}

/**
 * 슬롯별 공격 속성은 "phys"·"energy"(또는 정확히 '물리'·'에너지')만 받는다.
 * 그 밖의 값·모호한 문자열은 전부 null — 앱이 전체 atkType 을 따르게 한다(추측 금지, 2026-12-19).
 */
function pickSlotAtkType(v: unknown): "phys" | "energy" | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (s === "phys" || s === "물리") return "phys";
  if (s === "energy" || s === "에너지") return "energy";
  return null;
}

function pickSentinel(label: string | null, fallback: unknown): SentinelKey {
  const s = String(label || "");
  if (s.includes("격노")) return "rage";
  if (s.includes("아크")) return "arc";
  if (s.includes("폭풍")) return "storm";
  if (s.includes("깃털")) return "storm"; // 신속한 깃털: 회복 없는 공격형(힐 0)
  if (s.includes("천공") || s.includes("기기")) return "sky"; // 천공의 기기: 자체 딜 + 상대 힐 −28%
  if (fallback === "rage" || fallback === "arc" || fallback === "storm" || fallback === "sky") return fallback;
  return "other";
}

export interface RawParsedPlayer extends Partial<Record<NumKey, unknown>> {
  position?: unknown;
  name?: unknown;
  /** 5세트 자동 판독 — true/false 만 확정, 나머지는 null(수동 설정 유지) */
  set5?: unknown;
  /** 5세트 이름 자동 판독 — conqueror/destroyer/thor/optimus/megatron 만 확정, 나머지는 null(수동 설정 유지) */
  setName?: unknown;
  /** 주무기(메인건) 테두리 등급 자동 판독 — blue/purple/yellow/red/rainbow 만 확정, 나머지는 null */
  mainGrade?: unknown;
  atkType?: unknown;
  atkTypeLabel?: unknown;
  mainAtkType?: unknown;
  wingAtkType?: unknown;
  missileAtkType?: unknown;
  fighterAtkType?: unknown;
  sentinel?: unknown;
  sentinelLabel?: unknown;
  view?: unknown;
  hidden?: unknown;
}

/** 참고 행은 정수로 찍히는 공격력만 정수로 맞춘다 */
const VIEW_INT_KEYS = new Set<ViewKey>([
  "viewAirAtk",
  "viewGroundAtk",
  "viewBossAtk",
  "viewEliteAtk",
  "viewNormalAtk",
]);

/**
 * 인게임 '속성 정보' 창의 참고 행 정리 — 모든 ViewKey 를 null 또는 숫자로 채운다.
 * 계산에는 쓰지 않고 화면 표시·저장에만 쓴다.
 *
 * `bigInts` 는 같은 사이드의 정수 행 중 큰 값(>1000)이다. % 행이 그 값을 그대로 받아 온 경우
 * (예: `엘리트 적에 대한 데미지 증가 2598%` ← `엘리트 적에 대한 공격 2598`)는 다른 행 값의 복사이므로 버린다.
 */
export function sanitizeView(raw: unknown, bigInts: number[] = []): Record<ViewKey, number | null> {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = {} as Record<ViewKey, number | null>;
  for (const k of VIEW_KEYS) {
    const [lo, hi] = VIEW_BOUNDS[k];
    let v = num(o[k], lo, hi);
    if (v !== null && !VIEW_INT_KEYS.has(k) && isCopiedPercent(rawNum(o[k]), bigInts)) v = null;
    if (v !== null && VIEW_INT_KEYS.has(k)) v = Math.round(v);
    out[k] = v;
  }
  return out;
}

const GRADE_MAP: Record<string, PassiveGradeName> = {
  초록: "Green",
  그린: "Green",
  green: "Green",
  파랑: "Blue",
  블루: "Blue",
  blue: "Blue",
  보라: "Purple",
  퍼플: "Purple",
  purple: "Purple",
  주황: "Orange",
  오렌지: "Orange",
  orange: "Orange",
};

function pickGrade(v: unknown): PassiveGradeName | null {
  const s = String(v ?? "").trim().toLowerCase();
  return GRADE_MAP[s] ?? null;
}

function optInt(v: unknown, lo: number, hi: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^0-9.-]/g, "")) : NaN;
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r < lo || r > hi ? null : r;
}

/** 같은 이름 판정용 키 — 공백·대소문자·가운뎃점 차이를 무시한다 */
function nameKey(label: string): string {
  return label.replace(/\s+/g, "").replace(/[·・\-]/g, "").toLowerCase();
}

/** 숨은 변수(기혼·센티넬·드론) 응답 정리 — 범위를 벗어난 값은 버리고, 같은 이름은 하나로 합친다.
 *
 * 모델이 여러 프레임에 걸쳐 같은 기혼·드론을 반복 출력하면(예: 같은 드론 3개 × 패시브 5개 = 경고 15줄)
 * 슬롯이 같은 이름으로 채워지고 경고가 폭주했다. 이름 기준으로 합치고 빈 필드만 채운다(최대 기혼 3·드론 3·패시브 5). */
export function sanitizeHidden(raw: unknown): ParsedHidden {
  const o = (raw && typeof raw === "object" ? raw : {}) as {
    spirits?: unknown;
    ownerName?: unknown;
    sentinelLabel?: unknown;
    sentinelLevel?: unknown;
    sentinelPassives?: unknown;
    drones?: unknown;
    droneTotals?: unknown;
  };

  const spirits: ParsedHiddenSpirit[] = [];
  const spiritAt = new Map<string, number>();
  if (Array.isArray(o.spirits)) {
    for (const x of o.spirits.slice(0, 12)) {
      const it = x as { label?: unknown; name?: unknown; level?: unknown };
      const label = labelOf(it, 30);
      if (!label) continue;
      const key = nameKey(label);
      const level = optInt(it?.level, 0, 60);
      const hit = spiritAt.get(key);
      if (hit !== undefined) {
        if (spirits[hit].level === null && level !== null) spirits[hit].level = level;
        continue;
      }
      if (spirits.length >= 3) continue;
      spiritAt.set(key, spirits.length);
      spirits.push({ label, level });
    }
  }

  const drones: ParsedHiddenDrone[] = [];
  const droneAt = new Map<string, number>();
  if (Array.isArray(o.drones)) {
    for (const x of o.drones.slice(0, 12)) {
      const it = x as {
        label?: unknown;
        name?: unknown;
        element?: unknown;
        activeLv?: unknown;
        level?: unknown;
        star?: unknown;
        atk?: unknown;
        hp?: unknown;
        passives?: unknown;
      };
      const label = labelOf(it, 30);
      if (!label) continue;
      const key = nameKey(label);
      const patch: ParsedHiddenDrone = {
        label,
        element: str(it?.element, 12),
        activeLv: optInt(it?.activeLv, 1, 8),
        level: optInt(it?.level, 1, 200),
        star: optInt(it?.star, 1, 35),
        atk: optInt(it?.atk, 0, 1e9),
        hp: optInt(it?.hp, 0, 1e9),
        passives: [],
      };
      if (Array.isArray(it?.passives)) {
        /* 2026-12-22 수정(F3) — 드론 패시브는 **슬롯 순서 그대로** 최대 5칸을 보존한다.
           예전에는 같은 이름(pk)이 두 번 오면 두 번째를 조용히 버렸다(비슷한 아이콘 2칸을 같은 이름으로
           오독하면 5→4칸이 됐다). 이름이 같아도 다른 칸이면 다른 칸으로 둔다.
           이름이 없어도 등급·레벨이 있으면 빈 이름("") placeholder 로 남긴다. */
        for (const y of it.passives.slice(0, 12)) {
          if (patch.passives.length >= 5) break;
          const p = y as { label?: unknown; name?: unknown; grade?: unknown; level?: unknown };
          const plabel = labelOf(p, 30);
          const grade = pickGrade(p?.grade);
          const level = optInt(p?.level, 1, 7);
          if (!plabel && !grade && level === null) continue;
          patch.passives.push({ label: plabel ?? "", grade, level });
        }
      }
      const hit = droneAt.get(key);
      if (hit !== undefined) {
        const cur = drones[hit];
        if (!cur.element && patch.element) cur.element = patch.element;
        if (cur.activeLv === null && patch.activeLv !== null) cur.activeLv = patch.activeLv;
        if (cur.level === null && patch.level !== null) cur.level = patch.level;
        if (cur.star === null && patch.star !== null) cur.star = patch.star;
        if (cur.atk === null && patch.atk !== null) cur.atk = patch.atk;
        if (cur.hp === null && patch.hp !== null) cur.hp = patch.hp;
        for (const np of patch.passives) {
          /* 프레임마다 반복된 같은 드론은 같은 이름 칸의 빈 등급·레벨만 채우고
             새 이름만 뒤에 붙인다(빈 이름 placeholder 는 이름으로 못 찾으므로 그대로 채워 넣는다) */
          const pk = np.label ? nameKey(np.label) : "";
          const prev = pk ? cur.passives.find((q) => nameKey(q.label) === pk) : undefined;
          if (prev) {
            if (!prev.grade && np.grade) prev.grade = np.grade;
            if (prev.level === null && np.level !== null) prev.level = np.level;
          } else if (cur.passives.length < 5) {
            cur.passives.push(np);
          }
        }
        continue;
      }
      if (drones.length >= 3) continue;
      droneAt.set(key, drones.length);
      drones.push(patch);
    }
  }

  const t = (o.droneTotals && typeof o.droneTotals === "object" ? o.droneTotals : {}) as { atk?: unknown; hp?: unknown };
  const droneTotals = { atk: optInt(t.atk, 0, 1e12), hp: optInt(t.hp, 0, 1e12) };

  /* 센티넬 패시브 스킬 칸 — 최대 4칸(SSR), 등급은 Blue/Purple/Orange, 레벨 1~10.
     계열 이름(label)은 확인된 그림만 오므로 null 이 있을 수 있다(그 칸은 UI 에서 '계열 미확인'). */
  const sentinelPassives: ParsedHiddenPassive[] = [];
  if (Array.isArray(o.sentinelPassives)) {
    for (const y of o.sentinelPassives.slice(0, 4)) {
      const p = y as { label?: unknown; name?: unknown; grade?: unknown; level?: unknown };
      const g = pickGrade(p?.grade);
      const grade = g === "Blue" || g === "Purple" || g === "Orange" ? g : null;
      const level = optInt(p?.level, 1, 10);
      const label = labelOf(p, 30);
      /* 그림도 색도 숫자도 못 읽은 칸은 버린다 */
      if (!label && !grade && level === null) continue;
      sentinelPassives.push({ label: label ?? "", grade, level });
    }
  }

  return {
    spirits,
    ownerName: str(o.ownerName, 24),
    sentinelLabel: str(o.sentinelLabel, 30),
    sentinelLevel: optInt(o.sentinelLevel, 1, 150),
    sentinelPassives,
    drones,
    droneTotals: droneTotals.atk === null && droneTotals.hp === null ? null : droneTotals,
  };
}

export interface SanitizedPlayer extends ParsedSide {
  position: "left" | "right" | "only";
}

export function sanitizePlayer(raw: RawParsedPlayer | null | undefined): SanitizedPlayer {
  const src = raw && typeof raw === "object" ? raw : {};
  const pos = src.position;
  const position: "left" | "right" | "only" =
    pos === "left" || pos === "right" ? pos : "only";

  const out = {
    position,
    name: str(src.name, 24),
    sentinelLabel: str(src.sentinelLabel, 24),
  } as SanitizedPlayer;

  /* 같은 사이드의 정수 행(전투력·공격·방어)에서 큰 값을 먼저 모은다 — % 행이 그 값을 복사해 오는 오독을 거른다 */
  const viewRaw = (src.view && typeof src.view === "object" ? src.view : {}) as Record<string, unknown>;
  const bigInts: number[] = [];
  for (const k of INT_ROW_KEYS) {
    const v = rawNum(k.startsWith("view") ? viewRaw[k] : (src as Record<string, unknown>)[k]);
    if (v !== null && Math.abs(v) > PERCENT_MAX) bigInts.push(v);
  }

  for (const k of NUM_KEYS) {
    const [lo, hi] = BOUNDS[k];
    let v = num(src[k], lo, hi);
    if (v !== null && isPercentKey(k) && isCopiedPercent(rawNum(src[k]), bigInts)) v = null;
    if (v !== null && (k === "cp" || k === "hp")) v = Math.round(v);
    out[k] = v;
  }
  out.sentinel = pickSentinel(out.sentinelLabel, src.sentinel);
  out.atkType = pickAtkType(src.atkType, src.atkTypeLabel);
  out.mainAtkType = pickSlotAtkType(src.mainAtkType);
  out.wingAtkType = pickSlotAtkType(src.wingAtkType);
  out.missileAtkType = pickSlotAtkType(src.missileAtkType);
  out.fighterAtkType = pickSlotAtkType(src.fighterAtkType);
  out.set5 = pickSet5(src.set5);
  out.setName = pickSetName(src.setName);
  out.mainGrade = pickMainGrade(src.mainGrade);
  out.view = sanitizeView(src.view, bigInts);
  /* hidden 이 비어 있는데 drones·spirits 를 최상위에 적은 경우도 받아 준다 */
  out.hidden = sanitizeHidden(src.hidden);
  if (
    out.hidden.drones.length === 0 &&
    out.hidden.spirits.length === 0 &&
    out.hidden.sentinelPassives.length === 0 &&
    !out.hidden.sentinelLabel
  ) {
    const loose = sanitizeHidden(src);
    if (loose.drones.length > 0 || loose.spirits.length > 0 || loose.sentinelPassives.length > 0 || loose.sentinelLabel) {
      out.hidden = loose;
    }
  }
  return out;
}

export function extractJson(text: string): unknown {
  let t = String(text || "").trim();
  if (!t) return null;
  t = t.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    /* fall through */
  }
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch {
      /* fall through */
    }
  }
  return null;
}
