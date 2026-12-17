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

  const videoCases: { dir: string; expect: string }[] = [
    {
      dir: "../../.tmp/wffix/new26_18857",
      expect: "20,9,21,11,7 | 21,6,5,19,8 | 21,20,6,11,8",
    },
    {
      dir: "../../.tmp/wffix/new26_18860",
      expect: "6,1,8,4,19 | 6,13,21,16,5 | 21,8,6,5,10",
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
      vc.dir.includes("18857")
        ? "Green,Green,Orange,Orange,Orange | Purple,Blue,Purple,Green,Orange | Orange,Orange,Blue,Blue,Blue"
        : "Orange,Blue,Orange,Blue,Blue | Blue,Green,Orange,Green,Blue | Orange,Purple,Green,Green,Blue";
    check(`${vc.dir.split("/").pop()} 고리 등급 15/15`, grades === expGrade, grades);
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
