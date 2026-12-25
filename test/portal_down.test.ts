import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("says the feed is down rather than that no bus exists", async () => {
  process.env.BUS_API_KEY ||= "test-key";
  process.env.TRANSIT_API_KEY = "";
  vi.stubGlobal("fetch", async () => new Response("<html>busy</html>", { status: 503 }));
  const { getTransitRoute } = await import("../src/tools/getTransitRoute.js");
  const r = await getTransitRoute.handler({ from: "Andong Station", to: "Hahoe Village" });
  const text = (r.content[0] as { text: string }).text;
  expect(text).not.toMatch(/No direct route found/);
  expect(text).toMatch(/isn't responding|aren't in our data|didn't answer/);
}, 40_000);
