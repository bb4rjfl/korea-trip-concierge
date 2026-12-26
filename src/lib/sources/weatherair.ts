/**
 * Weather + air quality — powers getWeatherAndAir.
 *
 * Two data.go.kr sources, both on ENV.BUS_API_KEY (one account key covers all
 * data.go.kr APIs we activated):
 *   - KMA short-term forecast (VilageFcstInfoService_2.0/getVilageFcst): needs a
 *     Lambert grid (nx,ny), not lat/lng — we keep a small table for major cities.
 *   - AirKorea by-province realtime (ArpltnInforInqireSvc): PM10/PM2.5 by sido.
 *
 * Real-time air quality + live forecast is exactly the foreigner-relevant,
 * structured signal a plain LLM can't fetch — and fine dust matters a lot here.
 */
import { ENV } from "../env.js";
import { fetchJson } from "../http.js";
import { TtlCache } from "../cache.js";

const KMA_BASE = "http://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst";
const AIR_BASE = "http://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty";

export interface CityGeo {
  nx: number;
  ny: number;
  sido: string; // AirKorea sidoName
  label: string;
}

/** KMA grid (nx,ny) + AirKorea sido for major cities. */
export const CITIES: Record<string, CityGeo> = {
  seoul: { nx: 60, ny: 127, sido: "서울", label: "Seoul" },
  busan: { nx: 98, ny: 76, sido: "부산", label: "Busan" },
  incheon: { nx: 55, ny: 124, sido: "인천", label: "Incheon" },
  daegu: { nx: 89, ny: 90, sido: "대구", label: "Daegu" },
  daejeon: { nx: 67, ny: 100, sido: "대전", label: "Daejeon" },
  gwangju: { nx: 58, ny: 74, sido: "광주", label: "Gwangju" },
  ulsan: { nx: 102, ny: 84, sido: "울산", label: "Ulsan" },
  sejong: { nx: 66, ny: 103, sido: "세종", label: "Sejong" },
  jeju: { nx: 52, ny: 38, sido: "제주", label: "Jeju" },
  suwon: { nx: 60, ny: 121, sido: "경기", label: "Suwon" },
  gangneung: { nx: 92, ny: 131, sido: "강원", label: "Gangneung" },
  jeonju: { nx: 63, ny: 89, sido: "전북", label: "Jeonju" },
  gyeongju: { nx: 100, ny: 91, sido: "경북", label: "Gyeongju" },
};

const KO_ALIAS: Record<string, string> = {
  서울: "seoul", 부산: "busan", 인천: "incheon", 대구: "daegu", 대전: "daejeon",
  광주: "gwangju", 울산: "ulsan", 세종: "sejong", 제주: "jeju", 수원: "suwon",
  강릉: "gangneung", 전주: "jeonju", 경주: "gyeongju",
};

/** Resolve a city name (English or Korean) to its geo entry. Defaults to Seoul. */
export function resolveCity(name?: string): CityGeo {
  const raw = (name ?? "").trim().toLowerCase();
  if (!raw) return CITIES.seoul;
  if (CITIES[raw]) return CITIES[raw];
  const ko = KO_ALIAS[(name ?? "").trim()];
  if (ko && CITIES[ko]) return CITIES[ko];
  const hit = Object.values(CITIES).find((c) => c.label.toLowerCase() === raw);
  return hit ?? CITIES.seoul;
}

/** Whether a given name actually resolves to a known city (vs the Seoul default).
 *  Lets the tool warn instead of silently showing Seoul for a typo/unknown (Y8). */
export function recognizesCity(name?: string): boolean {
  const raw = (name ?? "").trim().toLowerCase();
  if (!raw) return true; // no city given → Seoul default is intentional
  if (CITIES[raw]) return true;
  if (KO_ALIAS[(name ?? "").trim()]) return true;
  return Object.values(CITIES).some((c) => c.label.toLowerCase() === raw);
}

// ---------- Weather ----------

export interface Weather {
  tempC?: number;
  sky?: string;
  precip?: string;
  rainProb?: number;
  when?: string;
  tomorrow?: DayOutlook;
}

/** Tomorrow at a glance — enough to decide what to pack and whether to go outdoors. */
export interface DayOutlook {
  date: string;
  minC?: number;
  maxC?: number;
  sky?: string;
  precip?: string;
  rainProb?: number;
}

const SKY: Record<string, string> = { "1": "Clear", "3": "Partly cloudy", "4": "Cloudy" };
const PTY: Record<string, string> = { "0": "", "1": "Rain", "2": "Rain/Snow", "3": "Snow", "4": "Showers", "5": "Drizzle", "6": "Drizzle/Snow", "7": "Snow flurries" };

interface FcstItem {
  category?: string;
  fcstDate?: string;
  fcstTime?: string;
  fcstValue?: string;
}

/** Pick the earliest forecast slot and extract TMP/SKY/PTY/POP. */
export function parseWeather(all: FcstItem[], from = ""): Weather {
  if (!Array.isArray(all) || all.length === 0) return {};
  // A forecast kept from earlier in the day starts in the past: read it from `from` on.
  const ahead = from ? all.filter((it) => `${it.fcstDate ?? ""}${it.fcstTime ?? ""}` >= from) : all;
  const items = ahead.length ? ahead : all;
  const key = (it: FcstItem) => `${it.fcstDate ?? ""}${it.fcstTime ?? ""}`;
  const earliest = items.reduce((min, it) => (key(it) < min ? key(it) : min), key(items[0]));
  const slot = items.filter((it) => key(it) === earliest);
  const val = (cat: string) => slot.find((it) => it.category === cat)?.fcstValue;
  const tmp = val("TMP") ?? val("T1H"); // T1H: the same reading in the next-hours feed
  const sky = val("SKY");
  const pty = val("PTY");
  const pop = val("POP");
  return {
    tempC: tmp != null && tmp !== "" ? Number(tmp) : undefined,
    sky: sky != null ? SKY[sky] : undefined,
    precip: pty != null && PTY[pty] ? PTY[pty] : undefined,
    rainProb: pop != null && pop !== "" ? Number(pop) : undefined,
    when: earliest ? `${earliest.slice(0, 8)} ${earliest.slice(8, 10)}:00` : undefined,
  };
}

/** Tomorrow's date in KST as the YYYYMMDD the KMA feed uses. */
function tomorrowYmd(): string {
  const k = new Date(Date.now() + 9 * 3600_000 + 24 * 3600_000);
  return `${k.getUTCFullYear()}${String(k.getUTCMonth() + 1).padStart(2, "0")}${String(k.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Summarize tomorrow from the same forecast payload. A visitor planning the next
 * day needs the range and the chance of rain, not 24 hourly rows — and the daily
 * TMN/TMX rows the feed publishes are exactly that, when they are present.
 */
export function parseTomorrow(items: FcstItem[], ymd = tomorrowYmd()): DayOutlook | undefined {
  const rows = (items ?? []).filter((it) => it.fcstDate === ymd);
  if (!rows.length) return undefined;
  const nums = (cat: string) =>
    rows.filter((it) => it.category === cat).map((it) => Number(it.fcstValue)).filter((n) => Number.isFinite(n));
  const temps = nums("TMP");
  const minC = nums("TMN")[0] ?? (temps.length ? Math.min(...temps) : undefined);
  const maxC = nums("TMX")[0] ?? (temps.length ? Math.max(...temps) : undefined);
  // Sky at midday reads as "what tomorrow is like" better than an average would.
  const at = (cat: string, time: string) => rows.find((it) => it.category === cat && it.fcstTime === time)?.fcstValue;
  const skyCode = at("SKY", "1200") ?? at("SKY", "1500") ?? rows.find((it) => it.category === "SKY")?.fcstValue;
  const ptyCodes = rows.filter((it) => it.category === "PTY").map((it) => it.fcstValue ?? "0");
  const pty = ptyCodes.find((c) => c !== "0" && PTY[c]);
  // Daytime hours only: a 70% chance at 3am is not what stops a day of sightseeing.
  const day = rows.filter((it) => it.category === "POP" && it.fcstTime! >= "0600" && it.fcstTime! <= "2100");
  const pops = day.map((it) => Number(it.fcstValue)).filter((n) => Number.isFinite(n));
  return {
    date: ymd,
    minC,
    maxC,
    sky: skyCode != null ? SKY[skyCode] : undefined,
    precip: pty ? PTY[pty] : undefined,
    rainProb: pops.length ? Math.max(...pops) : undefined,
  };
}

const weatherCache = new TtlCache<Weather>(10 * 60_000);

/** KMA base_date/base_time: latest published slot in KST (10-min buffer). */
function baseSlot(): { date: string; time: string } {
  const k = new Date(Date.now() + 9 * 3600_000); // KST wall clock via UTC getters
  const ymd = (d: Date) =>
    `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  const mins = k.getUTCHours() * 60 + k.getUTCMinutes();
  const slots = [23, 20, 17, 14, 11, 8, 5, 2];
  const slot = slots.find((s) => mins >= s * 60 + 10);
  if (slot === undefined) {
    const y = new Date(k.getTime() - 24 * 3600_000);
    return { date: ymd(y), time: "2300" };
  }
  return { date: ymd(k), time: String(slot).padStart(2, "0") + "00" };
}

const NOW_BASE = "http://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtFcst";

const kst = (ms: number): { ymd: string; hour: string; minute: number } => {
  const s = new Date(ms + 9 * 3600_000).toISOString();
  return { ymd: s.slice(0, 10).replace(/-/g, ""), hour: s.slice(11, 13), minute: Number(s.slice(14, 16)) };
};

/** One call to the agency. A refusal is thrown, never read as "no forecast". */
async function kmaItems(base: string, city: CityGeo, date: string, time: string, rows: number): Promise<FcstItem[]> {
  const sp = new URLSearchParams({
    serviceKey: ENV.BUS_API_KEY,
    dataType: "JSON",
    numOfRows: String(rows),
    pageNo: "1",
    base_date: date,
    base_time: time,
    nx: String(city.nx),
    ny: String(city.ny),
  });
  const json = await fetchJson<{ response?: { body?: { items?: { item?: FcstItem[] } } } }>(`${base}?${sp}`);
  const items = json.response?.body?.items?.item ?? [];
  if (!items.length) throw new Error("the weather agency sent no forecast");
  return items;
}

/** The next six hours, issued at half past and published by a quarter to. */
async function nextHours(city: CityGeo): Promise<FcstItem[]> {
  const now = Date.now();
  const t = kst(kst(now).minute >= 46 ? now : now - 3600_000);
  return kmaItems(NOW_BASE, city, t.ymd, `${t.hour}30`, 60);
}

/**
 * The days ahead, kept from the last time the agency gave them.
 *
 * This feed has a daily quota, and the key is shared: another service collects
 * the whole country with it eight times a day, so from about 18:17 every request
 * was refused until midnight and the weather vanished from every evening answer.
 * The afternoon's forecast still covers tonight and tomorrow, so it is kept.
 */
const ahead = new Map<string, { slot: string; at: number; items: FcstItem[] }>();
const KEEP_AHEAD_MS = 20 * 3600_000;

async function daysAhead(city: CityGeo): Promise<FcstItem[]> {
  const key = `${city.nx},${city.ny}`;
  const { date, time } = baseSlot();
  const had = ahead.get(key);
  if (had?.slot === date + time) return had.items;
  try {
    const items = await kmaItems(KMA_BASE, city, date, time, 900); // enough rows to reach tomorrow
    ahead.set(key, { slot: date + time, at: Date.now(), items });
    return items;
  } catch (err) {
    if (had && Date.now() - had.at < KEEP_AHEAD_MS) return had.items;
    throw err;
  }
}

/** Collect the days ahead for every city we cover, while the quota lasts. */
export async function warmForecasts(): Promise<void> {
  for (const city of Object.values(CITIES)) await daysAhead(city).catch(() => undefined);
}

export async function getWeather(city: CityGeo): Promise<Weather> {
  return weatherCache.getOrLoad(`w:${city.nx},${city.ny}`, async () => {
    const [soon, later] = await Promise.allSettled([nextHours(city), daysAhead(city)]);
    if (soon.status === "rejected" && later.status === "rejected") throw soon.reason;
    const t = kst(Date.now());
    const from = `${t.ymd}${t.hour}00`;
    const near = soon.status === "fulfilled" ? parseWeather(soon.value, from) : {};
    const far = later.status === "fulfilled" ? parseWeather(later.value, from) : {};
    return {
      ...far,
      ...Object.fromEntries(Object.entries(near).filter(([, v]) => v !== undefined)),
      // The near feed knows whether it is raining, including that it is not.
      precip: near.tempC !== undefined ? near.precip : far.precip,
      tomorrow: later.status === "fulfilled" ? parseTomorrow(later.value) : undefined,
    };
  });
}

// ---------- Air quality ----------

export interface Air {
  pm10?: number;
  pm25?: number;
  grade: string;
  advisory: string;
  dataTime?: string;
  stations: number;
}

interface AirItem {
  pm10Value?: string;
  pm25Value?: string;
  dataTime?: string;
}

const GRADES = ["Good", "Moderate", "Unhealthy", "Very unhealthy"];
const ADVISORY = [
  "Great air — enjoy the outdoors.",
  "Air is okay for most activities.",
  "Sensitive groups should limit time outside; a mask helps.",
  "Avoid prolonged outdoor activity and wear a KF mask.",
];

/** Korean PM breakpoints → 0..3 grade index. */
function pm10Grade(v: number): number {
  return v <= 30 ? 0 : v <= 80 ? 1 : v <= 150 ? 2 : 3;
}
function pm25Grade(v: number): number {
  return v <= 15 ? 0 : v <= 35 ? 1 : v <= 75 ? 2 : 3;
}

const num = (s?: string): number | undefined => {
  if (s == null || s === "" || s === "-") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};
const avg = (xs: number[]): number | undefined =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined;

/** Aggregate by-station readings into a city-wide PM10/PM2.5 + worst grade. */
export function parseAir(items: AirItem[]): Air {
  const arr = Array.isArray(items) ? items : [];
  const pm10s = arr.map((i) => num(i.pm10Value)).filter((n): n is number => n != null);
  const pm25s = arr.map((i) => num(i.pm25Value)).filter((n): n is number => n != null);
  const pm10 = avg(pm10s);
  const pm25 = avg(pm25s);
  const grades = [pm10 != null ? pm10Grade(pm10) : -1, pm25 != null ? pm25Grade(pm25) : -1];
  const gi = Math.max(0, ...grades);
  return {
    pm10,
    pm25,
    grade: GRADES[gi],
    advisory: ADVISORY[gi],
    dataTime: arr.find((i) => i.dataTime)?.dataTime,
    stations: Math.max(pm10s.length, pm25s.length),
  };
}

const airCache = new TtlCache<Air>(20 * 60_000);

export async function getAir(city: CityGeo): Promise<Air> {
  return airCache.getOrLoad(`a:${city.sido}`, async () => {
    const sp = new URLSearchParams({
      serviceKey: ENV.BUS_API_KEY,
      returnType: "json",
      numOfRows: "100",
      pageNo: "1",
      sidoName: city.sido,
      ver: "1.0",
    });
    const json = await fetchJson<{ response?: { body?: { items?: AirItem[] } } }>(`${AIR_BASE}?${sp}`);
    return parseAir(json.response?.body?.items ?? []);
  });
}

// ---------- Weather warnings (기상특보) ----------
// KMA WthrWrnInfoService/getPwnStatus → currently-active special-weather warnings
// nationwide (the t6 field). Warning types are a fixed vocabulary, so we map them
// to English (curated mapping, not free translation) — typhoon/heavy-rain alerts
// are high-value safety info for a foreign visitor.

const WRN_BASE = "http://apis.data.go.kr/1360000/WthrWrnInfoService/getPwnStatus";

const WARN_TYPE: [RegExp, string][] = [
  [/태풍/, "Typhoon"],
  [/호우/, "Heavy rain"],
  [/대설/, "Heavy snow"],
  [/한파/, "Cold wave"],
  [/폭염/, "Heat wave"],
  [/강풍/, "Strong wind"],
  [/풍랑/, "High seas"],
  [/건조/, "Dry/fire risk"],
  [/황사/, "Yellow dust"],
  [/(폭풍)?해일/, "Storm surge"],
  [/안개/, "Dense fog"],
];
const WARN_LEVEL: [RegExp, string][] = [
  [/경보/, "warning"],
  [/주의보/, "advisory"],
];

/** Parse the t6 "active warnings" text into deduped English "Type level" labels. */
/**
 * Korean names of the cities we serve, so a warning can be matched to the place
 * the visitor actually asked about. The feed lists affected regions on each
 * warning line; discarding them made Seoul, Busan and Jeju show an identical
 * five-warning block — including a heat-wave warning at 28°C under cloud.
 */
const CITY_KO: Record<string, RegExp> = {
  Seoul: /서울/,
  Busan: /부산/,
  Incheon: /인천/,
  Daegu: /대구/,
  Daejeon: /대전|세종/,
  Gwangju: /광주|전남/,
  Ulsan: /울산/,
  Jeju: /제주/,
  Suwon: /경기|수원/,
  Gangneung: /강원|강릉/,
  Jeonju: /전북|전주/,
  Gyeongju: /경북|경주/,
};

export function parseAlerts(t6?: string, city?: string): string[] {
  const text = (t6 ?? "").trim();
  if (!text || /없\s*음/.test(text)) return [];
  const where = city ? CITY_KO[city] : undefined;
  const out = new Set<string>();
  for (const line of text.split(/\n|o\s/)) {
    const s = line.trim();
    if (!s) continue;
    // Keep a warning only when it names this city (or is genuinely nationwide).
    if (where && !where.test(s) && !/전국/.test(s)) continue;
    const type = WARN_TYPE.find(([re]) => re.test(s));
    const level = WARN_LEVEL.find(([re]) => re.test(s));
    if (type) out.add(`${type[1]} ${level ? level[1] : "alert"}`);
  }
  return [...out];
}

interface PwnItem {
  t6?: string; // current active warnings
  other?: string;
}
const alertCache = new TtlCache<string[]>(15 * 60_000);

/** Currently-active weather warnings nationwide (English labels). Best-effort. */
export async function getWeatherAlerts(city?: string): Promise<string[]> {
  return alertCache.getOrLoad(`alerts:${city ?? "all"}`, async () => {
    const sp = new URLSearchParams({
      serviceKey: ENV.BUS_API_KEY,
      dataType: "JSON",
      numOfRows: "10",
      pageNo: "1",
    });
    const json = await fetchJson<{ response?: { body?: { items?: { item?: PwnItem[] } } } }>(`${WRN_BASE}?${sp}`);
    const items = json.response?.body?.items?.item ?? [];
    const t6 = items.map((i) => i.t6 ?? "").join("\n");
    return parseAlerts(t6, city);
  });
}
