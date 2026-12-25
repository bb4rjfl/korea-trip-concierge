import { busStopIn } from "../web/server/router.js";
import { searchableName } from "../src/lib/maplinks.js";
import { withLocalStations } from "../web/server/chipText.js";
import { asksTrainStatus, asksWhatICanEat, dietCard, trainStatusCard } from "../src/lib/plainAnswers.js";
import { monthAsked } from "../src/tools/searchPlaceForeigner.js";
import { describe, expect, it } from "vitest";
import { fixedTexts, untranslated, withFixedText } from "../src/lib/fixedText.js";
import { composeCourse, haversineKm, resolvePersonas, whereIs } from "../src/lib/courses.js";
import { readProfile } from "../src/lib/profile.js";
import { criticalRoute, nearestTool, routeText } from "../web/server/router.js";
import { localizeLabels } from "../web/server/labels.js";
import { withLocalNames } from "../src/lib/localNames.js";
import { theirOrigin } from "../web/server/context.js";

describe("the sentences we wrote", () => {
  it("are all translated — run scripts/build-fixed-text.ts after changing one", () => {
    expect(untranslated()).toEqual([]);
  });
  it("keep the Korean a traveller has to show", () => {
    for (const en of fixedTexts()) {
      for (const w of en.match(/[가-힣]{2,}/g) ?? []) for (const l of ["ja", "zh"]) expect(withFixedText(en, l), en).toContain(w);
    }
  });
  it("leave everything else alone", () => {
    expect(withFixedText("**1. Hadongkwan (하동관)** · _Korean Restaurant_", "ja")).toBe("**1. Hadongkwan (하동관)** · _Korean Restaurant_");
  });
});

describe("a day promised as walkable", () => {
  const slow = readProfile(["on a budget, and my mother walks slowly"]);
  it("is walkable, and so is the next one", () => {
    const shown: string[] = [];
    for (let i = 0; i < 2; i++) {
      const c = composeCourse(resolvePersonas("family"), "1-day", [], "Seoul", false, i, [], slow, false, shown);
      const stops = c.days[0].stops.map((s) => s.spot);
      expect(stops.length, `day ${i}: ${stops.map((s) => s.name)}`).toBeGreaterThanOrEqual(2);
      const at = stops.filter((s) => s.area !== "anywhere").map((s) => whereIs(s)!);
      for (const a of at) for (const b of at) expect(haversineKm(a, b), stops.map((s) => s.name).join()).toBeLessThanOrEqual(1.6);
      for (const s of stops) expect(shown).not.toContain(s.name.toLowerCase());
      shown.push(...stops.map((s) => s.name.toLowerCase()));
    }
  });
});

describe("the city both ends are in is nobody's starting point", () => {
  const h = [
    { role: "user" as const, content: "Where is bus 143 in Seoul right now?" },
    { role: "assistant" as const, content: "…", act: { tool: "trackBusArrival", args: { city: "Seoul" } } },
    { role: "user" as const, content: "how can i get to yongsan station" },
  ];
  it("does not start a Seoul trip from Seoul", () => expect(theirOrigin("Seoul", h, "Yongsan Station")).toBeUndefined());
  it("does start a Busan trip from it", () => expect(theirOrigin("Seoul", h, "Busan")).toBe("Seoul"));
});

describe("rain, and somewhere to go", () => {
  it.each([
    "It's raining in Seoul — where can I go indoors?",
    "서울에 비 오는데 실내로 갈 만한 곳은?",
    "ソウルで雨が降っています — 室内で行ける場所は？",
    "首尔下雨了 — 有什么室内的地方可以去？",
    "首爾下雨了，有什麼室內景點？",
  ])("is a list of places without asking a model: %s", (q) => {
    expect(criticalRoute(q)).toMatchObject({ tool: "searchPlaceForeigner", args: { language: expect.stringMatching(/^(?:en|ko|ja|zh)$/), area: expect.stringMatching(/seoul|서울|ソウル|首尔/i) } });
  });
  it.each(["Will it rain tomorrow, do I need an umbrella?", "내일 비 와? 우산 필요해?", "Plan a rainy day itinerary in Busan", "明日ソウルは雨が降りますか？"])("is still a forecast or a plan when that is asked: %s", (q) => {
    expect(criticalRoute(q)?.tool).not.toBe("searchPlaceForeigner");
  });
  it("reads Traditional the way it reads Simplified", () => {
    expect(routeText("明天首爾天氣怎麼樣？", "zh")).toEqual(routeText("明天首尔天气怎么样？", "zh"));
  });
});

describe("a tool name the model misspelt", () => {
  const tools = ["searchPlaceForeigner", "getNowInfo", "getTransitRoute", "trackBusArrival", "trackSubwayArrival", "getWeatherAndAir"];
  it("is the tool it meant", () => {
    expect(nearestTool("placePlaceForeigner", tools)).toBe("searchPlaceForeigner");
    expect(nearestTool("placeForeigner", tools)).toBe("searchPlaceForeigner");
    expect(nearestTool("get_transit_route", tools)).toBe("getTransitRoute");
  });
  it("is nothing when it means none of them", () => expect(nearestTool("bookHotel", tools)).toBeUndefined());
});

describe("lines that were left in English", () => {
  it.each(["ko", "ja", "zh"] as const)("exits, themes and city names in %s", (l) => {
    const card = "_Themes: family · view_\n🚪 **Exit 1** at Jamsil Station (잠실) — Connected underground to the mall and the theme park entrance.\n**1. Haedong Yonggungsa Temple (Busan)**\n   10:00–18:00 (Wed & Sat to 21:00)";
    expect(localizeLabels(withLocalNames(withFixedText(card, l), l), l).replace(/Jamsil Station/, "")).not.toMatch(/[A-Za-z]{3}/);
  });
});

describe("what can I eat, and is my train late", () => {
  it.each([
    ["I'm vegetarian. What can I eat at a Korean restaurant?", "vegetarian"],
    ["저는 비건인데 한국 식당에서 뭐 먹을 수 있어요?", "vegan"],
    ["ベジタリアンですが、韓国の食堂で何が食べられますか？", "vegetarian"],
    ["我吃素，在韩国餐厅能吃什么？", "vegetarian"],
    ["I'm Muslim and eat only halal. What can I eat in Korea?", "halal"],
  ])("%s", (q, diet) => expect(asksWhatICanEat(q)).toBe(diet));
  it.each(["Where can I eat vegan food near Itaewon?", "I'm vegan and my friend eats only halal, where can we eat together", "What can I eat in Myeongdong?"])("leaves a search for a place alone: %s", (q) =>
    expect(asksWhatICanEat(q)).toBeUndefined());
  it.each(["Is my KTX to Busan delayed today?", "부산 가는 KTX 지연됐어?", "釜山行きのKTXは遅れていますか？", "去釜山的KTX晚点了吗？"])("train status: %s", (q) => expect(asksTrainStatus(q)).toBe(true));
  it.each(["How do I get from Seoul to Busan by KTX?", "How do I pay for KTX?"])("not train status: %s", (q) => expect(asksTrainStatus(q)).toBe(false));
  it("reads whole in every language", () => {
    for (const card of [dietCard("vegan"), dietCard("halal"), trainStatusCard()]) for (const l of ["ko", "ja", "zh"] as const) {
      expect(localizeLabels(withFixedText(card, l), l).replace(/Korail Talk|KTX|SRT|ITX/g, "")).not.toMatch(/[A-Za-z]{4}/);
    }
  });
});

describe("festivals in the month asked for", () => {
  const today = "2026-12-26";
  it.each([
    ["What festivals are on in Korea next month?", "20270101", "20270131"],
    ["다음 달 축제 뭐 있어?", "20270101", "20270131"],
    ["festivals in February", "20270201", "20270228"],
    ["3月のお祭り", "20270301", "20270331"],
    ["festivals this December", "20261226", "20261231"],
  ])("%s", (q, from, to) => expect(monthAsked(q, today)).toEqual({ from, to }));
  it("is now when no month is named", () => expect(monthAsked("What festivals may I see?", today)).toBeUndefined());
});

it("a Korean bus card names each stop once", () => {
  const card = "   🚏 Board at **Gangnam Station Exit 12 (강남역12번출구)** · stop no. 23284, toward Yongsangongyeong Bus Depot (용산공영차고지)";
  const out = withLocalStations(card, "ko");
  expect(out).toContain("**강남역12번출구**");
  expect(out).not.toMatch(/Gangnam|Yongsan/);
});

it.each(["how does tipping work here", "한국에서 팁 줘야 하나요", "韓国ではチップは必要ですか", "韩国需要给小费吗"])("tipping: %s", (q) =>
  expect(criticalRoute(q)?.tool).toBe("explainPayment"));
it.each(["any tips for visiting Gyeongbokgung?", "서울 여행 팁 알려줘"])("advice is not tipping: %s", (q) => expect(criticalRoute(q)?.tool).not.toBe("explainPayment"));

it("map links search the Korean name", () => {
  expect(searchableName("National Museum of Korea")).toBe("국립중앙박물관");
  expect(searchableName("Dongdaemun Design Plaza (DDP)")).toMatch(/동대문디자인플라자/);
  expect(searchableName("Hapjeong Station")).toBe("합정역");
  expect(searchableName("Some Unknown Cafe")).toBe("Some Unknown Cafe");
});

it.each([
  ["강남역에서 146번 버스 언제 와?", "강남역"],
  ["146번 버스 강남역에 언제 와?", "강남역"],
  ["146번 언제 와?", undefined],
  ["江南駅で146番バスはいつ来ますか", "江南駅"],
  ["146番バスはいつ江南駅に来ますか", "江南駅"],
  ["146番のバスはいつ来ますか", undefined],
  ["江南站146路公交什么时候来", "江南站"],
  ["146路公交什么时候到江南站", "江南站"],
  ["When does bus 143 come to Sinsa station?", "Sinsa station"],
  ["bus 143 at Myeongdong Cathedral stop right now", "Myeongdong Cathedral"],
  ["When does bus 146 come?", undefined],
])("the stop in %s", (q, want) => expect(busStopIn(q)).toBe(want));

it.each(["我的卡刷不了", "カードが使えません", "카드가 안 돼요", "my card doesn't work"])("a refused card: %s", (q) => expect(criticalRoute(q)?.tool).toBe("explainPayment"));

describe("a day that has to change", () => {
  const plan = async (notes: string) => {
    const { recommendTripCourse } = await import("../src/tools/recommendTripCourse.js");
    const r = await recommendTripCourse.handler({ persona: "family", duration: "1-day", location: "Seoul", notes } as never);
    return (r.content[0] as { text: string }).text;
  };
  it("rain said in the conversation moves the day indoors", async () => {
    const text = await plan("Plan me an easy day in Seoul with my parents · it started raining, change it");
    expect(text).toMatch(/Rain plan — every stop is indoors/);
    expect(text).not.toMatch(/Hanok Village|N Seoul Tower|Han River|Stream|theme park/);
  });
  it("an easy day is a short one", async () => expect(await plan("Plan me an easy day with my parents")).toMatch(/whole day is walkable/));
});
