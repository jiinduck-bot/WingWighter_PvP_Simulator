/**
 * 윙파이터 PvP 40초 시뮬레이터 — 실측 보정 전투 엔진 v7.5 (v7.4 + 클린 5판 보정 4건)
 *
 * v7.5(2026-12-20): **클린 5판**(19153·19156·19310·19314·19317 — 인풋 100% 완비)만 기준으로 4건 보정.
 *   ① 구사일생(Cheating Death) 회복식 — 공개 `wfdb.passives[7]` 문구 "recovering {1}(=30%) of the damage it took"
 *      그대로 `최대HP × 0.30 × (1 + (치료강화−치료약화)/100)`(하한 0) 로 교체. v6.1~v7.4 의 `CD_RATE_W 0.571` 은
 *      고(古) 로그 1건(713,743/1,250,206 — 사실 0.30×치료배율 1.903 의 곱)에서 온 값이고 −0.8 하한 클램프가
 *      19314 상대 구사일생을 117,653 vs 실측 3,403(34.6배)로 부풀렸다.
 *      19153 1,095,254 = 0.30×1,254,934×2.9055 (0.1%) · 19314 3,403 = 0.30×1,030,236×0.011 (0.1%).
 *      같은 계열(cat7) 중복 패시브는 `only the highest-grade copy of an effect works`(drones.html) — officialDronePatch 에서
 *      슬롯별 최댓값 채택(19317 상대 궁수자리 Purple6 12% + Green4 4.5% → 12%).
 *   ② 피해감소 창(아크·수령) 풀의 기준값 — v7.1~v7.4 의 `1/(1+s·p.defW)`, p.defW=1/(1+(피감+전투피감+모든적피감)/100)은
 *      **공격자 프로필의 defW(= 상대 쪽 방어 스탯)** 를 쓰는 반대 편이었고, 19310 처럼 양쪽 방어 합이 다르면(99.55 vs 59.15)
 *      −6~−13% 어긋났다. 실측 18개(창·실드·겹침, 5판) 역산: c=1/m−1 = **2.91 × (표기%/100) × fFinal_in**
 *      (fFinal_in = 1 + (공격자 최종피증 − 방어자 최종피감)/100 — 그 공격의 최종 피해 쌍). 재현 오차 RMS 1.07%.
 *      → `winPoolDef(p, t0, t, shieldOn, shieldPct, fFinalIn)` 로 교체, `WIN_POOL_K` 0.033 → 0.0291(×표기%×fFinal_in).
 *      폭풍의 날개 창(0.908)은 실측 0.9153(19317, −0.9%)이라 유지. 폭풍의 날개 **센티넬 액티브 피해**는 실측 2회 64,378·63,631
 *      (창 제거 후) vs 공식 39,860(×1.61) — 공개 근거가 없어 억지 계수를 넣지 않고 잔차로 남긴다.
 *   ③ 연소 — 와황(13) 「오버히트」 해제: 방어자(와황 보유)가 2초마다 자신의 연소 스택을 최대 3개 해제한다.
 *      `burnStacksDispel(att, def, t)` — 공격자 연소 드론의 최근 5초 발동(1발동=1스택, 상한 6)에 해제 이벤트를 반영.
 *      19310 B→A 연소 180,822 vs 72,985(+147.8%)의 해제(2.00·4.04·6.00·10.00·14.00초 · 8.00초는 스택 0)가 누락돼 있었다.
 *      연소 강화/약화 비율 하한: 5판 10사이드 연소 채널을 floor/exp 스캔 — 비율 1 미만을 그대로 깎는 floor<1 은
 *      19153 A·19310 A(−16%→−58~−79%)를 악화시킨다. 하한 1.0 유지, exp 0.8(19156 A 1.603·19314 A 2.086→cap 2.0).
 *      남은 연소 잔차: 19317 B→A −50.8%(연소 강화 307 < 약화 401 인데 실측이 2.1배 — 비율식의 방향과 반대), 19314 B +40%.
 *   ④ 방격 분모 `BREAK_DIV_W3` 800 → **1000**(공개 pvp_param_p 0.001) + 무기 1발 계수 C ×0.914 + 광룡 전투피감(battleDr)을
 *      방어자 기준으로 — 클린 5판 30발 1타(비크리·창 이전)를 Δ로 역산: v7.4(D=800, C=×1.1, 공격자 battleDr) logSD 13.1%
 *      → D=1000·방어자 battleDr·C×0.914 **logSD 5.2%**(평균 1.000). 최적 D=1100(SD 4.0%)과 1.2%p 차이라 공개 상수 1000 채택.
 *      Δ 큰 19310(A −6%→+2.8%, B +19%→+0.4%)·19317(A −14%→−3.8%, B +30%→+22%[크리 기대값 몫 포함]).
 *   * 실행: 실현 분기 5/5 · 종료 MAE 0.98→1.06s · 총딜A 8.3→3.6% · 총딜B 7.8→7.0% · 힐B 845.8→3.0% ·
 *     채널 MAE Aw 10.2→4.3% · Ad 11.3→5.2% · Ab 12.4→11.1% · Bw 18.6→12.0% · Bd 6.5→7.3% · Bb 51.0→52.5% · Bs 40.6→39.2%.
 *
 * v7.4(2026-12-19): 11판(19153·19156 포함) 반사·드론 잔차 정리 2건.
 *   ① 반사 데미지 귀속 버그 — refA(B의 반사 드론이 A에게 되돌린 딜)가 A 채널로 반대로 집계되던 것을 B 채널로.
 *      19153 실측 A 0 / B 116,503 · 19050 B 12,835 · 19052 B 36,668 (엔진 v7.3 A 62,019 / B 0).
 *      수치: 19153 로그 25건 전부 "반사 = 17%×층×스킬타" 소수점 일치(1027=6041×0.17 · 2465=7249×0.34 · 4236=8305×0.51).
 *      엔진 스킬타가 반으로 보이던 원인은 (a) 드론 채널 −25% × (b) 스킬 비중 0.32 vs 실측 0.445.
 *      스킬 비중은 실측 4클린 사이드(0.379~0.482)와 같은 SKILL_SHARE 0.46 로, 스킬타 배율은 드론 틱과 같은
 *      dy·성사 스택·두루미 방격(grusF)으로 맞췄다(첫 5초 탄도 drExp 는 공개 문구상 일반 공격 전용이라 제외).
 *   ② 드론 기본 볼륨 DRONE_PUB_K 0.08 → 0.10 — 11판 스캔(0.08~0.13)에서 드론 MAE 29.2→20.6%(클린4 22.4→11.0%),
 *      승패 10/11 유지(19153 실전분기 B 38.5초 = 실측 일치) · 종료 1.26s · 총딜A 6.1% · 총딜B 13.0% · 총치료A 4.4%.
 *   * 11판(19153 실전분기 aonly): 10/11 · 종료 MAE 1.26s · 총딜A 6.1% · 총딜B 13.0% · 총치료A 4.4% · 총치료B 17.2%
 *     (v7.3: 10/11 · 1.25s · 5.5% · 12.1% · 15.6% · 15.9%). 드론 MAE A 24.8→14.7% · B 33.6→26.4%.
 *
 * v7.3(2026-12-19): 11판(19050·52·54·56·57·58·59·68·70·19153·19156) 1타·틱 실측 대조 수정 3건.
 *   ① 드론 원소 강화·약화 배율 — 공개 engine.html 「드론 강화」식 1+clamp(A−R,0,1)을 드론 3기 원소별로 평균.
 *      Burning(burnUp↔burnDown) · Electric(viewElecUp↔viewElecDown) · Reflect(reflectUp↔viewReflectDown).
 *      19156 A 연소 373.31−207.03=+166 → ×2.0 (실측 1타 7,896/5,187/5,851 vs 3,888/2,602/2,918 ×2.03) ·
 *      19068 A ×2.0 (1타 10,792 vs 5,700) · 19153 B 연소 2기 ×2.0·반사 1기 ×1.0 · 19156 B 374.97−400.85<0 → ×1.0.
 *   ② 성사 「열에너지 난류」 실효 — 공개 문구는 확률형 **연소 데미지 증가**(스킬 Lv3 +35%/중첩, 최대 5중첩)다.
 *      v6의 드론 화력 +2.7%/중첩(총 3중첩)에 더해 연소 틱에도 (1+boost×중첩)을 곱한다(발동 주기 SEN_PERIOD, 첫 0.36초).
 *      19156 A 성사 3.12·5.84초 발동 직후 틱 15,562→47,071(×3.02)→68,074 · 19068 A 26,722→80,835(×3.02).
 *   ③ 연소 틱 연소강화/약화 지수·상한 — (강화/약화)^0.44 → clamp((강화/약화)^0.8, 1, 2.0) · 기준율 K 재보정.
 *      19156 A 1.60 · 19068 A 2.0 · 19153 B 1.92 · 버프 없는 판(19153 A·19070 A·19156 B) 1.0.
 *   ④ 방격 분모(기울기) D 1000→800 — 11판 무기 1타·총딜 스캔(19056/59 A Δ−447 1타 −24%→−5%, 19050/52 +4%).
 *   * 11판(19153 실전분기 aonly): 10/11 · 종료 MAE 1.25s · 총딜A 5.5% · 총딜B 12.1% · 총치료A 15.6% · 총치료B 15.9%
 *     (v7.2 같은 11판: 9/11 · 1.52s · 13.1% · 19.1% · 15.7% · 17.3%). 연소 채널 초당 MAE 30.2→17.6%.
 *
 * v7.2(2026-12-19): 10판 크리율·연소 틱·극락조 최대 HP 집중 역산에서 나온 구조 수정 3건.
 *   ① 크리 기본 확률 +10%p — 공개 PvP 공식 `P(crit)=0.10+crit−critRst`(pvp.html, CP `crit−0.1`).
 *      v6.1 식은 (crit−critRes)/100 만 썼다. 전투속성·무기별 특수속성은 **합산 후** 80% 캡(현행 유지 —
 *      분리 캡/후합산 식은 19153 상대 0/53 등에서 기각: LL −205 vs −125). 54 채널셀 421발 대조:
 *      +10%p 가정 시 LL −127.7→−125.2(dev 43.5→38.6) · 19058 상대(전투 −8%인데도 3/19) 가 정확히 맞는다.
 *      * 남은 잔차: 캡 도달 150발 실측 73% vs 80%(19070 나 43/64=67.2%) — 공개 툴팁 80% 유지.
 *   ② 극락조자리 최대 HP +5%/층 → 현재 HP 가산 = 증가분 × (현재 HP/최대 HP) — HP 비율 유지.
 *      19050 15,606 vs 15,347 · 11,362 vs 11,434 · 19153 상대 60,541 vs 59,616 (각 0.6~1.8%).
 *      전액 가산이면 19050 상대 총치료 54,722 vs 실측 26,781(+104%) → +50%. 10판 힐B MAE 40.2→16.4%.
 *   ③ 연소 스택 `droneLiveCasts` 의 시작 5초 유령 발동 버그 — t<start+dur 일 때 lo 가 음수로 내려가
 *      발동 전 발동을 세고 있었다(19070 나 0.5초에 이미 6층). 수정 후 0.20초 1층(1,716) → 1.24초 3층(5,149)
 *      → 3.24초 6층(13,592) 램프를 재현. 10판 연소 채널 초당 MAE 40.6%→25.2%.
 *   * 10판(19153 실전분기 aonly): 9/10 · 종료 MAE 1.55s · 총딜A 11.4% · 총딜B 18.6% · 총치료A 17.9% · 총치료B 16.4%
 *     (v7.1 aonly: 9/10 · 1.55s · 11.4% · 21.2% · 17.3% · 40.2%).
 *
 * v7.1(2026-12-19): v7.0 공개 피해식 위에서 10판 잔차 3건 구조 수정 + 2층 계수 재스캔.
 *   ① 피해감소 창(아크·수령)의 기준 분모에서 대공(airDown)을 뺀다 — v7.0 은 v6 역수합산 풀에
 *      airDown(105~113%)을 넣어 defW≈0.33 이 되고 창 배율이 0.86/0.72/0.65 로 얕아졌다.
 *      실측 19070 ×0.7751/0.5963/0.5085 · 19153 ×0.792/0.62/0.533 은 airDown 제외 시
 *      0.795/0.624/0.537 · 0.801/0.633/0.547 (2~5% 내).
 *   ② 드론 패시브 cat19 「실험형 빠른 재장전」 = 전투 시작 5초 **이후** 일반 공격 속도 —
 *      v7.0 은 이 입력을 버렸다(19153 내 0~5초 1.0초 간격 → 5초 뒤 0.68초, ×1.47≈거문고 O7 49%).
 *      첫 5초(early)는 cat18 탄도만, 5초 이후(late)는 cat15+cat19 를 합산한다.
 *   ③ 격노의 살육(Doomblast) 「치료 강화 +10%×5중첩」 은 엔진이 사건마다 doomStack 으로 굴리므로
 *      wf-engine-link 의 정적 stat 가산에서 제외(이중 합산 제거 — 19050/52 힐 +35%→−0.3%).
 *   ④ 2층 계수 재스캔(10판, 채널 초당비율·총량 MAE): 무기 1발 계수 C ×1.1 (0.088/0.1056/0.2585,
 *      비 1 : 1.20 : 2.94 유지), 드론 시간계수 DRONE_PUB_K 0.06→0.08. 연소 BURN_CP_K 3371 유지.
 *      * 62M 3판(19068·70·19153) 1타 역산 C 평균 = 0.088/0.104/0.259 ≈ v7.0 ×1.1.
 *      * droneAtkSum(공개 드론 표 공격 합)은 10판 잔차를 설명하지 못해(같은 계정 0.104 에서
 *        rel 4.56/1.63/1.40) 척도는 atkAvg 단일 유지 — droneAtkSum 은 입력·표시용.
 *   * 10판(19153 실전분기 aonly): 9/10 · 종료 MAE 1.55s · 총딜A 11.4% · 총딜B 21.2% · 총치료A 17.3% · 총치료B 40.2%
 *     (v7.0 aonly: 9/10 · 2.23s · 8.8% · 24.8% · 63.4% · 54.8%).
 *     19153 채널: 무기 A +34.5→+21.3% · 드론 A −42.7→−21.4% · 연소 A −30.5% 그대로.
 *
 * v7.0(2026-12-19): 공개 pvp.html·data.js 피해식으로 뼈대 재구축(2층 상수 소수).
 *   (1+최피증−최피감)(1+전체피증−전체피감)(1+PVP−PVP피감)×0.75×방격(Δ/1000)×무기별피증감×5세트.
 *   센티넬 치유 = atkAvg×0.025×0.75×dam×치료쌍×센티쌍×5세트(무보정 0.3~0.4%), 드론·센티넬 척도 atkAvg.
 *
 * v6.4(2026-12-19): 19153(빨뚜 vs VAAKO) 판독·검증으로 1층 공개데이터 4건 + 속성 분리.
 *   ① 와황(13) 「오버히트」 구현 — 2초마다 첫 공격 크리 시 크리 피해 +10.5%/층(최대 8층).
 *      실측 크리 배율 2.615(0층) → 3.455(8층) = (249.8+84−42.7−29.6)/100 + 0.105×층, 0.00% 일치.
 *   ② 드론 채널 구 `elemDamp` 제거 — 19153에서 내 드론을 ×0.198로 깎던 v5.1 잔재(연소 전용).
 *   ③ 드론 패시브 전종 선반영(`wf-engine-link.dronePassivePatch`) + `약점 정위`(cat13) 크리 ×2.0.
 *      드론 기본 크리 4.2% → 0(19153 내 드론 0/208 · 약점 정위 없는 궁수 0/62).
 *      전역 최고 1개 규칙: cat5(전체 피해)·cat18/19(첫 5초 탄도·이후 5초 속도)·cat6(저항).
 *      드론별 규칙(3기 평균): cat9 일반 피해·cat10/11 물리/에너지·cat13 약점 정위·cat15 속도·cat17 탄도·12/14.
 *   ④ 극락조자리 최대 HP 스택 상한 6층(+30%) — 19153 시작 3층(×1.15) + 발동 3회 = 6층.
 *      반사 = 반사 드론 rider %(17%) × 층 × 내 드론 스킬타(19153 17.00% 소수점 일치) — 반사 강화 환산(25.63%) 폐기.
 *   ⑤ 무기·전투기 속성 분리(`mainAtkType`·`wingAtkType`·`missileAtkType`·`fighterAtkType`, 미입력 시 `atkType`) +
 *      드론은 전투기 속성을 상속(`notice_drone_atk_type`)해 드론 방격을 전투기 속성으로 계산.
 *      드론 쿨 = 드론별 max(자기 쿨감, 화로 −10%)의 평균 발동률(19153 화로 2.16초·나머지 2.7초).
 *   * 재보정: `DRONE_K_W`는 0.4~1.4 스캔 결과 0.8 유지(9판 앵커 보존) — 19153 상대 드론 −41.6% 잔차는
 *     계수 문제가 아니라 상대 드론 개체 편차(궁수 Lv108·화로 Lv200 35성·연소 스킬 피해)로 본다.
 *   * 남은 잔차: 19153 상대 속성(정복자=Physical vs 19070의 energy 판정 충돌), 연소 A −31%,
 *     상대 격노 치유 이벤트 증가(221,400→269,873) 미모델, 19153 승패는 구사일생 분기에서 1초 차이로 뒤집힘.
 *
 * (이하 v6.3 이력)
 * v6.3(2026-12-18): 실전 9판 로그 2층 보정 — v6.2 공개데이터 위에서 실측 계수·발동 시각을 다시 맞췄다.
 *   ① 센티넬 액티브 피해 — wfdb `dam`은 (%×100) 배율(1560% = 15.6)이라 /100을 제거.
 *      기준 공격력을 atkBase(CP^0.72)에서 CP^0.5(SENT_ATK_K×sqrt(CP/1e6), 450)로 교체, PVP 배율(pvpF) 비적용.
 *      19050 헤비 갑옷 20,674(방패 후) · 19054 야만의 갑 6,614 · 19058 폭풍의 날개 6,768(방패 후) ·
 *      19068 갈퀴 발톱 42,109(2.00초)/33,354(4.00·6.00초 = ×0.7921 아크 창)을 ±9% 안에서 재현.
 *   ② 기혼 주기 피해(선령)도 같은 CP^0.5 기준 공격력으로(19050 3,070 · 19057 2,792/cast).
 *   ③ 연소 채널 — CP^0.332 기준율(3371) × (연소강화/연소약화)^0.44 × (1+리치) × 5세트 ×
 *      (최근 5초 연소 드론 발동 수/6) × (1+0.25×가연성층). 연소강화 100% 캡·기수 계수 폐기.
 *      19054 702 → 19056 1,051→6,611 → 19058 1,245→11,912 → 19070 A 13,592/B 28,625 → 19068 B 17,216 을 ±20% 내.
 *   ④ 아크 라이트 창의 첫 발동을 4.00초로 교정(k≥1) — 19056(3.76초 미발동)·19059(4.00~)·19068(4.00·6.00)·19070(4/8/12/16/20).
 *   * 남은 잔차: 짧은 전투의 연속 레이트 모델(첫 일제사격), 저CP 계정 무기계수, 19068 드론 +2.9×,
 *     19070 상대 연소 −25%·무기/드론 −18/−25% → 19070 승패 뒤집힘은 미해결.
 *
 * v6.2(2026-12-18): 공개 데이터(`wfdb.json` = wingfighter.uy.sg)의 **속성 총람 밖 전투 효과 전수 선반영**.
 *   ① 드론 27종 액티브 rider — 전기 피해 증가(오리온45+독수리25+키클롭스15) · 드론 크리율(사냥꾼·닌자) ·
 *      리치 연소 +15% · 궁수자리 가연성(+25%/층×6, 8급) · 거문고·지옥견 연소층 비례 스킬 피해 ·
 *      화로 쿨−10% · 연소 드론의 적 반사층 해제 · 공작 반사 피해↑ · 극락조 최대 HP↑ · 두루미 방어↑ ·
 *      유니콘·메두사·수비수·기사 피해 실드 · 사절·척후 방격 +100.
 *   ② 센티넬 21종 액티브 — 공격형 센티넬 전종(cd 마다 dam% 피해)을 sentCd/sentDam 으로.
 *   ③ 기혼 45종 — 전투 시작 스탯 가산·주기 스택·주기 피해(선령)·조건부(참고) 전수.
 *   ④ 연소 채널: v6.1 시간 램프 → 드론 발동 횟수 기반 스택 모델(B/6 × (1+0.25F))로 교체.
 *      드론 화력 DRONE_K_W 1.0 → 0.8 (독수리 전기 +25% 선반영으로 전기 3드론 팬의 드론 채널 보정).
 *   * 남은 미확인: 센티넬 19068 갈퀴 발톱 42,109(모델의 −45%) · 연소 틱 후반부(스택 모델이 −10~30%) ·
 *     조건부 rider(하피·히드라·검투사 평탄 공격력·추가 연소층) — 아래 헤더의 v6.1 이전 이력은 그대로 유지.
 *
 * v6.1(2026-12-18): 인게임 `전투 속성 (i)` 툴팁(회피·크리 PvP 상한 80%, 전기·연소·반사 강화 최대 100%)과
 * 실전 9판(19050·19052·19054·19056·19057·19058·19059·19068·19070)으로 검증한 보정.
 * ① 크리 확률 = (내 크리티컬률 − 상대 크리티컬 저항)/100 + (무기별 크리티컬률 − 상대 무기별 크리티컬 저항)/100,
 *    상한 80%. 전투속성과 특수속성(무기별)은 별개 항으로 합산된다 — 19058 상대(전투속성 −8%인데 무기 크리 3/19),
 *    19070 나(104.2+38.4−23 → 캡 80%, 실측 43/64=67.2%). 전투기·갑옷은 전투속성만(무기별 값 없음).
 * ② 아크 창·수령 비상 실드는 별도 곱이 아니라 피감 분모 풀에 **더한다**: 1/(1 + Σ피감/100 + s_arc + s_shield),
 *    s = 표기% × WIN_POOL_K(0.033). 19070 겹침 ×0.5085/0.5630(역수합산)·단독 ×0.7751/0.8112·×0.5963/0.6479.
 * ③ 치유는 4.0초 주기 **이벤트**(4·8·12…) — 아크/격노 센티넬 힐(K=1.0, 아크 ×1.5, 5세트 ×1.3).
 *    무당벌레 「비상 리페어」는 최대HP×%×(1+(치유강화−상대 치유약화)/100)로 치료배율을 곱한다(19070 357,726).
 * ④ 연소 강화는 툴팁대로 최대 100%까지만 적용, 연소·드론 계수는 9판 대조로 재보정.
 *
 * v6.0(2026-12-18): 새 실전 로그 7판(19050·19052·19054·19056·19057·19058·19059)에서 확정된 규칙.
 * ① 5세트(Conqueror/Thor/Destroyer/Optimus/Megatron) — 최종 피해 ×1.30 별도 곱(무기·전투기·드론·연소·반사,
 *    0.00초~종료 상시). 입력 `set5`.
 * ② 수령 「비상 실드」 — 0초부터 정적 battleDr로 넣지 않고, HP가 문턱(스킬1급 30% / 2급 35.5%) 이하로 내려간
 *    시점부터 발동. 발동 후 **비연소 채널만** `(1−shield/100)×(1−광룡/100)`(실측 ×0.5846 정합) 감소, 연소는 면제.
 *    입력 `shield`, `shieldTrig`, `gwangryong`.
 * ③ 독갈 「오버로드」 — 전투 시작 크리티컬 피해 가산(예: LV.4 +24%p). 입력 `dokgal`.
 * ④ 성사 — 연소 드론 3기 미만이면 발동 0. 연소 채널은 연소 드론 보유 시에만(유령 연소 제거). 입력 `burnDrones`.
 * ⑤ 드론 — 크리 배율 ×2.50(독수리 '전기 폭상 +50%' 포함 시), 오리온 +45%, 용자리 감전 +90%(스킬·층),
 *    화로자리 쿨 −10%, 용제(적 HP 60%↑ +표기%)는 조건부, 아크 라이트 창 실효 ×0.773, 폭풍의 날개 창 실효 ×0.908.
 *    입력 `orionUp`·`dracoShock`·`aquilaCritDmg`·`yongje`·`droneCritP`.
 * ⑥ 방어 격파 분모 D=1,000(선형 1+Δ/1,000, 완만 하한 폐기) · 드론도 같은 방격 계수(입력 `droneBreak`로 on/off) ·
 *    무기별 피해 감소 `×(1−x/100)` 별도 곱 · 공중 피감은 선택 입력 `airDown`(공격 측 무기·전투기 방어 풀에 합산).
 *
 * v5.3(2026-12-17): 18927(빨뚜 vs Nebulus · 마안 Lv.16) A/B 판독으로 검증한 안전 보정 3종 + 마안.
 * ① B2 크리 실효식 — 크리 확률 `(내 크리−상대 크리저항)/상대 크리저항`(기존 /100), 기대계수
 *    `1+cc×(무기별 크리 배율−1)`(기존 CRIT_EFF 0.206 고정). 18925 무기 크리율 45.9%·채널별
 *    크리 기대 1.51~1.89를 −2~−7% 안에서 재현한다.
 * ② B3c 연소 감쇠 — 상대 연소약화 절대수준 기준 `exp(−0.00452×max(0, 연소약화−118))`.
 *    실측9(130%)·실측10(521%)·18925/18927(248.6%) 세 수준을 한 식으로 통과시킨다(구 elemDamp 폐기).
 * ③ B5 반사 조건 — 반사 딜은 **반사 스킬/드론 보유** 시에만. 반사 강화 스탯만으로는 생기지 않는다.
 * ④ 마안(Evil Eye) — 장착 시 무기 크리 0(연소 치환) · 연소 데미지 +스킬% · 크리 초과분 10%당
 *    연소 치명타 +스킬%(연소 치명타 배율 3.0). 18927 연소 정상상태 틱 12,663 → 23,526(×1.858) 재현.
 * 12개 프리셋 승률은 전부 그대로이고, 격추 시각만 실측10 27.0 → 28.5초 등 ±1.5초 이내로 움직인다.
 *
 * `mini-apps/wingfighter-pvp-sim/index.html` 의 WF-ENGINE(2026-12-18 v6.0)을
 * 공식·상수·프리셋 하나도 바꾸지 않고 그대로 옮긴 포팅본입니다.
 * `npm run verify`(scripts/verify-parity.ts)가 원본과 모든 숫자가 같은지 검증합니다.
 *
 * v5.1(2026-12-14): 실측10(THE HUMØNGØUƧ전 27.0초 승리)의 극한 구간 보정.
 * ① 무기 모드 방격 배율 = max(1+Δ/2,000, 1/(1+|Δ|/900)) — Δ−1,763에서 0.338(선형 0.119).
 * ② 연소 약화가 강화보다 100%p 넘게 앞서면(elemDiff<−1) 연소·화염 드론에 지수 감쇠
 *    exp(3.24×(elemDiff+1)). 실측10 −154.3%p → ×0.198(연소 1/8·드론 1/6).
 * ③ 빈 슬롯: 드론 쿨 ≥ 99 = 드론 없음, 무기 미장착 = 전투기 본체만(19,746/발),
 *    센티넬 '없음'(힐 0). 피해감소 창은 아크 센티넬만 연다.
 *
 * v4.1(2026-12-14): 실측8 속성 비교창 확인으로 THUNDERKAT `PVP 피해 감소 43.80`
 * (40.00 가정 → 실측 확정). 극락조자리(레프트 윙 드론 5급) 액티브는 "자기 편 전투기
 * 최대 HP +5%·최대 3중첩(+15%)·전투 지속"이고, 증가분이 현재 HP에 가산되어 로그
 * '치료량'으로 집계된다 — `real8` B의 `passive: 40`은 그 8.7초 +10%(2중첩)의 40초 환산 등가치.
 *
 * v4(2026-12-14): 실측8(THUNDERKAT전) 전투 로그로 `공격 채널 분리`.
 * 피해를 무기·드론·연소·센티넬 4채널로 나눠 합산한다 — 방어 격파·명중·크리는
 * 무기 채널에만, 드론은 쿨타임(3.0/드론쿨)과 명중·크리, 연소는 연소 강화/약화만.
 * `천공의 기기`(sky) 센티넬과 그 치유 −28% 디버프, 드론·패시브 회복의 치료약화
 * 내성(1/4만 적용)을 추가했다. 방어 격파 보정은 1/250 · 하한 0.60 · 상한 3.50.
 *
 * v3(2026-12-14): `공격 속성(물리/에너지)` · `물리 방어 격파` · `물리 방어` ·
 * `에너지 방어 격파` · `에너지 방어` 5개 항과 ashpool전 12~15초 패배 로그를 반영.
 *
 * v2(2026-12-13): `PVP 데미지` · `PVP 피해 감소` · `모든 적 피해 감소` 3개 항과
 * 项真전 8초 압승 로그를 반영. CP 지수 0.80→0.72(기준점 화력 유지),
 * 명중/회피 계수 1%p→0.25%p(실측 28발 중 1발 놓침).
 *
 * 실제 전투 코드는 게임사에서 암호화되어 있고, 여기 상수는 2026-12-09·10·12·13·14
 * 실전 로그로 역산한 보정값입니다. 오차 ±10%p를 감안해 읽어야 합니다.
 */

export const TICK = 0.5;
export const DURATION = 40;

export const CONST = {
  /** 전투력(백만)^0.72 당 기준 DPS — 기준 6,067만 화력은 v1과 동일 */
  K_ATK: 4014,
  /** 12/13 실측6: 전투력 +32% 상대가 실제 딜은 -40% → CP 지수 하향 */
  ATK_EXP: 0.72,
  /**
   * 치명타 실효 계수 — v5.3(B2)부터 **쓰지 않는다**. 크리 기대계수는 실제 무기별 크리 배율
   * `1+cc×(배율−1)`로 계산한다. mini-app 원본과 상수를 맞추기 위해 값만 남긴다.
   * @deprecated v5.3 B2 크리 실효식으로 대체
   */
  CRIT_EFF: 0.206,
  /** 와랑(크리 중첩) 1중첩당 크리 배율 +0.105 — 실측 2.571 → 2.676(n=1) */
  CRIT_STACK: 0.105,
  /** 전투력(백만)^0.5 당 센티넬 기준 회복/s */
  K_HEAL: 750,
  /** 구사일생 발동 회복 = 최대HP 30% */
  CD_RATE: 0.3,
  /** 센티넬 외 회복(무당벌레 등): 최대HP 대비 % / 40초 */
  DEFAULT_PASSIVE: 18,
  /** 명중-회피 1%p당 판정 0.25%p — 12/13 실측 28발 중 1발 놓침(96.6%) */
  HIT_W: 0.25,
  /** PVP 데미지 − 상대 PVP 피해감소 1%p당 실효 3%p — 12/13 8초 로그 역산 */
  PVP_W: 3.0,
  /* ── v4 (12/14 실측8 THUNDERKAT) 채널 분리 ─────────────────────────
     실전 로그는 무기·드론·연소·센티넬이 따로 논다. 방어 격파는 무기 채널에만,
     드론은 쿨타임(3.0/드론쿨), 연소는 연소 강화·약화(elemF)로 각자 굴러간다. */
  CH_W: 0.47,
  CH_D: 0.28,
  CH_B: 0.25,
  /* ── v6 (12/18 새 실전 7판) ─────────────────────────────────── */
  /** 5세트(Conqueror/Thor/Destroyer/Optimus/Megatron) 최종 피해 별도 곱 — 19051↔19052 A/B 15건 평균 ×1.29975 */
  SET5_MULT: 1.3,
  /** 아크 라이트 감소 창의 실효 배율 — 19059 4.04~4.44초 실측 ×0.773 (표기 15%) */
  ARC_EFF: 0.773,
  /** 폭풍의 날개 「방해 사격」 대상 피해증가 −15% 창의 실효 배율 — 19058 6.12·6.24초 ×0.908 */
  STORM_EFF: 0.908,
  /** 폭풍의 날개 주기(초) — 19058 6.00초 1회, 2.1초 지속 */
  STORM_PERIOD: 6.0,
  STORM_DUR: 2.1,
  /** 용제 「포화 사격」 조건 — 적 HP 60% 이상일 때 모든 적 피해 증가 */
  YONGJE_TRIG: 0.6,
  /** 드론 크리 기본 배율(공개 상수) — 독수리 '전기 폭상 +50%'가 붙으면 2.50 */
  DRONE_CRIT_BASE: 2.0,
  /** 드론 크리 기본 확률 — v6.4: 0(19153 내 드론 0/208타 · 약점 정위 없는 적 궁수 0/62타).
   *  v6.0~v6.3의 4.2%(7판 5/118)는 기록하지 못한 `약점 정위` 패시브 몫으로 돌린다. */
  DRONE_CRIT_P: 0,
  /** v6.4 와황 「오버히트」 — 2초 주기 · 최대 8중첩(19153 0.00·2.00·4.04…초 발동, 14초 8층 도달) */
  TOAD_PERIOD: 2,
  TOAD_MAX: 8,
  /** v7.5 와황 「해제」 1회 제거 스택 수 — 공개 문구 "dispel 3 stacks of Burning status from you" */
  TOAD_DISPEL_N: 3,
  /** v6.4 드론 실험형 패시브 경계(초) — cat18은 첫 5초, cat19는 5초 이후 */
  DRONE_EXP_SEC: 5,
  /** v6.4 극락조자리 최대 HP 스택 상한 — 19153 6층(+30%) · 19050 4층(+20%) */
  APUS_HP_MAX: 6,
  /** 방어 격파 1당 무기 피해 1/250 — 12/14 실측8 역산 */
  BREAK_DIV: 250,
  /** 무기 채널 방어 격파 하한 */
  BREAK_LO: 0.6,
  /** 무기 채널 방어 격파 상한 — 실측8 상대 +591 → ×3.36 */
  BREAK_HI: 3.5,
  /** 드론 쿨 기준(초). 쿨이 짧을수록 드론 딜이 3.0/CD 배로 */
  DRONE_REF: 3.0,
  /** 천공의 기기 자체 딜 = 기준화력 × 0.33 /s */
  SKY_K: 0.33,
  /** 천공의 기기 치유 감소 — 4초마다 2초간 50%, 평균 −28% */
  SKY_HEAL_CUT: 0.28,
  /** 드론·패시브 회복은 상대 치료약화를 1/4만 받는다 */
  PASSIVE_DOWN_W: 0.25,
  /** 방어 격파·방어 입력이 없을 때 기준값 (기존 프리셋 = 보정 1.00) */
  DEF_BASE: 3000,

  /* ── v5 (12/14 실측9 兵貴神速) 무기 채널 정밀화 ─────────────────────
     무기 공격력·무기별 피증·공속이 입력되면 REPORT2의 검증식
       1발 = 무기공격력 × C_w × (1+(최피증+무기피증)/100) × (1+3.0×PVP차/100)
            × 1/(1+(상대 최피감+모든적피감)/100) × (1+Δ방격/2000)
       주기 = 기본/(1+공속/100)
     으로 무기 채널을 직접 계산하고, 피해감소 창·수령 실드·반사·연소 면제를 틱마다 굴린다.
     무기 공격력이 없는 기존 프리셋(실측1~8·rage·blank)은 v4 경로를 그대로 타
     승패·수치가 바뀌지 않는다. */
  /** 무기별 1발 계수(1 : 1.20 : 2.94) — v7.1 C×1.1(0.088/0.1056/0.2585) → v7.5 **×0.914**(0.0804/0.0965/0.2363).
   *  클린 5판 30발 1타(비크리·창 이전)를 D=1000 으로 역산하면 obs/shot 로그평균 0.9137 · SD 5.2% —
   *  v7.1 상수가 구 11판 기준으로 약 8.6% 과대였다(19153·내 1타 −6%, 19314 +14%, 19317 +17% 등).
   *  ×1.1 은 19056/59(Δ−447)·19050/52 등 클린 5판 밖 판이 섞였다. */
  C_MAIN: 0.0804,
  C_WING: 0.0965,
  C_MISSILE: 0.2363,
  /** 무기 기본 발사주기(초) */
  P_MAIN: 0.96,
  P_WING: 1.62,
  P_MISSILE: 4.0,
  /** 전투기·갑옷 화력 / 3무기 화력 — 실측9 5,803÷2.00s ÷ 30,092/s, 7,254÷3.62s */
  FIGHTER_R: 0.0924,
  ARMOR_R: 0.063,
  /** 방어 격파 1점 = 0.1% (v6: D=1,000) — 19050 Grus +100 방어 스텝 0.91770/0.91031 소수 5자리 일치 */
  BREAK_DIV_W: 1000,
  /** 실측 Δ −491~+591 → 0.75~1.30, 클램프 미발동 */
  BREAK_LO_W: 0.25,
  BREAK_HI_W: 4.0,
  /** 아크 라이트 스킬 주기(힐 로그 4.00/8.00/12.00/16.00) */
  ARC_PERIOD: 4.0,
  /** 감소 창 지속 — 공개 데이터 2.1초 (v6: 19059 4.00~5.00 창) */
  ARC_DUR: 2.1,
  /** 아크 창 피감 기본값(%) — 실측 18.7(빨뚜) / 24.3(상대) */
  ARC_DR_DEF: 20,
  /** 수령 비상 실드 발동 HP 비율 기본값 — 스킬 1급 30% (2급 35.5%는 `shieldTrig` 입력) */
  SHIELD_TRIG: 0.3,
  /** 비상 리페어 발동 HP 비율 */
  REPAIR_TRIG: 0.3,
  /** CP 기준 드론 화력 보정 — 실측9 양쪽 1.63 / 1.51 → v6.1 9판 채널 대조로 1.0 (19070 +48% → ±20% 권) */
  DRONE_K_W: 0.8,
  /** 연소 도트 계수 — 포화 틱 60,080 / 29,563 재현 */
  BURN_K_W: 0.411,
  /** (연소강화/연소약화)^0.44 — 실측9 두 채널 ±1% */
  BURN_EXP: 0.44,
  /* ── v5.3 (12/17 18927 마안 A/B) 연소 채널 ─────────────────────────
     상대 연소약화가 118%를 넘으면 그 절대수준만큼 연소가 지수로 깎인다(내 강화와의 차이가 아니다).
     실측9 130% ×0.947 · 실측10 521% ×0.162 · 18925/18927 248.6% ×0.558 — 세 수준을 한 식으로 통과. */
  /** 상대 연소약화 감쇠 시작점(%) — 이 아래는 감쇠 없음 */
  BURN_DN_KNEE: 118,
  /** 상대 연소약화 1%당 감쇠 기울기 */
  BURN_DN_K: 0.00452,
  /** 연소 치명타 1타 배율 — 마안 실측(12,663 → 23,526 = +12% × 1.659, 치명타율 33.3% → ×3.0) */
  BURN_CRIT_M: 3.0,
  /** 드론 스킬타 비중 — 실측9 171,795 / 371,279 */
  SKILL_SHARE: 0.46,
  /** 반사 강화 → 스킬타 반사% (53.30 → 20.57%) */
  REFLECT_K: 0.386,
  /** 반사 중첩 상한 — 20.57/41.14/61.71% 3단계 */
  REFLECT_CAP: 3,
  /** 성사 첫 발동 · 발동 주기(드론 스킬 주기) */
  SEN_FIRST: 0.36,
  SEN_PERIOD: 2.76,
  /** 성사 1중첩당 드론 화력 — 실측9 스킬 ×1.30 / 일반 ×0.893 혼합 1.08 */
  DRONE_STACK: 0.027,
  /** 무기 모드 센티넬 힐 배율 — v6.1: 4초 이벤트 기준 K=1.0 (19050 11,095 · 19052 14,423 · 19058 6,279 · 19059 13,068)
   *  이전 v5의 연속 레이트 ×2.0은 4초 이벤트로 바꾸면서 1.0으로 내렸다. */
  HEAL_K_W: 1.0,
  /** v6.1 아크 라이트 힐 보정 — 아크 힐은 격노 기준의 ×1.5 (19068 47,176 · 19070 118,714/65,947). */
  ARC_HEAL_R: 1.5,
  /* ── v6.1 (12/18 실전 9판 + 전투속성 툴팁) ─────────────────── */
  /** 전투속성 크리티컬률 PvP 상한(툴팁 80%) */
  CRIT_CAP: 0.8,
  /** v7.2 공개 PvP 공식의 기본 크리티컬 확률 10% — P(crit)=0.10+crit−critRst (pvp.html·CP (crit−0.1)) */
  CRIT_BASE: 0.1,
  /** v7.5 창(아크·수령) 항 — c = 1/m − 1 = WIN_POOL_K × 표기% × fFinal_in.
   *  fFinal_in = 1 + (공격자 최종피해증가 − 방어자 최종피해감소)/100 (그 공격의 최종 피해 쌍).
   *  클린 5판 실측 18개(아크 15 · 수령 35 · 겹침 50) 역산 k = 2.91 ± 0.015 (A측) → WIN_POOL_K 0.0291. RMS 1.07%. */
  WIN_POOL_K: 0.0291,
  /** 아크 라이트 「철벽 유지」 최종 피해 감소 표기 % */
  ARC_WIN_PCT: 15,
  /** 툴팁: 연소 강화는 최대 100%까지 적용 */
  BURN_UP_CAP: 100,
  /** v6.1 연소 스택 램프 시상수(초) — 관측 틱: 0.2초 0.08~0.16 · 1.24초 0.35~0.50 · 3.3초 이후 1.0 (1−e^(−t/τ)) */
  BURN_RAMP_TAU: 2.3,
  /** v6.1 연소 드론 기수 계수 — 1기 0.4 · 2기 0.7 · 3기 1.0 (19050·52·54 1기 조합이 공식의 0.39배) */
  BURN_COUNT_1: 0.4,
  BURN_COUNT_2: 0.7,
  /** v6.1 무기 모드 연소 — 9판 대조로 재보정: K 0.25 · 지수 0.7 · 약화 추가 감쇠는 지수에 흡수(0) */
  BURN_K_W_V61: 0.25,
  BURN_EXP_V61: 0.7,
  /** v7.5 구사일생(치명상 회복) = 최대HP **30%** × (1 + (치료강화 − 치료약화)/100) — 공개 cat7 문구 "recovering {1} of the damage it took"(30%).
   *  19153 1,095,254 = 0.30×1,254,934×2.9055 · 19314 3,403 = 0.30×1,030,236×0.011. 구 0.571 은 0.30×치료배율 1.903 의 곱이었다. */
  CD_RATE_W: 0.3,
  /* ── v6.2 공개데이터(속성 총람 밖) 선반영 상수 ─────────────────── */
  /** 센티넬 액티브 피해 계수 — 피해 = K × atkBase × 공격력 배율 × 피감풀 × 5세트 × 센티넬 강/약 × (dam%/100)
   *  19050 헤비 갑옷(3110%) 20,674 · 19054 야만의 갑(750%) 6,614 · 19058 폭풍의 날개(1325%) 6,768 역산 ≈0.078
   *  (19068 갈퀴 발톱 42,109는 이 계수로는 −45% — 그 계정 센티넬 공격력이 따로 크거나 미지 요인) */
  SENT_ACT_K: 0.078,
  /** v6.2 연소 스택 모델 보정 배율 (스택 모델로 바꾸면서 재보정) */
  BURN_V62_K: 1.0,
  /** 기혼 주기 피해 계수 — 선령(290%/2초) 19050 3,070 · 19057 2,792 역산 ≈0.078 (PVP 배율 비적용) */
  SP_DMG_K: 0.078,
  /* ── v6.3 2층(실전 9판 로그) 보정 상수 ───────────────────────────
     센티넬 액티브·기혼 주기 피해는 CP^0.72(atkBase)가 아니라 CP^0.5 스케일이다.
     19050 헤비 갑옷 20,674(방패 후) · 19054 야만의 갑 6,614 · 19058 폭풍의 날개 6,768(방패 후) ·
     19068 갈퀴 발톱 42,109/33,354(아크 창) 네 발사가 같은 K로 ±9% 안에 든다.
     피해 = K × sqrt(CP/1e6) × atkMult × 피감풀 × 5세트 × 센티넬 강/약 × dam(배율; 1560% = 15.6) [× 창].
     PVP 배율(1+3·Δpvp%)은 센티넬 액티브에는 곱하지 않는다(19050 pvpF 0.5845 제외해야 19054·58과 한 K). */
  SENT_ATK_K: 450,
  /** v6.3 연소 채널 — 기준 연소율 = K × CP^0.332 × atkMult × (연소강화/연소약화)^0.44 × (1+리치) × 5세트.
   *  7판(19050·54·56·58·68·70A·70B) 스택-정상 틱 실측 회귀, 잔차 ±20%. 스택 수·가연성은 simulate의 burnFactor. */
  BURN_CP_K: 2360,
  BURN_CP_EXP: 0.332,
  BURN_EXP_V63: 0.44,
  /* ── v7.3 ─────────────────────────────────────────────── */
  /** 연소 도트 강화·약화 배율 — 공개 「드론 강화」 1+clamp(A−R,0,1)의 지수형: clamp((강화/약화)^EXP, 1, CAP) */
  BURN_ELEM_EXP: 0.8,
  BURN_ELEM_FLOOR: 1.0,
  BURN_ELEM_CAP: 2.0,
  /** 성사 「열에너지 난류」 연소 증가 스택 상한 (공개: stacking up to 5 times) */
  SEONGSA_BURN_MAX: 5,
  /** v7.5 방격 분모(기울기) — 공개 `pvp.html` `(1 + (physicAtk − physicDef) × pvp_param_p)` pvp_param_p 0.001 → 1000.
   *  v7.3 은 800 으로 낮추었으나(구 11판), 클린 5판 30발 1타 역산에서 800 은 로그SD 11.8% · 1000 은 5.2% ·
   *  최적 1100 4.0% — 공개 상수 1000 으로 복원한다(방격 차이가 큰 19310·19317 양방향 편차가 1000 에서 절반). */
  BREAK_DIV_W3: 1000,

  /* ── v5.1 (12/14 실측10 THE HUMØNGØUƧ) 극한 구간 보정 ──────────────
     상대가 물방 4,750(내 물격 2,987 → Δ −1,763)에 연소약화 521.03%(내 연소강화 366.73
     → Δ −154.3%p)를 들고 무기·드론·센티넬을 전부 비운 판. 27.0초 승리.
     ① 방격이 크게 마이너스일 때도 선형식이 0으로 붕괴하지 않도록 완만 하한을 함께 쓴다.
     ② 연소 약화가 강화를 100%p 넘게 앞서면 연소 도트·화염 드론이 급감한다.
     ③ 드론 쿨 ≥ 99 = 드론 없음, 무기 슬롯 비움 = 전투기 본체만. */
  /** 방격 완만 하한 1/(1+|Δ|/900) — 실측10 Δ−1,763 → 0.338 */
  BREAK_SOFT: 900,
  /** 연소 감쇠 시작점(%p/100) — 실측9 상대 −0.545는 감쇠 없음 */
  ELEM_KNEE: -1.0,
  /** 감쇠 기울기 — 실측10 −1.5 → ×0.198 (연소 1/8·드론 1/6) */
  ELEM_DROP: 3.24,
  /** 전투기 본체 발사 주기(초) — 실측10 19,746/발 · 27초에 10.4발 */
  FIGHTER_GAP: 2.6,
  /** 전투기 1발 = 기준화력 × 이 계수 (fighterDmg 미입력 시) */
  FIGHT_K: 0.339,
  /** 연소 드론 쿨 ≥ 99 → 드론 없음(장비 슬롯 빈 상태) */
  DRONE_OFF: 99,

  /* ── v7.0 공개 PvP 피해식 (pvp.html·data.js `pvp.constants`) ───────────
     pvp_ratio_all 0.75 · pvp_param_p 0.001(q 1000) · common_pvp_rate 0.025.
     쌍별 (1+공격−방어) 선형. 플레이어는 공중 적(`dmgInc_air`/`dmgRed_air`)이다. */
  PVP_RATIO_ALL: 0.75,
  /** 대공 쌍(1+대공피증−공중피감) 적용 토글 — 실측 대조로 결정 */
  AIR_PAIR_ON: 0,
  PVP_RATE: 0.025,
  /** 선형 쌍의 하한 — 0으로 붕괴하지 않게 */
  V7_MIN_F: 0.05,
  /** 공개 드론 공격력(drone_levels×drone_stars 합)의 드론 채널 시간계수(1/s).
   *  서버 측 드론 기본 발사주기·스킬 판정은 미공개 → 실전 10판으로 역산한 최소 상수.
   *  v7.1: 0.06 → 0.08 (채널 초당비율 MAE 56%→42%, 0.10 33%·0.12 29% 이나 총딜A MAE 는 0.08 이 최소 9.6%).
   *  v7.4: 0.08 → 0.10 — 원소 배율(v7.3) 반영 뒤에도 드론 채널이 전반적으로 −25~−34% 약했다.
   *        11판 스캔에서 0.10 이 드론 MAE 29.2→20.6%(통과 4개 클린 사이드 22.4→11.0%) · 승패 10/11 유지 ·
   *        종료 MAE 1.25→1.26s · 총딜A 5.5→6.1% · 총딜B 12.1→13.0% · 총치료A 15.6→4.4%. 0.12는 클린 4사이드
   *        MAE 3.6%까지 닫히지만 종료 MAE 1.53s·총딜A 7.2%로 악화(19050A +24% · 19057B +110%).
   *  droneAtkSum 척도 결합은 기각(10판 잔차와 무상관). */
  DRONE_PUB_K: 0.10,
  /** 드론 채널의 공격 척도 — 공개(pvp.html·ox) "총 무기 공격(메인+윙+미사일) 스케일"을 채택 */
  DRONE_USE_ATKAVG: 1,
  /** 센티넬 액티브 피해 계수(실측 잔차 보정) */
  SENT_DMG_K: 1.0,
} as const;

const AIR_PAIR_ON = CONST.AIR_PAIR_ON !== 0;

export type AtkType = "phys" | "energy";

export type SentinelKey = "arc" | "rage" | "storm" | "sky" | "other" | "none";

export interface SentinelDef {
  name: string;
  short: string;
  healBase: number;
  healUp: number;
  /** 고정 최종 피해 감소(툴팁 기준). 원본 엔진과 동일하게 profile() 계산에는 쓰지 않는다. */
  dr: number;
  dmgBoost: number;
  /** 센티넬 자체 스킬 딜 배율(천공의 기기). 0이면 자체 딜 없음 */
  skill: number;
  /** 상대 센티넬 치유 감소율(천공의 기기 4초 중 2초 −50% → 평균) */
  healCut: number;
}

/**
 * 공개 데이터(wfdb.json)에서 계산한 센티넬 실값 — 고른 센티넬의 액티브·패시브를 그대로 엔진에 넘긴다.
 * 값이 없으면 종전 `SENTINELS` 기본값을 쓴다(프리셋 12/12 보존).
 */
export interface SentinelMods {
  healBase?: number;
  healUp?: number;
  dmgBoost?: number;
  skill?: number;
  healCut?: number;
  dr?: number;
}

/** 센티넬 키 + 공식 실값 → 엔진 정의 */
export function sentinelDef(key: SentinelKey, mods?: SentinelMods | null): SentinelDef {
  const base = SENTINELS[key] || SENTINELS.other;
  if (!mods) return base;
  const out: SentinelDef = { ...base };
  (["healBase", "healUp", "dmgBoost", "skill", "healCut", "dr"] as const).forEach((k) => {
    const v = mods[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  });
  return out;
}

export const SENTINELS: Record<SentinelKey, SentinelDef> = {
  arc: { name: "아크 라이트", short: "아크", healBase: 1.0, healUp: 0, dr: 0.15, dmgBoost: 0, skill: 0, healCut: 0 },
  rage: { name: "격노의 살육", short: "격노", healBase: 1.29, healUp: 50, dr: 0, dmgBoost: 0, skill: 0, healCut: 0 },
  /* v6: 폴풍의 날개는 창(6초 주기·2.1초 ×0.908)으로 모델 — 구 dmgBoost 0.06 상시 가산은 제거 */
  storm: { name: "폭풍의 날개", short: "폭풍", healBase: 0, healUp: 0, dr: 0, dmgBoost: 0, skill: 0, healCut: 0 },
  sky: {
    name: "천공의 기기",
    short: "천공",
    healBase: 0,
    healUp: 0,
    dr: 0,
    dmgBoost: 0,
    skill: CONST.SKY_K,
    healCut: CONST.SKY_HEAL_CUT,
  },
  other: { name: "기타·미장착", short: "기타", healBase: 1.0, healUp: 0, dr: 0, dmgBoost: 0, skill: 0, healCut: 0 },
  none: { name: "센티넬 없음", short: "없음", healBase: 0, healUp: 0, dr: 0, dmgBoost: 0, skill: 0, healCut: 0 },
};

export interface CdSlot {
  label: string;
  p: number;
}

export const CD_SLOTS: CdSlot[] = [
  { label: "없음", p: 0 },
  { label: "초록7 6%", p: 6 },
  { label: "파랑4 7.5%", p: 7.5 },
  { label: "파랑5 8%", p: 8 },
  { label: "보라6 12%", p: 12 },
  { label: "보라7 14%", p: 14 },
  { label: "주황7 35%", p: 35 },
];

export type NumInput = number | string | null | undefined;

export interface RawSide {
  name?: string;
  cp?: NumInput;
  hp?: NumInput;
  atkType?: string;
  /** v6.4 슬롯별 공격 속성 — 없으면 `atkType`을 따른다(기존 입력 호환). 드론은 `fighterAtkType` 상속 */
  mainAtkType?: string;
  wingAtkType?: string;
  missileAtkType?: string;
  fighterAtkType?: string;
  physBreak?: NumInput;
  physDef?: NumInput;
  engBreak?: NumInput;
  engDef?: NumInput;
  acc?: NumInput;
  dodge?: NumInput;
  crit?: NumInput;
  critRes?: NumInput;
  critDmg?: NumInput;
  critDmgRes?: NumInput;
  dmgUp?: NumInput;
  /** 모든 적에 대한 데미지 증가 — 최종 피해 증가와 같은 분자 풀에 합산 */
  allDmgUp?: NumInput;
  /** 와랑(크리) 중첩 수 — 크리 배율 +0.105/중첩 */
  critStack?: NumInput;
  /** v6.1 특수속성 — 무기별 크리티컬률 / 무기별 크리티컬 저항(%) (전투속성과 별개 항으로 합산, 상한 80%) */
  mainCritRate?: NumInput;
  wingCritRate?: NumInput;
  missileCritRate?: NumInput;
  mainCritRes?: NumInput;
  wingCritRes?: NumInput;
  missileCritRes?: NumInput;
  /** 무기별 크리티컬 피해 / 크리티컬 피해 감소(%) */
  mainCritDmg?: NumInput;
  wingCritDmg?: NumInput;
  missileCritDmg?: NumInput;
  mainCritDmgRes?: NumInput;
  wingCritDmgRes?: NumInput;
  missileCritDmgRes?: NumInput;
  /** 공개 데이터에서 계산한 센티넬 실값 */
  sentinelMods?: SentinelMods | null;
  dmgRed?: NumInput;
  battleDr?: NumInput;
  pvpUp?: NumInput;
  pvpDown?: NumInput;
  allDmgDown?: NumInput;
  burnUp?: NumInput;
  burnDown?: NumInput;
  seongsa?: NumInput;
  droneCd?: NumInput;
  healUp?: NumInput;
  healDown?: NumInput;
  sentUp?: NumInput;
  sentDown?: NumInput;
  sentinel?: string;
  passive?: NumInput;
  cdSlots?: NumInput[];
  /* v5 무기·반사·실드 */
  mainAtk?: NumInput;
  wingAtk?: NumInput;
  missileAtk?: NumInput;
  mainDmgUp?: NumInput;
  wingDmgUp?: NumInput;
  missileDmgUp?: NumInput;
  mainAs?: NumInput;
  wingAs?: NumInput;
  missileAs?: NumInput;
  reflectUp?: NumInput;
  reflectPct?: NumInput;
  /** 반사 스킬·드론 보유(1) — v5.3 B5: 반사 강화 스탯만으로는 반사 딜이 생기지 않는다 */
  reflectSkill?: NumInput;
  /* v5.3 마안(Evil Eye) */
  /** 무기 크리티컬률 0(연소 치환) — 마안 장착 */
  critOff?: NumInput;
  /** 연소 데미지 증가 %(마안 스킬 값) */
  burnBoost?: NumInput;
  /** 크리 초과분 10%당 연소 치명타 %(마안 스킬 값) */
  burnCritPer10?: NumInput;
  shield?: NumInput;
  repair?: NumInput;
  arcDr?: NumInput;
  /* ── v6 (12/18 새 실전 7판) ─────────────────────────────
   * 아래 값은 모두 선택 입력 — 없으면 이전 프리셋과 같은 0/기본값으로 계산된다. */
  /** 5세트(Conqueror/Thor/Destroyer/Optimus/Megatron) — 최종 피해 ×1.30 별도 곱 */
  set5?: NumInput | boolean;
  /** 수령 비상 실드 발동 문턱(최대 HP 비율, 0~1) — 스킬 1급 0.30 · 2급 0.355. 기본 0.30 */
  shieldTrig?: NumInput;
  /** 광룡 방어 역장(%) — 수령 발동 후 `(1−shield/100)×(1−광룡/100)` 실드 배율에 함께 씀 */
  gwangryong?: NumInput;
  /** 독갈「오버로드」 전투 시작 크리티컬 피해 가산(%p) — 예 LV.4 = 24 */
  dokgal?: NumInput;
  /* ── v7.0 공개 피해식 입력 ─────────────────────────────
   * 대공 피증/공중 피감 — pvp.html: 플레이어는 "공중 적(aerial enemies)"이라 이 쌍이 PvP에 적용된다.
   * pubAllUp — 창의 "모든 적 대한 데미지 증가" 행(참고 행, 보통 0).
   * droneAtkSum — 공개 드론 표(drone_levels×drone_stars)에서 계산한 3기 공격 합. */
  airUp?: NumInput;
  pubAllUp?: NumInput;
  droneAtkSum?: NumInput;
  /** 센티넬 회복형 액티브 계수(%)·주기(초) — sentinelPick 이 있으면 draft 가 채운다 */
  sentHealDam?: NumInput;
  sentHealCd?: NumInput;
  /** 연소 드론 보유 수(0~3) — 성사 조건(3기)·연소 채널 발생 여부 */
  burnDrones?: NumInput;
  /** 반사(반격) 드론 보유 수(0~3) — 반사 층은 반사 드론의 액티브 발동마다 1씩 오른다 */
  reflectDrones?: NumInput;
  /** 공중 적에게 받는 데미지 감소(%) — 무기·전투기 방어 풀(1+Σ)에 합산 */
  airDown?: NumInput;
  /** 무기별 받는 데미지 감소(%) — 별도 곱 ×(1−x/100) */
  mainDmgDown?: NumInput;
  wingDmgDown?: NumInput;
  missileDmgDown?: NumInput;
  /** 용제「포화 사격」 — 적 HP 60% 이상일 때 모든 적 데미지 증가(%) */
  yongje?: NumInput;
  /** 오리온자리 액티브 — 자기 드론 전기 피해 +45% (0.2초 첫 스킬 후 상시) */
  orionUp?: NumInput;
  /** 용자리 감전 — 감전 층당 용자리 스킬 피해 +90% (최대 3층) */
  dracoShock?: NumInput;
  /** 독수리 '전기 폭상' — 드론 전기 크리티컬 피해 +50%p */
  aquilaCritDmg?: NumInput;
  /** 드론 크리 확률(0~1) — 기본값은 `DRONE_CRIT_P`(관측 4.2%) */
  droneCritP?: NumInput;
  /** 드론 채널에 방어 격파 계수를 걸지 — 1(기본) 적용 · 0 미적용 */
  droneBreak?: NumInput;
  /* v5.1 빈 슬롯 */
  fighterOnly?: NumInput;
  fighterDmg?: NumInput;
  fighterGap?: NumInput;
  /* v6.2 공개데이터(속성 총람 밖) 선반영 — 드론 액티브·센티넬 액티브·기혼 */
  /** 전기 드론 피해 증가 % 합 (독수리 25 + 키클롭스 15; 오리온은 orionUp) */
  elecUp?: NumInput;
  /** v7.3 드론 원소 패널값 — 전기 강화(viewElecUp) · 전기 약화(viewElecDown) · 반사 약화(viewReflectDown) */
  panelElecUp?: NumInput;
  elecDown?: NumInput;
  reflectDown?: NumInput;
  /** 전기 드론 보유 수(0~3) — 원소 강화·약화 평균용 */
  electricDrones?: NumInput;
  /** v7.3 성사 「열에너지 난류」 연소 데미지 증가 %/중첩 (스킬 Lv.3 = 35) */
  seongsaBoost?: NumInput;
  /** 드론 스킬 크리율 +%p (사냥꾼·닌자 10) */
  droneCritUp?: NumInput;
  /** 리치 — 모든 드론 연소 피해 +% (15) */
  lichBurnUp?: NumInput;
  /** 궁수자리 가연성 — 연소 데미지 +%/층 (25) */
  sagFlame?: NumInput;
  /** 거문고자리 — 연소층당 스킬 피해 +% (5) */
  lyraStack?: NumInput;
  /** 지옥견 — 연소층당 스킬 피해 +% (3.5) */
  cerbStack?: NumInput;
  /** 연소 드론의 적 반사층 해제 확률(0~1) */
  dispel?: NumInput;
  /** 공작자리 — 드론 반사 피해 +%/층 (30) */
  reflectUpDrone?: NumInput;
  /** 극락조자리 — 전투기 최대 HP +%/층 (5) */
  apusHp?: NumInput;
  /** 두루미자리 — 물리·에너지 방어 +점/층 (100) */
  grusDef?: NumInput;
  /** 유니콘 20 · 수비수 10 — 받는 물리 피해 −% */
  physShield?: NumInput;
  /** 메두사 20 · 기사 10 — 받는 에너지 피해 −% */
  engShield?: NumInput;
  /** 사절 — 드론 물리 방격 +100 */
  physBreakFlat?: NumInput;
  /** 척후 — 드론 에너지 방격 +100 */
  engBreakFlat?: NumInput;
  /** 센티넬 액티브 주기(초) — 공개 데이터 `cd` (0이면 기존 동작) */
  sentCd?: NumInput;
  /** 센티넬 액티브 1회 피해 %(예 15.6) */
  sentDam?: NumInput;
  /** 기혼 주기 피해 % (선령 290) */
  spDmg?: NumInput;
  /** 기혼 주기(초, 기본 2) */
  spDmgCd?: NumInput;
  /** 드론 탭 합계(표시) — 엔진 계산에는 쓰지 않고 화면·리포트용 */
  droneAtkTotal?: NumInput;
  droneHpTotal?: NumInput;
  /* ── v6.4 드론 패시브 전종(공개 데이터) — `dronePassivePatch`가 채운다 ──
   * 전역 최고 1개: cat5·18·19·6 / 드론별 평균: cat9~17 / 원소 전용: cat1~3 */
  /** cat5 「드론 데미지 향상」 — 장착 드론 전체 피해 +%(전역 최고값) */
  droneDmgBoost?: NumInput;
  /** cat9 「일반 공격 데미지 증가」 — 드론 일반 공격 피해 +%(3기 평균) */
  droneNormalPct?: NumInput;
  /** cat10 「물리 피해 증가」 — 전투기가 물리일 때 일반 공격 피해 +%(3기 평균) */
  dronePhysPct?: NumInput;
  /** cat11 「에너지 피해 증가」 — 전투기가 에너지일 때 일반 공격 피해 +%(3기 평균) */
  droneEngPct?: NumInput;
  /** cat17 「탄도 개량」 — 일반 공격 피해 +%(3기 평균) */
  droneTrajPct?: NumInput;
  /** cat18 「실험형 탄도 개량」 — 첫 5초 일반 공격 피해 +%(전역 최고값) */
  droneExpTrajPct?: NumInput;
  /** cat15 「빠른 재장전」 — 일반 공격 속도 +%(3기 평균) */
  droneReloadPct?: NumInput;
  /** cat19 「실험형 빠른 재장전」 — 5초 이후 일반 공격 속도 +%(전역 최고값) */
  droneExpReloadPct?: NumInput;
  /** cat14 「맹렬한 돌격」 — 일반 공격 크리티컬 피해 +%(3기 평균) */
  droneCritDmgPct?: NumInput;
  /** cat12 「정밀 타격」 — 일반 공격 명중률 +%(3기 평균) */
  dronePrecisionPct?: NumInput;
  /** cat6 「저항 강화」 — 적 드론에게 받는 피해 −%(전역 최고값) */
  droneResistPct?: NumInput;
  /** cat1 「스킬 강화」 — 전기 드론 스킬 피해 +% */
  droneSkillBoostPct?: NumInput;
  /** cat2 「반사 강화」 — 반사 드론 반사 피해 +% */
  droneReflectBoostPct?: NumInput;
  /** cat3 「연소 강화」 — 연소 드론 연소 피해 +% */
  droneBurnBoostPct?: NumInput;
  /** 극락조자리 최대 HP 초기 층(발동 전) — 19153 3층 · 19050 2층 */
  apusInit?: NumInput;
  /* ── v6.4 와황(13) 「오버히트」 ── */
  /** 1층당 크리티컬 피해 +%p (Lv.12 = 10.5) */
  toadPct?: NumInput;
  /** 발동 주기(초, 기본 2) */
  toadPeriod?: NumInput;
  /** 최대 층(기본 8) */
  toadMax?: NumInput;
}

export interface Side {
  name: string;
  cp: number;
  hp: number;
  atkType: AtkType;
  /* v6.4 슬롯별 속성 — 미입력 시 norm 이 atkType 으로 채운다 */
  mainAtkType: AtkType;
  wingAtkType: AtkType;
  missileAtkType: AtkType;
  fighterAtkType: AtkType;
  physBreak: number;
  physDef: number;
  engBreak: number;
  engDef: number;
  acc: number;
  dodge: number;
  crit: number;
  critRes: number;
  critDmg: number;
  critDmgRes: number;
  dmgUp: number;
  allDmgUp: number;
  critStack: number;
  mainCritRate: number;
  wingCritRate: number;
  missileCritRate: number;
  mainCritRes: number;
  wingCritRes: number;
  missileCritRes: number;
  mainCritDmg: number;
  wingCritDmg: number;
  missileCritDmg: number;
  mainCritDmgRes: number;
  wingCritDmgRes: number;
  missileCritDmgRes: number;
  sentinelMods: SentinelMods | null;
  dmgRed: number;
  battleDr: number;
  pvpUp: number;
  pvpDown: number;
  allDmgDown: number;
  burnUp: number;
  burnDown: number;
  seongsa: number;
  droneCd: number;
  healUp: number;
  healDown: number;
  sentUp: number;
  sentDown: number;
  sentinel: SentinelKey;
  passive: number;
  cdSlots: number[];
  cd: number;
  /* v5 무기·반사·실드 */
  mainAtk: number;
  wingAtk: number;
  missileAtk: number;
  mainDmgUp: number;
  wingDmgUp: number;
  missileDmgUp: number;
  mainAs: number;
  wingAs: number;
  missileAs: number;
  reflectUp: number;
  reflectPct: number;
  /** 반사 스킬·드론 보유(1) */
  reflectSkill: number;
  /** 마안 — 무기 크리 0 · 연소 데미지 +% · 크리 초과분 10%당 연소 치명타 +% */
  critOff: number;
  burnBoost: number;
  burnCritPer10: number;
  shield: number;
  repair: number;
  arcDr: number;
  /* v6 */
  set5: boolean;
  shieldTrig: number;
  gwangryong: number;
  dokgal: number;
  burnDrones: number;
  reflectDrones: number;
  airDown: number;
  mainDmgDown: number;
  wingDmgDown: number;
  missileDmgDown: number;
  yongje: number;
  orionUp: number;
  dracoShock: number;
  aquilaCritDmg: number;
  droneCritP: number;
  droneBreak: boolean;
  /* v5.1 빈 슬롯 */
  fighterOnly: boolean;
  fighterDmg: number;
  fighterGap: number;
  weapon: boolean;
  /* v6.2 공개데이터 선반영 */
  elecUp: number;
  /* v7.3 드론 원소 강화·약화(패널) + 성사 연소 증가 */
  panelElecUp: number;
  elecDown: number;
  reflectDown: number;
  electricDrones: number;
  seongsaBoost: number;
  droneCritUp: number;
  lichBurnUp: number;
  sagFlame: number;
  lyraStack: number;
  cerbStack: number;
  dispel: number;
  reflectUpDrone: number;
  apusHp: number;
  grusDef: number;
  physShield: number;
  engShield: number;
  physBreakFlat: number;
  engBreakFlat: number;
  /* v7.0 공개 피해식 입력 */
  airUp: number;
  pubAllUp: number;
  droneAtkSum: number;
  sentHealDam: number;
  sentHealCd: number;
  sentCd: number;
  sentDam: number;
  spDmg: number;
  spDmgCd: number;
  /* v6.4 드론 패시브·와황·극락조 초기층 */
  droneDmgBoost: number;
  droneNormalPct: number;
  dronePhysPct: number;
  droneEngPct: number;
  droneTrajPct: number;
  droneExpTrajPct: number;
  droneReloadPct: number;
  droneExpReloadPct: number;
  droneCritDmgPct: number;
  dronePrecisionPct: number;
  droneResistPct: number;
  droneSkillBoostPct: number;
  droneReflectBoostPct: number;
  droneBurnBoostPct: number;
  apusInit: number;
  toadPct: number;
  toadPeriod: number;
  toadMax: number;
}

export interface Profile {
  dps: number;
  dpsW: number;
  dpsD: number;
  dpsB: number;
  dpsS: number;
  hit: number;
  cc: number;
  cdb: number;
  critF: number;
  /** v6.1 무기별 크리 확률(전투속성 + 특수속성 무기별 크리률 − 상대 무기별 크리저항, 상한 80%) */
  ccMain: number;
  ccWing: number;
  ccMissile: number;
  critFMain: number;
  critFWing: number;
  critFMissile: number;
  /** 확정식 크리 1타 배율 — 기본/메인건/윙건/미사일 */
  critMult: number;
  critMultMain: number;
  critMultWing: number;
  critMultMissile: number;
  defF: number;
  pvpF: number;
  breakF: number;
  elemF: number;
  droneF: number;
  myBreak: number;
  foeDef: number;
  seongsaProb: number;
  /** v7.3 성사 「열에너지 난류」 연소 데미지 증가 %/중첩 (스킬 Lv.3 = 35) */
  seongsaBoost: number;
  droneCd: number;
  healUpEff: number;
  healBaseMult: number;
  sentNet: number;
  healMult: number;
  healCut: number;
  passiveMult: number;
  healBaseScale: number;
  sentinelPer40: number;
  passivePer40: number;
  healRate: number;
  cdHeal: number;
  /* v5 무기 모드 */
  weapon: boolean;
  wRate: number;
  wRate3: number;
  shotMain: number;
  shotWing: number;
  shotMissile: number;
  defW: number;
  breakW: number;
  droneW: number;
  burnW: number;
  refPct: number;
  arcS: number;
  healRateW: number;
  /* v5.3 마안·연소 감쇠 */
  /** 크리 초과분에서 나온 연소 치명타율(%). 마안 미장착이면 0 */
  burnCritPct: number;
  /** 상대 연소약화 절대수준 감쇠(×0.16~1.00) */
  burnDamp: number;
  /* v6 */
  /** 5세트 최종 피해 배율(1 또는 1.30) */
  set5F: number;
  /** 드론 채널 방어 풀(공중 피감 제외) */
  defD: number;
  /** 가중치 풀(1 + (최피증+모든적피증+sent.dmgBoost)/100) — 용제 조건부 가산의 분모 */
  atkMultBase: number;
  isArc: boolean;
  isStorm: boolean;
  yongje: number;
  orionUp: number;
  dracoShock: number;
  /** 드론 크리 기대 계수 — 1 + droneCritP × (드론 크리 배율 − 1) */
  droneCritF: number;
  /** 수령 실드 표기 % — v6.1 분모 풀 항(s = shield × WIN_POOL_K) */
  shieldPct: number;
  /* v6.2 공개데이터 선반영 */
  /** 연소 드론 수(0~3) — 연소층 스택 계산용 */
  burnDrones: number;
  /** 전기 드론 피해 증가 합(오리온 + 독수리 + 키클롭스) */
  elecAll: number;
  lichBurnUp: number;
  sagFlame: number;
  lyraStack: number;
  cerbStack: number;
  dispel: number;
  reflectUpDrone: number;
  apusHp: number;
  sentCd: number;
  sentDam: number;
  spDmg: number;
  spDmgCd: number;
  /** CP 기준 기준화력(공격 척도) — 센티넬·기혼 주기 피해의 기준 */
  atkBase: number;
  /** v6.3 센티넬·기혼 주기 피해의 기준 공격력 = SENT_ATK_K × sqrt(CP/1e6) (CP^0.5 스케일) */
  sentBase: number;
  /* v7.0 공개 피해식 */
  sentPubBase: number;
  envW: number;
  fFinalW: number;
  sentAddF: number;
  healAddF: number;
  doomStack: number;
  healCdW: number;
  /* 드론 전용 방격 배율(사절·척후 평탄 가산 포함) */
  breakWD: number;
  /** v6.4 슬롯별 방격 배율 — 메인/윙/미사일 각자의 속성으로 계산 */
  breakWMain: number;
  breakWWing: number;
  breakWMissile: number;
  breakWFighter: number;
  /** v6.4 드론 채널 패시브 종합 배율(5초 이후 정상상태) · 첫 5초 배율 · 스킬 비중(실효) */
  dronePassF: number;
  droneEarlyF: number;
  droneSkillShareEff: number;
  /** v6.4 드론 실효 크리 확률(약점 정위 평균) · 크리 배율 */
  droneCritP: number;
  droneCritM: number;
  /** v6.4 와황 — 층당 크리 배율 가산(0.105) · 주기 · 최대층 */
  toadStep: number;
  toadPeriod: number;
  toadMax: number;
  toadActive: boolean;
  /** 상대 두루미자리 방어 +%/층 — simulate 에서 틱마다 방격에 반영 */
  foeGrusDef: number;
  /** 드론 반사 피해 배율(공작자리) */
  refUpF: number;
  /** v6.1 4.0초 주기 센티넬 치유 이벤트 1회 크기 */
  healEventW: number;
  /** v6.1 무당벌레 비상 리페어 치료배율 — 1 + (치유강화 − 상대 치유약화)/100 (센티넬 +치유강화 제외) */
  healBaseMultW: number;
  /** 구 v6 실드 배율(참고용, 엔진 계산에는 쓰지 않음) */
  shieldMult: number;
  /* v5.1 빈 슬롯 */
  fighterOnly: boolean;
  shotFight: number;
  fighterRate: number;
  elemDamp: number;
}

/** 채널별 누적 피해 */
export interface ChannelDeal {
  w: number;
  d: number;
  b: number;
  s: number;
  r: number;
}

export interface SeriesPoint {
  t: number;
  a: number;
  b: number;
}

export interface BranchDef {
  id: string;
  label: string;
  a: boolean;
  b: boolean;
}

export interface SimResult {
  winner: "A" | "B";
  deadA: number | null;
  deadB: number | null;
  dealA: number;
  dealB: number;
  healA: number;
  healB: number;
  chA: ChannelDeal;
  chB: ChannelDeal;
  endA: number;
  endB: number;
  series: SeriesPoint[];
  pa: Profile;
  pb: Profile;
  shieldAtA?: number | null;
  shieldAtB?: number | null;
}

export interface BranchResult extends SimResult {
  id: string;
  label: string;
  p: number;
  win: boolean;
  killTime: number | null;
  reachable: boolean;
}

export interface Matchup {
  A: Side;
  B: Side;
  pa: Profile;
  pb: Profile;
  branches: BranchResult[];
  winRate: number;
  ceiling: number;
  needDps: number;
  dpsGap: number;
  base: BranchResult;
  valid: boolean;
}

export interface WhatIfDef {
  id: string;
  tag: string;
  title: string;
  why: string;
  apply: (a: Side, b: Side) => void;
}

export interface WhatIfRow {
  id: string;
  tag: string;
  title: string;
  why: string;
  winRate: number;
  delta: number;
  margin: number;
  killA: number | null;
  m: Matchup;
  ceilingHit: boolean;
}

export interface WhatIfResult {
  rows: WhatIfRow[];
  base: number;
  oppCd: number;
}

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function num(v: unknown, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

export function cdProb(slots: NumInput[] | undefined): number {
  let miss = 1;
  let any = false;
  (slots || []).forEach((p) => {
    const v = clamp(num(p, 0) / 100, 0, 1);
    if (v > 0) {
      miss *= 1 - v;
      any = true;
    }
  });
  return any ? 1 - miss : 0;
}

/** 원시 입력 → 정규화된 한쪽 진영 */
export function norm(raw: RawSide | null | undefined): Side {
  const r: RawSide = raw || {};
  const key = r.sentinel as SentinelKey | undefined;
  const burnDrones = clamp(Math.round(num(r.burnDrones, 0)), 0, 3);
  const reflectDrones = clamp(Math.round(num(r.reflectDrones, 0)), 0, 3);
  const baseType: AtkType = r.atkType === "energy" ? "energy" : "phys";
  const sideType = (v: unknown): AtkType => (v === "energy" ? "energy" : v === "phys" ? "phys" : baseType);
  return {
    name: r.name || "",
    cp: Math.max(0, num(r.cp, 0)),
    hp: Math.max(1, num(r.hp, 1)),
    atkType: baseType,
    mainAtkType: sideType(r.mainAtkType),
    wingAtkType: sideType(r.wingAtkType),
    missileAtkType: sideType(r.missileAtkType),
    fighterAtkType: sideType(r.fighterAtkType),
    physBreak: num(r.physBreak, CONST.DEF_BASE),
    physDef: num(r.physDef, CONST.DEF_BASE),
    engBreak: num(r.engBreak, CONST.DEF_BASE),
    engDef: num(r.engDef, CONST.DEF_BASE),
    acc: num(r.acc, 0),
    dodge: num(r.dodge, 0),
    crit: num(r.crit, 0),
    critRes: num(r.critRes, 0),
    critDmg: num(r.critDmg, 0),
    critDmgRes: num(r.critDmgRes, 0),
    dmgUp: num(r.dmgUp, 0),
    allDmgUp: num(r.allDmgUp, 0),
    critStack: clamp(num(r.critStack, 0), 0, 10),
    mainCritRate: num(r.mainCritRate, 0),
    wingCritRate: num(r.wingCritRate, 0),
    missileCritRate: num(r.missileCritRate, 0),
    mainCritRes: num(r.mainCritRes, 0),
    wingCritRes: num(r.wingCritRes, 0),
    missileCritRes: num(r.missileCritRes, 0),
    mainCritDmg: num(r.mainCritDmg, 0),
    wingCritDmg: num(r.wingCritDmg, 0),
    missileCritDmg: num(r.missileCritDmg, 0),
    mainCritDmgRes: num(r.mainCritDmgRes, 0),
    wingCritDmgRes: num(r.wingCritDmgRes, 0),
    missileCritDmgRes: num(r.missileCritDmgRes, 0),
    sentinelMods: r.sentinelMods && typeof r.sentinelMods === "object" ? r.sentinelMods : null,
    dmgRed: num(r.dmgRed, 0),
    battleDr: num(r.battleDr, 0),
    pvpUp: num(r.pvpUp, 0),
    pvpDown: num(r.pvpDown, 0),
    allDmgDown: num(r.allDmgDown, 0),
    burnUp: num(r.burnUp, 100),
    burnDown: num(r.burnDown, 100),
    /* v6 ④: 성사는 연소 드론 3기 조건 — 미충족이면 발동 0 */
    seongsa: num(r.seongsa, 0) > 0 && burnDrones >= 3 ? 1 : 0,
    droneCd: Math.max(1.0, num(r.droneCd, 3.0)),
    healUp: num(r.healUp, 0),
    healDown: num(r.healDown, 0),
    sentUp: num(r.sentUp, 0),
    sentDown: num(r.sentDown, 0),
    sentinel: key && SENTINELS[key] ? key : "other",
    passive: num(r.passive, CONST.DEFAULT_PASSIVE),
    /* v5 무기·반사·실드 입력 */
    mainAtk: Math.max(0, num(r.mainAtk, 0)),
    wingAtk: Math.max(0, num(r.wingAtk, 0)),
    missileAtk: Math.max(0, num(r.missileAtk, 0)),
    mainDmgUp: num(r.mainDmgUp, 0),
    wingDmgUp: num(r.wingDmgUp, 0),
    missileDmgUp: num(r.missileDmgUp, 0),
    mainAs: num(r.mainAs, 0),
    wingAs: num(r.wingAs, 0),
    missileAs: num(r.missileAs, 0),
    reflectUp: num(r.reflectUp, 0),
    reflectPct: r.reflectPct === undefined || r.reflectPct === null ? -1 : num(r.reflectPct, -1),
    reflectSkill: num(r.reflectSkill, 0) > 0 ? 1 : 0,
    critOff: num(r.critOff, 0) > 0 ? 1 : 0,
    burnBoost: num(r.burnBoost, 0),
    burnCritPer10: num(r.burnCritPer10, 0),
    shield: clamp(num(r.shield, 0), 0, 90),
    repair: clamp(num(r.repair, 0), 0, 90),
    arcDr: num(r.arcDr, CONST.ARC_DR_DEF),
    /* v6 */
    set5: r.set5 === true || num(r.set5, 0) > 0,
    shieldTrig: clamp(num(r.shieldTrig, CONST.SHIELD_TRIG), 0.01, 0.99),
    gwangryong: clamp(num(r.gwangryong, 0), 0, 90),
    dokgal: num(r.dokgal, 0),
    burnDrones,
    reflectDrones,
    airDown: clamp(num(r.airDown, 0), 0, 300),
    mainDmgDown: clamp(num(r.mainDmgDown, 0), 0, 90),
    wingDmgDown: clamp(num(r.wingDmgDown, 0), 0, 90),
    missileDmgDown: clamp(num(r.missileDmgDown, 0), 0, 90),
    yongje: Math.max(0, num(r.yongje, 0)),
    orionUp: Math.max(0, num(r.orionUp, 0)),
    dracoShock: Math.max(0, num(r.dracoShock, 0)),
    aquilaCritDmg: Math.max(0, num(r.aquilaCritDmg, 0)),
    /* v6.4: `droneCritP`는 약점 정위(일반 공격 크리, 0~1)만 — 사냥꾼·닌자는 `droneCritUp`과 별도로 더한다 */
    droneCritP: clamp(num(r.droneCritP, CONST.DRONE_CRIT_P), 0, 1),
    droneBreak: r.droneBreak === undefined || r.droneBreak === null ? true : num(r.droneBreak, 1) > 0,
    fighterOnly: num(r.fighterOnly, 0) > 0,
    fighterDmg: Math.max(0, num(r.fighterDmg, 0)),
    fighterGap: Math.max(0.5, num(r.fighterGap, CONST.FIGHTER_GAP)),
    /* v6.2 공개데이터 선반영 */
    elecUp: Math.max(0, num(r.elecUp, 0)),
    panelElecUp: Math.max(0, num(r.panelElecUp, 0)),
    elecDown: Math.max(0, num(r.elecDown, 0)),
    reflectDown: Math.max(0, num(r.reflectDown, 0)),
    electricDrones: clamp(Math.round(num(r.electricDrones, 0)), 0, 3),
    seongsaBoost: Math.max(0, num(r.seongsaBoost, 0)),
    droneCritUp: Math.max(0, num(r.droneCritUp, 0)),
    lichBurnUp: Math.max(0, num(r.lichBurnUp, 0)),
    sagFlame: Math.max(0, num(r.sagFlame, 0)),
    lyraStack: Math.max(0, num(r.lyraStack, 0)),
    cerbStack: Math.max(0, num(r.cerbStack, 0)),
    dispel: clamp(num(r.dispel, 0), 0, 1),
    reflectUpDrone: Math.max(0, num(r.reflectUpDrone, 0)),
    apusHp: Math.max(0, num(r.apusHp, 0)),
    grusDef: Math.max(0, num(r.grusDef, 0)),
    physShield: clamp(num(r.physShield, 0), 0, 90),
    engShield: clamp(num(r.engShield, 0), 0, 90),
    physBreakFlat: Math.max(0, num(r.physBreakFlat, 0)),
    engBreakFlat: Math.max(0, num(r.engBreakFlat, 0)),
    sentCd: Math.max(0, num(r.sentCd, 0)),
    sentDam: Math.max(0, num(r.sentDam, 0)),
    /* v7.0 공개 피해식 입력 */
    airUp: Math.max(0, num(r.airUp, 0)),
    pubAllUp: Math.max(0, num(r.pubAllUp, 0)),
    droneAtkSum: Math.max(0, num(r.droneAtkSum, 0)),
    sentHealDam: Math.max(0, num(r.sentHealDam, 0)),
    sentHealCd: Math.max(0, num(r.sentHealCd, 0)),
    spDmg: Math.max(0, num(r.spDmg, 0)),
    spDmgCd: Math.max(0.5, num(r.spDmgCd, 2)),
    /* v6.4 드론 패시브 · 와황 · 극락조 초기층 */
    droneDmgBoost: Math.max(0, num(r.droneDmgBoost, 0)),
    droneNormalPct: Math.max(0, num(r.droneNormalPct, 0)),
    dronePhysPct: Math.max(0, num(r.dronePhysPct, 0)),
    droneEngPct: Math.max(0, num(r.droneEngPct, 0)),
    droneTrajPct: Math.max(0, num(r.droneTrajPct, 0)),
    droneExpTrajPct: Math.max(0, num(r.droneExpTrajPct, 0)),
    droneReloadPct: Math.max(0, num(r.droneReloadPct, 0)),
    droneExpReloadPct: Math.max(0, num(r.droneExpReloadPct, 0)),
    droneCritDmgPct: Math.max(0, num(r.droneCritDmgPct, 0)),
    dronePrecisionPct: Math.max(0, num(r.dronePrecisionPct, 0)),
    droneResistPct: clamp(num(r.droneResistPct, 0), 0, 90),
    droneSkillBoostPct: Math.max(0, num(r.droneSkillBoostPct, 0)),
    droneReflectBoostPct: Math.max(0, num(r.droneReflectBoostPct, 0)),
    droneBurnBoostPct: Math.max(0, num(r.droneBurnBoostPct, 0)),
    apusInit: clamp(Math.round(num(r.apusInit, 0)), 0, CONST.APUS_HP_MAX),
    toadPct: Math.max(0, num(r.toadPct, 0)),
    toadPeriod: Math.max(0.5, num(r.toadPeriod, CONST.TOAD_PERIOD)),
    toadMax: clamp(Math.round(num(r.toadMax, CONST.TOAD_MAX)), 0, 20),
    weapon:
      num(r.mainAtk, 0) + num(r.wingAtk, 0) + num(r.missileAtk, 0) > 0 || num(r.fighterOnly, 0) > 0,
    cdSlots: (r.cdSlots || []).slice() as number[],
    cd: clamp(cdProb(r.cdSlots), 0, 0.95),
  };
}

export function cloneSide(s: Side): Side {
  return { ...s, cdSlots: (s.cdSlots || []).slice() };
}

/** 상대별 실효 프로필 */
export function profile(me: Side, foe: Side): Profile {
  const sent = sentinelDef(me.sentinel, me.sentinelMods);
  const foeSent = sentinelDef(foe.sentinel, foe.sentinelMods);
  const healUpEff = me.healUp + sent.healUp;
  /* 최종 피감 + 전투 피감버프 + 모든 적 피해 감소(12/13 신규)를 한 풀로 */
  const foeDefTotal = foe.dmgRed + num(foe.battleDr, 0) + num(foe.allDmgDown, 0);
  const defF = 1 / (1 + Math.max(-0.5, (foeDefTotal - me.dmgUp) / 100));
  /* 명중 판정: 실측(28발 중 1발 놓침)처럼 회피의 영향이 훨씬 완만하다 */
  const hit = clamp(1 + (CONST.HIT_W * (me.acc - foe.dodge)) / 100, 0.2, 1.0);
  /* v6.1: PvP 크리티컬률 상한 80%(전투 속성 툴팁). 전투속성 = (내 크리티컬률 − 상대 크리티컬 저항)/100,
     특수속성은 별개 항 = (무기별 크리티컬률 − 상대 무기별 크리티컬 저항)/100 → 합산 후 80% 캡.
     19058 상대: 전투속성 (53.80−61.80)/100=−8%인데도 무기별 크리률 25.2·24.0으로 3/19 크리.
     19070 나: 104.2+38.4−23 → 80% 캡(실측 43/64=67.2%). 9판 282발 기대 102.4 vs 실측 101. */
  const ccBaseRaw = CONST.CRIT_BASE + (me.crit - foe.critRes) / 100;
  const ccSum = clamp(ccBaseRaw, 0, CONST.CRIT_CAP);
  const ccW = (rate: number, res: number) =>
    clamp(ccBaseRaw + (num(rate, 0) - num(res, 0)) / 100, 0, CONST.CRIT_CAP);
  const critOff = num(me.critOff, 0) > 0;
  const cc = critOff ? 0 : ccSum;
  const ccMain = critOff ? 0 : ccW(me.mainCritRate, foe.mainCritRes);
  const ccWing = critOff ? 0 : ccW(me.wingCritRate, foe.wingCritRes);
  const ccMissile = critOff ? 0 : ccW(me.missileCritRate, foe.missileCritRes);
  /* 2026-12-16 확정 크리 배율: (크리티컬 피해 + 무기별 크리 데미지 − 상대 크리티컬 피해 감소
     − 상대 무기별 크리 데미지 감소)/100 + 0.105 × 와랑중첩. 실측 2.571+0.105n = 2.676(n=1) 오차 0.00%.
     무기별·중첩 항이 없으면 예전 `(크리피해−크리피해감소)/100`과 같은 값이다(프리셋 보존). */
  const critStackBoost = CONST.CRIT_STACK * num(me.critStack, 0);
  /* v6 ③ 독갈「오버로드」 — 전투 시작 크리티컬 피해 +%p 가산(예 LV.4 +24%p). 19056/19059 7,603/3,193 = 2.381 */
  const dokgalBoost = num(me.dokgal, 0) / 100;
  const cdbBase = (me.critDmg - foe.critDmgRes) / 100 + dokgalBoost;
  const cdb = clamp(cdbBase + critStackBoost, 0, 3.0);
  const critF = 1 + cc * Math.max(0, cdb - 1);
  const critMultRaw = (wDmg: number, wRes: number) => clamp(cdbBase + (wDmg - wRes) / 100 + critStackBoost, 0, 3.0);
  const critMultMain = critMultRaw(me.mainCritDmg, foe.mainCritDmgRes);
  const critMultWing = critMultRaw(me.wingCritDmg, foe.wingCritDmgRes);
  const critMultMissile = critMultRaw(me.missileCritDmg, foe.missileCritDmgRes);
  const critFMain = 1 + ccMain * Math.max(0, critMultMain - 1);
  const critFWing = 1 + ccWing * Math.max(0, critMultWing - 1);
  const critFMissile = 1 + ccMissile * Math.max(0, critMultMissile - 1);
  const elemDiff = clamp((num(me.burnUp, 100) - num(foe.burnDown, 100)) / 100, -1.5, 3.0);
  /* v5.1 연소 감쇠 — 약화가 강화를 100%p 넘게 앞서면 급감(실측10 −154.3%p → ×0.198).
     v5.3부터 무기 모드 연소(burnW)는 burnDamp를 쓰고, 이 값은 레거시 경로(dpsB)와
     드론 채널(droneW·dpsD)에 남는다(실측10 드론 ×0.198 근거). */
  const elemDamp = elemDiff >= CONST.ELEM_KNEE ? 1 : Math.exp(CONST.ELEM_DROP * (elemDiff - CONST.ELEM_KNEE));
  /* v5.3 B3c: 연소 감쇠는 상대 연소약화 **절대수준** 기준 — 118% 위부터 지수로 깎인다(elemDamp 폐기).
     실측10 521% ×0.162 · 실측9 130% ×0.947 · 18925/18927 248.6% ×0.558. */
  const burnDamp = Math.exp(-CONST.BURN_DN_K * Math.max(0, num(foe.burnDown, 100) - CONST.BURN_DN_KNEE));
  /* 마안: 연소 데미지 +스킬% × 크리 초과분 10%당 연소 치명타 +스킬%(배율 3.0) */
  const burnCritPct = (Math.max(0, me.crit - foe.critRes) / 10) * num(me.burnCritPer10, 0);
  const burnMag = (1 + num(me.burnBoost, 0) / 100) * (1 + (burnCritPct / 100) * (CONST.BURN_CRIT_M - 1));
  const elemF = 1 + 0.25 * Math.max(-0.2, elemDiff - 1.0);
  const seongsaProb =
    num(me.seongsa, 0) > 0 ? clamp((num(me.burnUp, 100) - num(foe.burnDown, 100)) / 100, 0, 1.0) : 0;
  const seongsaBoost = num(me.seongsaBoost, 0);
  /* v7.3 드론 원소 강화·약화 — 공개 engine.html 「드론 강화」 배율 = 1 + clamp(A − R, 0, 1).
     드론 3기를 원소별로(Burning: burnUp↔burnDown · Electric: panelElecUp↔elecDown · Reflect: reflectUp↔reflectDown)
     계산해 기수 가중평균한다. 패널값이 없는 옛 입력은 0끼리 맞대어 배율 1.0(변화 없음). */
  const elemUpDown = (up: number, down: number) => clamp((up - down) / 100, 0, 1);
  const droneElemF = (() => {
    const nB = clamp(Math.round(num(me.burnDrones, 0)), 0, 3);
    const nE = clamp(Math.round(num(me.electricDrones, 0)), 0, 3);
    const nR = clamp(Math.round(num(me.reflectDrones, 0)), 0, 3);
    const nT = nB + nE + nR;
    if (nT <= 0) return 1;
    const fB = 1 + elemUpDown(num(me.burnUp, 100), num(foe.burnDown, 100));
    const fE = 1 + elemUpDown(num(me.panelElecUp, 0), num(foe.elecDown, 0));
    const fR = 1 + elemUpDown(num(me.reflectUp, 0), num(foe.reflectDown, 0));
    return (nB * fB + nE * fE + nR * fR) / nT;
  })();
  const droneCd = Math.max(1.0, num(me.droneCd, 3.0));
  const atkBase = CONST.K_ATK * Math.pow(me.cp / 1e6, CONST.ATK_EXP);
  /* PVP 전용 상성: 내 PVP 데미지 − 상대 PVP 피해 감소. 일반 피증/피감과 별개로 최종 피해에 곱해진다 */
  const pvpF = clamp(1 + (CONST.PVP_W * (num(me.pvpUp, 0) - num(foe.pvpDown, 0))) / 100, 0.2, 3.0);
  /* 방어 격파(v4/v6.4): 슬롯별 공격 속성으로 각각 계산 — 메인건·윙건·미사일은 각자 속성,
     전투기·드론은 fighterAtkType(드론은 전투기 속성을 상속 — `notice_drone_atk_type`).
     속성 미입력 시 norm 이 atkType 으로 채우므로 기존 동작과 같다. */
  const breakOf = (t: AtkType, flat = 0) => {
    const b = t === "energy" ? num(me.engBreak, CONST.DEF_BASE) : num(me.physBreak, CONST.DEF_BASE);
    const d = t === "energy" ? num(foe.engDef, CONST.DEF_BASE) : num(foe.physDef, CONST.DEF_BASE);
    return clamp(1 + (b + flat - d) / CONST.BREAK_DIV_W3, CONST.BREAK_LO_W, CONST.BREAK_HI_W);
  };
  const myBreak = me.atkType === "energy" ? num(me.engBreak, CONST.DEF_BASE) : num(me.physBreak, CONST.DEF_BASE);
  const foeDef = me.atkType === "energy" ? num(foe.engDef, CONST.DEF_BASE) : num(foe.physDef, CONST.DEF_BASE);
  const breakF = clamp(1 + (myBreak - foeDef) / CONST.BREAK_DIV, CONST.BREAK_LO, CONST.BREAK_HI);
  const breakW = clamp(1 + (myBreak - foeDef) / CONST.BREAK_DIV_W3, CONST.BREAK_LO_W, CONST.BREAK_HI_W);
  const breakWMain = breakOf(me.mainAtkType);
  const breakWWing = breakOf(me.wingAtkType);
  const breakWMissile = breakOf(me.missileAtkType);
  const breakWFighter = breakOf(me.fighterAtkType);
  /* v6.2 사절·척후: 드론 자기 방격 +100 — 드론 채널에만 평탄 가산(전투기 속성 기준) */
  const breakWD = breakOf(
    me.fighterAtkType,
    me.fighterAtkType === "energy" ? num(me.engBreakFlat, 0) : num(me.physBreakFlat, 0),
  );
  /* 드론 채널: 쿨이 빠를수록(성사 1.9초) 더 자주 굴러간다 */
  /* v6.4: 빈 슬롯(fighterOnly)은 드론도 없는 것으로 본다(구 프리셋 real10의 유령 드론 방지) */
  const droneOff = droneCd >= CONST.DRONE_OFF || !!me.fighterOnly;
  const droneF = droneOff ? 0 : clamp(CONST.DRONE_REF / droneCd, 0.5, 2.5);

  /* 2026-12-16: 모든 적에 대한 데미지 증가(적영 등 기혼)는 최종 피해 증가와 **같은 분자 풀**에 합산한다. */
  const atkMult = 1 + (me.dmgUp + num(me.allDmgUp, 0)) / 100 + (sent.dmgBoost || 0);
  /* v6 ① 5세트 — 최종 피해 ×1.30 별도 곱(0.00초~종료 상시) */
  const set5F = me.set5 ? CONST.SET5_MULT : 1;
  /* ── v7.0 공개 PvP 피해식 (pvp.html·data.js `pvp.constants`) ──
     최종쌍 1+최종피해증가−최종피해감소 · 전체쌍 1+모든적피증−모든적피감 ·
     공중쌍 1+대공피증−공중피감(플레이어=공중 적) · PVP쌍 1+PVP데미지−PVP피해감소 ·
     pvp_ratio_all 0.75 · 광룡/수령 전투 피감버프는 별도 곱 ×(1−bd/100) · 5세트 ×1.30. */
  const atkAvg = (me.mainAtk + me.wingAtk + me.missileAtk) / 3;
  const fFinalW = Math.max(CONST.V7_MIN_F, 1 + (num(me.dmgUp, 0) - num(foe.dmgRed, 0)) / 100);
  const fTotalW = Math.max(CONST.V7_MIN_F, 1 + (num(me.allDmgUp, 0) + num(me.pubAllUp, 0) - num(foe.allDmgDown, 0)) / 100);
  const fAirW = AIR_PAIR_ON ? Math.max(CONST.V7_MIN_F, 1 + (num(me.airUp, 0) - num(foe.airDown, 0)) / 100) : 1;
  const fPvpW = Math.max(CONST.V7_MIN_F, 1 + (num(me.pvpUp, 0) - num(foe.pvpDown, 0)) / 100);
  /* v7.5: 광룡 「방어 역장」(battleDr)은 **방어자 자신이 받는 피해**를 줄인다 — v7.0~v7.4 은 `me.battleDr`(공격자 자신)
     을 envW 에 곱하는 반대 편이었다. 클린 5판 1타 30발에서 방어자 기준으로 바로잡으면 D=1000 로그잔차 SD 6.6→5.0%. */
  const bdW = Math.max(CONST.V7_MIN_F, 1 - num(foe.battleDr, 0) / 100);
  const envW = fFinalW * fTotalW * fAirW * fPvpW * CONST.PVP_RATIO_ALL * bdW * set5F;
  const sentAddF = Math.max(0, 1 + (me.sentUp - num(foe.sentDown, 0)) / 100);
  const healAddF = Math.max(0, 1 + (me.healUp - foe.healDown) / 100);
  const core = atkBase * atkMult * defF * pvpF;
  /* 무기: 방어 격파·명중·크리가 모두 걸린다. 드론: 명중·크리만(v6.4 elemDamp 제거). */
  const dpsW = core * CONST.CH_W * breakF * hit * critF * set5F;
  const dpsD = core * CONST.CH_D * droneF * hit * critF * set5F;
  /* 연소 도트: 판정(명명·크리) 없음. 연소 강화·약화만 탄다. v6: 연소 드론 보유 시에만 */
  const dpsB = me.burnDrones > 0 ? core * CONST.CH_B * elemF * elemDamp * set5F : 0;
  /* 센티넬 자체 스킬딜(천공의 기기 같은 공격형): 방어 격파·크리 없이 최종피감·PVP만 탄다 */
  const dpsS = atkBase * atkMult * defF * pvpF * (sent.skill || 0) * set5F;
  const dps = dpsW + dpsD + dpsB + dpsS;

  /* v6.2 유니콘·메두사·수비수·기사: 상대 공격 유형에 맞는 실드 — 받는 피해 −% */
  const defPool = 1 / (1 + Math.max(-0.5, (num(foe.dmgRed, 0) + num(foe.battleDr, 0) + num(foe.allDmgDown, 0)) / 100));
  /* v7.1: 창(아크·수령) 배율의 분모는 공개 v7 식에서 대공(airDown)을 쓰지 않으므로
     여기서도 airDown 을 뺀다. v7.0 은 airDown(105~110%)을 넣어 defW≈0.33 이 되어 창 배율이
     0.86/0.72/0.65 로 너무 약했다 — 실측 19070 ×0.7751/0.5963/0.5085 · 19153 ×0.792/0.62/0.533.
     airDown 제외 시 0.795/0.624/0.537 · 0.801/0.633/0.547 로 2~5% 내(19153 A→B 실드만 −9%). */
  const defWBase = defPool;
  const shieldOf = (t: AtkType) => 1 - clamp(t === "phys" ? num(foe.physShield, 0) : num(foe.engShield, 0), 0, 90) / 100;
  const defW = defWBase * shieldOf(me.atkType);
  const defWMain = defWBase * shieldOf(me.mainAtkType);
  const defWWing = defWBase * shieldOf(me.wingAtkType);
  const defWMissile = defWBase * shieldOf(me.missileAtkType);
  const defWFighter = defWBase * shieldOf(me.fighterAtkType);
  /* v6.4 드론은 전투기 속성 상속 + 상대 「드론에 받는 데미지 감소」(cat6) */
  const defD = defPool * shieldOf(me.fighterAtkType) * (1 - clamp(num(foe.droneResistPct, 0), 0, 90) / 100);
  /* v6.2: 두루미자리 방어 +100/점×3 → profile 에서는 시간 변화를 못 담으므로 simulate 틱마다 적용 */
  const foeDefG = foeDef;
  /* v6 ⑥ 무기별 「받는 피해 감소」는 맞는 쪽(foe)의 스탯 — 별도 곱 ×(1−x/100).
     v6.4 슬롯별 속성에 따라 방격·실드를 무기별로 적용한다. */
  const wDefs: ["main" | "wing" | "missile", number, number, number, number, number, number, number, number][] = [
    ["main", me.mainAtk, me.mainDmgUp, me.mainAs, CONST.C_MAIN, CONST.P_MAIN, foe.mainDmgDown, defWMain, breakWMain],
    ["wing", me.wingAtk, me.wingDmgUp, me.wingAs, CONST.C_WING, CONST.P_WING, foe.wingDmgDown, defWWing, breakWWing],
    ["missile", me.missileAtk, me.missileDmgUp, me.missileAs, CONST.C_MISSILE, CONST.P_MISSILE, foe.missileDmgDown, defWMissile, breakWMissile],
  ];
  let wRate3 = 0;
  const wShot: Record<"main" | "wing" | "missile", number> = { main: 0, wing: 0, missile: 0 };
  if (!me.fighterOnly) {
    for (const [k, atk, wUp, as, cw, pw, wDown, defK, breakK] of wDefs) {
      if (!(atk > 0)) continue;
      /* v7.0: 공개 피해 인자 envW · 무기별 피증(1+wUp) · 무기별 피감(1−wDown) · 방격 · 속성 실드 */
      const shot =
        atk * cw * envW * breakK *
        shieldOf(k === "main" ? me.mainAtkType : k === "wing" ? me.wingAtkType : me.missileAtkType) *
        (1 + clamp(num(wUp, 0), 0, 500) / 100) * (1 - clamp(num(wDown, 0), 0, 90) / 100);
      wShot[k] = shot;
      const cf = k === "main" ? critFMain : k === "wing" ? critFWing : critFMissile;
      wRate3 += (shot * cf * (1 + as / 100)) / pw;
    }
  }
  /* 빈 무기 슬롯: 3무기·갑옷 없이 전투기 본체만 쏜다. 로그 1발 값(fighterDmg)이 있으면 그 값을 쓴다 */
  const fShot = me.fighterOnly
    ? me.fighterDmg > 0
      ? me.fighterDmg
      : atkBase * atkMult * defWFighter * pvpF * breakWFighter * CONST.FIGHT_K * set5F
    : 0;
  const fRate = me.fighterOnly ? (fShot / me.fighterGap) * hit * critF : 0;
  const wRate = me.fighterOnly ? fRate : wRate3 * (1 + CONST.FIGHTER_R + CONST.ARMOR_R) * hit;
  /* v6.4 드론 패시브 — 일반 공격(54%) / 스킬(46%) 비중, 크리·약점 정위·물리/에너지·탄도·속도 */
  const SH = CONST.SKILL_SHARE;
  const droneTypePct = me.fighterAtkType === "energy" ? me.droneEngPct : me.dronePhysPct;
  const droneCritM = CONST.DRONE_CRIT_BASE + num(me.aquilaCritDmg, 0) / 100 + me.droneCritDmgPct / 100;
  const spotP = clamp(me.droneCritP, 0, 1);
  const upP = clamp(me.droneCritUp / 100, 0, 1);
  const critFNorm = 1 + clamp(spotP + upP, 0, 1) * Math.max(0, droneCritM - 1);
  const critFSkill = 1 + upP * Math.max(0, droneCritM - 1);
  const droneBaseBoost = 1 + me.droneDmgBoost / 100;
  const droneNormalCore = droneBaseBoost * (1 + (me.droneNormalPct + droneTypePct + me.droneTrajPct) / 100) * critFNorm;
  const normalMulEarly = droneNormalCore * (1 + me.droneReloadPct / 100) * (1 + me.droneExpTrajPct / 100);
  /* v7.1: cat19 「실험형 빠른 재장전」은 전투 시작 5초 **이후** 일반 공격 속도 +% —
     19153 내 드론 0~5초 1.0초 간격 → 5초 뒤 0.68초(×1.47 ≈ 거문고 O7 49%). v7.0 은 이 입력을 버렸다. */
  const normalMulLate = droneNormalCore * (1 + (me.droneReloadPct + me.droneExpReloadPct) / 100);
  const skillMul = droneBaseBoost * (1 + me.droneSkillBoostPct / 100) * critFSkill;
  const dronePassF = (1 - SH) * normalMulLate + SH * skillMul;
  const droneEarlyF = dronePassF > 0 ? ((1 - SH) * normalMulEarly + SH * skillMul) / dronePassF : 1;
  /* v7.4: 반사 채널의 스킬타 비중. 실측 드론 스킬타 비중(19153 A 0.445 · B 0.379 · 19156 A 0.482 · B 0.461)이
     SKILL_SHARE 0.46 과 일치한다 — 패시브 가중으로 0.32~0.35까지 낮아지던 v6.4 식은 반사만 2할 낮게 봤다. */
  const droneSkillShareEff = SH;
  const droneHit = clamp(hit + me.dronePrecisionPct / 100, 0.2, 1);
  const droneCritF = 1;
  /* v6 ④ 연소 채널은 연소 드론 보유 시에만 · v6 ⑥ 드론에도 방격 계수(드론 방격 on/off) · v6 ① 5세트 ×1.30
     v6.4: elemDamp 제거 · 드론 패시브 종합배율(dronePassF) · 드론 방격은 전투기 속성(breakWD) */
  /* v7.0 드론 채널의 공격 척도 = 공개 드론 표(drone_levels × drone_stars) 3기 합.
     없으면(옛 입력) 기존 CP^0.72 척도로 되돌아간다. */
  const droneW = droneOff
    ? 0
    : atkAvg > 0
      ? atkAvg * CONST.DRONE_PUB_K * envW * droneF * droneHit * droneCritF * dronePassF *
        (me.droneBreak ? breakWD : 1) * shieldOf(me.fighterAtkType) *
        (1 - clamp(num(foe.droneResistPct, 0), 0, 90) / 100) * droneElemF
      : atkBase * atkMult * defD * pvpF * CONST.CH_D * droneF * CONST.DRONE_K_W * droneHit * droneCritF * dronePassF *
        (me.droneBreak ? breakWD : 1) * set5F;
  /* v6.1 연소 채널 — 연소 강화 상한 100% · 지수 0.7(K 0.25) · 드론 기수 계수 · 연속 시간 램프는 simulate에서.
     9판 대조: 19070 A 1.25·B 0.59, 19068 A 0.62·B 1.09, 19056/59 1.16/0.79, 19058 1.14, 19050 1.28, 19054 0.94.
     v5.3의 추가 약화 감쇠 exp(−0.00452·max(0,burnDown−118))는 지수에 흡수해 무기 모드에서는 뺐다(legacy는 유지). */
  /* v6.3 연소 채널 — v6.1의 CP^0.72(atkBase)·기수 계수·연소강화 100% 캡을 폐기하고 7판 실측 회귀로 교체.
     기준 연소율(6층·가연성 0) = 3371 × CP^0.332 × atkMult × (연소강화/연소약화)^0.44 × (1+리치) × 5세트.
     스택 수는 연소 드론의 최근 5초 발동 수(최대 6) — 19054(1기) 702·19056 1,051→6,611·19058 1,245→11,912·
     19070 A 13,592·B 28,625·19068 B 2,350→17,216 을 잔차 ±20% 안에서 재현한다. */
  /* v6.3 연소 채널 — v6.1의 CP^0.72(atkBase)·기수 계수·연소강화 100% 캡을 폐기하고 7판 실측 회귀로 교체.
     기준 연소율(6층·가연성 0) = 3371 × CP^0.332 × atkMult × (연소강화/연소약화)^0.44 × (1+리치) × 5세트.
     스택 수는 연소 드론의 최근 5초 발동 수(최대 6) — 19054(1기) 702·19056 1,051→6,611·19058 1,245→11,912·
     19070 A 13,592·B 28,625·19068 B 2,350→17,216 을 잔차 ±20% 안에서 재현한다. */
  const burnW = me.fighterOnly || me.burnDrones <= 0
    ? 0
    : CONST.BURN_CP_K *
      Math.pow(me.cp / 1e6, CONST.BURN_CP_EXP) *
      atkMult *
      /* v7.3: clamp((연소강화/연소약화)^0.8, 1, 2.0) — 공개 「드론 강화」 1+clamp(A−R,0,1)의 지수형 */
      clamp(
        Math.pow(
          Math.max(1, num(me.burnUp, 100)) / Math.max(1, num(foe.burnDown, 100)),
          CONST.BURN_ELEM_EXP,
        ),
        CONST.BURN_ELEM_FLOOR,
        CONST.BURN_ELEM_CAP,
      ) *
      burnMag *
      (1 + num(me.lichBurnUp, 0) / 100) *
      (1 + me.droneBurnBoostPct / 100) *
      set5F;
  /* v6.3 센티넬·기혼 주기 피해 기준 공격력 — CP^0.5 스케일(센티넬 치유의 K_HEAL×CP^0.5와 같은 계열) */
  const sentBase = CONST.SENT_ATK_K * Math.sqrt(me.cp / 1e6);
  /* v7.0 공개 센티넬·기혼 척도 = 평균 무기 공격 × pvpRate 0.025 × pvp_ratio 0.75 (ox 커뮤니티: 센티넬·드론·기혼은 총 무기공격 스케일) */
  const sentPubBase = atkAvg * CONST.PVP_RATE * CONST.PVP_RATIO_ALL;
  /* v5.3 B5: 반사 딜은 반사 스킬·드론이 있을 때만. 반사 강화 스탯만으로는 생기지 않는다. */
  const refPct = clamp(
    me.reflectPct > 0
      ? me.reflectPct / 100
      : num(me.reflectSkill, 0) > 0
        ? (CONST.REFLECT_K * num(me.reflectUp, 0)) / 100
        : 0,
    0,
    0.5,
  );
  const arcDr = me.sentinel === "arc" ? clamp(num(me.arcDr, CONST.ARC_DR_DEF), 0, 80) / 100 : 0;
  const arcS = arcDr >= 0.999 ? 4 : arcDr / (1 - arcDr);
  const dpsOut = me.weapon ? wRate + droneW + burnW : dps;

  const healBaseMult = 1 + clamp((healUpEff - foe.healDown) / 100, -0.8, 3.0);
  const sentNet = 1 + clamp((me.sentUp - num(foe.sentDown, 0)) / 100, -0.8, 3.0);
  /* 상대가 천공의 기기를 쓰면 내 센티넬 치유가 그만큼 먼저 깎인다 */
  const healCut = 1 - num(foeSent.healCut, 0);
  const healMult = healBaseMult * sentNet * healCut;
  const healBaseScale = CONST.K_HEAL * Math.pow(me.cp / 1e6, 0.5) * sent.healBase;
  const sentinelPer40 = healBaseScale * 40 * healMult;
  /* 드론·패시브 회복(극락조자리·무당벌레)은 상대 치료약화를 1/4만 받는다 */
  const passiveMult = 1 + clamp((healUpEff - foe.healDown * CONST.PASSIVE_DOWN_W) / 100, -0.8, 3.0);
  const passivePer40 = me.hp * (me.passive / 100) * passiveMult;
  const healRate = (sentinelPer40 + passivePer40) / 40;
  /* v6.1 치유 — 4.0초 주기 이벤트로 바꿨다.
     ① 격노의 '+50 치료 강화'는 실측에 없다(19050 11,095 · 19052 14,423 = ×1.30(5세트) · 19058 6,279 · 19059 13,068 4% 내).
     ② 아크 힐은 격노 기준 ×1.5(19068 47,176 · 19070 118,714 · 65,947).
     ③ 5세트는 센티넬 힐에 ×1.30(19050→19052 = ×1.2999). */
  const healBaseMultW = 1 + clamp((me.healUp - foe.healDown) / 100, -0.8, 3.0);
  const healMultW = healBaseMultW * sentNet * healCut;
  /* v7.0 공개 치유식: 평균 무기 공격 × pvpRate 0.025 × pvp_ratio 0.75 × 스킬 계수 ×
     (1+치료강화+격노중첩×10−상대 치료약화) × (1+센티넬강화−상대 센티넬약화) × 5세트.
     19068 47,361 vs 47,176(+0.4%) · 19070 119,182 vs 118,714(+0.4%) · 19050/52 +0.3%. */
  const healBaseScaleW = CONST.K_HEAL * Math.pow(me.cp / 1e6, 0.5) * sent.healBase * (me.sentinel === "arc" ? CONST.ARC_HEAL_R : 1);
  const healEventW =
    me.weapon && !me.fighterOnly
      ? me.sentHealDam > 0
        ? sentPubBase * me.sentHealDam * healAddF * sentAddF * set5F
        : healBaseScaleW * healMultW * CONST.HEAL_K_W * CONST.ARC_PERIOD * set5F
      : 0;
  /* v6.1 무기 모드 연속 힐은 패시브(극락조아리 등) 몫만 — 센티넬 힐은 위 이벤트로 */
  const healRateW = passivePer40 / 40;
  /* v7.5 구사일생(Cheating Death) 회복 — 공개 cat7 문구: 치명상 시 "recovering {1}(=30%) of the damage it took".
     = 최대HP × 0.30 × (1 + (치료강화 − 치료약화)/100), 하한 0 (음수 배율 없음).
     19153 1,095,254 = 0.30×1,254,934×2.9055 · 19314 3,403 = 0.30×1,030,236×0.011 (±0.1%).
     구 v6.1~v7.4: 0.571 × 최대HP × healBaseMult(−0.8 하한 클램프) → 19314 에서 117,653(실측 3,403 의 34배). */
  const cdHealMult = Math.max(0, 1 + (healUpEff - num(foe.healDown, 0)) / 100);
  const cdHeal = me.weapon ? CONST.CD_RATE_W * me.hp * cdHealMult : CONST.CD_RATE * me.hp * healBaseMult * healCut;
  return {
    dps: dpsOut,
    dpsW,
    dpsD,
    dpsB,
    dpsS,
    hit,
    cc,
    ccMain,
    ccWing,
    ccMissile,
    critFMain,
    critFWing,
    critFMissile,
    cdb,
    critF,
    critMult: cdb,
    critMultMain,
    critMultWing,
    critMultMissile,
    defF,
    pvpF,
    breakF,
    elemF,
    droneF,
    myBreak,
    foeDef,
    seongsaProb,
    seongsaBoost,
    droneCd,
    healUpEff,
    healBaseMult,
    sentNet,
    healMult,
    healCut,
    passiveMult,
    healBaseScale,
    sentinelPer40,
    passivePer40,
    healRate,
    cdHeal,
    /* v5 무기 모드 */
    weapon: me.weapon,
    wRate,
    wRate3,
    shotMain: wShot.main,
    shotWing: wShot.wing,
    shotMissile: wShot.missile,
    defW,
    breakW,
    droneW,
    burnW,
    refPct,
    arcS,
    healRateW,
    fighterOnly: !!me.fighterOnly,
    shotFight: fShot,
    fighterRate: fRate,
    elemDamp,
    burnCritPct,
    burnDamp,
    /* v6 */
    set5F,
    defD,
    atkMultBase: atkMult,
    isArc: me.sentinel === "arc",
    isStorm: me.sentinel === "storm",
    yongje: me.yongje,
    orionUp: me.orionUp,
    dracoShock: me.dracoShock,
    droneCritF,
    shieldPct: me.shield,
    burnDrones: num(me.burnDrones, 0),
    elecAll: num(me.orionUp, 0) + num(me.elecUp, 0),
    lichBurnUp: num(me.lichBurnUp, 0),
    sagFlame: num(me.sagFlame, 0),
    lyraStack: num(me.lyraStack, 0),
    cerbStack: num(me.cerbStack, 0),
    dispel: num(me.dispel, 0),
    reflectUpDrone: num(me.reflectUpDrone, 0),
    apusHp: num(me.apusHp, 0),
    sentCd: num(me.sentCd, 0),
    sentDam: num(me.sentDam, 0),
    spDmg: num(me.spDmg, 0),
    spDmgCd: num(me.spDmgCd, 2),
    atkBase,
    sentBase,
    sentPubBase,
    envW,
    fFinalW,
    sentAddF,
    healAddF,
    doomStack: me.sentinel === "rage" && me.sentHealDam > 0 ? 1 : 0,
    healCdW: me.sentHealCd > 0 ? me.sentHealCd : CONST.ARC_PERIOD,
    breakWD,
    breakWMain,
    breakWWing,
    breakWMissile,
    breakWFighter,
    dronePassF,
    droneEarlyF,
    droneSkillShareEff,
    droneCritP: spotP,
    droneCritM,
    toadStep: me.toadPct / 100,
    toadPeriod: me.toadPeriod,
    toadMax: me.toadMax,
    toadActive:
      me.toadPct > 0 &&
      (cc > 0 || ccMain > 0 || ccWing > 0 || ccMissile > 0) &&
      !critOff,
    foeGrusDef: num(foe.grusDef, 0),
    refUpF: (1 + (num(me.reflectUpDrone, 0) / 100) * CONST.REFLECT_CAP) * (1 + me.droneReflectBoostPct / 100),
    healEventW,
    healBaseMultW,
    shieldMult: (1 - me.shield / 100) * (1 - me.gwangryong / 100),
  };
}

/* ── v5 창·스택 헬퍼 ─────────────────────────────────── */
/** 성사 중첩: 0.36초 첫 발동, 2.76초마다 1중첩, 최대 3 */
export function senSt3(me: Side, t: number): number {
  if (num(me.seongsa, 0) <= 0) return 0;
  if (t < CONST.SEN_FIRST) return 0;
  return Math.min(3, 1 + Math.floor((t - CONST.SEN_FIRST) / CONST.SEN_PERIOD));
}

/** v7.3 성사 「열에너지 난류」 연소 증가 중첩: 0.36초 첫 발동, SEN_PERIOD마다 1중첩, 최대 5 (공개 문구). */
export function senBurnSt(p: Profile, t: number): number {
  if (!(p.seongsaProb > 0) || !(p.seongsaBoost > 0)) return 0;
  if (t < CONST.SEN_FIRST) return 0;
  return Math.min(CONST.SEONGSA_BURN_MAX, 1 + Math.floor((t - CONST.SEN_FIRST) / CONST.SEN_PERIOD)) * p.seongsaProb;
}
/** v7.3 성사 연소 배율 = 1 + (boost%/100) × 중첩 × 확률 */
export function senBurnMul(p: Profile, t: number): number {
  const st = senBurnSt(p, t);
  if (st <= 0) return 1;
  return 1 + (p.seongsaBoost / 100) * st;
}

/** 반사 중첩: 성사 발동에 맞춰 1→2→3 (실측 20.57/41.14/61.71%) */
export function reflSt(t: number): number {
  if (t < CONST.SEN_FIRST) return 1;
  return Math.min(CONST.REFLECT_CAP, 1 + Math.floor((t - CONST.SEN_FIRST) / CONST.SEN_PERIOD));
}

/** 연소 중첩 램프 — 실측9 틱 4,324 → 16,603 → 50,226 → 63,454 */
export function burnRamp(st: number): number {
  if (st <= 0) return 0.10;
  if (st === 1) return 0.265;
  if (st === 2) return 0.72;
  return 1.0;
}

/** 감소 %p → 역수합산 계수 s (1/(1+s) = 1 − pct/100) */
export function reduceS(pct: number): number {
  const p = clamp(num(pct, 0), 0, 95);
  return p / (100 - p);
}

/** 아크 감소 창 점유율 [t0,t1] (0~1) */
export function arcCoverage(p: Profile, t0: number, t1: number): number {
  if (!(p.arcS > 0)) return 0;
  let tot = 0;
  /* v6.3: 아크 창은 첫 발동이 4.00초(전투 시작 후 4초마다) — 19068(4.00·6.00 ×0.7921, 2.00 무적용)·
     19059(4.00~5.00)·19070(4.00·8.00·12.00·16.00·20.00)·19056(3.76초라 미발동) 전부 k≥1. */
  const k0 = Math.max(1, Math.floor(t0 / CONST.ARC_PERIOD));
  for (let k = k0; k < k0 + 3; k++) {
    const a = Math.max(t0, k * CONST.ARC_PERIOD);
    const b = Math.min(t1, k * CONST.ARC_PERIOD + CONST.ARC_DUR);
    if (b > a) tot += b - a;
  }
  return tot / (t1 - t0);
}

/** 아크 감소 창(4초 주기·2.3초 지속) 구간 가중 배율 — [t0,t1] 점유율로 계산 */
export function arcWin(p: Profile, t0: number, t1: number): number {
  if (!(p.arcS > 0)) return 1;
  const f = arcCoverage(p, t0, t1);
  /* 감소는 역수 합산 1/(1+Σs): 아크만 걸린 구간과 벗어난 구간의 가중 평균 */
  return f / (1 + p.arcS) + (1 - f);
}

/**
 * 피해감소 창 통합 배율 — 아크 창과 수령 비상 실드는 **역수 합산 풀** `1/(1+Σs)`이다(곱이 아니다).
 * 2026-12-16 실측: 아크 0.7822 · 수령 실드 0.6051 → 겹치면 0.5186 (1/(1+0.2784+0.6526)=0.5179, 0.13%).
 * 창이 없으면 1, 실드만 걸린 구간은 종전과 같은 1−shield/100 이다.
 */
export function winPool(p: Profile, t0: number, t1: number, shieldPct: number): number {
  const sSh = num(shieldPct, 0) > 0 ? reduceS(shieldPct) : 0;
  if (!(p.arcS > 0)) return sSh > 0 ? 1 / (1 + sSh) : 1;
  const f = arcCoverage(p, t0, t1);
  return f / (1 + p.arcS + sSh) + (1 - f) / (1 + sSh);
}

/* ── v6 창·스택 헬퍼 ─────────────────────────────────── */
/** v6: 아크 라이트 「철벽 유지」 창 실효 배율 — 4초 주기·2.1초, 창 안 ×0.773(19059 실측).
 *  구 `arcWin`(역수합산, arcDr 20%)은 레거시 호환용으로 남기고 무기 모드에서는 이걸 쓴다. */
export function arcWinEff(p: Profile, t0: number, t1: number): number {
  if (!p.isArc) return 1;
  const f = arcCoverage(p, t0, t1);
  return f * CONST.ARC_EFF + (1 - f);
}

/** v6: 폴풍의 날개 「방해 사격」 대상 피해증가 −15% 창 점유율 — 6초 주기(6.0초부터)·2.1초 */
export function stormCoverage(p: Profile, t0: number, t1: number): number {
  if (!p.isStorm) return 0;
  let tot = 0;
  const k0 = Math.max(1, Math.floor(t0 / CONST.STORM_PERIOD));
  for (let k = k0; k <= k0 + 2; k++) {
    const a = Math.max(t0, k * CONST.STORM_PERIOD);
    const b = Math.min(t1, k * CONST.STORM_PERIOD + CONST.STORM_DUR);
    if (b > a) tot += b - a;
  }
  return tot / (t1 - t0);
}

/** v6: 폴풍의 날개 창 실효 배율 — 창 안 ×0.908(19058 6.12·6.24초). */
export function stormWinEff(p: Profile, t0: number, t1: number): number {
  if (!p.isStorm) return 1;
  const f = stormCoverage(p, t0, t1);
  return f * CONST.STORM_EFF + (1 - f);
}

/** v6.4 와황(13) 「오버히트」 층 — 2초마다 첫 공격 크리 시 +1(최대 8층).
 *  19153 실측: 0.00 → 2.00 → 4.04 → … → 14.00초 8층, 크리 배율 2.615 + 0.105×층(8층 3.455). */
export function toadStacks(p: Profile, t: number): number {
  if (!p.toadActive || p.toadStep <= 0 || p.toadMax <= 0) return 0;
  return Math.min(p.toadMax, 1 + Math.floor((t + 1e-9) / p.toadPeriod));
}

/** v6.4 와황 층에 따른 무기 크리 기대 배율(기본 wRate 대비 비율) */
export function toadWeaponMul(me: Side, p: Profile, t: number): number {
  const st = toadStacks(p, t);
  if (st <= 0) return 1;
  const d = p.toadStep * st;
  const items: [number, number, number, number, number, number][] = [
    [me.mainAtk, me.mainAs, p.shotMain, p.ccMain, p.critMultMain, CONST.P_MAIN],
    [me.wingAtk, me.wingAs, p.shotWing, p.ccWing, p.critMultWing, CONST.P_WING],
    [me.missileAtk, me.missileAs, p.shotMissile, p.ccMissile, p.critMultMissile, CONST.P_MISSILE],
  ];
  let r1 = 0;
  let r0 = 0;
  for (const [atk, as, shot, cc, cm, pw] of items) {
    if (!(atk > 0) || !(shot > 0)) continue;
    const f0 = 1 + cc * Math.max(0, cm - 1);
    const f1 = 1 + cc * Math.max(0, cm + d - 1);
    r0 += (shot * f0 * (1 + as / 100)) / pw;
    r1 += (shot * f1 * (1 + as / 100)) / pw;
  }
  return r0 > 0 ? r1 / r0 : 1;
}

/** v7.5: 피해감소 창(아크·수령) 통합 배율 — `c = 1/m − 1 = WIN_POOL_K × 표기% × fFinal_in`.
 *  fFinal_in = 1 + (공격자 최종피해증가 − 방어자 최종피해감소)/100 — 그 공격의 최종 피해 쌍(공격자 프로필의 fFinalW).
 *  v6.1~v7.4 은 `1/(1 + add·p.defW)`, p.defW = 1/(1+(피감+전투피감+모든적피감)/100)을 썼다:
 *   ① p.defW 가 공격자 프로필의 값(= 상대 방어 스탯)이라 반대 편이었고, ② 기준 자체가 다쳤다.
 *  클린 5판 실측 18개(아크 15 · 수령 35 · 겹침 50) 역산: k=2.91(표기%×fFinal_in×0.0291), RMS 1.07%.
 *   19153 ×0.792/0.620/0.533 · 19310 ×0.813/0.6507/0.566 · 19156 ×0.783/0.6077/0.5202 · 19317 ×0.7947/0.6239/0.5372.
 *  shieldOn 인 동안은 수령 실드(발동 후 영구), 아크 창은 [t0,t1] 점유율. */
export function winPoolDef(p: Profile, t0: number, t1: number, shieldOn: boolean, shieldPct: number, fFinalIn: number): number {
  let add = 0;
  if (p.isArc) add += arcCoverage(p, t0, t1) * CONST.ARC_WIN_PCT;
  if (shieldOn && shieldPct > 0) add += shieldPct;
  if (!(add > 0)) return 1;
  return 1 / (1 + add * CONST.WIN_POOL_K * Math.max(0, fFinalIn));
}

/** v7.5: wa-hwang(13) 「오버히트」 해제 반영 연소 스택.
 *  공격자 연소 드론의 최근 5초 발동(1발동=1스택, 상한 6)에, 방어자가 와황(13)을 보유하면 toadPeriod마다
 *  오래된 스택부터 최대 3개를 해제한다. 19310 A 와황 Lv.12: 해제 2.00·4.04·6.00·10.00·14.00초 (8.00초는 스택 0). */
export function burnStacksDispel(att: Profile, def: Profile, t: number): number {
  const n = clamp(Math.round(att.burnDrones), 0, 3);
  if (n <= 0) return 0;
  const casts: number[] = [];
  for (let i = 0; i < n; i++) {
    const start = 0.2 + 0.08 * i;
    if (t < start) continue;
    const cd = att.droneCd;
    const hi = Math.floor((t - start + 1e-9) / cd);
    const lo = Math.max(0, Math.floor((t - 5 - start + 1e-9) / cd) + 1);
    for (let k = lo; k <= hi; k++) casts.push(start + k * cd);
  }
  const toad = def.toadActive && def.toadStep > 0 && def.toadPeriod > 0 ? def : null;
  if (!toad) return clamp(casts.length, 0, 6);
  const ev: { t: number; k: number }[] = casts.map((c) => ({ t: c, k: 0 }));
  for (let k = 0; k * toad.toadPeriod <= t + 1e-9; k++) {
    const tt = k * toad.toadPeriod;
    if (tt >= t - 5 - 1e-9) ev.push({ t: tt, k: 1 });
  }
  ev.sort((a, b) => a.t - b.t || a.k - b.k);
  const stack: number[] = [];
  for (const e of ev) {
    if (e.t > t + 1e-9) break;
    if (e.k === 0) {
      stack.push(e.t);
      if (stack.length > 6) stack.shift();
    } else {
      for (let r = 0; r < CONST.TOAD_DISPEL_N && stack.length > 0; r++) stack.shift();
    }
  }
  return clamp(stack.length, 0, 6);
}

/** v6: 반사(반격) 드론 층 — 반사 드론의 액티브 발동마다 1층(최대 3).
 *  19050: 0.16/0.24 발동 → 0.20 1층(17%)·0.28 2층(34%) → 3.16 재발동으로 3.20 3층(51%). */
export function reflStacks(nDrones: number, droneCd: number, t: number): number {
  const n = Math.max(1, nDrones);
  const casts = t >= 0.2 ? 1 + Math.floor((t - 0.2 + 1e-9) / Math.max(1, droneCd)) : 0;
  return clamp(n * casts, 1, CONST.REFLECT_CAP);
}

/** v6: 용자리 감전 — 감전 층당 용자리 스킬 피해 +90%(최대 3층).
 *  스킬 비중(SKILL_SHARE)의 1/3(용자리 몫)에만 적용. 2차 스킬(3.28초)부터 ×1.90 확인.
 *  t0 = 틱 시작 시각(그 틱에 들어오는 용자리 스킬은 직전 발동의 층을 문다). */
export function dracoShockMul(p: Profile, t0: number): number {
  if (!(p.dracoShock > 0)) return 1;
  const casts = t0 >= 0.28 ? 1 + Math.floor((t0 - 0.28) / 3.0) : 0;
  const stacks = clamp(casts, 0, 3);
  return 1 + (CONST.SKILL_SHARE / 3) * (p.dracoShock / 100) * stacks;
}

/** v6.2: 드론 i(0~2)의 발동 횟수 — 첫 발동 0.2+0.08i초, 이후 droneCd 간격 */
export function droneCastCount(i: number, droneCd: number, t: number): number {
  const start = 0.2 + 0.08 * i;
  if (t < start) return 0;
  return 1 + Math.floor((t - start + 1e-9) / droneCd);
}
/** v6.2: 최근 5초 내 드론 i의 발동 횟수(지속 5초)
 *  v7.2 수정: 전투 시작 후 5초 미만(t−dur < start)일 때 lo 가 음수로 내려가 "발동 전 유령 발동"을
 *  세고 있었다(예: 19070 A 0.5초에 이미 6층 — 실측은 0.20초 1층(1,716) → 1.24초 3층(5,149) → 3.24초 6층(13,592)).
 *  k 는 0 이상만 센다. */
export function droneLiveCasts(i: number, droneCd: number, t: number, dur = 5): number {
  const start = 0.2 + 0.08 * i;
  if (t < start) return 0;
  const hi = Math.floor((t - start + 1e-9) / droneCd);
  const lo = Math.floor((t - dur - start + 1e-9) / droneCd);
  const kmin = Math.max(0, lo + 1);
  return Math.max(0, hi - kmin + 1);
}
/** v6.2: 연소층 수(B, 최대 6) — 연소 드론의 최근 5초 내 발동 수. flame=true면 궁수자리 가연성층(F) */
export function burnStacks(p: Profile, t: number, flame = false): number {
  if (flame) {
    if (!(p.sagFlame > 0)) return 0;
    return clamp(droneLiveCasts(0, p.droneCd, t), 0, 6);
  }
  const n = clamp(Math.round(p.burnDrones), 0, 3);
  if (n <= 0) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += droneLiveCasts(i, p.droneCd, t);
  return clamp(s, 0, 6);
}
/** v6.2: 연소 배율 — v6.1 시간 램프를 대신하는 발동 횟수 기반 스택 모델
 *  (19070 0.20/1.24/3.24 · 19056 0.20/1.24/3.32 · 19050 0.32/3.72 의 틱 비가 "B/6 × (1+0.25F)" 와 0.04~7% 일치) */
export function burnFactor(p: Profile, bStacks: number, flameStacks: number): number {
  return (bStacks / 6) * (1 + (p.sagFlame / 100) * flameStacks);
}
/** v6.2: 연소 드론이 적 반사층을 해제한 누적 층(발동 횟수 × 해제 확률) */
export function dispelCount(p: Profile, t: number): number {
  if (!(p.dispel > 0)) return 0;
  const n = clamp(Math.round(p.burnDrones), 0, 3);
  if (n <= 0) return 0;
  let casts = 0;
  for (let i = 0; i < n; i++) casts += droneCastCount(i, p.droneCd, t);
  return Math.floor(casts * p.dispel);
}

/** 한 분기 시뮬레이션. A = 왼쪽(도전자), B = 오른쪽(수비자) */
export function simulate(A: Side, B: Side, branch: { a: boolean; b: boolean }): SimResult {
  const pa = profile(A, B);
  const pb = profile(B, A);
  let hpA = A.hp;
  let hpB = B.hp;
  let cdA = branch.a ? pa.cdHeal : 0;
  let cdB = branch.b ? pb.cdHeal : 0;
  let repA = A.repair > 0 ? (A.hp * A.repair) / 100 : 0;
  let repB = B.repair > 0 ? (B.hp * B.repair) / 100 : 0;
  /* v6.1: 무당벌래 비상 리페어에 치료배율(치유강화−상대 치유약화)을 곱한다 — 19070 172,553×2.0705=357,271 vs 357,726 */
  if (repA > 0) repA *= pa.healBaseMultW;
  if (repB > 0) repB *= pb.healBaseMultW;
  const wA = !!A.weapon;
  const wB = !!B.weapon;
  let shA = false;
  let shB = false;
  let shieldAtA: number | null = null;
  let shieldAtB: number | null = null;
  let dealA = 0;
  let dealB = 0;
  let healA = 0;
  let healB = 0;
  const chA: ChannelDeal = { w: 0, d: 0, b: 0, s: 0, r: 0 };
  const chB: ChannelDeal = { w: 0, d: 0, b: 0, s: 0, r: 0 };
  let deadA: number | null = null;
  let deadB: number | null = null;
  const steps = Math.round(DURATION / TICK);
  const series: SeriesPoint[] = [{ t: 0, a: 100, b: 100 }];
  let frozenA = 100;
  let frozenB = 100;
  let b4 = 0;
  /* v6.2 극락조자리 최대 HP 증가분 — 현재 HP 상한 */
  let capA = A.hp;
  let capB = B.hp;
  let apusA = 0;
  let apusB = 0;
  /* v7.0 격노(Doomblast) 「치료 강화 +10%」 영구 중첩(앞선 발동 수) */
  let doomStA = 0;
  let doomStB = 0;
  /* v6.4: 전투 시작 시점 초기 층(19153 3층 ×1.15 · 19050 2층 ×1.10) — 최대 HP와 현재 HP를 같이 올린다 */
  if (pa.apusHp > 0 && A.apusInit > 0) {
    apusA = Math.min(CONST.APUS_HP_MAX, A.apusInit);
    capA += A.hp * (pa.apusHp / 100) * apusA;
    hpA = capA;
  }
  if (pb.apusHp > 0 && B.apusInit > 0) {
    apusB = Math.min(CONST.APUS_HP_MAX, B.apusInit);
    capB += B.hp * (pb.apusHp / 100) * apusB;
    hpB = capB;
  }

  for (let i = 1; i <= steps; i++) {
    const t = i * TICK;

    if (deadA === null && deadB === null) {
      const stA = pa.seongsaProb > 0 ? Math.min(5, Math.floor(t / pa.droneCd) * pa.seongsaProb) : 0;
      const stB = pb.seongsaProb > 0 ? Math.min(5, Math.floor(t / pb.droneCd) * pb.seongsaProb) : 0;
      /* 성사 5중첩 풀스택 시 전체 DPS 약 +24% (연소 38%->51% 실측 기반, 31.84s 평균 +18.7%) */
      const multA = 1 + 0.048 * stA;
      const multB = 1 + 0.048 * stB;
      let aw: number, ad: number, ab: number, asv: number, bw: number, bd: number, bb: number, bsv: number;
      if (wA || wB) {
        /* v6.1: 피해감소 창(아크·수령)은 피감 분모 풀에 합산 — [t−TICK, t] 틱 구간 점유율(아크)과 실드 상태 */
        const t0 = t - TICK;
        /* v7.5: 창(아크·수령) 배율은 방어자 자신의 창·실드를 그 공격의 최종 피해 쌍(fFinal_in)으로 계산한다.
           defA(내가 받는 피해) = A의 창·실드 × B→A 최종 쌍(pb.fFinalW) · defB = B의 창·실드 × A→B 최종 쌍(pa.fFinalW). */
        const defA = winPoolDef(pa, t0, t, shA && A.shield > 0, A.shield, pb.fFinalW) * stormWinEff(pa, t0, t);
        const defB = winPoolDef(pb, t0, t, shB && B.shield > 0, B.shield, pa.fFinalW) * stormWinEff(pb, t0, t);
        /* 용제(포화 사격): 적 HP 60% 이상일 때 공격 측 분자 풀에 가산 */
        const ymA = pa.yongje > 0 && hpB / B.hp >= CONST.YONGJE_TRIG ? 1 + pa.yongje / 100 / pa.atkMultBase : 1;
        const ymB = pb.yongje > 0 && hpA / A.hp >= CONST.YONGJE_TRIG ? 1 + pb.yongje / 100 / pb.atkMultBase : 1;
        /* 드론 액티브: 전기 드론 피해 증가(오리온45+독수리25+키클롭스15, 0.2초 첫 스킬 후) · 용자리 감전 */
        const orA = pa.elecAll > 0 && t >= 0.5 ? 1 + pa.elecAll / 100 : 1;
        const orB = pb.elecAll > 0 && t >= 0.5 ? 1 + pb.elecAll / 100 : 1;
        const drA = dracoShockMul(pa, t0);
        const drB = dracoShockMul(pb, t0);
        /* v6.2 연소 기반 스택: 연소층 수(B) · 궁수자리 가연성층(F) · 연소 드론의 반사층 해제 */
        /* v7.5 검토: 와황 「해제」 를 스택 모델에 그대로 넣으면(2초마다 최대 3발동 제거) 이 엔진의 발동-기반 스택
           (스킬 발동 2.7초 간격만 셈)에서는 3발동이 창 전체를 비워 19310 B→A 는 +147.8%→−45.8% 로 과보정,
           19153 B→A(연소 드론 2기)는 −12.2%→−85.1% 로 붕괴한다. 실측 틱은 해제 뒤에도 빠르게 회복(19153 19.1k→9.6k→19.1k)돼
           모든 드론 공격(일반 1/s + 스킬)이 스택을 추가하는 구조로 보인다 — 스택 모델 재설계 전까지는 적용하지 않고
           `burnStacksDispel`(제안용)로만 남긴다. */
        const bStA = burnStacks(pa, t);
        const bStB = burnStacks(pb, t);
        const flameA = burnStacks(pa, t, true);
        const flameB = burnStacks(pb, t, true);
        const dyA = 1 + (pa.lyraStack + pa.cerbStack) * bStA / 260 * CONST.SKILL_SHARE;
        const dyB = 1 + (pb.lyraStack + pb.cerbStack) * bStB / 260 * CONST.SKILL_SHARE;
        /* 반사 층: 반사 드론 보유 수 × 액티브 발동 횟수(최대 3) — v6.4: 19153에서 적 연소 드론의 해제 로그에도
           반사층이 51%(3층)로 유지됨(5.68초 이후 전 구간). 구 dispel 차감은 3층을 1층으로 깎아 반사를 −70%로 만들었다. */
        const rsA = pb.refPct > 0 ? clamp(reflStacks(B.reflectDrones, pb.droneCd, t), 1, CONST.REFLECT_CAP) : 1;
        const rsB = pa.refPct > 0 ? clamp(reflStacks(A.reflectDrones, pa.droneCd, t), 1, CONST.REFLECT_CAP) : 1;
        /* v6.2 연소 스택 모델: v6.1 시간 램프 → 발동 횟수 기반 스택(B/6 × 가연성) */
        const rampA = 1 - Math.exp(-t / CONST.BURN_RAMP_TAU);
        const rampB = 1 - Math.exp(-t / CONST.BURN_RAMP_TAU);
        const bfA = burnFactor(pa, bStA, flameA);
        const bfB = burnFactor(pb, bStB, flameB);
        /* v6.2 센티넬 액티브 · 기혼 주기 피해 — 주기(cd)의 정수배 틱에서 발동 */
        const castNow = (cd: number) => cd > 0 && t > 0 && Math.abs(t / cd - Math.round(t / cd)) < 1e-9;
        /* v6.3: 센티넬 액티브는 CP^0.5 기준공격력(sentBase) × dam 배율(1560%=15.6) — /100 폐기·PVP 배율 비적용.
           피격자 피감 풀·5세트·센티넬 강/약·아크/수령 창(defB/defA)은 그대로 탄다(19068 42,109 → 4.00·6.00 ×0.7921 = 33,354). */
        const sentA = pa.sentCd > 0 && pa.sentDam > 0 && castNow(pa.sentCd) ? pa.sentPubBase * pa.envW * pa.sentAddF * pa.sentDam * CONST.SENT_DMG_K * defB * ymA : 0;
        const sentB = pb.sentCd > 0 && pb.sentDam > 0 && castNow(pb.sentCd) ? pb.sentPubBase * pb.envW * pb.sentAddF * pb.sentDam * CONST.SENT_DMG_K * defA * ymB : 0;
        /* 기혼 주기 피해(선령) — 같은 CP^0.5 기준공격력, % 단위(spDmg/100) */
        const spA = pa.spDmg > 0 && castNow(pa.spDmgCd) ? pa.sentPubBase * pa.envW * (pa.spDmg / 100) * defB * ymA : 0;
        const spB = pb.spDmg > 0 && castNow(pb.spDmgCd) ? pb.sentPubBase * pb.envW * (pb.spDmg / 100) * defA * ymB : 0;
        /* v6.2 두루미자리 방어 +100/층(최대 3): 틱마다 방격 비율로 반영 — 19050 Grus +100 방어 스텝 실측 */
        const grusStB = pa.foeGrusDef > 0 ? Math.min(3, droneCastCount(0, pb.droneCd, t)) : 0;
        const grusStA = pb.foeGrusDef > 0 ? Math.min(3, droneCastCount(0, pa.droneCd, t)) : 0;
        const grusFA = grusStB > 0 ? clamp(1 + (pa.myBreak - (pa.foeDef + grusStB * pa.foeGrusDef)) / CONST.BREAK_DIV_W3, CONST.BREAK_LO_W, CONST.BREAK_HI_W) / Math.max(1e-6, pa.breakW) : 1;
        const grusFB = grusStA > 0 ? clamp(1 + (pb.myBreak - (pb.foeDef + grusStA * pb.foeGrusDef)) / CONST.BREAK_DIV_W3, CONST.BREAK_LO_W, CONST.BREAK_HI_W) / Math.max(1e-6, pb.breakW) : 1;
        if (wA) {
          const toadA = toadWeaponMul(A, pa, t);
          const drExpA = t < CONST.DRONE_EXP_SEC ? pa.droneEarlyF : 1;
          aw = pa.wRate * toadA * defB * ymA * TICK * grusFA;
          ad = pa.droneW * drExpA * defB * ymA * orA * drA * dyA * TICK * (1 + CONST.DRONE_STACK * senSt3(A, t)) * grusFA;
          ab = pa.burnW * bfA * ymA * TICK * senBurnMul(pa, t); /* 연소는 피해감소 창·실드 면제 · v7.3 성사 연소 증가 */
          asv = 0;
        } else {
          aw = pa.dpsW * multA * TICK;
          ad = pa.dpsD * multA * TICK;
          ab = pa.dpsB * multA * TICK;
          asv = pa.dpsS * multA * TICK;
        }
        if (wB) {
          const toadB = toadWeaponMul(B, pb, t);
          const drExpB = t < CONST.DRONE_EXP_SEC ? pb.droneEarlyF : 1;
          bw = pb.wRate * toadB * defA * ymB * TICK * grusFB;
          bd = pb.droneW * drExpB * defA * ymB * orB * drB * dyB * TICK * (1 + CONST.DRONE_STACK * senSt3(B, t)) * grusFB;
          bb = pb.burnW * bfB * ymB * TICK * senBurnMul(pb, t);
          bsv = 0;
        } else {
          bw = pb.dpsW * multB * TICK;
          bd = pb.dpsD * multB * TICK;
          bb = pb.dpsB * multB * TICK;
          bsv = pb.dpsS * multB * TICK;
        }
        /* 반사 채널: 상대 드론 스킬타 × 내 반사% × 층(반사 드론 액티브 발동마다) × 공작자리 반사 피해 배율
           v7.4: ① 귀속 수정 — refA 는 B의 반사 드론이 A에게 되돌린 딜이므로 B 채널(chB.r), refB 는 A 채널(chA.r).
              19153 실측: A 0 · B 116,503 (반사 드론은 B의 극락조 1기) · 19050 B 12,835 · 19052 B 36,668.
              ② 수치 — 19153 로그 25건 전부 "반사 = 17%×층×스킬타" 소수점 일치(1027=6041×0.17 · 2465=7249×0.34 · 4236=8305×0.51).
              스킬타는 드론 채널 틱과 같은 배율(연소층 비례 스킬 피해 dy · 성사 스택 · 두루미 방격 grusF)을 받는다.
              첫 5초 탄도(drExp)는 공개 문구상 일반 공격 전용이라 넣지 않는다. */
        const refA = wA ? pa.droneW * pa.droneSkillShareEff * defB * ymA * orA * drA * dyA * TICK * (1 + CONST.DRONE_STACK * senSt3(A, t)) * grusFA * rsA * pb.refPct * pb.refUpF : 0;
        const refB = wB ? pb.droneW * pb.droneSkillShareEff * defA * ymB * orB * drB * dyB * TICK * (1 + CONST.DRONE_STACK * senSt3(B, t)) * grusFB * rsB * pa.refPct * pa.refUpF : 0;
        chB.r += refA; /* B(반사 드론 보유)가 A에게 되돌린 딜 → B 채널 */
        chA.r += refB; /* A(반사 드론 보유)가 B에게 되돌린 딜 → A 채널 */
        const dmgToB = aw + ad + ab + asv + refB + sentA + spA;
        const dmgToA = bw + bd + bb + bsv + refA + sentB + spB;
        chA.w += aw;
        chA.d += ad;
        chA.b += ab;
        chA.s += asv + sentA + spA;
        chB.w += bw;
        chB.d += bd;
        chB.b += bb;
        chB.s += bsv + sentB + spB;
        dealA += dmgToB;
        dealB += dmgToA;
        hpB -= dmgToB;
        hpA -= dmgToA;
      } else {
        aw = pa.dpsW * multA * TICK;
        ad = pa.dpsD * multA * TICK;
        ab = pa.dpsB * multA * TICK;
        asv = pa.dpsS * multA * TICK;
        bw = pb.dpsW * multB * TICK;
        bd = pb.dpsD * multB * TICK;
        bb = pb.dpsB * multB * TICK;
        bsv = pb.dpsS * multB * TICK;
        const dmgToB2 = aw + ad + ab + asv;
        const dmgToA2 = bw + bd + bb + bsv;
        chA.w += aw;
        chA.d += ad;
        chA.b += ab;
        chA.s += asv;
        chB.w += bw;
        chB.d += bd;
        chB.b += bb;
        chB.s += bsv;
        dealA += dmgToB2;
        dealB += dmgToA2;
        hpB -= dmgToB2;
        hpA -= dmgToA2;
      }

      const hA = (wA ? pa.healRateW : pa.healRate) * TICK;
      if (hpA > 0) {
        b4 = hpA;
        hpA = Math.min(capA, hpA + hA);
        healA += hpA - b4;
      }
      const hB = (wB ? pb.healRateW : pb.healRate) * TICK;
      if (hpB > 0) {
        b4 = hpB;
        hpB = Math.min(capB, hpB + hB);
        healB += hpB - b4;
      }
      /* v6.1: 센티넬 치유는 주기 이벤트(아크·격노 4.0초 → 4.00·8.00·12.00…)
         v7.0: 격노(Doomblast)는 발동 때마다 「치료 강화 +10%」가 영구 중첩(최대 5 — 적용은 다음 발동부터,
         실측 221,400→233,518→…→269,873 의 계차 +12,118 = healF +0.10 비율과 4자리 일치). */
      if (wA && pa.healEventW > 0 && hpA > 0 && Math.abs(t / pa.healCdW - Math.round(t / pa.healCdW)) < 1e-9) {
        const hEvA = pa.healEventW * (pa.doomStack && doomStA > 0 ? 1 + (0.1 * doomStA) / Math.max(1e-9, pa.healAddF) : 1);
        b4 = hpA;
        hpA = Math.min(capA, hpA + hEvA);
        healA += hpA - b4;
        if (pa.doomStack) doomStA = Math.min(5, doomStA + 1);
      }
      if (wB && pb.healEventW > 0 && hpB > 0 && Math.abs(t / pb.healCdW - Math.round(t / pb.healCdW)) < 1e-9) {
        const hEvB = pb.healEventW * (pb.doomStack && doomStB > 0 ? 1 + (0.1 * doomStB) / Math.max(1e-9, pb.healAddF) : 1);
        b4 = hpB;
        hpB = Math.min(capB, hpB + hEvB);
        healB += hpB - b4;
        if (pb.doomStack) doomStB = Math.min(5, doomStB + 1);
      }
      /* v6.2 극락조자리: 전투기 최대 HP +5%/층(최대 6 — v6.4) — 시작 시 초기 층(19153 3·19050 2),
         이후 발동 1회마다 +1층. 증가분은 최대·현재 HP 가산(로그 '치료량')
         v7.2: 현재 HP 가산은 최대 HP 증가분 × (현재 HP/최대 HP) — HP 비율을 유지한다.
         19050 ×1.0455: 15,606(예측) vs 15,347(실측) · 두루미 등 다른 증가도 같은 비례.
         19153 상대 0.20초 65,098×0.93=60,541 vs 59,616. (
         종전처럼 가산분 전액을 더하면 19050 총치료 54,722 vs 실측 26,781 로 +104%.) */
      if (wA && pa.apusHp > 0 && hpA > 0) {
        const st = Math.min(CONST.APUS_HP_MAX, A.apusInit + droneCastCount(0, pa.droneCd, t));
        while (apusA < st) {
          apusA++;
          const add = A.hp * pa.apusHp / 100;
          const gain = capA > 0 ? add * Math.min(1, hpA / capA) : add;
          capA += add;
          b4 = hpA;
          hpA = Math.min(capA, hpA + gain);
          healA += hpA - b4;
        }
      }
      if (wB && pb.apusHp > 0 && hpB > 0) {
        const st = Math.min(CONST.APUS_HP_MAX, B.apusInit + droneCastCount(0, pb.droneCd, t));
        while (apusB < st) {
          apusB++;
          const add = B.hp * pb.apusHp / 100;
          const gain = capB > 0 ? add * Math.min(1, hpB / capB) : add;
          capB += add;
          b4 = hpB;
          hpB = Math.min(capB, hpB + gain);
          healB += hpB - b4;
        }
      }

      /* 수령 「비상 실드」: HP가 문턱(스킬1급 30%·2급 35.5%) 이하 첫 통과 시 발동, 이후 영구.
         v6: 0초부터 정적 battleDr로 넣지 않는다 — 비연소 채널만 `shieldMult=(1−shield)×(1−광룡)` */
      if (!shA && wA && A.shield > 0 && hpA > 0 && hpA / A.hp <= A.shieldTrig) {
        shA = true;
        shieldAtA = t;
      }
      if (!shB && wB && B.shield > 0 && hpB > 0 && hpB / B.hp <= B.shieldTrig) {
        shB = true;
        shieldAtB = t;
      }
      /* 비상 리페어: 30% 이하에서 1회 최대 HP 회복 */
      if (repA > 0 && hpA > 0 && hpA / A.hp <= CONST.REPAIR_TRIG) {
        b4 = hpA;
        hpA = Math.min(A.hp, hpA + repA);
        healA += hpA - b4;
        repA = 0;
      }
      if (repB > 0 && hpB > 0 && hpB / B.hp <= CONST.REPAIR_TRIG) {
        b4 = hpB;
        hpB = Math.min(B.hp, hpB + repB);
        healB += hpB - b4;
        repB = 0;
      }

      if (hpA <= 0) {
        if (cdA > 0) {
          hpA = Math.min(A.hp, cdA);
          healA += hpA;
          cdA = 0;
        } else {
          hpA = 0;
          deadA = t;
        }
      }
      if (hpB <= 0) {
        if (cdB > 0) {
          hpB = Math.min(B.hp, cdB);
          healB += hpB;
          cdB = 0;
        } else {
          hpB = 0;
          deadB = t;
        }
      }
      if (deadA !== null || deadB !== null) {
        frozenA = (hpA / A.hp) * 100;
        frozenB = (hpB / B.hp) * 100;
      }
      series.push({ t, a: (hpA / A.hp) * 100, b: (hpB / B.hp) * 100 });
    } else {
      /* 전투 종료 — 로그 집계처럼 격추 시점에서 멈춘다(차트도 고정). */
      series.push({ t, a: frozenA, b: frozenB });
    }
  }

  /* 남은 시간은 마지막 상태로 채운다(차트용) */
  while (series.length <= steps) {
    series.push({ t: series.length * TICK, a: frozenA, b: frozenB });
  }

  const winner: "A" | "B" =
    deadB !== null && deadB <= DURATION && (deadA === null || deadB < deadA) ? "A" : "B";
  return {
    winner,
    deadA,
    deadB,
    dealA,
    dealB,
    healA,
    healB,
    chA,
    chB,
    shieldAtA,
    shieldAtB,
    endA: (hpA / A.hp) * 100,
    endB: (hpB / B.hp) * 100,
    series,
    pa,
    pb,
  };
}

export const BRANCH_DEFS: BranchDef[] = [
  { id: "none", label: "둘 다 미발동", a: false, b: false },
  { id: "aonly", label: "나만 발동", a: true, b: false },
  { id: "bonly", label: "상대만 발동", a: false, b: true },
  { id: "both", label: "둘 다 발동", a: true, b: true },
];

/** 내가 살아 있다고 가정했을 때 상대를 격추하는 시각(상대 구사일생 분기별) */
export function killTimeOf(A: Side, B: Side, bCdFired: boolean): number | null {
  const Ak = cloneSide(A);
  Ak.hp = 1e12;
  const r = simulate(Ak, B, { a: false, b: !!bCdFired });
  return r.deadB;
}

/** 정규화된 진영 두 개로 전체 계산 */
export function matchupN(A: Side, B: Side): Matchup {
  const pA = clamp(A.cd, 0, 1);
  const pB = clamp(B.cd, 0, 1);
  const probs: Record<string, number> = {
    none: (1 - pA) * (1 - pB),
    aonly: pA * (1 - pB),
    bonly: (1 - pA) * pB,
    both: pA * pB,
  };
  const pa = profile(A, B);
  const pb = profile(B, A);
  const branches: BranchResult[] = BRANCH_DEFS.map((d) => {
    const r = simulate(A, B, d);
    const kt = killTimeOf(A, B, d.b);
    return {
      ...r,
      id: d.id,
      label: d.label,
      p: probs[d.id],
      win: r.winner === "A",
      killTime: kt,
      reachable: kt !== null && kt <= DURATION,
    };
  });
  let winRate = 0;
  let ceiling = 0;
  branches.forEach((b) => {
    if (b.win) winRate += b.p;
    if (b.reachable) ceiling += b.p;
  });
  const needDps = (B.hp + pb.cdHeal + pb.healRate * DURATION) / DURATION;
  return {
    A,
    B,
    pa,
    pb,
    branches,
    winRate,
    ceiling,
    needDps,
    dpsGap: needDps / Math.max(1e-9, pa.dps) - 1,
    base: branches[0],
    valid: A.cp > 0 && B.cp > 0,
  };
}

export function matchup(Araw: RawSide, Braw: RawSide): Matchup {
  return matchupN(norm(Araw), norm(Braw));
}

/* ── 역전 처방 6종 ─────────────────────────────────── */
export const WHATIFS: WhatIfDef[] = [
  {
    id: "rage",
    tag: "01",
    title: "아크 → 격노 + 치약 유지",
    why: "격노 기본 힐 ×1.29 + 패시브 치유강화 +50%p. 치강 한 줄을 치약으로 돌려 상대 힐을 계속 누른다.",
    apply: (a) => {
      a.sentinel = "rage";
      a.healUp = Math.max(0, a.healUp - 50);
    },
  },
  {
    id: "sent",
    tag: "02",
    title: "센티넬 강화 +50%p",
    why: "센티넬 강화는 힐에 그대로 곱해진다(치유강화와 곱연산).",
    apply: (a) => {
      a.sentUp += 50;
    },
  },
  {
    id: "crit",
    tag: "03",
    title: "크리 +40%p",
    why: "크리 확률은 80%가 상한. 이미 포화면 그대로 0%p다.",
    apply: (a) => {
      a.crit += 40;
    },
  },
  {
    id: "acc",
    tag: "04",
    title: "명중 잉여분 → 크리 전환",
    why: "상대 회피를 넘긴 명중만 크리로 돌린다(명중 판정 손실 없이).",
    apply: (a, b) => {
      const surplus = a.acc - b.dodge;
      if (surplus > 0) {
        a.acc -= surplus;
        a.crit += surplus;
      }
    },
  },
  {
    id: "dr",
    tag: "05",
    title: "최종 피감 +10%p",
    why: "역수 점감식이라 10%p가 10% 경감은 아니지만 확실히 붙는다.",
    apply: (a) => {
      a.dmgRed += 10;
    },
  },
  {
    id: "ladybug",
    tag: "06",
    title: "무당벌레·드론 힐 +22%p",
    why: "기혼 무당벌레/드론 회복이 빠지면 같은 딜에도 유지력 차이로 격추된다.",
    apply: (a) => {
      a.passive += 22;
    },
  },
];

export function whatIfs(m: Matchup): WhatIfResult {
  const base = m.winRate;
  const pB = clamp(m.B.cd, 0, 1);
  const rows: WhatIfRow[] = WHATIFS.map((w) => {
    const A2 = cloneSide(m.A);
    const B2 = cloneSide(m.B);
    w.apply(A2, B2);
    const mm = matchupN(A2, B2);
    let marginBranch: BranchResult | null = null;
    mm.branches.forEach((b) => {
      if (b.id === "bonly") marginBranch = b;
    });
    const mb = marginBranch as BranchResult | null;
    return {
      id: w.id,
      tag: w.tag,
      title: w.title,
      why: w.why,
      winRate: mm.winRate,
      delta: mm.winRate - base,
      margin: mb ? mb.endA : 0,
      killA: mm.branches[0].deadB,
      m: mm,
      ceilingHit: Math.abs(mm.winRate - mm.ceiling) < 1e-9 && mm.winRate > 0,
    };
  });
  rows.sort((x, y) => {
    if (Math.abs(y.delta - x.delta) > 1e-9) return y.delta - x.delta;
    return y.margin - x.margin;
  });
  return { rows, base, oppCd: pB };
}

export interface Preset {
  id: string;
  label: string;
  /** 모바일 칩용 짧은 이름 */
  short: string;
  note: string;
  A: RawSide;
  B: RawSide;
}

export const PRESETS: Record<string, Preset> = {
  real: {
    id: "real",
    label: "실측1: 빨뚜 vs 비도",
    short: "실측1 · 비도",
    note: "2026-12-09·10 실전 로그 보정",
    A: {
      name: "빨뚜",
      cp: 59877038,
      hp: 1238560,
      acc: 427.9,
      dodge: 160.0,
      crit: 350.9,
      critRes: 160.0,
      critDmg: 249.8,
      critDmgRes: 30.0,
      dmgUp: 10,
      dmgRed: 57.15,
      battleDr: 0,
      burnUp: 369.7,
      burnDown: 144.8,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentinel: "arc",
      passive: 18,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "비도",
      cp: 66414716,
      hp: 1339150,
      acc: 200.0,
      dodge: 392.34,
      crit: 97.7,
      critRes: 239.09,
      critDmg: 200.0,
      critDmgRes: 38.3,
      dmgUp: 10,
      dmgRed: 50.4,
      battleDr: 18,
      burnUp: 120.8,
      burnDown: 150.0,
      healUp: 160.25,
      healDown: 149.2,
      sentUp: 186.65,
      sentinel: "rage",
      passive: 22,
      cdSlots: [35, 14, 0],
    },
  },
  real2: {
    id: "real2",
    label: "실측2: 빨뚜 vs player627508",
    short: "실측2 · 627508",
    note: "2026-12-12 실전 로그 (크리 0회·연소 45%·무당벌레 격차)",
    A: {
      name: "빨뚜",
      cp: 60483296,
      hp: 1247618,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 413.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      burnUp: 363.93,
      burnDown: 144.8,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "player627508",
      cp: 67610248,
      hp: 1282754,
      acc: 210.65,
      dodge: 106.3,
      crit: 374.96,
      critRes: 248.1,
      critDmg: 269.1,
      critDmgRes: 45.2,
      dmgUp: 16.4,
      dmgRed: 47.8,
      battleDr: 22,
      burnUp: 73.3,
      burnDown: 154.45,
      healUp: 235.45,
      healDown: 111.5,
      sentUp: 66.45,
      sentinel: "arc",
      passive: 28,
      cdSlots: [12, 8, 6],
    },
  },
  real3: {
    id: "real3",
    label: "실측3: 빨뚜 vs 玩玩vs玩玩",
    short: "실측3 · 玩玩",
    note: "2026-12-12 55.66M 격노·연소·센약113%·치약185% 세팅",
    A: {
      name: "빨뚜",
      cp: 60557464,
      hp: 1246390,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 235.0,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      burnUp: 369.72,
      burnDown: 324.06,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "玩玩vs玩玩",
      cp: 55658632,
      hp: 1122184,
      acc: 141.2,
      dodge: 75.0,
      crit: 95.4,
      critRes: 371.42,
      critDmg: 240.1,
      critDmgRes: 44.2,
      dmgUp: 9.45,
      dmgRed: 44.2,
      battleDr: 22,
      burnUp: 340.89,
      burnDown: 124.1,
      healUp: 143.55,
      healDown: 185.05,
      sentUp: 39.9,
      sentDown: 113.15,
      sentinel: "rage",
      passive: 14,
      cdSlots: [0, 0, 0],
    },
  },
  real4: {
    id: "real4",
    label: "실측4: 빨뚜 vs 難方小蘇肉",
    short: "실측4 · 難方",
    note: "2026-12-12 60.63M vs 60.68M (폭풍의 날개 힐0·성사 연소 압승)",
    A: {
      name: "빨뚜",
      cp: 60634264,
      hp: 1247618,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 413.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      burnUp: 363.93,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "難方小蘇肉",
      cp: 60684087,
      hp: 1247466,
      acc: 387.96,
      dodge: 88.8,
      crit: 367.1,
      critRes: 148.0,
      critDmg: 238.5,
      critDmgRes: 39.8,
      dmgUp: 13.5,
      dmgRed: 46.5,
      battleDr: 12,
      burnUp: 68.4,
      burnDown: 135.9,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 34.4,
      healDown: 225.25,
      sentUp: 119.4,
      sentDown: 81.3,
      sentinel: "storm",
      passive: 0,
      cdSlots: [12, 8, 6],
    },
  },
  real5: {
    id: "real5",
    label: "실측5: 빨뚜 vs dajung",
    short: "실측5 · dajung",
    note: "2026-12-12 성사+수령+광룡 · 쌍구사일생 31.84s 2.4만차 승리",
    A: {
      name: "빨뚜(성사)",
      cp: 60634264,
      hp: 1247618,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 413.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 22,
      burnUp: 363.93,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "dajung",
      cp: 64707229,
      hp: 1235196,
      acc: 386.22,
      dodge: 97.0,
      crit: 425.71,
      critRes: 163.1,
      critDmg: 243.3,
      critDmgRes: 51.5,
      dmgUp: 16.15,
      dmgRed: 50.25,
      battleDr: 22,
      burnUp: 87.8,
      burnDown: 161.84,
      healUp: 230.8,
      healDown: 50.2,
      sentUp: 48.7,
      sentDown: 92.3,
      sentinel: "rage",
      passive: 15,
      cdSlots: [12, 8, 0],
    },
  },
  real6: {
    id: "real6",
    label: "실측6: 빨뚜 vs 项真 (8초 승)",
    short: "실측6 · 项真(8초)",
    note: "2026-12-13 8초 압승 로그 · PVP 데미지 42.25 vs 21.10 · PVP 피해감소 40.00 vs 18.20",
    A: {
      name: "빨뚜",
      cp: 60667212,
      hp: 1248104,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 338.15,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.25,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 363.93,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [35, 14, 0],
    },
    B: {
      name: "项真",
      cp: 80039312,
      hp: 1206039,
      acc: 361.78,
      dodge: 194.71,
      crit: 188.62,
      critRes: 267.96,
      critDmg: 251.4,
      critDmgRes: 64.1,
      dmgUp: 29.7,
      dmgRed: 67.45,
      battleDr: 0,
      pvpUp: 21.1,
      pvpDown: 18.2,
      allDmgDown: 14.0,
      burnUp: 173.94,
      burnDown: 213.91,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 79.0,
      healDown: 86.3,
      sentUp: 90.8,
      sentDown: 73.5,
      sentinel: "storm",
      passive: 20,
      cdSlots: [10, 14, 0],
    },
  },
  real7: {
    id: "real7",
    label: "실측7: 빨뚜 vs ashpool",
    short: "실측7 · ashpool",
    note: "2026-12-14 방어 격파·방어 반영 · 12~15초대 패배 (물리 3047 vs 3078 / 에너지 3390 vs 3060)",
    A: {
      name: "빨뚜",
      cp: 61249595,
      hp: 1247124,
      atkType: "phys",
      physBreak: 3047,
      physDef: 2706,
      engBreak: 2513,
      engDef: 3060,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 235.2,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 369.72,
      burnDown: 324.06,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "ashpool",
      cp: 59386468,
      hp: 992375,
      atkType: "energy",
      physBreak: 3064,
      physDef: 3078,
      engBreak: 3390,
      engDef: 3303,
      acc: 170.2,
      dodge: 113.7,
      crit: 110.3,
      critRes: 421.69,
      critDmg: 256.8,
      critDmgRes: 56.4,
      dmgUp: 23.2,
      dmgRed: 62.15,
      battleDr: 0,
      pvpUp: 40.2,
      pvpDown: 38.45,
      allDmgDown: 24.0,
      burnUp: 394.88,
      burnDown: 154.6,
      seongsa: 1,
      droneCd: 2.0,
      healUp: 157.8,
      healDown: 143.15,
      sentUp: 148.0,
      sentDown: 50.15,
      sentinel: "rage",
      passive: 0,
      cdSlots: [35, 14, 14],
    },
  },
  real8: {
    id: "real8",
    label: "실측8: 빨뚜 vs THUNDERKAT",
    short: "실측8 · THUNDERKAT",
    note: "2026-12-14 전투 로그 · 채널 분리(무기·드론·연소·센티넬) · 8.7초 패 (물리 2987 vs 3478 / 상대 3537 vs 2946) · 상대 PVP 피해감소 43.80% 속성창 실측(빨뚜 42.25 → −1.55%p) · 극락조자리 5급: 아군 최대 HP +5%·최대 3중첩(+15%)·전투 지속, 증가분이 현재 HP에 가산돼 치료량 157,276(2중첩 +10%)로 집계 — passive 40은 그 8.7초 +10%의 40초 환산 등가치",
    A: {
      name: "빨뚜",
      cp: 61134902,
      hp: 1250206,
      atkType: "phys",
      physBreak: 2987,
      physDef: 2946,
      engBreak: 2513,
      engDef: 2760,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 416.44,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 369.73,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "THUNDERKAT",
      cp: 65429318,
      hp: 1576212,
      atkType: "phys",
      physBreak: 3537,
      physDef: 3478,
      engBreak: 3140,
      engDef: 3090,
      acc: 368.0,
      dodge: 95.6,
      crit: 85.0,
      critRes: 185.5,
      critDmg: 200.0,
      critDmgRes: 38.5,
      dmgUp: 18.15,
      dmgRed: 60.45,
      battleDr: 16,
      pvpUp: 37.6,
      pvpDown: 43.8,
      allDmgDown: 25.0,
      burnUp: 82.9,
      burnDown: 143.0,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 55.4,
      healDown: 298.2,
      sentUp: 72.55,
      sentDown: 139.4,
      sentinel: "sky",
      passive: 40,
      cdSlots: [35, 0, 0],
    },
  },
  real9: {
    id: "real9",
    label: "실측9: 빨뚜 vs 兵貴神速",
    short: "실측9 · 兵貴神速",
    note: "2026-12-14 兵貴神速전 · 무기 공격력·무기별 피증·공속·방격(D=2,000) 정밀 계산 · 피해감소 창(아크 4초·수령 46.5%) · 반사 스킬타 · 연소 면제 · 구사일생 57.1% · 실측 0~10.24초 로그 재현",
    A: {
      name: "빨뚜",
      cp: 61134902,
      hp: 1250206,
      atkType: "phys",
      physBreak: 2987,
      physDef: 2946,
      engBreak: 2513,
      engDef: 2760,
      mainAtk: 281181,
      wingAtk: 318551,
      missileAtk: 333617,
      mainDmgUp: 14,
      wingDmgUp: 13,
      missileDmgUp: 13,
      mainAs: 41,
      wingAs: 31,
      missileAs: 41,
      acc: 181.0,
      dodge: 98.6,
      crit: 87.4,
      critRes: 416.44,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 366.73,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      reflectUp: 66.5,
      reflectPct: 0,
      shield: 44.3,
      arcDr: 18.7,
      repair: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "兵貴神速",
      cp: 64152364,
      hp: 1247495,
      atkType: "phys",
      physBreak: 3497,
      physDef: 3370,
      engBreak: 2779,
      engDef: 2903,
      mainAtk: 304880,
      wingAtk: 347290,
      missileAtk: 361994,
      mainDmgUp: 17,
      wingDmgUp: 19,
      missileDmgUp: 16,
      mainAs: 41,
      wingAs: 31,
      missileAs: 41,
      acc: 368.0,
      dodge: 95.6,
      crit: 85.0,
      critRes: 185.5,
      critDmg: 200.0,
      critDmgRes: 38.5,
      dmgUp: 10.25,
      dmgRed: 44.15,
      battleDr: 0,
      pvpUp: 47.6,
      pvpDown: 38.65,
      allDmgDown: 27.0,
      burnUp: 90.3,
      burnDown: 130.0,
      seongsa: 0,
      droneCd: 3.0,
      healUp: 214.75,
      healDown: 141.45,
      sentUp: 50.35,
      sentDown: 37.1,
      sentinel: "arc",
      passive: 16,
      reflectUp: 53.3,
      reflectPct: 20.57,
      shield: 35.0,
      arcDr: 24.3,
      repair: 24,
      cdSlots: [0, 0, 0],
    },
  },
  real10: {
    id: "real10",
    label: "실측10: 빨뚜 vs THE HUMØNGØUƧ",
    short: "실측10 · HUMØNGØUƧ",
    note: "2026-12-14 THE HUMØNGØUƧ전 27.0초 승리 · 방격 Δ−1,763 완만 하한 · 연소약화 521% 감쇠 · 무기·드론·센티넬 빈 슬롯(전투기 19,746/발만) · 실측 딜 503,344 / 힐 189,932",
    A: {
      name: "빨뚜",
      cp: 61134904,
      hp: 1248609,
      atkType: "phys",
      physBreak: 2987,
      physDef: 2946,
      engBreak: 2513,
      engDef: 2760,
      mainAtk: 281181,
      wingAtk: 318551,
      missileAtk: 333617,
      mainDmgUp: 14,
      wingDmgUp: 13,
      missileDmgUp: 13,
      mainAs: 41,
      wingAs: 31,
      missileAs: 41,
      acc: 181.0,
      dodge: 98.6,
      crit: 88.9,
      critRes: 416.44,
      critDmg: 249.8,
      critDmgRes: 38.5,
      dmgUp: 19.4,
      dmgRed: 57.35,
      battleDr: 0,
      pvpUp: 42.25,
      pvpDown: 40.0,
      allDmgDown: 24.0,
      burnUp: 366.73,
      burnDown: 144.8,
      seongsa: 1,
      droneCd: 1.9,
      healUp: 231.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentDown: 40.3,
      sentinel: "arc",
      passive: 0,
      /* 로그 1발 값이 이미 창 적용 후 순(net) 값이라 아크 창은 0 — 이중 적용 방지 */
      arcDr: 0,
      cdSlots: [12, 12, 12],
    },
    B: {
      name: "THE HUMØNGØUƧ",
      cp: 40114186,
      hp: 500305,
      atkType: "phys",
      physBreak: 4528,
      physDef: 4750,
      engBreak: 4415,
      engDef: 4774,
      mainAtk: 160623,
      wingAtk: 160295,
      missileAtk: 157668,
      mainDmgUp: 20,
      wingDmgUp: 20,
      missileDmgUp: 20,
      mainAs: 31,
      wingAs: 31,
      missileAs: 31,
      acc: 259.5,
      dodge: 163.0,
      crit: 162.1,
      critRes: 262.2,
      critDmg: 286.7,
      critDmgRes: 81.5,
      dmgUp: 37.85,
      dmgRed: 85.0,
      battleDr: 28,
      pvpUp: 49.2,
      pvpDown: 46.2,
      allDmgDown: 32.0,
      burnUp: 149.2,
      burnDown: 521.03,
      seongsa: 0,
      droneCd: 99,
      healUp: 127.4,
      healDown: 112.05,
      sentUp: 135.1,
      sentDown: 110.95,
      sentinel: "none",
      passive: 0,
      /* 무기·드론·센티넬 전부 빈 슬롯 → 전투기 본체 19,746/발(2.6초)만 */
      fighterOnly: 1,
      fighterDmg: 19746,
      fighterGap: 2.6,
      cdSlots: [0, 0, 0],
    },
  },
  rage: {
    id: "rage",
    label: "시뮬: 빨뚜(격노+치약) vs 비도",
    short: "시뮬 · 격노",
    note: "격노 전환 + 치강 1줄을 치약으로 교체",
    A: {
      name: "빨뚜(격노)",
      cp: 59877038,
      hp: 1238560,
      acc: 427.9,
      dodge: 160.0,
      crit: 350.9,
      critRes: 160.0,
      critDmg: 249.8,
      critDmgRes: 30.0,
      dmgUp: 10,
      dmgRed: 57.15,
      battleDr: 0,
      burnUp: 369.7,
      burnDown: 144.8,
      healUp: 181.75,
      healDown: 147.8,
      sentUp: 59.15,
      sentinel: "rage",
      passive: 18,
      cdSlots: [35, 7.5, 0],
    },
    B: {
      name: "비도",
      cp: 66414716,
      hp: 1339150,
      acc: 200.0,
      dodge: 392.34,
      crit: 97.7,
      critRes: 239.09,
      critDmg: 200.0,
      critDmgRes: 38.3,
      dmgUp: 10,
      dmgRed: 50.4,
      battleDr: 18,
      burnUp: 120.8,
      burnDown: 150.0,
      healUp: 160.25,
      healDown: 149.2,
      sentUp: 186.65,
      sentinel: "rage",
      passive: 22,
      cdSlots: [35, 14, 0],
    },
  },
  blank: {
    id: "blank",
    label: "빈 프리셋 (직접 입력)",
    short: "빈 프리셋",
    note: "",
    A: {
      name: "나",
      cp: 0,
      hp: 0,
      acc: 0,
      dodge: 0,
      crit: 0,
      critRes: 0,
      critDmg: 0,
      critDmgRes: 0,
      dmgUp: 0,
      dmgRed: 0,
      battleDr: 0,
      burnUp: 100,
      burnDown: 100,
      healUp: 0,
      healDown: 0,
      sentUp: 0,
      sentinel: "other",
      passive: 18,
      cdSlots: [0, 0, 0],
    },
    B: {
      name: "상대",
      cp: 0,
      hp: 0,
      acc: 0,
      dodge: 0,
      crit: 0,
      critRes: 0,
      critDmg: 0,
      critDmgRes: 0,
      dmgUp: 0,
      dmgRed: 0,
      battleDr: 0,
      burnUp: 100,
      burnDown: 100,
      healUp: 0,
      healDown: 0,
      sentUp: 0,
      sentinel: "other",
      passive: 18,
      cdSlots: [0, 0, 0],
    },
  },
};

/** 프리셋 목록(칩 표시용, blank 제외) */
export const PRESET_LIST: Preset[] = [
  PRESETS.real,
  PRESETS.real2,
  PRESETS.real3,
  PRESETS.real4,
  PRESETS.real5,
  PRESETS.real6,
  PRESETS.real7,
  PRESETS.real8,
  PRESETS.real9,
  PRESETS.real10,
  PRESETS.rage,
];
