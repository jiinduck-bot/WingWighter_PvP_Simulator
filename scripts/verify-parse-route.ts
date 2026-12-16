/**
 * /api/parse-stats 라우트 통합 검증 — Gemini를 로컬 목 서버로 바꿔 실제 핸들러를 호출한다.
 *
 *   npx tsx scripts/verify-parse-route.ts
 *
 * 확인하는 것:
 *  - 12장(스크린샷+동영상 프레임)까지 받아 Gemini 페이로드에 그대로 넣는지
 *  - 13장째는 잘라내는지(MAX_IMAGES = 12)
 *  - Gemini JSON 응답을 ParsedSide로 정리·병합하는지
 *  - 키가 없을 때 503 missing_api_key로 안내하는지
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

async function main() {
  let receivedImages = 0;
  let receivedPrompt = "";
  let receivedUrl = "";
  let receivedGenerationConfig: Record<string, unknown> = {};

  const mock = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      receivedUrl = req.url ?? "";
      const json = JSON.parse(body) as {
        contents?: { parts?: { text?: string; inlineData?: unknown }[] }[];
        generationConfig?: Record<string, unknown>;
      };
      receivedGenerationConfig = json.generationConfig ?? {};
      const parts = json.contents?.[0]?.parts ?? [];
      receivedPrompt = parts.find((p) => typeof p.text === "string")?.text ?? "";
      receivedImages = parts.filter((p) => p.inlineData).length;
      const answer = {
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
            hidden: {
              sentinelLabel: "천공의 기기",
              sentinelLevel: 80,
              sentinelPassives: [
                { label: "크리티컬률", grade: "주황", level: 10 },
                { label: "전기 강화", grade: "Green", level: 7 },
                { label: "치료 약화", grade: "Blue", level: 11 },
              ],
            },
          },
        ],
        confidence: "high",
        screens: ["속성 비교", "속성 정보"],
        notes: "두 화면 병합",
      };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] }, finishReason: "STOP" }],
        }),
      );
    });
  });

  await new Promise<void>((resolve) => mock.listen(0, "127.0.0.1", resolve));
  const port = (mock.address() as AddressInfo).port;

  process.env.GEMINI_API_KEY = "test-key";
  process.env.GEMINI_API_BASE_URL = `http://127.0.0.1:${port}`;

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

  console.log("\n[1] 12장을 그대로 판독에 넣는다");
  {
    const { status, json } = await call(Array.from({ length: 12 }, () => FRAME));
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`Gemini에 12장 전달 (${receivedImages})`, receivedImages === 12, String(receivedImages));
    check(`응답 images=12 (${json.images})`, json.images === 12, String(json.images));
    const meta = json.meta as { confidence?: string; screens?: string[] } | undefined;
    check("신뢰도 high", meta?.confidence === "high", String(meta?.confidence));
    check("화면 목록 2개", (meta?.screens ?? []).length === 2, JSON.stringify(meta?.screens));
    const stats = json.stats as { enemy?: Record<string, unknown> } | undefined;
    check("상대 전투력 60557464", stats?.enemy?.cp === 60_557_464, String(stats?.enemy?.cp));
    check("닉네임 공백 정리", stats?.enemy?.name === "༒상대༒", String(stats?.enemy?.name));
    check("센티넬 sky 매핑", stats?.enemy?.sentinel === "sky", String(stats?.enemy?.sentinel));
    check("공격 속성 phys", stats?.enemy?.atkType === "phys", String(stats?.enemy?.atkType));
    const h = (stats?.enemy as { hidden?: { sentinelPassives?: { label: string; grade: string | null; level: number | null }[] } })
      ?.hidden;
    check(
      "센티넬 패시브 3칸 추출·정리 (주황→Orange, Green→null, Lv.11→null)",
      h?.sentinelPassives?.length === 3 &&
        h.sentinelPassives[0].grade === "Orange" && h.sentinelPassives[0].level === 10 &&
        h.sentinelPassives[1].grade === null &&
        h.sentinelPassives[2].level === null,
      JSON.stringify(h?.sentinelPassives),
    );
    check("프롬프트에 센티넬 패시브 슬롯 지시", receivedPrompt.includes("sentinelPassives") && receivedPrompt.includes("센티넬 패시브 스킬"));
    check("프롬프트에 프레임 병합 지시", receivedPrompt.includes("동영상 프레임") && receivedPrompt.includes("최대 12장"));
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

  console.log("\n[2] 13장째는 잘라낸다");
  {
    const { status, json } = await call(Array.from({ length: 13 }, () => FRAME));
    check(`HTTP 200 (${status})`, status === 200, String(status));
    check(`Gemini에 12장만 (${receivedImages})`, receivedImages === 12, String(receivedImages));
    check(`응답 images=12 (${json.images})`, json.images === 12, String(json.images));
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
  }

  mock.close();
  console.log(failed === 0 ? "\nAPI 라우트 통합 검증 통과 ✅\n" : `\n실패 ${failed}건 ❌\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
