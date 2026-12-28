import { describe, expect, it, vi, afterEach } from "vitest";
import { TtlCache } from "../src/lib/cache.js";
import { fetchWithTimeout, hostOf, trippedHosts } from "../src/lib/http.js";
import { portalError } from "../src/lib/sources/dataGoKr.js";
import NODES from "../src/lib/data/intercityNodes.json" with { type: "json" };
import { datesAsked, festivalsNear } from "../src/tools/searchPlaceForeigner.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("one slow dataset on the national portal", () => {
  it("does not stop the others", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      if (u.includes("VilageFcst")) throw new Error("refused");
      return new Response("{}");
    }));
    const slow = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst?x=1";
    for (let i = 0; i < 3; i++) await expect(fetchWithTimeout(slow)).rejects.toThrow();
    expect(trippedHosts()).toEqual([hostOf(slow)]);
    const trains = "https://apis.data.go.kr/1613000/TrainInfo/GetStrtpntAlocFndTrainInfo?x=1";
    expect((await fetchWithTimeout(trains)).ok).toBe(true);
    expect(hostOf("https://openapi.naver.com/v1/search")).toBe("openapi.naver.com");
  });

  it("a refused request is an error, in either of the portal's forms", () => {
    expect(portalError({ response: { header: { resultCode: "0000", resultMsg: "OK" } } })).toBeUndefined();
    expect(portalError({ response: { header: { resultCode: "00" } } })).toBeUndefined();
    expect(portalError({ response: { header: { resultCode: "03" } } })).toBeUndefined();
    expect(portalError({ response: { header: { resultCode: "22", resultMsg: "LIMITED" } } })).toBe("22 LIMITED");
    expect(portalError({ resultCode: "10", resultMsg: "INVALID" })).toBe("10 INVALID");
  });
});

describe("what we held a moment ago", () => {
  it("stands in when the source fails, for as long as it may and no longer", async () => {
    vi.useFakeTimers();
    const down = async (): Promise<string> => { throw new Error("down"); };
    const held = new TtlCache<string>(1000, 5000);
    const live = new TtlCache<string>(1000);
    await held.getOrLoad("k", async () => "list");
    await live.getOrLoad("k", async () => "bus in 2 min");
    vi.advanceTimersByTime(2000);
    expect(await held.getOrLoad("k", down)).toBe("list");
    await expect(live.getOrLoad("k", down)).rejects.toThrow("down");
    vi.advanceTimersByTime(6000);
    await expect(held.getOrLoad("k", down)).rejects.toThrow("down");
  });

  it("every station and terminal is in the repo", () => {
    expect(NODES.train.length).toBeGreaterThan(200);
    expect(NODES.bus.length).toBeGreaterThan(100);
    for (const s of ["서울", "부산", "대전", "경주", "강릉", "전주"]) expect(NODES.train.some((n) => n.ko === s), s).toBe(true);
  });
});

describe("festivals in the place they asked about", () => {
  const f = (title: string, mapy: number, mapx: number) => ({ title, address: "", startDate: "20261224", endDate: "20270103", mapx, mapy });
  const list = [f("Gwanghwamun Market", 37.57, 126.98), f("Haeundae Lights", 35.16, 129.16), f("Suseong Lights", 35.83, 128.62)];
  it("come first, and Seoul is not around Busan", () => {
    const { here, away } = festivalsNear(list, { lat: 35.18, lng: 129.08 });
    expect(here.map((x) => x.title)).toEqual(["Haeundae Lights"]);
    expect(away.map((x) => x.title)).toEqual(["Suseong Lights", "Gwanghwamun Market"]);
    expect(festivalsNear(list, undefined).here).toHaveLength(3);
  });
  it("the city in the question is the city searched", async () => {
    const { criticalRoute } = await import("../web/server/router.js");
    for (const q of ["이번 주 서울 축제 알려줘", "What festivals are on in Seoul this week?", "首尔这周有什么节日活动？", "今週ソウルでお祭りはありますか？"]) {
      expect(String(criticalRoute(q)?.args.area), q).toMatch(/seoul|서울|ソウル|首尔/i);
    }
    expect(criticalRoute("What festivals are on this week?")?.args.area).toBeUndefined();
  });
  it("this week is seven days in four languages", () => {
    for (const q of ["festivals this week", "이번 주 축제", "今週のお祭り", "这周有什么活动", "這個週末"]) {
      expect(datesAsked(q, "2026-12-28"), q).toEqual({ from: "20261228", to: "20270104" });
    }
    expect(datesAsked("festivals", "2026-12-28")).toBeUndefined();
  });
});
