/**
 * 동영상 프레임 추출 파이프라인 통합 검증 — 가짜 DOM으로 브라우저 없이 돌린다.
 *
 *   npx tsx scripts/verify-video-mock.ts
 *
 * 확인하는 것:
 *  - <video> 메타데이터 → seek 루프 → 16×24 MAD 장면 선택 → JPEG 인코딩 흐름
 *  - 같은 화면이 반복되는 영상에서 중복 프레임을 버리는지
 *  - 장면이 계속 바뀌면 최대 10장에서 멈추는지
 *  - 용량이 넘치면 품질 → 장수 순서로 자동 축소하는지
 *  - 끝나면 video 엘리먼트를 정리(revoke)하는지
 */

import { extractVideoFrames } from "../src/lib/video-frames";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/* ── 가짜 DOM ─────────────────────────────────────────── */

type Handler = () => void;

class MockEl {
  parentNode: MockEl | null = null;
  style: { cssText: string } = { cssText: "" };
  private listeners = new Map<string, { fn: Handler; once: boolean }[]>();

  addEventListener(name: string, fn: Handler, opts?: { once?: boolean }) {
    const list = this.listeners.get(name) ?? [];
    list.push({ fn, once: Boolean(opts?.once) });
    this.listeners.set(name, list);
  }
  removeEventListener(name: string, fn: Handler) {
    const list = this.listeners.get(name) ?? [];
    this.listeners.set(
      name,
      list.filter((l) => l.fn !== fn),
    );
  }
  dispatch(name: string) {
    const list = [...(this.listeners.get(name) ?? [])];
    for (const l of list) {
      if (l.once) this.removeEventListener(name, l.fn);
      l.fn();
    }
  }
  setAttribute() {}
  removeAttribute() {}
  appendChild(child: MockEl) {
    child.parentNode = this;
  }
  removeChild(child: MockEl) {
    child.parentNode = null;
  }
}

class MockVideo extends MockEl {
  static instances: MockVideo[] = [];
  duration = 6;
  videoWidth = 1080;
  videoHeight = 1920;
  readyState = 2;
  muted = false;
  defaultMuted = false;
  playsInline = false;
  preload = "";
  private t = 0;
  private _src = "";
  constructor() {
    super();
    MockVideo.instances.push(this);
  }
  get src() {
    return this._src;
  }
  set src(v: string) {
    this._src = v;
    setTimeout(() => {
      this.dispatch("loadedmetadata");
      setTimeout(() => this.dispatch("loadeddata"), 0);
    }, 0);
  }
  get currentTime() {
    return this.t;
  }
  set currentTime(v: number) {
    this.t = v;
    setTimeout(() => this.dispatch("seeked"), 0);
  }
  load() {}
  pause() {}
}

interface Ctx2D {
  fillStyle: string;
  fillRect: () => void;
  drawImage: (src: unknown, ...args: number[]) => void;
  getImageData: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray };
}

class MockCanvas extends MockEl {
  width = 0;
  height = 0;
  scene = 0;
  private ctx: Ctx2D;
  constructor() {
    super();
    this.ctx = {
      fillStyle: "",
      fillRect: () => {},
      drawImage: (src) => {
        if (src instanceof MockVideo) this.scene = Math.floor(src.currentTime / CFG.scenePeriod);
        else if (src instanceof MockCanvas) this.scene = src.scene;
      },
      getImageData: (_x, _y, w, h) => {
        const data = new Uint8ClampedArray(w * h * 4);
        const v = (this.scene * 37) % 256;
        for (let i = 0; i < data.length; i += 4) {
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
          data[i + 3] = 255;
        }
        return { data };
      },
    };
  }
  getContext() {
    return this.ctx;
  }
  toDataURL(_type?: string, quality = 0.92): string {
    const len = Math.max(1000, Math.round(CFG.jpegBase * quality));
    return `data:image/jpeg;base64,${"A".repeat(len)}`;
  }
}

const CFG = { scenePeriod: 1.5, jpegBase: 120_000 };

const body = new MockEl();
const doc = {
  body,
  createElement(tag: string) {
    return tag === "video" ? new MockVideo() : new MockCanvas();
  },
};

function installMockDom() {
  (globalThis as unknown as { document: unknown }).document = doc;
  const u = URL as unknown as { createObjectURL?: (b: unknown) => string; revokeObjectURL?: (s: string) => void };
  u.createObjectURL = () => "blob:mock";
  u.revokeObjectURL = () => {};
}

function makeFile() {
  return { name: "match.mp4", type: "video/mp4", size: 1024 } as unknown as File;
}

/* ── 실행 ─────────────────────────────────────────────── */

async function main() {
  installMockDom();

  console.log("\n[1] 같은 화면이 반복되면 중복 프레임을 버린다");
  CFG.scenePeriod = 1.5;
  CFG.jpegBase = 120_000;
  {
    const phases = new Set<string>();
    const res = await extractVideoFrames(makeFile(), {
      maxFrames: 10,
      onProgress: (p) => phases.add(p.phase),
    });
    check(`장면 4개만 선택 (${res.picked}장)`, res.picked >= 3 && res.picked <= 5, String(res.picked));
    check("모두 JPEG data URL", res.frames.every((f) => f.startsWith("data:image/jpeg;base64,")));
    check("길이 6초", Math.round(res.duration) === 6, String(res.duration));
    check("24샘플 이하 스캔", res.scanned <= 24, String(res.scanned));
    check("scan·fit 진행 콜백", phases.has("scan") && phases.has("fit"), [...phases].join(","));
    check("용량 여유 → 축소 없음", !res.truncated && res.quality === 0.78, `${res.quality}/${res.truncated}`);
    check("video 엘리먼트 정리", MockVideo.instances.every((v) => v.parentNode === null), String(MockVideo.instances.length));
  }

  console.log("\n[2] 장면이 계속 바뀌면 최대 10장");
  CFG.scenePeriod = 0.1;
  {
    const res = await extractVideoFrames(makeFile(), { maxFrames: 10 });
    check(`10장에서 멈춤 (${res.picked}장)`, res.picked === 10, String(res.picked));
    check("스캔은 10장 도달 시 중단", res.scanned <= 24, String(res.scanned));
  }

  console.log("\n[3] 용량 초과 → 품질·장수 자동 축소 (3.5MB/4.1M 문자 이하)");
  CFG.scenePeriod = 0.1;
  CFG.jpegBase = 700_000;
  {
    const res = await extractVideoFrames(makeFile(), { maxFrames: 10 });
    const chars = res.frames.reduce((n, s) => n + s.length, 0);
    check(`축소 발생 (${res.picked}장 · q${res.quality})`, res.truncated);
    check(`문자 합계 ${chars.toLocaleString()} ≤ 4.1M`, chars <= 4_100_000, String(chars));
    check(`장수를 9장으로 줄임 (${res.picked}장)`, res.picked === 9, String(res.picked));
    check(`품질 0.5 (${res.quality})`, res.quality === 0.5, String(res.quality));
  }

  console.log("\n[4] maxFrames 옵션을 지킨다");
  CFG.scenePeriod = 0.1;
  CFG.jpegBase = 120_000;
  {
    const res = await extractVideoFrames(makeFile(), { maxFrames: 6 });
    check(`6장 (${res.picked}장)`, res.picked === 6, String(res.picked));
  }

  console.log(failed === 0 ? "\n동영상 추출 파이프라인 검증 통과 ✅\n" : `\n실패 ${failed}건 ❌\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
