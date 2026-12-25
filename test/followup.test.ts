/**
 * The messages that only mean something after the one before them.
 *
 * The first block is a real conversation from October, in which every reply
 * after the first was wrong.
 */
import { describe, it, expect } from "vitest";
import { followUp, validAct, makeAct, asksWhichIsOpen, type Act } from "../web/server/followup.js";
import { theirOrigin } from "../web/server/context.js";
import { wrongLanguage } from "../web/server/script.js";
import { withLocalNames } from "../src/lib/localNames.js";
import { landmarkNamed } from "../src/lib/landmarks.js";
import { resolvePlaceCoord } from "../src/lib/places.js";
import { areaIn, routeText, travelMode } from "../web/server/router.js";

const after = (act: Act | undefined) => [
  { role: "user" as const, content: "…" },
  { role: "assistant" as const, content: "…", ...(act ? { act } : {}) },
  { role: "user" as const, content: "…" },
];
const route: Act = { tool: "getTransitRoute", args: { to: "Yongsan Station" } };

describe("after a route", () => {
  it("reads 'no bus?' as the same journey by bus, in four languages", () => {
    for (const q of ["no bus?", "is there a bus instead?", "By bus instead?", "what about the bus", "버스는 없어?", "버스로는 어떻게 가?", "バスはないの？", "バスで行くには？", "有公交吗？", "坐公交怎么去？"]) {
      expect(followUp(q, after(route)), q).toEqual({ tool: "getTransitRoute", args: { to: "Yongsan Station", mode: "bus" } });
    }
  });
  it("and by subway", () => {
    for (const q of ["by subway?", "지하철은?", "地下鉄は？", "地铁呢？"]) expect(followUp(q, after(route))?.args.mode, q).toBe("subway");
  });
  it("takes a correction as the destination", () => {
    for (const q of ["i said yongsan station", "No, I meant Yongsan Station", "용산역 말이야", "용산역이라고", "龍山駅だってば", "我说的是龙山站"]) {
      const f = followUp(q, after({ tool: "getTransitRoute", args: { to: "Yongsan Hanshin", mode: "bus" } }));
      expect(f?.tool, q).toBe("getTransitRoute");
      expect(String(f?.args.to), q).toMatch(/yongsan station|용산역|龍山駅|龙山站/i);
      expect(f?.args.mode, q).toBe("bus");
    }
  });
  it("leaves a new question alone", () => {
    for (const q of ["Where is bus 143 in Seoul right now?", "which bus goes to Itaewon?", "how do I pay on the bus?", "no thanks", "I said I'm vegetarian"]) {
      expect(followUp(q, after(route)), q).toBeNull();
    }
  });
});

describe("there", () => {
  const now: Act = { tool: "getNowInfo", args: { place: "Gyeongbokgung Palace" } };
  const list: Act = { tool: "searchPlaceForeigner", args: { query: "Korean food", area: "明洞" }, places: ["Mokmyeok Sanbang (목멱산방)", "Hadongkwan (하동관)"] };
  it("is the place just named, whatever the language", () => {
    for (const q of ["How do I get there?", "거기 어떻게 가?", "そこへの行き方は？", "怎么去？", "那里怎么走"]) {
      expect(followUp(q, after(now)), q).toEqual({ tool: "getTransitRoute", args: { to: "Gyeongbokgung Palace" } });
      expect(followUp(q, after(list))?.args.to, q).toBe("Mokmyeok Sanbang (목멱산방)");
    }
    expect(followUp("Is it open now?", after(now))).toEqual({ tool: "getNowInfo", args: { place: "Gyeongbokgung Palace" } });
  });
  it("does not swallow a question that names somewhere", () => {
    for (const q of ["How do I get to Itaewon?", "부산 어떻게 가?", "明洞への行き方は？", "怎么去首尔站？"]) expect(followUp(q, after(now)), q).toBeNull();
  });
  it("still means the places after directions to one", () => {
    const h = [...after(now), { role: "assistant" as const, content: "", act: route }, { role: "user" as const, content: "다른 거 보여줘" }];
    expect(followUp("다른 거 보여줘", h)).toMatchObject({ tool: "searchPlaceForeigner", args: { area: "Gyeongbokgung Palace" }, another: true });
  });
  it("sets off only from somewhere they said", () => {
    const h = [{ role: "user" as const, content: "Where is bus 143?" }, { role: "assistant" as const, content: "near Gileum Station" }, { role: "user" as const, content: "how can i get to yongsan station" }];
    expect(theirOrigin("Gileum Station", h)).toBeUndefined();
    expect(theirOrigin("当前位置", h)).toBeUndefined();
    expect(theirOrigin("Gangnam", [{ role: "user", content: "from gangnam to yongsan" }])).toBe("Gangnam");
  });
});

describe("a model's words are in the language asked for", () => {
  it("drops stray scripts, Korean of its own and half a translation", () => {
    expect(wrongLanguage("It is -9° \u099a\u09a8 in Seoul", "en", "")).toMatch(/stray/);
    expect(wrongLanguage("일부 장소를 찾지 못했습니다", "ja", "Couldn't locate")).toMatch(/Korean/);
    expect(wrongLanguage("现在只有一个：Zaha Hadid's landmark. The illuminated plaza and fashion malls run around the clock while ticketed exhibits keep daytime hours for visitors here", "zh", "")).toMatch(/English/);
    expect(wrongLanguage("**목멱산방**は今開いています。ゆっくりどうぞ。", "ja", "목멱산방")).toBeUndefined();
  });
  it("calls our places by their own names, and knows them again", () => {
    expect(withLocalNames("Is National Museum of Korea open? [Map](https://x/National%20Museum)", "ja")).toContain("国立中央博物館");
    expect(landmarkNamed("国立中央博物馆")?.name).toBe("National Museum of Korea");
    expect(resolvePlaceCoord("龍山駅")?.label).toBe("Yongsan Station");
  });
});

describe("after a list", () => {
  const list: Act = { tool: "searchPlaceForeigner", args: { query: "indoor places", area: "Seoul" }, places: ["COEX Aquarium", "MMCA Seoul"] };
  it("reads 'something else' as more of the same, unseen", () => {
    for (const q of ["show me something else", "anything else?", "다른 거 보여줘", "다른 거", "他には？", "还有别的吗？"]) {
      expect(followUp(q, after(list)), q).toMatchObject({ tool: "searchPlaceForeigner", another: true });
    }
  });
  it("moves to another area", () => {
    expect(followUp("what about Busan?", after(list))?.args.area).toBe("Busan");
    expect(followUp("부산은?", after(list))?.args.area).toBe("부산");
  });
  it("hears a question about all of them", () => {
    for (const q of ["Is one of these open right now?", "이 중에 지금 열려 있는 곳 있어?", "この中で今開いているところは？", "这些里面哪个现在开着？"]) expect(asksWhichIsOpen(q), q).toBe(true);
    expect(asksWhichIsOpen("Is Gyeongbokgung open now?")).toBe(false);
  });
});

describe("what comes back from a client", () => {
  const known = (t: string) => t === "getTransitRoute";
  it("is a known tool with short flat values, or nothing", () => {
    expect(validAct({ tool: "rm -rf", args: {} }, known)).toBeUndefined();
    expect(validAct("x", known)).toBeUndefined();
    expect(validAct({ tool: "getTransitRoute", args: { to: "A", deep: { x: 1 } } }, known)).toEqual({ tool: "getTransitRoute", args: { to: "A" } });
  });
  it("never carries a position", () => {
    expect(makeAct("getTransitRoute", { to: "A", lat: 37.5, lng: 127, mapx: 1 }).args).toEqual({ to: "A" });
    expect(followUp("no bus?", after(undefined))).toBeNull();
  });
});

describe("reading the sentence itself", () => {
  it("stops the area where the sentence moves on", () => {
    expect(areaIn("It's raining in Seoul — where can I go indoors?")).toBe("Seoul");
    expect(areaIn("quiet cafe in Seongsu, please")).toBe("Seongsu");
    expect(areaIn("things to see in Busan on a rainy day")).toBe("Busan");
  });
  it("hears how they want to travel", () => {
    expect(routeText("How do I get to Itaewon by bus?", "en")).toEqual({ tool: "getTransitRoute", args: { to: "Itaewon", mode: "bus" } });
    expect(routeText("Which bus goes to Itaewon?", "en")).toEqual({ tool: "getTransitRoute", args: { to: "Itaewon", mode: "bus" } });
    expect(routeText("How do I get to Itaewon by subway?", "en")).toEqual({ tool: "getTransitRoute", args: { to: "Itaewon", mode: "subway" } });
    expect(travelMode("강남역에서 용산역까지 버스로 어떻게 가?").mode).toBe("bus");
    expect(routeText("When does bus 143 come to Sinsa station?", "en")).toMatchObject({ tool: "trackBusArrival", args: { busNumber: "143", dropOffStop: "Sinsa station" } });
  });
});
