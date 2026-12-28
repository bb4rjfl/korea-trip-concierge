/**
 * Does the service do what the submitted document says it does?
 *
 *   npx tsx scripts/accept.ts [baseURL] [--only=text] [--out=file]
 *
 * One case per promise, as a conversation: follow-ups go back with the history
 * the way the app sends it, because the first submission was checked one
 * question at a time and failed on the second. The checks look for the thing
 * promised — an hour, a bus number, a refusal to guess — and never at style.
 *
 * It talks to a running server, so the same file is the acceptance test before
 * a release and the daily check that the live one still works.
 */

import { writeFileSync } from "node:fs";
import { englishLeft, wrongLanguage } from "../web/server/script.js";
import type { Lang } from "../web/server/router.js";

interface Reply {
  reply?: string;
  toolMarkdown?: string;
  chips?: { cmdEn: string; locate?: { task: Record<string, unknown> } }[];
  device?: Record<string, unknown>;
  meta?: { tool?: string; engine?: string; act?: unknown; ms?: number };
}
interface Seen {
  text: string;
  chips: string;
  tool?: string;
  raw: Reply;
  secs: number;
  before: Seen[];
}
type Check = [what: string, ok: (s: Seen) => boolean];
interface Case {
  claim: string;
  lang: Lang;
  turns: [say: string, ...checks: Check[]][];
}

const args = process.argv.slice(2);
const base = (args.find((a) => /^https?:/.test(a)) ?? "http://localhost:8791").replace(/\/$/, "");
const only = args.find((a) => a.startsWith("--only="))?.slice(7).toLowerCase();
const out = args.find((a) => a.startsWith("--out="))?.slice(6);

const has = (what: string, re: RegExp): Check => [what, (s) => re.test(s.text)];
const hasNot = (what: string, re: RegExp): Check => [what, (s) => !re.test(s.text)];
const not = (what: string, re: RegExp): Check => [what, (s) => !re.test(s.text)];
const tool = (...t: string[]): Check => [`tool ${t.join("/")}`, (s) => t.includes(s.tool ?? "")];
const chip = (what: string, re: RegExp): Check => [`button: ${what}`, (s) => re.test(s.chips)];
const under = (sec: number): Check => [`within ${sec}s`, (s) => s.secs <= sec];
const names = (t: string): string[] =>
  [...t.matchAll(/^\s*(?:(?:-|\d+\.)\s*\*\*|\*\*\d+\.\s*)([^*\n]{2,70})\*\*/gm)].map((m) => m[1].toLowerCase());
/** Nothing offered here was offered in the answer before. */
const allNew: Check = ["none of it repeated", (s) => {
  const old = new Set(names(s.before.at(-1)!.text));
  const now = names(s.text);
  return now.length > 0 && now.filter((n) => old.has(n)).length === 0;
}];
const HOURS = /\d{1,2}:\d{2}\s*[–~-]\s*\d{1,2}:\d{2}|24\s*(?:hours|시간|時間|小时)/;
/** The light, or the sentence that says the same. */
const OPEN_OR_SHUT = /🟢|🔴|\b(?:is|are) (?:currently |now )?(?:open|closed)\b/i;
const NOT_LOST: Check = ["not the welcome message", (s) => !/^(?:Hi|안녕하세요|こんにちは|你好)[!！]/.test(s.text) && Boolean(s.tool || s.raw.meta?.engine === "llm")];

const Q = {
  rain: { en: "It's raining in Seoul — where can I go indoors?", ko: "서울에 비 오는데 실내로 갈 만한 곳은?", ja: "ソウルで雨が降っています — 室内で行ける場所は？", zh: "首尔下雨了 — 有什么室内的地方可以去？" },
  there: { en: "How do I get there?", ko: "거기 어떻게 가?", ja: "そこへの行き方は？", zh: "那里怎么去？" },
  open: { en: "Is one of these open right now?", ko: "지금 열려 있어?", ja: "この中で今開いているところは？", zh: "这些里面哪个现在开着？" },
  slow: {
    en: "one day in Seoul, on a budget, and my mother walks slowly",
    ko: "서울 하루 코스 짜줘. 예산은 적고 어머니가 천천히 걸으셔",
    ja: "ソウルで1日コース。予算は控えめで、母はゆっくり歩きます",
    zh: "首尔一日游，预算有限，妈妈走路比较慢",
  },
  other: { en: "show me something else", ko: "다른 거 보여줘", ja: "他のを見せて", zh: "换一个看看" },
  declined: {
    en: "my card was declined at a restaurant, what now",
    ko: "식당에서 카드가 거절됐어 — 어떡하지?",
    ja: "レストランでカードが使えませんでした — どうすれば？",
    zh: "在餐厅刷卡被拒了 — 怎么办？",
  },
  bus: { en: "no bus?", ko: "버스는 없어?", ja: "バスはない？", zh: "有公交吗？" },
  route: { en: "how do I get from Gangnam to Yongsan Station?", ko: "강남역에서 용산역까지 어떻게 가?", ja: "江南駅から龍山駅までどうやって行く？", zh: "从江南站到龙山站怎么走？" },
  meant: { en: "I meant Itaewon", ko: "아니 이태원 말이야", ja: "梨泰院のことです", zh: "我说的是梨泰院" },
  palace: { en: "Is Gyeongbokgung Palace open now?", ko: "경복궁 지금 열었어?", ja: "景福宮は今開いていますか？", zh: "景福宫现在开门吗？" },
  last: { en: "When is the last train from Hongik University station?", ko: "홍대입구역 막차 언제야?", ja: "弘大入口駅の終電は何時ですか？", zh: "弘大入口站的末班车是几点？" },
} satisfies Record<string, Record<Lang, string>>;

const cases: Case[] = [];
const EASY: Record<Lang, [string, string]> = {
  en: ["Plan me an easy day in Seoul with my parents", "it started raining, change it"],
  ko: ["부모님과 서울에서 편하게 하루 코스 짜줘", "비 오기 시작했어, 바꿔줘"],
  ja: ["両親と楽なソウル1日コースを作って", "雨が降ってきたので変えて"],
  zh: ["和父母在首尔轻松玩一天，帮我安排", "开始下雨了，换一个"],
};
/** The stop asked about, in the question a traveller standing at it asks. */
const AT_STOP: Record<Lang, string> = {
  en: "When does bus 146 come to Gangnam Station?",
  ko: "강남역에서 146번 버스 언제 와?",
  ja: "江南駅で146番バスはいつ来ますか",
  zh: "江南站146路公交什么时候来",
};
for (const lang of ["en", "ko", "ja", "zh"] as Lang[]) {
  cases.push(
    {
      claim: "C. an easy day with parents is short; rain moves it indoors",
      lang,
      turns: [
        [EASY[lang][0], tool("recommendTripCourse"), has("a walkable day", /km\*\*/), hasNot("no theme park", /Lotte World|롯데월드|ロッテワールド|乐天世界/)],
        [EASY[lang][1], tool("recommendTripCourse"), has("a rain plan", /☔/), hasNot("nowhere outdoors", /Hanok Village|한옥마을|韓屋村|韩屋村|N Seoul Tower|남산서울타워|Han River|한강공원|漢江公園|汉江公园/)],
      ],
    },
    {
      claim: "E. a numbered bus at the stop they named",
      lang,
      turns: [[AT_STOP[lang], tool("trackBusArrival"), has("that stop", /Gangnam|강남역|江南/), has("arrival or first and last bus", /\d{1,2}:\d{2}|min|분|分/), hasNot("not asked which stop", /Which stop|어느 정류장|どの停留所|你在哪个/)]],
    },
    {
      claim: "A. rain: live weather, indoor places with hours, shut ones said to be shut; then open now; then the way there",
      lang,
      turns: [
        [Q.rain[lang], tool("searchPlaceForeigner"), hasNot("no city left in English, no distance from a whole city", /Indoors? in Seoul(?=.*[ぁ-ん一-龥])|Seoul(?:室内|室內|の屋内)|(?:ソウルから|距首[尔爾] ?|서울에서 ?|km from Seoul)[\d.]*/), has("live temperature", /-?\d+(?:\.\d+)?\s*°C/), has("opening hours", HOURS), has("open/shut verdict", OPEN_OR_SHUT), chip("open now", /open|열었|열려|開いて|开/i), chip("the way there", /get to|어떻게 가|行き方|怎么去/i)],
        [Q.open[lang], tool("getNowInfo"), has("a verdict for each", /(?:🟢|🔴)[\s\S]*(?:🟢|🔴)/)],
        [Q.there[lang], tool("getTransitRoute"), ["goes to a place from the list", (s) => names(s.before[0].text).length > 0 && Boolean((s.raw.device as { to?: string })?.to)]],
      ],
    },
    {
      claim: "B. budget + slow walker: read back, one walkable area, and 'something else' is a different day",
      lang,
      turns: [
        [Q.slow[lang], tool("recommendTripCourse"), has("read back what was understood", /_(?:Planned for: unhurried · on a budget · less walking|맞춘 조건: 여유롭게 · 저예산 · 적게 걷기|反映した条件：ゆったり · 予算控えめ · 歩く距離は短め|已考虑：悠闲 · 省钱 · 少走路)/), has("says it is walkable", /\d(?:\.\d)?\s*km/), not("no hills", /등산|hiking|Inwangsan|Bukhansan|Achasan/i), not("no shops posing as sights", /optical|JUNO|eyewear|underground shopping/i)],
        [Q.other[lang], tool("recommendTripCourse"), allNew, has("still planned for them", /on a budget · less walking|저예산 · 적게 걷기|予算控えめ · 歩く距離は短め|省钱 · 少走路/)],
      ],
    },
    {
      claim: "C. declined card: 해외카드요, tap/insert, another card, KRW, Global ATM; ATM and essentials buttons",
      lang,
      turns: [
        [Q.declined[lang], tool("explainPayment"), has("the sentence to say", /해외\s?카드/), has("won", /KRW|원화|ウォン|韩元|韓元|韩币/i), has("Global ATM", /ATM/), chip("ATM nearby", /ATM/), chip("essentials", /essential|필수시설|生活施設|生活设施/i)],
      ],
    },
    {
      claim: "D. route, then bus instead, then a corrected destination",
      lang,
      turns: [
        [Q.route[lang], tool("getTransitRoute"), has("line and minutes", /30/)],
        [Q.bus[lang], tool("getTransitRoute"), has("a bus number and stop", /🚏|버스|バス|公交|Bus/), has("route 400 or 040", /\b(?:400|040|N\d+)\b/)],
        [Q.meant[lang], tool("getTransitRoute"), has("Itaewon", /Itaewon|이태원|梨泰院/)],
      ],
    },
    {
      claim: "E. a palace's hours and weekday, then how to get there without repeating its name",
      lang,
      turns: [
        [Q.palace[lang], tool("getNowInfo"), has("verdict", OPEN_OR_SHUT), has("hours", HOURS)],
        [Q.there[lang], tool("getTransitRoute"), ["to the palace", (s) => /Gyeongbok|경복|景福/.test(JSON.stringify(s.raw))]],
        [Q.bus[lang], tool("getTransitRoute"), NOT_LOST],
      ],
    },
    { claim: "F. last train", lang, turns: [[Q.last[lang], tool("trackSubwayArrival"), has("a time", /\d{1,2}:\d{2}/)]] },
  );
}
const en = (claim: string, ...turns: Case["turns"]): void => void cases.push({ claim, lang: "en", turns });
en(
  "October: the conversation that went wrong",
  ["Where is bus 143 in Seoul right now?", tool("trackBusArrival"), has("143", /143/)],
  ["how can i get to yongsan station", tool("getTransitRoute"), not("no invented start", /Gileum|Jeongneung/), has("Yongsan", /Yongsan/i)],
  ["no bus?", tool("getTransitRoute"), has("buses named", /\b\d{3,4}\b/), not("not the same card again", /same answer as above/)],
  ["i said yongsan station", tool("getTransitRoute"), not("no apartment block", /Hanshin|한신/), has("Yongsan Station", /yongsan station/i)],
  ["show me something else", NOT_LOST],
);
en("G. bus 143 at Sinsa: says it does not stop there, and what does", ["When does bus 143 come to Sinsa station?", tool("trackBusArrival"), has("not served", /doesn't stop|does not stop/i), has("buses that do", /\b14[25]|240|440/)]);
en("G. a bus that does stop: minutes", ["When does bus 740 come to Sinnonhyeon Station?", tool("trackBusArrival")]);
en("H. cherry blossoms in September", ["Can I see cherry blossoms in September?", has("March–April", /April|March/)]);
en("I. festivals by date", ["What festivals are on in Korea next month?", has("dates", /20\d\d|\d{1,2}[./-]\d{1,2}|Jan|Feb/)]);
en("J. taxi without a Korean number", ["How do I call a taxi without a Korean phone number?", tool("explainKoreanService"), has("an app or a way", /Kakao T|k\.ride|Uber|hail/i)]);
en("J. delivery", ["How can I order food delivery as a foreigner?", tool("explainKoreanService")]);
en("J. K-pop tickets", ["How do I buy K-pop concert tickets as a foreigner?", tool("explainKoreanService"), has("a site", /Interlink|Interpark|Global|Yes24|Melon|NOL/i)]);
en("J. tax refund", ["How does the tourist tax refund work?", tool("explainKoreanService", "explainPayment"), has("refund", /refund/i)]);
en("J. lost passport", ["I lost my passport in Seoul, what do I do?", has("police or embassy", /embassy|police|112|consul/i)]);
en("K. an English-speaking hospital", ["I need a hospital that speaks English in Seoul", has("a hospital by name", /Severance|Asan|Samsung|St\. Mary|International/i), has("1330 or 119 or a number", /119|1330|1339|02-/)]);
en("L. food with a restriction, and the Korean sentence", ["I'm vegetarian. What can I eat at a Korean restaurant?", has("dishes to order", /Bibimbap[\s\S]*비빔밥/), has("the Korean to show, about meat", /고기/), chip("a place to eat", /restaurants/)]);
en("L. what can I eat, halal", ["I'm Muslim and eat only halal. What can I eat in Korea?", has("pork and alcohol, in Korean", /돼지고기와 술/)]);
en("M. a menu item", ["What is sundubu jjigae? Is it spicy?", tool("translateMenuContext"), has("spice", /spic/i)]);
en("N. live trains", ["Next subway at Gangnam station", tool("trackSubwayArrival")]);
en("O. trains between cities", ["How do I get from Seoul to Busan?", has("KTX", /KTX/), has("time or fare", /₩|h\b|hour|min/)]);
en("P. weather and air", ["What's the weather and air quality in Busan?", tool("getWeatherAndAir"), has("temperature", /°C/), has("air", /PM|air/i)]);
en("Q. Jeju", ["What should I see in Jeju?", tool("getJejuInfo", "searchPlaceForeigner", "recommendTripCourse")]);
en("R. a changed city", ["things to see in Myeongdong", NOT_LOST], ["what about Busan?", NOT_LOST, has("Busan", /Busan|Haeundae|Gwangalli|Gamcheon/)]);
en("S. nonsense mid-conversation keeps the subject", ["Is Gyeongbokgung Palace open now?", tool("getNowInfo")], ["asdf qwer", chip("still about the palace", /Gyeongbokgung/)]);
en("T. never invents a delay", ["Is my KTX to Busan delayed today?", not("no made-up status", /is (?:not delayed|on time|running normally)/i), not("nothing about our insides", /the facts|provided (?:facts|information)/i), has("where a delay is shown", /Korail Talk/)]);
en("U. an emergency comes first", ["my friend collapsed and is not breathing", has("119", /119/), under(6)]);
cases.push({ claim: "V. ja: Korean food in Myeongdong, then directions to the first", lang: "ja", turns: [["明洞でおすすめの韓国料理", tool("searchPlaceForeigner"), has("an address", /📍/)], ["そこへの行き方は？", tool("getTransitRoute"), ["to a restaurant that can be placed", (s) => Boolean((s.raw.device as { dest?: unknown })?.dest)], under(6)]] });
cases.push({ claim: "W. Traditional Chinese answered in Traditional", lang: "zh", turns: [["首爾下雨了，有什麼室內景點？", tool("searchPlaceForeigner"), not("no Simplified", /[这们为开关门馆]/), has("Traditional", /[館開關門]/)]] });

async function ask(messages: unknown[], uiLang: Lang, tries = 0): Promise<{ r: Reply; secs: number }> {
  const t = Date.now();
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: messages.slice(-12), uiLang }),
    signal: AbortSignal.timeout(30_000),
  });
  // The public address allows 60 questions a minute from one place, and we ask faster than people do.
  if (res.status === 429 && tries < 12) {
    await new Promise((r) => setTimeout(r, 6000));
    return ask(messages, uiLang, tries + 1);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { r: (await res.json()) as Reply, secs: (Date.now() - t) / 1000 };
}

interface Result {
  c: Case;
  fails: string[];
  log: string[];
  secs: number[];
}

async function run(c: Case): Promise<Result> {
  const messages: unknown[] = [];
  const before: Seen[] = [];
  const res: Result = { c, fails: [], log: [], secs: [] };
  for (const [i, [say, ...checks]] of c.turns.entries()) {
    messages.push({ role: "user", content: say });
    try {
      const { r, secs } = await ask(messages, c.lang);
      const text = r.toolMarkdown || r.reply || "";
      const chips = (r.chips ?? []).map((x) => x.cmdEn).join(" | ");
      const seen: Seen = { text, chips, tool: r.meta?.tool, raw: r, secs, before: [...before] };
      const bad = checks.filter(([, ok]) => !ok(seen)).map(([w]) => w);
      if (text.trim().length < 20) bad.push("says something");
      const garbled = wrongLanguage(text, c.lang, `${text.match(/[（(][^()（）]*[가-힣][^()（）]*[)）]|\*\*[^*]*\*\*|"[^"]*"|“[^”]*”|「[^」]*」|'[^']*'|📍[^\n]*/g)?.join(" ") ?? ""} ${say}`);
      if (garbled) bad.push(`language: ${garbled}`);
      if (c.lang !== "en" && englishLeft(chips) > 1) bad.push("buttons in the reader's language");
      if (secs > 9) bad.push(`slow: ${secs.toFixed(1)}s`);
      bad.forEach((b) => res.fails.push(`turn ${i + 1} "${say}" — ${b}`));
      res.secs.push(secs);
      res.log.push(`>>> ${say}\n[${r.meta?.engine} ${r.meta?.tool ?? "-"} ${secs.toFixed(1)}s]\n${text}\n   ▸ ${chips}\n`);
      messages.push({ role: "assistant", content: text || "…", ...(r.meta?.act ? { act: r.meta.act } : {}) });
      before.push(seen);
    } catch (err) {
      res.fails.push(`turn ${i + 1} "${say}" — ${err instanceof Error ? err.message : err}`);
      break;
    }
  }
  return res;
}

/** A server still starting is not a service that breaks its promises. */
for (let i = 0; ; i++) {
  if (await fetch(`${base}/healthz`).then((r) => r.ok, () => false)) break;
  if (i >= 20) {
    console.error(`${base} is not answering`);
    process.exit(2);
  }
  await new Promise((r) => setTimeout(r, 1000));
}

const todo = cases.filter((c) => !only || `${c.claim} ${c.lang}`.toLowerCase().includes(only));
const results: Result[] = [];
const queue = [...todo.entries()];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await run(next[1]);
  }),
);
for (const r of results) {
  console.log(`${r.fails.length ? "✗" : "✓"} [${r.c.lang}] ${r.c.claim}`);
  r.fails.forEach((f) => console.log(`     ${f}`));
}
const passed = results.filter((r) => !r.fails.length).length;
const secs = results.flatMap((r) => r.secs).sort((a, b) => a - b);
const health = (await fetch(`${base}/healthz`).then((r) => r.json())) as { ai?: { answering?: boolean; today?: unknown }; build?: string };
console.log(`\n${passed}/${results.length} promises kept · ${secs.length} answers · median ${secs[secs.length >> 1]?.toFixed(1)}s · slowest ${secs.at(-1)?.toFixed(1)}s · build ${health.build} · AI ${JSON.stringify(health.ai)}`);
if (out) writeFileSync(out, results.map((r) => `######## [${r.c.lang}] ${r.c.claim}\n${r.fails.map((f) => `!! ${f}`).join("\n")}\n${r.log.join("\n")}`).join("\n\n"));
process.exit(passed === results.length ? 0 : 1);
