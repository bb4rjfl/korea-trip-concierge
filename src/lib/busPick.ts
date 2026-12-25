/**
 * Which bus to take, from a point, out of every bus that goes to a place.
 *
 * The server lists the buses that serve the destination, with the stops they
 * call at on the way (src/lib/sources/seoulBus.ts). That list is the same for
 * everyone asking about the destination, so it can go to the phone, and the
 * phone — the only one that knows where the traveller is — picks the stop to
 * walk to. The server runs the same function when the start is a place someone
 * named. Shared with the web client, so it imports nothing.
 */

/** Stop name (Korean, as signed) and WGS84 × 10⁵. */
export type BusStopPoint = [ko: string, lat5: number, lng5: number];

/** One bus route's run up to the destination: stops in order, the last is where to get off. */
export interface BusLine {
  no: string;
  /** Which way it is heading, as shown on the front of the bus (Korean). */
  toward: string;
  /** Metres on foot from the last stop to the destination. */
  walkFrom: number;
  stops: BusStopPoint[];
  /** First and last bus of the day at the destination stop, "HH:MM". */
  first?: string;
  last?: string;
}

export interface BusReach {
  lines: BusLine[];
}

export interface BusOption {
  /** Every route that does this same hop — any of them will do. */
  nos: string[];
  toward: string;
  board: string;
  /** Position of the boarding stop in the line, for the caller to look up. */
  boardIndex: number;
  line: BusLine;
  alight: string;
  walkTo: number;
  walkFrom: number;
  stops: number;
  rideMin: number;
  /** Door to door, with a typical wait. */
  totalMin: number;
  running: boolean;
}

const WALK_M_PER_MIN = 67;
const WAIT_MIN = 4;
/** Seoul city buses average about 15 km/h, and a stop costs time however close the next one is. */
const BUS_M_PER_MIN = 250;
const MIN_PER_STOP = 1.3;

export function metresApart(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
}

/** Streets are not straight lines. */
const onFoot = (m: number): number => (m * 1.25) / WALK_M_PER_MIN;

function clock(hhmm: string | undefined): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** Is a line running at this Korean time (minutes past midnight)? Unknown hours count as running. */
export function lineRunning(line: Pick<BusLine, "first" | "last">, nowMin: number): boolean {
  const a = clock(line.first);
  let b = clock(line.last);
  if (a === undefined || b === undefined) return true;
  // The last bus after midnight is written 00:20 or 24:20, depending on the route.
  if (b < a) b += 1440;
  const slack = 10;
  return [nowMin, nowMin + 1440].some((t) => t >= a - slack && t <= b + slack);
}

export function kstMinutes(now = Date.now()): number {
  const d = new Date(now + 9 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * The best few buses from a point. Running ones first; when nothing is running
 * the day's options still come back, marked, because "the 400 goes there, from
 * 04:20" is an answer and "no bus" would be untrue.
 */
export function pickBuses(
  reach: BusReach,
  at: { lat: number; lng: number },
  opts: { maxWalk?: number; nowMin?: number; limit?: number } = {},
): BusOption[] {
  const maxWalk = opts.maxWalk ?? 700;
  const nowMin = opts.nowMin ?? kstMinutes();
  const found: BusOption[] = [];
  for (const line of reach.lines) {
    const end = line.stops.length - 1;
    let ride = 0;
    let best: BusOption | undefined;
    for (let i = end - 1; i >= 0; i--) {
      const [ko, lat5, lng5] = line.stops[i];
      const [, nLat, nLng] = line.stops[i + 1];
      ride += Math.max(MIN_PER_STOP, metresApart(lat5 / 1e5, lng5 / 1e5, nLat / 1e5, nLng / 1e5) / BUS_M_PER_MIN);
      const walkTo = metresApart(at.lat, at.lng, lat5 / 1e5, lng5 / 1e5);
      if (walkTo > maxWalk) continue;
      const totalMin = onFoot(walkTo) + WAIT_MIN + ride + onFoot(line.walkFrom);
      if (best && best.totalMin <= totalMin) continue;
      best = {
        nos: [line.no],
        toward: line.toward,
        board: ko,
        boardIndex: i,
        line,
        alight: line.stops[end][0],
        walkTo,
        walkFrom: line.walkFrom,
        stops: end - i,
        rideMin: Math.max(2, Math.round(ride)),
        totalMin: Math.round(totalMin),
        running: lineRunning(line, nowMin),
      };
    }
    if (best) found.push(best);
  }
  found.sort((a, b) => Number(b.running) - Number(a.running) || a.totalMin - b.totalMin);
  // Three routes from the same stop to the same stop are one option with three numbers.
  const out: BusOption[] = [];
  for (const o of found) {
    if (out.some((x) => x.nos.includes(o.nos[0]))) continue;
    const twin = out.find((x) => x.board === o.board && x.alight === o.alight && x.running === o.running && x.walkTo === o.walkTo);
    if (twin) {
      if (twin.nos.length < 4) twin.nos.push(o.nos[0]);
      continue;
    }
    out.push(o);
  }
  // A ride much slower than the best one is not an alternative.
  const top = out[0];
  return out.filter((o) => o.running === top.running && o.totalMin <= top.totalMin * 1.5 + 8).slice(0, opts.limit ?? 3);
}
