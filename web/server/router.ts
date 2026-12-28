/**
 * Rule-based intent router — the deterministic fallback (and chip-echo handler)
 * behind the optional LLM layer. Maps free text in en/ja/zh/ko to one of the 13
 * tools + args. Slot values are passed RAW: the tools already fuzzy-match areas,
 * stations, dishes, cities (src/lib/fuzzy.ts et al.) and answer gracefully with
 * did-you-mean when a value is off — the router's job is routing, not resolving.
 *
 * Ordering matters: earlier rules are more specific. Chip texts (footer.ts) are
 * our own phrasings, so the patterns below are tuned to always catch them.
 */

import { toSimplified, toTraditionalChar } from "../../src/lib/hanzi.js";
import { resolvePlaceCoord } from "../../src/lib/places.js";
import { asksHowToGetAround } from "../../src/lib/gettingAround.js";
import { asksAboutEtiquette, asksAboutAccess } from "../../src/lib/culture.js";
import { asksAboutSeason } from "../../src/lib/seasons.js";
import { asksAboutEvents } from "../../src/tools/searchPlaceForeigner.js";
import { mentionsKnownDish } from "../../src/tools/translateMenuContext.js";
import { asksAboutMalls } from "../../src/lib/malls.js";

export type Lang = "en" | "ja" | "zh" | "ko";

export interface RouteHit {
  tool: string;
  args: Record<string, unknown>;
}

/** Script-based language detection; null = no strong signal (latin). */
export function detectLang(text: string): Lang | null {
  if (/[가-힯]/.test(text)) return "ko";
  if (/[぀-ヿ]/.test(text)) return "ja";
  if (/[一-鿿]/.test(text)) return "zh";
  return null;
}

/**
 * Taiwan and Hong Kong visitors write Traditional characters, and answering them
 * in Simplified reads the way a British reader would read forced US spelling —
 * understandable, but plainly not written for them.
 */
export function isTraditionalChinese(text: string): boolean {
  const t = text ?? "";
  if (/[가-힯぀-ヿ]/.test(t)) return false;
  // Which script more of it can only be. A list of common characters missed 首爾.
  let traditional = 0;
  for (const c of t) traditional += Number(toSimplified(c) !== c) - Number(toTraditionalChar(c) !== c);
  return traditional > 0;
}

/* ---------------------------------- cities ---------------------------------- */

const CITY_NAMES: Record<string, string[]> = {
  Seoul: ["seoul", "서울", "ソウル", "首尔", "首爾", "汉城"],
  Busan: ["busan", "pusan", "부산", "釜山", "プサン"],
  Jeju: ["jeju", "제주", "済州", "济州", "濟州", "チェジュ"],
  Incheon: ["incheon", "인천", "仁川", "インチョン"],
  Daegu: ["daegu", "대구", "大邱"],
  Daejeon: ["daejeon", "대전", "大田"],
  Gwangju: ["gwangju", "광주", "光州"],
  Gyeongju: ["gyeongju", "경주", "慶州", "庆州", "キョンジュ"],
  Suwon: ["suwon", "수원", "水原"],
  Jeonju: ["jeonju", "전주", "全州"],
  Gangneung: ["gangneung", "강릉", "江陵"],
  Sokcho: ["sokcho", "속초", "束草"],
  Yeosu: ["yeosu", "여수", "麗水", "丽水"],
  Ulsan: ["ulsan", "울산", "蔚山"],
  Chuncheon: ["chuncheon", "춘천", "春川"],
};

export function findCity(text: string): string | null {
  const lower = text.toLowerCase();
  for (const [canonical, aliases] of Object.entries(CITY_NAMES)) {
    for (const a of aliases) {
      if (a.length <= 2 && /[a-z]/.test(a)) continue; // avoid latin false hits
      if (lower.includes(a)) return canonical;
    }
  }
  return null;
}

/* ------------------------------ small extractors ----------------------------- */

const TRAILING_PUNCT = /[\s?？!！。.、,，]+$/u;
const clean = (s: string | undefined): string => (s ?? "").replace(TRAILING_PUNCT, "").trim();

/** First match group that is non-empty across a list of regexes. */
function firstMatch(text: string, patterns: RegExp[], group = 1): string | null {
  for (const p of patterns) {
    const m = p.exec(text);
    if (m) {
      const g = clean(m[group]);
      if (g) return g;
    }
  }
  return null;
}

/**
 * The place after "in", "near", "at" — up to where the sentence moves on.
 *
 * It used to run to the end: "It's raining in Seoul — where can I go indoors?"
 * was a search in an area called "Seoul — where can I go indoors", and that is
 * what the buttons under the answer said.
 */
export function areaIn(text: string): string | null {
  return firstMatch(text, [
    /\b(?:in|near|around|at)\s+(?!(?:a|an|the)\s+(?:rain|hurry|budget)\b)(.+?)(?=\s*[—–;:,.!?()]|\s+-\s|\s+(?:on|for|with|during|when|if|while|because|and|but|that|which|where|what|how|can|is|are|right|now|please|this|tonight|today|tomorrow)\b|\s*$)/i,
    /(?:^|[\s,.!?])([가-힣A-Za-z0-9 ]{1,20}?)(?:에서|에는|에|근처|주변|역 근처)(?=\s|$)/,
    /([^\s、。,!?！？はがを]{1,16}?)(?:の近く|周辺|辺り|あたり|で(?=[^\s]))/,
    /(?:^|在|[，,。！？\s])([^\s，,。！？在]{1,12}?)(?:附近|周边|周邊)/,
  ]);
}

/** "By bus", "which bus goes to" — the way they asked to travel, and the sentence without it. */
export function travelMode(text: string): { mode?: "bus" | "subway"; text: string } {
  if (/\d+\s*(?:번|路|番)|\bbus\s*#?\d/i.test(text)) return { text };
  const BY_BUS =
    /\s*\b(?:by|on|using|with|take|taking|via)\s+(?:a\s+|the\s+)?bus(?:es)?\b|\s*버스(?:로|를?\s*타고|편으로)|バスで|(?:坐|搭|乘)(?:公交车?|公車|巴士)/i;
  const BY_RAIL =
    /\s*\b(?:by|on|using|with|take|taking|via)\s+(?:a\s+|the\s+)?(?:subway|metro)\b|\s*(?:지하철|전철)(?:로|을?\s*타고)|(?:地下鉄|電車)で|(?:坐|搭|乘)(?:地铁|地鐵|捷運)/i;
  if (BY_BUS.test(text)) return { mode: "bus", text: text.replace(BY_BUS, " ").replace(/\s{2,}/g, " ").trim() };
  if (BY_RAIL.test(text)) return { mode: "subway", text: text.replace(BY_RAIL, " ").replace(/\s{2,}/g, " ").trim() };
  // "Which bus goes to Itaewon?" is the same question put the other way round.
  const which =
    /^(?:which|what)\s+bus(?:es)?\s+(?:goes?|runs?|do\s+i\s+take|should\s+i\s+take|can\s+i\s+take|to\s+take)\s*/i.exec(text) ??
    /^(?:is|are)\s+there\s+(?:a|any)?\s*(?:direct\s+)?bus(?:es)?\s+(?=to\b|from\b)/i.exec(text);
  if (which) return { mode: "bus", text: `how do I get ${text.slice(which[0].length)}` };
  const ko = /^(.+?)\s*가는\s*버스/.exec(text);
  if (ko) return { mode: "bus", text: `${ko[1]} 가는 길` };
  const ja = /^(.+?)(?:行きの|に行く|へ行く)バス/.exec(text);
  if (ja) return { mode: "bus", text: `${ja[1]}への行き方` };
  const zh = /(?:去|到)(.+?)(?:的(?:公交|公車|巴士)|(?:坐|搭)?(?:几路|幾路|什么|什麼)(?:公交|公車|巴士|车|車))/.exec(text);
  if (zh) return { mode: "bus", text: `怎么去${zh[1]}` };
  return { text };
}

/** from → to extraction across the 4 languages. */
export function extractFromTo(text: string): { from?: string; to?: string } | null {
  let m =
    /from\s+(.+?)\s+to\s+(.+?)(?:\?|$)/i.exec(text) ??
    /(?:how (?:do|can) i get|how to get|best way|way)\s+to\s+(.+?)\s+from\s+(.+?)(?:\?|$)/i.exec(text);
  if (m) {
    // second pattern is to..from — swap
    const swapped = /how|way/i.test(m[0]) && /\sto\s.+\sfrom\s/i.test(m[0]);
    return swapped ? { from: clean(m[2]), to: clean(m[1]) } : { from: clean(m[1]), to: clean(m[2]) };
  }
  // "Gangnam to Everland", "Busan Station to Haedong Yonggungsa by subway" — two
  // names and a "to", nothing else. With no model to read it, this was answered
  // with the welcome message.
  m = /^\s*(?:welcome|go|going|how|what|want|need|back|up|next|close|near|thanks|thank|hello|hi|nice|similar|due|compared|listen|talk|say|nice)\b/i.test(text)
    ? null
    : /^\s*([A-Z0-9][\w'.-]*(?:\s+[A-Z0-9][\w'.()-]*){0,4})\s+to\s+([A-Z0-9][\w'.-]*(?:\s+[A-Za-z0-9][\w'.()-]*){0,5}?)(?:\s+by\s+(?:subway|metro|bus|train|taxi|car|foot))?\s*[?.!]?\s*$/.exec(
        text,
      );
  if (m) return { from: clean(m[1]), to: clean(m[2]) };
  m = /(.+?)(?:에서|서부터|부터)\s*(.+?)(?:까지|으로|로)?\s*(?:가는|갈|어떻게|경로|길|가)/.exec(text);
  if (m) return { from: clean(m[1]), to: clean(m[2]) };
  m = /(.+?)から(.+?)(?:まで|へ|に)/.exec(text);
  if (m) return { from: clean(m[1]), to: clean(m[2]) };
  m = /从(.+?)到(.+?)(?:怎么|要|的|$)/.exec(text);
  if (m) return { from: clean(m[1]), to: clean(m[2]) };
  // one-sided: "how do I get to X?" / "X 가는 법" / "X까지 가는" / "X への行き方" / "怎么去X"
  const to = firstMatch(text, [
    /(?:how (?:do|can) i get|how to get|best way|fastest way|way|directions?|route)\s+to\s+(.+?)(?:\?|$)/i,
    /(.+?)(?:까지|로|으로)?\s*가는\s*(?:법|길|방법)/,
    // "뱅뱅사거리 어떻게 가요?" — the commonest way to ask, and the rule router
    // only knew "가는 법". A leading 여기서 ("from here") is where they are, not
    // part of where they are going, so it is consumed before the capture.
    /^(?:(?:지금\s*)?(?:여기|거기)(?:에)?서\s*)?(.+?)(?:까지|에|로|으로)?\s*어떻게\s*가/,
    /(.+?)(?:へ|に)の?行き方/,
    /怎么去(.+?)(?:\?|？|$)/,
    /(.+?)怎么去/,
  ]);
  if (to) return { to };
  return null;
}

/* --------------------------------- intents ---------------------------------- */

type Rule = (text: string, lang: Lang) => RouteHit | null;

const reBusWord = /\b(?:bus(?:es)?)\b|버스|バス|公交|公車|巴士/i;
const reBusNumber =
  /(?:bus|버스|バス|公交|公車|巴士)\s*#?\s*(\d{1,4}(?:-\d+)?[a-zA-Z]?)|#?\b(\d{1,4}(?:-\d+)?)\s*(?:번(?:\s*버스)?|番(?:バス)?|路|号线?公交)/iu;

/** Words that ask when, not where. */
const NOT_A_STOP = /^(?:언제\S*|몇\s*시\S*|몇\s*분\S*|지금|다음|오늘|여기|저기|거기|이|그|when|what time|next|now|here|there|it|me|いつ|何時|何分|次|今|ここ|什么时候|什麼時候|几点|幾點|多久|下一班|现在|現在|这里|這裡)$/i;

/**
 * The stop named in a question about a numbered bus.
 *
 * "강남역에서 146번 버스 언제 와?" was read as the bus at a stop called 언제, and
 * the same question in Japanese and Chinese lost the station: each pattern
 * looked after the number, and people say where they are standing first.
 */
export function busStopIn(text: string): string | undefined {
  const t = text.replace(/[?？!！。.]+\s*$/u, "").trim();
  const N = "(?:#?\\d{1,4}(?:-\\d+)?|[Nn]\\d{1,3})";
  const tries = [
    /\b(?:at|near|to|from|reach(?:es)?|stop(?:s|ping)? at)\s+(?!the\s+(?:next|bus)\b)(?:the\s+)?(.+?)(?:\s+(?:bus\s+)?stop)?(?=\s+(?:right|now|today|tonight|please|in\s+Seoul|when)\b|\s*[?.!,]|\s*$)/i,
    new RegExp(`^(?:지금\\s*)?(.+?)(?:에서|에|으로|로)?\\s*(?:서울\\s*)?${N}\\s*번?\\s*(?:버스)?`, "u"),
    new RegExp(`${N}\\s*번?\\s*(?:버스)?(?:가|는|은|이)?\\s*(.+?)(?:에|까지|으로|로)?\\s*(?:도착|언제|몇\\s*(?:분|시)|와|옴|오나|온)`, "u"),
    /([^\s、。]+?(?:駅|バス停|停留所))(?:で|に|の|へ|から|まで)?/u,
    new RegExp(`^(.+?)(?:で|に|の)\\s*${N}\\s*番`, "u"),
    /(?:在|到|从|從)?([^\s，,。]+?(?:站|公交站))(?:的)?/u,
    new RegExp(`^(?:在)?(.+?)的?\\s*${N}\\s*路`, "u"),
    /(.+?)\s*정류장/u,
  ];
  for (const re of tries) {
    const got = clean(re.exec(t)?.[1])
      .replace(new RegExp(`^.*${N}\\s*(?:번|番|路|号|號)?\\s*(?:버스|バス|公交车?|公車|巴士|bus)?(?:가|는|은|이|は|が)?\\s*(?:什么时候|什麼時候|几点|幾點|多久|いつ|何時に?)?\\s*(?:到|来|來|に|へ)?`, "iu"), "")
      .replace(/^(?:在|到|从|從)/u, "")
      .replace(/(?:에서|에|で|に|の|的)$/u, "")
      .trim();
    if (got && got.length <= 40 && !NOT_A_STOP.test(got) && !reBusWord.test(got) && !/^\d+$/.test(got)) return got;
  }
  return undefined;
}

const ruleBus: Rule = (text) => {
  if (!reBusWord.test(text) && !/\d+\s*번/.test(text)) return null;
  const m = reBusNumber.exec(text);
  const busNumber = m ? (m[1] ?? m[2]) : null;
  if (!busNumber) return null; // "bus" without a route number → let other rules / search handle
  const city = findCity(text) ?? "Seoul";
  const found = busStopIn(text);
  // A city is where the bus runs, not where they are waiting.
  const stop = found && findCity(found) && !/역|駅|站|station|terminal|터미널|airport|공항/i.test(found) ? undefined : found;
  const args: Record<string, unknown> = { busNumber, city };
  if (stop) args.dropOffStop = stop;
  return { tool: "trackBusArrival", args };
};

const reSubway = /subway|metro|\btrain\b|지하철|전철|호선|막차|첫차|地下鉄|終電|地铁|末班车|전동차|\bline\s*\d|환승/i;

const ruleSubway: Rule = (text) => {
  if (!reSubway.test(text)) return null;
  // "Myeongdong to Gyeongbokgung by subway" is a journey that names its mode, not
  // a question about the next train — it was sent to the phone's station board.
  const journey = extractFromTo(text);
  if (journey?.from && journey?.to && !/\b(?:next|last|first)\s+(?:train|subway|metro)|다음\s*열차|막차|次の電車|下一班/i.test(text)) {
    return null;
  }
  // "How do I get to Itaewon by subway?" names where they are going, not where
  // they are waiting.
  if (journey?.to && reRouteWord.test(text)) return null;
  const args: Record<string, unknown> = {};
  const line = firstMatch(text, [/\bline\s*([0-9]+|[a-z가-힣]+)\b/i, /([0-9]+|[가-힣]+)\s*호선/, /([0-9]+)号线/]);
  if (line) args.line = line;
  const pair = extractFromTo(text);
  if (pair?.from) args.station = pair.from;
  if (pair?.to) args.to = pair.to;
  if (!args.station) {
    const st = firstMatch(text, [
      // Stops before "toward Jamsil": the station was read as "Gangnam station toward Jamsil".
      /\b(?:at|from|near)\s+(.+?)(?:\s+station)?(?=\s+(?:toward|towards|to|for|going)\b|\s*\?|\s*$)/i,
      /(.+?)\s*역(?:에서|의|은|는)?\s/,
      /(.+?)역/,
      /(.+?)駅/,
      /(.+?)站/,
    ]);
    if (st && !reSubway.test(st)) args.station = st;
  }
  const toward = firstMatch(text, [/\btowards?\s+(.+?)(?:\s+station)?\s*(?:\?|$)/i]);
  if (toward && !args.to) args.to = toward;
  return { tool: "trackSubwayArrival", args };
};

const reRouteWord =
  /how (?:do|can) i get|how to get|get to|get there|way to|directions?|route|itinerary from|가는 법|가는 길|어떻게 가|거기 어떻게|경로|길찾기|行き方|どうやって行|どう行|まで行|乗り換え|怎[么麼](?:去|走)|如何前往|怎[么麼]到|路线|路線/i;

const ruleRoute: Rule = (raw) => {
  const { mode, text } = travelMode(raw);
  // "How do I get a taxi / a SIM / my refund" is getting hold of something, not
  // going somewhere: the taxi button came back as "Where are you starting from?".
  if (/\bget (?:a|an|my|the|some)\s+(?:taxi|cab|sim|e-?sim|card|refund|tax refund|ticket|visa|phone|number|wi-?fi|receipt|table)\b/i.test(text)) {
    return null;
  }
  // "How much is a taxi from Gimpo to Gangnam?" asks the fare, and was answered
  // with the subway. The payment card knows how taxis charge; a route does not.
  if ((/\b(?:taxi|cab)\b/i.test(text) && /how much|cost|fare|price|expensive/i.test(text)) || /택시비|택시\s*요금|タクシー代|タクシー料金|出租车费|打车.*多少/.test(text)) {
    return { tool: "explainPayment", args: { situation: `taxi fare: ${text.slice(0, 160)}` } };
  }
  const pair = extractFromTo(text);
  // "How do I get there?" / "そこまでどうやって行きますか" — the destination is in the
  // conversation, not in the sentence. Route anyway and let the slots fill it in;
  // asking "which place?" when the previous card named one reads as amnesia.
  if (!pair) return reRouteWord.test(text) ? { tool: "getTransitRoute", args: mode ? { mode } : {} } : null;
  if (!reRouteWord.test(text) && !(pair.from && pair.to)) return null;
  const args: Record<string, unknown> = {};
  if (pair.from) args.from = pair.from;
  if (pair.to) args.to = pair.to;
  if (mode) args.mode = mode;
  return { tool: "getTransitRoute", args };
};

const reWeather = /weather|what (?:should|do|can) i wear|뭘\s*입|뭐\s*입|何を着|穿什么|air quality|fine ?dust|pm2\.?5|rain(?:ing|y)?|umbrella|typhoon|heat ?wave|forecast|날씨|미세먼지|비\s*(?:와|오|올)|우산|폭염|한파|태풍|天気|雨|空気|天气|下雨|空气|雾霾|气温/i;

const ruleWeather: Rule = (text) => {
  if (!reWeather.test(text)) return null;
  // "Indoor places for a rainy day" and "rainy day itinerary" want somewhere to
  // go, not the forecast — both came back as a weather card.
  if (
    /indoor|rainy|raining|\brain\b|실내|비\s*(?:올|오|와)|우천|屋内|雨の日|雨天|室内|下雨/i.test(text) &&
    /place|spot|where|\bgo\b|itinerar|plan|date|visit|course|실내|데이트|코스|갈\s*만한|어디|スポット|屋内|どこ|室内|去哪|景点|行程/i.test(text) &&
    !/weather|forecast|날씨|天気|天气/i.test(text)
  ) {
    return null;
  }
  const args: Record<string, unknown> = {};
  const city = findCity(text);
  if (city) args.city = city;
  return { tool: "getWeatherAndAir", args };
};

const reNowOpen =
  /is\s+(.+?)\s+(?:open|closed|crowded|worth going)|open (?:now|today|right now)|opening hours|business hours|(.+?)\s*(?:지금|오늘)\s*(?:영업|문\s*열|열|여|가도|갈 만|붐비)|営業(?:中|時間)|今.*開いて|现在开(?:门|着)|营业时间|(?:지금|오늘)\s*(?:열|영업)/i;

const ruleNowInfo: Rule = (text, lang) => {
  const m = reNowOpen.exec(text);
  if (!m) return null;
  let place = clean(m[1] ?? m[2]);
  if (!place) {
    place =
      firstMatch(text, [
        /(?:opening|business) hours (?:of|for|at)\s+(.+?)(?:\?|$)/i,
        /(.+?)(?:의)?\s*(?:영업\s*시간|영업시간)/,
        /(.+?)の営業時間/,
        /(.+?)(?:的)?营业时间/,
        /(.+?)(?:은|는|이|가)\s*(?:지금|오늘)/,
        /(.+?)は今/,
        /(.+?)现在/,
      ]) ?? "";
  }
  if (!place) return null;
  return { tool: "getNowInfo", args: { place, language: lang } };
};

const reMenu =
  /menu|vegetarian|vegan|halal|allerg|gluten|what(?:'s| is) (?:in )?(this|that)? ?dish|메뉴|채식|비건|할랄|알레르기|알러지|글루텐|먹어도 되|재료|들어가|ベジタリアン|ヴィーガン|ハラール?|アレルギー|メニュー|素食|清真|过敏|菜单|成分/i;

const ALLERGEN_WORDS: Record<string, string[]> = {
  peanut: ["peanut", "땅콩", "ピーナッツ", "花生"],
  shellfish: ["shellfish", "shrimp", "crab", "조개", "새우", "게", "甲殻類", "エビ", "贝", "虾"],
  gluten: ["gluten", "wheat", "글루텐", "밀가루", "グルテン", "麸质", "小麦"],
  egg: ["egg", "계란", "달걀", "卵", "鸡蛋"],
  dairy: ["dairy", "milk", "cheese", "유제품", "우유", "乳", "牛奶", "奶"],
  nuts: ["nut", "견과", "ナッツ", "坚果"],
  pork: ["pork", "돼지", "豚", "猪肉"],
  fish: ["fish", "생선", "魚", "鱼"],
};

/** "What is budae jjigae?", "떡볶이 매워?" — a question about a dish we know by name. */
const ASKS_ABOUT_DISH =
  /what(?:'s| is| are| does)|taste|spicy\?|뭐야|무슨\s*음식|어떤\s*맛|맵(?:나|니|냐|지|습)|매워|매운|매울|とは|って何|何ですか|辛い|是什么|什么是|辣吗|好吃吗/i;

const ruleMenu: Rule = (text) => {
  if (!reMenu.test(text) && !(ASKS_ABOUT_DISH.test(text) && mentionsKnownDish(text))) return null;
  const quoted = firstMatch(text, [/["'“”‘’「」『』](.+?)["'“”‘’「」『』]/u]);
  const menuText = quoted ?? text;
  const allergyConcerns = Object.entries(ALLERGEN_WORDS)
    .filter(([, words]) => words.some((w) => text.toLowerCase().includes(w)))
    .map(([canon]) => canon);
  const args: Record<string, unknown> = { menuText };
  if (allergyConcerns.length) args.allergyConcerns = allergyConcerns;
  return { tool: "translateMenuContext", args };
};

const rePayment =
  // Train tickets first: "Can I book KTX tickets online?" was answered with a
  // guide to booking restaurant tables.
  /\bktx\b|\bsrt\b|korail|train tickets?|기차표|승차권|card (?:was |got )?(?:declined|rejected|refused)|declined|t-?money|payment|pay(?:ing)? (?:with|by|for)|cash only|foreign card|credit card|카드.*(?:거절|안 ?되|안 ?돼|막혀)|결제|티머니|현금|계산|支払い?|決済|カード.*(?:使え|拒否)|刷卡|(?:卡.{0,4}|刷)(?:不了|不能用|被拒)|支付|付款|银联|信用卡/i;

const ruleAtmSpecific = /\batm\b|현금인출|현금 인출|출금|ATM|お金.*おろ|取钱|取款/i;

const rulePayment: Rule = (text, lang) => {
  if (!rePayment.test(text)) return null;
  if (ruleAtmSpecific.test(text)) return null; // ATM 위치 니즈는 store 룰로
  const args: Record<string, unknown> = { situation: text };
  const card = firstMatch(text, [/\b(visa|master(?:card)?|amex|american express|unionpay|jcb|discover)\b/i]);
  if (card) args.cardType = card;
  void lang;
  return { tool: "explainPayment", args };
};

const KOREAN_SERVICE_KEYWORDS: [RegExp, string][] = [
  [/taxi|kakao\s*t|택시|タクシー|出租车|打车/i, "taxi app"],
  [/deliver|배달|출前|出前|デリバリー|外卖/i, "food delivery"],
  [/reservation|reserve|booking|book a|예약|予約|预约|订位/i, "restaurant reservation"],
  [/sign\s?-?up|register|verification|본인인증|인증|가입|認証|登録|实名|注册/i, "sign-up / identity verification"],
  [/e?-?sim|유심|심카드|シム|Sim卡|电话卡/i, "eSIM / SIM card"],
  [/tax refund|세금 환급|택스 리펀|免税|税金還付|退税/i, "tax refund"],
  [/k-?eta|arrival card|입국 (?:카드|신고)|入国|入境卡/i, "K-ETA / arrival card"],
  [/emergency|hospital|pharmacy emergency|응급|병원|救急|急诊|医院/i, "medical emergency"],
  [/kiosk|키오스크|券売機|自助点餐|自助机/i, "kiosk"],
  [/ticket(?:ing)?|콘서트 티켓|티켓팅|チケット|抢票|购票/i, "ticketing"],
  [/bank|remit|transfer money|송금|은행 계좌|口座|汇款|银行/i, "banking / remittance"],
];

const ruleKoreanService: Rule = (text) => {
  for (const [re, service] of KOREAN_SERVICE_KEYWORDS) {
    if (re.test(text)) return { tool: "explainKoreanService", args: { service, detail: text } };
  }
  return null;
};

const STORE_NEEDS: [RegExp, string][] = [
  [/currency exchange|exchange (?:money|rate)|money change|환전|両替|换钱|换汇/i, "currencyExchange"],
  [/\batm\b|cash machine|withdraw|현금인출|출금|ATM|お金をおろ|取款|取钱/i, "atm"],
  [/pharmac|drug ?store|약국|薬局|药店|药房/i, "pharmacy"],
  [/convenience|편의점|コンビニ|便利店/i, "convenience"],
  [/tourist (?:info|information)|관광안내|観光案内|游客中心|旅游咨询/i, "touristInfo"],
  [/foreign card (?:dining|restaurant)|해외카드.*(?:식당|되는)/i, "foreignCardDining"],
  // The practical problems of a trip: where to put the bags, wash the clothes,
  // pray, and post the shopping home.
  [
    /luggage|left ?luggage|coin ?locker|store my bag|leave my bag|drop my bag|짐 ?(?:보관|맡)|물품보관|荷物.{0,4}(?:預|置)|コインロッカー|行李.{0,4}(?:寄存|存放)/i,
    "luggage",
  ],
  [/laundr|laundromat|wash(?:ing)? (?:my )?clothes|빨래|세탁|コインランドリー|洗濯|洗衣/i, "laundry"],
  [/prayer ?room|mosque|masjid|muslim|halal|기도실|모스크|이슬람|할랄|礼拝|モスク|ハラル|祈祷室|清真/i, "prayer"],
  [
    /post ?office|\bems\b|ship .{0,24}(?:home|overseas|abroad)|send .{0,24}(?:home|overseas|abroad)|send (?:a )?(?:parcel|package|box)|우체국|택배|소포|郵便局|邮局|寄回/i,
    "post",
  ],
];

const ruleStore: Rule = (text) => {
  for (const [re, need] of STORE_NEEDS) {
    if (re.test(text)) {
      const args: Record<string, unknown> = { need };
      const area = areaIn(text);
      if (area) args.area = area;
      return { tool: "findForeignerFriendlyStore", args };
    }
  }
  return null;
};

const reCourse =
  /itinerar|course|trip plan|plan (?:my|a|the)?\s*(?:\d+[- ]?days?\s+|one[- ]day\s+|weekend\s+)?(?:trip|day|itinerary)|day plan|schedule for|\b(?:one|two|three|[123])[- ]?days? in\b|\bin (?:one|a|1) day\b|day trip|(?:여행)?\s*코스|일정\s*(?:짜|추천|만들)|당일치기|1박\s*2일|2박\s*3일|旅程|プラン|コース(?:を|推薦)?|日帰り観光|1日観光|[1-3一二三两]日游|行程|路线规划/i;

const DURATION_WORDS: [RegExp, string][] = [
  [/half[- ]?day|반나절|半日|半天/i, "half-day"],
  [/\b1[- ]?day|one[- ]?day|하루|당일|1日|一日|一天|日帰り/i, "1-day"],
  [/\b2[- ]?days?|two[- ]?days?|1박\s*2일|이틀|2日間?|两天|二日/i, "2-day"],
  [/\b3[- ]?days?|three[- ]?days?|2박\s*3일|사흘|3日間?|三天|三日/i, "3-day"],
];

const PERSONA_WORDS: [RegExp, string][] = [
  [/couple|커플|연인|カップル|情侣/i, "couple"],
  [/famil|가족|아이|kids?|家族|子連れ|家庭|亲子/i, "family"],
  [/k-?pop|케이팝|アイドル|追星/i, "K-pop fan"],
  [/food(?:ie)?|맛집|먹방|グルメ|美食/i, "foodie"],
  [/histor|역사|歴史|历史/i, "history lover"],
  [/20s woman|20대 여성|20代女性/i, "20s woman"],
  [/solo|혼자|나홀로|一人|独自/i, "solo"],
  [/first[- ]?tim|처음|初めて|第一次/i, "first-timer"],
];

const ruleCourse: Rule = (text) => {
  if (!reCourse.test(text)) return null;
  const args: Record<string, unknown> = {};
  for (const [re, v] of DURATION_WORDS) if (re.test(text)) { args.duration = v; break; }
  const personas = PERSONA_WORDS.filter(([re]) => re.test(text)).map(([, v]) => v);
  if (personas.length) args.persona = personas.join(", ");
  const city = findCity(text);
  if (city) args.location = city;
  return { tool: "recommendTripCourse", args };
};

const reJejuInfo = /jeju|제주|済州|济州|濟州/i;

const ruleJeju: Rule = (text) => {
  if (!reJejuInfo.test(text)) return null;
  const category = firstMatch(text, [
    /(beach|hike|hiking|oreum|waterfall|museum|cafe|food|restaurant|attraction|festival|market)/i,
    /(해변|바다|오름|한라산|폭포|박물관|카페|맛집|음식|관광지|축제|시장)/,
    /(ビーチ|海|カフェ|グルメ|観光|祭り)/,
    /(海滩|咖啡|美食|景点|节日)/,
  ]);
  const args: Record<string, unknown> = {};
  if (category) args.category = category;
  return { tool: "getJejuInfo", args };
};

const reAreaGuide =
  /(?:tell me about|about|what to do (?:in|around)|things to do (?:in|around)|guide (?:to|for)|explore)\s+(.+?)(?:\?|$)|(.+?)\s*(?:동네|지역)?\s*(?:가이드|어때|뭐 ?하|볼거리|놀거리)|(.+?)(?:はどんな(?:場所|所)|で何が|ガイド)|(.+?)(?:怎么样|攻略|有什么好)/i;

const AREA_INTERESTS: [RegExp, string][] = [
  [/food|eat|restaurant|맛집|먹|グルメ|美食/i, "food"],
  [/night|bar|club|술|밤|ナイト|夜生活|酒吧/i, "nightlife"],
  [/shop|쇼핑|買い物|购物/i, "shopping"],
  [/cafe|카페|カフェ|咖啡/i, "cafe"],
  [/culture|museum|문화|박물관|文化|博物館/i, "culture"],
];

const ruleAreaGuide: Rule = (text) => {
  const m = reAreaGuide.exec(text);
  if (!m) return null;
  const area = clean(m[1] ?? m[2] ?? m[3] ?? m[4]);
  if (!area || area.length > 40) return null;
  const args: Record<string, unknown> = { area };
  for (const [re, v] of AREA_INTERESTS) if (re.test(text)) { args.interest = v; break; }
  return { tool: "getAreaGuide", args };
};

const rePlaceSearch =
  /things to do|what to (?:see|do)|where (?:should|to)\b|what should i (?:see|do|visit)|\bbuy\b|places? to (?:go|visit|see|eat)|\bspots?\b|\bsights?\b|attractions?|가볼\s*만한|볼거리|관광지|실내|데이트|観光|見どころ|スポット|屋内|場所|行ける|好玩|景点|去哪|find|where (?:can|do|is|are)|what'?s near|nearby|recommend|suggest|looking for|any good|best|cafe|coffee|restaurant|food|eat|bar|museum|palace|park|market|shopping|hotel|맛집|카페|식당|추천|어디|찾|박물관|궁|시장|쇼핑|먹을|먹으면|먹을까|음식|밥집|맛있|근처|주변|カフェ|レストラン|おすすめ|どこ|美術館|食べ|グルメ|近く|咖啡|餐厅|推荐|哪里|博物馆|好吃|吃什么|附近/i;

const rulePlaceSearch: Rule = (text, lang) => {
  if (!rePlaceSearch.test(text)) return null;
  const args: Record<string, unknown> = { query: text, language: lang };
  const area = areaIn(text);
  if (area) args.area = area;
  return { tool: "searchPlaceForeigner", args };
};

/**
 * Intents the LLM was observed to misroute in QA, where the wrong answer is
 * actively harmful: "when is the last train" came back as *next* arrivals (once
 * listing trains that had already departed), and a lost passport or stolen
 * wallet came back as a list of emergency rooms. These are decided before the
 * model gets a say.
 */
const LAST_TRAIN =
  /last\s*(?:train|subway|metro)|final\s*(?:train|subway|metro)|(?:subway|metro|trains?)\s+(?:stop|close|finish|end)\s*(?:running)?|what time (?:does|do) the (?:subway|metro|trains?)|막차|끝차|終電|最終電車|末班车|末班車/i;
const LOST_STOLEN =
  /(?:lost|stole|stolen|theft|pickpocket)\b|left (?:my|it|the) [a-z]+ (?:on|in)\b|분실|잃어버|도난|소매치기|置き忘|なくし|盗まれ|丢了|丢失|被偷/i;

// Any medical need — not just the life-threatening wording the banner catches.
// QA found 'chest pain and dizzy', 'sharp abdominal pain and a fever', 'I think
// I broke my ankle' and 'high fever' all answered with a menu of ATMs and
// currency exchange, with no emergency number anywhere.
const MEDICAL_NEED =
  /(?:chest|stomach|abdomen|abdominal|head|back|tooth)\s*(?:pain|ache|hurts?)|(?:pain|hurts?|hurting|injur|broke(?:n)?\s+(?:my|his|her|a)|sprain|fracture|bleed|fever|vomit|nausea|dizzy|faint|allergic reaction|asthma|infection)|(?:see|need|find)\s+(?:a\s+)?(?:doctor|hospital|emergency room|\ber\b|clinic|dentist)|not breathing|can\'?t breathe|trouble breathing|unconscious|unresponsive|collapsed|seizure|choking|ambulance|응급|아파요|아픈데|아프고|다쳤|열이\s*나|숨(?:이|을)?\s*(?:안|못)|토하|어지러|골절|출혈|痛い|熱が|怪我|救急|病院|疼|发烧|受伤|急诊|医院/i;

// A personal-safety threat needs the POLICE first, not an ambulance.
const SAFETY_THREAT =
  /(?:following me|followed me|threaten|attack|assault|harass|mugg|robbed|unsafe|in danger|help me)\b|쫓아와|따라와|위협|폭행|성추행|위험해|살려|追いかけ|襲われ|跟踪我|抢劫|被打/i;

// Words that name a body part or a symptom — never a neighbourhood.
const BODY_OR_SYMPTOM =
  /\b(?:my|his|her|the|a|an)\b|abdomen|abdominal|chest|stomach|head|back|leg|arm|ankle|knee|throat|tooth|eye|ear|pain|fever|blood|breath|side|body|가슴|배|머리|다리|팔|목|이빨/i;

/** Rain, and somewhere to go: a list of places, not a forecast and not a day plan. */
const RAIN_OR_INDOOR = /indoor|rainy|raining|\brain\b|실내|비\s*(?:올|오|와)|우천|屋内|室内|雨の日|雨が降|雨天|下雨/i;
const SOMEWHERE = /place|spot|where|\bgo\b|visit|갈\s*만한|갈\s*곳|어디|곳|スポット|どこ|場所|行ける|地方|去哪|哪里|景点|好玩/i;
const NOT_A_LIST = /weather|forecast|umbrella|wear|itinerar|\bplan\b|course|\bday trip|날씨|우산|코스|일정|天気|傘|コース|天气|雨伞|行程/i;

/**
 * The tool a model meant when it misspells one. "placePlaceForeigner" is place
 * search, and dropping it answered a question about rain with a greeting.
 */
export function nearestTool(name: string, tools: string[]): string | undefined {
  const plain = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, "");
  const said = plain(name);
  const shared = (a: string, b: string): number => {
    let n = 0;
    while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
    return n;
  };
  const best = tools.map((k) => ({ k, same: plain(k) === said ? 99 : shared(plain(k), said) })).sort((a, b) => b.same - a.same)[0];
  return best && best.same >= 9 ? best.k : undefined;
}

export function criticalRoute(text: string): RouteHit | null {
  // The rules are written in Simplified; 室內 is 室内.
  const t = isTraditionalChinese(text ?? "") ? toSimplified(text) : (text ?? "");
  // Tipping is one fact, and a model asked in Japanese answered it with nothing.
  if (/\btip(?:s|ping)?\b(?! (?:for|on|about))|팁\s*(?:을|은|문화|줘|주|얼마|내)|チップ(?:は|を|が|の|文化)|小[费費]/i.test(t) && !/tips? (?:for|on|about)|travel tips?|여행\s*팁|꿀팁/i.test(t)) {
    return { tool: "explainPayment", args: { situation: t.slice(0, 160) } };
  }
  // A card that will not go through is a payment question in every language.
  if (/(?:卡|刷卡).{0,5}(?:刷不了|用不了|不能用|被拒|刷不出来)|カード.{0,8}(?:使えな|使えませ|拒否|通らな|通りませ)|카드.{0,8}(?:안\s?돼|안\s?되|안\s?먹|거절|막혔)|\bcard\b.{0,20}(?:declined|rejected|refused|not work|doesn'?t work|won'?t work)/i.test(t)) {
    return { tool: "explainPayment", args: { situation: t.slice(0, 160) } };
  }
  if (RAIN_OR_INDOOR.test(t) && SOMEWHERE.test(t) && !NOT_A_LIST.test(t)) {
    const area = areaIn(t) ?? findCity(t);
    return { tool: "searchPlaceForeigner", args: { query: t, language: detectLang(t) ?? "en", ...(area ? { area } : {}) } };
  }
  // "How much is a taxi from ICN to Hongdae?" is a fare question — decided before
  // the model, which otherwise answers it with a subway route. The payment card
  // has the metered-fare guidance and the airport ballpark.
  if ((/\b(?:taxi|cab)\b/i.test(t) && /how much|cost|fare|price|expensive/i.test(t)) || /택시비|택시\s*요금|タクシー(?:代|料金)|出租车费|打车.*多少/.test(t)) {
    return { tool: "explainPayment", args: { situation: `taxi fare: ${t.slice(0, 160)}` } };
  }
  // "How do I get around Busan?" is a transport question about a city; the place
  // rules read the city name and answered with a neighbourhood guide instead.
  if (asksHowToGetAround(t)) {
    return { tool: "explainKoreanService", args: { service: t.slice(0, 200) } };
  }
  // Manners and accessible travel: both used to be refused outright or answered
  // with a request for a departure station.
  if (asksAboutAccess(t) || asksAboutEtiquette(t)) {
    return { tool: "explainKoreanService", args: { service: t.slice(0, 200) } };
  }
  // "Is now a good time to visit?" is a season question; the weather rule below
  // answered it by asking which city they meant.
  // Dated events come from the tourism board's festival service, which the
  // keyword search cannot reach — route them before the season card claims them.
  // The practical problems of a trip. The model reliably sends these somewhere
  // else — "where can I pray as a Muslim" came back as an art museum, and "how do
  // I ship a box home" as a generic app-blocker card — and the rules already know
  // the answer, so they are decided here.
  const practical = STORE_NEEDS.find(
    ([re, need]) => (need === "luggage" || need === "laundry" || need === "prayer" || need === "post") && re.test(t),
  );
  if (practical) {
    const args: Record<string, unknown> = { need: practical[1] };
    const where = areaIn(t);
    if (where) args.area = where;
    return { tool: "findForeignerFriendlyStore", args };
  }
  // A mall question means the big complexes, not whatever shop matched the word.
  if (asksAboutMalls(t)) {
    return { tool: "searchPlaceForeigner", args: { query: t.slice(0, 120) } };
  }
  if (asksAboutEvents(t)) {
    const area = findCity(t) ?? areaIn(t);
    return { tool: "searchPlaceForeigner", args: { query: t.slice(0, 120), ...(area ? { area } : {}) } };
  }
  if (asksAboutSeason(t)) {
    return { tool: "getWeatherAndAir", args: { when: t.slice(0, 200) } };
  }
  // Entry rules and "can you book me…" were being answered by the model with a
  // polite deflection, when both have a card that says what actually works.
  // "visa" is guarded against the card brand — "my Visa was declined" is payment.
  if (
    (/\bvisas?\b(?!\s*(?:card|was|is|got|declin))|k-?eta|arrival card|q-?code|immigration|입국|비자|ビザ|入国|签证|簽證|入境/i.test(
      t,
    ) &&
      !/declin|reject|card|결제|payment/i.test(t)) ||
    /\bbook (?:me|us|a)\b|make a (?:booking|reservation)|reserve (?:me|us|a)/i.test(t)
  ) {
    return { tool: "explainKoreanService", args: { service: t.slice(0, 200) } };
  }
  if (LAST_TRAIN.test(t)) {
    const station = firstMatch(t, [
      // "\b": the "at" inside "What time…" is not a station — it made the title
      // "Last train from time is the last train from Hongdae to Jamsil tonight".
      /\b(?:from|at)\s+(.+?)(?:\s+station)?(?=\s+(?:to|toward|towards|tonight|today|now)\b|\s*\?|\s*$)/i,
      /(.+?)\s*역(?:에서|의|은|는)?/,
    ]);
    return { tool: "trackSubwayArrival", args: { station: station ?? "", to: "last train" } };
  }
  if (LOST_STOLEN.test(t)) {
    return { tool: "explainKoreanService", args: { service: t.slice(0, 200) } };
  }
  // Medical need or a safety threat → the emergency card, which leads with the
  // hotlines. Checked after lost-property so "I lost my wallet" is not medical.
  if (MEDICAL_NEED.test(t) || SAFETY_THREAT.test(t)) {
    const raw = firstMatch(t, [/\b(?:in|near|around|at)\s+([A-Za-z가-힣 ]{2,20})/i]);
    // "sharp pain in my lower right abdomen" must not be read as a neighbourhood.
    const area = raw && !BODY_OR_SYMPTOM.test(raw) ? raw : undefined;
    return { tool: "findForeignerFriendlyStore", args: { need: "emergency", ...(area ? { area } : {}) } };
  }
  // "How do I get from Seoul to Busan?" went to the payment guide. Two places we
  // can both put on a map and a way between them is a journey, and needs no model.
  const trip = ruleRoute(t, "en");
  if (trip?.tool === "getTransitRoute" && trip.args.from && trip.args.to && !ABOUT_MONEY.test(t) && !ABOUT_A_TRAIN.test(t)) {
    if ([trip.args.from, trip.args.to].every((p) => resolvePlaceCoord(String(p)) || (String(p).length <= 12 && findCity(String(p))))) return trip;
  }
  return null;
}

export const ABOUT_MONEY = /how much|\bpay|\bcost|\bfare|\bcard\b|결제|요금|얼마|카드|料金|いくら|払|カード|多少[钱錢]|[费費]用|付款|刷卡|(?<!打)卡(?!拉|通)|\btip|팁|チップ|小费/i;
const ABOUT_A_TRAIN = /\b(?:next|last|first)\s+(?:train|subway|metro|bus)|다음\s*(?:열차|지하철)|막차|첫차|次の電車|終電|始発|下一班|末班|首班/i;
/** Ordered rule chain — first hit wins. */
const RULES: Rule[] = [
  ruleBus,
  ruleSubway,
  ruleRoute,
  ruleWeather,
  ruleNowInfo,
  ruleMenu,
  rulePayment,
  ruleKoreanService,
  ruleStore,
  ruleCourse,
  ruleJeju,
  ruleAreaGuide,
  rulePlaceSearch,
];

export function routeText(text: string, lang: Lang): RouteHit | null {
  const trimmed = (isTraditionalChinese(text) ? toSimplified(text) : text).trim();
  if (!trimmed) return null;
  for (const rule of RULES) {
    const hit = rule(trimmed, lang);
    if (hit) return hit;
  }
  return null;
}

/** The stop named in a message that also names a bus number, or nothing. */
export function criticalBus(text: string): string | undefined {
  return reBusNumber.test(text) || /\b\d{1,4}\b/.test(text) ? (ruleBus(text, "en")?.args.dropOffStop as string | undefined) : undefined;
}
