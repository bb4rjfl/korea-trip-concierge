/**
 * Seoul's buses, from the city's own open API (TOPIS, ⓒ서울특별시).
 *
 * This replaces two modules that each got the same thing wrong: they found
 * stops by a piece of a name. "Yongsan Station" matched 용산한신아파트, an
 * apartment block; "Sinsa Station" matched 신사중학교, a school in another
 * neighbourhood — and the traveller was told about a bus stop they had not
 * asked about, twice in a row, after saying so. So:
 *
 *  - A stop is matched by whole names only (one of the names on its sign, or a
 *    station said to be one), and otherwise by where the place is.
 *  - When a bus does not stop at the place, that is the answer, with the
 *    nearest stop it does call at and how far it is.
 *  - Arrivals come from the feed for every bus, both directions. The one used
 *    before lists only low-floor buses, which read as "no arrival" for the rest.
 *  - "Finished for the night" is a state the feed reports, and it is passed on.
 */

import { ENV } from "../env.js";
import { fetchWithTimeout, ExternalApiError } from "../http.js";
import { TtlCache } from "../cache.js";
import { cjkToKorean, normalizeName, similarity } from "../fuzzy.js";
import { resolveStationKo, romanizeText } from "../romanize.js";
import { busStopLabel } from "../stopLabel.js";
import { metresApart, type BusLine, type BusReach } from "../busPick.js";

const BASE = "http://ws.bus.go.kr/api/rest";
const TIMEOUT_MS = 2500;
const STATIC_MS = 6 * 60 * 60_000;

export interface SeoulStop {
  seq: number;
  /** As signed: "신사역.푸른저축은행" names two things at one stop. */
  name: string;
  arsId: string;
  stId: string;
  lat: number;
  lng: number;
  /** The terminus this side of the road is heading for. */
  toward: string;
  first?: string;
  last?: string;
}

export interface SeoulRoute {
  id: string;
  no: string;
}

type Row = Record<string, string | null | undefined>;

/**
 * One call. An empty answer is only believed when the feed says there is
 * nothing (header 4); under load it also sends blanks, and caching one of those
 * would mean "no such bus" for hours.
 */
async function call(path: string, params: Record<string, string>): Promise<Row[]> {
  const qs = new URLSearchParams({ serviceKey: ENV.BUS_API_KEY, resultType: "json", ...params }).toString();
  let why = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 250));
    try {
      const res = await fetchWithTimeout(`${BASE}${path}?${qs}`, {}, TIMEOUT_MS);
      if (!res.ok) {
        why = `HTTP ${res.status}`;
        continue;
      }
      const json = (await res.json()) as { msgHeader?: { headerCd?: string; headerMsg?: string }; msgBody?: { itemList?: Row[] | null } };
      const rows = json.msgBody?.itemList ?? [];
      if (rows.length) return rows;
      if (String(json.msgHeader?.headerCd ?? "") === "4") return [];
      why = json.msgHeader?.headerMsg ?? "empty reply";
    } catch (err) {
      why = err instanceof Error ? err.message : "failed";
    }
  }
  throw new ExternalApiError(`Seoul bus ${path}: ${why}`);
}

const str = (v: unknown): string => String(v ?? "").trim();
const hhmm = (v: unknown): string | undefined => (/^\d{1,2}:\d{2}$/.test(str(v)) ? str(v) : undefined);
const inKorea = (lat: number, lng: number): boolean => lat > 33 && lat < 39 && lng > 124 && lng < 132;

/* ---------------------------- routes and stops ---------------------------- */

const routeCache = new TtlCache<SeoulRoute[]>(STATIC_MS);
const stopsCache = new TtlCache<SeoulStop[]>(STATIC_MS);
const nearCache = new TtlCache<{ arsId: string; name: string; lat: number; lng: number; m: number }[]>(STATIC_MS);
const atStopCache = new TtlCache<SeoulRoute[]>(STATIC_MS);

/** The route with exactly this number, or the ones it may have been meant as. */
export async function findRoute(busNumber: string): Promise<{ route?: SeoulRoute; similar: string[] }> {
  const n = busNumber.trim().replace(/^(?:bus|버스|no\.?|#)\s*/i, "").replace(/\s*번?$/u, "").toUpperCase();
  if (!n) return { similar: [] };
  const all = await routeCache.getOrLoad(`r:${n}`, async () =>
    (await call("/busRouteInfo/getBusRouteList", { strSrch: n }))
      .map((r) => ({ id: str(r.busRouteId), no: str(r.busRouteNm) }))
      .filter((r) => r.id && r.no),
  );
  // Village buses carry their district ("종로13"), and travellers read only the number.
  const route = all.find((r) => r.no.toUpperCase() === n);
  return { route, similar: route ? [] : all.map((r) => r.no).slice(0, 5) };
}

export async function routeStops(routeId: string): Promise<SeoulStop[]> {
  return stopsCache.getOrLoad(`s:${routeId}`, async () =>
    (await call("/busRouteInfo/getStaionByRoute", { busRouteId: routeId }))
      .map((r) => ({
        seq: Number(r.seq) || 0,
        name: str(r.stationNm),
        arsId: str(r.arsId),
        stId: str(r.station),
        lat: Number(r.gpsY),
        lng: Number(r.gpsX),
        toward: str(r.direction),
        first: hhmm(r.beginTm),
        last: hhmm(r.lastTm),
      }))
      // "(가상)" are timing points on the depot run, not places a bus stops.
      .filter((s) => s.stId && s.name && !/가상|미정차/.test(s.name) && inKorea(s.lat, s.lng))
      .sort((a, b) => a.seq - b.seq),
  );
}

/** Bus stops around a point, nearest first. */
export async function stopsNear(lat: number, lng: number, radius: number) {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)},${radius}`;
  return nearCache.getOrLoad(key, async () =>
    (await call("/stationinfo/getStationByPos", { tmX: String(lng), tmY: String(lat), radius: String(radius) }))
      .map((r) => {
        const p = { arsId: str(r.arsId), name: str(r.stationNm), lat: Number(r.gpsY), lng: Number(r.gpsX) };
        return { ...p, m: metresApart(lat, lng, p.lat, p.lng) };
      })
      .filter((s) => s.arsId && s.arsId !== "0" && s.name && !/가상|미정차/.test(s.name) && inKorea(s.lat, s.lng))
      .sort((a, b) => a.m - b.m),
  );
}

/** 143, 4211, N16, M4101, 9401-1, 서초03 — not the driverless and event services. */
const ORDINARY_ROUTE = /^(?:[가-힣]{2,3})?[NM]?\d+(?:-\d+)?$/;

async function routesAt(arsId: string): Promise<SeoulRoute[]> {
  return atStopCache.getOrLoad(`a:${arsId}`, async () =>
    (await call("/stationinfo/getRouteByStation", { arsId }))
      // Type 1 is the airport limousine: another fare, and not a way across town.
      .filter((r) => str(r.busRouteType) !== "1")
      .map((r) => ({ id: str(r.busRouteId), no: str(r.busRouteNm) }))
      .filter((r) => r.id && ORDINARY_ROUTE.test(r.no)),
  );
}

/** The routes at the stops closest to a point — "what does stop here". */
export async function routesServing(at: { lat: number; lng: number }, radius = 300): Promise<string[]> {
  const near = (await stopsNear(at.lat, at.lng, radius)).slice(0, 4);
  const lists = await Promise.all(near.map((s) => routesAt(s.arsId).catch((): SeoulRoute[] => [])));
  return [...new Set(lists.flat().map((r) => r.no))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

/* ------------------------------ stop names -------------------------------- */

/** The separate names on one sign. */
const namesOn = (sign: string): string[] => sign.split(/[.·(),]/).map((s) => s.trim()).filter(Boolean);

/** What follows a station's name on a sign without making it another place: an exit, "in front", a line. */
const STATION_TAIL = /^(?:$|\d+번(?:출구|승강장)|앞|입구|중앙|교차로|사거리|환승센터|버스환승센터|\d*호선|동측|서측|남측|북측|광장)/;

/**
 * Is this stop named after what they said?
 *
 * Whole names only. Every loose match this used to allow put someone at an
 * apartment block that happens to begin with the name of the neighbourhood.
 */
export function stopIsCalled(sign: string, said: string): boolean {
  const q = cjkToKorean(said ?? "").trim();
  if (q.length < 2) return false;
  const station = /\bstation\b|역$|[駅站]\s*$/i.test(said.trim());
  const bare = q.replace(/\s*\b(?:subway |metro )?station\b\s*$/i, "").replace(/\s*\b(?:bus )?stop\b\s*$/i, "").replace(/\s*정류장$/u, "").trim();
  const ko = /[가-힣]/.test(bare) ? bare.replace(/역$/u, "") : resolveStationKo(bare);
  return namesOn(sign).some((name) => {
    if (ko) {
      if (name.startsWith(`${ko}역`)) return STATION_TAIL.test(name.slice(ko.length + 1));
      if (station) return false;
      if (name === ko || name === `${ko}입구` || name === `${ko}앞`) return true;
      // Typed off the sign, in Korean, and long enough to mean only one thing.
      return /[가-힣]/.test(bare) && ko.length >= 3 && name.startsWith(ko);
    }
    if (station) return false;
    const mine = normalizeName(bare);
    if (mine.length < 3) return false;
    return [romanizeText(name), busStopLabel(name).replace(/\s*\([^)]*\)\s*$/, "")].some(
      (en) => normalizeName(en) === mine || (mine.length >= 6 && Math.abs(normalizeName(en).length - mine.length) <= 2 && similarity(en, bare) >= 0.86 && similarity(en, bare) !== 0.9),
    );
  });
}

/* -------------------------------- arrivals -------------------------------- */

export interface BusEta {
  minutes: number;
  stops: number;
  soon: boolean;
  /** The last bus of the day. */
  last: boolean;
}

/** "[막차] 8분후[4번째 전]" → 8 min, 4 stops, last bus. Null for anything that is not a bus on its way. */
export function parseArrmsg(msg: string): BusEta | null {
  const m = (msg ?? "").trim();
  if (!m || /운행종료|출발대기|회차대기|정보없음|점검|우회/.test(m)) return null;
  const last = /막차/.test(m);
  const min = /(\d+)\s*분/.exec(m);
  const sec = /(\d+)\s*초/.exec(m);
  const stops = /\[(\d+)\s*번째/.exec(m);
  if (/곧\s*도착|진입/.test(m) && !min) return { stops: 0, minutes: 0, soon: true, last };
  if (!min && !sec) return null;
  const minutes = min ? Number(min[1]) : 1;
  const n = stops ? Number(stops[1]) : 0;
  return { stops: n, minutes, soon: minutes <= 1 && n <= 1, last };
}

export type BusState = "coming" | "ended" | "waiting" | "unknown";

export interface StopArrival {
  no: string;
  toward: string;
  state: BusState;
  next: BusEta[];
}

/** Every route's next buses at one stop. */
export async function arrivalsAt(arsId: string): Promise<StopArrival[]> {
  const rows = await call("/stationinfo/getStationByUid", { arsId });
  return rows
    .map((r) => {
      const msgs = [str(r.arrmsg1), str(r.arrmsg2)];
      const next = msgs.map(parseArrmsg).filter((x): x is BusEta => Boolean(x));
      const state: BusState = next.length
        ? "coming"
        : /운행종료/.test(msgs[0])
          ? "ended"
          : /출발대기|회차대기/.test(msgs[0])
            ? "waiting"
            : "unknown";
      return { no: str(r.rtNm), toward: str(r.adirection), state, next };
    })
    .filter((a) => a.no);
}

export interface BusAtStop {
  stop: SeoulStop;
  state: BusState;
  next: BusEta[];
}

export type SeoulBusResult =
  | { status: "route_not_found"; similar: string[] }
  /** The bus does not call there. `nearest` is the closest it comes, when we know where "there" is. */
  | { status: "not_served"; routeNo: string; nearest?: { stop: SeoulStop; m: number } }
  | { status: "ok"; routeNo: string; at: BusAtStop[]; /** Matched by position, not by name: how far the stop is. */ walkM?: number };

/** Close enough to a place to be its stop. */
const AT_THE_PLACE_M = 350;

/** One stop per direction: the traveller knows which way they are going, and we do not. */
function perDirection(stops: SeoulStop[], rank: (s: SeoulStop) => number): SeoulStop[] {
  const best = new Map<string, SeoulStop>();
  for (const s of [...stops].sort((a, b) => rank(a) - rank(b))) if (!best.has(s.toward)) best.set(s.toward, s);
  return [...best.values()].sort((a, b) => a.seq - b.seq).slice(0, 2);
}

/** When a numbered bus comes to a place. `where` is the place's position, when it could be found. */
export async function trackSeoulBus(
  busNumber: string,
  place: string,
  where?: { lat: number; lng: number },
): Promise<SeoulBusResult> {
  const { route, similar } = await findRoute(busNumber);
  if (!route) return { status: "route_not_found", similar };
  const stops = await routeStops(route.id);
  const away = (s: SeoulStop): number => (where ? metresApart(where.lat, where.lng, s.lat, s.lng) : 0);

  let picked = perDirection(stops.filter((s) => stopIsCalled(s.name, place)), away);
  let walkM: number | undefined;
  if (!picked.length && where) {
    picked = perDirection(stops.filter((s) => away(s) <= AT_THE_PLACE_M), away);
    if (picked.length) walkM = Math.min(...picked.map(away));
  }
  if (!picked.length) {
    const nearest = where && stops.length ? [...stops].sort((a, b) => away(a) - away(b))[0] : undefined;
    return { status: "not_served", routeNo: route.no, ...(nearest ? { nearest: { stop: nearest, m: away(nearest) } } : {}) };
  }
  const at = await Promise.all(
    picked.map(async (stop): Promise<BusAtStop> => {
      const mine = (await arrivalsAt(stop.arsId).catch((): StopArrival[] => [])).find((a) => a.no === route.no);
      return { stop, state: mine?.state ?? "unknown", next: mine?.next ?? [] };
    }),
  );
  return { status: "ok", routeNo: route.no, at, ...(walkM !== undefined ? { walkM } : {}) };
}

/* ----------------------------- where they are ------------------------------ */

export type SeoulBusPosResult =
  | { status: "route_not_found"; similar: string[] }
  | { status: "no_buses"; routeNo: string; first?: string; last?: string; stops: SeoulStop[] }
  | { status: "ok"; routeNo: string; total: number; stops: SeoulStop[]; byDirection: { toward: string; at: SeoulStop[] }[] };

/** Every bus running a route right now, by the direction it is heading. */
export async function getSeoulBusPositions(busNumber: string): Promise<SeoulBusPosResult> {
  const { route, similar } = await findRoute(busNumber);
  if (!route) return { status: "route_not_found", similar };
  const [stops, rows] = await Promise.all([
    routeStops(route.id),
    call("/buspos/getBusPosByRtid", { busRouteId: route.id }),
  ]);
  const byId = new Map(stops.map((s) => [s.stId, s]));
  const at = rows
    .map((r) => byId.get(str(r.lastStnId)))
    .filter((s): s is SeoulStop => Boolean(s))
    .sort((a, b) => a.seq - b.seq);
  if (!at.length) {
    const timed = stops.find((s) => s.first && s.last);
    return { status: "no_buses", routeNo: route.no, first: timed?.first, last: timed?.last, stops };
  }
  const byDirection: { toward: string; at: SeoulStop[] }[] = [];
  for (const s of at) {
    const group = byDirection.find((g) => g.toward === s.toward);
    if (group) group.at.push(s);
    else byDirection.push({ toward: s.toward, at: [s] });
  }
  return { status: "ok", routeNo: route.no, total: at.length, stops, byDirection };
}

/* --------------------------- every bus to a place -------------------------- */

/** How far from the destination a stop may be and still be its stop. */
const TO_DEST_M = 450;
/** Nobody rides further than this to avoid the subway. */
const MAX_STOPS = 32;

export interface ServerBusLine extends BusLine {
  /** Stop numbers in step with `stops`, for live arrivals. Not sent to the phone. */
  ars: string[];
}

const reachCache = new TtlCache<{ lines: ServerBusLine[] }>(STATIC_MS);

async function pooled<T, R>(items: T[], width: number, work: (t: T) => Promise<R>): Promise<(R | undefined)[]> {
  const out = new Array<R | undefined>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]).catch(() => undefined);
      }
    }),
  );
  return out;
}

/**
 * Every bus that stops at a place, with where it comes from. Depends only on
 * the place, so the same answer serves everyone going there.
 */
export async function busesTo(dest: { lat: number; lng: number }): Promise<{ lines: ServerBusLine[] }> {
  const key = `${dest.lat.toFixed(4)},${dest.lng.toFixed(4)}`;
  const hit = reachCache.get(key);
  if (hit) return hit;
  const stops = (await stopsNear(dest.lat, dest.lng, TO_DEST_M)).slice(0, 14);
  if (!stops.length) return { lines: [] };
  const served = await pooled(stops, 8, (s) => routesAt(s.arsId));
  const routes = new Map<string, SeoulRoute>();
  for (const list of served) for (const r of list ?? []) routes.set(r.id, r);
  const wanted = [...routes.values()].slice(0, 60);
  const sequences = await pooled(wanted, 12, (r) => routeStops(r.id));
  const lines: ServerBusLine[] = [];
  let missed = served.filter((x) => !x).length;
  sequences.forEach((seq, i) => {
    if (!seq) {
      missed++;
      return;
    }
    // Each time the route passes the place, the closest stop of that pass.
    let pass: { i: number; m: number } | undefined;
    const flush = (): void => {
      if (!pass || pass.i === 0) return;
      const from = Math.max(0, pass.i - MAX_STOPS);
      const run = seq.slice(from, pass.i + 1);
      const end = seq[pass.i];
      lines.push({
        no: wanted[i].no,
        toward: end.toward,
        walkFrom: pass.m,
        stops: run.map((s) => [s.name, Math.round(s.lat * 1e5), Math.round(s.lng * 1e5)]),
        ars: run.map((s) => s.arsId),
        ...(end.first && end.last ? { first: end.first, last: end.last } : {}),
      });
    };
    seq.forEach((s, j) => {
      const m = metresApart(dest.lat, dest.lng, s.lat, s.lng);
      if (m <= TO_DEST_M) {
        if (!pass || m < pass.m) pass = { i: j, m };
      } else if (pass) {
        flush();
        pass = undefined;
      }
    });
    flush();
  });
  const reach = { lines };
  // A list with holes in it is good enough to answer with, not to remember.
  if (lines.length && missed === 0) reachCache.set(key, reach);
  return reach;
}

/** The same list without what only the server uses. */
export function forPhone(reach: { lines: ServerBusLine[] }): BusReach {
  return { lines: reach.lines.map(({ ars: _ars, ...line }) => line) };
}
