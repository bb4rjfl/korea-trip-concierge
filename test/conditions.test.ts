import { describe, expect, it } from "vitest";
import { profileNote, readProfile } from "../src/lib/profile.js";
import { understand } from "../src/lib/understand.js";
import { criticalRoute } from "../web/server/router.js";
import { chipText, withLocalStations } from "../web/server/chipText.js";
import { localizeLabels } from "../web/server/labels.js";
import { englishLeft } from "../web/server/script.js";
import { englishNameOf, withLocalNames } from "../src/lib/localNames.js";
import { indoorPicks } from "../src/lib/openNow.js";

describe("the same conditions, whichever of the four languages they are said in", () => {
  it.each([
    "one day in Seoul, on a budget, and my mother walks slowly",
    "서울 하루 코스 짜줘. 예산은 적고 어머니가 천천히 걸으셔",
    "ソウルで1日コース。予算は控えめで、母はゆっくり歩きます",
    "首尔一日游，预算有限，妈妈走路比较慢",
    "首爾一日遊，預算有限，媽媽走路比較慢",
  ])("%s", (said) => {
    expect(profileNote(readProfile([said]))).toBe("_Planned for: unhurried · on a budget · less walking._");
  });

  it("does not take an ordinary request for a condition", () => {
    for (const s of ["서울 하루 코스 짜줘", "ソウルで1日コース", "首尔一日游", "plan a day in Seoul"]) expect(profileNote(readProfile([s]))).toBe("");
  });

  it.each(["my card was declined at a restaurant, what now", "식당에서 카드가 거절됐어 — 어떡하지?", "レストランでカードが使えませんでした", "在餐厅刷卡被拒了"])("urgent: %s", (s) => {
    expect(understand(s).urgent).toBe(true);
  });
});

describe("a journey between two places we know", () => {
  it.each([
    ["How do I get from Seoul to Busan?", "Seoul", "Busan"],
    ["강남역에서 용산역까지 어떻게 가?", "강남역", "용산역"],
    ["江南駅から龍山駅までどうやって行く？", "江南駅", "龍山駅"],
    ["从江南站到龙山站怎么走？", "江南站", "龙山站"],
  ])("%s", (s, from, to) => {
    expect(criticalRoute(s)).toMatchObject({ tool: "getTransitRoute", args: { from, to } });
  });
  it("leaves fares, last trains and emergencies to their own answers", () => {
    expect(criticalRoute("How much is it from Seoul to Busan?")?.tool).not.toBe("getTransitRoute");
    expect(criticalRoute("When is the last train from Gangnam to Jamsil?")?.tool).toBe("trackSubwayArrival");
    expect(criticalRoute("my chest pain started on the way from Seoul to Busan")?.tool).toBe("findForeignerFriendlyStore");
  });
});

describe("our cards without a model", () => {
  const bus = [
    "🚌 **Gangnam Station → Itaewon** — by bus, no transfer",
    "",
    "**🚌 Bus N31 — about 36 min door to door**",
    "   🚶 3 min walk (172 m) from Gangnam Station",
    "   🚏 Board at **강남역12번출구** · stop no. 23284, heading for 국민대",
    "   🟢 Next: **N31** in 5 min",
    "   🔔 Ride 9 stops (about 26 min), get off at **이태원역1번출구**",
    "   🚶 2 min walk (146 m) to Itaewon",
    "",
    "💳 Around **₩1,500** by transit card. Tap when you board **and again when you get off** — the transfer to another bus or the subway is then free or discounted.",
    "",
    "_Stops and arrivals from Seoul bus open data (ⓒ서울특별시); ride times are typical._",
  ].join("\n");
  it.each(["ko", "ja", "zh"] as const)("the bus card reads whole in %s", (lang) => {
    const out = localizeLabels(withLocalNames(withLocalStations(bus, lang), lang), lang);
    expect(englishLeft(out), out).toBe(0);
    expect(out).toContain("₩1,500");
    expect(out).toContain("23284");
    expect(out).toContain("N31");
  });
  it("names stations as the sign does, and leaves addresses alone", () => {
    expect(withLocalStations("Gangnam (강남) → Sadang (사당)", "zh")).toMatch(/^江南 \(강남\) → \S+ \(사당\)$/);
    expect(withLocalNames("   📍 Junggu Myeongdong 9-gil 12, Seoul", "ja")).toContain("Myeongdong 9-gil");
    expect(withLocalNames("**Myeongdong**", "ja")).toBe("**明洞**");
  });
  it("a button in the reader's language still finds its place", () => {
    expect(chipText("How do I get from Changdeokgung + Secret Garden to Gwangjang Market street food?", "ja")).toBe("昌徳宮・後苑から広蔵市場の屋台グルメへの行き方は？");
    for (const n of ["昌徳宮・後苑", "広蔵市場の屋台グルメ", "청계천 산책", "광장시장 먹거리", "景福宫(韩服体验)"]) expect(englishNameOf(n), n).toBeTruthy();
  });
});

describe("indoor places by the clock", () => {
  it("offers what is open at two in the afternoon", () => {
    // Wednesday 14:00 in Seoul.
    const picks = indoorPicks({ now: new Date("2026-12-30T05:00:00Z") } as Parameters<typeof indoorPicks>[0]);
    expect(JSON.stringify(picks).length).toBeGreaterThan(50);
  });
});
