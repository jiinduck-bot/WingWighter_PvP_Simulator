/**
 * wingfighter.uy.sg 의 게임 설정 디코딩 데이터에서 `숨은 변수`용 데이터베이스를 만든다.
 *
 *   node scripts/gen-wfdb.mjs            # 사이트에서 새로 받아 생성
 *   node scripts/gen-wfdb.mjs --cache    # .wf-cache/ 에 받아 둔 파일로 생성
 *
 * 출력: src/lib/wf-data/wfdb.json
 *
 * 원본
 *  - spirits.html   → assets/js/data_spirits.js  (window.WF_SPIRITS)   : 기혼 45종
 *  - drones/sentinels/pvp.html → assets/js/data.js (window.WF)         : 드론·패시브·센티넬·PvP 채널
 *
 * 원본은 영문 로컬라이즈 값이며, 스킬 문장의 `{0}~{4}` 자리표시자는 skillVals 의 같은 열로 채운다.
 * 숫자는 하나도 손대지 않고 그대로 옮기며, 가공한 곳은 두 군데뿐이다.
 *   1) 드론 패시브 1~7레벨: 원본은 등급별 L1·L7 만 준다 → 중간 레벨은 선형 보간하고 `interp: true` 로 표시.
 *   2) PvP 적용 여부: 원문 문구(`not effective in PvP` / `only in PvP battles` / `against Boss`)에서만 판정.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "src", "lib", "wf-data", "wfdb.json");
const CACHE = path.join(ROOT, ".wf-cache");
const BASE = "https://wingfighter.uy.sg";

const FILES = [
  "spirits.html",
  "drones.html",
  "sentinels.html",
  "pvp.html",
  "assets/js/data.js",
  "assets/js/data_spirits.js",
];

async function fetchText(rel) {
  const cachePath = path.join(CACHE, rel.replaceAll("/", "__"));
  if (process.argv.includes("--cache")) {
    return fs.readFileSync(cachePath, "utf8");
  }
  const res = await fetch(`${BASE}/${rel}`, { headers: { "user-agent": "Mozilla/5.0 (pickle fan tool data sync)" } });
  if (!res.ok) throw new Error(`${rel} → HTTP ${res.status}`);
  const text = await res.text();
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(cachePath, text);
  return text;
}

/** data.js / data_spirits.js 는 `window.X = {...}` 한 줄이라 가짜 window 로 평가한다 */
function evalScripts(sources) {
  const win = {};
  const body = sources.map((s, i) => `/* source ${i} */\n${s}`).join("\n;\n");
  const fn = new Function("window", body);
  fn(win);
  return win;
}

/* ── PvP 적용 여부 ─────────────────────────────────────────────
   근거는 원문 문구뿐이다(pvp.html: 142개 채널 중 63개만 PvP 적용, anti-boss·anti-ground 는 듀얼에서 무효).
   on   = 듀얼에서 발동
   off  = PvP 미적용 (원문 표기 or 보스 전용)
   only = PvP 전용 (원문 "only in PvP battles") */
function pvpOf(text) {
  const s = String(text || "");
  if (/not effective in PvP/i.test(s)) return { pvp: "off", pvpNote: "원문 표기: not effective in PvP" };
  if (/only in PvP/i.test(s)) return { pvp: "only", pvpNote: "원문 표기: Active only in PvP battles" };
  if (/against Boss|vs Bosses/i.test(s)) return { pvp: "off", pvpNote: "보스 전용 효과 — pvp.html: anti-boss 채널은 듀얼에서 무효" };
  return { pvp: "on", pvpNote: "" };
}

/** `12.5%` / `3` / `1` 같은 토큰 문자열 → 숫자 + 접미사 */
function splitToken(tok) {
  const m = /^(-?\d+(?:\.\d+)?)(.*)$/.exec(String(tok).trim());
  if (!m) return null;
  return { n: Number(m[1]), suffix: m[2] };
}

function fmt(n) {
  const r = Math.round(n * 100) / 100;
  return String(Number.isInteger(r) ? r : r);
}

/**
 * 인게임 실측값 (유저가 올린 드론 패시브 영상 2026-12-15 + 기존 구사일생 실측표).
 *
 * 원본 데이터는 등급별 L1·L7 만 주기 때문에 2~6레벨은 원리적으로 복원되지 않는다.
 * 유저 영상 20개 지점을 대조한 결과 대부분은 선형 보간과 정확히 일치했고,
 * 아래 2지점(파랑 L4)만 선형보다 낮았다 → 그 값은 보간 대신 실측값을 쓴다.
 */
const MEASURED = [
  /* [cat, grade, level, vals[], 근거] */
  [2, "Green", 3, ["6%"], "반사 데미지 향상 LV.3 +6%"],
  [2, "Blue", 6, ["18%"], "반사 데미지 향상 LV.6 +18%"],
  [5, "Green", 3, ["4%"], "드론 데미지 향상 LV.3 +4%"],
  [5, "Blue", 4, ["7%"], "드론 데미지 향상 LV.4 +7% (선형은 8%)"],
  [6, "Orange", 4, ["14%"], "드론에 받은 데미지 감소 LV.4 -14%"],
  [7, "Green", 6, ["5.5%", "30%"], "구사일생 LV.6 5.5%"],
  [7, "Blue", 4, ["7.5%", "30%"], "구사일생 LV.4 7.5% (선형은 8%)"],
  [7, "Blue", 5, ["8%", "30%"], "구사일생 LV.5 8%"],
  [7, "Purple", 6, ["12%", "30%"], "구사일생 LV.6 12% (선형은 13%)"],
  [8, "Green", 6, ["9%"], "보스에게 데미지 증가 LV.6 +9%"],
  [10, "Green", 5, ["15%"], "물리 피해 증가 LV.5 +15%"],
  [10, "Blue", 4, ["16%"], "물리 피해 증가 LV.4 +16%"],
  [11, "Green", 3, ["9%"], "에너지 피해 증가 LV.3 +9%"],
  [11, "Blue", 5, ["20%"], "에너지 피해 증가 LV.5 +20%"],
  [17, "Green", 4, ["1", "10%"], "탄도 개량 LV.4 +10%"],
  [18, "Green", 4, ["12%", "1", "5"], "탄환 증폭 실험형 LV.4 12%"],
  [18, "Blue", 3, ["12%", "1", "5"], "탄환 증폭 실험형 LV.3 12%"],
  [19, "Green", 6, ["18%", "5"], "폭발 장전 실험형 LV.6 +18%"],
  [20, "Purple", 5, ["160%", "2"], "고폭 탄환 LV.5 +160%"],
  [20, "Orange", 6, ["190%", "2"], "고폭 탄환 LV.6 +190%"],
];

/** 실측값을 보간표 위에 덮어쓴다 (원본 L1·L7 은 그대로) */
function applyMeasured(cat, grade, rows) {
  for (const [c, g, lv, vals] of MEASURED) {
    if (c !== cat || g !== grade) continue;
    const row = rows[lv - 1];
    if (!row) continue;
    row.vals = vals.slice();
    row.interp = false;
    row.measured = true;
  }
  return rows;
}

/** 등급별 L1·L7 만 있는 패시브를 1~7레벨 표로 편다 (L1·L7 은 원본, 중간은 선형 보간) */
function expandPassive(tokens1, tokens7) {
  const rows = [];
  for (let lv = 1; lv <= 7; lv++) {
    const t = (lv - 1) / 6; // 0..1
    const row = [];
    let interp = false;
    for (let i = 0; i < tokens1.length; i++) {
      const a = splitToken(tokens1[i]);
      const b = splitToken(tokens7[i]);
      if (!a || !b) {
        row.push(String(tokens1[i]));
        continue;
      }
      if (a.n === b.n) {
        row.push(String(tokens1[i]));
        continue;
      }
      const v = a.n + (b.n - a.n) * t;
      if (!Number.isInteger(v)) interp = true;
      row.push(`${fmt(v)}${a.suffix}`);
    }
    rows.push({ lv, vals: row, interp });
  }
  return rows;
}

function attrMeta(labels, key) {
  const base = String(key).split("#")[0];
  const m = labels[key];
  return {
    key,
    pool: String(key).includes("#") ? String(key).split("#")[1] : "",
    label: m?.label ?? base,
    pct: m?.pct === 1,
    pvp: String(key).endsWith("#unitBranch3") ? "off" : "on",
  };
}

async function main() {
  const texts = {};
  for (const rel of FILES) texts[rel] = await fetchText(rel);
  const win = evalScripts([texts["assets/js/data.js"], texts["assets/js/data_spirits.js"]]);
  const WF = win.WF;
  const SP = win.WF_SPIRITS;
  if (!WF || !SP) throw new Error("window.WF / window.WF_SPIRITS 를 찾지 못했습니다.");

  /* ── 기혼 45 ───────────────────────────────────────────────── */
  const spirits = SP.spirits.map((s) => {
    const attrs = (s.attrKeys || []).map((k) => attrMeta(SP.attrLabels, k));
    const flag = pvpOf(s.skillMax || s.skillL1 || "");
    return {
      id: s.id,
      name: s.name,
      grade: s.q,
      skillName: s.skillName,
      /** `{0}~{4}` 자리표시자를 가진 원문 문장 — 클라이언트가 레벨별로 채운다 */
      skillDesc: s.skillDesc,
      skillL1: s.skillL1,
      skillMax: s.skillMax,
      /** 13행 × 열 — 행이 스킬 1~13단계 */
      skillLevels: s.skillVals,
      attrs,
      fetter: s.fetter,
      totalShards: s.totalShards,
      /** Lv.0~60 의 4개 속성 라인 — [lv, sk, a0..a3] 압축 배열 (levels[i] 순서 = attrs 순서) */
      levels: (s.levels || []).map((l) => [l.lv, l.sk, ...(l.a || []).map((v) => (v === null ? null : Math.round(v * 10000) / 10000))]),
      ...flag,
    };
  });

  /* ── 드론 27 ───────────────────────────────────────────────── */
  const drones = (WF.drones2 || []).map((d) => ({
    id: d.id,
    name: d.name,
    grade: d.grade,
    element: d.typeName,
    set: d.set,
    activeCd: d.activeCD,
    activeDesc: d.activeL1,
    activeMults: d.activeMults,
    atkOutPvP: d.atkOutPvP,
    atkOutPvE: d.atkOutPvE,
  }));

  /* ── 드론 패시브 23 ────────────────────────────────────────── */
  const passives = (WF.drone_passives || []).map((p) => {
    const grades = {};
    for (const g of ["Green", "Blue", "Purple", "Orange"]) {
      const src = p.grades?.[g];
      if (!src) continue;
      grades[g] = { l1: src.l1, l7: src.l7, rows: applyMeasured(p.cat, g, expandPassive(src.l1, src.l7)) };
    }
    const sample = p.grades?.Orange?.l1?.join(" ") ?? "";
    return {
      cat: p.cat,
      name: p.name,
      desc: p.desc,
      onlyType: p.onlyType ?? null,
      grades,
      ...pvpOf(`${p.desc} ${sample}`),
    };
  });

  /* ── 센티넬 패시브 18계열 (패시브 스킬 슬롯) ─────────────────
     2026-12-16: `sentinel_skills.families` 의 수치 표(등급 Blue/Purple/Orange × 1~10레벨)를 그대로 쓴다.
     `sentinel_passives` 의 문자열 표는 주황 10레벨이 `1`(100%의 % 누락)로 잘려 있어 수치 표를 정본으로 둔다.
     pct = 퍼센트(0.03 = 3%), 평면 스탯은 atk·hpMAX 만 1 단위 그대로. */
  const sentinelPassives = (WF.sentinel_skills?.families || []).map((f) => ({
    grp: f.grp,
    name: f.name,
    attr: f.attr,
    stat: f.stat,
    side: f.side ?? "self",
    pvpOnly: Boolean(f.pvpOnly),
    pct: f.stat !== "atk" && f.stat !== "hpMAX",
    vals: {
      Blue: f.vals?.Blue || [],
      Purple: f.vals?.Purple || [],
      Orange: f.vals?.Orange || [],
    },
  }));

  /* ── 센티넬 21 ─────────────────────────────────────────────── */
  const skills = new Map((WF.sentinel_skills?.sentinels || []).map((s) => [s.id, s]));
  const slotByGrade = WF.sentinel_skills?.meta?.slots || { G: 1, N: 1, R: 2, SR: 3, SSR: 4 };
  const sentinels = (WF.sentinels || []).map((s) => {
    const sk = skills.get(s.id) || {};
    const desc = sk.descL5 || s.skillDesc || "";
    return {
      id: s.id,
      name: s.name,
      grade: s.grade,
      family: sk.family ?? s.typeName ?? "",
      /** 패시브 스킬 슬롯 수 — 등급별 G1 · N1 · R2 · SR3 · SSR4 */
      slots: sk.slots ?? slotByGrade[s.grade] ?? 1,
      cd: sk.cd ?? null,
      /** 스킬 1~5단계의 피해(또는 회복) %-of-ATK */
      dam: sk.dam ?? [],
      isHeal: Boolean(sk.isHeal),
      descL1: sk.descL1 || "",
      descL5: desc,
      /** 버프 rider — 레벨에 따라 변하지 않는 고정값(원본 데이터의 effective) */
      buff: sk.buff
        ? {
            stats: sk.buff.stats || [],
            effective: sk.buff.effective || {},
            maxStack: sk.buff.maxStack ?? null,
            duration: sk.buff.duration ?? null,
            permanent: Boolean(sk.buff.permanent),
            uptime: sk.buff.uptime ?? null,
            self: sk.buff.self || {},
            enemy: sk.buff.enemy || {},
          }
        : null,
      ...pvpOf(desc),
    };
  });

  const meta = {
    source: BASE,
    pages: ["spirits.html", "drones.html", "sentinels.html", "pvp.html"],
    gameVersion: WF.meta?.baselineVersion ?? null,
    dataUpdated: WF.meta?.dataUpdated ?? null,
    fetchedAt: new Date().toISOString().slice(0, 10),
    counts: {
      spirits: spirits.length,
      drones: drones.length,
      passives: passives.length,
      sentinels: sentinels.length,
      sentinelPassives: sentinelPassives.length,
    },
    measuredPassivePoints: MEASURED.length,
    pvp: {
      channels: WF.pvp?.deadStats?.total ?? null,
      live: WF.pvp?.deadStats?.live ?? null,
      dead: WF.pvp?.deadStats?.dead ?? null,
      constants: WF.pvp?.constants ?? null,
    },
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ meta, spirits, drones, passives, sentinels, sentinelPassives }, null, 1) + "\n");
  const kb = (fs.statSync(OUT).size / 1024).toFixed(1);
  console.log(`wrote ${path.relative(ROOT, OUT)} — ${kb}KB`);
  console.log(
    `기혼 ${spirits.length} · 드론 ${drones.length} · 패시브 ${passives.length} · 센티넬 ${sentinels.length} · 센티넬 패시브 ${sentinelPassives.length}`,
  );
  console.log(
    "PvP 미적용:",
    [
      ...spirits.filter((s) => s.pvp === "off").map((s) => `기혼:${s.name}`),
      ...passives.filter((p) => p.pvp === "off").map((p) => `패시브:${p.name}`),
      ...drones.filter((d) => d.pvp === "off").map((d) => `드론:${d.name}`),
      ...sentinels.filter((s) => s.pvp === "off").map((s) => `센티넬:${s.name}`),
    ].join(", "),
  );
  console.log("PvP 전용:", spirits.filter((s) => s.pvp === "only").map((s) => s.name).join(", "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
