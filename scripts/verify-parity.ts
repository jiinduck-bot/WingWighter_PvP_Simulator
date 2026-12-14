/**
 * 엔진 동일성 검증 — Next.js 포팅본(src/lib/sim-engine.ts)이
 * 미니앱 원본(mini-apps/wingfighter-pvp-sim/index.html)의 WF-ENGINE과
 * 완전히 같은 숫자를 내는지 확인한다.
 *
 *   npm run verify
 *
 * 원본 HTML에서 WF-ENGINE 블록을 그대로 잘라 실행하고, 모든 프리셋에 대해
 * 매치업 전체(프로필·4분기·40초 시계열·역전 처방)를 값 단위로 대조한다.
 */

import fs from "node:fs";
import path from "node:path";
import * as TS from "../src/lib/sim-engine";

type AnyObj = Record<string, unknown>;

interface Diff {
  path: string;
  a: unknown;
  b: unknown;
}

const PRESET_IDS = ["real", "real2", "real3", "real4", "real5", "real6", "real7", "real8", "real9", "real10", "rage", "blank"];

function findOriginalHtml(): string {
  const candidates = [
    path.resolve(process.cwd(), "../mini-apps/wingfighter-pvp-sim/index.html"),
    path.resolve(process.cwd(), "mini-apps/wingfighter-pvp-sim/index.html"),
    path.resolve(process.cwd(), "../../mini-apps/wingfighter-pvp-sim/index.html"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(
    "원본 미니앱 index.html을 찾지 못했습니다. 워크스페이스 루트의 mini-apps/wingfighter-pvp-sim/index.html 경로에서 실행해 주세요.",
  );
}

function loadOriginalEngine(): AnyObj {
  const html = fs.readFileSync(findOriginalHtml(), "utf8");
  const START = "/* ==== WF-ENGINE-START ==== */";
  const END = "/* ==== WF-ENGINE-END ==== */";
  const s = html.indexOf(START);
  const e = html.indexOf(END);
  if (s < 0 || e < 0) throw new Error("원본 HTML에서 WF-ENGINE 마커를 찾지 못했습니다.");
  const code = html.slice(s + START.length, e);
  const moduleObj: { exports: AnyObj } = { exports: {} };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const fn = new Function("module", "exports", code + "\nreturn WF;");
  return fn(moduleObj, moduleObj.exports) as AnyObj;
}

function near(a: number, b: number): boolean {
  if (a === b) return true;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) / scale < 1e-9;
}

function walk(a: unknown, b: unknown, p: string, out: Diff[]): void {
  if (out.length > 40) return;
  if (typeof a === "number" && typeof b === "number") {
    if (!near(a, b)) out.push({ path: p, a, b });
    return;
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    if (a !== b) out.push({ path: p, a, b });
    return;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) {
      out.push({ path: p, a: "array?", b: "array?" });
      return;
    }
    if (a.length !== b.length) out.push({ path: `${p}.length`, a: a.length, b: b.length });
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) walk(a[i], b[i], `${p}[${i}]`, out);
    return;
  }
  const ao = a as AnyObj;
  const bo = b as AnyObj;
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) {
    if (typeof ao[k] === "function" || typeof bo[k] === "function") continue;
    walk(ao[k], bo[k], p ? `${p}.${k}` : k, out);
  }
}

const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const munge = (v: number) =>
  Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(2)}억` : Math.abs(v) >= 1e4 ? `${(v / 1e4).toFixed(1)}만` : Math.round(v).toLocaleString("ko-KR");

function main(): void {
  const WF = loadOriginalEngine();
  console.log("원본 미니앱 엔진:", findOriginalHtml());
  console.log("포팅 엔진: src/lib/sim-engine.ts\n");

  let failed = 0;
  const summary: string[] = [];

  for (const id of PRESET_IDS) {
    const preset = TS.PRESETS[id];
    if (!preset) throw new Error(`프리셋 없음: ${id}`);
    const origPreset = (WF.PRESETS as AnyObj)[id];
    const origM = (WF.matchup as (a: unknown, b: unknown) => AnyObj)(origPreset ? (origPreset as AnyObj).A : preset.A, origPreset ? (origPreset as AnyObj).B : preset.B);
    const tsM = TS.matchup(preset.A, preset.B);

    const diffs: Diff[] = [];
    walk(tsM, origM, "matchup", diffs);

    const origRx = (WF.whatIfs as (m: unknown) => AnyObj)(origM);
    const tsRx = TS.whatIfs(tsM);
    walk(
      tsRx.rows.map((r) => ({
        id: r.id,
        winRate: r.winRate,
        delta: r.delta,
        margin: r.margin,
        killA: r.killA,
        ceilingHit: r.ceilingHit,
      })),
      (origRx.rows as AnyObj[]).map((r) => ({
        id: r.id,
        winRate: r.winRate,
        delta: r.delta,
        margin: r.margin,
        killA: r.killA,
        ceilingHit: r.ceilingHit,
      })),
      "whatIfs.rows",
      diffs,
    );
    walk({ base: tsRx.base, oppCd: tsRx.oppCd }, { base: origRx.base, oppCd: origRx.oppCd }, "whatIfs", diffs);

    const b0 = tsM.base;
    const ok = diffs.length === 0;
    if (!ok) failed++;

    summary.push(
      `${ok ? "PASS" : "FAIL"}  ${id.padEnd(6)} 승률 ${pct(tsM.winRate).padStart(6)} (원본 ${pct(origM.winRate as number)}) · ` +
        `상한 ${pct(tsM.ceiling)} · 격추 ${b0.deadB === null ? "생존" : b0.deadB.toFixed(1) + "s"} · ` +
        `딜 ${munge(b0.dealA)} / 힐 ${munge(b0.healA)} · 분기 ${tsM.branches.length} · 처방 ${tsRx.rows.length}`,
    );
    if (!ok) {
      console.log(`✗ ${id}: ${diffs.length}개 값 불일치`);
      diffs.slice(0, 12).forEach((d) => console.log(`   ${d.path}: 포팅=${String(d.a)} 원본=${String(d.b)}`));
    }
  }

  console.log(summary.join("\n"));
  console.log("");

  const r = TS.matchup(TS.PRESETS.real.A, TS.PRESETS.real.B);
  const r5 = TS.matchup(TS.PRESETS.real5.A, TS.PRESETS.real5.B);
  const r6 = TS.matchup(TS.PRESETS.real6.A, TS.PRESETS.real6.B);
  const r9 = TS.matchup(TS.PRESETS.real9.A, TS.PRESETS.real9.B);
  const r10 = TS.matchup(TS.PRESETS.real10.A, TS.PRESETS.real10.B);
  console.log("— 브리프 지정 확인값 —");
  console.log(
    `real6 : 승률 ${pct(r6.winRate)} · 상한 ${pct(r6.ceiling)} · 총딜 ${munge(r6.base.dealA)} · 총힐 ${munge(r6.base.healA)} · ` +
      `격추 ${r6.base.deadB === null ? "없음" : r6.base.deadB.toFixed(1) + "s"} · 필요DPS ${munge(r6.needDps)}`,
  );
  console.log(
    `real  : 승률 ${pct(r.winRate)} · 상한 ${pct(r.ceiling)} · 총딜 ${munge(r.base.dealA)} · 총힐 ${munge(r.base.healA)} · ` +
      `격추 ${r.base.deadB === null ? "없음" : r.base.deadB.toFixed(1) + "s"} · 필요DPS ${munge(r.needDps)}`,
  );
  console.log(
    `real5 : 승률 ${pct(r5.winRate)} · 상한 ${pct(r5.ceiling)} · 총딜 ${munge(r5.base.dealA)} · 총힐 ${munge(r5.base.healA)} · ` +
      `격추 ${r5.base.deadB === null ? "없음" : r5.base.deadB.toFixed(1) + "s"} · 필요DPS ${munge(r5.needDps)}`,
  );
  console.log(
    `real10: 승률 ${pct(r10.winRate)} · 상한 ${pct(r10.ceiling)} · 총딜 ${munge(r10.base.dealA)} · 총힐 ${munge(r10.base.healA)} · ` +
      `상대딜 ${munge(r10.base.dealB)} · 격추 ${r10.base.deadB === null ? "없음" : r10.base.deadB.toFixed(1) + "s"} · ` +
      `1발 ${Math.round(r10.pa.shotMain)}/${Math.round(r10.pa.shotWing)}/${Math.round(r10.pa.shotMissile)} (방격 ${r10.pa.breakW.toFixed(3)} · 연소감쇠 ${r10.pa.elemDamp.toFixed(3)}) · ` +
      `전투기 ${Math.round(r10.pb.shotFight)}/발`,
  );
  console.log(
    `real9 : 승률 ${pct(r9.winRate)} · 총딜 ${munge(r9.base.dealA)} · 격추 ${r9.base.deadB === null ? "없음" : r9.base.deadB.toFixed(1) + "s"}`,
  );
  console.log(
    `real  상위 처방: ${TS.whatIfs(r).rows.slice(0, 3).map((x) => `${x.title} ${x.delta >= 0 ? "+" : ""}${(x.delta * 100).toFixed(1)}%p`).join(" | ")}`,
  );
  console.log(
    `real5 상위 처방: ${TS.whatIfs(r5).rows.slice(0, 3).map((x) => `${x.title} ${x.delta >= 0 ? "+" : ""}${(x.delta * 100).toFixed(1)}%p`).join(" | ")}`,
  );

  if (failed) {
    console.error(`\n결과: ${failed}개 프리셋 불일치 — 포팅을 고쳐야 합니다.`);
    process.exit(1);
  }
  console.log(`\n결과: ${PRESET_IDS.length}/${PRESET_IDS.length} 프리셋 완전 일치 (값 단위, 허용오차 1e-9 상대).`);
}

main();
