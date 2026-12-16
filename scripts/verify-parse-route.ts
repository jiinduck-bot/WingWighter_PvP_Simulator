/**
 * /api/parse-stats 라우트 통합 검증 — Gemini를 로컬 목 서버로 바꿔 실제 핸들러를 호출한다.
 *
 *   npx tsx scripts/verify-parse-route.ts
 *
 * 확인하는 것:
 *  - 22장(스크린샷+동영상 프레임)까지 받아 Gemini 페이로드에 그대로 넣는지
 *  - 23장째는 잘라내는지(MAX_IMAGES = 22)
 *  - Gemini JSON 응답을 ParsedSide로 정리·병합하는지
 *  - 키가 없을 때 503 missing_api_key로 안내하는지
 *  - 기본 모델이 503(혼잡)·429 면 짧은 지연 후 예비 모델로 폴백하는지
 *  - 400/403/404(계정 미제공) 모델은 지연 없이 건너뛰는지, 폴백 모델의 thinking 분기가 맞는지
 *  - 모든 후보가 혼잡하면 503 busy + 한글 안내를 주는지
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
type ModelCall = { model: string; at: number; generationConfig: Record<string, unknown> };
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

function geminiSuccess() {
  return {
    candidates: [{ content: { parts: [{ text: JSON.stringify(ANSWER) }] }, finishReason: "STOP" }],
  };
}

async function main() {
  let receivedImages = 0;
  let receivedPrompt = "";
  let receivedUrl = "";
  let receivedGenerationConfig: Record<string, unknown> = {};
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
      const model = /\/models\/([^:/]+):/.exec(receivedUrl)?.[1] ?? "";
      const json = JSON.parse(body) as {
        contents?: { parts?: { text?: string; inlineData?: unknown }[] }[];
        generationConfig?: Record<string, unknown>;
      };
      receivedGenerationConfig = json.generationConfig ?? {};
      const parts = json.contents?.[0]?.parts ?? [];
      receivedPrompt = parts.find((p) => typeof p.text === "string")?.text ?? "";
      receivedImages = parts.filter((p) => p.inlineData).length;

      const attempt = modelCalls.filter((c) => c.model === model).length;
      modelCalls.push({ model, at: Date.now(), generationConfig: receivedGenerationConfig });

      const scripted = script[model]?.(attempt) ?? null;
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

  console.log("\n[1] 22장을 그대로 판독에 넣는다");
  {
    useScript({});
    const { status, json } = await call(Array.from({ length: 22 }, () => FRAME));
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`Gemini에 22장 전달 (${receivedImages})`, receivedImages === 22, String(receivedImages));
    check(`응답 images=22 (${json.images})`, json.images === 22, String(json.images));
    const meta = json.meta as { confidence?: string; screens?: string[] } | undefined;
    check("신뢰도 high", meta?.confidence === "high", String(meta?.confidence));
    check("화면 목록 2개", (meta?.screens ?? []).length === 2, JSON.stringify(meta?.screens));
    const stats = json.stats as { enemy?: Record<string, unknown> } | undefined;
    check("상대 전투력 60557464", stats?.enemy?.cp === 60_557_464, String(stats?.enemy?.cp));
    check("닉네임 공백 정리", stats?.enemy?.name === "༒상대༒", String(stats?.enemy?.name));
    check("센티넬 sky 매핑", stats?.enemy?.sentinel === "sky", String(stats?.enemy?.sentinel));
    check("공격 속성 phys", stats?.enemy?.atkType === "phys", String(stats?.enemy?.atkType));
    check("프롬프트에 프레임 병합 지시", receivedPrompt.includes("동영상 프레임") && receivedPrompt.includes("최대 22장"));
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
  }

  console.log("\n[2] 23장째는 잘라낸다");
  {
    useScript({});
    const { status, json } = await call(Array.from({ length: 23 }, () => FRAME));
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`Gemini에 22장만 (${receivedImages})`, receivedImages === 22, String(receivedImages));
    check(`응답 images=22 (${json.images})`, json.images === 22, String(json.images));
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
    const order = modelCalls.map((c) => c.model);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      `1차 모델 → 예비 모델 순서 (${order.join(" → ")})`,
      order[0] === "gemini-3.5-flash-lite" && order[1] === "gemini-flash-lite-latest",
      order.join(","),
    );
    check(
      `응답 model=gemini-flash-lite-latest (${json.model})`,
      json.model === "gemini-flash-lite-latest",
      String(json.model),
    );
    check("fallback=true 표시", json.fallback === true, String(json.fallback));
    const tried = (json.triedModels ?? []) as string[];
    check(`triedModels 에 503 기록 (${tried.join(",")})`, tried[0] === "gemini-3.5-flash-lite:503", JSON.stringify(tried));
    check(`폴백 전 600ms 이상 대기 (${elapsed}ms)`, modelCalls[1].at - modelCalls[0].at >= 550, String(modelCalls[1].at - modelCalls[0].at));
    const aliasThinking = modelCalls[1].generationConfig.thinkingConfig;
    check(
      "별칭(-latest)은 thinking 설정 없이(해석된 계열 불명) temperature 만",
      aliasThinking === undefined && typeof modelCalls[1].generationConfig.temperature === "number",
      JSON.stringify(modelCalls[1].generationConfig),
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
    const order = modelCalls.map((c) => c.model);
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(
      `404 → 400 → 3.8-flash 순서 (${order.join(" → ")})`,
      JSON.stringify(order) ===
        JSON.stringify(["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.8-flash"]),
      order.join(","),
    );
    check(`응답 model=gemini-3.8-flash (${String(json.model)})`, json.model === "gemini-3.8-flash", String(json.model));
    const cfg = modelCalls[2].generationConfig;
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
    const order = modelCalls.map((c) => c.model);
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
    check(`maxImages=22 (${json.maxImages})`, json.maxImages === 22, String(json.maxImages));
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

  mock.close();
  console.log(failed === 0 ? "\nAPI 라우트 통합 검증 통과 ✅\n" : `\n실패 ${failed}건 ❌\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
