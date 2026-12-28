/**
 * What a short message means after the answer it follows.
 *
 * "No bus?" under a subway route, "I said Yongsan Station", "show me something
 * else": on their own these name nothing, and each came back as the welcome
 * message, or as a bus stop at an apartment block. The service had tried to
 * remember the conversation by reading its own cards back with regular
 * expressions — cards the writing step rewrites.
 *
 * So each answer now says what it was: the tool, the arguments it ran with, the
 * places it named (`Act`). The client keeps that beside the message and sends it
 * back with the conversation, and a follow-up is that act with one thing
 * changed. The client stays the only memory; the server still stores nothing.
 *
 * An act is what the server itself worked out from the traveller's words, so it
 * carries nothing about where they are (D-057). A card the phone drew on its own
 * has no act, and then nothing here applies.
 */

import { findPlaceInText, resolvePlaceCoord } from "../../src/lib/places.js";
import { landmarkNamed } from "../../src/lib/landmarks.js";
import { resolveStationKo } from "../../src/lib/romanize.js";
import { normalizeName } from "../../src/lib/fuzzy.js";
import { findCity, type RouteHit } from "./router.js";

export interface Act {
  tool: string;
  args: Record<string, string>;
  /** Places the answer named, in order. */
  places?: string[];
}

interface Turn {
  role: "user" | "assistant";
  content: string;
  act?: Act;
}

/** Arguments that are bookkeeping, or the transcript over again. */
const NOT_KEPT = new Set(["notes", "alreadyShown", "variant", "language"]);
const LOCATION_KEY = /^(?:lat|lng|lon|latitude|longitude|coords?|position|mapx|mapy)$/i;

export function makeAct(tool: string, args: Record<string, unknown>, places: string[] = []): Act {
  const kept: Record<string, string> = {};
  for (const [k, v] of Object.entries(args)) {
    if (NOT_KEPT.has(k) || LOCATION_KEY.test(k)) continue;
    if ((typeof v === "string" || typeof v === "number") && String(v).trim()) kept[k] = String(v).slice(0, 300);
  }
  return { tool, args: kept, ...(places.length ? { places: places.slice(0, 24) } : {}) };
}

/** The same, from a client: a known tool and short flat values, or nothing. */
export function validAct(raw: unknown, known: (tool: string) => boolean): Act | undefined {
  const a = raw as { tool?: unknown; args?: unknown; places?: unknown } | null | undefined;
  if (!a || typeof a !== "object" || typeof a.tool !== "string" || !known(a.tool)) return undefined;
  const args = a.args && typeof a.args === "object" && !Array.isArray(a.args) ? (a.args as Record<string, unknown>) : {};
  const places = Array.isArray(a.places)
    ? a.places.filter((p): p is string => typeof p === "string").map((p) => p.slice(0, 80))
    : [];
  return makeAct(a.tool, Object.fromEntries(Object.entries(args).slice(0, 12)), places);
}

/** What the last answer was — only the last: an older one is not what "no bus?" is about. */
export function lastAct(history: Turn[]): Act | undefined {
  return [...history].reverse().find((h) => h.role === "assistant")?.act;
}

/* ------------------------------- the readings ------------------------------- */

const BUS = /\bbus(?:es)?\b|버스|バス|公交车?|公車|公车|巴士/gi;
const RAIL = /\b(?:subway|metro|train)s?\b|지하철|전철|地下鉄|電車|地铁|地鐵|捷運/gi;
const ELSE =
  /\b(?:something|anything|somewhere|someplace|anywhere) (?:else|different)\b|\b(?:other|another|different|more|else)\b|다른|또\s*(?:있|없|어디|뭐)|더\s*(?:보여|알려|없|있|추천)|말고|他に|他の|ほか|別の|もっと|别的|別的|其他|其它|还有|還有|换一|換一|再来|再推荐/gi;

/** Words that carry no destination, dish or place — what is left after them decides. */
const FILLER =
  /\b(?:is|are|isn|aren|there|any|no|not|none|a|an|the|by|on|with|via|using|take|taking|go|going|get|can|could|may|i|we|you|me|us|instead|then|what|whats|about|how|or|and|please|direct|option|options|route|routes|way|ways|line|possible|do|does|don|have|has|to|it|that|this|s|t|d|ll|prefer|rather|would|want|like|only|just|but|so|ok|okay|hmm|well|really|show|give|tell|see|find|suggest|suggestion|suggestions|recommend|recommendation|recommendations|try|places?|spots?|ones?|ideas?|things?|something|anything|got|some|else|for|of|in|plan|course|day|itinerary|list)\b|그럼|그러면|혹시|좀|제발|없(?:어요|나요|습니까|을까요?|니|나|어|냐)?|있(?:어요|나요|습니까|을까요?|니|나|어|냐)?|어떻게|가(?:요|나요|는|기|려면|고)?|타(?:고|면|는)?|갈\s*수|돼(?:요)?|되나요|로는|으로는|으로|로|는|은|도|편|거|것|곳|데|코스|추천(?:해)?|보여|알려|해|줘|주세요|줄래|요|へ|に|は|が|を|で|の|も|と|か|ない|ある|あり|ます|ません|ですか|です|行け|行く|行き方|どう|やって|じゃあ|では|なら|見せて|教えて|ください|おすすめ|もの|ところ|場所|コース|那|有|没有|沒有|没|沒|坐|可以|能|不能|呢|吗|嗎|怎么|怎麼|走|去|行|给我|給我|看看|看|推荐|推薦|一下|一个|一個|点|點|的|了|吧|地方|路线|路線/gi;

const leftOver = (text: string, word: RegExp): string =>
  text.replace(word, " ").replace(FILLER, " ").replace(/[^\p{L}\p{N}]+/gu, "");

const has = (re: RegExp, text: string): boolean => new RegExp(re.source, "i").test(text);

/** "I said X", "no, I meant X", "X 말이야", "Xだってば", "我说的是X". */
function corrected(text: string): string | undefined {
  const t = text.trim().replace(/[\s?？!！。.~]+$/u, "");
  const m =
    /^(?:(?:no|nope|sorry|wait|actually|but|well)[,.!\s]+)*(?:i\s+(?:said|meant|mean|asked\s+(?:for|about)|was\s+asking\s+(?:for|about)|wrote|typed)|not\s+.{2,40}?[,.]\s*(?:but\s+)?)\s*(?:to\s+|the\s+)?(.{2,50})$/i.exec(t) ??
    /^(?:아니(?:야|요|에요|거든)?[,.\s]+)?(.{1,30}?)(?:이)?(?:라고(?:요)?|라니까(?:요)?|\s*말이(?:야|에요)|\s*말하는\s*거(?:야|예요)|\s*말한\s*거(?:야|예요))$/u.exec(t) ??
    /^(?:いや|いいえ|違う|違います|ちがう)?[、,\s]*(.{1,30}?)(?:だってば|だって|って言った(?:のに)?|と言いました|と言った|のことです|のことだよ)$/u.exec(t) ??
    /^(?:不是?[,，、\s]*|不对[,，、\s]*)?我(?:说|說|指|问|問)的?是\s*(.{1,30})$/u.exec(t);
  return m?.[1]?.trim() || undefined;
}

/** "What about Busan?", "부산은?", "釜山は？", "釜山呢？" */
function swapped(text: string): string | undefined {
  const t = text.trim();
  const m =
    /^(?:and\s+|ok(?:ay)?[,\s]+)?(?:what|how)\s+about\s+(?:in\s+|to\s+|at\s+)?(.{2,40}?)[\s?.!]*$/i.exec(t) ??
    /^(?:그럼\s*)?(.{1,20}?)(?:은|는)\s*(?:요|어때(?:요)?)?\s*[?？]*$/u.exec(t) ??
    /^(?:じゃあ[、\s]*)?(.{1,20}?)(?:は|だと)\s*(?:どう(?:ですか)?)?\s*[?？]$/u.exec(t) ??
    /^(?:那)?(.{1,20}?)呢\s*[?？]*$/u.exec(t);
  return m?.[1]?.trim() || undefined;
}

/** Only something we can place on the map is a correction we may act on alone. */
function isAPlace(name: string): boolean {
  // The name and nothing else: 明洞への行き方 has a place in it and is not one.
  if (has(WAY, name) || has(OPEN, name)) return false;
  // "그럼 근처에 갈 만한 실내는?" describes somewhere; it does not name it.
  if (/근처|주변|만한|실내|야외|비슷|다음|近く|周辺|室内|屋内|附近|周边|\b(?:near(?:by)?|indoors?|outdoors?|similar|next|around)\b/i.test(name)) return false;
  return Boolean(resolvePlaceCoord(name) ?? landmarkNamed(name) ?? resolveStationKo(name) ?? (name.length <= 12 ? findCity(name) : undefined));
}

/** Where each tool keeps the place it was asked about. */
const PLACE_SLOT: Record<string, string> = {
  getTransitRoute: "to",
  trackBusArrival: "dropOffStop",
  trackSubwayArrival: "station",
  getNowInfo: "place",
  getAreaGuide: "area",
  searchPlaceForeigner: "area",
  findForeignerFriendlyStore: "area",
  getWeatherAndAir: "city",
  recommendTripCourse: "location",
};

/** "There", in the reader's words. */
const THERE = /\b(?:there|that place|this place|it|the first one)\b|거기(?:까지)?|그곳(?:까지)?|저기|여기|そこ|あそこ|ここ|那里|那裡|那儿|那边|这里|這裡/gi;
const WAY =
  /\b(?:how\s+(?:do|can|should|would)\s+(?:i|we)\s+(?:get|go)|how\s+to\s+(?:get|go)|directions?|route|way)\b|가는\s*(?:길|법|방법)|어떻게\s*가|길\s*(?:찾기|알려)|行き方|行きかた|どうやって行|道順|アクセス|怎么去|怎麼去|怎么走|怎麼走|如何去|如何前往/gi;
const OPEN = /\bopen(?:ed)?\b|\bclosed?\b|열려|열었|여는|영업\s*(?:중|해)|닫았|開いて|営業(?:中|して)|やって(?:る|いる|い)|开着|开门|開門|营业|營業|关门/gi;
const NOW = /\b(?:right\s+)?now\b|\bstill\b|\btoday\b|\bcurrently\b|지금|아직|오늘|今日|今|まだ|现在|現在|今天|还|還/gi;

/** The place the last answer was about: what was asked for, else the first it listed. */
function placeOf(act: Act): string | undefined {
  const a = act.args;
  if (act.tool === "getAreaGuide") return a.area;
  return a.place ?? act.places?.[0] ?? a.to ?? a.dropOffStop ?? a.station ?? (findCity(a.area ?? "") ? undefined : a.area);
}

/** The latest answer that listed or named somewhere — "something else" after directions still means the places. */
function lastPlaces(history: Turn[]): Act | undefined {
  return [...history].reverse().find((h) => h.act && /^(?:recommendTripCourse|searchPlaceForeigner|getAreaGuide|getNowInfo)$/.test(h.act.tool))?.act;
}

export interface FollowUp extends RouteHit {
  /** They have seen the last list and want what was not on it. */
  another?: boolean;
}

export function followUp(text: string, history: Turn[]): FollowUp | null {
  const act = lastAct(history);
  const t = text.trim();
  if (!act || !t || t.length > 80) return null;

  // "No bus?" — the same journey, the other way.
  const journey = act.tool === "getTransitRoute" && act.args.to;
  if (journey && !/\d/.test(t)) {
    if (has(BUS, t) && !has(RAIL, t) && !leftOver(t, BUS)) return { tool: act.tool, args: { ...act.args, mode: "bus" } };
    if (has(RAIL, t) && !has(BUS, t) && !leftOver(t, RAIL)) return { tool: act.tool, args: { ...act.args, mode: "subway" } };
  }

  // "How do I get there?", "is it open?" — about the place just named. Left to the
  // model, "there" became a misspelt name, or "current location".
  const place = placeOf(act);
  const pointed = t.replace(THERE, " ").replace(NOW, " ");
  if (place && act.tool !== "getTransitRoute" && has(WAY, t) && !leftOver(pointed.replace(WAY, " "), WAY)) {
    return { tool: "getTransitRoute", args: { to: place } };
  }
  if (place && has(OPEN, t) && !leftOver(pointed, OPEN) && (act.places?.length ?? 0) <= 1) {
    return { tool: "getNowInfo", args: { place } };
  }

  // "I said Yongsan Station" — the same question, about that.
  const fixed = corrected(t);
  const other = fixed ? undefined : swapped(t);
  const name = fixed ?? other;
  if (name && isAPlace(name)) {
    const slot = PLACE_SLOT[act.tool];
    if (slot) {
      const args = { ...act.args };
      const city = findCity(name);
      const wholeCity = Boolean(city && normalizeName(city) === normalizeName(findPlaceInText(name)?.label ?? city) && !/station|역$|駅$|站$/i.test(name));
      if (act.tool === "trackBusArrival" && wholeCity && city) {
        args.city = city;
        delete args.dropOffStop;
      } else {
        args[slot] = name;
        if (act.tool === "searchPlaceForeigner") delete args.said;
      }
      return { tool: act.tool, args };
    }
  }

  // "Something else" — the same question, minus what they have seen.
  const seen = lastPlaces(history);
  if (seen && has(ELSE, t) && !leftOver(t, ELSE)) {
    if (seen.tool === "recommendTripCourse" || seen.tool === "searchPlaceForeigner") {
      return { tool: seen.tool, args: { ...seen.args }, another: true };
    }
    const area = seen.args.place ?? seen.args.area;
    if (area) return { tool: "searchPlaceForeigner", args: { query: "things to do", area }, another: true };
  }
  return null;
}

/** "Is one of these open right now?" — about the list, not about its first entry. */
export function asksWhichIsOpen(text: string): boolean {
  const t = text ?? "";
  // "지금 열려 있어?" under a list is about the list.
  if (has(OPEN, t) && !leftOver(t.replace(NOW, " ").replace(/\b(?:any|which|these|those|them)\b/gi, " "), OPEN)) return true;
  return /\b(?:one|any|some|which)\s+(?:of\s+)?(?:these|those|them)\b.*\bopen\b|이\s*중에?.*(?:열|영업)|この中で.*(?:開|営業)|(?:这|這)(?:些|里面)?.*(?:中|哪).*(?:开|開|营业|營業)/i.test(
    t,
  );
}

/** What the last answer was about, in a word or two — to ask "still about this?". */
export function topicOf(act: Act | undefined): string | undefined {
  if (!act) return undefined;
  const a = act.args;
  return a.to ?? a.place ?? a.dropOffStop ?? a.station ?? a.area ?? act.places?.[0] ?? a.city ?? a.location;
}
