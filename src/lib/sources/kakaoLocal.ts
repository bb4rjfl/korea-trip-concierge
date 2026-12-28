/**
 * Kakao Local keyword search, as a geocoder of last resort before giving up on a
 * place name.
 *
 * The tourism database holds attractions, and its top hit for "Suwon Station"
 * was an ARTBOX shop in the station; local search holds every shop, lane and
 * bus terminal in the country, under the names Koreans use for them. That is
 * the name that goes back into choosing a bus stop — 황리단길, not
 * "Hwangnidan-gil".
 *
 * Server-only REST key (never in the client bundle). Place names only — the
 * traveller's position is never sent (D-057).
 */

import { ENV, hasKey } from "../env.js";
import { fetchJson } from "../http.js";
import { TtlCache } from "../cache.js";

export interface KakaoPlace {
  name: string;
  lat: number;
  lng: number;
  address: string;
  category: string;
}

interface KakaoDoc {
  place_name?: string;
  x?: string;
  y?: string;
  road_address_name?: string;
  address_name?: string;
  category_name?: string;
}

// null = "Kakao has nothing by that name", which is worth remembering; a failed
// call is not, and is never stored.
const cache = new TtlCache<KakaoPlace | null>(24 * 60 * 60_000);

export async function kakaoKeyword(query: string): Promise<KakaoPlace | undefined> {
  const q = (query ?? "").trim();
  if (!q || !hasKey("KAKAO_REST_API_KEY")) return undefined;
  const hit = cache.get(q);
  if (hit !== undefined) return hit ?? undefined;
  try {
    const json = await fetchJson<{ documents?: KakaoDoc[] }>(
      `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(q)}&size=5`,
      { headers: { Authorization: `KakaoAK ${ENV.KAKAO_REST_API_KEY}` } },
      3000,
    );
    const d = json.documents?.find((x) => Number.isFinite(Number(x.x)) && Number.isFinite(Number(x.y)));
    const place: KakaoPlace | null = d
      ? {
          name: d.place_name ?? q,
          lat: Number(d.y),
          lng: Number(d.x),
          address: d.road_address_name || d.address_name || "",
          category: d.category_name ?? "",
        }
      : null;
    cache.set(q, place);
    return place ?? undefined;
  } catch {
    return undefined;
  }
}

const pairs = (s: string): Set<string> => {
  const t = s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
};

/**
 * Is there such a place on the map? `undefined` when we could not ask.
 *
 * A model asked for rainy-day ideas with children offered the Seoul Animation
 * Center, which is no longer there. A guidebook remembers places that closed;
 * the map does not list them.
 */
export async function onTheMap(name: string): Promise<boolean | undefined> {
  const q = (name ?? "").replace(/\([^)]*\)/g, " ").replace(/[·&]/g, " ").replace(/\s+/g, " ").trim();
  if (!q || !hasKey("KAKAO_REST_API_KEY")) return undefined;
  const place = await kakaoKeyword(q);
  if (!place) return cache.get(q) === null ? false : undefined;
  const want = pairs(q);
  const got = pairs(place.name);
  const shared = [...want].filter((p) => got.has(p)).length;
  return shared / Math.max(1, Math.min(want.size, got.size)) >= 0.5;
}

export interface KakaoNearby extends KakaoPlace {
  phone?: string;
  meters?: number;
}

/**
 * What the map lists around a point the traveller named, nearest first.
 * `undefined` when we could not ask, which is not the same as nothing there.
 */
export async function kakaoNear(
  query: string,
  at: { lat: number; lng: number },
  radius: number,
  timeoutMs = 2500,
): Promise<KakaoNearby[] | undefined> {
  if (!hasKey("KAKAO_REST_API_KEY")) return undefined;
  try {
    const json = await fetchJson<{ documents?: (KakaoDoc & { phone?: string; distance?: string })[] }>(
      `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&x=${at.lng}&y=${at.lat}&radius=${radius}&sort=distance&size=15`,
      { headers: { Authorization: `KakaoAK ${ENV.KAKAO_REST_API_KEY}` } },
      timeoutMs,
    );
    return (json.documents ?? []).map((d) => ({
      name: d.place_name ?? "",
      lat: Number(d.y),
      lng: Number(d.x),
      address: d.road_address_name || d.address_name || "",
      category: d.category_name ?? "",
      phone: d.phone || undefined,
      meters: Number(d.distance) || undefined,
    }));
  } catch {
    return undefined;
  }
}
