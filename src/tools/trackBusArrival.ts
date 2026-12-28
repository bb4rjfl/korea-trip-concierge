import { z } from "zod";
import { SERVICE_NAME } from "../lib/constants.js";
import { ok, fail, notConnected } from "../lib/responses.js";
import { hasKey } from "../lib/env.js";
import { trackBus, resolveCityCode } from "../lib/sources/tago.js";
import {
  trackSeoulBus,
  getSeoulBusPositions,
  routesServing,
  stopIsCalled,
  type BusAtStop,
  type BusEta,
  type SeoulBusPosResult,
  type SeoulStop,
} from "../lib/sources/seoulBus.js";
import { busStopLabel } from "../lib/stopLabel.js";
import { walkMinutes } from "../lib/stationPlan.js";
import { geocode } from "./getTransitRoute.js";
import { romanizeText } from "../lib/romanize.js";
import type { Choice } from "../lib/footer.js";
import type { ToolDef } from "./types.js";

/** Seoul is not in TAGO; it has a separate real-time bus source. */
function isSeoul(city: string): boolean {
  return /seoul|서울/i.test(city.trim());
}

/**
 * trackBusArrival — K-Bus Companion (query, not push). Real-time stops-remaining
 * + ETA for a specific bus toward the user's drop-off stop, via TAGO
 * (src/lib/sources/tago.ts). NOT a push notification — the user re-asks via the
 * Refresh chip; stateless + short cache keeps each call fresh.
 */

const CHOICES: Choice[] = [
  { emoji: "🔄", cmdEn: "Refresh", cmdKo: "다시 확인", descEn: "update live position" },
  { emoji: "🚏", cmdEn: "Am I close?", cmdKo: "거의 다 왔어?", descEn: "re-check one stop before" },
  { emoji: "🗺️", cmdEn: "Route after I get off", descEn: "directions from the drop-off stop" },
];

const RETRY: Choice[] = [
  { emoji: "🔄", cmdEn: "Refresh", cmdKo: "다시 확인", descEn: "try the live lookup again" },
  { emoji: "🚇", cmdEn: "Plan a transit route instead", descEn: "subway/bus directions" },
];

/** Stops a visitor is likely to be standing at — offered as buttons when the bus calls there. */
const WELL_KNOWN: [ko: string, en: string][] = [
  ["명동", "Myeongdong"],
  ["홍대입구", "Hongik Univ. Station"],
  ["강남", "Gangnam Station"],
  ["서울", "Seoul Station"],
  ["광화문", "Gwanghwamun Station"],
  ["종로3가", "Jongno 3-ga Station"],
  ["동대문", "Dongdaemun Station"],
  ["이태원", "Itaewon Station"],
  ["고속터미널", "Express Bus Terminal Station"],
  ["신사", "Sinsa Station"],
  ["압구정", "Apgujeong Station"],
  ["잠실", "Jamsil Station"],
  ["안국", "Anguk Station"],
  ["혜화", "Hyehwa Station"],
  ["신촌", "Sinchon Station"],
  ["여의도", "Yeouido Station"],
  ["건대입구", "Konkuk Univ. Station"],
];

/** Buttons for the next arrivals at places people actually wait, on this route. */
function stopChips(bus: string, stops: SeoulStop[], except = ""): Choice[] {
  return WELL_KNOWN.filter(
    ([ko, en]) => en !== except && stops.some((s) => stopIsCalled(s.name, `${ko}역`) || (ko === "명동" && stopIsCalled(s.name, "명동"))),
  )
    .slice(0, 2)
    .map(([, en]) => ({ emoji: "🚏", cmdEn: `When does bus ${bus} come to ${en}?`, descEn: "next arrivals there" }));
}

function etaLine(e: BusEta): string {
  const when = e.soon ? "**arriving now**" : `**${e.minutes} min**`;
  const away = e.stops > 0 ? ` (${e.stops} ${e.stops === 1 ? "stop" : "stops"} away)` : "";
  return `${when}${away}${e.last ? " — **last bus today**" : ""}`;
}

/** One direction at one stop, in a line. */
function arrivalLine(a: BusAtStop): string {
  const toward = a.stop.toward ? `toward **${busStopLabel(a.stop.toward)}**` : "this direction";
  const hours = a.stop.first && a.stop.last ? ` First bus here ${a.stop.first}, last ${a.stop.last}.` : "";
  const now =
    a.next.length > 0
      ? a.next.map(etaLine).join(", then ")
      : a.state === "ended"
        ? `finished for today.${hours}`
        : a.state === "waiting"
          ? "the next bus has not left the terminus yet."
          : `no live arrival is showing.${hours}`;
  return `- ${toward}: ${now}\n  🚏 stop **${busStopLabel(a.stop.name)}** · stop no. ${a.stop.arsId}`;
}

/** Every bus on the route, by which way it is going. */
function renderPositions(r: Extract<SeoulBusPosResult, { status: "ok" }>): string {
  const lines = [`🚌 **Seoul Bus ${r.routeNo}** — ${r.total} ${r.total === 1 ? "bus" : "buses"} running now`, ""];
  for (const d of r.byDirection) {
    // Two buses at one stop are one place on the map.
    const places = [...new Set(d.at.map((s) => busStopLabel(s.name)))];
    const shown = places.slice(0, 5).map((p) => `  - ${p}`);
    // A blank line, or the second direction is read as the end of the first one's list.
    if (lines.at(-1)) lines.push("");
    lines.push(`Toward **${busStopLabel(d.toward)}** — ${d.at.length} ${d.at.length === 1 ? "bus" : "buses"}, now near:`, ...shown);
    if (places.length > shown.length) lines.push(`  - and ${places.length - shown.length} more places`);
  }
  lines.push("", "**Which stop are you waiting at?** Tell me and I'll say when the next one gets there.");
  return lines.join("\n");
}

export const trackBusArrival: ToolDef = {
  name: "trackBusArrival",
  description:
    "Real-time arrivals for one Korean city bus the traveller names by number. With a stop: when it next comes " +
    "there, both directions. Number alone (Seoul): where every bus on the route is now. Only for a bus number the " +
    "traveller gave — to find WHICH bus goes somewhere, use getTransitRoute with mode 'bus'. " +
    `Part of ${SERVICE_NAME}.`,
  inputSchema: {
    busNumber: z.string().describe("Bus route number, e.g. '143'."),
    city: z
      .string()
      .describe("City the bus runs in, e.g. 'Seoul', 'Busan', 'Daejeon', 'Incheon'. Required to locate the stop."),
    dropOffStop: z
      .string()
      .optional()
      .describe("The stop the traveller asks about — where they are waiting, or getting off. Only one they named. Omit for all buses on the route."),
    currentStop: z.string().optional().describe("Optional current stop to measure from."),
  },
  annotations: {
    title: "Track Bus Arrival",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false, // real-time: same args, changing result
    openWorldHint: true,
  },
  handler: async (args) => {
    const bus = String(args.busNumber ?? "");
    const stop = String(args.dropOffStop ?? "");
    const city = String(args.city ?? "");

    if (!hasKey("BUS_API_KEY")) {
      return notConnected(
        "Track Bus Arrival",
        `Source: **TAGO (국토교통부) real-time bus Open API**. Tracking **Bus ${bus} → ${stop}**.`,
        CHOICES,
      );
    }

    // Seoul isn't in TAGO — it has its own feed (src/lib/sources/seoulBus.ts).
    if (isSeoul(city)) {
      const notFound = (similar: string[]) =>
        fail(
          `I couldn't find Seoul bus "${bus}"`,
          similar.length
            ? `There is no route with exactly that number. Did you mean **${similar.join("**, **")}**?`
            : "Check the number on the front of the bus (e.g. 143, 4211, N16).",
          [
            ...similar.slice(0, 2).map((n) => ({ emoji: "🚌", cmdEn: `Where is bus ${n} in Seoul right now?`, descEn: "live positions" })),
            { emoji: "🚇", cmdEn: "Plan a transit route instead", descEn: "subway/bus directions" },
          ],
        );
      const refresh: Choice = { emoji: "🔄", cmdEn: "Refresh", cmdKo: "다시 확인", descEn: "update" };
      try {
        if (!stop.trim()) {
          const r = await getSeoulBusPositions(bus);
          if (r.status === "route_not_found") return notFound(r.similar);
          const chips = [...stopChips(r.routeNo, r.stops), refresh];
          if (r.status === "no_buses") {
            const hours = r.first && r.last ? ` It runs from about **${r.first}** to **${r.last}**.` : "";
            return fail(`No ${r.routeNo} buses are on the road right now`, `The route is not running at this hour.${hours}`, chips);
          }
          return ok(renderPositions(r), chips);
        }

        const where = await geocode(stop).catch(() => undefined);
        const r = await trackSeoulBus(bus, stop, where);
        if (r.status === "route_not_found") return notFound(r.similar);
        const route: Choice = { emoji: "🚇", cmdEn: `How do I get to ${stop}?`, descEn: "directions" };
        const all: Choice = { emoji: "🚍", cmdEn: `Where is bus ${r.routeNo} in Seoul right now?`, descEn: "every bus on the route" };
        if (r.status === "not_served") {
          const serving = where ? await routesServing(where).catch((): string[] => []) : [];
          const near =
            r.nearest && r.nearest.m < 3000
              ? `The closest it comes is **${busStopLabel(r.nearest.stop.name)}**, about ${r.nearest.m} m away (${walkMinutes(r.nearest.m)} min on foot).`
              : "";
          const others = serving.length ? `Buses that do stop at ${stop}: **${serving.slice(0, 12).join(", ")}**.` : "";
          return fail(`Bus ${r.routeNo} doesn't stop at ${stop}`, [near, others].filter(Boolean).join("\n\n") || "Check the stop's name, or let me plan the trip.", [
            ...(serving[0] ? [{ emoji: "🚌", cmdEn: `When does bus ${serving[0]} come to ${stop}?`, descEn: "next arrivals there" }] : []),
            route,
            all,
          ]);
        }
        const ended = r.at.every((a) => a.state === "ended");
        return ok(
          [
            `🚌 **Bus ${r.routeNo} at ${stop}**${ended ? " — finished for today" : ""}`,
            ...(r.walkM !== undefined && r.walkM > 60 ? [`_Its stop is about ${r.walkM} m from ${stop}._`] : []),
            "",
            ...r.at.map(arrivalLine),
            ...(r.at.length > 1 ? ["", "_The two directions stop on opposite sides of the road — check the name on the front of the bus._"] : []),
          ].join("\n"),
          [refresh, all, route],
        );
      } catch {
        return fail("Couldn't reach the Seoul bus service", "The city's live bus feed didn't answer just now. Tap Refresh to try again.", RETRY);
      }
    }

    if (!city.trim()) {
      return fail(
        "Which city is this bus in?",
        "Korean bus stops are looked up per city. Tell me the city (e.g. Busan, Daejeon, Incheon) so I can find the stop.",
        RETRY,
      );
    }

    // Non-Seoul (TAGO) needs the drop-off stop to count down — ask instead of
    // a confusing "stop not found" on an empty name.
    if (!stop.trim()) {
      return fail(
        `Which stop do you want to get off at on bus ${bus}?`,
        "For buses outside Seoul I count down to your drop-off stop — tell me its name (as shown on the sign).",
        RETRY,
      );
    }

    try {
      const cityCode = await resolveCityCode(city);
      if (!cityCode) {
        return fail(
          `I couldn't recognize the city "${city}"`,
          "Try a major city name in English (e.g. Busan, Daegu, Incheon, Daejeon, Gwangju, Ulsan, Jeju) or the Korean city name.",
          RETRY,
        );
      }
      const result = await trackBus(bus, stop, cityCode);

      // No stop by that name — most likely a spelling mismatch.
      if (result.status === "stop_not_found") {
        return fail(
          `I couldn't find a stop named "${stop}" in ${city}`,
          "Korean bus stops are matched by their exact name — check the name on the stop's sign (it can differ slightly), or plan a transit route instead and I'll pick the stops for you.",
          RETRY,
        );
      }

      // Stop found, but the requested route isn't in the live list. Show which
      // buses ARE arriving so the user can correct the number or pick another.
      if (result.status === "no_arrival") {
        const foundStop = romanizeText(result.stop.nodeName);
        const detail = result.available.length
          ? `I found the stop (**${foundStop}**), but bus **${bus}** isn't in the live list right now.\n\n🚌 Buses arriving here now: **${result.available.slice(0, 12).join(", ")}**.\n\nDouble-check your bus number (say e.g. \"track bus ${result.available[0]}\"), or it may have stopped running for the night.`
          : `I found the stop (**${foundStop}**), but no buses are showing right now — service may have ended for the night.`;
        return fail(`Bus ${bus} isn't showing at ${stop} yet`, detail, RETRY);
      }

      const { arrival } = result;
      const stopsWord = arrival.stopsRemaining === 1 ? "stop" : "stops";
      // Show the user's own stop wording (their language) rather than the API's
      // Korean stop name — English-first UX (U1).
      const body = [
        `🚌 **Bus ${arrival.routeNo} → ${stop}**`,
        "",
        `Currently **${arrival.stopsRemaining} ${stopsWord} away**, about **${arrival.etaMinutes} min**.`,
        arrival.stopsRemaining <= 1
          ? "🛑 **Almost there — get ready to get off!**"
          : "Tap **Refresh** as you ride to keep it live.",
      ].join("\n");
      return ok(body, CHOICES);
    } catch {
      return fail(
        "Couldn't reach the live bus service",
        "The real-time bus source didn't respond in time. Tap Refresh to try again.",
        RETRY,
      );
    }
  },
};
