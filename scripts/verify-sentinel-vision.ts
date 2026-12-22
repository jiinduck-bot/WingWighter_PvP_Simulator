/**
 * 센티넬 패시브 4칸 픽셀 판독 보정 검증
 *
 *   npx tsx scripts/verify-sentinel-vision.ts
 *
 * 확인하는 것:
 *  [1] 계열 템플릿 3종(센티넬 강화·치료 강화·치료 약화)이 2026-12-17 유저 확인값과 같은지
 *  [2] 실제 영상 1000018960 센티넬 화면 픽스처에서 4칸을 찾아 등급(파랑/주황)과 계열을 맞추는지
 *      — 유저 확인: ①센티넬 강화 Blue10 ②센티넬 강화 Orange10 ③치료 강화 Orange10 ④치료 약화 Orange10
 *  [3] 모델이 화살표 방향을 뒤집어 읽은 경우(②센티넬 약화·④치료 강화) 픽셀이 바로잡는지,
 *      레벨은 모델 값을 유지하는지
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  SENTINEL_LABELS,
  SENTINEL_VISION_WIDTH,
  analyzeSentinelVision,
  applySentinelVision,
  detectSentinelRowsFromRgb,
} from "../src/lib/sentinel-vision";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function main() {
  console.log("[1] 계열 템플릿 (18계열 전종)");
  const want = ["치료 약화", "치료 강화", "센티넬 약화", "센티넬 강화"];
  check(`템플릿 18개 (${SENTINEL_LABELS.length})`, SENTINEL_LABELS.length === 18, String(SENTINEL_LABELS.length));
  want.forEach((ko, i) => check(`#${i + 1} = ${ko}`, SENTINEL_LABELS[i]?.ko === ko, SENTINEL_LABELS[i]?.ko));
  const grps = SENTINEL_LABELS.map((l) => (l as { grp?: number }).grp);
  check(`계열 번호 내림차순 18..1 (${grps.slice(0, 3).join(",")}…)`, grps.every((g, i) => g === 18 - i), grps.join(","));

  const fixture = path.join("scripts", "fixtures", "sentinel-18960.jpg");
  if (!fs.existsSync(fixture)) {
    console.log("  skip 실제 이미지 — 픽스처 없음");
  } else {
    console.log("\n[2] 실제 영상 1000018960 센티넬 화면 (4칸)");
    const buf = fs.readFileSync(fixture);
    const res = await sharp(buf)
      .resize({ width: SENTINEL_VISION_WIDTH })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const rows = detectSentinelRowsFromRgb(res.data, res.info.width, res.info.height);
    check(`줄 검출 (${rows.length})`, rows.length === 1, String(rows.length));
    const slots = rows[0]?.slots ?? [];
    check(`4칸 (${slots.length})`, slots.length === 4, String(slots.length));
    const labels = slots.map((s) => s.label).join("·");
    check(`계열 ${want.join("·")} (${labels})`, labels === "센티넬 강화·센티넬 강화·치료 강화·치료 약화", labels);
    const grades = slots.map((s) => s.grade).join("·");
    check(`등급 Blue·Orange·Orange·Orange (${grades})`, grades === "Blue·Orange·Orange·Orange", grades);

    console.log("\n[3] 모델이 뒤집어 읽은 4칸 → 픽셀 보정 (레벨 유지)");
    const images = [{ mime: "image/jpeg", data: buf.toString("base64") }];
    const visionRows = await analyzeSentinelVision(images);
    const player = {
      hidden: {
        sentinelPassives: [
          { label: "센티넬 강화", grade: "Blue" as const, level: 10 },
          { label: "센티넬 약화", grade: "Orange" as const, level: 10 },
          { label: "치료 강화", grade: "Orange" as const, level: 10 },
          { label: "치료 강화", grade: "Orange" as const, level: 10 },
        ],
      },
    };
    const corrected = applySentinelVision([player], visionRows);
    const after = player.hidden.sentinelPassives.map((p) => `${p.label}:${p.grade}:${p.level}`).join(" · ");
    check(`보정 2칸 (${corrected})`, corrected === 2, String(corrected));
    check(
      `최종 = 유저 확인값 (${after})`,
      after === "센티넬 강화:Blue:10 · 센티넬 강화:Orange:10 · 치료 강화:Orange:10 · 치료 약화:Orange:10",
      after,
    );

    /* 같은 화면에서 계열을 못 본 줄(배지 줄 등)이 섞여도 계열 있는 줄을 골라 합치는지 */
    const badgeRow = {
      frame: 0,
      y: 1024,
      quality: 0.1,
      slots: [
        { index: 0, cx: 126, cy: 1024, grade: null, hue: null, label: null, templateId: null, templateScore: 0, templateMargin: 0 },
        { index: 1, cx: 233, cy: 1023, grade: null, hue: null, label: null, templateId: null, templateScore: 0, templateMargin: 0 },
        { index: 2, cx: 340, cy: 1025, grade: null, hue: null, label: null, templateId: null, templateScore: 0, templateMargin: 0 },
        { index: 3, cx: 447, cy: 1025, grade: null, hue: null, label: null, templateId: null, templateScore: 0, templateMargin: 0 },
      ],
    };
    const player2 = {
      hidden: {
        sentinelPassives: [
          { label: "센티넬 강화", grade: "Blue" as const, level: 10 },
          { label: "센티넬 약화", grade: "Orange" as const, level: 10 },
          { label: "치료 강화", grade: "Orange" as const, level: 10 },
          { label: "치료 강화", grade: "Orange" as const, level: 10 },
        ],
      },
    };
    applySentinelVision([player2], [badgeRow, ...visionRows]);
    const after2 = player2.hidden.sentinelPassives.map((p) => p.label).join("·");
    check(`줄이 섞여도 계열 보정 (${after2})`, after2 === "센티넬 강화·센티넬 강화·치료 강화·치료 약화", after2);

    /* 어두운 프레임(페이드·저휘도 JPEG)에서도 4칸을 집는지 — 영상 프레임은 밝기가 들쭉날쭉하다 */
    const dim = path.join("scripts", "fixtures", "sentinel-18960-dim.jpg");
    if (fs.existsSync(dim)) {
      const dres = await sharp(fs.readFileSync(dim))
        .resize({ width: SENTINEL_VISION_WIDTH })
        .toColourspace("srgb")
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const drow = detectSentinelRowsFromRgb(dres.data, dres.info.width, dres.info.height)[0];
      const dtext = (drow?.slots ?? []).map((s) => `${s.label ?? "-"}/${s.grade ?? "-"}`).join(" · ");
      check(
        `어두운 프레임도 4칸 정확 (${dtext})`,
        dtext === "센티넬 강화/Blue · 센티넬 강화/Orange · 치료 강화/Orange · 치료 약화/Orange",
        dtext,
      );
    }
  }

  /* ── [4] 전체화면 스크린샷(945×2048 → 600정규화) — 2026-12-18 이후 UI ──
     줄 간격이 0.12W 로 좁고(육각끼리 거의 붙음), 줄 맨 앞에 고유 스킬 아이콘(배지 5)이
     함께 놓여 5칸으로 보인다. 패시브 4칸(배지 10)만 골라 낸다.
     · 1000019131 아크 라이트: 유저 제보 — 모델이 전부 센티넬 강화/약화로 읽었다.
     · 1000018976 신속한 깃털: 도감 도장과 같은 18계열 아이콘이 큰 화면에서 나오는지. */
  const shots: { file: string; title: string; want: string; model: { label: string; grade: "Orange" | "Purple" | "Blue" }[] }[] = [
    {
      file: "sentinel-18931.jpg",
      title: "1000019131 아크 라이트 Lv.150",
      want: "치료 강화/Orange · 치료 강화/Purple · 명중률/Purple · 치료 약화/Orange",
      model: [
        { label: "센티넬 강화", grade: "Orange" },
        { label: "센티넬 강화", grade: "Purple" },
        { label: "센티넬 약화", grade: "Purple" },
        { label: "센티넬 약화", grade: "Orange" },
      ],
    },
    {
      file: "sentinel-18976.jpg",
      title: "1000018976 신속한 깃털 Lv.80",
      want: "크리티컬률/Purple · 공격력/Blue · 연소 강화/Blue · 크리티컬 피해/Blue",
      model: [
        { label: "센티넬 강화", grade: "Purple" },
        { label: "센티넬 강화", grade: "Blue" },
        { label: "센티넬 약화", grade: "Blue" },
        { label: "센티넬 약화", grade: "Blue" },
      ],
    },
  ];
  for (const s of shots) {
    const file = path.join("scripts", "fixtures", s.file);
    if (!fs.existsSync(file)) continue;
    console.log(`\n[4] 전체화면 스크린샷 ${s.title}`);
    const buf = fs.readFileSync(file);
    const res = await sharp(buf)
      .resize({ width: SENTINEL_VISION_WIDTH })
      .toColourspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const rows = detectSentinelRowsFromRgb(res.data, res.info.width, res.info.height);
    check(`줄 검출 (${rows.length})`, rows.length === 1, String(rows.length));
    const slots = rows[0]?.slots ?? [];
    check(`4칸 (${slots.length})`, slots.length === 4, String(slots.length));
    const text = slots.map((x) => `${x.label ?? "-"}/${x.grade ?? "-"}`).join(" · ");
    check(`판독 ${s.want} (${text})`, text === s.want, text);

    const visionRows = await analyzeSentinelVision([{ mime: "image/jpeg", data: buf.toString("base64") }]);
    const player = {
      hidden: {
        sentinelPassives: s.model.map((m) => ({ label: m.label, grade: m.grade, level: 10 })),
      },
    };
    const corrected = applySentinelVision([player], visionRows);
    const after = player.hidden.sentinelPassives.map((p) => `${p.label}:${p.grade}:${p.level}`).join(" · ");
    const wantAfter = slots.map((x) => `${x.label}:${x.grade}:10`).join(" · ");
    check(`모델 오독(${s.model.map((m) => m.label).join("·")}) → 픽셀 보정 ${corrected}칸`, corrected === 4, String(corrected));
    check(`최종 (${after})`, after === wantAfter, after);
  }

  /* ── [5] 2026-12-22 19640 영상 센티넬 — 아이콘 덩어리가 상·하로 갈려 중심이 ±11px 어긋나던 사례(F4) ──
     실제: 격노의 살육 Lv.147 — ①치료 강화 Orange 10 ②치료 약화 Orange 10
           ③치료 강화 Blue 10 ④치료 강화 Purple 10
     스샷 19641 모델 오독: ③센티넬 강화 주황 · ④센티넬 약화 보라 → 픽셀이 ③④를 교정 */
  {
    const f19640 = path.join("scripts", "fixtures", "19640-sentinel.jpg");
    if (!fs.existsSync(f19640)) {
      console.log("\n  skip 19640 센티넬 픽스처 없음");
    } else {
      console.log("\n[5] 2026-12-22 19640 영상 센티넬 (격노의 살육 Lv.147) — 4/4칸 정확");
      const buf = fs.readFileSync(f19640);
      const res = await sharp(buf)
        .resize({ width: SENTINEL_VISION_WIDTH })
        .toColourspace("srgb")
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const rows = detectSentinelRowsFromRgb(res.data, res.info.width, res.info.height);
      check(`줄 검출 (${rows.length})`, rows.length === 1, String(rows.length));
      const slots = rows[0]?.slots ?? [];
      const text = slots.map((x) => `${x.label ?? "-"}/${x.grade ?? "-"}/${x.level ?? "-"}`).join(" · ");
      check(
        `4칸 정확: 치료 강화/O/10 · 치료 약화/O/10 · 치료 강화/B/10 · 치료 강화/P/10 (${text})`,
        text === "치료 강화/Orange/10 · 치료 약화/Orange/10 · 치료 강화/Blue/10 · 치료 강화/Purple/10",
        text,
      );

      const visionRows = await analyzeSentinelVision([{ mime: "image/jpeg", data: buf.toString("base64") }]);
      const player = {
        hidden: {
          sentinelPassives: [
            { label: "치료 강화", grade: "Orange" as const, level: 10 },
            { label: "치료 약화", grade: "Orange" as const, level: 10 },
            { label: "센티넬 강화", grade: "Orange" as const, level: 10 },
            { label: "센티넬 약화", grade: "Purple" as const, level: 10 },
          ],
        },
      };
      const corrected = applySentinelVision([player], visionRows);
      const after = player.hidden.sentinelPassives.map((p) => `${p.label}:${p.grade}:${p.level}`).join(" · ");
      check(`스샷 19641 오독 2칸 교정 (${corrected})`, corrected === 2, String(corrected));
      check(
        `최종 (${after})`,
        after === "치료 강화:Orange:10 · 치료 약화:Orange:10 · 치료 강화:Blue:10 · 치료 강화:Purple:10",
        after,
      );
    }
  }

  console.log(failed === 0 ? "\n결과: 센티넬 패시브 픽셀 판독 전부 통과" : `\n결과: ${failed}건 실패`);  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
