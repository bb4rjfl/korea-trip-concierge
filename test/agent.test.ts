import { describe, expect, it } from "vitest";
import { hoursUnknown, notListed, overAList, sourceLine, splitNext, systemPrompt, unsourced, withPlaceLinks, withoutPlaces } from "../web/server/agent.js";
import { asksAboutOurData, asksHowWeDiffer } from "../web/server/aboutUs.js";
import { asksAboutUs, isPlainAsk } from "../web/server/orchestrator.js";
import { criticalRoute } from "../web/server/router.js";
import { FACTS, currentFacts } from "../src/lib/facts.js";
import { byGrade } from "../src/lib/intercityTable.js";
import { cannotVisit, landmarkNamed, landmarkOnDay, landmarkVerdict, shutOn } from "../src/lib/landmarks.js";
import { mapSearchUrl } from "../src/lib/maplinks.js";

describe("figures nobody looked up", () => {
  it("catches invented prices, timetable hours and phone numbers", () => {
    expect(unsourced("The ticket is ₩14,000.", "nothing here")).toEqual(["₩14000"]);
    expect(unsourced("The last bus runs at 23:40.", "nothing here")).toEqual(["23:40"]);
    expect(unsourced("Call 02-123-4567.", "nothing here")).toEqual(["02-123-4567"]);
    expect(unsourced("Or the settlement centre, 1644-1188.", "nothing here")).toEqual(["1644-1188"]);
    expect(unsourced("料金は14,000ウォンです。", "₩9,000")).toHaveLength(1);
  });
  it("lets through what a result said, and reckoned advice", () => {
    expect(unsourced("₩17,000, last bus 04:40.", "N6002, ₩17,000 … 04:00, 04:40")).toEqual([]);
    expect(unsourced("Leave your hotel by 02:45.", "nothing here")).toEqual([]);
    expect(unsourced("아침 7:30쯤 출발하세요.", "")).toEqual([]);
  });
  it("still checks a timetable in the same paragraph as advice", () => {
    expect(unsourced("Leave by 02:45. The bus departs at 03:10.", "")).toEqual(["03:10"]);
  });
});

describe("writing it out", () => {
  it("links a place once, and never a dish or a chain", () => {
    const out = withPlaceLinks("**Bukchon** <<북촌한옥마을>> and **Bukchon** <<북촌한옥마을>>; **Samgyetang** <<삼계탕>>", "en");
    expect(out.match(/map\.kakao\.com/g)).toHaveLength(1);
    expect(out).toContain("(삼계탕)");
    expect(out).not.toContain("<<");
  });
  it("keeps brackets out of map addresses", () => {
    expect(mapSearchUrl("田多 (Jeonda) x")).not.toMatch(/[()]/);
  });
  it("reads the three questions off the end", () => {
    expect(splitNext("Answer.\n>>> One? | Two? | Three?")).toEqual({ text: "Answer.", next: ["One?", "Two?", "Three?"] });
    expect(splitNext("Answer.").next).toEqual([]);
  });
  it("names a source only when the answer uses its figures", () => {
    expect(sourceLine("The N6002 costs ₩17,000.", ["night-bus"], "en")).toContain("Incheon Airport");
    expect(sourceLine("Go to Gamcheon at 9.", ["national-museum"], "en")).toBe("");
    expect(sourceLine("₩17,000", [], "en")).toBe("");
  });
});

it("says one thing above a list of restaurants, and leaves other cards alone", () => {
  const t = "Good barbecue nearby:\n\n- **A**: Michelin, loved by celebrities\n- **B**: famous\n\n[[card 1]]";
  expect(overAList(t, () => "searchPlaceForeigner")).toBe("Good barbecue nearby:\n\n[[card 1]]");
  expect(overAList(t, () => "getTransitRoute")).toBe(t);
  expect(overAList("Just words", () => undefined)).toBe("Just words");
});

it("asked for somewhere open now, says the hours of a list are not known", () => {
  const list = () => "searchPlaceForeigner";
  const t = "Nearby:\n\n[[card 1]]";
  for (const [q, lang] of [["Best BBQ that's open now", "en"], ["지금 영업하는 고깃집", "ko"], ["今開いている焼肉店", "ja"], ["现在营业的烤肉店", "zh"]] as const) {
    expect(hoursUnknown(t, q, lang, list)).toMatch(/^(?!Nearby).{15,}\n\n\[\[card 1\]\]$/);
  }
  expect(hoursUnknown(t, "Best BBQ in Hongdae", "en", list)).toBe(t);
  expect(hoursUnknown(t, "Is it open now?", "en", () => "getNowInfo")).toBe(t);
});

it("asked for something no listing says, says so and what to ask at the door", () => {
  const list = () => "searchPlaceForeigner";
  const t = "Spots that welcome solo diners:\n\n[[card 1]]";
  for (const [q, lang] of [["Good Korean BBQ for a solo diner?", "en"], ["홍대 혼밥 고깃집", "ko"], ["一人で入れる焼肉店", "ja"], ["一个人能吃的烤肉店", "zh"]] as const) {
    expect(notListed(t, q, lang, list), q).toMatch(/1인분 되나요\?[\s\S]*\n\n\[\[card 1\]\]$/);
  }
  expect(notListed(t, "Good BBQ in Hongdae", "en", list)).toBe(t);
  expect(notListed(t, "Things to do alone in Seoul", "en", list)).toBe(t);
});

it("drops the bullet of a place that is not there, and only unlinks it in a sentence", () => {
  const t = "Try **A** <<가>> first.\n- **A** <<가>>: tea\n- **A** <<가>> & **B** <<나>>: tea";
  expect(withoutPlaces(t, ["가"])).toBe("Try **A** first.\n- **A** & **B** <<나>>: tea");
});

describe("dated facts", () => {
  it("are always in front of the writer", () => {
    expect(systemPrompt("en")).toContain("[night-bus]");
    expect(systemPrompt("zh")).toContain("[ski]");
  });
  it("each says where and when it was read", () => {
    for (const f of FACTS) {
      expect(f.source, f.id).toMatch(/^https:\/\//);
      expect(f.checked, f.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(new Set(FACTS.map((f) => f.id)).size).toBe(FACTS.length);
  });
  it("stops offering what is over", () => {
    expect(currentFacts("2026-12-31").some((f) => f.id === "new-year")).toBe(true);
    expect(currentFacts("2027-01-05").some((f) => f.id === "new-year")).toBe(false);
  });
});

describe("closed to visitors", () => {
  it("the Blue House, whatever its hours used to be", () => {
    const l = landmarkNamed("Blue House")!;
    expect(landmarkVerdict(l, 3, 11 * 60).status).toBe("closed");
    expect(cannotVisit("청와대")).toBe(true);
  });
  it("N Seoul Tower from January to March 2027, and not before or after", () => {
    const l = landmarkNamed("N Seoul Tower")!;
    expect(shutOn(l, "2026-12-31")).toBeUndefined();
    expect(shutOn(l, "2027-02-10")).toContain("renovation");
    expect(shutOn(l, "2027-04-01")).toBeUndefined();
    expect(landmarkOnDay(l, new Date("2027-01-05T00:00:00Z"), "Tuesday")).toContain("🔴");
  });
  it("the National Museum stays open late on Wednesday", () => {
    const l = landmarkNamed("National Museum of Korea")!;
    expect(landmarkVerdict(l, 3, 19 * 60).status).toBe("open");
    expect(landmarkVerdict(l, 4, 19 * 60).status).toBe("closed");
  });
});

describe("the service, asked about itself", () => {
  it("answers in our own words", () => {
    expect(asksHowWeDiffer("What makes you better than ChatGPT?")).toBe(true);
    expect(asksHowWeDiffer("Is Naver Map better than Google Maps?")).toBe(false);
    expect(asksAboutOurData("한국관광공사 데이터 뭐 쓰는 거야?")).toBe(true);
  });
  it("does not mistake a question about a place for one about us", () => {
    expect(asksAboutUs("뭐 할 수 있어?")).toBe(true);
    expect(asksAboutUs("내일 비행기 전에 인천공항 근처에서 3시간 정도 뭐 할 수 있어?")).toBe(false);
  });
});

it("puts the cheapest kind of train first, with its first and last", () => {
  const d = (grade: string, depart: string, fareWon: number) => ({ grade, from: "서울", to: "부산", depart, arrive: "", minutes: 160, fareWon });
  const lines = byGrade([d("KTX", "05:13", 54400), d("KTX-Sancheon", "22:00", 49300), d("Mugunghwa", "06:00", 28600)]);
  expect(lines[0]).toContain("₩28,600");
  expect(lines[1]).toContain("₩49,300–₩54,400");
  expect(lines[1]).toContain("first 05:13, last 22:00");
});

describe("what one card answers, and what needs thinking", () => {
  const plain = (t: string, lang: "en" | "ko" | "ja" | "zh", talking = false): boolean => isPlainAsk(t, lang, criticalRoute(t), undefined, talking);
  it("keeps the quick path for one look-up", () => {
    expect(plain("홍대입구역 막차 언제야?", "ko")).toBe(true);
    expect(plain("How do I get from Myeongdong to Gyeongbokgung?", "en")).toBe(true);
    expect(plain("My card was declined at a restaurant", "en")).toBe(true);
  });
  it("thinks about a follow-up, an island, and a thing left in a taxi", () => {
    expect(plain("그럼 근처에 갈 만한 실내는?", "ko", true)).toBe(false);
    expect(plain("how do I get there by public transport?", "en", true)).toBe(false);
    expect(plain("从首尔到济州岛怎么去？", "zh")).toBe(false);
    expect(plain("I left my phone in a taxi", "en")).toBe(false);
    expect(plain("財布をなくしました。どうすればいい？", "ja")).toBe(false);
  });
});

describe("what a ride costs", () => {
  it("is a question of its own, not a route or a payment card", async () => {
    const { isPlainAsk } = await import("../web/server/orchestrator.js");
    const { criticalRoute } = await import("../web/server/router.js");
    for (const [q, lang] of [
      ["How much is the KTX from Seoul to Busan?", "en"],
      ["how much is a taxi from Incheon airport to Myeongdong", "en"],
      ["What does the subway cost?", "en"],
      ["서울역에서 부산까지 KTX 얼마야?", "ko"],
      ["ソウル駅から釜山までKTXでいくら？", "ja"],
      ["仁川空港から明洞までタクシーでいくら？", "ja"],
      ["从首尔到釜山坐KTX多少钱？", "zh"],
    ] as const) {
      expect(isPlainAsk(q, lang, criticalRoute(q), undefined), q).toBe(false);
    }
    expect(isPlainAsk("How do I get from Myeongdong to Hongdae?", "en", null, undefined)).toBe(true);
    expect(isPlainAsk("명동에서 홍대까지 어떻게 가?", "ko", null, undefined)).toBe(true);
    const tip = "How much do I tip?";
    expect(isPlainAsk(tip, "en", criticalRoute(tip), undefined)).toBe(true);
  });
});

describe("photos beside an answer", () => {
  it("are of places it sends you to, not of a train or a station", async () => {
    const { placesToPicture } = await import("../web/server/orchestrator.js");
    expect(placesToPicture("- **무궁화호 (기차)**: 편도 ₩28,600")).toBe("");
    expect(placesToPicture("From **Seoul Station** (서울역) [🗺️](https://x) go to **Starfield Library** (별마당도서관) [🗺️](https://x)")).toBe("**1. Starfield Library (별마당도서관)**");
  });
});

describe("a course in the reader's language", () => {
  it("keeps no English hour of the day or line number", async () => {
    const { localizeLabels } = await import("../web/server/labels.js");
    for (const lang of ["ko", "ja", "zh"] as const) {
      const out = localizeLabels("👘 Then\n☕ Afternoon\n🏺 Evening\n🍜 Eat\n📸 Photo\n🌅 Morning\n🚇 _Subway Line 3 Anguk Station Exit 3, 364m_", lang);
      expect(localizeLabels("🚇 _地铁 Line 3 安国站 出口 3_", lang), lang).not.toMatch(/地铁 地|Line/);
      expect(out, lang).not.toMatch(/Then|Afternoon|Evening|Eat|Photo|Morning|Line/);
    }
  });
});

describe("the board of next trains", () => {
  it("says where the train is, not where it is going, with every name in the reader's language", async () => {
    const { withLocalStations } = await import("../web/server/chipText.js");
    const { localizeLabels } = await import("../web/server/labels.js");
    const board = [
      "🚇 **Hongik University — next trains**", "",
      "**→ to Munsan (via Gajwa)**", "- Gyeongui–Jungang: _7 stops away_ · train now at Hannam", "",
      "**→ to Seongsu (via Hapjeong) (express)**", "- Line 2: **3 min** · train now at Ewha Womans Univ.",
    ].join("\n");
    const zh = localizeLabels(withLocalStations(board, "zh"), "zh");
    expect(zh).toContain("列车现在在");
    expect(zh).toContain("2号线: **3分钟后**");
    const ko = localizeLabels(withLocalStations(board, "ko"), "ko");
    expect(ko).toContain("**→ 문산행 (가좌 방면)**");
    expect(ko).toContain("- 경의중앙선: _7정거장 전_ · 지금 한남역");
    for (const [lang, out] of [["zh", zh], ["ko", ko], ["ja", localizeLabels(withLocalStations(board, "ja"), "ja")]]) expect(out, lang).not.toMatch(/[A-Za-z]{3}/);
    expect(withLocalStations(board, "en")).toBe(board);
  });

  it("names a station as its sign does", async () => {
    const { romanizeText } = await import("../src/lib/romanize.js");
    expect(romanizeText("가산디지털단지")).toBe("Gasan Digital Complex");
    expect(romanizeText("고려대")).toBe("Korea Univ.");
    expect(romanizeText("강남")).toBe("Gangnam");
  });
});

it("a station printed in the reader's script is understood when it is typed back", async () => {
  const { resolveStationFuzzy } = await import("../src/lib/romanize.js");
  for (const [q, ko] of [["弘大入口", "홍대입구"], ["弘大入口駅", "홍대입구"], ["弘大入口站", "홍대입구"], ["明洞駅", "명동"], ["江南站", "강남"], ["合井", "합정"], ["ハプチョン", "합정"]]) {
    expect(resolveStationFuzzy(q), q).toMatchObject({ kind: "exact", item: { ko } });
  }
});

it("a source mark with a bracket short is still a mark, and other brackets are left alone", async () => {
  const { factTags } = await import("../web/server/agent.js");
  expect(factTags("Tylenol.\n[store-medicine]")).toBe("Tylenol.\n[[store-medicine]]");
  expect(factTags("[[store-medicine]] [Kakao Map](https://x) [약국] [[card 1]]")).toBe("[[store-medicine]] [Kakao Map](https://x) [약국] [[card 1]]");
});

describe("a model that says nothing", () => {
  const after = <T,>(ms: number, v: T, say?: () => void) => new Promise<T>((r) => { if (say) setTimeout(say, ms / 2); setTimeout(() => r(v), ms); });

  it("is not waited for once a second one answers, and costs no second call when it is quick", async () => {
    const { firstToAnswer } = await import("../web/server/agent.js");
    let asked = 0;
    const second = () => { asked++; return after(20, "b"); };
    expect(await firstToAnswer(() => after(10, "a"), second, () => {}, 40)).toBe("a");
    expect(asked).toBe(0);
    expect(await firstToAnswer(() => after(400, "a"), second, () => {}, 40)).toBe("b");
    expect(asked).toBe(1);
  });

  it("is left alone once it has begun, and only one of the two is shown", async () => {
    const { firstToAnswer } = await import("../web/server/agent.js");
    const shown: string[] = [];
    let asked = 0;
    const slowButSpeaking = (say: (t: string) => void) => after(120, "a", () => say("a…"));
    expect(await firstToAnswer(slowButSpeaking, () => { asked++; return after(5, "b"); }, (t) => shown.push(t), 80)).toBe("a");
    expect(asked).toBe(0);
    expect(await firstToAnswer((say) => after(300, "a", () => say("a…")), (say) => after(60, "b", () => say("b…")), (t) => shown.push(t), 20)).toBe("b");
    expect(shown).toEqual(["a…", "b…"]);
  });

  it("falls back to whichever did answer", async () => {
    const { firstToAnswer } = await import("../web/server/agent.js");
    expect(await firstToAnswer(() => after(90, "a"), () => after(10, null as string | null), () => {}, 20)).toBe("a");
    expect(await firstToAnswer(() => after(60, null as string | null), () => after(90, "b"), () => {}, 20)).toBe("b");
  });
});
