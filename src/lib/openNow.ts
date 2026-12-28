/**
 * Open or shut, right now — for one place we know, or for a list of them.
 *
 * "Is one of these open right now?" is our own button under a list, and it used
 * to look up a single venue: whichever name came first, sometimes two names
 * joined by a plus sign. The question is about the list, so this answers for
 * every entry, open ones first, and says so when we do not hold the hours.
 */

import { LANDMARKS, hoursIn, landmarkVerdict, resolveLandmark, type Landmark, type LandmarkVerdict } from "./landmarks.js";
import { getSeoulDetail, pickConfidentMatch, searchSeoulContent, seoulHoursVerdict } from "./sources/visitseoul.js";
import { hasKey } from "./env.js";
import { mapLinks } from "./maplinks.js";
import { haversineKm } from "./courses.js";

export function kstClock(now = Date.now()): { dow: number; minutes: number; hhmm: string } {
  const d = new Date(now + 9 * 3600_000);
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  return { dow: d.getUTCDay(), minutes, hhmm: `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}` };
}

/** Our entry for a stop as a course or list words it: "Changdeokgung + Secret Garden", "Gwangjang Market street food". */
function landmarkFor(name: string): Landmark | undefined {
  const bare = name.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  for (const part of [name, bare, bare.replace(/\s+(?:street food|walk|stroll|cafés?|cafes?)$/i, ""), ...bare.split(/\s*[+&/]\s*/)]) {
    const l = part.length > 2 ? resolveLandmark(part) : undefined;
    if (l) return l;
  }
  return undefined;
}

const NO_HOURS = "⚪ Hours not in our data — check before you go.";

/** "10:00–18:00, closed Mondays" */
export function hoursOf(l: Landmark): string {
  return `${hoursIn(l).label}${l.closedLabel ? `, closed ${l.closedLabel}` : ""}`;
}

async function statusOf(name: string, dow: number, minutes: number): Promise<{ rank: number; line: string }> {
  const l = landmarkFor(name);
  if (l) {
    const v = landmarkVerdict(l, dow, minutes);
    return { rank: v.status === "open" ? 0 : v.status === "info" ? 1 : 3, line: `${v.headline} _${hoursOf(l)}_` };
  }
  if (hasKey("VISITSEOUL_API_KEY")) {
    const found = await searchSeoulContent({ keyword: name.replace(/\s*\([^)]*\)\s*/g, " ").trim(), language: "en", limit: 5 })
      .then((list) => pickConfidentMatch(name, list))
      .then((hit) => (hit ? getSeoulDetail(hit.cid, "en") : undefined))
      .catch(() => undefined);
    const v = found ? seoulHoursVerdict(found.hours, found.closedDays, dow, minutes) : undefined;
    if (v) return { rank: v.status === "open" ? 0 : v.status === "closed" ? 3 : 1, line: v.headline };
  }
  return { rank: 2, line: NO_HOURS };
}

/** The whole list, open first. */
export async function openNowCard(places: string[]): Promise<string> {
  const { dow, minutes, hhmm } = kstClock();
  const rows = await Promise.all(
    places.slice(0, 6).map(async (name) => ({
      name,
      ...(await Promise.race([
        statusOf(name, dow, minutes),
        new Promise<{ rank: number; line: string }>((r) => setTimeout(() => r({ rank: 2, line: NO_HOURS }), 3000).unref?.()),
      ])),
    })),
  );
  rows.sort((a, b) => a.rank - b.rank);
  const open = rows.filter((r) => r.rank <= 1).length;
  return [
    open
      ? `🕒 **${open} of ${rows.length} you can go to right now** — it's ${hhmm} in Korea`
      : `🕒 **None of these are open right now** — it's ${hhmm} in Korea`,
    "",
    ...rows.map((r, i) => `**${i + 1}. ${r.name}**\n   ${r.line}`),
  ].join("\n");
}

/* --------------------------------- indoors --------------------------------- */

/**
 * Seoul places under a roof whose hours we hold, best first. A choice, not a
 * category: a palace has buildings and is still a wet afternoon, and an
 * observation deck in the rain is a view of cloud.
 */
const INDOOR = [
  "National Museum of Korea",
  "COEX Aquarium",
  "MMCA Seoul (National Museum of Modern and Contemporary Art)",
  "The Hyundai Seoul (Yeouido)",
  "Leeum Museum of Art",
  "Starfield Library (COEX)",
  "Gwangjang Market",
  "Lotte World Adventure",
  "War Memorial of Korea",
  "Dongdaemun Design Plaza (DDP)",
  "Seoul Museum of Art (SeMA)",
  "Amorepacific Museum of Art (APMA)",
  "K Museum of Contemporary Art",
  "Songeun Art Space",
  "Horim Museum Sinsa",
  "Gallery Hyundai",
  "Kukje Gallery",
];

/** Leaves time to get there and look round. */
const WORTH_GOING_MIN = 60;

function closesIn(l: Landmark, minutes: number): number {
  const { hours } = hoursIn(l);
  if (!Array.isArray(hours)) return Infinity;
  const now = hours.find((h) => minutes >= h.open && minutes < h.close);
  return now ? now.close - minutes : 0;
}

export interface IndoorPicks {
  markdown: string;
  /** The first place worth setting off for now, for the buttons. */
  first: string;
}

/**
 * "It's raining — where can I go indoors?"
 *
 * The answer this service exists for, so it is built from what only it has: the
 * hour, the weather reading, and hours for each place. Open ones lead; the ones
 * already shut are named as shut, with when they open.
 */
export function indoorPicks(opts: {
  weather?: string;
  area?: string;
  anchor?: { lat: number; lng: number };
  exclude?: string[];
  now?: number;
}): IndoorPicks | undefined {
  const { dow, minutes, hhmm } = kstClock(opts.now);
  const gone = new Set((opts.exclude ?? []).map((x) => landmarkFor(x)?.name ?? x));
  const rows = INDOOR.map((name) => LANDMARKS.find((l) => l.name === name))
    .filter((l): l is Landmark => Boolean(l) && !gone.has(l!.name))
    .map((l, order) => {
      const verdict: LandmarkVerdict = landmarkVerdict(l, dow, minutes);
      const km = opts.anchor && l.lat != null && l.lng != null ? haversineKm(opts.anchor, { lat: l.lat, lng: l.lng }) : undefined;
      const go = verdict.status === "open" && closesIn(l, minutes) >= WORTH_GOING_MIN;
      return { l, verdict, km, go, order };
    })
    // Near where they asked about, when they named somewhere small.
    .filter((r) => r.km === undefined || r.km <= 8)
    .sort((a, b) => (a.km !== undefined && b.km !== undefined ? a.km - b.km : a.order - b.order));
  if (rows.length < 2) return undefined;
  const open = rows.filter((r) => r.go).slice(0, 4);
  const shut = rows.filter((r) => !r.go).slice(0, open.length >= 3 ? 2 : 3);
  const where = opts.area ? opts.area : "Seoul";
  let n = 0;
  const line = (r: (typeof rows)[number]): string => {
    n += 1;
    const far = r.km !== undefined ? ` _(${r.km.toFixed(1)} km from ${where})_` : "";
    return `**${n}. ${r.l.name}**${far}\n   ${r.verdict.headline} _${hoursOf(r.l)}_\n   ${r.l.note}\n   ${mapLinks(r.l.name)}`;
  };
  const markdown = [
    `☔ **Indoors in ${where}** — it's ${hhmm}, ${open.length ? `**${open.length} worth going to now**` : "and the ones below are shut for now"}`,
    ...(opts.weather ? [opts.weather] : []),
    "",
    ...open.map(line),
    ...(shut.length ? [...(open.length ? ["", "**Not now — already shut, or about to close:**"] : []), ...shut.map(line)] : []),
  ].join("\n");
  return { markdown, first: (open[0] ?? shut[0]).l.name };
}
