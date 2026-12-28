/**
 * A day's trains and coaches between two cities, as one short table.
 *
 * "Cheapest way from Seoul to Busan tomorrow" was answered from memory, with no
 * fare in it, while the national timetable we already hold had tomorrow's: a slow
 * train at ₩28,600, a coach at ₩30,000, the KTX at ₩54,400. The route card shows
 * the next few departures today; this is every kind of train on any day, which is
 * what somebody planning asks about.
 */

import { busesBetween, todayYmdKST, trainsBetween, type Departure } from "./sources/intercityApi.js";

const won = (n: number): string => `₩${n.toLocaleString("en-US")}`;
const long = (min: number): string => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;

/** One line per kind: fares, how long, how many, first and last, and a few in between. */
export function byGrade(list: Departure[], after?: string): string[] {
  const groups = new Map<string, Departure[]>();
  for (const d of list) {
    if (after && d.depart < after) continue;
    const k = /^KTX/.test(d.grade) ? "KTX (high-speed)" : d.grade;
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  return [...groups]
    .map(([grade, ds]) => {
      const fares = ds.map((d) => d.fareWon).filter((n): n is number => Boolean(n));
      const mins = ds.map((d) => d.minutes).filter((n) => n > 0);
      const low = Math.min(...fares);
      const high = Math.max(...fares);
      const step = Math.max(1, Math.ceil(ds.length / 12));
      return {
        low: fares.length ? low : Infinity,
        line: `- ${grade}, ${ds[0].from} → ${ds[0].to}: ${fares.length ? (low === high ? won(low) : `${won(low)}–${won(high)}`) : "fare not listed"}, ${long(Math.min(...mins))}${Math.max(...mins) - Math.min(...mins) > 10 ? ` to ${long(Math.max(...mins))}` : ""}, ${ds.length} that day, first ${ds[0].depart}, last ${ds.at(-1)!.depart}. Leaves ${ds.filter((_, i) => i % step === 0).map((d) => d.depart).join(", ")}${step > 1 ? " and others between" : ""}.`,
      };
    })
    .sort((a, b) => a.low - b.low)
    .map((g) => g.line);
}

export async function intercityTable(from: string, to: string, date?: string, after?: string): Promise<string> {
  const day = /^\d{4}-?\d{2}-?\d{2}$/.test(date ?? "") ? date!.replace(/-/g, "") : todayYmdKST();
  const [trains, buses] = await Promise.all([
    trainsBetween(from, to, day).catch(() => [] as Departure[]),
    busesBetween(from, to, day).catch(() => [] as Departure[]),
  ]);
  if (!trains.length && !buses.length) return "Nothing found: no direct train or coach in the national timetable for that pair and day.";
  return [
    `Direct trains and coaches ${from} → ${to} on ${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}${after ? ` from ${after}` : ""}, cheapest kind first (national timetable; adult standard fares; seats not guaranteed):`,
    ...byGrade([...trains], after),
    ...byGrade([...buses].map((b) => ({ ...b, grade: `Coach, ${b.grade}` })), after),
  ].join("\n");
}
