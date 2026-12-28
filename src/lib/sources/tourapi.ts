/**
 * Korea Tourism Organization TourAPI — English service (EngService2).
 * Powers searchPlaceForeigner, findForeignerFriendlyStore, getNowInfo.
 *
 * Why this source: EngService2 returns titles/addresses already in English —
 * ideal for foreign visitors — which a plain LLM cannot pull live/structured.
 *
 * Uses the data.go.kr DECODING service key (ENV.TOUR_API_KEY); URLSearchParams
 * encodes it exactly once. Responses are cached (TtlCache) and time-bounded
 * (fetchJson → 2.5s + 1 retry) to protect p99.
 *
 * NOTE(verify-live): field names below follow the documented EngService2 schema.
 * Confirm against a live response once TOUR_API_KEY is issued; parser is locked
 * by test/sources.test.ts fixtures so any drift surfaces immediately.
 */
import { ENV } from "../env.js";
import { portalJson } from "./dataGoKr.js";
import { TtlCache } from "../cache.js";
import { romanizeHangul } from "../romanize.js";
import { writtenAs } from "./poi.js";

const API_HOST = "http://apis.data.go.kr/B551011";
const MOBILE_APP = "KoreaTripConcierge";

/** Supported content languages — one TourAPI service per language (U4). */
export type Lang = "en" | "ja" | "zh" | "ko";

/** language → TourAPI service path (all on the same TOUR_API_KEY). */
const SERVICE: Record<Lang, string> = {
  en: "EngService2",
  ja: "JpnService2",
  zh: "ChsService2", // Chinese (Simplified)
  ko: "KorService2",
};

/** Foreign services (en/ja/zh) share one content-type numbering… */
const CONTENT_TYPE_FOREIGN: Record<string, number> = {
  attraction: 76,
  culture: 78,
  festival: 85,
  course: 75,
  leisure: 77,
  accommodation: 80,
  shopping: 79,
  food: 82,
  cafe: 82,
  restaurant: 82,
};
/** …while the Korean service uses the original numbering. */
const CONTENT_TYPE_KOR: Record<string, number> = {
  attraction: 12,
  culture: 14,
  festival: 15,
  course: 25,
  leisure: 28,
  accommodation: 32,
  shopping: 38,
  food: 39,
  cafe: 39,
  restaurant: 39,
};

export function normalizeLang(input?: string): Lang {
  const v = (input ?? "").toLowerCase();
  if (v === "ja" || v === "jp" || v === "japanese") return "ja";
  if (v === "zh" || v === "cn" || v === "chinese" || v === "zh-cn") return "zh";
  if (v === "ko" || v === "kr" || v === "korean") return "ko";
  return "en";
}

function contentTypeFor(lang: Lang, category: string): number | undefined {
  const map = lang === "ko" ? CONTENT_TYPE_KOR : CONTENT_TYPE_FOREIGN;
  return map[category.toLowerCase()];
}

export interface Place {
  title: string;
  address: string;
  tel?: string;
  image?: string;
  mapx?: number;
  mapy?: number;
  contentId?: string;
  contentTypeId?: string;
}

/** A refused or failed request is an error here, never an empty list to be remembered. */
const tour = async <T>(url: string): Promise<T> => (await portalJson(url, 2500, 2)) as T;

const A_DAY = 24 * 60 * 60_000;
const cache = new TtlCache<Place[]>(5 * 60_000, A_DAY); // tourism data is fairly static

/** Raw EngService2 item shape (subset we use). */
interface RawItem {
  title?: string;
  addr1?: string;
  addr2?: string;
  tel?: string;
  firstimage?: string;
  firstimage2?: string;
  mapx?: string;
  mapy?: string;
  contentid?: string;
  contenttypeid?: string;
  /** The board's own classification, new and old. */
  lclsSystm3?: string;
  cat3?: string;
}

interface TourApiResponse {
  response?: {
    header?: { resultCode?: string; resultMsg?: string };
    body?: {
      items?: { item?: RawItem[] | RawItem } | "";
      totalCount?: number;
    };
  };
}

/**
 * Clean a TourAPI English title for Markdown output. EngService titles often
 * carry a trailing Korean name in parentheses and bracketed tags, e.g.
 * "...Flagship Store [Tax Refund Shop](앤더슨벨 …)" — the `[x](y)` shape renders
 * as a broken link and the Hangul is unreadable for our users. Strip any
 * parenthetical containing Hangul so what remains is clean English.
 */
export function cleanTitle(t?: string, lang: Lang = "en"): string {
  let s = (t ?? "").replace(/\s*\[[^\]]*\]/g, ""); // bracketed tags e.g. "[Tax Refund Shop]"
  // Strip Korean parentheticals only for non-Korean output (for the Korean
  // service the whole title is Korean and should be kept).
  if (lang !== "ko") s = s.replace(/\s*[(（][^()（）]*[가-힣][^()（）]*[)）]/g, "");
  return s.replace(/\s{2,}/g, " ").trim();
}

/**
 * Normalize a TourAPI body into Place[]. data.go.kr quirks handled:
 * - `items` is "" (empty string) when there are no results
 * - `items.item` is a single object (not an array) when exactly one result
 */
export function parsePlaces(json: TourApiResponse, lang: Lang = "en"): Place[] {
  // data.go.kr returns "" (falsy) for empty results — caught by `!items`.
  const items = json.response?.body?.items;
  if (!items || !items.item) return [];
  const arr = Array.isArray(items.item) ? items.item : [items.item];
  return arr.map((it) => {
    let title = cleanTitle(it.title, lang);
    let address = [it.addr1, it.addr2].filter(Boolean).join(" ").trim();
    // The Korean service (KorService2) has ~3× the data but Korean text — romanize
    // names/addresses so an English-first reader can use them (D-005 coverage,
    // names become pronounceable & match storefront signs; "이름 (Romanized)").
    if (lang === "ko") {
      const roman = romanizeHangul(title);
      if (roman && roman !== title) title = `${roman} (${title})`;
      const ko = address;
      address = romanizeHangul(address);
      writtenAs(address, ko);
    }
    return {
      title,
      address,
      tel: it.tel?.trim() || undefined,
      image: it.firstimage?.trim() || it.firstimage2?.trim() || undefined,
      mapx: it.mapx ? Number(it.mapx) : undefined,
      mapy: it.mapy ? Number(it.mapy) : undefined,
      contentId: it.contentid,
      contentTypeId: it.contenttypeid,
    };
  });
}

/** A raw item and page, for the listings the phone keeps a copy of (sightsIndex.ts). */
export type { RawItem as TourRawItem, TourApiResponse };

/** The request URL for one TourAPI operation. */
export function tourUrl(operation: string, params: Record<string, string>, lang: Lang): string {
  return buildUrl(operation, params, lang);
}

function buildUrl(operation: string, params: Record<string, string>, lang: Lang): string {
  // Paging and ordering belong to the list operations. The *Service2 gateway
  // rejects them on a detail lookup outright — "INVALID_REQUEST_PARAMETER_ERROR
  // (arrange)" — which is how detailIntro2 came to return no opening hours for
  // anything, silently, from the day the services moved to version 2.
  const list: Record<string, string> = /^detail/.test(operation)
    ? {}
    : { numOfRows: "8", pageNo: "1", arrange: "O" }; // by title (the *Service2 GW rejects listYN — verified live)
  const sp = new URLSearchParams({
    serviceKey: ENV.TOUR_API_KEY,
    MobileOS: "ETC",
    MobileApp: MOBILE_APP,
    _type: "json",
    ...list,
    ...params,
  });
  return `${API_HOST}/${SERVICE[lang]}/${operation}?${sp.toString()}`;
}

export interface SearchOptions {
  keyword: string;
  category?: string;
  limit?: number;
  language?: Lang;
}

/**
 * Re-rank results by NAME match only — accuracy-first, no type guessing:
 * exact title > prefix > contains > original order (e.g. "Gyeongbokgung" floats
 * "Gyeongbokgung Palace" above "Andersson Bell Gyeongbokgung Store"). When the
 * remaining ambiguity is about *kind of place* (palace vs restaurant), the tool
 * layer asks the user instead of guessing (see getNowInfo). Pure/deterministic (A).
 */
export function rankPlaces(places: Place[], keyword: string): Place[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return places;
  const score = (p: Place): number => {
    const t = p.title.toLowerCase();
    if (t === q) return 100;
    if (t.startsWith(q)) return 50;
    if (t.includes(q)) return 20;
    return 0;
  };
  // Stable sort: equal scores keep TourAPI's original order.
  return places
    .map((p, i) => ({ p, i, s: score(p) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
}

/** Keyword search (searchKeyword2) in the requested language. Cached + time-bounded. */
export async function searchPlaces(opts: SearchOptions): Promise<Place[]> {
  const lang = opts.language ?? "en";
  const ctype = opts.category ? contentTypeFor(lang, opts.category) : undefined;
  const key = `kw:${lang}:${opts.keyword}:${ctype ?? ""}`;
  const params: Record<string, string> = { keyword: opts.keyword };
  if (ctype) params.contentTypeId = String(ctype);

  const places = await cache.getOrLoad(key, async () => {
    const json = await tour<TourApiResponse>(buildUrl("searchKeyword2", params, lang));
    return parsePlaces(json, lang);
  });
  const ranked = rankPlaces(places, opts.keyword);
  return typeof opts.limit === "number" ? ranked.slice(0, opts.limit) : ranked;
}

export interface NearbyOptions {
  lat: number;
  lng: number;
  radius?: number; // meters (default 1000)
  category?: string;
  limit?: number;
  language?: Lang;
}

/**
 * Radius search (locationBasedList2) around coordinates, distance-sorted (C).
 * Better coverage than title-keyword search for "<food> near <area>" — pairs
 * with the curated coord index. Returns [] when the area has no nearby listings.
 */
export async function searchPlacesNearby(opts: NearbyOptions): Promise<Place[]> {
  const lang = opts.language ?? "en";
  const ctype = opts.category ? contentTypeFor(lang, opts.category) : undefined;
  const radius = opts.radius ?? 1000;
  const key = `loc:${lang}:${opts.lng.toFixed(4)},${opts.lat.toFixed(4)}:${ctype ?? ""}:${radius}:${opts.limit ?? 8}`;
  const params: Record<string, string> = {
    mapX: String(opts.lng),
    mapY: String(opts.lat),
    radius: String(radius),
    arrange: "E", // by distance
    // The shared default is 8 rows, which is right for a search result and far
    // too few when the caller is building a candidate pool.
    numOfRows: String(Math.max(8, Math.min(opts.limit ?? 8, 100))),
  };
  if (ctype) params.contentTypeId = String(ctype);

  const places = await cache.getOrLoad(key, async () => {
    const json = await tour<TourApiResponse>(buildUrl("locationBasedList2", params, lang));
    return parsePlaces(json, lang);
  });
  return typeof opts.limit === "number" ? places.slice(0, opts.limit) : places;
}

/**
 * Try several keyword candidates in order, returning the first non-empty result.
 * searchKeyword2 matches the keyword against the TITLE, so a combined phrase like
 * "cafe Hongdae" often misses — falling back to "Hongdae" then "cafe" recovers
 * useful results instead of showing "no places found".
 */
export async function searchPlacesAny(
  keywords: string[],
  opts: { category?: string; limit?: number; language?: Lang } = {},
): Promise<Place[]> {
  const seen = new Set<string>();
  for (const kw of keywords.map((k) => k.trim()).filter(Boolean)) {
    if (seen.has(kw)) continue;
    seen.add(kw);
    const places = await searchPlaces({
      keyword: kw,
      category: opts.category,
      limit: opts.limit,
      language: opts.language,
    });
    if (places.length) return places;
  }
  return [];
}

/** Best-match single place for a free-text name (for hours/route lookups). */
export async function searchTopPlace(keyword: string, language: Lang = "en"): Promise<Place | undefined> {
  const places = await searchPlaces({ keyword, limit: 1, language });
  return places[0];
}

export interface PlaceIntro {
  hours?: string;
  closedDays?: string;
  contact?: string;
}

/**
 * Type-specific intro fields per EngService2 content type. Field names differ by
 * type (food vs attraction vs shopping …); we probe the candidates and take the
 * first non-empty. NOTE(verify-live): confirm field names against a live
 * detailIntro2 response when the key is issued.
 */
const HOURS_FIELDS = ["opentimefood", "usetime", "opentime", "usetimeculture", "checkintime"];
const CLOSED_FIELDS = ["restdatefood", "restdate", "restdateculture", "restdateshopping"];
const CONTACT_FIELDS = ["infocenterfood", "infocenter", "infocenterculture", "infocentershopping"];

function firstField(raw: Record<string, unknown>, fields: string[]): string | undefined {
  for (const f of fields) {
    const v = raw[f];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

const introCache = new TtlCache<PlaceIntro>(30 * 60_000, A_DAY);

/** detailIntro2 — opening hours / closed days for a known content id. */
export async function getPlaceIntro(
  contentId: string,
  contentTypeId: string,
  language: Lang = "en",
): Promise<PlaceIntro> {
  return introCache.getOrLoad(`intro:${language}:${contentId}`, async () => {
    const url = buildUrl("detailIntro2", { contentId, contentTypeId }, language);
    const json = await tour<{ response?: { body?: { items?: { item?: unknown } | "" } } }>(url);
    const itemsNode = json.response?.body?.items; // "" when empty (falsy)
    const item = itemsNode ? (itemsNode as { item?: unknown }).item : undefined;
    const raw = (Array.isArray(item) ? item[0] : item) as Record<string, unknown> | undefined;
    if (!raw) return {};
    return {
      hours: firstField(raw, HOURS_FIELDS),
      closedDays: firstField(raw, CLOSED_FIELDS),
      contact: firstField(raw, CONTACT_FIELDS),
    };
  });
}

/** One listing in full: what it is, when it is open, where it is. */
export interface PlaceDetail {
  title: string;
  overview?: string;
  address?: string;
  image?: string;
  homepage?: string;
  hours?: string;
  closedDays?: string;
  contact?: string;
  lat?: number;
  lng?: number;
}

const detailCache = new TtlCache<PlaceDetail | undefined>(30 * 60_000, A_DAY);

/** TourAPI text carries HTML — line breaks, links, entities. */
function plain(s?: string): string | undefined {
  const t = (s ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s{2,}/g, " ")
    .trim();
  return t || undefined;
}

/** A few sentences, cut where a sentence ends rather than mid-word. */
function firstSentences(text: string | undefined, max = 420): string | undefined {
  if (!text || text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("다. "), cut.lastIndexOf("。"), cut.lastIndexOf("! "));
  return end > max * 0.5 ? cut.slice(0, end + 1).trim() : `${cut.replace(/\s+\S*$/, "")}…`;
}

/**
 * One listing, in detail — detailCommon2 for what it is, detailIntro2 for when
 * it is open. For the phone's "tell me about this one" on a sight it listed:
 * the id is exact, so there is no search to get wrong.
 */
export async function getPlaceDetail(contentId: string, language: Lang, contentTypeId?: string): Promise<PlaceDetail | undefined> {
  return detailCache.getOrLoad(`detail:${language}:${contentId}`, async () => {
    const json = await tour<{ response?: { body?: { items?: { item?: unknown } | "" } } }>(
      buildUrl("detailCommon2", { contentId }, language),
    );
    const node = json.response?.body?.items;
    const item = node ? (node as { item?: unknown }).item : undefined;
    const raw = (Array.isArray(item) ? item[0] : item) as Record<string, string> | undefined;
    if (!raw?.title) return undefined;
    const type = contentTypeId || raw.contenttypeid;
    const intro = type ? await getPlaceIntro(contentId, type, language).catch(() => ({}) as PlaceIntro) : ({} as PlaceIntro);
    const homepage = /href="([^"]+)"/.exec(raw.homepage ?? "")?.[1] ?? plain(raw.homepage);
    return {
      title: cleanTitle(raw.title, "ko"),
      overview: firstSentences(plain(raw.overview)),
      address: plain([raw.addr1, raw.addr2].filter(Boolean).join(" ")),
      // The image host serves https too; an http image on an https page is blocked or warned about.
      image: (raw.firstimage?.trim() || raw.firstimage2?.trim() || "").replace(/^http:\/\//, "https://") || undefined,
      homepage: homepage && /^(https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(homepage) ? homepage : undefined,
      hours: plain(intro.hours),
      closedDays: plain(intro.closedDays),
      contact: plain(intro.contact),
      lat: raw.mapy ? Number(raw.mapy) : undefined,
      lng: raw.mapx ? Number(raw.mapx) : undefined,
    };
  });
}

/** A dated event, from the tourism board's festival service. */
export interface Festival extends Place {
  startDate: string; // YYYYMMDD
  endDate: string;
}

const festivalCache = new TtlCache<Festival[]>(60 * 60_000, 7 * A_DAY); // dates move slowly

/**
 * Festivals and events running around a given date.
 *
 * "What's on while I'm here?" is one of the first things a visitor asks and one
 * of the few where the tourism board's data is unambiguously the best source:
 * dated, nationwide, already translated, and updated by the organisers. The
 * keyword search we had could not answer it — a festival is defined by when it
 * runs, not by what it is called.
 *
 * Source: 한국관광공사 TourAPI searchFestival2 (ⓒ한국관광공사).
 */
export async function searchFestivals(opts: {
  /** YYYYMMDD; events still running on this date, or starting after it. */
  from: string;
  /** YYYYMMDD; not starting after it. Sixty days on when left out. */
  to?: string;
  language?: Lang;
  limit?: number;
}): Promise<Festival[]> {
  const lang = opts.language ?? "en";
  const limit = opts.limit ?? 6;
  // Look back a month so events already under way are included, not just ones
  // that start today — most festivals a visitor can attend are mid-run. From the
  // first of that month, so one list serves every date in this one.
  const since = `${shiftYmd(opts.from, -35).slice(0, 6)}01`;
  const all = await festivalCache.getOrLoad(`fest:${lang}:${since}`, async () => {
    const json = await tour<TourApiResponse>(buildUrl("searchFestival2", { eventStartDate: since, numOfRows: "400", arrange: "A" }, lang));
    const places = parsePlaces(json, lang);
    const raw = json.response?.body?.items;
    const rawArr = !raw || !raw.item ? [] : Array.isArray(raw.item) ? raw.item : [raw.item];
    return places.map((place, i) => {
      const it = rawArr[i] as (RawItem & { eventstartdate?: string; eventenddate?: string }) | undefined;
      return { ...place, startDate: String(it?.eventstartdate ?? ""), endDate: String(it?.eventenddate ?? "") };
    });
  });
  return all
    .filter((f) => f.endDate >= opts.from && f.startDate <= (opts.to ?? shiftYmd(opts.from, 60)))
    // A twelve-month "Saturday performance" programme is technically an event
    // running today, and it is not what someone means by "what's on while I'm
    // here". Short, dated festivals lead; standing programmes fill the tail.
    .sort((a, b) => {
      const span = (f: Festival): number => Math.max(0, daysBetween(f.startDate, f.endDate));
      const isFestival = (f: Festival): number => (span(f) <= 45 ? 0 : 1);
      // Asked about a month: what runs through it before what ends on its third day.
      const days = (f: Festival): number =>
        opts.to ? daysBetween(f.startDate > opts.from ? f.startDate : opts.from, f.endDate < opts.to ? f.endDate : opts.to) : 0;
      return isFestival(a) - isFestival(b) || days(b) - days(a) || a.startDate.localeCompare(b.startDate);
    })
    .slice(0, limit);
}

/** YYYYMMDD arithmetic in whole days, kept local to avoid a date library. */
export function shiftYmd(ymd: string, days: number): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6));
  const d = Number(ymd.slice(6, 8));
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, "0")}${String(t.getUTCDate()).padStart(2, "0")}`;
}

/** Whole days between two YYYYMMDD stamps. */
function daysBetween(a: string, b: string): number {
  const at = Date.UTC(Number(a.slice(0, 4)), Number(a.slice(4, 6)) - 1, Number(a.slice(6, 8)));
  const bt = Date.UTC(Number(b.slice(0, 4)), Number(b.slice(4, 6)) - 1, Number(b.slice(6, 8)));
  return Number.isFinite(at) && Number.isFinite(bt) ? Math.round((bt - at) / 86_400_000) : 0;
}
