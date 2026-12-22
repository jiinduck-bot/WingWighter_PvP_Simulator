/**
 * 드론 패시브 픽셀 판독 보정 검증
 *
 *   npx tsx scripts/verify-drone-vision.ts
 *
 * 확인하는 것:
 *  [1] 23종 아이콘 템플릿(2026-12-17 도감·툴팁 확정 순번)이 23개·이름이 맞는지
 *  [2] 모델이 이름·등급을 잘못 읽은 드론 패시브를 픽셀 판독 결과로 덮어쓰고,
 *      레벨은 같은 자리(순서)의 모델 값을 유지하는지 (2026-12-17 유저 제보 화로자리 사례)
 *  [3] (파일이 있으면) 실제 이미지에서 5칸 줄·고리 등급·아이콘 계열을 맞추는지
 *      — attachments/2026-12-17/1000018912…jpg (화로자리: 고폭 탄환 보라6 · 드론 데미지 향상 파랑7 ·
 *        쿨타임 감축 보라7 · 탄환 증폭 실험형 초록4 · 구사일생 오렌지7)
 *  [5] 2026-12-17 1000018978 (극락조자리) — 패시브 5칸 레벨을 배지 숫자 픽셀로 **5·3·2·3·3** 으로 읽는지
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  PASSIVE_LABELS,
  analyzeDroneVision,
  applyDroneVision,
  detectDronePassiveRowsFromRgb,
  type DroneVisionRow,
} from "../src/lib/drone-vision";
import type { ParsedHiddenDrone } from "../src/lib/parse-types";
import { sanitizeHidden } from "../src/lib/gemini-prompt";
import { passiveName } from "../src/lib/wf-match";
import { applyHidden } from "../src/lib/hidden-apply";
import { emptyDraft } from "../src/lib/draft";
import type { ParsedSide } from "../src/lib/parse-types";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function main() {
  console.log("[1] 23종 템플릿");
  check(`템플릿 23개`, PASSIVE_LABELS.length === 23, String(PASSIVE_LABELS.length));
  const expect: Record<number, [string, string]> = {
    5: ["쿨타임 감축", "Cooldown Cut"],
    6: ["드론 데미지 향상", "Drone Damage Boost"],
    7: ["드론에 받은 데미지 감소", "Resistance Boost"],
    8: ["구사일생", "Cheating Death"],
    9: ["보스에게 데미지 증가", "Overload Strike"],
    19: ["탄환 증폭 실험형", "Experimental Trajectory Refined"],
    21: ["고폭 탄환", "Explosive Shell"],
  };
  for (const [id, [ko, en]] of Object.entries(expect)) {
    const l = PASSIVE_LABELS.find((x) => x.id === Number(id));
    check(`#${id} = ${ko} (${en})`, l?.ko === ko && l?.en === en, JSON.stringify(l));
  }

  console.log("\n[2] 모델 오판독 → 픽셀 판독 덮어쓰기 (2026-12-17 화로자리 제보)");
  /* 유저 스크린샷(1000018914)에서 실제로 잘못 들어간 값: 이름도 등급도 다름, 레벨만 [6,7,7,4,7] */
  const wrong: ParsedHiddenDrone = {
    label: "화로자리",
    element: "연소",
    activeLv: 7,
    level: 200,
    star: 31,
    atk: 20160,
    hp: 120960,
    passives: [
      { label: "구사일생", grade: "Purple", level: 6 },
      { label: "드론에 받은 데미지 감소", grade: "Orange", level: 7 },
      { label: "쿨타임 감축", grade: "Orange", level: 7 },
      { label: "탄환 증폭 실험형", grade: "Blue", level: 4 },
      { label: "보스에게 데미지 증가", grade: "Orange", level: 7 },
    ],
  };
  const row: DroneVisionRow = {
    frame: 0,
    y: 863,
    quality: 0.86,
    slots: [
      { index: 0, cx: 0, cy: 0, grade: "Purple", hue: 281.9, label: "고폭 탄환", templateId: 21, templateScore: 0.875, templateMargin: 0.096, level: null },
      { index: 1, cx: 0, cy: 0, grade: "Blue", hue: 199, label: "드론 데미지 향상", templateId: 6, templateScore: 0.824, templateMargin: 0.106, level: null },
      { index: 2, cx: 0, cy: 0, grade: "Purple", hue: 281.7, label: "쿨타임 감축", templateId: 5, templateScore: 0.848, templateMargin: 0.117, level: null },
      { index: 3, cx: 0, cy: 0, grade: "Green", hue: 162.3, label: "탄환 증폭 실험형", templateId: 19, templateScore: 0.899, templateMargin: 0.064, level: null },
      { index: 4, cx: 0, cy: 0, grade: "Orange", hue: 37.7, label: "구사일생", templateId: 8, templateScore: 0.851, templateMargin: 0.116, level: null },
    ],
  };
  const holder = { hidden: { drones: [wrong] } };
  const corrected = applyDroneVision([holder], [row]);
  check("보정한 드론 1기", corrected === 1, String(corrected));
  const got = wrong.passives.map((p) => `${p.label}:${p.grade}:${p.level}`).join(" / ");
  check(
    "이름·등급 = 픽셀 판독, 레벨 = 모델이 읽은 자리 순서 [6,7,7,4,7]",
    got ===
      "고폭 탄환:Purple:6 / 드론 데미지 향상:Blue:7 / 쿨타임 감축:Purple:7 / 탄환 증폭 실험형:Green:4 / 구사일생:Orange:7",
    got,
  );
  check("드론 이름·레벨·성급 등 다른 필드는 유지", wrong.label === "화로자리" && wrong.level === 200 && wrong.star === 31);

  console.log("\n[3] 실제 이미지 판독 (파일이 있을 때만)");
  const root = path.resolve(__dirname, "../..");
  const refPath = path.join(root, "attachments/2026-12-17/1000018912-1a94c97d643a469b9c96f09ae9f4939e.jpg");
  if (!fs.existsSync(refPath)) {
    console.log("  skip 참조 스크린샷 없음:", refPath);
  } else {
    const buf = fs.readFileSync(refPath);
    const res = await sharp(buf).resize({ width: 600 }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const rows = detectDronePassiveRowsFromRgb(res.data, res.info.width, res.info.height);
    check("참조 스크린샷에서 패시브 줄 1개", rows.length === 1, String(rows.length));
    if (rows.length === 1) {
      const gotRef = rows[0].slots.map((s) => `${s.label}:${s.grade}`).join(" / ");
      check(
        "5/5 계열·등급 정확",
        gotRef ===
          "고폭 탄환:Purple / 드론 데미지 향상:Blue / 쿨타임 감축:Purple / 탄환 증폭 실험형:Green / 구사일생:Orange",
        gotRef,
      );
    }
    /* analyzeDroneVision 경로(이미지 data URL → sharp 디코드 → 검출)도 확인 */
    const viaApi = await analyzeDroneVision([{ mime: "image/jpeg", data: buf.toString("base64") }]);
    check("analyzeDroneVision으로도 1줄", viaApi.length === 1 && viaApi[0].slots.length === 5, String(viaApi.length));
  }

  const videoCases: { dir: string; expect: string; grade?: string }[] = [
    {
      dir: "../../.tmp/wffix/new26_18857",
      expect: "20,9,21,11,7 | 21,6,5,19,8 | 21,20,6,11,8",
    },
    {
      dir: "../../.tmp/wffix/new26_18860",
      expect: "6,1,8,4,19 | 6,13,21,16,5 | 21,8,6,5,10",
    },
    {
      /* 2026-12-17 제보 영상 1000018916 — 드론 3기 상세(궁수자리·화로자리·거문고자리)가 모두 들어간 프레임 */
      dir: "../../.tmp/wffix/new26_18916",
      expect: "20,9,21,11,7 | 21,6,5,19,8 | 21,20,6,11,8",
      grade: "Green,Green,Orange,Orange,Orange | Purple,Blue,Purple,Green,Orange | Orange,Orange,Blue,Blue,Blue",
    },
  ];
  for (const vc of videoCases) {
    const dir = path.resolve(__dirname, vc.dir);
    if (!fs.existsSync(dir)) {
      console.log("  skip 영상 프레임 없음:", vc.dir);
      continue;
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).sort();
    const rows = await analyzeDroneVision(files.map((f) => ({ mime: "image/jpeg", data: fs.readFileSync(path.join(dir, f)).toString("base64") })));
    check(`${vc.dir.split("/").pop()} 3기 줄 검출`, rows.length === 3, String(rows.length));
    const ids = rows.map((r) => r.slots.map((s) => s.templateId).join(",")).join(" | ");
    check(`${vc.dir.split("/").pop()} 아이콘 계열 15/15`, ids === vc.expect, ids);
    const grades = rows.map((r) => r.slots.map((s) => s.grade).join(",")).join(" | ");
    const expGrade =
      vc.grade ??
      (vc.dir.includes("18857")
        ? "Green,Green,Orange,Orange,Orange | Purple,Blue,Purple,Green,Orange | Orange,Orange,Blue,Blue,Blue"
        : "Orange,Blue,Orange,Blue,Blue | Blue,Green,Orange,Green,Blue | Orange,Purple,Green,Green,Blue");
    check(`${vc.dir.split("/").pop()} 고리 등급 15/15`, grades === expGrade, grades);
  }

  console.log("\n[4] 2026-12-17 제보 영상 1000018916 — 4/5·0/5 모델 출력을 15/15 로 복구");
  {
    const dir = path.resolve(__dirname, "../../.tmp/wffix/new26_18916");
    if (!fs.existsSync(dir)) {
      console.log("  skip 영상 프레임 없음:", dir);
    } else {
      const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).sort();
      const imgs = files.map((f) => ({ mime: "image/jpeg", data: fs.readFileSync(path.join(dir, f)).toString("base64") }));
      const rows = await analyzeDroneVision(imgs);
      /* 줄 확대 판독이 돌려줬을 레벨(왼쪽부터) */
      const levels = [
        [6, 6, 6, 7, 4],
        [6, 7, 7, 4, 7],
        [6, 7, 4, 4, 4],
      ];
      rows.forEach((r, i) => r.slots.forEach((s, j) => (s.level = levels[i]?.[j] ?? null)));

      /* 유저 화면과 같은 모델 출력: 1·2번은 4칸만, 3번은 탭 카드만 읽어 패시브·공격 없음 */
      const model = sanitizeHidden({
        drones: [
          {
            label: "궁수자리",
            level: 103,
            star: 5,
            activeLv: 6,
            atk: 7220,
            hp: 43320,
            passives: [
              { label: "폭발 장전 실험형", grade: "Green", level: 6 },
              { label: "보스에게 데미지 증가", grade: "Green", level: 6 },
              { label: "고폭 탄환", grade: "Orange", level: 6 },
              { label: "물리 피해 증가", grade: "Orange", level: 7 },
            ],
          },
          {
            label: "화로자리",
            level: 200,
            star: 5,
            activeLv: 7,
            atk: 20160,
            hp: 120960,
            passives: [
              { label: "고폭 탄환", grade: "Purple", level: 6 },
              { label: "드론 데미지 향상", grade: "Blue", level: 7 },
              { label: "쿨타임 감축", grade: "Purple", level: 7 },
              { label: "탄환 증폭 실험형", grade: "Green", level: 4 },
            ],
          },
          { label: "거문고자리", level: 82, star: 5, activeLv: 2, atk: null, hp: null, passives: [] },
        ],
        droneTotals: { atk: 32521, hp: 195125 },
      });
      const holder = { hidden: model };
      check("보정 3기", applyDroneVision([holder], rows) === 3);
      const side = { position: "only" as const, hidden: model } as unknown as ParsedSide;
      const { draft } = applyHidden(emptyDraft(), side);
      const gotText = draft.dronePicks
        .filter((p) => p.id)
        .map((p) => p.passives.map((x) => `${passiveName(x.cat)}:${x.grade}:${x.level}`).join(", "))
        .join(" | ");
      check(
        "패시브 15/15 (이름·등급·레벨)",
        gotText ===
          "Experimental Quick Reload:Green:6, Overload Strike:Green:6, Explosive Shell:Orange:6, Physical Boost:Orange:7, Resistance Boost:Orange:4 | " +
            "Explosive Shell:Purple:6, Drone Damage Boost:Blue:7, Cooldown Cut:Purple:7, Experimental Trajectory Refined:Green:4, Cheating Death:Orange:7 | " +
            "Explosive Shell:Orange:6, Experimental Quick Reload:Orange:7, Drone Damage Boost:Blue:4, Physical Boost:Blue:4, Cheating Death:Blue:4",
        gotText,
      );
      const third = draft.dronePicks.filter((p) => p.id)[2];
      check("거문고자리 성급·액티브 = 25성·Lv.6 (3기 합산 역산)", third?.star === 25 && third?.activeLv === 6, `${third?.star}/${third?.activeLv}`);
    }
  }

  console.log("\n[5] 2026-12-17 1000018978 — 드론 패시브 레벨 배지 숫자 픽셀 판독(5·3·2·3·3)");
  {
    const p978 = path.join(root, "attachments/2026-12-17/1000018978-4451d6846270411b871e41aaa0205b98.jpg");
    if (!fs.existsSync(p978)) {
      console.log("  skip 스크린샷 없음:", p978);
    } else {
      const buf = fs.readFileSync(p978);
      const imgs = [{ mime: "image/jpeg", data: buf.toString("base64") }];
      const rows = await analyzeDroneVision(imgs);
      check("줄 1개", rows.length === 1, String(rows.length));
      if (rows.length === 1) {
        const levels = rows[0].slots.map((s) => s.level);
        check("5칸 레벨 = 5·3·2·3·3", levels.join(",") === "5,3,2,3,3", levels.join(","));
        const ids = rows[0].slots.map((s) => s.templateId).join(",");
        check("5칸 계열 확인(23종 템플릿)", rows[0].slots.every((s) => s.templateId !== null), ids);
        check("5칸 등급 확인(고리 색)", rows[0].slots.every((s) => s.grade !== null), rows[0].slots.map((s) => s.grade).join(","));
      }
      /* 모델이 레벨을 7로 잘못 읽어도 픽셀 값이 이긴다 — 성급(합)이 흔들리지 않아야 한다 */
      const model = sanitizeHidden({
        drones: [
          {
            label: "극락조자리",
            level: 144,
            star: 16,
            activeLv: 4,
            atk: null,
            hp: null,
            passives: rows[0].slots.map((s) => ({ label: s.label, grade: s.grade, level: 7 })),
          },
        ],
      });
      const holder = { hidden: model };
      check("픽셀 보정 1기", applyDroneVision([holder], rows) === 1);
      check(
        "모델이 7로 읽은 레벨을 픽셀 5·3·2·3·3 으로 교체",
        model.drones[0].passives.map((p) => p.level).join(",") === "5,3,2,3,3",
        model.drones[0].passives.map((p) => p.level).join(","),
      );
    }
  }

  console.log("\n[6] 2026-12-22 19640 영상 — 드론 3기 15/15칸 · 성급 24·22·27성 (F1·F2)");
  {
    const fx = ["19640-drone-1.jpg", "19640-drone-2.jpg", "19640-drone-3.jpg"];
    const paths = fx.map((f) => path.join(__dirname, "fixtures", f));
    if (!paths.every((p) => fs.existsSync(p))) {
      console.log("  skip 19640 픽스처 없음");
    } else {
      const imgs = paths.map((p) => ({ mime: "image/jpeg", data: fs.readFileSync(p).toString("base64") }));
      const rows = await analyzeDroneVision(imgs);
      check(`드론 줄 3개 (${rows.length})`, rows.length === 3, String(rows.length));
      /* 픽셀 배지가 못 읽은 레벨은 줄 확대 판독(readRowLevels)이 채워 준다 — 19640 실제 레벨 */
      const levels = [
        [4, 6, 5, 2, 7],
        [2, 7, 3, 4, 6],
        [5, 5, 6, 7, 4],
      ];
      rows.forEach((r, i) => r.slots.forEach((s, j) => {
        if (s.level === null) s.level = levels[i]?.[j] ?? null;
      }));
      const gotIds = rows.map((r) => r.slots.map((s) => `${s.templateId}:${s.grade}:${s.level}`).join(",")).join(" | ");
      check(
        `15/15 계열·등급·레벨 (${gotIds})`,
        gotIds ===
          "8:Orange:4,23:Green:6,12:Green:5,15:Green:2,21:Green:7 | 5:Green:2,8:Purple:7,21:Blue:3,9:Green:4,18:Green:6 | 9:Green:5,20:Orange:5,8:Orange:6,21:Blue:7,15:Green:4",
        gotIds,
      );

      /* 모델 응답: 19640 스샷처럼 궁수자리 첫 칸을 건너뛰고 4칸만, 이름·등급도 오독 */
      const model = sanitizeHidden({
        drones: [
          {
            label: "궁수자리",
            element: "연소",
            level: 133,
            activeLv: 5,
            star: null,
            atk: null,
            hp: null,
            passives: [
              { label: "드론 데미지 향상", grade: "Orange", level: 6 },
              { label: "쿨타임 감축", grade: "Orange", level: 5 },
              { label: "고폭 탄환", grade: "Purple", level: 2 },
              { label: "폭발 장전", grade: "Orange", level: 7 },
            ],
          },
          {
            label: "화로자리",
            element: "연소",
            level: 185,
            activeLv: 5,
            star: null,
            atk: null,
            hp: null,
            passives: [
              { label: "쿨타임 감축", grade: "Orange", level: 2 },
              { label: "구사일생", grade: "Purple", level: 7 },
              { label: "고폭 탄환", grade: "Blue", level: 3 },
              { label: "보스에게 데미지 증가", grade: "Orange", level: 4 },
              { label: "탄도 개량", grade: "Green", level: 6 },
            ],
          },
          {
            label: "거문고자리",
            element: "연소",
            level: 133,
            activeLv: 6,
            star: null,
            atk: null,
            hp: null,
            passives: [
              { label: "보스에게 데미지 증가", grade: "Green", level: 5 },
              { label: "폭발 장전 실험형", grade: "Orange", level: 5 },
              { label: "구사일생", grade: "Orange", level: 6 },
              { label: "고폭 탄환", grade: "Blue", level: 7 },
            ],
          },
        ],
        droneTotals: null,
      });
      const holder = { hidden: model };
      check("보정 3기", applyDroneVision([holder], rows) === 3);
      const side = { position: "only" as const, name: "열정의나나핑", hidden: model } as unknown as ParsedSide;
      const { draft, notes } = applyHidden(emptyDraft(), side);
      const picks = draft.dronePicks.filter((p) => p.id);
      const gotText = picks
        .map((p) => p.passives.map((x) => `${passiveName(x.cat)}:${x.grade}:${x.level}`).join(", "))
        .join(" | ");
      check(
        `패시브 15/15 (이름·등급·레벨) (${gotText})`,
        gotText ===
          "Cheating Death:Orange:4, Energy Boost:Green:6, Tracking Bomb:Green:5, Raging Assault:Green:2, Explosive Shell:Green:7 | " +
            "Cooldown Cut:Green:2, Cheating Death:Purple:7, Explosive Shell:Blue:3, Overload Strike:Green:4, Trajectory Refined:Green:6 | " +
            "Overload Strike:Green:5, Experimental Quick Reload:Orange:5, Cheating Death:Orange:6, Explosive Shell:Blue:7, Raging Assault:Green:4",
        gotText,
      );
      check(
        `성급 24·22·27성 (${picks.map((p) => p.star).join("·")})`,
        picks.map((p) => p.star).join("·") === "24·22·27",
        JSON.stringify(picks.map((p) => ({ star: p.star, est: p.starEstimated, act: p.activeLv }))),
      );
      check("패시브 5/5 확정 → 미확정 노트 없음", !notes.some((n) => n.includes("칸만 확정")), JSON.stringify(notes));
      /* 4칸 모델 응답이 5칸으로 복구됐고, 모델 값이 다른 칸(2번째)에 붙지 않았다 — 레벨 6은 1번째 칸 구사일생 */
      check(
        "4칸 모델 응답 인덱스 병합 없음 (첫 칸 구사일생 Orange 4)",
        picks[0].passives[0]?.cat === 7 && picks[0].passives[0]?.grade === "Orange" && picks[0].passives[0]?.level === 4,
        JSON.stringify(picks[0].passives[0]),
      );
    }
  }

  console.log("\n[7] F3 — 같은 이름 중복 dedupe 금지 · 슬롯 순서 보존 · placeholder 유지");
  {
    const h = sanitizeHidden({
      drones: [
        {
          label: "궁수자리",
          passives: [
            { label: "고폭 탄환", grade: "Green", level: 3 },
            { label: "고폭 탄환", grade: "Blue", level: 4 },
            { label: "구사일생", grade: null, level: 5 },
            { label: "", grade: "Purple", level: 2 },
          ],
        },
      ],
    });
    const ps = h.drones[0].passives;
    const pt = ps.map((p) => `${p.label}:${p.grade}:${p.level}`).join(",");
    check(`4칸 그대로 — 중복 이름 2칸 유지 (${pt})`, ps.length === 4, pt);
    check(
      "순서·등급·레벨 보존 + 빈 이름 placeholder",
      pt === "고폭 탄환:Green:3,고폭 탄환:Blue:4,구사일생:null:5,:Purple:2",
      pt,
    );

    /* applyHidden: 중복 cat·등급/레벨 없는 칸을 조용히 버리지 않는다 — 5칸 골격 유지 + 'k/5칸만 확정' */
    const side = {
      position: "only" as const,
      hidden: {
        ownerName: null,
        spirits: [],
        sentinelLabel: null,
        sentinelLevel: null,
        sentinelPassives: [],
        droneTotals: null,
        drones: [
          {
            label: "궁수자리",
            element: null,
            level: 133,
            activeLv: 5,
            star: null,
            atk: null,
            hp: null,
            passives: [
              { label: "고폭 탄환", grade: "Green" as const, level: 3 },
              { label: "고폭 탄환", grade: "Blue" as const, level: 4 },
              { label: "구사일생", grade: null, level: 5 },
              { label: "", grade: "Purple" as const, level: 2 },
            ],
          },
        ],
      },
    } as unknown as ParsedSide;
    const { draft, notes } = applyHidden(emptyDraft(), side);
    const pick = draft.dronePicks.find((p) => p.id);
    const dt = (pick?.passives ?? []).map((q) => `${q.cat}:${q.grade}:${q.level}`).join(",");
    check(`applyHidden 4칸 유지 (${dt})`, pick?.passives.length === 4, dt);
    check(
      "중복 cat 2칸 유지 · placeholder(등급 null) 유지 (칸 삭제 없음)",
      dt === "20:Green:3,20:Blue:4,7:null:5,null:Purple:2",
      dt,
    );
    check("5칸 미달 노트 'k/5칸만 확정'", notes.some((n) => n.includes("2/5칸만 확정")), JSON.stringify(notes));
    check("placeholder 가 섞여 성급 합(=16) 을 확정으로 덮지 않음", pick?.star !== 16, String(pick?.star));
  }

  console.log("");
  if (failed) {
    console.log(`결과: ${failed}건 실패`);
    process.exit(1);
  }
  console.log("결과: 드론 패시브 픽셀 판독 보정 전부 통과");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
