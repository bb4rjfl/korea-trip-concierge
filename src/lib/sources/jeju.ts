/**
 * VisitJeju Tour Info OPEN API — powers getJejuInfo.
 *
 * Why this source: VisitJeju serves Jeju attractions/restaurants/festivals with
 * `locale=en` already in English (titles, addresses, intros) — exactly the
 * structured, foreign-ready data a plain LLM can't pull live. data.go.kr's
 * nationwide TourAPI has thin Jeju coverage, so this is a real complement.
 *
 * MUST use HTTPS — the documented http:// endpoint refuses connections (verified
 * live). Auth is the apiKey query param (ENV.JEJU_API_KEY). Cached + timed.
 */
import { ENV } from "../env.js";
import { fetchJson } from "../http.js";
import { TtlCache } from "../cache.js";

const BASE = "https://api.visitjeju.net/vsjApi/contents/searchList";

/** VisitJeju content categories (contentscd) → friendly keys. */
export const JEJU_CATEGORY: Record<string, string> = {
  attraction: "c1", // Tourist Destination
  shopping: "c2",
  accommodation: "c3",
  restaurant: "c4",
  food: "c4",
  festival: "c5", // Festivals/Events
  event: "c5",
  theme: "c6", // Theme Travel
};

export interface JejuPlace {
  title: string;
  category?: string;
  address: string;
  intro?: string;
  tel?: string;
  image?: string;
  lat?: number;
  lng?: number;
}

interface RawItem {
  title?: string;
  contentscd?: { label?: string };
  address?: string;
  roadaddress?: string;
  introduction?: string;
  phoneno?: string;
  latitude?: number;
  longitude?: number;
  repPhoto?: { photoid?: { thumbnailpath?: string; imgpath?: string } };
}

interface SearchResponse {
  result?: string;
  resultMessage?: string;
  totalCount?: number;
  items?: RawItem[];
}

/** Normalize a VisitJeju item. phoneno is "*" when absent — treated as empty. */
export function parseJeju(json: SearchResponse): JejuPlace[] {
  const items = Array.isArray(json.items) ? json.items : [];
  return items.map((it) => {
    const tel = (it.phoneno ?? "").replace(/\*/g, "").trim();
    const photo = it.repPhoto?.photoid;
    return {
      title: (it.title ?? "").trim(),
      category: it.contentscd?.label?.trim() || undefined,
      address: (it.roadaddress?.trim() || it.address?.trim() || "").trim(),
      intro: it.introduction?.trim() || undefined,
      tel: tel || undefined,
      image: photo?.thumbnailpath?.trim() || photo?.imgpath?.trim() || undefined,
      lat: typeof it.latitude === "number" ? it.latitude : undefined,
      lng: typeof it.longitude === "number" ? it.longitude : undefined,
    };
  });
}

const cache = new TtlCache<JejuPlace[]>(30 * 60_000); // Jeju catalog is static

// VisitJeju's multilingual catalog occasionally leaks a non-English (e.g.
// Vietnamese) entry into the English feed — drop those for an English tool.
const NON_ENGLISH = /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđĐ぀-ヿ一-鿿]/;
// Past-dated festival titles/intros ("2019 …") shouldn't show as current (Y1).
const STALE_YEAR = /\b20(0\d|1\d|2[0-5])\b/;

function isFresh(p: JejuPlace, category?: string, locale = "en"): boolean {
  if (locale === "en" && NON_ENGLISH.test(p.title)) return false;
  // The year often lives in the intro, not the title — check both.
  if (category === "festival" && (STALE_YEAR.test(p.title) || STALE_YEAR.test(p.intro ?? ""))) return false;
  return true;
}

// Jeju's must-see sights — floated above niche operators in attraction results (Y19).
const ICONIC = /(seongsan|ilchulbong|sunrise peak|manjang|hallasan|cheonjiyeon|jeongbang|jusangjeolli|hyeopjae|udo|yongduam|dragon head|seopjikoji|osulloc|o'sulloc|loveland|sangumburi|camellia)/i;

export interface JejuOptions {
  category?: string;
  limit?: number;
  page?: number;
  language?: string;
}

const LOCALE: Record<string, string> = { en: "en", ko: "kr", ja: "jp", zh: "cn" };

/**
 * The sights people go to Jeju for, by their number in VisitJeju's catalogue.
 *
 * The catalogue's own first page is whatever was edited last — a pilgrim route,
 * a caravan park and a fishing pier whose name came out as "Separate port".
 */
const JEJU_BEST = [
  "CONT_000000000500697", // Hyeopjae Beach
  "CONT_000000000500343", // Seopjikoji
  "CONT_000000000500457", // OSULLOC Tea Museum
  "CONT_000000000500693", // Hamdeok Beach
  "CONT_000000000500270", // Bijarim Forest
  "CONT_000000000500285", // Sanbangsan
  "CNTS_000000000001195", // Camellia Hill
  "CONT_000000000500309", // Saebyeol Oreum
  "CONT_000000000500496", // Woljeong-ri Beach
  "CONT_000000000500351", // Seongeup Village
  "CONT_000000000500384", // Soesokkak
  "CONT_000000000500469", // Yongduam Rock
];

const byId = new TtlCache<JejuPlace | undefined>(12 * 60 * 60_000);

/** The best-known sights, in the reader's language; those that don't answer are left out. */
export async function jejuBest(language = "en", limit = 6): Promise<JejuPlace[]> {
  const locale = LOCALE[language] ?? "en";
  const got = await Promise.all(
    JEJU_BEST.slice(0, limit).map((cid) =>
      byId
        .getOrLoad(`${locale}:${cid}`, async () => {
          const sp = new URLSearchParams({ apiKey: ENV.JEJU_API_KEY, locale, cid });
          const place = parseJeju(await fetchJson<SearchResponse>(`${BASE}?${sp.toString()}`))[0];
          if (!place) throw new Error("no such place");
          return place;
        })
        .catch(() => undefined),
    ),
  );
  return got.filter((p): p is JejuPlace => Boolean(p?.title));
}

/** Fetch Jeju contents (optionally by category). */
export async function searchJeju(opts: JejuOptions = {}): Promise<JejuPlace[]> {
  const ccode = opts.category ? JEJU_CATEGORY[opts.category.toLowerCase()] : undefined;
  const page = opts.page ?? 1;
  const locale = LOCALE[opts.language ?? "en"] ?? "en";
  const key = `jeju:${locale}:${ccode ?? "all"}:${page}`;
  const places = await cache.getOrLoad(key, async () => {
    const sp = new URLSearchParams({
      apiKey: ENV.JEJU_API_KEY,
      locale,
      page: String(page),
    });
    if (ccode) sp.set("category", ccode);
    const json = await fetchJson<SearchResponse>(`${BASE}?${sp.toString()}`);
    const cat = opts.category?.toLowerCase();
    const fresh = parseJeju(json).filter((p) => isFresh(p, cat, locale));
    // Float must-see sights for attraction queries (Y19); stable otherwise.
    if (cat === "attraction") {
      return fresh
        .map((p, i) => ({ p, i, iconic: ICONIC.test(p.title) ? 1 : 0 }))
        .sort((a, b) => b.iconic - a.iconic || a.i - b.i)
        .map((x) => x.p);
    }
    return fresh;
  });
  return typeof opts.limit === "number" ? places.slice(0, opts.limit) : places;
}
