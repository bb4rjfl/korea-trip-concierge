/**
 * When one model fails, the service keeps its understanding — and says so.
 *
 * The live chat ran for five weeks on a retired key: every call was refused,
 * the health check said "llm: true", and every answer came from keyword rules.
 * These pin what replaced it: a failing model hands over to the next inside one
 * time budget, a refused key is reported as not answering, and a daily spending
 * cap turns the models off without turning the service off.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const fetchWithTimeout = vi.hoisted(() => vi.fn());
vi.mock("../src/lib/http.js", () => ({ fetchWithTimeout, trippedHosts: () => [] }));

process.env.LLM_SPEND_FILE = "does/not/exist.json";
const { generate, llmStatus, llmAvailable, recordSpend } = await import("../src/lib/sources/llmClient.js");

const ok = (text: string, finish = "stop") => ({
  ok: true,
  status: 200,
  json: async () => ({ choices: [{ message: { content: text }, finish_reason: finish }], usage: { cost: 0.2 } }),
});
const refused = (status: number) => ({ ok: false, status, text: async () => "" });
const modelOf = (call: unknown[]) => (JSON.parse(String((call[1] as { body: string }).body)) as { model: string }).model;
const ask = { messages: [{ role: "user" as const, content: "hi" }], maxTokens: 10 };
const opts = (prefer: string) => ({ timeoutMs: 5000, purpose: "test", prefer });

describe("the language model chain", () => {
  beforeEach(() => {
    process.env.BIZROUTER_API_KEY = "test-key";
    delete process.env.LLM_DAILY_KRW;
    fetchWithTimeout.mockReset();
  });
  afterEach(() => {
    delete process.env.BIZROUTER_API_KEY;
    delete process.env.LLM_DAILY_KRW;
  });

  it("answers on the next model when the first one is over its limit", async () => {
    fetchWithTimeout.mockResolvedValueOnce(refused(429)).mockResolvedValueOnce(ok("hello"));
    expect((await generate(ask, opts("model-a")))?.text).toBe("hello");
    expect(modelOf(fetchWithTimeout.mock.calls[0])).toBe("model-a");
    expect(modelOf(fetchWithTimeout.mock.calls[1])).not.toBe("model-a");
  });

  it("does not pay for the failing model's round trip again", async () => {
    fetchWithTimeout.mockResolvedValueOnce(refused(429)).mockResolvedValue(ok("again"));
    await generate(ask, opts("model-b"));
    fetchWithTimeout.mockClear();
    await generate(ask, opts("model-b"));
    expect(fetchWithTimeout.mock.calls.map(modelOf)).not.toContain("model-b");
    expect(Object.keys(llmStatus().skipped ?? {})).toContain("model-b");
  });

  it("moves on from a model that replies with nothing", async () => {
    fetchWithTimeout.mockResolvedValueOnce(ok("")).mockResolvedValueOnce(ok("here"));
    expect((await generate(ask, opts("model-e")))?.text).toBe("here");
  });

  it("reads a function call", async () => {
    fetchWithTimeout.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: null, tool_calls: [{ function: { name: "getNowInfo", arguments: '{"place":"COEX"}' } }] } }],
      }),
    });
    expect((await generate(ask, opts("model-f")))?.toolCall).toEqual({ name: "getNowInfo", args: { place: "COEX" } });
  });

  it("reports a refused key as not answering, and does not try it on every model", async () => {
    fetchWithTimeout.mockResolvedValue(refused(401));
    expect(await generate(ask, opts("model-c"))).toBeNull();
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(llmStatus().answering).toBe(false);
    expect(llmStatus().lastError).toBe("HTTP 401");
  });

  it("gives up quietly when no model answers in time", async () => {
    fetchWithTimeout.mockRejectedValue(new Error("upstream timed out"));
    expect(await generate(ask, opts("model-d"))).toBeNull();
  });

  it("returns nothing without a key, so the rules take over", async () => {
    delete process.env.BIZROUTER_API_KEY;
    expect(await generate(ask, opts("model-g"))).toBeNull();
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  it("stops spending at the daily cap", async () => {
    process.env.LLM_DAILY_KRW = "50";
    expect(llmAvailable()).toBe(true);
    recordSpend(60);
    expect(llmAvailable()).toBe(false);
    expect(await generate(ask, opts("model-h"))).toBeNull();
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });
});

describe("questions about the service itself", () => {
  it("are recognised in every language we serve, and greetings on their own", async () => {
    const { asksAboutUs } = await import("../web/server/orchestrator.js");
    for (const q of ["What can you do?", "hello", "뭐 할 수 있어?", "안녕하세요", "何ができますか", "こんにちは", "你能做什么", "你好"]) {
      expect(asksAboutUs(q), q).toBe(true);
    }
  });

  it("are not confused with a real question that starts with a greeting", async () => {
    const { asksAboutUs } = await import("../web/server/orchestrator.js");
    for (const q of ["hello, how do I get to Myeongdong?", "안녕하세요 명동 맛집 추천해주세요", "你好，明洞怎么走"]) {
      expect(asksAboutUs(q), q).toBe(false);
    }
  });
});

describe("getting hold of something is not going somewhere", () => {
  it("does not route 'how do I get a taxi' as a journey", async () => {
    const { routeText } = await import("../web/server/router.js");
    const hit = routeText("How do I get a taxi without a Korean number?", "en");
    expect(hit?.tool).not.toBe("getTransitRoute");
  });

  it("still routes 'how do I get to' as a journey", async () => {
    const { routeText } = await import("../web/server/router.js");
    expect(routeText("How do I get to Myeongdong from Seoul Station?", "en")?.tool).toBe("getTransitRoute");
  });
});
