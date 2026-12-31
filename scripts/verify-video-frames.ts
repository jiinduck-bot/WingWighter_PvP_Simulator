/**
 * 동영상 프레임 추출의 순수 계산 검증 (DOM 없이 돌릴 수 있는 부분).
 *
 *   npx tsx scripts/verify-video-frames.ts
 *
 * 실제 <video> 디코딩·seek·canvas 인코딩은 브라우저에서만 돌기 때문에
 * 여기서는 샘플 시각 배치·장면 선택 간격·예산 계산 규칙을 확인한다.
 */

import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_TOTAL_BYTES,
  DEFAULT_TOTAL_CHARS,
  SCAN_LIMIT,
  type ScanSample,
  evenlyPick,
  estimateBytes,
  resolveFrameTimes,
  sampleTimes,
  scanInterval,
} from "../src/lib/video-frames";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function spacing(times: number[]): number[] {
  return times.slice(1).map((t, i) => Math.round((t - times[i]) * 1000) / 1000);
}

console.log("\n[1] 샘플 간격은 0.4~0.8초 (스캔 상한에 걸리는 긴 영상은 전체 구간 균등 배치)");
for (const duration of [1, 2, 3, 5, 8, 10, 15, 19, 20, 30, 60, 180]) {
  const times = sampleTimes(duration);
  const gaps = spacing(times);
  const min = Math.min(...gaps);
  const max = Math.max(...gaps);
  // 15초를 넘으면 36장으로 0.8초 간격을 지킬 수 없다 → 끝까지 고르게 훑는 쪽을 택한다.
  const spread = times.length === SCAN_LIMIT && times[times.length - 1] >= duration * 0.9;
  check(
    `${duration}초 영상 → ${times.length}장, 간격 ${min}~${max}초`,
    times.length >= 1 && times.length <= SCAN_LIMIT && min >= 0.39 && (max <= 0.81 || spread),
    JSON.stringify(gaps),
  );
}

console.log("\n[2] 긴 영상은 스캔 상한 안에서 전체 구간을 훑는다");
{
  const times = sampleTimes(60);
  check(`60초 → ${times.length}장 (상한 ${SCAN_LIMIT})`, times.length === SCAN_LIMIT);
  check("첫 샘플이 앞쪽", times[0] < 5, String(times[0]));
  check("끝 샘플이 뒤쪽", times[times.length - 1] > 55, String(times[times.length - 1]));
}

console.log("\n[3] 0초 페이드인/마지막 프레임 잘림 회피");
{
  const times = sampleTimes(4);
  check("첫 샘플 > 0", times[0] > 0, String(times[0]));
  check("마지막 샘플 < 길이", times[times.length - 1] < 4, String(times[times.length - 1]));
  check("0/NaN 길이는 빈 배열", sampleTimes(0).length === 0 && sampleTimes(Number.NaN).length === 0);
}

console.log("\n[4] 장수 축소는 양 끝을 살려 균등하게");
{
  const ten = Array.from({ length: 10 }, (_, i) => i);
  const eight = evenlyPick(ten, 8);
  check("10 → 8장", eight.length === 8, String(eight.length));
  check("첫 장면 유지", eight[0] === 0);
  check("마지막 장면 유지", eight[eight.length - 1] === 9);
  check("순서 유지", eight.every((v, i) => i === 0 || v > eight[i - 1]));
  check("요청 장수가 더 많으면 그대로", evenlyPick(ten, 12).length === 10);
  check("0장 요청은 빈 배열", evenlyPick(ten, 0).length === 0);
}

console.log("\n[5] 예산: 3.5MB 바이트 · 4.1M 문자 안이면 Vercel 4.5MB 본문 아래");
{
  const byteLimit = estimateBytes(DEFAULT_TOTAL_CHARS);
  check(
    `문자 ${DEFAULT_TOTAL_CHARS.toLocaleString()}자 ≈ ${Math.round(byteLimit / 1000).toLocaleString()}KB ≤ 기본 바이트 상한 ${Math.round(
      DEFAULT_TOTAL_BYTES / 1000,
    ).toLocaleString()}KB`,
    byteLimit <= DEFAULT_TOTAL_BYTES,
  );
  check(
    "4.1M 문자 + JSON 봉투 < 4.5MB",
    DEFAULT_TOTAL_CHARS + 64 * 1024 < 4_500_000,
    `${DEFAULT_TOTAL_CHARS + 64 * 1024}`,
  );
  check("간격 계산은 비정상 입력에서도 0.6초", scanInterval(0) === 0.6 && scanInterval(-5) === 0.6);
}

console.log("\n[6] 프레임 선택: 완만한 스크롤도 영상 전체를 고르게 덮는다");
{
  const n = 30;
  const marks = (step: number) => {
    const s = new Uint8ClampedArray(16 * 24);
    s.fill(Math.round(step) % 256);
    return s;
  };
  // 0.4초마다 조금씩(3)만 바뀌는 스크롤 → 장면 임계값(10)으로는 하나도 안 걸리던 케이스
  const drifting = Array.from({ length: n }, (_, i) => ({ at: 0.2 + i * 0.4, sig: marks(i * 3) }));
  const picked = resolveFrameTimes(drifting, 12);
  check(`완만한 스크롤 → ${picked.length}장`, picked.length === 12 && picked.length <= 12, String(picked.length));
  check("첫 장이 앞 20% 안", picked[0] <= 0.2 + n * 0.4 * 0.2, String(picked[0]));
  check("마지막 장이 뒤 20% 안", picked[picked.length - 1] >= 0.2 + n * 0.4 * 0.8, String(picked[picked.length - 1]));
  check("시각 순서 유지", picked.every((t, i) => i === 0 || t > picked[i - 1]));
  check("간격이 고르다(최대/최소 < 2.5)", (() => {
    const gaps = picked.slice(1).map((t, i) => t - picked[i]);
    return Math.max(...gaps) / Math.min(...gaps) < 2.5;
  })());

  // 정지 화면만 있는 영상은 1장으로 줄어든다(용량 절약)
  const still = Array.from({ length: n }, (_, i) => ({ at: 0.2 + i * 0.4, sig: marks(40) }));
  const stillPicked = resolveFrameTimes(still, 12);
  check(`정지 화면 → ${stillPicked.length}장`, stillPicked.length === 1, String(stillPicked.length));

  // 장면이 몇 번만 바뀌면 바뀐 장면 수만큼
  const cuts = Array.from({ length: n }, (_, i) => ({ at: 0.2 + i * 0.4, sig: marks(Math.floor(i / 8) * 60) }));
  const cutPicked = resolveFrameTimes(cuts, 12);
  check(`장면 4개 → ${cutPicked.length}장`, cutPicked.length >= 3 && cutPicked.length <= 4, String(cutPicked.length));

  check("maxFrames=1 이면 1장", resolveFrameTimes(drifting, 1).length === 1);
  check("샘플 0개면 0장", resolveFrameTimes([], 12).length === 0);
  check("샘플보다 큰 maxFrames 는 샘플 수만큼", resolveFrameTimes(drifting.slice(0, 3), 12).length <= 3);
}

console.log("\n[7] 실측 서명 20106 (2026-12-31) — 면적 평균 서명이면 프로필 3표본이 1그룹, 비교창 ≥18장 · 최대 간격 ≤2.0초");
{
  /* 영상 1000020106 60표본의 32×48 면적 평균(PIL BILINEAR) 서명 — 새 graySignature(2배 단계 축소)의 근사.
     v5.4 이전(단일 33.75배 축소=에일리어싱)으로는 같은 프로필이 3그룹(0.43·1.30·33.32)으로 쪼개져
     비교창이 14장까지 밀리고 4~5초 공백이 생겼다(work/diag-20106/REPORT.md). */
  const fx = loadFixture("20106-frame-signatures.json");
  const picked = resolveFrameTimes(fx.samples, 26);
  const profile = picked.filter((t) => [0.43, 1.3, 33.32].some((p) => Math.abs(t - p) <= 0.05));
  const cmp = picked.filter((t) => t >= 3.0 && t <= 32.5);
  const gaps = cmp.slice(1).map((t, i) => t - cmp[i]);
  const maxGap = gaps.length ? Math.max(...gaps) : Number.POSITIVE_INFINITY;
  check(`장수 26 · 시각 순서 유지 (${picked.length}장)`, picked.length === 26 && picked.every((t, i) => i === 0 || t > picked[i - 1]), String(picked.length));
  check(`프로필 3표본(0.43·1.30·33.32) → 1그룹 · 1장 (${profile.length}장: ${profile.map((t) => t.toFixed(2)).join(",")})`, profile.length === 1);
  check(`비교창 스크롤 ≥18장 (${cmp.length}장)`, cmp.length >= 18, String(cmp.length));
  check(`비교창 최대 간격 ≤2.0초 (${maxGap.toFixed(2)}초)`, maxGap <= 2.0, String(maxGap));
  check("비교창이 맨 위~맨 아래까지 덮는다(첫 ≤3.1초 · 끝 ≥32.3초)", cmp.length > 0 && cmp[0] <= 3.1 && cmp[cmp.length - 1] >= 32.3);
}

console.log("\n[8] 실측 서명 20065 (2026-12-31) — 기혼 팝업이 여러 홀드로 쪼개져도 1그룹, 비교창 ≥18장 · 최대 간격 ≤2.0초");
{
  const fx = loadFixture("20065-frame-signatures.json");
  const picked = resolveFrameTimes(fx.samples, 26);
  const cmp = picked.filter((t) => t >= 2.8 && t <= 31.0);
  const gaps = cmp.slice(1).map((t, i) => t - cmp[i]);
  const maxGap = gaps.length ? Math.max(...gaps) : Number.POSITIVE_INFINITY;
  check(`장수 26 (${picked.length}장)`, picked.length === 26, String(picked.length));
  check(`비교창 스크롤 ≥18장 (${cmp.length}장)`, cmp.length >= 18, String(cmp.length));
  check(`비교창 최대 간격 ≤2.0초 (${maxGap.toFixed(2)}초)`, maxGap <= 2.0, String(maxGap));
  check(
    "프로필 5표본(0.40·1.21·31.74·38.17·42.18) → 1그룹 · 1장",
    picked.filter((t) => [0.4, 1.21, 31.74, 38.17, 42.18].some((p) => Math.abs(t - p) <= 0.05)).length === 1,
  );
}

console.log("\n[9] 기기·리샘플러 편차(v5.5 서명의 중간 축소 NEAREST/BOX) — 프로필 1장 · 비교창 ≥18장 · 최대 간격 ≤2.0초 · 양끝 미침식");
{
  /* v5.5 graySignature 는 2배 단계로만 줄인 뒤 JS 박스 평균을 낸다. 중간 축소 필터가 무엇이든(Android GPU 의
     단일 빌리니어 탭에 가까운 NEAREST 포함) 같은 결과가 나와야 한다. 아래 fixture 는 실제 프레임에서
     중간 축소 필터만 NEAREST / BOX 로 바꿔 만든 서명이다. */
  const cases: {
    file: string;
    lo: number;
    hi: number;
    firstAt: number;
    lastAt: number;
    profile: number[];
    holds: number[];
  }[] = [
    { file: "20106-frame-signatures-nearest.json", lo: 3.0, hi: 32.5, firstAt: 3.03, lastAt: 32.45, profile: [0.43, 1.3, 33.32], holds: [35.05, 37.64, 39.37] },
    { file: "20106-frame-signatures-box.json", lo: 3.0, hi: 32.5, firstAt: 3.03, lastAt: 32.45, profile: [0.43, 1.3, 33.32], holds: [35.05, 37.64, 39.37] },
    { file: "20065-frame-signatures-nearest.json", lo: 2.8, hi: 31.0, firstAt: 2.81, lastAt: 30.93, profile: [0.4, 1.21, 31.74, 38.17, 42.18], holds: [33.34, 34.95, 36.56] },
    { file: "20065-frame-signatures-box.json", lo: 2.8, hi: 31.0, firstAt: 2.81, lastAt: 30.93, profile: [0.4, 1.21, 31.74, 38.17, 42.18], holds: [33.34, 34.95, 36.56] },
  ];
  for (const c of cases) {
    const fx = loadFixture(c.file);
    const picked = resolveFrameTimes(fx.samples, 26);
    const cmp = picked.filter((t) => t >= c.lo && t <= c.hi);
    const gaps = cmp.slice(1).map((t, i) => t - cmp[i]);
    const maxGap = gaps.length ? Math.max(...gaps) : Number.POSITIVE_INFINITY;
    const profile = picked.filter((t) => c.profile.some((p) => Math.abs(t - p) <= 0.05));
    const has = (t: number) => picked.some((x) => Math.abs(x - t) <= 0.05);
    check(`${c.file} · 장수 26 (${picked.length}장)`, picked.length === 26, String(picked.length));
    check(`${c.file} · 프로필 → 1장 (${profile.map((t) => t.toFixed(2)).join(",")})`, profile.length === 1);
    check(`${c.file} · 비교창 ≥18장 (${cmp.length}장)`, cmp.length >= 18, String(cmp.length));
    check(`${c.file} · 최대 간격 ≤2.0초 (${maxGap.toFixed(2)}초)`, maxGap <= 2.0, String(maxGap));
    check(`${c.file} · 양끝 미침식 (첫 ${cmp[0]?.toFixed(2)} · 끝 ${cmp[cmp.length - 1]?.toFixed(2)})`, has(c.firstAt) && has(c.lastAt));
    check(
      `${c.file} · 드론·기혼 화면 유지 (${c.holds.map((t) => (has(t) ? t.toFixed(2) : "✗" + t.toFixed(2))).join(",")})`,
      c.holds.every(has),
    );
  }
}

console.log(failed === 0 ? "\n동영상 프레임 계산 검증 통과 ✅\n" : `\n실패 ${failed}건 ❌\n`);
process.exit(failed === 0 ? 0 : 1);

function loadFixture(name: string): { samples: ScanSample[] } {
  const file = path.join(__dirname, "fixtures", name);
  const doc = JSON.parse(fs.readFileSync(file, "utf8")) as { times: number[]; signatures: string[] };
  const samples: ScanSample[] = doc.times.map((at, i) => ({
    at,
    sig: new Uint8ClampedArray(Buffer.from(doc.signatures[i], "base64")),
  }));
  return { samples };
}
