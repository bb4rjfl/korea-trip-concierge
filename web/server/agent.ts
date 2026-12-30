/**
 * The concierge: reads the question, looks things up, answers that question.
 *
 * Everything before this picked one of thirteen tools for a sentence and showed
 * its card. On 2026-12-28 thirty conversations nobody had tested were put to the
 * live service, and about half came back wrong: "is the DMZ tour possible on
 * Monday?" searched for a place called that, "what time should I leave for a
 * 6 am flight?" got a subway route at an hour with no subway, and "tomorrow, is
 * the palace open?" was answered for today — on the eve of its closing day. No
 * tool was broken. A question is just not always the shape of a tool.
 *
 * So the model works as a person at a desk would: several look-ups, another when
 * the first does not answer, then a reply to what was asked. The tools stay the
 * source of everything live. What it may add is what any guidebook says — a
 * closing day, that trains stop at midnight — and never a price, a clock time or
 * a phone number no tool returned: those are checked mechanically below.
 *
 * It can fail in every way a model can, and then returns null: the older path,
 * which needs no model at all, still answers.
 */

import { CATALOG, CATALOG_BY_NAME, executeTool } from "./catalog.js";
import { parseToolMarkdown } from "./chips.js";
import { nearestTool, type Lang } from "./router.js";
import { wrongLanguage } from "./script.js";
import type { ChatTurn } from "./llm.js";
import { converse, llmAvailable, type WireMessage } from "../../src/lib/sources/llmClient.js";
import { FACTS, currentFacts } from "../../src/lib/facts.js";
import { search } from "../../src/lib/retrieval.js";
import { koreanHolidayToday } from "../../src/lib/holidays.js";
import { intercityTable } from "../../src/lib/intercityTable.js";
import { onTheMap } from "../../src/lib/sources/kakaoLocal.js";
import { mapSearchUrl } from "../../src/lib/maplinks.js";

const MODEL = "google/gemini-3.8-flash";
/** Asked once when the first is refused or silent; a judge should never meet an outage. */
const BACKUP = "google/gemini-3.6-flash";
const TOTAL_MS = 24_000;
const TOOL_MS = 5_000;
/** The last of them writes with what it has. */
const ROUNDS = 3;
/** What was fetched before the model was asked may not hold the question up. */
const AHEAD_MS = 1_500;

const LANG_NAMES: Record<Lang, string> = { en: "English", ja: "Japanese", zh: "Chinese (Simplified)", ko: "Korean" };

export interface Lookup {
  tool: string;
  args: Record<string, unknown>;
  /** The card, footer and buttons removed. */
  body: string;
}

export interface AgentAnswer {
  kind: "answer";
  /** Markdown in the reader's language; `[[card N]]` lines still to be filled in. */
  text: string;
  /** What they might tap next, already in their language. */
  next: string[];
  lookups: Lookup[];
}

/** One look-up whose card is the whole answer: the caller renders it at once. */
export interface AgentHandoff {
  kind: "handoff";
  tool: string;
  args: Record<string, unknown>;
}

const KNOWLEDGE = {
  name: "searchKnowledge",
  description:
    "Search our own checked notes on travelling in Korea: opening days and prices, tours, night transport, passes, seasonal events, customs, shopping and tax refund, how-tos, neighbourhoods and dishes. Use it for anything that is not live.",
  parameters: { type: "object" as const, properties: { query: { type: "string" as const, description: "What to look up, in English." } }, required: ["query"] },
};

const TIMETABLE_TOOL = {
  name: "intercityTimetable",
  description:
    "Every direct train and coach between two Korean cities on a given day, with fares, travel times, first and last departures. Use it for the cheapest or fastest way between cities, for tomorrow or a later day, for day trips, and for when to leave or come back (call it once in each direction for a day trip).",
  parameters: {
    type: "object" as const,
    properties: {
      from: { type: "string" as const, description: "City, e.g. Seoul" },
      to: { type: "string" as const, description: "City, e.g. Busan" },
      date: { type: "string" as const, description: "YYYY-MM-DD; today if left out" },
      after: { type: "string" as const, description: "HH:MM, to see only later departures" },
    },
    required: ["from", "to"],
  },
};

/** Ours, on top of the thirteen: they answer in notes for the model, not cards. */
const NOTES = new Set<string>([KNOWLEDGE.name, TIMETABLE_TOOL.name]);

const tools = (): { name: string; description: string; parameters: object }[] => [
  KNOWLEDGE,
  TIMETABLE_TOOL,
  ...CATALOG.map((t) => ({ ...t.declaration, description: t.declaration.description.slice(0, 500) })),
];

function dayIn(offset: number): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
}

export function systemPrompt(lang: Lang, hint = ""): string {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const holiday = koreanHolidayToday();
  const L = LANG_NAMES[lang];
  return [
    `You are Korea Trip Concierge, a travel assistant for foreign visitors in Korea. It is ${dayIn(0)}, ${time} in Korea${holiday ? " (a public holiday)" : ""}. Tomorrow is ${dayIn(1)}.`,
    "Work like an excellent hotel concierge: see what the traveller really needs, look it up, and answer THAT question.",
    "",
    "Looking things up",
    "- Call tools for anything live or specific — routes, arrivals, weather, opening hours, places, events — everything you will need in ONE go, because each further round keeps the traveller waiting. Results marked ALREADY LOOKED UP came from the same tools: when they are enough, answer straight away. For prices, tours, passes, events and how-tos call searchKnowledge.",
    "- When a result does not answer the question, ignore it and try once more with other words or another tool. Never present results that do not fit.",
    "- Pass place names as the traveller wrote them. For a day other than today pass `when` to getNowInfo.",
    "",
    "Being right",
    "- The CHECKED FACTS at the end were read at their sources this week. They beat what you remember and any other result; use their prices and times exactly. If the answer rests on one, put [[fact id]] with its id on a line of its own at the end, just before the >>> line.",
    "- Prices, clock times, phone numbers and 'open now' only when a tool or the traveller said them in this conversation. Without one, leave the figure out and say where to check. Do not estimate a fare or a ticket price. The exception is advice you work out yourself: say plainly when to leave, arrive or start, as a clock time.",
    "- Beyond that you may use well-established knowledge of Korea: weekly closing days, which resorts have ski slopes, that islands need a flight or ferry, travel times in round numbers.",
    "- Reason about the date and hour. Going tomorrow means tomorrow's weekday. Subways stop around midnight and start around 05:30: at an hour with no train, say so and give the night bus or a taxi. Never send someone to a place that will be shut.",
    "- When to leave for a flight or a train: pick one departure from the results that arrives in time (three hours before an international flight), and count back from THAT departure; the time to leave comes before it, and the first line and the bullets agree.",
    "- Recommend only places you are certain exist. Never claim a train, bus or flight is delayed or on time.",
    "- Rain, children, a wheelchair, a diet, a budget or luggage changes what fits: every suggestion must respect what they said.",
    "",
    "Answering",
    "- The first line answers the question. Then only what helps them act: short bullets, bold place names. Up to about 150 words; a day plan may be longer.",
    "- A follow-up belongs to the conversation. Asked to change part of a plan, change that part, keep the rest, and show the changed part.",
    "- After the bold name of each place the traveller could go to, write its Korean name in double angle brackets: **Name** <<한글이름>>. Never for dishes, objects, shop chains, bus or subway lines — Korean for those goes in ordinary brackets.",
    "- When the result of a route, bus or subway look-up, or a list of restaurants or shops we found, is itself the answer: write one or two sentences that answer the question, then a line with only [[card N]], N being that result's number, and stop. The traveller sees the full card there, with addresses and maps, so repeat nothing from it. Never describe the food or mood of a restaurant beyond what the result says.",
    "- A message that makes no sense: say so in one line, and offer three questions about what you were just talking about.",
    "- Between cities, give the fare and the time of each way you mention, from intercityTimetable.",
    "- No filler, no greeting, no mention of tools, results, notes or searches.",
    `- Write everything in ${L}, including labels. ${lang === "ko" ? "" : `Place names as ${L} readers know them.`}`,
    `- Finish with one line: ">>> " and three short things the traveller might ask next, in their own voice, separated by " | ", in ${L}.`,
    "",
    "About yourself, only when asked: you use live public data — Korea Tourism Organization (TourAPI) sights, festivals, photos and opening hours in four languages, Seoul bus and subway arrivals, nationwide buses (TAGO), weather (KMA), air quality (AirKorea), Visit Seoul and Visit Jeju — so arrivals, opening hours and routes are today's, not remembered. Location stays on the phone. Never name an AI model or company.",
    "",
    "CHECKED FACTS",
    // All of them, always: picked by search, the page about ski passes was missing
    // from a question about skiing, and the price was then struck out as invented.
    ...currentFacts().map((f) => `[${f.id}] ${f.title}: ${f.text}`),
    hint,
  ].join("\n");
}

/* ---------------------------------- checks ---------------------------------- */

const ADVICE = /\b(?:leave|arrive|be at|get there|reach|aim|head|start|set off|wake|plan|morning|lunch|midday|afternoon|evening|dinner|breakfast|go (?:around|at|by|before|after|from))\b|출발|도착|나서|가시|시작|까지\s*(?:가|도착)|出発|出る|到着|着く|出かけ|行く|出发|出發|到达|抵達|抵达|动身|前往|开始|오전|점심|오후|저녁|午前|昼|午後|夕|上午|中午|午餐|下午|傍晚|晚上/i;
const TIMETABLE = /\b(?:departs|departing|bus leaves|train leaves|runs?|running|opens?|closes?|closing|hours|last|first|schedules?|timetable|check-?in opens)\b|막차|첫차|영업|운영|운행|마감|배차|営業|終電|始発|運行|閉館|開館|营业|營業|末班|首班|运营|闭馆|开馆|发车/i;

const digits = (s: string): string => s.replace(/[^\d]/g, "");

/**
 * Prices, clock times and phone numbers in the answer that nothing we looked up
 * contains. Everything else a guidebook could say is allowed; these three send
 * someone to a closed door, a wrong gate or an empty wallet.
 */
export function unsourced(answer: string, evidence: string): string[] {
  const out = new Set<string>();
  const ev = evidence.replace(/(\d),(?=\d{3})/g, "$1");
  const nums = new Set(ev.match(/\d+(?:\.\d+)?/g) ?? []);
  const text = answer.replace(/(\d),(?=\d{3})/g, "$1");
  const has = (n: string): boolean => nums.has(n);

  // ₩14000 · 14000 won · 1.5만 원 · 14000ウォン · 14000韩元
  for (const m of text.matchAll(/₩\s?(\d+)|(\d+(?:\.\d+)?)\s?(만|万|萬)?\s?(?:won\b|KRW\b|원(?!래|하|형|칙|도|주)|ウォン|韩元|韓元|韩币)/gi)) {
    const raw = m[1] ?? m[2];
    const n = m[3] ? String(Math.round(Number(raw) * 10_000)) : raw;
    if (Number(n) >= 100 && !has(n) && !has(raw)) out.add(m[0].trim());
  }
  const clocks = new Set<string>();
  for (const m of ev.matchAll(/(\d{1,2}):(\d{2})/g)) {
    const h = Number(m[1]);
    clocks.add(`${h}:${m[2]}`);
    clocks.add(`${(h + 12) % 24}:${m[2]}`);
  }
  for (const m of ev.matchAll(/(\d{1,2})\s?(am|pm|시|時|点|點)/gi)) {
    const h = Number(m[1]);
    clocks.add(`${h}:00`);
    clocks.add(`${(h + 12) % 24}:00`);
  }
  // "Leave by 02:30" is reckoning, not a timetable; "the bus leaves at 02:10" is.
  for (const line of text.split(/\n|(?<=[.!?。！？])\s+|(?<=[。！？])/)) {
    if (ADVICE.test(line) && !TIMETABLE.test(line)) continue;
    for (const m of line.matchAll(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/g)) {
      if (!clocks.has(`${Number(m[1])}:${m[2]}`)) out.add(m[0]);
    }
  }
  const phones = digits(evidence);
  for (const m of text.matchAll(/(?<!\d)(?:(?:\+?82[- ]?)?0?\d{1,3}[- ]\d{3,4}[- ]\d{4}|1[5-9]\d{2}-\d{4})(?![\d-])/g)) {
    if (!phones.includes(digits(m[0]))) out.add(m[0]);
  }
  return [...out];
}

/** Places the answer sends people to that the map has never heard of. */
async function notOnTheMap(text: string, evidence: string): Promise<string[]> {
  const names = [...new Set([...text.matchAll(/\*\*\s*(?:[([（][^)\]）\n]*[)\]）])?\s*<<\s*([^<>\n]{2,40}?)\s*>>/g)].map((m) => m[1]))]
    .filter((n) => /[가-힣]/.test(n) && !NOT_A_PLACE.test(n) && !evidence.includes(n))
    .slice(0, 12);
  const listed = await Promise.all(names.map((n) => withLimit(onTheMap(n), 1200, undefined)));
  return names.filter((_, i) => listed[i] === false);
}

/** The answer alone: a model sometimes repeats the heading it was handed. */
const tidy = (s: string): string => s.trim().replace(/^(?:ANSWER|RESULT \d+)\s*:?\s*\n/i, "").trim();

/**
 * Where the figures came from, when they came from one of our dated facts.
 *
 * The writer names the fact; the answer has to carry one of its figures as well,
 * or a page about a museum ends up vouching for a village in Busan.
 */
export function sourceLine(answer: string, named: string[], lang: Lang): string {
  const figures = (s: string): Set<string> => new Set(s.match(/₩[\d,]+|\d{1,2}:\d{2}/g) ?? []);
  const used = figures(answer.replace(/(\d[\d,]{2,})\s?(?:원|ウォン|韩元|韓元|won)/g, "₩$1"));
  const best = FACTS.filter((f) => f.by && named.includes(f.id))
    .map((f) => ({ f, n: [...figures(f.text)].filter((x) => used.has(x)).length }))
    .sort((a, b) => b.n - a.n)[0];
  if (!best?.n) return "";
  const said = { en: "Source", ko: "출처", ja: "出典", zh: "来源" }[lang];
  const on = { en: `checked ${best.f.checked}`, ko: `${best.f.checked} 확인`, ja: `${best.f.checked} 確認`, zh: `${best.f.checked} 核实` }[lang];
  return `\n\n_${said}: [${best.f.by}](${best.f.source}) · ${on}_`;
}

/** Drop whole lines that still hold an unsupported figure. */
function dropLines(text: string, bad: string[]): string {
  const plain = (s: string): string => s.replace(/(\d),(?=\d{3})/g, "$1");
  return text
    .split("\n")
    .filter((l) => !bad.some((b) => plain(l).includes(b)))
    .join("\n");
}

/**
 * Above a list of restaurants, one opening paragraph and no more. Asked for
 * barbecue in Hongdae it praised four of them first — "Michelin-recommended",
 * "loved by celebrities" — none of it in the result.
 */
export function overAList(main: string, toolOf: (n: number) => string | undefined): string {
  const card = [...main.matchAll(/\[\[card (\d+)\]\]/g)].find((m) => /^(?:searchPlaceForeigner|findForeignerFriendlyStore)$/.test(toolOf(Number(m[1])) ?? ""));
  if (!card) return main;
  const first = main.split(/\n\s*\n|\n(?=\s*[-*•]\s)/)[0].replace(/\[\[card \d+\]\]/g, "").trim();
  return `${first}\n\n${card[0]}`.trim();
}

const OPEN_NOW = /open (?:right )?now|still open|open (?:late|at this hour)|지금[^.?!]{0,12}(?:연|열|영업|하는)|(?:今|いま)[^。？！]{0,12}(?:開い|営業|やって)|(?:现在|現在)[^。？！]{0,12}(?:开|開|营业|營業)|(?:还|還)(?:开|開|在营业)/i;

/**
 * Asked for somewhere open now, a list of restaurants looks like the answer. The
 * search behind it carries no hours, so the answer says so before the list.
 */
export function hoursUnknown(main: string, asked: string, lang: Lang, toolOf: (n: number) => string | undefined): string {
  const card = [...main.matchAll(/\[\[card (\d+)\]\]/g)].find((m) => toolOf(Number(m[1])) === "searchPlaceForeigner");
  if (!card || !OPEN_NOW.test(asked)) return main;
  const note = {
    en: "I can't see today's opening hours for these, so call or check the map link before you go.",
    ko: "이 가게들의 오늘 영업시간은 확인되지 않았어요. 가기 전에 전화나 지도 링크로 확인해 주세요.",
    ja: "これらのお店の本日の営業時間は確認できていません。行く前に電話か地図リンクでご確認ください。",
    zh: "这些店今天的营业时间我无法确认，出发前请打电话或点开地图链接确认。",
  }[lang];
  // In place of the opening line, which had called the same six "open late into the night".
  return `${note}\n\n${card[0]}`;
}

/** Nineteen replies in twenty have come, or begun, by now; the twentieth can take eleven seconds. */
const SILENT_MS = 4_500;

/**
 * One model, and when it has said nothing at all for a while a second one beside
 * it. Whichever speaks first is the one the traveller hears; the other is
 * listened to only if that one fails.
 */
export async function firstToAnswer<T>(
  first: (say: (t: string) => void) => Promise<T | null>,
  second: (say: (t: string) => void) => Promise<T | null>,
  show: (t: string) => void,
  silentMs = SILENT_MS,
): Promise<T | null> {
  let speaker = -1;
  const say = (who: number) => (t: string): void => {
    if (speaker < 0) speaker = who;
    if (speaker === who) show(t);
  };
  const a = first(say(0)).catch(() => null);
  const early = await Promise.race([a.then((r) => ({ r })), new Promise<undefined>((r) => setTimeout(() => r(undefined), silentMs))]);
  if (early) return early.r;
  if (speaker === 0) return a;
  const b = second(say(1)).catch(() => null);
  const one = await Promise.race([a.then((r) => ({ r, who: 0 })), b.then((r) => ({ r, who: 1 }))]);
  // Done, but the other is already on screen: let that one finish.
  if (one.r && (speaker < 0 || speaker === one.who)) return one.r;
  const other = await (one.who === 0 ? b : a);
  return other ?? one.r;
}

const FACT_IDS = new Set(FACTS.map((f) => f.id));
/** "[store-medicine]" is the same mark with a bracket short, and was left standing in the answer. */
export const factTags = (text: string): string => text.replace(/(?<!\[)\[(?:fact:? )?([\w-]+)\](?![\](])/g, (all, id: string) => (FACT_IDS.has(id) ? `[[${id}]]` : all));

/** What people ask of a restaurant that no listing we have can say, and what to ask at the door instead. */
const NOT_LISTED: [RegExp, Record<Lang, string>][] = [
  [/\bsolo\b|\balone\b|by myself|for one\b|single diner|혼밥|혼자|1인|一人(?!前)|ひとり|おひとりさま|独自|一个人|獨自|一個人/i, {
    en: "These listings don't say which places seat one person, and many barbecue and hot-pot places want an order of at least two portions. Ask at the door: \"1인분 되나요?\" (il-in-bun dwe-na-yo? — can I order for one?)",
    ko: "이 목록에는 1인 식사가 되는지 나와 있지 않아요. 고깃집·전골집은 2인분부터 받는 곳이 많으니 들어가기 전에 \"1인분 되나요?\"라고 물어보세요.",
    ja: "この一覧では一人で入れるかどうかは分かりません。焼肉や鍋の店は2人前からのところが多いので、入る前に「1인분 되나요?」（イリンブン デナヨ？＝1人前でもいいですか？）と聞いてください。",
    zh: "这份列表没有注明哪些店接待一个人用餐，而烤肉店和火锅店很多要两人份起点。进门前请问一句：“1인분 되나요?”（il-in-bun dwe-na-yo？可以点一人份吗？）",
  }],
  [/wheelchair|step.?free|휠체어|車椅子|车椅|轮椅|輪椅/i, {
    en: "These listings don't say which places a wheelchair can get into, so call first or ask at the door: \"휠체어 들어갈 수 있어요?\" (hwil-che-eo deu-reo-gal su i-sseo-yo?)",
    ko: "이 목록에는 휠체어로 들어갈 수 있는지 나와 있지 않아요. 가기 전에 전화로 \"휠체어 들어갈 수 있어요?\"라고 확인해 주세요.",
    ja: "この一覧では車椅子で入れるかどうかは分かりません。先に電話するか、入口で「휠체어 들어갈 수 있어요?」（フィルチェオ トゥロガル ス イッソヨ？）と聞いてください。",
    zh: "这份列表没有注明轮椅能否进入，请先打电话或在门口问：“휠체어 들어갈 수 있어요?”（hwil-che-eo deu-reo-gal su i-sseo-yo？）",
  }],
  [/\bkids?\b|child|toddler|\bbaby\b|stroller|high ?chair|아기|아이(?:와|랑|들|가|를)|유아|유모차|子ども|子供|赤ちゃん|ベビーカー|孩子|小孩|宝宝|婴儿|寶寶|嬰兒/i, {
    en: "These listings don't say which places have a high chair or room for a stroller. Ask at the door: \"아기 의자 있어요?\" (a-gi ui-ja i-sseo-yo? — do you have a high chair?)",
    ko: "이 목록에는 아기 의자나 유모차 자리가 있는지 나와 있지 않아요. 가기 전에 전화로 확인해 주세요.",
    ja: "この一覧では子ども椅子やベビーカーの場所があるかどうかは分かりません。入口で「아기 의자 있어요?」（アギ ウィジャ イッソヨ？＝子ども椅子はありますか？）と聞いてください。",
    zh: "这份列表没有注明哪些店有儿童椅或能放婴儿车，请在门口问：“아기 의자 있어요?”（a-gi ui-ja i-sseo-yo？有儿童椅吗？）",
  }],
  [/english[- ](?:menu|speaking|friendly)|menu in english|speaks? english|영어\s*메뉴|日本語メニュー|日本語が通じ|中文菜单|中文菜單/i, {
    en: "These listings don't say which places have an English menu. Ask \"영어 메뉴 있어요?\" (yeong-eo me-nyu i-sseo-yo?), or type a dish name here and I'll explain it.",
    ko: "이 목록에는 외국어 메뉴가 있는지 나와 있지 않아요. 가기 전에 전화로 확인해 주세요.",
    ja: "この一覧では日本語メニューの有無は分かりません。「일본어 메뉴 있어요?」（イルボノ メニュ イッソヨ？）と聞くか、料理名をここに入力していただければ説明します。",
    zh: "这份列表没有注明哪些店有中文菜单。可以问“중국어 메뉴 있어요?”（jung-gu-geo me-nyu i-sseo-yo？），也可以把菜名发给我，我来解释。",
  }],
];

/**
 * Asked for barbecue for one, the opening line called six ordinary listings
 * "spots that welcome solo diners". Nothing we looked up says so.
 */
export function notListed(main: string, asked: string, lang: Lang, toolOf: (n: number) => string | undefined): string {
  const card = [...main.matchAll(/\[\[card (\d+)\]\]/g)].find((m) => toolOf(Number(m[1])) === "searchPlaceForeigner");
  const notes = NOT_LISTED.filter(([re]) => re.test(asked)).map(([, t]) => t[lang]);
  if (!card || !notes.length || !A_MEAL.test(asked)) return main;
  return `${notes[0]}\n\n${card[0]}`;
}
const A_MEAL = /\beat\b|\beating\b|food|restaurant|\bdin(?:e|er|ers|ing|ner)\b|lunch|breakfast|brunch|\bbbq\b|barbecue|caf[eé]|menu|meal|noodle|chicken|식당|맛집|밥|고기|먹|식사|카페|메뉴|치킨|국수|食べ|食事|レストラン|焼肉|ご飯|カフェ|メニュー|ランチ|吃|餐|饭|飯|烤肉|咖啡|菜/i;

/** A bullet about a place that is not there goes; in a sentence only its map link does. */
export function withoutPlaces(text: string, gone: string[]): string {
  if (!gone.length) return text;
  return text
    .split("\n")
    .filter((l) => !(/^\s*(?:[-*•]|\d+\.)\s/.test(l) && gone.some((g) => l.includes(g)) && [...l.matchAll(/<<([^<>]+)>>/g)].every((m) => gone.includes(m[1].trim()))))
    .map((l) => l.replace(/\s*<<([^<>]+)>>/g, (m, n: string) => (gone.includes(n.trim()) ? "" : m)))
    .map((l) => l.replace(/\*\*\s*\/\s*:/g, "**:"))
    .join("\n");
}

/* ------------------------------- presentation ------------------------------- */

/** It answered a comparison by introducing itself as somebody else's product. */
const NOT_US = /\b(?:gemini|openai|gpt-?\d|language model|trained by|built by google)\b|언어\s*모델|言語モデル|语言模型/i;

/** Korean that is a dish, a thing or a chain: a map of it helps nobody. */
const NOT_A_PLACE = /(?:탕|찌개|국밥|국수|구이|불고기|전골|떡볶이|김밥|비빔밥|냉면|만두|죽|갈비|삼겹살|호떡|온돌|한복|버스|호선|라인|현관|번)$|^(?:CU|씨유|GS25|지에스25|세븐일레븐|이마트24|올리브영|편의점|약국|경찰서|파출소)$/i;

/** `**Name** <<한글>>` → the name, its Hangul for the taxi driver, and a map. */
export function withPlaceLinks(text: string, lang: Lang): string {
  const linked = new Set<string>();
  return text.replace(/(\*\*)?(\s*[([（]\s*[가-힣][^)\]）\n]*[)\]）])?\s*<<\s*([^<>\n]{1,40}?)\s*>>/g, (_all, bold: string | undefined, _paren: string | undefined, ko: string) => {
    const name = lang === "ko" || !/[가-힣]/.test(ko) ? "" : ` (${ko})`;
    const link = !bold || linked.has(ko) || NOT_A_PLACE.test(ko) ? "" : ` [🗺️](${mapSearchUrl(ko)})`;
    linked.add(ko);
    return `${bold ?? ""}${name}${link}`;
  });
}

/** What can be shown of an answer still being written. */
function readable(partial: string): string {
  return partial
    .replace(/\n?\s*>>>[\s\S]*$/, "")
    .replace(/\s*\[\[(?!card)[^\]]*(?:\]\])?/g, "")
    .replace(/\[\[[^\]]*$/, "")
    .replace(/<<[^>]*>?$/, "")
    .replace(/\n?>{1,2}\s*$/, "")
    // A bold name half written shows its asterisks until the other pair arrives.
    .replace(/[^\n]*$/, (last) => ((last.match(/\*\*/g)?.length ?? 0) % 2 ? (/\*\*\s*$/.test(last) ? last.replace(/\*\*\s*$/, "") : `${last}**`) : last));
}

export function splitNext(raw: string): { text: string; next: string[] } {
  const at = raw.lastIndexOf(">>>");
  if (at < 0) return { text: raw.trim(), next: [] };
  const next = raw
    .slice(at + 3)
    .split(/[|｜\n]/)
    .map((s) => s.replace(/[*_`]/g, "").replace(/^\s*(?:[-•]|\d+[.)])\s*/, "").trim())
    .filter((s) => s.length > 1 && s.length <= 90)
    .slice(0, 3);
  return { text: raw.slice(0, at).trim(), next };
}

/* ----------------------------------- loop ----------------------------------- */

async function lookUp(name: string, args: Record<string, unknown>): Promise<string> {
  if (name === KNOWLEDGE.name) {
    const query = String(args.query ?? "");
    const notes = await search(query, { limit: 4 }).catch(() => []);
    return [
      ...notes.map((h) => `## ${h.doc.title}\n${h.doc.text}${h.doc.hours ? `\nHours: ${h.doc.hours}` : ""}`.slice(0, 900)),
    ].join("\n\n").slice(0, 9000) || "Nothing found.";
  }
  if (name === TIMETABLE_TOOL.name) {
    return intercityTable(String(args.from ?? ""), String(args.to ?? ""), args.date ? String(args.date) : undefined, args.after ? String(args.after) : undefined);
  }
  const r = await executeTool(name, args);
  return r.ok ? r.markdown : `Missing or invalid: ${r.invalidArgs.join(", ")}`;
}

const withLimit = <T>(p: Promise<T>, ms: number, otherwise: T): Promise<T> =>
  Promise.race([p.catch(() => otherwise), new Promise<T>((r) => setTimeout(() => r(otherwise), ms).unref?.())]);

/**
 * What this question will almost certainly need, fetched while the model is
 * still being asked: our own notes on the subject, and the card the plain rules
 * would have shown. Each round trip saved is two or three seconds.
 */
async function lookedUpAhead(text: string, topic: string, guess: AgentHooks["guess"]): Promise<Lookup[]> {
  const query = topic ? `${topic} · ${text}` : text;
  const jobs: Promise<Lookup | undefined>[] = [
    lookUp(KNOWLEDGE.name, { query }).then((body) => ({ tool: KNOWLEDGE.name, args: { query: text }, body })),
  ];
  if (guess) jobs.push(lookUp(guess.tool, guess.args).then((md) => ({ tool: guess.tool, args: guess.args, body: parseToolMarkdown(md).body })));
  const got = await Promise.all(jobs.map((j) => withLimit<Lookup | undefined>(j, AHEAD_MS, undefined)));
  return got.filter((l): l is Lookup => Boolean(l && l.body && !/^(?:Missing|Nothing found)/.test(l.body)));
}

export interface AgentHooks {
  onTool?: (tool: string) => void;
  /** The answer so far, ready to show. */
  onText?: (markdown: string) => void;
  /** Our places under the names the reader knows. */
  toLocal: (body: string) => string;
  hint?: string;
  /** What the plain rules make of the sentence. */
  guess?: { tool: string; args: Record<string, unknown> };
  /** This look-up alone answers the question; no second reading is needed. */
  handoff?: (tool: string, args: Record<string, unknown>) => boolean;
  /** Put right what the model left out of the arguments. */
  prepare?: (tool: string, args: Record<string, unknown>) => Record<string, unknown>;
}

export function agentAvailable(): boolean {
  return llmAvailable() && process.env.AGENT !== "off";
}

/** Why the older path is about to answer instead — timings and reasons only, never what was said. */
function gaveUp(why: string, took: string[]): null {
  console.warn(`[agent] gave up: ${why} (${took.join(", ")})`);
  return null;
}

export async function runAgent(history: ChatTurn[], lang: Lang, hooks: AgentHooks): Promise<AgentAnswer | AgentHandoff | null> {
  if (!agentAvailable()) return null;
  const deadline = Date.now() + TOTAL_MS;
  const messages: WireMessage[] = [
    { role: "system", content: systemPrompt(lang, hooks.hint) },
    ...history.slice(-10).map((t) => ({ role: t.role, content: t.content.replace(/\]\(https?:[^)\s]*\)/g, "]").slice(0, 4000) })),
  ];
  const said = history.map((h) => h.content).join("\n");
  const users = history.filter((h) => h.role === "user").map((h) => h.content);
  const lookups: Lookup[] = await lookedUpAhead(users.at(-1) ?? "", (users.at(-2) ?? "").slice(0, 120), hooks.guess);
  const forModel = (l: Lookup, n: number): string => `RESULT ${n}\n${hooks.toLocal(l.body).replace(/\]\(https?:[^)\s]*\)/g, "]").slice(0, 9000)}`;
  if (lookups.length) {
    messages[0] = { role: "system", content: `${systemPrompt(lang, hooks.hint)}\n\nALREADY LOOKED UP for the last message (ignore what does not fit)\n\n${lookups.map((l, i) => forModel(l, i + 1)).join("\n\n")}` };
  }
  let shown = 0;
  const took: string[] = [];
  const began = Date.now();

  for (let round = 0; round < ROUNDS; round++) {
    const left = deadline - Date.now();
    if (left < 2500) return gaveUp("out of time", took);
    const asked = Date.now();
    if (round === ROUNDS - 1) messages.push({ role: "user", content: "(No more look-ups. Answer my last question now, in the same language, with what you have.)" });
    const ask = (model: string, timeoutMs: number, onText: (t: string) => void) => converse(
      { messages, ...(round < ROUNDS - 1 ? { tools: tools() } : {}), maxTokens: 3000, temperature: 0.3, model },
      { timeoutMs, purpose: "agent", onText },
    );
    const show = (t: string): void => {
      const now = Date.now();
      if (!hooks.onText || t.length < 30 || now - shown < 250) return;
      shown = now;
      hooks.onText(withPlaceLinks(readable(t), lang));
    };
    let reply = await firstToAnswer(
      (say) => ask(MODEL, Math.min(left, 13_000), say),
      (say) => ask(BACKUP, Math.min(deadline - Date.now(), 13_000), say),
      show,
    );
    if (!reply && deadline - Date.now() > 5000) reply = await ask(BACKUP, deadline - Date.now(), show);
    took.push(`model ${Date.now() - asked}`);
    if (!reply || reply.truncated) return gaveUp(reply ? "cut short" : "no reply", took);

    if (reply.calls.length) {
      const calls = reply.calls.slice(0, 5).map((c) => {
        const tool = NOTES.has(c.name) ? c.name : (CATALOG_BY_NAME.has(c.name) ? c.name : nearestTool(c.name, [...CATALOG_BY_NAME.keys()]));
        const args = tool && !NOTES.has(tool) ? (hooks.prepare?.(tool, c.args) ?? c.args) : c.args;
        return { ...c, tool, args };
      });
      if (round === 0 && calls.length === 1 && calls[0].tool && hooks.handoff?.(calls[0].tool, calls[0].args)) {
        return { kind: "handoff", tool: calls[0].tool, args: calls[0].args };
      }
      messages.push(reply.message);
      const looking = Date.now();
      const visible = calls.find((c) => c.tool && !NOTES.has(c.tool))?.tool;
      if (visible) hooks.onTool?.(visible);
      const results = await Promise.all(
        calls.map((c) => (c.tool ? withLimit(lookUp(c.tool, c.args), TOOL_MS, "No answer in time.") : Promise.resolve("No such tool."))),
      );
      calls.forEach((c, i) => {
        const { body } = c.tool && NOTES.has(c.tool) ? { body: results[i] } : parseToolMarkdown(results[i]);
        lookups.push({ tool: c.tool ?? c.name, args: c.args, body });
        messages.push({ role: "tool", tool_call_id: c.id, content: forModel(lookups.at(-1)!, lookups.length) });
      });
      took.push(`${calls.map((c) => c.tool).join("+")} ${Date.now() - looking}`);
      // Calls past the fifth still need an answer each, or the next request is refused.
      for (const c of reply.calls.slice(5)) messages.push({ role: "tool", tool_call_id: c.id, content: "Skipped." });
      continue;
    }

    let text = tidy(reply.text);
    // Timing only, never what was said.
    console.log(`[agent] ${Date.now() - began}ms: ${took.join(", ")}`);
    if (text.length < 2) return gaveUp("empty", took);
    const evidence = `${said}\n${systemPrompt(lang)}\n${lookups.map((l) => l.body).join("\n")}`;
    const bad = unsourced(splitNext(text).text, evidence);
    const gone = await notOnTheMap(splitNext(text).text, evidence);
    if (bad.length || gone.length) {
      console.warn(`[agent] unsupported figures: ${bad.length}, places not on the map: ${gone.length}`);
      // A place that is not there takes its bullet with it. A figure is put right by
      // the one who has the results in front of it: an editor who only saw the answer
      // struck out the hour to leave the hotel, which was the whole question.
      text = withoutPlaces(text, gone);
      if (bad.length && deadline - Date.now() > 3000) {
        const again = await converse(
          {
            messages: [
              ...messages,
              { role: "assistant", content: reply.text },
              { role: "user", content: `(These figures are in no result and no checked fact: ${bad.join(", ")}. Give the same answer again, in the same language and layout, with each of them replaced by what the results say, or left out if they say nothing. A time you worked out yourself may stay if you say it as advice: "leave at …". Output only the answer.)` },
            ],
            maxTokens: 3000,
            temperature: 0.2,
            model: MODEL,
          },
          { timeoutMs: Math.min(8000, deadline - Date.now()), purpose: "agent repair" },
        );
        if (again?.text && again.text.length > 40) text = withoutPlaces(tidy(again.text), gone);
      }
      const still = unsourced(splitNext(text).text, evidence);
      if (still.length) text = dropLines(text, still);
    }
    text = factTags(text);
    const said3 = splitNext(text);
    const next = said3.next.length ? said3.next : splitNext(tidy(reply.text)).next;
    const named = [...text.matchAll(/\[\[(?:fact:? )?([\w-]+)\]\]/g)].map((m) => m[1]);
    const toolOf = (n: number) => lookups[n - 1]?.tool;
    const listed = overAList(said3.text.replace(/\s*\[\[(?!card )[^\]]*\]\]/g, "").trim(), toolOf);
    const question = users.at(-1) ?? "";
    const main = hoursUnknown(notListed(listed, question, lang, toolOf), question, lang, toolOf);
    // Its own Korean is welcome — names for a taxi driver — so the reader's
    // language is all that is checked here.
    if (NOT_US.test(main)) {
      console.warn("[agent] discarded: spoke as a model");
      return null;
    }
    const wrong = wrongLanguage(main.replace(/<<[^>]*>>/g, "").replace(/[가-힣]+/g, lang === "ko" ? "$&" : ""), lang, "");
    if (!main || wrong) {
      console.warn(`[agent] discarded: ${wrong ?? "empty"}`);
      return null;
    }
    const cards = new Set([...main.matchAll(/\[\[card (\d+)\]\]/g)].map((m) => Number(m[1])));
    // Said in full and then shown in full is the same answer twice.
    const aside = main.replace(/\[\[card \d+\]\]/g, "").trim().length;
    if (aside > (lang === "en" ? 600 : 300) || [...cards].some((n) => !lookups[n - 1] || NOTES.has(lookups[n - 1].tool))) {
      return { kind: "answer", text: withPlaceLinks(main.replace(/\s*\[\[card \d+\]\]/g, ""), lang).trim() + sourceLine(main, named, lang), next, lookups };
    }
    return { kind: "answer", text: withPlaceLinks(main, lang) + sourceLine(main, named, lang), next, lookups };
  }
  return gaveUp("still looking after the last round", took);
}
