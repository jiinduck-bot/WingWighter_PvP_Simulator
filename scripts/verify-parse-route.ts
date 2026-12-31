/**
 * /api/parse-stats 라우트 통합 검증 — Gemini를 로컬 목 서버로 바꿔 실제 핸들러를 호출한다.
 *
 *   npx tsx scripts/verify-parse-route.ts
 *
 * 확인하는 것:
 *  - 26장(스크린샷+동영상 프레임)까지 받아 Gemini 페이로드에 그대로 넣는지
 *  - 27장째는 잘라내는지(MAX_IMAGES = 26)
 *  - Gemini JSON 응답을 ParsedSide로 정리·병합하는지
 *  - 키가 없을 때 503 missing_api_key로 안내하는지
 *  - 기본 모델이 503(혼잡)·429 면 짧은 지연 후 예비 모델로 폴백하는지
 *  - 400/403/404(계정 미제공) 모델은 지연 없이 건너뛰는지, 폴백 모델의 thinking 분기가 맞는지
 *  - 모든 후보가 혼잡하면 503 busy + 한글 안내를 주는지
 *  - 5세트(set5) 자동 판독 전달·정규화와 수동 설정 보존(2026-12-18)
 *  - 5세트 이름(setName)·주무기 등급(mainGrade) 자동 판독 → 정복자 + 노랑 이상 주무기만 ×10 자동 적용(v7.17, 2026-12-27)
 *  - 판독 누락(창 67행) 계산 — PvP 영향 여부와 무관한 노란 박스 대상
 */

import http from "node:http";
import type { AddressInfo } from "node:net";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const FRAME = `data:image/jpeg;base64,${"A".repeat(600)}`;

type MockReply = { status: number; message?: string; body?: unknown; delayMs?: number };
type ModelCall = { model: string; kind: "core" | "view"; at: number; generationConfig: Record<string, unknown> };
type Script = Record<string, (attempt: number) => MockReply | null>;

const ANSWER = {
  players: [
    {
      position: "right",
      name: "  ༒상대༒  ",
      cp: 60_557_464,
      hp: 12_000_000,
      crit: 181,
      pvpUp: 40,
      atkTypeLabel: "물리",
      sentinelLabel: "천공의 기기",
    },
  ],
  confidence: "high",
  screens: ["속성 비교", "속성 정보"],
  notes: "두 화면 병합",
};

/** 두 호출(①핵심·②참고)이 같은 모델을 부르므로, 순서 비교는 모델 이름 기준으로 중복을 없앤다 */
function uniqueOrder(calls: ModelCall[]): string[] {
  return [...new Set(calls.map((c) => c.model))];
}

function geminiSuccess() {
  return {
    candidates: [{ content: { parts: [{ text: JSON.stringify(ANSWER) }] }, finishReason: "STOP" }],
  };
}

async function main() {
  /* v5.5: 판독이 ①핵심 / ②참고 두 호출로 나뉜다 — 목 서버는 프롬프트로 어느 쪽인지 가른다 */
  let receivedImages = 0;
  let receivedPrompt = "";
  let receivedUrl = "";
  let receivedGenerationConfig: Record<string, unknown> = {};
  const prompts: Record<"core" | "view", string> = { core: "", view: "" };
  const configs: Record<"core" | "view", Record<string, unknown>> = { core: {}, view: {} };
  const urls: Record<"core" | "view", string> = { core: "", view: "" };
  const imagesByKind: Record<"core" | "view", number> = { core: 0, view: 0 };
  let script: Script = {};
  let modelCalls: ModelCall[] = [];

  const mock = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      receivedUrl = req.url ?? "";
      if (req.method === "GET") {
        /* models.list 목록 — 2.5-flash-lite 는 generateContent 미지원으로 일부러 빼 둔다 */
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            models: [
              { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent", "countTokens"] },
              { name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] },
              { name: "models/gemini-3.5-flash", supportedGenerationMethods: ["generateContent"] },
              { name: "models/gemini-2.5-flash-lite", supportedGenerationMethods: ["countTokens"] },
            ],
          }),
        );
        return;
      }
      const url = req.url ?? "";
      const model = /\/models\/([^:/]+):/.exec(url)?.[1] ?? "";
      const json = JSON.parse(body) as {
        contents?: { parts?: { text?: string; inlineData?: unknown }[] }[];
        generationConfig?: Record<string, unknown>;
      };
      const parts = json.contents?.[0]?.parts ?? [];
      const promptText = parts.find((p) => typeof p.text === "string")?.text ?? "";
      const kind: "core" | "view" = promptText.includes("## ① PvP 계산 항목") ? "core" : "view";
      prompts[kind] = promptText;
      configs[kind] = json.generationConfig ?? {};
      urls[kind] = url;
      /* 기존 변수는 '①핵심' 호출 기준 (두 호출이 동시에 오므로 마지막 값으로 덮이지 않게 고정한다) */
      receivedPrompt = prompts.core;
      receivedGenerationConfig = configs.core;
      receivedUrl = urls[kind];
      receivedImages = parts.filter((p) => p.inlineData).length;
      imagesByKind[kind] = receivedImages;

      const attempt = modelCalls.filter((c) => c.model === model && c.kind === kind).length;
      modelCalls.push({ model, kind, at: Date.now(), generationConfig: json.generationConfig ?? {} });

      /* 스크립트는 `model` 키로 두 호출 모두에, `model|view` 키로 그 호출에만 적용할 수 있다 */
      const scriptKey = script[`${model}|${kind}`] ? `${model}|${kind}` : model;
      const scripted = script[scriptKey]?.(attempt) ?? null;
      if (scripted) {
        const payload = scripted.body
          ? scripted.body
          : { error: { code: scripted.status, message: scripted.message ?? "scripted failure", status: "FAILED" } };
        const send = () => {
          if (res.writableEnded) return;
          res.writeHead(scripted.status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(payload));
        };
        if (scripted.delayMs) setTimeout(send, scripted.delayMs).unref();
        else send();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(geminiSuccess()));
    });
  });

  await new Promise<void>((resolve) => mock.listen(0, "127.0.0.1", resolve));
  const port = (mock.address() as AddressInfo).port;

  process.env.GEMINI_API_KEY = "test-key";
  process.env.GEMINI_API_BASE_URL = `http://127.0.0.1:${port}`;
  delete process.env.GEMINI_MODEL;
  delete process.env.GEMINI_FALLBACK_MODELS;

  const route = await import("../src/app/api/parse-stats/route");

  const call = async (images: string[]) => {
    const res = await route.POST(
      new Request("http://localhost/api/parse-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images }),
      }),
    );
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  };

  const useScript = (next: Script) => {
    script = next;
    modelCalls = [];
  };

  console.log("\n[1] 26장을 그대로 판독에 넣는다");
  {
    useScript({});
    const { status, json } = await call(Array.from({ length: 26 }, () => FRAME));
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`Gemini에 26장 전달 (${receivedImages})`, receivedImages === 26, String(receivedImages));
    check(`응답 images=26 (${json.images})`, json.images === 26, String(json.images));
    const meta = json.meta as { confidence?: string; screens?: string[] } | undefined;
    check("신뢰도 high", meta?.confidence === "high", String(meta?.confidence));
    check("화면 목록 2개", (meta?.screens ?? []).length === 2, JSON.stringify(meta?.screens));
    const stats = json.stats as { enemy?: Record<string, unknown> } | undefined;
    check("상대 전투력 60557464", stats?.enemy?.cp === 60_557_464, String(stats?.enemy?.cp));
    check("닉네임 공백 정리", stats?.enemy?.name === "༒상대༒", String(stats?.enemy?.name));
    check("센티넬 sky 매핑", stats?.enemy?.sentinel === "sky", String(stats?.enemy?.sentinel));
    check("공격 속성 phys", stats?.enemy?.atkType === "phys", String(stats?.enemy?.atkType));
    check("프롬프트에 프레임 병합 지시", receivedPrompt.includes("동영상 프레임") && receivedPrompt.includes("최대 26장"));
    check("프롬프트에 군단 태그 제거 지시", receivedPrompt.includes("대괄호"));
    check(
      `모델 경로가 gemini-3.5-flash-lite:generateContent (${receivedUrl})`,
      receivedUrl === "/v1beta/models/gemini-3.5-flash-lite:generateContent",
      receivedUrl,
    );
    const thinking = receivedGenerationConfig.thinkingConfig as Record<string, unknown> | undefined;
    check("thinkingConfig.thinkingLevel=MINIMAL", thinking?.thinkingLevel === "MINIMAL", JSON.stringify(thinking));
    check(
      "thinkingBudget 은 보내지 않는다(3.5-flash-lite 는 400)",
      thinking !== undefined && !("thinkingBudget" in thinking),
      JSON.stringify(thinking),
    );
    check(`응답 model=gemini-3.5-flash-lite (${json.model})`, json.model === "gemini-3.5-flash-lite", String(json.model));
    check("폴백 없음(fallback 미표기)", json.fallback === undefined, String(json.fallback));
    check(
      "temperature/topP 는 보내지 않는다(gemini-3 이후 deprecated)",
      !("temperature" in receivedGenerationConfig) && !("topP" in receivedGenerationConfig),
      JSON.stringify(receivedGenerationConfig),
    );
    check(
      `responseMimeType=application/json (${String(receivedGenerationConfig.responseMimeType)})`,
      receivedGenerationConfig.responseMimeType === "application/json",
      String(receivedGenerationConfig.responseMimeType),
    );
    check(
      `maxOutputTokens=8192 (${String(receivedGenerationConfig.maxOutputTokens)})`,
      receivedGenerationConfig.maxOutputTokens === 8192,
      String(receivedGenerationConfig.maxOutputTokens),
    );
  }

  console.log("\n[2] 27장째는 잘라낸다");
  {
    useScript({});
    const { status, json } = await call(Array.from({ length: 27 }, () => FRAME));
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`Gemini에 26장만 (${receivedImages})`, receivedImages === 26, String(receivedImages));
    check(`응답 images=26 (${json.images})`, json.images === 26, String(json.images));
  }

  console.log("\n[3] 잘못된 본문은 400");
  {
    const { status, json } = await call([]);
    check(`HTTP 400 (${status})`, status === 400, String(status));
    check("bad_images", json.error === "bad_images", String(json.error));
  }

  console.log("\n[4] 키가 없으면 503 + 안내");
  {
    delete process.env.GEMINI_API_KEY;
    const { status, json } = await call([FRAME]);
    check(`HTTP 503 (${status})`, status === 503, String(status));
    check("missing_api_key", json.error === "missing_api_key", String(json.error));
    process.env.GEMINI_API_KEY = "test-key";
  }

  console.log("\n[5] 기본 모델 503(high demand) → 600ms 뒤 예비 모델로 폴백");
  {
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 503,
        message:
          "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
      }),
    });
    const t0 = Date.now();
    const { status, json } = await call([FRAME]);
    const elapsed = Date.now() - t0;
    const order = uniqueOrder(modelCalls);
    const coreCalls5 = modelCalls.filter((c) => c.kind === "core");
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      `1차 모델 → 예비 모델 순서 (${order.join(" → ")})`,
      order[0] === "gemini-3.5-flash-lite" && order[1] === "gemini-flash-lite-latest",
      order.join(","),
    );
    check(
      `두 호출(①·②)이 모두 1차 모델을 먼저 부른다 (core ${modelCalls.filter((c) => c.kind === "core" && c.model === "gemini-3.5-flash-lite").length} · view ${modelCalls.filter((c) => c.kind === "view" && c.model === "gemini-3.5-flash-lite").length})`,
      modelCalls.filter((c) => c.kind === "core" && c.model === "gemini-3.5-flash-lite").length === 1 &&
        modelCalls.filter((c) => c.kind === "view" && c.model === "gemini-3.5-flash-lite").length === 1,
      JSON.stringify(modelCalls.map((c) => `${c.kind}:${c.model}`)),
    );
    check(
      `응답 model=gemini-flash-lite-latest (${json.model})`,
      json.model === "gemini-flash-lite-latest",
      String(json.model),
    );
    check("fallback=true 표시", json.fallback === true, String(json.fallback));
    const tried = (json.triedModels ?? []) as string[];
    check(`triedModels 에 503 기록 (${tried.join(",")})`, tried[0] === "gemini-3.5-flash-lite:503", JSON.stringify(tried));
    check(
      `폴백 전 600ms 이상 대기 (${elapsed}ms)`,
      coreCalls5.length >= 2 && coreCalls5[1].at - coreCalls5[0].at >= 550,
      coreCalls5.length >= 2 ? String(coreCalls5[1].at - coreCalls5[0].at) : "core 1회뿐",
    );
    const aliasThinking = coreCalls5[1]?.generationConfig.thinkingConfig;
    check(
      "별칭(-latest)은 thinking 설정 없이(해석된 계열 불명) temperature 만",
      aliasThinking === undefined && typeof coreCalls5[1]?.generationConfig.temperature === "number",
      JSON.stringify(coreCalls5[1]?.generationConfig ?? {}),
    );
    check("폴백 모델도 판독 결과 정상", (json.stats as { enemy?: Record<string, unknown> } | undefined)?.enemy?.cp === 60_557_464);
  }

  console.log("\n[6] 429(할당량) 도 혼잡으로 보고 폴백");
  {
    useScript({
      "gemini-3.5-flash-lite": () => ({ status: 429, message: "Resource has been exhausted (e.g. check quota)." }),
    });
    const { status, json } = await call([FRAME]);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      `예비 모델로 폴백 (${String(json.model)})`,
      json.model === "gemini-flash-lite-latest",
      String(json.model),
    );
    check("fallback=true", json.fallback === true, String(json.fallback));
  }

  console.log("\n[7] 400/403/404(계정 미제공)는 즉시 다음 후보로 — 3.8 계열 thinking 분기");
  {
    useScript({
      "gemini-3.5-flash-lite": () => ({ status: 404, message: "models/gemini-3.5-flash-lite is not found for API version v1beta" }),
      "gemini-flash-lite-latest": () => ({ status: 400, message: "Model not available for this API key" }),
      "gemini-3.8-flash": () => null,
    });
    const { status, json } = await call([FRAME]);
    const order = uniqueOrder(modelCalls);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      `404 → 400 → 3.8-flash 순서 (${order.join(" → ")})`,
      JSON.stringify(order) ===
        JSON.stringify(["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.8-flash"]),
      order.join(","),
    );
    check(`응답 model=gemini-3.8-flash (${String(json.model)})`, json.model === "gemini-3.8-flash", String(json.model));
    const cfg = modelCalls.filter((c) => c.model === "gemini-3.8-flash" && c.kind === "core")[0]?.generationConfig ?? {};
    const thinking = cfg.thinkingConfig as Record<string, unknown> | undefined;
    check("3.8 계열은 thinkingLevel=MINIMAL", thinking?.thinkingLevel === "MINIMAL", JSON.stringify(thinking));
    check("3.8 계열은 thinkingBudget 미사용", thinking !== undefined && !("thinkingBudget" in thinking), JSON.stringify(thinking));
    check("3.8 계열은 temperature 미전송", !("temperature" in cfg), JSON.stringify(cfg));
  }

  console.log("\n[8] 예비 모델이 응답 없이 매달리면 14초 상한으로 끊고 다음 후보로");
  {
    useScript({
      "gemini-3.5-flash-lite": () => ({ status: 503, message: "high demand" }),
      /* 30초 뒤에야 응답 — 14초 상한에 걸려야 한다 */
      "gemini-flash-lite-latest": () => ({ status: 200, body: geminiSuccess(), delayMs: 30_000 }),
      "gemini-3.8-flash": () => null,
    });
    const t0 = Date.now();
    const { status, json } = await call([FRAME]);
    const elapsed = Date.now() - t0;
    const order = uniqueOrder(modelCalls);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      `예비 1번 상한 후 다음 후보로 (${order.join(" → ")})`,
      JSON.stringify(order) ===
        JSON.stringify(["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.8-flash"]),
      order.join(","),
    );
    check(`응답 model=gemini-3.8-flash (${String(json.model)})`, json.model === "gemini-3.8-flash", String(json.model));
    check(`매달리지 않고 14~20초 안에 끊었다 (${elapsed}ms)`, elapsed >= 13_000 && elapsed < 21_000, String(elapsed));
    const tried = (json.triedModels ?? []) as string[];
    check(
      `triedModels 에 timeout 기록 (${tried.join(",")})`,
      tried.includes("gemini-flash-lite-latest:timeout"),
      JSON.stringify(tried),
    );
  }

  console.log("\n[9] 모든 후보가 혼잡하면 503 busy + 한글 안내");
  {
    const congested = () => ({ status: 503, message: "The model is overloaded. Please try again later." });
    useScript({
      "gemini-3.5-flash-lite": congested,
      "gemini-flash-lite-latest": congested,
      "gemini-3.8-flash": congested,
      "gemini-3.5-flash": congested,
      "gemini-2.5-flash-lite": congested,
    });
    const { status, json } = await call([FRAME]);
    check(`HTTP 503 (${status})`, status === 503, String(status));
    check("error=busy", json.error === "busy", String(json.error));
    check(
      `한글 혼잡 안내 (${String(json.message)})`,
      typeof json.message === "string" && json.message.includes("혼잡") && json.message.includes("10~20초"),
      String(json.message),
    );
    const tried = (json.triedModels ?? []) as string[];
    check(`후보 5개 모두 시도 (${tried.length})`, tried.length === 5, JSON.stringify(tried));
  }

  console.log("\n[10] GET 은 기본 모델과 폴백 후보 목록을 알려 준다");
  {
    const res = await route.GET(new Request("http://localhost/api/parse-stats"));
    const json = (await res.json()) as { model?: string; models?: string[]; maxImages?: number };
    check(`model=gemini-3.5-flash-lite (${String(json.model)})`, json.model === "gemini-3.5-flash-lite", String(json.model));
    check(
      `models 후보 5개 (${(json.models ?? []).join(",")})`,
      JSON.stringify(json.models) ===
        JSON.stringify([
          "gemini-3.5-flash-lite",
          "gemini-flash-lite-latest",
          "gemini-3.8-flash",
          "gemini-3.5-flash",
          "gemini-2.5-flash-lite",
        ]),
      JSON.stringify(json.models),
    );
    check(`maxImages=26 (${json.maxImages})`, json.maxImages === 26, String(json.maxImages));
  }

  console.log("\n[11] ?probe=1 은 키에 열린 모델 목록으로 후보 가용성을 알려 준다");
  {
    const res = await route.GET(new Request("http://localhost/api/parse-stats?probe=1"));
    const json = (await res.json()) as {
      ok?: boolean;
      candidateAvailability?: { model: string; available: boolean }[];
      available?: string[];
    };
    const avail = json.candidateAvailability ?? [];
    check(`probe ok (${json.ok})`, json.ok === true, String(json.ok));
    check(
      `3.8-flash 사용 가능 (${JSON.stringify(avail.find((a) => a.model === "gemini-3.8-flash"))})`,
      avail.find((a) => a.model === "gemini-3.8-flash")?.available === true,
      JSON.stringify(avail),
    );
    check(
      `2.5-flash-lite 는 generateContent 미지원으로 불가 (${JSON.stringify(avail.find((a) => a.model === "gemini-2.5-flash-lite"))})`,
      avail.find((a) => a.model === "gemini-2.5-flash-lite")?.available === false,
      JSON.stringify(avail),
    );
    check(
      `available 목록에 generateContent 가능 3종 (${(json.available ?? []).join(",")})`,
      (json.available ?? []).length === 3,
      JSON.stringify(json.available),
    );
  }

  console.log("\n[12] 무기별 크리티컬 피해 6항목 · 숨은 변수 중복 이름 합치기");
  {
    /* 실제 영상(18857·18860)에서 나온 형태: 같은 드론·기혼이 프레임마다 반복되고 패시브 등급이 비어 있다 */
    const dupAnswer = {
      players: [
        {
          position: "right",
          name: "비도",
          cp: 61_996_460,
          hp: 1_344_616,
          critDmg: 249.8,
          critDmgRes: 38.5,
          mainCritDmg: 84,
          wingCritDmg: 82,
          missileCritDmg: 86,
          mainCritDmgRes: 29.6,
          wingCritDmgRes: 29.6,
          missileCritDmgRes: 31.4,
          hidden: {
            spirits: [
              { label: "수령", level: 21 },
              { label: "수령", level: 21 },
              { label: "무당벌레", level: 35 },
            ],
            drones: [
              {
                label: "궁수자리",
                level: 197,
                star: 5,
                passives: [{ label: "일반 공격 데미지 증가", grade: null, level: 7 }],
              },
              {
                label: "궁수자리",
                level: 197,
                star: 5,
                passives: [
                  { label: "일반 공격 데미지 증가", grade: "Blue", level: 7 },
                  { label: "쿨타임 감축", grade: "Green", level: 4 },
                ],
              },
              { label: "궁수자리", level: 197 },
              { label: "거문고자리", level: 125 },
            ],
          },
        },
      ],
      confidence: "medium",
      screens: ["속성 비교"],
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(dupAnswer) }] }, finishReason: "STOP" }] },
      }),
    });
    const { status, json } = await call([FRAME]);
    const enemy = (json.stats as { enemy?: Record<string, unknown> } | undefined)?.enemy ?? {};
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`mainCritDmg 84 (${String(enemy.mainCritDmg)})`, enemy.mainCritDmg === 84, String(enemy.mainCritDmg));
    check(`wingCritDmg 82 (${String(enemy.wingCritDmg)})`, enemy.wingCritDmg === 82, String(enemy.wingCritDmg));
    check(`missileCritDmg 86 (${String(enemy.missileCritDmg)})`, enemy.missileCritDmg === 86, String(enemy.missileCritDmg));
    check(`mainCritDmgRes 29.6 (${String(enemy.mainCritDmgRes)})`, enemy.mainCritDmgRes === 29.6, String(enemy.mainCritDmgRes));
    check(`wingCritDmgRes 29.6 (${String(enemy.wingCritDmgRes)})`, enemy.wingCritDmgRes === 29.6, String(enemy.wingCritDmgRes));
    check(`missileCritDmgRes 31.4 (${String(enemy.missileCritDmgRes)})`, enemy.missileCritDmgRes === 31.4, String(enemy.missileCritDmgRes));
    check(`전체 critDmg 는 그대로 249.8 (${String(enemy.critDmg)})`, enemy.critDmg === 249.8, String(enemy.critDmg));
    const hidden = enemy.hidden as {
      spirits?: { label: string; level: number | null }[];
      drones?: { label: string; passives: { label: string; grade: string | null; level: number | null }[] }[];
    };
    check(`기혼 중복 제거 2기 (${hidden.spirits?.length})`, hidden.spirits?.length === 2, JSON.stringify(hidden.spirits));
    check(`드론 중복 제거 2기 (${hidden.drones?.length})`, hidden.drones?.length === 2, JSON.stringify(hidden.drones));
    const arch = hidden.drones?.[0];
    check(
      `궁수자리 패시브 합치기 2개 (${arch?.passives.length})`,
      arch?.passives.length === 2,
      JSON.stringify(arch?.passives),
    );
    check(
      `빈 등급은 뒤 프레임 등급으로 채움 (${arch?.passives[0]?.grade})`,
      arch?.passives[0]?.grade === "Blue",
      JSON.stringify(arch?.passives[0]),
    );
  }

  /* ── 2026-12-17 18960 영상: 센티넬 패시브 4칸 · 드론 성급(액티브 급수) ── */
  console.log("\n[13] 센티넬 패시브 4칸 · 드론 성급 액티브 급수 추정 (18960 영상)");
  {
    const { applyHidden } = await import("../src/lib/hidden-apply");
    const { emptyDraft, draftToRaw } = await import("../src/lib/draft");
    const ans = {
      players: [
        {
          position: "right",
          name: "비도",
          cp: 67_392_134,
          hp: 1_346_373,
          sentinelLabel: "격노의 살육",
          hidden: {
            sentinelLabel: "격노의 살육",
            sentinelLevel: 144,
            sentinelPassives: [
              { label: "센티넬 강화", grade: "Blue", level: 10 },
              { label: "센티넬 강화", grade: "Orange", level: 10 },
              { label: "치료 강화", grade: "Orange", level: 10 },
              { label: "치료 약화", grade: "Orange", level: 10 },
            ],
            drones: [
              {
                label: "궁수자리",
                level: 198,
                activeLv: 7,
                star: null,
                atk: null,
                hp: null,
                passives: [
                  { label: "드론 데미지 향상", grade: "Orange", level: 7 },
                  { label: "방해 사격", grade: "Blue", level: 7 },
                  { label: "구사일생", grade: "Orange", level: 7 },
                  { label: "반사 데미지 향상", grade: "Blue", level: 7 },
                  { label: "탄환 증폭 실험형", grade: "Blue", level: 4 },
                ],
              },
              {
                label: "거문고자리",
                level: 125,
                activeLv: 7,
                star: null,
                atk: null,
                hp: null,
                passives: [
                  { label: "드론 데미지 향상", grade: "Blue", level: 7 },
                  { label: "보스에게 데미지 증가", grade: "Green", level: 6 },
                  { label: "광폭 타격", grade: "Orange", level: 6 },
                  { label: "고폭 탄환", grade: "Green", level: 4 },
                  { label: "쿨타임 감축", grade: "Blue", level: 7 },
                ],
              },
              {
                label: "화로자리",
                level: 127,
                activeLv: 7,
                star: null,
                atk: null,
                hp: null,
                passives: [
                  { label: "광폭 타격", grade: "Orange", level: 7 },
                  { label: "구사일생", grade: "Purple", level: 7 },
                  { label: "드론 데미지 향상", grade: "Green", level: 5 },
                  { label: "쿨타임 감축", grade: "Green", level: 4 },
                  { label: "드론에 받은 데미지 감소", grade: "Blue", level: 7 },
                ],
              },
            ],
          },
        },
      ],
      confidence: "medium",
      screens: ["드론", "센티넬"],
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ans) }] }, finishReason: "STOP" }] },
      }),
    });
    const { status, json } = await call([FRAME]);
    const enemy = (json.stats as { enemy?: Record<string, unknown> } | undefined)?.enemy ?? {};
    check(`HTTP 200 (${status})`, status === 200, String(status));
    const h = enemy.hidden as { sentinelPassives?: { label: string; grade: string | null; level: number | null }[] };
    check(`센티넬 패시브 4칸 (${h.sentinelPassives?.length})`, h.sentinelPassives?.length === 4, JSON.stringify(h.sentinelPassives));

    /* 클라이언트 적용 단계 — UI 슬롯에만 채우고 엔진에는 안 들어간다 */
    const { draft, notes } = applyHidden(emptyDraft("B"), enemy as never);
    const sp = draft.sentinelPick?.passives ?? [];
    check(`센티넬 패시브 슬롯 4칸 채움 (${sp.length})`, sp.length === 4, JSON.stringify(sp));
    check(`계열 grp 15·15·17·18 (${sp.map((x) => x.grp).join("·")})`, sp.map((x) => x.grp).join("·") === "15·15·17·18", JSON.stringify(sp));
    check(`등급 Blue·Orange·Orange·Orange (${sp.map((x) => x.grade).join("·")})`, sp.map((x) => x.grade).join("·") === "Blue·Orange·Orange·Orange", JSON.stringify(sp));
    const raw = draftToRaw(draft) as Record<string, unknown>;
    check("센티넬 패시브는 엔진 입력에 없다 (이중 합산 방지)", !("sentinelPassives" in raw) && raw.sentUp === undefined, JSON.stringify({ sentUp: raw.sentUp }));

    const drones = draft.dronePicks.filter((d) => d.id);
    check(`드론 3기 채움 (${drones.length})`, drones.length === 3, JSON.stringify(drones.map((d) => d.star)));
    check(
      `성급 = 패시브 레벨 합 32·30·30 (${drones.map((d) => d.star).join("·")})`,
      drones.map((d) => d.star).join("·") === "32·30·30",
      JSON.stringify(drones.map((d) => ({ star: d.star, est: d.starEstimated }))),
    );
    check("패시브 합으로 푼 성급은 '추정' 이 아님", drones.every((d) => d.starEstimated !== true), JSON.stringify(drones.map((d) => d.starEstimated)));
    check("별 5개를 5성으로 잡지 않음", drones.every((d) => d.star !== 5), JSON.stringify(drones.map((d) => d.star)));
    check(`성급 미확인 note 없음 (${notes.filter((n) => n.includes("성급 미확인")).length})`, !notes.some((n) => n.includes("성급 미확인")), JSON.stringify(notes));

    /* 패시브를 하나도 못 읽은 경우 — 액티브 7급 구간(30~34) 가운데로 추정하고 note 로 알린다 */
    const bare = {
      ...(enemy as never as Record<string, unknown>),
      hidden: {
        spirits: [],
        sentinelLabel: "격노의 살육",
        sentinelLevel: 144,
        sentinelPassives: [],
        droneTotals: null,
        drones: [{ label: "궁수자리", element: "연소", level: 198, activeLv: 7, star: null, atk: null, hp: null, passives: [] }],
      },
    };
    const bareDraft = applyHidden(emptyDraft("B"), bare as never).draft;
    const bd = bareDraft.dronePicks.find((d) => d.id);
    check(`패시브 없으면 액티브 7급 → 32성 추정 (${bd?.star})`, bd?.star === 32 && bd?.starEstimated === true, JSON.stringify(bd));
    check(`추정 구간 30~34 (${bd?.starBand?.join("~")})`, bd?.starBand?.join("~") === "30~34", JSON.stringify(bd?.starBand));
  }

  /* ── 2026-12-17 18960 영상: 상대 화면이 본인 쪽에 붙던 문제 ── */
  console.log("\n[14] 숨은 변수 귀속 교정 — ownerName 으로 왼쪽/오른쪽 바로잡기");
  {
    const ans = {
      players: [
        {
          position: "left",
          name: "༒빨뚜༒",
          cp: 62_336_272,
          hp: 1_256_420,
          sentinelLabel: "격노의 살육",
          hidden: {
            ownerName: "圭비도圭",
            sentinelLabel: "격노의 살육",
            sentinelLevel: 144,
            sentinelPassives: [{ label: "치료 약화", grade: "Orange", level: 10 }],
            spirits: [{ label: "수령", level: 21 }],
            drones: [{ label: "궁수자리", level: 198, activeLv: 7, star: null, passives: [] }],
          },
        },
        { position: "right", name: "비도", cp: 67_392_136, hp: 1_346_373 },
      ],
      confidence: "high",
      screens: ["속성 비교", "드론", "센티넬"],
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ans) }] }, finishReason: "STOP" }] },
      }),
    });
    const { status, json } = await call([FRAME]);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    const self = (json.stats as { self?: Record<string, unknown> }).self ?? {};
    const enemy = (json.stats as { enemy?: Record<string, unknown> }).enemy ?? {};
    const eh = (enemy.hidden ?? {}) as {
      spirits?: unknown[];
      drones?: unknown[];
      sentinelPassives?: unknown[];
      ownerName?: string | null;
    };
    const sh = (self.hidden ?? {}) as { spirits?: unknown[]; drones?: unknown[] };
    check(`상대(비도)에게 드론 이동 (${eh.drones?.length})`, eh.drones?.length === 1, JSON.stringify(eh.drones));
    check(`상대에게 센티넬 패시브 이동 (${eh.sentinelPassives?.length})`, eh.sentinelPassives?.length === 1, JSON.stringify(eh.sentinelPassives));
    check(`상대에게 기혼 이동 (${eh.spirits?.length})`, eh.spirits?.length === 1, JSON.stringify(eh.spirits));
    check(`본인 쪽 숨은 변수는 비워짐 (${sh.drones?.length}/${sh.spirits?.length})`, !sh.drones?.length && !sh.spirits?.length, JSON.stringify(sh));
    check(`상대 이름·전투력 유지 (${enemy.name}/${enemy.cp})`, enemy.name === "비도" && enemy.cp === 67_392_136, `${enemy.name}/${enemy.cp}`);
    check(`본인 스탯 유지 (${self.cp})`, self.cp === 62_336_272, String(self.cp));
  }

  /* ── 2026-12-31 영상 20106: 창 제목 '유저'는 닉네임이 아니다 — ownerName 이 창 제목이면 귀속 교정을 포기한다 ── */
  console.log("\n[14b] ownerName 이 창 제목('유저'·'사용자'·'user')이면 귀속 교정을 하지 않는다");
  {
    for (const title of ["유저", "사용자", "user"]) {
      const ans = {
        players: [
          {
            position: "left",
            name: "༒빨뚜༒",
            cp: 63_373_572,
            hp: 1_273_014,
            hidden: {
              ownerName: title,
              sentinelLabel: null,
              sentinelLevel: null,
              sentinelPassives: [],
              spirits: [{ label: "수령", level: 24 }],
              drones: [],
            },
          },
          { position: "right", name: title, cp: 69_477_400, hp: 1_217_916 },
        ],
        confidence: "high",
        screens: ["유저", "속성 비교"],
        notes: "",
      };
      useScript({
        "gemini-3.5-flash-lite": () => ({
          status: 200,
          body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ans) }] }, finishReason: "STOP" }] },
        }),
      });
      const { status, json } = await call([FRAME]);
      const self = (json.stats as { self?: Record<string, unknown> }).self ?? {};
      const enemy = (json.stats as { enemy?: Record<string, unknown> }).enemy ?? {};
      const sh = (self.hidden ?? {}) as { spirits?: unknown[] };
      const eh = (enemy.hidden ?? {}) as { spirits?: unknown[] };
      check(`[${title}] HTTP 200 (${status})`, status === 200, String(status));
      check(`[${title}] 숨은 변수가 창 제목과 동명의 상대에게 옮겨지지 않는다 (self ${sh.spirits?.length ?? 0} / enemy ${eh.spirits?.length ?? 0})`, (sh.spirits?.length ?? 0) === 1 && (eh.spirits?.length ?? 0) === 0);
    }
  }

  /* ── 2026-12-18 5세트(set5) 자동 판독 ── */
  console.log("\n[15] 5세트(set5) 판독 전달·수동 설정 보존");
  {
    const { applyHidden } = await import("../src/lib/hidden-apply");
    const { emptyDraft } = await import("../src/lib/draft");
    const { sanitizePlayer } = await import("../src/lib/gemini-prompt");
    const { missingWindowKeys } = await import("../src/lib/parse-types");
    const { WINDOW_KEYS } = await import("../src/lib/fields");

    const ans = {
      players: [
        { position: "left", name: "나", cp: 45_607_960, hp: 183_766, set5: true },
        { position: "right", name: "상대", cp: 38_785_170, hp: 129_371, set5: "false" },
      ],
      confidence: "high",
      screens: ["진형"],
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ans) }] }, finishReason: "STOP" }] },
      }),
    });
    const { status, json } = await call([FRAME]);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      "프롬프트에 5세트 판독 절차·출력 키",
      receivedPrompt.includes("## 5세트 효과") &&
        receivedPrompt.includes("변형 5건 오픈") &&
        receivedPrompt.includes('"set5": true|false|null'),
    );
    const s15 = json.stats as { self?: Record<string, unknown>; enemy?: Record<string, unknown> };
    check(`본인 set5=true 전달 (${String(s15.self?.set5)})`, s15.self?.set5 === true, String(s15.self?.set5));
    check(
      `상대 set5 "false" → false 정규화 (${String(s15.enemy?.set5)})`,
      s15.enemy?.set5 === false,
      String(s15.enemy?.set5),
    );

    /* set5 만 있고 스탯이 없는 진형 스샷도 플레이어를 버리지 않는다 */
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: {
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ players: [{ position: "only", name: "크리", set5: true }], confidence: "medium", screens: ["진형"], notes: "" }) }],
              },
              finishReason: "STOP",
            },
          ],
        },
      }),
    });
    const onlyRes = await call([FRAME]);
    const onlyEnemy = (onlyRes.json.stats as { enemy?: Record<string, unknown> } | undefined)?.enemy;
    check(`set5 만 있는 플레이어도 남김 (${String(onlyEnemy?.set5)})`, onlyEnemy?.set5 === true, JSON.stringify(onlyEnemy));

    check("알 수 없는 set5 문자열은 null", sanitizePlayer({ position: "only", set5: "maybe" } as never).set5 === null);
    check("set5 없으면 null", sanitizePlayer({ position: "only" }).set5 === null);

    /* 클라이언트 적용 — true/false 만 반영, null/undefined 는 사용자가 수동으로 켜 둔 값을 유지 */
    const manualOn = { ...emptyDraft("나"), set5: true };
    const manualOff = emptyDraft("나");
    const parsedTrue = sanitizePlayer({ position: "only", set5: true }) as never;
    const parsedFalse = sanitizePlayer({ position: "only", set5: false }) as never;
    const parsedNull = sanitizePlayer({ position: "only", set5: null }) as never;
    const parsedMissing = sanitizePlayer({ position: "only" }) as never;
    check("클라이언트: set5=true → 초안 켜짐", applyHidden(manualOff, parsedTrue).draft.set5 === true);
    check("클라이언트: set5=false → 수동 ON 이라도 끔", applyHidden(manualOn, parsedFalse).draft.set5 === false);
    check("클라이언트: set5=null → 수동 ON 유지", applyHidden(manualOn, parsedNull).draft.set5 === true);
    check("클라이언트: set5=undefined → 수동 ON 유지", applyHidden(manualOn, parsedMissing).draft.set5 === true);
    check("클라이언트: set5=null → 수동 OFF 유지", applyHidden(manualOff, parsedNull).draft.set5 === false);
    const noHidden = applyHidden(manualOff, { ...(parsedTrue as Record<string, unknown>), hidden: undefined } as never);
    check("hidden 이 없는 진형·장비 상세 스샷도 set5 반영", noHidden.draft.set5 === true);

    /* 판독 누락 67행 계산 — PvP 영향 여부와 무관 */
    const side = sanitizePlayer({ position: "only", cp: 100, view: { viewElecUp: 65.8 } });
    const mk = missingWindowKeys(side);
    check(
      `missingWindowKeys: 채워진 2행(전투력·전기 강화) 빼고 ${WINDOW_KEYS.length - 2}개 누락`,
      mk.length === WINDOW_KEYS.length - 2 &&
        !mk.includes("cp") &&
        !mk.includes("viewElecUp") &&
        mk.includes("viewAirAtk") &&
        mk.includes("mainAtk"),
      `${mk.length}개`,
    );
    const unused = missingWindowKeys(null);
    check("side 없으면 누락 목록 빈 배열", unused.length === 0, String(unused.length));
  }

  /* ── 2026-12-19 슬롯별 공격 속성(mainAtkType·wingAtkType·missileAtkType·fighterAtkType) ── */
  console.log("\n[16] 슬롯별 공격 속성 판독 전달·정규화·수동 기본값 fallback");
  {
    const { sanitizePlayer } = await import("../src/lib/gemini-prompt");
    const { applySlotAtkTypes, setSlotAtkType } = await import("../src/lib/hidden-apply");
    const { emptyDraft, draftToRaw } = await import("../src/lib/draft");

    const ans = {
      players: [
        {
          position: "left",
          name: "나",
          cp: 62_020_280,
          hp: 1_251_000,
          set5: true,
          mainAtkType: "phys",
          wingAtkType: "phys",
          missileAtkType: "phys",
          fighterAtkType: "phys",
        },
        {
          position: "right",
          name: "상대",
          cp: 67_516_200,
          hp: 1_207_028,
          set5: false,
          mainAtkType: "energy",
          wingAtkType: null,
          missileAtkType: "maybe",
          fighterAtkType: "energy",
        },
      ],
      confidence: "high",
      screens: ["진형"],
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ans) }] }, finishReason: "STOP" }] },
      }),
    });
    const { status, json } = await call([FRAME]);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      "프롬프트에 슬롯별 속성 절차·세트 대조·추측 금지",
      receivedPrompt.includes("## 슬롯별 공격 속성") &&
        receivedPrompt.includes("정복자(Conqueror)") &&
        receivedPrompt.includes("파멸자(Destroyer)") &&
        receivedPrompt.includes("옵티머스 프라임(Optimus Prime)") &&
        receivedPrompt.includes("토르(Thor)") &&
        receivedPrompt.includes("메가트론(Megatron)") &&
        receivedPrompt.includes("세트(5/5)") &&
        receivedPrompt.includes("변형 5건 오픈") &&
        receivedPrompt.includes("네 슬롯을 모두") &&
        receivedPrompt.includes("추측 금지") &&
        receivedPrompt.includes('"mainAtkType": "phys"|"energy"|null') &&
        receivedPrompt.includes('"fighterAtkType": "phys"|"energy"|null'),
    );
    const s16 = json.stats as { self?: Record<string, unknown>; enemy?: Record<string, unknown> };
    const self = s16.self ?? {};
    const enemy = s16.enemy ?? {};
    check(
      "정복자 5/5 → 네 슬롯 phys 전달",
      self.mainAtkType === "phys" &&
        self.wingAtkType === "phys" &&
        self.missileAtkType === "phys" &&
        self.fighterAtkType === "phys",
      JSON.stringify({ m: self.mainAtkType, w: self.wingAtkType, mi: self.missileAtkType, f: self.fighterAtkType }),
    );
    check("혼합 세트: 명확한 슬롯만 energy, 나머지 null", enemy.mainAtkType === "energy" && enemy.fighterAtkType === "energy" && enemy.wingAtkType === null && enemy.missileAtkType === null, JSON.stringify({ m: enemy.mainAtkType, w: enemy.wingAtkType, mi: enemy.missileAtkType, f: enemy.fighterAtkType }));

    /* 정규화 — "phys"/"energy"(대소문자·앞뒤 공백)와 정확한 '물리'/'에너지'만 받고, 모호한 값은 null */
    const sp = sanitizePlayer({
      position: "only",
      mainAtkType: " Energy ",
      wingAtkType: "물리",
      missileAtkType: "에너지",
      fighterAtkType: "물리/에너지",
    } as never);
    check(
      `슬롯 정규화 (${String(sp.mainAtkType)}/${String(sp.wingAtkType)}/${String(sp.missileAtkType)}/${String(sp.fighterAtkType)})`,
      sp.mainAtkType === "energy" && sp.wingAtkType === "phys" && sp.missileAtkType === "energy" && sp.fighterAtkType === null,
    );
    const noSlot = sanitizePlayer({ position: "only" } as never);
    check(
      "슬롯 값이 없으면 모두 null",
      noSlot.mainAtkType === null && noSlot.wingAtkType === null && noSlot.missileAtkType === null && noSlot.fighterAtkType === null,
    );

    /* 슬롯 속성만 읽힌 진형 스샷 플레이어도 버리지 않는다 */
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      players: [{ position: "only", name: "크리", mainAtkType: "energy", fighterAtkType: "energy" }],
                      confidence: "medium",
                      screens: ["진형"],
                      notes: "",
                    }),
                  },
                ],
              },
              finishReason: "STOP",
            },
          ],
        },
      }),
    });
    const onlyRes = await call([FRAME]);
    const onlyEnemy = (onlyRes.json.stats as { enemy?: Record<string, unknown> } | undefined)?.enemy;
    check(
      `슬롯 속성만 있는 플레이어도 남김 (${String(onlyEnemy?.mainAtkType)})`,
      onlyEnemy?.mainAtkType === "energy" && onlyEnemy?.fighterAtkType === "energy",
      JSON.stringify(onlyEnemy),
    );

    /* 클라이언트 반영 — 값이 있으면 저장, null/undefined 면 필드를 지워 전체 atkType 을 따르게 한다 */
    const base = emptyDraft("나");
    base.atkType = "phys";
    base.mainAtkType = "energy";
    base.wingAtkType = "energy";
    base.missileAtkType = "energy";
    base.fighterAtkType = "energy";
    const applied = applySlotAtkTypes(base, {
      mainAtkType: "phys",
      wingAtkType: null,
      missileAtkType: undefined,
      fighterAtkType: "energy" as const,
    });
    check(
      `클라이언트: main=phys 반영 · null 슬롯 삭제 (${String(applied.mainAtkType)}/${String(applied.wingAtkType)}/${String(applied.missileAtkType)}/${String(applied.fighterAtkType)})`,
      applied.mainAtkType === "phys" &&
        applied.wingAtkType === undefined &&
        applied.missileAtkType === undefined &&
        applied.fighterAtkType === "energy" &&
        !("wingAtkType" in applied) &&
        !("missileAtkType" in applied),
    );
    const rawApplied = draftToRaw(applied) as Record<string, unknown>;
    check(
      "draftToRaw: 있는 슬롯만 넘기고 지운 슬롯은 키 없음(전체 atkType fallback)",
      rawApplied.mainAtkType === "phys" && rawApplied.fighterAtkType === "energy" && !("wingAtkType" in rawApplied) && !("missileAtkType" in rawApplied) && rawApplied.atkType === "phys",
      JSON.stringify({ m: rawApplied.mainAtkType, w: rawApplied.wingAtkType, mi: rawApplied.missileAtkType, f: rawApplied.fighterAtkType }),
    );

    /* 누락(진형 화면 없음 = 모두 null) → 슬롯은 모두 지워지고 raw 가 atkType-only 와 완전히 같다 */
    const cleared = applySlotAtkTypes(base, { mainAtkType: null, wingAtkType: null, missileAtkType: null, fighterAtkType: null });
    const plain = emptyDraft("나");
    plain.atkType = "phys";
    plain.fields.cp = "1000";
    plain.fields.hp = "1000";
    cleared.fields.cp = "1000";
    cleared.fields.hp = "1000";
    plain.fields.cp = "1000";
    plain.fields.hp = "1000";
    check(
      "미확인(null) 입력 → 슬롯 없이 atkType-only raw 와 완전히 일치",
      JSON.stringify(draftToRaw(cleared)) === JSON.stringify(draftToRaw(plain)),
      JSON.stringify(draftToRaw(cleared)),
    );

    /* 수기 UI 헬퍼 — 기본(전체)=null 이면 필드를 지운다 */
    const picked = setSlotAtkType(base, "mainAtkType", "energy");
    const reset = setSlotAtkType(picked, "mainAtkType", null);
    check("수기: 에너지 선택 후 기본(전체) → 필드 삭제", picked.mainAtkType === "energy" && reset.mainAtkType === undefined && !("mainAtkType" in reset));

    /* 기존 단일 atkType 동작 보존 — 슬롯 값이 없으면 raw 에 atkType 만 */
    const legacy = draftToRaw(emptyDraft("나")) as Record<string, unknown>;
    check(
      "기존 atkType 단일 입력은 슬롯 키 없이 그대로",
      legacy.atkType === "phys" && !("mainAtkType" in legacy) && !("wingAtkType" in legacy) && !("missileAtkType" in legacy) && !("fighterAtkType" in legacy),
    );
  }

  /* ── 2026-12-27 v7.17 정복자(Conqueror) 세트 + 주무기 노랑 이상 → 메인건 ×10 자동 적용 (수동 체크박스 제거) ── */
  console.log("\n[17] 5세트 이름(setName)·주무기 등급(mainGrade) 판독 → 정복자 + 노랑 이상 주무기만 ×10 자동 적용");
  {
    const { sanitizePlayer, pickSetName, pickMainGrade } = await import("../src/lib/gemini-prompt");
    const { applyHidden, applySetGrade } = await import("../src/lib/hidden-apply");
    const { emptyDraft, draftToRaw, loadMyDraft } = await import("../src/lib/draft");
    const { CONST, norm, profile } = await import("../src/lib/sim-engine");

    /* 프롬프트 — 세트 이름·주무기 등급 절차·매핑·출력 키 */
    useScript({});
    const first = await call([FRAME]);
    check(`HTTP 200 (${first.status})`, first.status === 200, String(first.status));
    check(
      "프롬프트에 setName 절차·5종 매핑·추측 금지·출력 키",
      receivedPrompt.includes("■ 세트 이름 — setName") &&
        receivedPrompt.includes('정복자 → "conqueror"') &&
        receivedPrompt.includes('파멸자 → "destroyer"') &&
        receivedPrompt.includes('토르 → "thor"') &&
        receivedPrompt.includes('옵티머스 프라임 → "optimus"') &&
        receivedPrompt.includes('메가트론 → "megatron"') &&
        receivedPrompt.includes("setName 은 null (추측 금지)") &&
        receivedPrompt.includes('"setName": "conqueror"|"destroyer"|"thor"|"optimus"|"megatron"|null'),
      "setName 지시 누락",
    );
    check(
      "프롬프트에 mainGrade 절차·5등급 서열·메인건 카드 한정·추측 금지·출력 키",
      receivedPrompt.includes("■ 주무기 등급 — mainGrade") &&
        receivedPrompt.includes('"blue" | "purple" | "yellow" | "red" | "rainbow" | null') &&
        receivedPrompt.includes("파랑(blue) < 보라(purple) < 노랑(yellow) < 빨강(red) < 무지개(rainbow)") &&
        receivedPrompt.includes("왼쪽 위 메인건 카드") &&
        receivedPrompt.includes("윙건·미사일·갑옷(방패)·전투기 카드의 테두리는 보지 마세요") &&
        receivedPrompt.includes("mainGrade 는 null (추측 금지)") &&
        receivedPrompt.includes("파스텔 하늘색 → 연보라 → 흰빛 그라데이션") &&
        receivedPrompt.includes("연보라니까 purple") &&
        receivedPrompt.includes("그라데이션 배경이면 purple 이 아니라 rainbow") &&
        receivedPrompt.includes("단색으로 어두운 보라/자주") &&
        receivedPrompt.includes("최고 등급(무지개)") &&
        receivedPrompt.includes('"mainGrade": "blue"|"purple"|"yellow"|"red"|"rainbow"|null'),
      "mainGrade 지시 누락",
    );
    check(
      "프롬프트에 rainbow 판별 규칙 — 파스텔 그라데이션+흰빛 밑줄=rainbow(최고 등급) · 단색 어두운 보라=purple · purple 오독 절대 금지",
      receivedPrompt.includes("파스텔 하늘~연보라 그라데이션 + 흰빛 밑줄을 \"연보라니까 purple\"로 읽지 마세요") &&
        receivedPrompt.includes("그라데이션 배경이면 purple 이 아니라 rainbow") &&
        receivedPrompt.includes("단색으로 어두운 보라/자주") &&
        receivedPrompt.includes("yellow/red/rainbow")
      ,
      "rainbow 판별 규칙 누락",
    );

    /* 실제 영상 19848·19849 — 19849 A(十빨뚜十) 진형 '정복자 세트(5/5)' · 19848 B(山姆大叔Sam) 프로필 '파멸자 세트(5/5)'
       2026-12-31 정정: 참고 프레임 profile_A_equip.png 의 A 주무기 카드(345★4)는 파스텔 하늘~연보라 그라데이션 + 금별 = rainbow(최고 등급).
       (v7.17 에서 연보라로 오독해 purple→×10 OFF 로 기록했던 것을 rainbow→×10 ON 으로 바로잡음) */
    const ans19848 = {
      players: [
        { position: "left", name: "十빨뚜十", cp: 62_887_404, hp: 1_226_558, set5: true, setName: "정복자 세트(5/5)", mainGrade: "무지개", atkType: "phys" },
        { position: "right", name: "山姆大叔Sam", cp: 75_509_832, hp: 1_233_967, set5: true, setName: "파멸자 세트(5/5)", mainGrade: "yellow", atkType: "energy" },
      ],
      confidence: "high",
      screens: ["진형", "속성 비교", "프로필"],
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ans19848) }] }, finishReason: "STOP" }] },
      }),
    });
    const r19848 = await call([FRAME]);
    const stA = r19848.json.stats as { self?: Record<string, unknown>; enemy?: Record<string, unknown> };
    check(`19848·19849: A=정복자 → setName conqueror (${String(stA.self?.setName)})`, stA.self?.setName === "conqueror", String(stA.self?.setName));
    check(`19848·19849: B=파멸자 → setName destroyer (${String(stA.enemy?.setName)})`, stA.enemy?.setName === "destroyer", String(stA.enemy?.setName));
    check(`19848·19849: A 주무기 '무지개' → mainGrade rainbow (${String(stA.self?.mainGrade)})`, stA.self?.mainGrade === "rainbow", String(stA.self?.mainGrade));
    check(`19848·19849: B 주무기 'yellow' → mainGrade yellow (${String(stA.enemy?.mainGrade)})`, stA.enemy?.mainGrade === "yellow", String(stA.enemy?.mainGrade));

    const applyA = applyHidden(emptyDraft("A"), stA.self as never).draft;
    const applyB = applyHidden(emptyDraft("B"), stA.enemy as never).draft;
    check(
      `클라이언트: 정복자 A + 주무기 무지개 → conqX10 자동 ON (${String(applyA.conqX10)})`,
      applyA.conqX10 === true && applyA.setName === "conqueror" && applyA.mainGrade === "rainbow",
      JSON.stringify({ conqX10: applyA.conqX10, setName: applyA.setName, mainGrade: applyA.mainGrade }),
    );
    check(
      `클라이언트: 파멸자 B + 주무기 노랑 → conqX10 미적용 (${String(applyB.conqX10)})`,
      applyB.conqX10 === false && applyB.setName === "destroyer" && applyB.mainGrade === "yellow",
      JSON.stringify({ conqX10: applyB.conqX10, setName: applyB.setName, mainGrade: applyB.mainGrade }),
    );
    const rawApplyA = draftToRaw(applyA) as Record<string, unknown>;
    const rawApplyB = draftToRaw(applyB) as Record<string, unknown>;
    check(`draftToRaw: 정복자 A + 무지개 → conqMainX10P = 3/420 (${String(rawApplyA.conqMainX10P)})`, rawApplyA.conqMainX10P === CONST.CONQ_MAIN_X10_P, String(rawApplyA.conqMainX10P));
    check("draftToRaw: 파멸자 B + 노랑 → conqMainX10P 키 없음", !("conqMainX10P" in rawApplyB), String(rawApplyB.conqMainX10P));
    const emptyRaw = draftToRaw(emptyDraft("빈")) as Record<string, unknown>;
    check("draftToRaw: 미판독 기본 초안 → conqMainX10P 키 없음(구 프리셋 불변)", !("conqMainX10P" in emptyRaw), String(emptyRaw.conqMainX10P));

    /* 실제 영상 19703~19705 — 19705 A 정복자(주무기 무지개 — A_t0_equip.png 345★4 파스텔 그라데이션+금별) · 19704/19705 B(player1061081) '토르 세트(5/5)'(주무기 무지개) */
    const ans19705 = {
      players: [
        { position: "left", name: "༒빨뚜༒", cp: 62_602_668, hp: 1_246_000, set5: true, setName: "정복자 세트(5/5)", mainGrade: "무지개", atkType: "phys" },
        { position: "right", name: "player1061081", cp: 72_023_320, hp: 1_356_000, set5: true, setName: "토르 세트(5/5)", mainGrade: "무지개", atkType: "energy" },
      ],
      confidence: "high",
      screens: ["진형", "프로필"],
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ans19705) }] }, finishReason: "STOP" }] },
      }),
    });
    const r19705 = await call([FRAME]);
    const stT = r19705.json.stats as { self?: Record<string, unknown>; enemy?: Record<string, unknown> };
    check(`19705: A=정복자 → conqueror (${String(stT.self?.setName)})`, stT.self?.setName === "conqueror", String(stT.self?.setName));
    check(`19705: B=토르 → thor (${String(stT.enemy?.setName)})`, stT.enemy?.setName === "thor", String(stT.enemy?.setName));
    check(`19705: A 주무기 '무지개' → mainGrade rainbow (${String(stT.self?.mainGrade)})`, stT.self?.mainGrade === "rainbow", String(stT.self?.mainGrade));
    check(`19705: B 주무기 '무지개' → mainGrade rainbow (${String(stT.enemy?.mainGrade)})`, stT.enemy?.mainGrade === "rainbow", String(stT.enemy?.mainGrade));

    const applyT = applyHidden(emptyDraft("A"), stT.self as never).draft;
    const thorApply = applyHidden(emptyDraft("B"), stT.enemy as never).draft;
    check(
      `클라이언트: 정복자 A + 주무기 무지개 → conqX10 자동 ON (${String(applyT.conqX10)})`,
      applyT.conqX10 === true && applyT.setName === "conqueror" && applyT.mainGrade === "rainbow",
      JSON.stringify({ conqX10: applyT.conqX10, setName: applyT.setName, mainGrade: applyT.mainGrade }),
    );
    check(
      `클라이언트: 토르 B + 주무기 무지개 → conqX10 자동 OFF (${String(thorApply.conqX10)})`,
      thorApply.conqX10 === false && thorApply.setName === "thor" && thorApply.mainGrade === "rainbow",
      JSON.stringify({ conqX10: thorApply.conqX10, setName: thorApply.setName, mainGrade: thorApply.mainGrade }),
    );
    const rawApplyT = draftToRaw(applyT) as Record<string, unknown>;
    const rawThor = draftToRaw(thorApply) as Record<string, unknown>;
    check(
      `draftToRaw: 정복자 + 주무기 무지개 → conqMainX10P = 3/420 (${String(rawApplyT.conqMainX10P)})`,
      rawApplyT.conqMainX10P === CONST.CONQ_MAIN_X10_P,
      String(rawApplyT.conqMainX10P),
    );
    check("draftToRaw: 토르 + 무지개 → conqMainX10P 키 없음", !("conqMainX10P" in rawThor), JSON.stringify(rawThor.conqMainX10P));

    /* 자동 판정 규칙 — 정복자 + 노랑/빨강/무지개 → true, 정복자 + 파랑/보라/미판독 → false, 비정복자 → false */
    const parsed = (setName: unknown, mainGrade: unknown) => sanitizePlayer({ position: "only", setName, mainGrade } as never) as never;
    for (const g of ["yellow", "red", "rainbow"]) {
      const r = applyHidden(emptyDraft("나"), parsed("conqueror", g)).draft;
      check(`규칙: 정복자 + ${g} → conqX10 true (${String(r.conqX10)})`, r.conqX10 === true, JSON.stringify({ conqX10: r.conqX10, mainGrade: r.mainGrade }));
      const rawG = draftToRaw(r) as Record<string, unknown>;
      check(
        `규칙: 정복자 + ${g} → conqMainX10P = 3/420 (${String(rawG.conqMainX10P)})`,
        rawG.conqMainX10P === CONST.CONQ_MAIN_X10_P,
        String(rawG.conqMainX10P),
      );
    }
    /* 2026-12-31 rainbow 회귀 — 정복자 + 한글 '무지개' → mainGrade rainbow · conqX10 true (파스텔 그라데이션을 purple 로 읽어 ×10 끄던 오독 방지) */
    {
      const r = applyHidden(emptyDraft("나"), parsed("conqueror", "무지개")).draft;
      check(
        `규칙: 정복자 + '무지개'(한글) → rainbow · conqX10 true (${String(r.mainGrade)} · ${String(r.conqX10)})`,
        r.mainGrade === "rainbow" && r.conqX10 === true,
        JSON.stringify({ conqX10: r.conqX10, mainGrade: r.mainGrade }),
      );
    }
    const offCases: [unknown, unknown, string][] = [
      ["conqueror", "blue", "정복자 + 파랑"],
      ["conqueror", "purple", "정복자 + 보라"],
      ["conqueror", null, "정복자 + 주무기 미판독(null)"],
      ["destroyer", "rainbow", "파멸자 + 무지개"],
      ["thor", "rainbow", "토르 + 무지개"],
      ["optimus", "yellow", "옵티머스 + 노랑"],
      ["megatron", "red", "메가트론 + 빨강"],
      [null, "yellow", "세트 미판독 + 노랑"],
      [undefined, undefined, "세트·등급 모두 미판독"],
    ];
    for (const [s, g, label] of offCases) {
      const r = applyHidden(emptyDraft("나"), parsed(s, g)).draft;
      check(`규칙: ${label} → conqX10 미적용 (${String(r.conqX10)})`, r.conqX10 !== true, JSON.stringify({ conqX10: r.conqX10, setName: r.setName, mainGrade: r.mainGrade }));
    }
    /* 정복자 + 미판독(null) 케이스는 상태값도 확인 — setName 은 저장, mainGrade 는 없음, conqX10 은 false */
    {
      const r = applyHidden(emptyDraft("나"), parsed("conqueror", null)).draft;
      check(
        "규칙: 정복자 + 주무기 미판독은 false 로 확정 (수동 토글 없음)",
        r.conqX10 === false && r.setName === "conqueror" && r.mainGrade === undefined,
        JSON.stringify({ conqX10: r.conqX10, setName: r.setName, mainGrade: r.mainGrade }),
      );
    }
    /* 이전에 노랑으로 켜졌어도 이번 판독이 정복자+보라면 끈다 */
    {
      const on = applyHidden(emptyDraft("나"), parsed("conqueror", "yellow")).draft;
      const off = applyHidden(on, parsed("conqueror", "purple")).draft;
      check("규칙: 켜짐 → 다음 판독 정복자+보라 → 꺼짐", on.conqX10 === true && off.conqX10 === false && off.mainGrade === "purple");
    }

    /* 세트 이름만 있는 진형 스샷 플레이어도 버리지 않는다 */
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: {
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ players: [{ position: "only", name: "크리", setName: "정복자 세트(5/5)" }], confidence: "medium", screens: ["진형"], notes: "" }) }],
              },
              finishReason: "STOP",
            },
          ],
        },
      }),
    });
    const onlyRes = await call([FRAME]);
    const onlyEnemy = (onlyRes.json.stats as { enemy?: Record<string, unknown> } | undefined)?.enemy;
    check(
      `setName 만 있는 플레이어도 남김 (${String(onlyEnemy?.setName)} · set5 ${String(onlyEnemy?.set5)})`,
      onlyEnemy?.setName === "conqueror" && onlyEnemy?.set5 === null && onlyEnemy?.mainGrade === null,
      JSON.stringify(onlyEnemy),
    );
    /* 주무기 등급만 있는 플레이어도 버리지 않는다 */
    useScript({
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: {
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ players: [{ position: "only", name: "크리", mainGrade: "red" }], confidence: "medium", screens: ["장비 상세"], notes: "" }) }],
              },
              finishReason: "STOP",
            },
          ],
        },
      }),
    });
    const gradeOnlyRes = await call([FRAME]);
    const gradeOnlyEnemy = (gradeOnlyRes.json.stats as { enemy?: Record<string, unknown> } | undefined)?.enemy;
    check(
      `mainGrade 만 있는 플레이어도 남김 (${String(gradeOnlyEnemy?.mainGrade)} · setName ${String(gradeOnlyEnemy?.setName)})`,
      gradeOnlyEnemy?.mainGrade === "red" && gradeOnlyEnemy?.setName === null,
      JSON.stringify(gradeOnlyEnemy),
    );

    /* 정규화 — setName: 영문 키·한글 이름·'OO 세트(5/5)' 문자열 허용, 모호한 값은 null */
    const cases: [unknown, string | null][] = [
      ["conqueror", "conqueror"],
      ["Conqueror", "conqueror"],
      ["정복자", "conqueror"],
      ["정복자 세트(5/5)", "conqueror"],
      ["정복자(Conqueror) 세트(5/5)", "conqueror"],
      ["파멸자 세트(3/5)", "destroyer"],
      [" Destroyer ", "destroyer"],
      ["Thor", "thor"],
      ["토르", "thor"],
      ["옵티머스 프라임", "optimus"],
      ["Optimus Prime", "optimus"],
      ["메가트론", "megatron"],
      ["Megatron", "megatron"],
      ["정복자/파멸자", null],
      ["maybe", null],
      ["", null],
      [null, null],
      [undefined, null],
    ];
    for (const [input, want] of cases) {
      const got = pickSetName(input);
      check(`pickSetName(${JSON.stringify(input)}) = ${String(want)} (${String(got)})`, got === want, String(got));
    }
    check("setName 없으면 null", sanitizePlayer({ position: "only" }).setName === null);
    check("setName 정규화는 sanitizePlayer 에서도 적용", sanitizePlayer({ position: "only", setName: "THOR" } as never).setName === "thor");

    /* 정규화 — mainGrade: 한/영 등급 이름·별칭·'노란 테두리' 같은 문자열 허용, 모호한 값은 null */
    const gcases: [unknown, string | null][] = [
      ["yellow", "yellow"],
      ["Yellow", "yellow"],
      ["노랑", "yellow"],
      ["노란색", "yellow"],
      ["노란 테두리", "yellow"],
      ["금색", "yellow"],
      ["황금", "yellow"],
      ["gold", "yellow"],
      ["legendary", "yellow"],
      ["red", "red"],
      ["빨강", "red"],
      ["붉은색", "red"],
      ["mythic", "red"],
      ["rainbow", "rainbow"],
      ["무지개", "rainbow"],
      ["chromatic", "rainbow"],
      ["purple", "purple"],
      ["보라", "purple"],
      ["epic", "purple"],
      ["blue", "blue"],
      ["파랑", "blue"],
      ["rare", "blue"],
      ["yellow/red", null],
      ["maybe", null],
      ["", null],
      [null, null],
      [undefined, null],
      [3, null],
    ];
    for (const [input, want] of gcases) {
      const got = pickMainGrade(input);
      check(`pickMainGrade(${JSON.stringify(input)}) = ${String(want)} (${String(got)})`, got === want, String(got));
    }
    check("mainGrade 없으면 null", sanitizePlayer({ position: "only" }).mainGrade === null);
    check("mainGrade 정규화는 sanitizePlayer 에서도 적용", sanitizePlayer({ position: "only", mainGrade: "GOLD" } as never).mainGrade === "yellow");

    /* 클라이언트 적용 — 이번 판독에 세트·등급 정보가 하나도 없으면(null) 이전 판독 상태를 유지한다 */
    const parsedNull = sanitizePlayer({ position: "only", setName: null, mainGrade: null }) as never;
    const parsedMissing = sanitizePlayer({ position: "only" }) as never;
    const prevOn = { ...applyT };
    check("클라이언트: corrupt setName 은 무시", applySetGrade(emptyDraft("나"), { setName: "weird" as never }).setName === undefined);
    check("클라이언트: corrupt mainGrade 는 무시", applySetGrade(emptyDraft("나"), { mainGrade: "weird" as never }).conqX10 === undefined);
    check("클라이언트: setName=null·mainGrade=null → 이전 ON 유지", applyHidden(prevOn, parsedNull).draft.conqX10 === true);
    check("클라이언트: setName=undefined·mainGrade=undefined → 이전 ON 유지", applyHidden(prevOn, parsedMissing).draft.conqX10 === true);
    check("클라이언트: 미판독 → 이전 OFF 유지", applyHidden(emptyDraft("나"), parsedNull).draft.conqX10 !== true);
    const noHiddenSet = applyHidden(emptyDraft("나"), { ...(parsed("conqueror", "yellow") as Record<string, unknown>), hidden: undefined } as never);
    check("hidden 이 없는 진형 스샷도 setName·mainGrade 반영", noHiddenSet.draft.conqX10 === true && noHiddenSet.draft.setName === "conqueror" && noHiddenSet.draft.mainGrade === "yellow");

    /* 수동 체크박스 제거 확인 — applyHidden 결과에 수동 토글로 켜는 경로가 없다(파멸자+빨강 → false) */
    check("클라이언트: 파멸자+빨강은 켜지지 않음", applyHidden(emptyDraft("나"), parsed("destroyer", "red")).draft.conqX10 === false);

    /* 엔진 연결 — conqMainX10P 가 profile.mainX10F = 1 + (10−1)·p 로 들어간다 */
    const meSide = norm({ ...(draftToRaw(applyT) as object), cp: 62_602_668, hp: 1_246_000 } as never);
    const foeSide = norm({ ...(draftToRaw(applyB) as object), cp: 75_509_832, hp: 1_233_967 } as never);
    const profX10 = profile(meSide, foeSide);
    check(
      `엔진 mainX10F = 1 + 9·(3/420) (${profX10.mainX10F})`,
      Math.abs(profX10.mainX10F - (1 + 9 * (3 / 420))) < 1e-12,
      String(profX10.mainX10F),
    );
    const profNo = profile(norm({ ...(draftToRaw(emptyDraft("나")) as object), cp: 62_887_404, hp: 1_226_558 } as never), foeSide);
    check(`엔진 mainX10F 미적용 = 1 (${profNo.mainX10F})`, profNo.mainX10F === 1, String(profNo.mainX10F));

    /* 저장·복원 — setName·mainGrade 로 conqX10 을 다시 계산한다(저장된 conqX10 은 믿지 않음) */
    const store: Record<string, string> = {
      "wfpvp.me.v1": JSON.stringify({ name: "나", fields: { cp: "62887404", hp: "1226558" }, setName: "conqueror", mainGrade: "yellow", conqX10: true }),
    };
    const w = { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: () => {}, removeItem: () => {} } };
    const g = globalThis as unknown as { window?: unknown };
    g.window = w;
    try {
      const saved = loadMyDraft();
      check(
        "저장값 복원: setName=conqueror · mainGrade=yellow → conqX10=true",
        saved?.setName === "conqueror" && saved?.mainGrade === "yellow" && saved?.conqX10 === true,
        JSON.stringify({ setName: saved?.setName, mainGrade: saved?.mainGrade, conqX10: saved?.conqX10 }),
      );
      /* 구버전(v7.15) 저장값처럼 mainGrade 없이 conqX10=true 만 있으면 → 미판독이므로 false */
      store["wfpvp.me.v1"] = JSON.stringify({ name: "나", fields: { cp: "62887404", hp: "1226558" }, setName: "conqueror", conqX10: true });
      const legacy = loadMyDraft();
      check(
        "저장값 복원: 구버전 conqX10=true 만 있고 mainGrade 없음 → false",
        legacy?.setName === "conqueror" && legacy?.conqX10 === false && legacy?.mainGrade === undefined,
        JSON.stringify({ setName: legacy?.setName, mainGrade: legacy?.mainGrade, conqX10: legacy?.conqX10 }),
      );
      store["wfpvp.me.v1"] = JSON.stringify({ name: "나", fields: { cp: "62887404", hp: "1226558" }, setName: "conqueror", mainGrade: "purple", conqX10: true });
      const purpleSaved = loadMyDraft();
      check(
        "저장값 복원: 정복자+보라 → conqX10=false",
        purpleSaved?.setName === "conqueror" && purpleSaved?.mainGrade === "purple" && purpleSaved?.conqX10 === false,
        JSON.stringify({ setName: purpleSaved?.setName, mainGrade: purpleSaved?.mainGrade, conqX10: purpleSaved?.conqX10 }),
      );
      store["wfpvp.me.v1"] = JSON.stringify({ name: "나", fields: { cp: "62887404", hp: "1226558" }, setName: "weird", conqX10: true });
      const bad = loadMyDraft();
      check(
        "저장값 복원: 이상한 setName 은 버림 · conqX10=false",
        bad?.setName === undefined && !("setName" in (bad ?? {})) && bad?.conqX10 === false,
        JSON.stringify({ setName: bad?.setName, conqX10: bad?.conqX10 }),
      );
    } finally {
      delete g.window;
    }
  }


  /* ── 2026-12-31 v5.5: ①/② 2콜 병렬 분할 ─────────────────────────────────── */
  console.log("\n[18] 판독 2콜 분할 — ①핵심(39행+숨은 변수) / ②참고(28행) 프롬프트가 갈라지고 같은 26장을 각각 받는다");
  {
    useScript({});
    const { status, json } = await call(Array.from({ length: 26 }, () => FRAME));
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      `① 프롬프트에 ① 표가 있고 ② 표가 없다 (${prompts.core.includes("## ① PvP 계산 항목")} / ${prompts.core.includes("## ② 참고 항목")})`,
      prompts.core.includes("## ① PvP 계산 항목") && !prompts.core.includes("## ② 참고 항목"),
    );
    check(
      `② 프롬프트에 ② 표가 있고 ① 표가 없다 (${prompts.view.includes("## ② 참고 항목")} / ${prompts.view.includes("## ① PvP 계산 항목")})`,
      prompts.view.includes("## ② 참고 항목") && !prompts.view.includes("## ① PvP 계산 항목"),
    );
    check(
      "① 프롬프트에는 숨은 변수(드론·기혼·센티넬) 지시가 있다",
      prompts.core.includes("## 숨은 변수") && prompts.core.includes("## 5세트 효과"),
    );
    check("② 프롬프트에는 숨은 변수 지시를 넣지 않는다(출력 작게)", !prompts.view.includes("## 숨은 변수"));
    check(
      `두 호출 모두 26장을 받는다 (${receivedImages} · view ${imagesByKind.view})`,
      receivedImages === 26 && imagesByKind.view === 26,
      `${receivedImages}/${imagesByKind.view}`,
    );
    check(
      `① 호출은 ② 필드 키를 묻지 않는다`,
      !prompts.core.includes("viewEliteDmgUp") && !prompts.core.includes('"view"'),
    );
    const split = (json.meta as { split?: { core?: string; view?: string } } | undefined)?.split;
    check(
      `meta.split 에 두 호출 모델 기록 (${JSON.stringify(split)})`,
      split?.core === "gemini-3.5-flash-lite" && split?.view === "gemini-3.5-flash-lite",
      JSON.stringify(split),
    );
  }

  console.log("\n[19] ② 참고 항목 필수화 · 엘리트 공격/데미지 증가 혼동 트랩이 프롬프트에 있다");
  {
    check(
      "② 항목은 '보이면 반드시 채운다'로 지시(선택 사항 아님)",
      prompts.view.includes("②도 필수입니다") && prompts.view.includes("반드시 값을 채우세요") && !prompts.view.includes("②가 확실치 않으면 null"),
    );
    check(
      "엘리트 적에 대한 데미지 증가 ↔ 공격 혼동 트랩 명시",
      prompts.view.includes("'엘리트 적에 대한 데미지 증가'(예: 43.20%) 와 '엘리트 적에 대한 공격'(예: 2598)은 서로 다른 행입니다") &&
        prompts.view.includes("공격 행의 정수(2598)를 데미지 증가(%) 행에 절대 쓰지 마세요"),
    );
    check(
      "출력 전 67행 마지막 점검 지시",
      prompts.view.includes("## 출력 전 마지막 점검") && prompts.core.includes("## 출력 전 마지막 점검"),
    );
    check(
      `② 출력 스키마는 28행만 (${prompts.view.includes('"view": {"viewElecUp"')})`,
      prompts.view.includes('"view": {"viewElecUp"') && !prompts.view.includes('"hidden"'),
    );
  }

  console.log("\n[20] % 상한 1000 · 2598% (= 같은 사이드 정수행 값 복사) 차단");
  {
    const { sanitizePlayer } = await import("../src/lib/gemini-prompt");
    const { PERCENT_MAX, isCopiedPercent } = await import("../src/lib/fields");
    check(`% 상한 = 1000 (${PERCENT_MAX})`, PERCENT_MAX === 1000, String(PERCENT_MAX));
    check("isCopiedPercent(2598, [2598]) = true", isCopiedPercent(2598, [2598]) === true);
    check("isCopiedPercent(43.2, [2598]) = false", isCopiedPercent(43.2, [2598]) === false);
    check("isCopiedPercent(104.49, [2586, 2811]) = false", isCopiedPercent(104.49, [2586, 2811]) === false);
    check("isCopiedPercent(0, [0]) = false", isCopiedPercent(0, [0]) === false);

    /* 실제 20145 회차 모양: 36행(엘리트 적에 대한 데미지 증가)=2598 · 65행(엘리트 적에 대한 공격)=2598 */
    const p2598 = sanitizePlayer({
      position: "right",
      cp: 69_477_400,
      name: "이압",
      crit: 107.3,
      view: { viewEliteDmgUp: 2598, viewEliteAtk: 2598, viewNormalDmgUp: 27.6 },
    } as never);
    const v2598 = (p2598.view ?? {}) as Record<string, number | null>;
    check(`2598% → null (${String(v2598.viewEliteDmgUp)})`, v2598.viewEliteDmgUp === null);
    check(`엘리트 적에 대한 공격 2598 은 그대로 (${String(v2598.viewEliteAtk)})`, v2598.viewEliteAtk === 2598);
    check(`정상 % 값은 유지 (${String(v2598.viewNormalDmgUp)})`, v2598.viewNormalDmgUp === 27.6);
    check(`크리티컬률 107.3 유지 (${String(p2598.crit)})`, p2598.crit === 107.3);

    /* 상한 1000 — 실측 최고 명중률 437.51 은 통과, 1200 같은 값은 버린다 */
    const pBound = sanitizePlayer({ position: "only", acc: 437.51, dodge: 100.0, viewBossDmgUp: 1200 } as never);
    check(`명중률 437.51 통과 (${String(pBound.acc)})`, pBound.acc === 437.51);
    check(`회피율 100 통과 (${String(pBound.dodge)})`, pBound.dodge === 100);
    const vBound = (pBound.view ?? {}) as Record<string, number | null>;
    check(`% 상한 1000 초과(1200) → null (${String(vBound.viewBossDmgUp)})`, vBound.viewBossDmgUp === null);
  }

  console.log("\n[21] ①/② 병합 — 참고 호출이 한쪽만·부분만 와도 ① 결과를 살려 붙인다");
  {
    const coreAns = {
      players: [
        { position: "left", name: "十빨뚜十", cp: 63_373_572, hp: 1_273_014, crit: 372.02, mainAtk: 285_639 },
        { position: "right", name: "이압", cp: 69_477_398, hp: 1_217_916, crit: 107.3, mainAtk: 315_799 },
      ],
      confidence: "high",
      screens: ["속성 비교"],
      notes: "",
    };
    const viewAns = {
      players: [
        { position: "right", name: "이압", cp: 69_477_398, view: { viewEliteDmgUp: 43.2, viewGroundDmgDown: 50.8, viewMissileTakenDown: 12 } },
      ],
      confidence: "high",
      notes: "",
    };
    useScript({
      "gemini-3.5-flash-lite|view": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(viewAns) }] }, finishReason: "STOP" }] },
      }),
      "gemini-3.5-flash-lite": () => ({
        status: 200,
        body: { candidates: [{ content: { parts: [{ text: JSON.stringify(coreAns) }] }, finishReason: "STOP" }] },
      }),
    });
    const { status, json } = await call([FRAME]);
    const st = json.stats as { self?: Record<string, unknown>; enemy?: Record<string, unknown> };
    const enemyView = (st.enemy?.view ?? {}) as Record<string, number | null>;
    const selfView = (st.self?.view ?? {}) as Record<string, number | null>;
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`① 값 유지 — 상대 전투력 (${String(st.enemy?.cp)})`, st.enemy?.cp === 69_477_398);
    check(`② 값이 오른쪽(상대)에 붙는다 (${String(enemyView.viewEliteDmgUp)})`, enemyView.viewEliteDmgUp === 43.2);
    check(`② 가 3행만 와도 그대로 (${String(enemyView.viewGroundDmgDown)}/${String(enemyView.viewMissileTakenDown)})`, enemyView.viewGroundDmgDown === 50.8 && enemyView.viewMissileTakenDown === 12);
    check(`② 가 없는 왼쪽은 전부 null (${String(selfView.viewEliteDmgUp)})`, selfView.viewEliteDmgUp === null);
    check(`② 가 없는 행은 null 유지 (${String(enemyView.viewBossDmgUp)})`, enemyView.viewBossDmgUp === null);
    const missing = (json.meta as { missing?: { enemy?: string[] } }).missing;
    check(
      `누락 계산에 ② 행이 반영된다 (상대 누락 ${missing?.enemy?.length}개)`,
      Array.isArray(missing?.enemy) && !missing.enemy.includes("viewEliteDmgUp" as never) && missing.enemy.includes("viewBossDmgUp" as never),
      JSON.stringify(missing?.enemy?.slice(0, 6)),
    );
  }

  console.log("\n[22] ② 호출이 실패해도 ① 결과로 200 을 돌려주고 안내를 남긴다");
  {
    const congested = () => ({ status: 400, message: "Model not available for this API key" });
    useScript({
      "gemini-3.5-flash-lite|view": congested,
      "gemini-flash-lite-latest|view": congested,
      "gemini-3.8-flash|view": congested,
      "gemini-3.5-flash|view": congested,
      "gemini-2.5-flash-lite|view": congested,
    });
    const { status, json } = await call([FRAME]);
    const st = json.stats as { enemy?: Record<string, unknown> };
    const meta = json.meta as { split?: { core?: string; view?: string }; notes?: string };
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`① 판독 결과 유지 (${String(st.enemy?.cp)})`, st.enemy?.cp === 60_557_464);
    check(`meta.split.view = failed (${String(meta.split?.view)})`, meta.split?.view === "failed", JSON.stringify(meta.split));
    check(
      `notes 에 다시 올려 달라는 안내 (${String(meta.notes).slice(0, 60)})`,
      typeof meta.notes === "string" && meta.notes.includes("참고 행"),
      String(meta.notes),
    );
    check(
      `② 는 시도 후 실패로 끝난다 (view 호출 ${modelCalls.filter((c) => c.kind === "view").length}회)`,
      modelCalls.filter((c) => c.kind === "view").length >= 2,
      String(modelCalls.filter((c) => c.kind === "view").length),
    );
  }

  console.log("\n[23] ① 호출이 실패하면 ② 만으로는 답하지 않는다(핵심 값이 없으면 계산 불가)");
  {
    const congested = () => ({ status: 503, message: "The model is overloaded. Please try again later." });
    useScript({
      "gemini-3.5-flash-lite": congested,
      "gemini-flash-lite-latest": congested,
      "gemini-3.8-flash": congested,
      "gemini-3.5-flash": congested,
      "gemini-2.5-flash-lite": congested,
    });
    const { status, json } = await call([FRAME]);
    check(`HTTP 503 (${status})`, status === 503, String(status));
    check(`error=busy (${String(json.error)})`, json.error === "busy", String(json.error));
    const tried = (json.triedModels ?? []) as string[];
    check(`triedModels 는 모델별로 중복 없이 (${tried.length}건)`, tried.length === 5, JSON.stringify(tried));
  }

  mock.close();
  console.log(failed === 0 ? "\nAPI 라우트 통합 검증 통과 ✅\n" : `\n실패 ${failed}건 ❌\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
