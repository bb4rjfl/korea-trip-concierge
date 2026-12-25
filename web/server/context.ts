/**
 * Conversation slots.
 *
 * The chat is stateless — the client resends its history — but the tools take
 * concrete arguments, so a follow-up like "how do I get there from here?" or a
 * tapped chip reading "Is one of these open right now?" arrived with nothing to
 * act on. Every QA sweep put this at the top: the chips are rendered WITH the
 * context ("How do I get to Dongdaemun?") and sent WITHOUT it, so the service
 * threw away what it had just produced and asked the user to type it again.
 *
 * We recover the slots by reading back what was actually said — the tool cards
 * have a fixed shape — and use them to fill arguments the router left empty.
 */

import type { ChatTurn } from "./llm.js";
import type { Act } from "./followup.js";
import { normalizeName } from "../../src/lib/fuzzy.js";
import { findPlaceInText, resolvePlaceCoord } from "../../src/lib/places.js";
import { findCity } from "./router.js";

export interface ConvoContext {
  /** Places named in recent answers, most recent first. */
  places: string[];
  /** Neighborhood/area last in focus. */
  area?: string;
  /** Subway station last in focus. */
  station?: string;
  /** Bus route number last in focus. */
  busNumber?: string;
  /** City last in focus (bus lookups need one). */
  city?: string;
}

const CITY_RE =
  /\b(Seoul|Busan|Jeju|Incheon|Daegu|Daejeon|Gwangju|Gyeongju|Suwon|Jeonju|Gangneung)\b|서울|부산|제주|인천|대구|대전|광주|경주/i;
const CITY_CANON: Record<string, string> = {
  서울: "Seoul", 부산: "Busan", 제주: "Jeju", 인천: "Incheon",
  대구: "Daegu", 대전: "Daejeon", 광주: "Gwangju", 경주: "Gyeongju",
};

/** Trim a display name down to something the tools can look up again. */
function clean(name: string): string {
  return name
    .replace(/\s*·.*$/, "")        // trailing " · _Category_"
    .replace(/\s+—\s+.*$/, "")     // "Name — right now"
    .replace(/^\d+\.\s*/, "")
    .replace(/\*+/g, "")
    .trim();
}

export function deriveContext(history: ChatTurn[]): ConvoContext {
  const ctx: ConvoContext = { places: [] };
  // Newest first: the most recent mention wins every slot.
  for (const turn of [...history].reverse()) {
    // An answer that says what it was is not read back: "Gileum Station", where a
    // bus happened to be, had become where the traveller was setting off from.
    const t = turn.act ? "" : (turn.content ?? "");
    // What the answer was, as the server recorded it — no reading back needed.
    if (turn.act) {
      const a = turn.act.args;
      ctx.busNumber ??= a.busNumber;
      ctx.station ??= a.station;
      ctx.area ??= a.area;
      ctx.city ??= a.city ?? a.location;
      for (const p of [a.place, a.to, ...(turn.act.places ?? [])]) if (p && !ctx.places.includes(p)) ctx.places.push(p);
    }

    if (!ctx.busNumber) {
      const m = /(?:bus|버스|バス|公交|巴士)\s*#?\s*([0-9]{1,4}(?:-[0-9]+)?[A-Za-z]?)\b/i.exec(t) ?? /\b([0-9]{1,4})\s*번\s*버스/.exec(t);
      if (m) ctx.busNumber = m[1];
    }
    if (!ctx.station) {
      const m = /\*\*([^*\n]{1,30}?)\s*(?:Station|역)\*\*/i.exec(t) ?? /([가-힣A-Za-z]{2,20})\s*(?:Station|역)\b/.exec(t);
      // Same "<what> in <where>" trap as the hero title: "**Luggage storage in
      // Seoul Station**" must yield Seoul, not the whole heading.
      if (m) {
        const raw = clean(m[1]);
        ctx.station = /^(.{3,40}?)\s+in\s+(.{2,30})$/.exec(raw)?.[2]?.trim() ?? raw;
      }
    }
    if (!ctx.area) {
      // Area-guide header: "🗺️ **Hongdae (홍대)**"
      const m = /🗺️\s*\*\*([^*\n(]{2,24})/.exec(t);
      if (m) ctx.area = clean(m[1]);
    }
    if (!ctx.city) {
      const m = CITY_RE.exec(t);
      if (m) ctx.city = CITY_CANON[m[0]] ?? m[0].charAt(0).toUpperCase() + m[0].slice(1).toLowerCase();
    }

    if (turn.role === "assistant" && !turn.act) {
      // Numbered result entries, then a hero title ("🕒 **Gyeongbokgung — right now**").
      const entries = [...t.matchAll(/^\*\*\d+\.\s+([^*\n]+?)\*\*/gm)].map((m) => clean(m[1]));
      const hero = /\*\*([^*\n]{2,60})\*\*/.exec(t)?.[1];
      for (const p of [...entries, hero ? clean(hero) : ""]) {
        // Our own card titles read "<what> in <where>" — "Luggage storage in Seoul
        // Station". Carrying the whole title forward as a place produced "Post &
        // shipping home in Luggage storage in Seoul", so keep only the where.
        const place = /^(.{3,40}?)\s+in\s+(.{2,30})$/.exec(p)?.[2]?.trim() ?? p;
        if (place && place.length > 1 && !/^\d/.test(place) && !ctx.places.includes(place)) {
          ctx.places.push(place);
        }
      }
    }
  }
  ctx.places = ctx.places.slice(0, 6);
  return ctx;
}

/** A short line handed to the LLM so it can resolve "here", "there", "one of these". */
export function contextHint(ctx: ConvoContext, last?: Act): string {
  const bits: string[] = [];
  if (ctx.places.length) bits.push(`places just shown: ${ctx.places.slice(0, 4).join(", ")}`);
  if (ctx.area) bits.push(`area in focus: ${ctx.area}`);
  if (ctx.station) bits.push(`station in focus: ${ctx.station}`);
  if (ctx.busNumber) bits.push(`bus in focus: ${ctx.busNumber}`);
  if (ctx.city) bits.push(`city: ${ctx.city}`);
  const act = last ? ` LAST ACTION: ${last.tool}(${JSON.stringify(last.args)}).` : "";
  return (bits.length ? `Conversation so far — ${bits.join(" · ")}.` : "") + act;
}

const BLANK = /^\s*$|^(?:this|that|here|there|it|one of these|the place|거기|여기|이곳|그곳|そこ|ここ|这里|那里)\s*$/i;

// A tapped chip arrives as its own label, and the model sometimes passes that
// label straight through as a place name — QA saw "이 중에 지금 열려 있는 곳"
// and "訪れるのに良い時期" looked up as if they were venues. Anything that reads
// as one of our own questions is treated as missing so the slots fill it.
const CHIP_LABEL =
  /\b(?:one of these|right now|open now|how do I get|guide me|search for|show me|track bus|plan a route|better time|nothing matched)\b|지금 열|이 중|가는 길|안내해|검색|추천해|더 나은|일치하는|今開|訪れる|案内|検索|良い時期|现在开|这些中|怎么去|介绍一下|搜索|更好的|没有匹配/i;
const missing = (v: unknown): boolean =>
  typeof v !== "string" || BLANK.test(v) || CHIP_LABEL.test(v) || v.trim().length > 60;

/**
 * Fill arguments the router left empty (or left as a pronoun) from the slots.
 * Only ever ADDS information the conversation already established — it never
 * overrides something the user actually said.
 */
/** "Seoul" is not somewhere to set off from. */
const isWholeCity = (area: string): boolean => {
  const city = findCity(area);
  return Boolean(city) && (normalizeName(city!) === normalizeName(area) || area.trim().length <= 3);
};

/**
 * An origin the traveller gave us — in this message or an earlier one — or none.
 *
 * The model fills a missing "from" with whatever place is nearest to hand in the
 * transcript. A wrong origin is worse than no origin: with none, the phone plans
 * from where they really are.
 */
export function theirOrigin(from: unknown, history: ChatTurn[], to?: unknown): string | undefined {
  if (typeof from !== "string" || !from.trim()) return undefined;
  // "Where is bus 143 in Seoul", then "how can I get to Yongsan Station": Seoul is
  // the city both are in, not where they are standing.
  const now = [...history].reverse().find((h) => h.role === "user")?.content ?? "";
  if (/^(?:seoul|busan|jeju|gyeongju|daegu|incheon|서울|부산|제주|경주|대구|인천|ソウル|釜山|済州|首尔|首爾|济州|濟州)$/i.test(from.trim()) && !normalizeName(now).includes(normalizeName(from))) {
    const [a, b] = [resolvePlaceCoord(from), typeof to === "string" ? resolvePlaceCoord(to) : undefined];
    if (!a || !b || Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 88) < 45) return undefined;
  }
  const want = normalizeName(from);
  const place = resolvePlaceCoord(from)?.label;
  const said = history.some((h) => {
    if (h.role === "user") {
      return (want.length > 1 && normalizeName(h.content).includes(want)) || (place !== undefined && findPlaceInText(h.content)?.label === place);
    }
    return Object.values(h.act?.args ?? {}).some((v) => normalizeName(v) === want);
  });
  return said ? from : undefined;
}

export function backfillArgs(
  tool: string,
  args: Record<string, unknown>,
  ctx: ConvoContext,
): Record<string, unknown> {
  const out = { ...args };
  const put = (k: string, v?: string): void => {
    if (v && missing(out[k])) out[k] = v;
  };

  switch (tool) {
    case "getNowInfo":
      put("place", ctx.places[0]);
      break;
    case "getAreaGuide":
      put("area", ctx.area ?? ctx.places[0]);
      break;
    case "searchPlaceForeigner":
    case "findForeignerFriendlyStore":
      put("area", ctx.area ?? ctx.station);
      break;
    case "trackBusArrival":
      put("busNumber", ctx.busNumber);
      put("city", ctx.city ?? "Seoul");
      break;
    case "trackSubwayArrival":
      put("station", ctx.station);
      break;
    case "getWeatherAndAir":
      // "What should I wear today?" under Busan's forecast means Busan's.
      put("city", ctx.city ?? ctx.area);
      break;
    case "getTransitRoute": {
      put("to", ctx.places[0]);
      // "from here" — the station we were just at, else the area in focus.
      put("from", ctx.station ?? (ctx.area && !isWholeCity(ctx.area) ? ctx.area : undefined));
      // Asking the way to where you already are is not a route; drop the origin
      // so the tool asks a sensible question instead of routing X to X.
      //
      // Compared as places, not strings. "How do I get to Yangjae Station" puts
      // Yangjae in focus, the line above made it the origin, and "yangjae" !==
      // "yangjae station" let it through — so the answer was "you're already at
      // Yangjae Station" to someone 840 m away. The station named in a route
      // question is where they are going.
      if (
        typeof out.from === "string" &&
        typeof out.to === "string" &&
        normalizeName(out.from) &&
        normalizeName(out.from) === normalizeName(out.to)
      ) {
        delete out.from;
      }
      break;
    }
    default:
      break;
  }
  return out;
}
