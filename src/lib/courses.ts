/**
 * Trip-course composition (D-025 enrichment). Builds rich, persona-combinable
 * itineraries (half-day / 1-day / 2-day, Seoul Phase 1) from a curated set of
 * tagged "spots" plus a small set of hand-written signature courses.
 *
 * Data strategy (see docs/07 "수익화/BM 로드맵" sibling note): this is CURATED
 * reference data authored at build time, not a runtime LLM/web call — so it's
 * D-009-safe, instant, key-free, and deterministic (idempotent). Popular patterns
 * are evergreen; only volatile facts would need date-stamps.
 *
 * Pure module: no API, no randomness (stable sort), fully unit-testable.
 */

export type Block = "morning" | "afternoon" | "evening" | "any";
export type Duration = "half-day" | "1-day" | "2-day" | "3-day";
export type City = "Seoul" | "Busan" | "Jeju" | "Gyeongju";

import { isEmptyProfile, type TravelProfile } from "./profile.js";
import { findPlaceInText, resolvePlaceCoord } from "./places.js";
import { cannotVisit } from "./landmarks.js";

export interface Spot {
  id: string;
  name: string;
  area: string; // neighbourhood (display + clustering)
  zone: string; // coarse cluster to minimise travel within a day
  themes: string[]; // beauty/photo/hanbok/history/food/market/cafe/nature/view/shopping/nightlife/kpop/family/experience
  blocks: Block[]; // best time-of-day
  note: string;
  city?: City; // defaults to Seoul (most spots); Busan/Jeju set explicitly
  /** WGS84, when we know it. Zones are a coarse stand-in for this; where both
   *  stops carry coordinates the day is built on actual distance instead. */
  lat?: number;
  lng?: number;
  /** "Subway Line 5 Jongno 3-ga Station Exit 7, 383m" — the line that turns a
   *  place name into somewhere a visitor can actually walk to. */
  access?: string;
  /**
   * Only offer this when the traveller asked for the named theme.
   *
   * Some entries are answers to a question, not filler. The aesthetic-clinic
   * primer is one: it exists so someone asking about K-beauty procedures gets
   * an honest, booking-free explanation, and it was turning up as the morning
   * stop of a foodie's second day because ties break alphabetically.
   */
  onlyIf?: string;
  /** Under a roof, where the name alone does not say so. */
  indoor?: boolean;
  /** Offered only on a day that has to stay out of the rain. */
  rainyDay?: boolean;
  /** Months it is worth going, 1–12. A river picnic was the evening plan at -9°C. */
  months?: number[];
}

/**
 * Straight-line kilometres between two points.
 *
 * Straight-line rather than routed: a routed distance for every candidate pair
 * would be hundreds of API calls to decide an ordering that only needs to know
 * "is this across the street or across the river". Seoul's grid makes the error
 * roughly constant, so it ranks correctly even though it under-reads.
 */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const la1 = toRad(a.lat);
  const la2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function coordOf(s: Spot): { lat: number; lng: number } | undefined {
  return s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : undefined;
}

/** On the map by its own point, or by its name when that is one we hold. */
export function whereIs(s: Spot): { lat: number; lng: number } | undefined {
  const own = coordOf(s);
  if (own) return own;
  // Looking a name up compares it with every place we hold; asked for hundreds of
  // candidates in every part of the city, it stopped the whole server for seconds.
  const key = `${s.name}|${s.area}`;
  if (!PLACED.has(key)) {
    const known = resolvePlaceCoord(s.name) ?? (/^(?:Seoul|Busan|Jeju|Gyeongju|anywhere)$/i.test(s.area) ? undefined : resolvePlaceCoord(s.area));
    if (PLACED.size > 5000) PLACED.clear();
    PLACED.set(key, known && { lat: known.lat, lng: known.lng });
  }
  return PLACED.get(key);
}
const PLACED = new Map<string, { lat: number; lng: number } | undefined>();

// ── Curated Seoul spots (Phase 1) ───────────────────────────────────────────
export const SEOUL_SPOTS: Spot[] = [
  // Old-north (palaces, hanok, downtown heritage)
  { id: "gyeongbokgung", name: "Gyeongbokgung Palace (+ hanbok)", area: "Gwanghwamun", zone: "old-north", themes: ["history", "hanbok", "photo"], blocks: ["morning", "afternoon"], note: "Korea's grandest palace — free entry in hanbok + changing-of-the-guard." },
  { id: "changdeokgung", name: "Changdeokgung + Secret Garden", area: "Jongno", zone: "old-north", themes: ["history", "nature", "hanbok"], blocks: ["morning", "afternoon"], note: "UNESCO palace; book the Huwon garden tour ahead." },
  { id: "bukchon", name: "Bukchon Hanok Village", area: "Bukchon", zone: "old-north", themes: ["history", "photo", "hanbok"], blocks: ["morning", "afternoon"], note: "Postcard hanok alleys between the palaces — go by day, keep quiet." },
  { id: "insadong", name: "Insadong", area: "Insadong", zone: "old-north", themes: ["history", "shopping", "cafe"], blocks: ["afternoon"], note: "Crafts, teahouses, and the Ssamzigil spiral mall." },
  { id: "ikseon", name: "Ikseon-dong hanok cafés", area: "Ikseon", zone: "old-north", themes: ["cafe", "photo", "food"], blocks: ["afternoon", "evening"], note: "1920s hanok alleys turned pretty cafés and bistros." },
  { id: "tongin", indoor: true, name: "Tongin Market (coin lunchbox)", area: "Seochon", zone: "old-north", themes: ["food", "market", "experience"], blocks: ["afternoon"], note: "Pay with brass coins for a make-your-own yeopjeon dosirak." },
  { id: "gwangjang", indoor: true, name: "Gwangjang Market street food", area: "Jongno", zone: "old-north", themes: ["food", "market"], blocks: ["afternoon", "evening"], note: "Bindaetteok, mayak gimbap, live-octopus stalls." },
  { id: "jogyesa", name: "Jogyesa Temple", area: "Insadong", zone: "old-north", themes: ["history", "experience"], blocks: ["morning", "afternoon"], note: "Downtown Zen temple; spectacular lantern canopies." },
  { id: "cheongwadae", name: "Cheong Wa Dae (Blue House)", area: "Gwanghwamun", zone: "old-north", themes: ["history"], blocks: ["morning", "afternoon"], note: "The former presidential compound — reserve a free slot online." },
  // Central (Myeongdong / Namsan)
  { id: "nseoultower", name: "N Seoul Tower (Namsan)", area: "Namsan", zone: "central", themes: ["view", "nature"], blocks: ["evening"], note: "Cable car up; sunset and night skyline." },
  { id: "myeongdong", name: "Myeongdong shopping + street food", area: "Myeongdong", zone: "central", themes: ["shopping", "beauty", "food"], blocks: ["afternoon", "evening"], note: "Cosmetics flagships, tax-free, evening food carts." },
  { id: "oliveyoung", indoor: true, name: "Olive Young flagship (K-beauty haul)", area: "Myeongdong", zone: "central", themes: ["beauty", "shopping"], blocks: ["afternoon", "evening"], note: "K-beauty everything; tax-free with your passport." },
  { id: "namsangol", name: "Namsangol Hanok Village", area: "Myeongdong", zone: "central", themes: ["history", "hanbok", "family"], blocks: ["afternoon"], note: "Free traditional houses + crafts near Myeongdong." },
  { id: "kpopgoods", indoor: true, name: "K-pop goods shops", area: "Myeongdong", zone: "central", themes: ["kpop", "shopping"], blocks: ["afternoon", "evening"], note: "Albums, photocards, and official merch." },
  // West (Hongdae / Yeonnam)
  { id: "insaengnecut", indoor: true, name: "인생네컷 / profile photo studio", area: "Hongdae", zone: "west", themes: ["photo", "beauty"], blocks: ["afternoon", "evening"], note: "Self-photo booth or a pro profile-photo studio." },
  { id: "nailart", indoor: true, name: "Nail art studio", area: "Hongdae", zone: "west", themes: ["beauty"], blocks: ["afternoon"], note: "World-class Korean nail art — walk-in or same-day." },
  { id: "hongdaeshop", name: "Hongdae shopping & busking street", area: "Hongdae", zone: "west", themes: ["shopping", "kpop", "nightlife"], blocks: ["afternoon", "evening"], note: "Indie fashion, buskers, K-pop goods, cheap eats." },
  { id: "yeonnam", name: "Yeonnam-dong café street", area: "Yeonnam", zone: "west", themes: ["cafe", "food"], blocks: ["afternoon"], note: "Yeontral Park cafés and brunch — calmer than Hongdae." },
  { id: "bbq", indoor: true, name: "Korean BBQ + somaek", area: "Hongdae", zone: "west", themes: ["food", "nightlife"], blocks: ["evening"], note: "Grill samgyeopsal/galbi at the table with soju-beer." },
  // South (Gangnam / Sinsa / Jamsil)
  { id: "hairsalon", indoor: true, name: "Hair & makeup salon", area: "Gangnam", zone: "south", themes: ["beauty"], blocks: ["morning", "afternoon"], note: "English-friendly salons with tourist styling packages." },
  { id: "dermainfo", name: "K-beauty derma/aesthetic (info only)", area: "Gangnam", zone: "south", themes: ["beauty", "experience"], blocks: ["any"], note: "Popular facials/lifting; English consultations at big clinics — info only, no booking (medical law).", onlyIf: "beauty" },
  { id: "garosugil", name: "Garosu-gil (Sinsa) boutiques & cafés", area: "Sinsa", zone: "south", themes: ["shopping", "cafe"], blocks: ["afternoon"], note: "Tree-lined designer street + dessert cafés." },
  { id: "bongeunsa", name: "Bongeunsa Temple", area: "Gangnam", zone: "south", themes: ["history", "experience"], blocks: ["morning", "afternoon"], note: "1,200-year-old temple facing COEX; English Temple Life Thu." },
  { id: "coexaqua", indoor: true, name: "COEX Aquarium + Starfield Library", area: "Gangnam", zone: "south", themes: ["family", "shopping"], blocks: ["afternoon"], note: "Aquarium + the huge open library — easy indoor combo." },
  { id: "smtown", name: "KWANGYA@Seoul (SM K-pop store)", area: "Seongsu", zone: "east", themes: ["kpop", "shopping"], blocks: ["afternoon"], indoor: true, lat: 37.544, lng: 127.0445, note: "SM Entertainment's flagship store by Seoul Forest — albums, photocards and merch." },
  { id: "lotteworld", indoor: true, name: "Lotte World theme park", area: "Jamsil", zone: "south", themes: ["family"], blocks: ["morning", "afternoon"], note: "Indoor + outdoor park; great on a rainy/cold day." },
  { id: "seoulsky", indoor: true, name: "Lotte World Tower – Seoul Sky", area: "Jamsil", zone: "south", themes: ["view"], blocks: ["evening"], note: "The city's highest night view." },
  // East (Seongsu)
  { id: "seongsu", name: "Seongsu café & concept-store street", area: "Seongsu", zone: "east", themes: ["cafe", "photo", "shopping"], blocks: ["afternoon"], note: "Warehouse cafés, pop-ups, designer concept stores." },
  { id: "seoulforest", name: "Seoul Forest", area: "Seongsu", zone: "east", themes: ["nature", "family"], blocks: ["afternoon"], note: "Leafy park with a deer enclosure and riverside trails." },
  // River / Yongsan / North
  { id: "hangang", months: [4, 5, 6, 7, 8, 9, 10], name: "Han River park (picnic + chimaek)", area: "Yeouido", zone: "river", themes: ["nature", "family", "food"], blocks: ["afternoon", "evening"], note: "Rent a mat, order fried chicken to the park, watch the fountain." },
  { id: "nationalmuseum", indoor: true, name: "National Museum of Korea", area: "Ichon", zone: "yongsan", themes: ["history", "family"], blocks: ["afternoon"], note: "Free, world-class; the gold crowns and Pensive Bodhisattva." },
  { id: "hybe", name: "HYBE / agency streets (Yongsan)", area: "Yongsan", zone: "yongsan", themes: ["kpop"], blocks: ["afternoon"], note: "HYBE's headquarters to see from outside, with K-pop goods and cafés nearby." },
  { id: "dongdaemun", indoor: true, name: "Dongdaemun (DDP + night malls)", area: "Dongdaemun", zone: "central", themes: ["shopping", "view"], blocks: ["evening"], note: "Spaceship DDP + all-night fashion malls." },
  // Under a roof: only for a day that has to stay out of the rain.
  { id: "folkmuseum", name: "National Folk Museum of Korea", area: "Gwanghwamun", zone: "old-north", themes: ["history", "family"], blocks: ["morning", "afternoon"], indoor: true, rainyDay: true, lat: 37.5817, lng: 126.979, note: "Free, inside the Gyeongbokgung grounds — how Koreans lived, with a children's wing." },
  { id: "craftmuseum", name: "Seoul Museum of Craft Art", area: "Anguk", zone: "old-north", themes: ["history", "experience"], blocks: ["morning", "afternoon"], indoor: true, rainyDay: true, lat: 37.5768, lng: 126.9833, note: "Free and warm: ceramics, embroidery and lacquer beside Anguk Station. Closed Mondays." },
  { id: "mmca", name: "MMCA Seoul", area: "Samcheong", zone: "old-north", themes: ["experience", "photo"], blocks: ["morning", "afternoon"], indoor: true, rainyDay: true, lat: 37.5786, lng: 126.98, note: "The national modern art museum, next to Gyeongbokgung." },
  { id: "moneymuseum", name: "Bank of Korea Museum", area: "Myeongdong", zone: "central", themes: ["history", "family"], blocks: ["morning", "afternoon"], indoor: true, rainyDay: true, lat: 37.562, lng: 126.9807, note: "Free, in a 1912 stone bank across from Shinsegae. Closed Mondays." },
  { id: "sema", name: "Seoul Museum of Art", area: "City Hall", zone: "central", themes: ["experience", "photo"], blocks: ["morning", "afternoon"], indoor: true, rainyDay: true, lat: 37.5641, lng: 126.9738, note: "Contemporary art in the old Supreme Court building, mostly free. Closed Mondays." },
  { id: "lottefood", name: "Lotte Department Store food hall", area: "Myeongdong", zone: "central", themes: ["food", "shopping"], blocks: ["afternoon"], indoor: true, rainyDay: true, lat: 37.5649, lng: 126.9817, note: "The basement food hall: noodles, dumplings and banchan to eat there, straight from the subway." },
  { id: "shinsegae", name: "Shinsegae Main Store", area: "Myeongdong", zone: "central", themes: ["shopping", "food", "view"], blocks: ["afternoon", "evening"], indoor: true, rainyDay: true, lat: 37.5609, lng: 126.981, note: "Korea's oldest department store — food hall below, restaurants above." },
  { id: "warmemorial", name: "War Memorial of Korea", area: "Yongsan", zone: "yongsan", themes: ["history", "family"], blocks: ["morning", "afternoon"], indoor: true, rainyDay: true, lat: 37.5365, lng: 126.9771, note: "Free and huge; the main halls are indoors. Closed Mondays." },
  { id: "iparkmall", name: "Yongsan I'Park Mall", area: "Yongsan", zone: "yongsan", themes: ["shopping", "food", "family"], blocks: ["afternoon", "evening"], indoor: true, rainyDay: true, lat: 37.5298, lng: 126.9648, note: "Restaurants, a cinema and hobby shops on top of Yongsan Station." },
  { id: "thehyundai", name: "The Hyundai Seoul", area: "Yeouido", zone: "river", themes: ["shopping", "food", "family", "cafe"], blocks: ["afternoon", "evening"], indoor: true, rainyDay: true, lat: 37.5259, lng: 126.9284, note: "A mall built around an indoor garden, with a famous food hall, linked to the subway." },
  { id: "lottemall", name: "Lotte World Mall", area: "Jamsil", zone: "south", themes: ["shopping", "food", "family"], blocks: ["afternoon", "evening"], indoor: true, rainyDay: true, lat: 37.5137, lng: 127.1041, note: "Aquarium, restaurants and shops under the tower, linked to Jamsil Station." },
  // Anywhere (experiences)
  { id: "jjimjilbang", indoor: true, name: "Jjimjilbang (Korean spa)", area: "anywhere", zone: "any", themes: ["experience", "nightlife"], blocks: ["evening"], note: "Sauna + sleeping rooms; bring cash, settle the wristband on the way out." },
  { id: "chimaek", indoor: true, name: "Chimaek (fried chicken + beer)", area: "anywhere", zone: "any", themes: ["food", "nightlife"], blocks: ["evening"], note: "The national pairing — order to your hotel or a pub." },
  { id: "ihwa", name: "Ihwa Mural Village + Naksan Wall", area: "Ihwa-dong", zone: "central", themes: ["photo", "view", "history"], blocks: ["afternoon", "evening"], note: "Hillside murals and the old city wall with a sweeping sunset city view — a short climb above Dongdaemun." },
  { id: "cheonggyecheon", months: [3, 4, 5, 6, 7, 8, 9, 10, 11], name: "Cheonggyecheon Stream walk", area: "Jongno", zone: "old-north", themes: ["nature", "view", "experience"], blocks: ["afternoon", "evening"], note: "A restored downtown stream — a cool, lantern-lit evening stroll through the city centre." },
  { id: "euljirobars", name: "Euljiro 'Hipjiro' bars", area: "Euljiro", zone: "central", themes: ["nightlife", "cafe", "food"], blocks: ["evening"], note: "Speakeasy bars and retro 'newtro' cafés hidden up worn stairwells in the old printing district." },
];

// ── Busan spots (Phase 2) ───────────────────────────────────────────────────
export const BUSAN_SPOTS: Spot[] = [
  { id: "b_haeundae", name: "Haeundae Beach", area: "Haeundae", zone: "haeundae", themes: ["nature", "view", "family"], blocks: ["morning", "afternoon", "evening"], note: "Busan's flagship beach; the Blue Line Park beach train & sky capsule nearby.", city: "Busan" },
  { id: "b_gwangalli", name: "Gwangalli Beach & Gwangan Bridge", area: "Gwangalli", zone: "gwangalli", themes: ["view", "nightlife", "cafe"], blocks: ["evening"], note: "Café-and-bar strip facing the lit bridge; weekend drone shows.", city: "Busan" },
  { id: "b_gamcheon", name: "Gamcheon Culture Village", area: "Saha", zone: "saha", themes: ["photo", "history", "view"], blocks: ["morning", "afternoon"], note: "Pastel hillside art village ('Korea's Santorini') — go by day, be respectful.", city: "Busan" },
  { id: "b_jagalchi", name: "Jagalchi Market & Nampo (BIFF)", area: "Nampo", zone: "nampo", themes: ["food", "market"], blocks: ["afternoon", "evening"], note: "Korea's biggest fish market + BIFF Square street food (ssiat-hotteok).", city: "Busan" },
  { id: "b_haedong", name: "Haedong Yonggungsa Temple", area: "Gijang", zone: "gijang", themes: ["history", "view"], blocks: ["morning"], note: "A rare seaside temple on the rocks above the waves — sunrise is magical.", city: "Busan" },
  { id: "b_taejongdae", name: "Taejongdae cliffs + Danubi tram", area: "Yeongdo", zone: "yeongdo", themes: ["nature", "view"], blocks: ["morning", "afternoon"], note: "Coastal cliffs and pine forest; ride the tram between viewpoints.", city: "Busan" },
  { id: "b_oryukdo", name: "Oryukdo Skywalk", area: "Namgu", zone: "namgu", themes: ["view", "nature"], blocks: ["morning", "afternoon"], note: "Glass-floored cliff walkway over the sea; pair with the Igidae trail.", city: "Busan" },
  { id: "b_seomyeon", name: "Seomyeon eats & nightlife", area: "Seomyeon", zone: "seomyeon", themes: ["food", "nightlife", "shopping"], blocks: ["evening"], note: "Downtown crossroads — dwaeji-gukbap, bars, and shopping.", city: "Busan" },
  { id: "b_dwaeji", name: "Dwaeji-gukbap (Busan pork soup)", area: "anywhere", zone: "any", themes: ["food"], blocks: ["any"], note: "Busan's signature pork-and-broth rice; add salted shrimp & chives.", city: "Busan" },
  { id: "b_milmyeon", name: "Milmyeon / fresh hoe by the bay", area: "anywhere", zone: "any", themes: ["food"], blocks: ["afternoon", "evening"], note: "Busan cold wheat noodles, or raw fish (hoe) by the sea.", city: "Busan" },
  { id: "b_huinnyeoul", name: "Huinnyeoul Culture Village", area: "Yeongdo", zone: "yeongdo", themes: ["photo", "view", "cafe"], blocks: ["afternoon"], note: "Cliffside white-wave village over the sea — film-set alleys and ocean-view cafés.", city: "Busan" },
  { id: "b_songdo", name: "Songdo Beach & Cloud Trails cable car", area: "Seogu", zone: "songdo", themes: ["view", "nature", "experience"], blocks: ["afternoon"], note: "Korea's first public beach + a sea-crossing cable car with glass-floor cabins.", city: "Busan" },
  { id: "b_gukje", name: "Gukje Market & BIFF eats", area: "Nampo", zone: "nampo", themes: ["market", "shopping", "food"], blocks: ["afternoon"], note: "Sprawling postwar market next to Jagalchi — bibim-dangmyeon, hotteok, knick-knacks.", city: "Busan" },
  { id: "b_spaland", name: "Spa Land Centum (jjimjilbang)", area: "Centum", zone: "centum", themes: ["experience", "nightlife"], blocks: ["evening"], note: "Upscale spa with 22 baths & themed sauna rooms inside Shinsegae Centum.", city: "Busan" },
  { id: "b_yongdusan", name: "Yongdusan Park & Diamond Tower", area: "Nampo", zone: "nampo", themes: ["view", "history"], blocks: ["afternoon", "evening"], note: "Hilltop park above Nampo with the city's observation tower — escalators up from BIFF.", city: "Busan" },
];

// ── Jeju spots (Phase 2) ────────────────────────────────────────────────────
export const JEJU_SPOTS: Spot[] = [
  { id: "j_seongsan", name: "Seongsan Ilchulbong (Sunrise Peak)", area: "Seongsan", zone: "east", themes: ["nature", "view"], blocks: ["morning"], note: "UNESCO tuff cone; a ~25-min climb, famous for sunrise.", city: "Jeju" },
  { id: "j_manjanggul", name: "Manjanggul Cave", area: "Gujwa", zone: "east", themes: ["nature"], blocks: ["morning", "afternoon"], note: "A walkable UNESCO lava tube — a steady 11°C, bring a jacket.", city: "Jeju" },
  { id: "j_udo", name: "Udo (Cow Island)", area: "Udo", zone: "east", themes: ["nature", "view"], blocks: ["afternoon"], note: "Bike or scooter the islet's white-sand beaches; ferry from Seongsan.", city: "Jeju" },
  { id: "j_seopjikoji", name: "Seopjikoji", area: "Seongsan", zone: "east", themes: ["view", "nature"], blocks: ["afternoon"], note: "Grassy coastal cape with a lighthouse and drama set.", city: "Jeju" },
  { id: "j_cheonjiyeon", name: "Cheonjiyeon Falls", area: "Seogwipo", zone: "seogwipo", themes: ["nature"], blocks: ["afternoon"], note: "Lush Seogwipo waterfall, floodlit in the evening.", city: "Jeju" },
  { id: "j_jusangjeolli", name: "Jusangjeolli Cliffs", area: "Seogwipo", zone: "seogwipo", themes: ["view", "nature"], blocks: ["afternoon"], note: "Hexagonal basalt columns pounded by the surf.", city: "Jeju" },
  { id: "j_osulloc", name: "O'sulloc Tea Museum", area: "Seogwang", zone: "west", themes: ["cafe", "nature"], blocks: ["afternoon"], note: "Green-tea museum & café among the west-Jeju tea fields.", city: "Jeju" },
  { id: "j_hyeopjae", name: "Hyeopjae Beach", area: "Hallim", zone: "west", themes: ["nature", "view"], blocks: ["afternoon"], note: "Turquoise west-coast beach facing Biyangdo islet.", city: "Jeju" },
  { id: "j_hallasan", name: "Hallasan day hike", area: "Central", zone: "central", themes: ["nature"], blocks: ["morning"], note: "Korea's highest peak; strict trail cutoffs — start early.", city: "Jeju" },
  { id: "j_dongmun", name: "Dongmun Market + black-pork street", area: "Jeju City", zone: "jeju-city", themes: ["food", "market"], blocks: ["evening"], note: "Night market + heuk-dwaeji (black pork) BBQ.", city: "Jeju" },
  { id: "j_galchi", name: "Jeju black pork / galchi / abalone", area: "anywhere", zone: "any", themes: ["food"], blocks: ["any"], note: "Heuk-dwaeji BBQ, braised cutlassfish, abalone porridge.", city: "Jeju" },
  { id: "j_camellia", name: "Camellia Hill garden", area: "Andeok", zone: "west", themes: ["nature", "photo", "cafe"], blocks: ["afternoon"], note: "Seasonal flower arboretum — camellias in winter, hydrangeas in summer; very photogenic.", city: "Jeju" },
  { id: "j_yongduam", name: "Yongduam (Dragon Head Rock) & Iho Tewoo", area: "Jeju City", zone: "jeju-city", themes: ["view", "nature"], blocks: ["afternoon", "evening"], note: "Lava-rock sea cliff + the candy-striped horse lighthouses of Iho beach at sunset.", city: "Jeju" },
  { id: "j_saryeoni", name: "Saryeoni Forest trail", area: "Jocheon", zone: "central", themes: ["nature", "experience"], blocks: ["morning", "afternoon"], note: "A flat, dreamy cedar-and-cypress forest walk — easy 'healing' stroll, no hike needed.", city: "Jeju" },
  { id: "j_hamdeok", name: "Hamdeok Seowoo Beach", area: "Jocheon", zone: "east", themes: ["nature", "view", "cafe"], blocks: ["afternoon"], note: "Turquoise east-coast beach with shallow water and seaside cafés (Delmoondo nearby).", city: "Jeju" },
];

// ── Gyeongju spots (Phase 3) — Korea's open-air museum, a culture/history magnet ──
export const GYEONGJU_SPOTS: Spot[] = [
  { id: "g_bulguksa", name: "Bulguksa Temple", area: "Tohamsan", zone: "bulguk", themes: ["history", "experience"], blocks: ["morning", "afternoon"], note: "UNESCO Silla masterpiece — stone bridges and twin pagodas; pair with Seokguram.", city: "Gyeongju" },
  { id: "g_seokguram", name: "Seokguram Grotto", area: "Tohamsan", zone: "bulguk", themes: ["history", "view"], blocks: ["morning"], note: "Hilltop granite Buddha gazing at the sunrise sea — a short walk above Bulguksa.", city: "Gyeongju" },
  { id: "g_daereungwon", name: "Daereungwon Tomb Complex (Cheonmachong)", area: "Downtown", zone: "downtown", themes: ["history", "photo"], blocks: ["morning", "afternoon"], note: "Grassy royal burial mounds you can walk among; enter one excavated tomb.", city: "Gyeongju" },
  { id: "g_cheomseongdae", name: "Cheomseongdae Observatory", area: "Downtown", zone: "downtown", themes: ["history", "photo"], blocks: ["afternoon", "evening"], note: "Asia's oldest surviving observatory; flower fields around it in season.", city: "Gyeongju" },
  { id: "g_wolji", name: "Donggung Palace & Wolji Pond", area: "Downtown", zone: "downtown", themes: ["history", "view", "photo"], blocks: ["evening"], note: "Reflected pavilions floodlit after dark — Gyeongju's iconic night view.", city: "Gyeongju" },
  { id: "g_woljeonggyo", name: "Woljeonggyo Bridge", area: "Downtown", zone: "downtown", themes: ["history", "photo", "view"], blocks: ["evening"], note: "Reconstructed Silla covered bridge, beautifully lit over the river at night.", city: "Gyeongju" },
  { id: "g_hwangnidan", name: "Hwangnidan-gil café street", area: "Hwangnam", zone: "downtown", themes: ["cafe", "food", "photo"], blocks: ["afternoon"], note: "Hanok-lined 'Gyeongju's Garosu-gil' — ssambap, tenmun bread, and pretty cafés.", city: "Gyeongju" },
  { id: "g_museum", name: "Gyeongju National Museum", area: "Downtown", zone: "downtown", themes: ["history", "family"], blocks: ["afternoon"], note: "Free; the Emille Bell and Silla gold crowns — the best primer on the kingdom.", city: "Gyeongju" },
  { id: "g_bomun", name: "Bomun Lake resort & cherry road", area: "Bomun", zone: "bomun", themes: ["nature", "view", "family"], blocks: ["afternoon", "evening"], note: "Lakeside cycling and Korea's most famous cherry-blossom drive in spring.", city: "Gyeongju" },
  { id: "g_yangdong", name: "Yangdong Folk Village", area: "Gangdong", zone: "yangdong", themes: ["history", "experience"], blocks: ["morning", "afternoon"], note: "UNESCO living Joseon village of thatched and tiled clan houses.", city: "Gyeongju" },
  { id: "g_ssambap", name: "Gyeongju ssambap & hwangnam-bread", area: "anywhere", zone: "any", themes: ["food"], blocks: ["any"], note: "Wrap-rice feast of many side dishes; red-bean hwangnam-bbang to take away.", city: "Gyeongju" },
];

export const ALL_SPOTS: Spot[] = [...SEOUL_SPOTS, ...BUSAN_SPOTS, ...JEJU_SPOTS, ...GYEONGJU_SPOTS];

// The curated spots are the famous ones, which means the coordinate index we
// already keep for routing knows most of them by name. Seeding from it costs
// nothing and means a curated day can be priced and timed even before any live
// data arrives — the transit summary used to be missing from exactly the days
// made entirely of hand-written stops.
for (const spot of ALL_SPOTS) {
  if (spot.lat != null) continue;
  const geo = resolvePlaceCoord(spot.name) ?? findPlaceInText(spot.name) ?? resolvePlaceCoord(spot.area);
  if (geo) {
    spot.lat = geo.lat;
    spot.lng = geo.lng;
  }
}
const cityOf = (s: Spot): City => s.city ?? "Seoul";

// ── Personas → preferred themes (ordered = weight) ──────────────────────────
export interface PersonaDef {
  key: string;
  label: string;
  emoji: string;
  match: RegExp;
  themes: string[];
}
export const PERSONA_DEFS: PersonaDef[] = [
  { key: "beauty", label: "K-beauty & photo", emoji: "💄", match: /20s?|twenties|young|wom[ae]n|girl|female|lady|beauty|skincare|make ?up|hair|nail|photo|뷰티|화장|미용|여자|여성/i, themes: ["beauty", "photo", "hanbok", "cafe", "shopping", "food"] },
  { key: "family", label: "Family", emoji: "👨‍👩‍👧", match: /famil|kids?|child|toddler|parents?|가족|아이|어린이/i, themes: ["family", "history", "nature", "hanbok", "view"] },
  { key: "couple", label: "Couple", emoji: "💑", match: /couple|honeymoon|romantic|date|anniversary|커플|연인|데이트|신혼/i, themes: ["view", "cafe", "hanbok", "nature", "food", "nightlife"] },
  { key: "kpop", label: "K-pop fan", emoji: "🎤", match: /k-?pop|kpop|hallyu|idol|fan|concert|아이돌|팬|콘서트|굿즈/i, themes: ["kpop", "shopping", "food", "photo", "hanbok"] },
  { key: "foodie", label: "Foodie", emoji: "🍜", match: /food(ie)?|eat|cuisine|gourmet|미식|맛집|먹/i, themes: ["food", "market", "cafe", "nightlife"] },
  { key: "culture", label: "Culture & history", emoji: "🏛️", match: /history|historic|culture|tradition|heritage|temple|palace|museum|senior|역사|문화|전통|시니어/i, themes: ["history", "hanbok", "experience", "market", "nature"] },
  { key: "nightlife", label: "Nightlife", emoji: "🍻", match: /night ?life|party|partygoer|club(bing)?|pub|bar ?hop|유흥|클럽|술|밤/i, themes: ["nightlife", "food", "view", "cafe"] },
  { key: "nature", label: "Nature & healing", emoji: "🌿", match: /nature|healing|hiking?|outdoor|forest|mountain|자연|힐링|등산|숲|산/i, themes: ["nature", "view", "experience", "cafe", "food"] },
  { key: "solo", label: "Solo traveler", emoji: "🎒", match: /solo|alone|by myself|혼자|혼행|nomad|backpack/i, themes: ["cafe", "food", "history", "view", "experience", "nature"] },
  { key: "budget", label: "Budget", emoji: "💸", match: /budget|cheap|저렴|가성비|shoestring|student|free things/i, themes: ["market", "food", "history", "nature", "view"] },
];
const GENERIC_THEMES = ["history", "view", "food", "market", "shopping", "nature", "hanbok"]; // first-timer classics

/** Parse a combinable persona string ("20s woman, foodie") → matched persona defs. */
export function resolvePersonas(input: string): PersonaDef[] {
  const parts = (input ?? "").split(/[,&+/]| and /i).map((p) => p.trim()).filter(Boolean);
  const seen = new Set<string>();
  const out: PersonaDef[] = [];
  for (const part of parts.length ? parts : [input ?? ""]) {
    for (const d of PERSONA_DEFS) {
      if (d.match.test(part) && !seen.has(d.key)) {
        seen.add(d.key);
        out.push(d);
      }
    }
  }
  return out;
}

/** Ordered, de-duped wanted themes from personas (+ explicit themes first). */
export function wantedThemes(personas: PersonaDef[], explicit: string[]): string[] {
  const out: string[] = [];
  const push = (t: string) => { const k = t.toLowerCase().trim(); if (k && !out.includes(k)) out.push(k); };
  explicit.forEach(push);
  // interleave persona themes so a combo ("beauty"+"foodie") blends rather than one dominating
  const lists = personas.length ? personas.map((p) => p.themes) : [GENERIC_THEMES];
  for (let i = 0; i < 8; i++) for (const l of lists) if (l[i]) push(l[i]);
  return out;
}

function score(spot: Spot, themes: string[]): number {
  // The curated spots carry a hand-written reason to go; a live entry carries a
  // category. On equal theme fit the written one is the better recommendation.
  let s = /^(?:vs_|ta_)/.test(spot.id) ? 0 : 5;
  // A live listing that arrived without an address cannot be clustered, so it
  // matches every part of the city and a day built around them zig-zags across
  // Seoul. Let them fill gaps, not lead the day.
  if (spot.zone === "any" && /^(?:vs_|ta_)/.test(spot.id)) s -= 1;
  // A stop with no line about it is a name on a list. The TourAPI sweep returns
  // titles without descriptions, and they were leading days: "Artee Riders Club"
  // as a foodie's evening, "Hangang River" — a forty-kilometre river — as a
  // morning. Anything we can say a sentence about is the better recommendation.
  if (spot.note) s += 2;
  spot.themes.forEach((t) => {
    const idx = themes.indexOf(t);
    if (idx >= 0) s += Math.max(1, 6 - idx); // earlier wanted theme → higher
  });
  return s;
}

export interface Stop {
  block: string; // display label
  spot: Spot;
  alt?: Spot;
}
export interface DayPlan {
  title: string;
  stops: Stop[];
}

const BLOCK_LABEL: Record<string, string> = { morning: "🌅 Morning", afternoon: "☀️ Afternoon", evening: "🌃 Evening", lunch: "🍜 Lunch / market", food: "🍽️ Eat", late: "🍻 Late" };

/**
 * Is this stop somewhere you stay dry?
 *
 * QA found the "it's pouring rain all day" course returning a hillside mural
 * village and a stream walk — the theme label changed, the itinerary did not.
 * Palaces, hanok villages, parks and street markets are open-air in practice, so
 * only genuinely sheltered venues qualify.
 */
export function isIndoorSpot(spot: Spot): boolean {
  if (spot.indoor !== undefined) return spot.indoor;
  const hay = `${spot.name} ${spot.note ?? ""}`;
  if (/palace|village|park|stream|trail|market|street|walk|garden|fortress|tower|bridge|river|island|beach|hanok|해변|공원|시장|거리|산책/i.test(hay)) {
    return /mall|museum|aquarium|department|indoor|underground|library|실내|박물관|미술관/i.test(hay);
  }
  if (/museum|gallery|aquarium|mall|department|library|cafe|café|spa|jjimjilbang|sauna|store|shop|arcade|cinema|theater|theatre|observatory|박물관|미술관|백화점|쇼핑/i.test(hay)) return true;
  return spot.themes.includes("cafe") || spot.themes.includes("beauty") || spot.themes.includes("shopping");
}
/**
 * Places a visitor with a bad knee should not be sent to.
 *
 * "Bukchon is a 10-minute uphill walk" is charming in a guidebook and
 * disqualifying for someone travelling with a parent who walks slowly — and they
 * told us so.
 */
// The named peaks are here because the words above cannot see them: "Inwangsan
// Night Views" was handed to a family with a five-year-old on a packed day, and
// "Naksan Park" reads like any other park until you are on the fortress wall.
export const STRENUOUS =
  /uphill|steep|hike|hiking|trail|climb|mountain|stairs|summit|slope|등산|언덕|계단|가파|fortress wall|성곽길|둘레길|Inwangsan|Bukhansan|Bugaksan|Baegaksan|Naksan|Achasan|Yongmasan|Gwanaksan|Cheonggyesan|Umyeonsan|Maebong|인왕산|북한산|낙산|아차산|용마산|관악산/i;

/**
 * Places whose whole point is spending money — plus the paid attractions that
 * cost more than a budget traveller's whole day.
 *
 * Someone who wrote "we're on a budget" was being handed Lotte World (₩62,000)
 * and KidZania (₩50,000+) as their morning. Naming the big-ticket attractions is
 * blunter than a price feed we do not have, and it is right about the ones that
 * actually come up.
 */
export const PRICEY =
  /department store|duty.?free|\bmalls?\b|luxury|boutique|\bspa\b|백화점|면세|명품|theme ?park|amusement ?park|water ?park|aquarium|observator|observation deck|cruise|ski resort|louis vuitton|gucci|chanel|herm|prada|balenciaga|lotte world|everland|kidzania|seoul sky|n seoul tower/i;

/** Stops whose entire reason to exist is the meat on the grill. */
const MEAT_LED =
  /\bbbq\b|barbecue|samgyeopsal|galbi|bulgogi|jokbal|bossam|chimaek|fried chicken|dakgalbi|gopchang|\bsundae\b|raw fish|sashimi|\bhoe\b|고기|삼겹|갈비|불고기|족발|보쌈|치킨|곱창|막창|회센터/i;

/** The subset that matters for halal and no-pork travellers. */
const PORK_LED = /\bpork\b|samgyeopsal|jokbal|bossam|돼지|삼겹|족발|보쌈|순대/i;

/**
 * Does this stop survive what the traveller told us?
 *
 * A filter rather than a score, because these are things someone said out loud:
 * a person who cannot manage a hill does not want the hill ranked lower, they
 * want it gone.
 */
/** Rides, idol merch and clubs, for someone who said they are with their parents. */
const FOR_THE_YOUNG = /theme park|amusement|seoul land|children|kids|k-?pop|HYBE|photo studio|nail art|busking|nightclub|\bclubs?\b|speakeasy/i;

export function allowedBy(spot: Spot, profile?: TravelProfile): boolean {
  if (!profile) return true;
  const hay = `${spot.name} ${spot.note ?? ""}`;
  // A five-year-old is a mobility constraint nobody thinks to state. Parents who
  // do want the hike can say so, and saying so puts nature on the like list.
  const noClimbing = profile.mobility === "easy" || profile.withParents || (profile.withKids && !profile.likes.includes("nature"));
  if (noClimbing && STRENUOUS.test(hay)) return false;
  if (profile.withParents && FOR_THE_YOUNG.test(hay)) return false;
  if (profile.budget === "low" && PRICEY.test(hay)) return false;
  if (profile.dislikes.some((d) => spot.themes.includes(d))) return false;
  // Saying "we are vegetarian" and then being handed Korean BBQ is the kind of
  // miss that costs the whole answer its credibility. We cannot vet every menu,
  // but we can keep off the list the stops that are *defined* by the meat.
  if (profile.dietary.length) {
    const wantsNoMeat = profile.dietary.includes("vegetarian") || profile.dietary.includes("vegan");
    const wantsNoPork = profile.dietary.includes("no-pork") || profile.dietary.includes("halal");
    if (wantsNoMeat && MEAT_LED.test(hay)) return false;
    if (wantsNoPork && PORK_LED.test(hay)) return false;
  }
  return true;
}

/**
 * Words that say nothing about *which* place this is. Two stops both containing
 * "market" are two markets; two both containing "lotte world tower" are one
 * building listed twice.
 */
const GENERIC_NAME_WORD =
  /^(?:the|a|of|and|in|at|seoul|busan|jeju|gyeongju|korea|korean|market|park|street|food|village|museum|center|centre|hall|tour|tours|cafe|café|house|shop|store|art|old|new)$/i;

export function distinctiveWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9가-힣 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !GENERIC_NAME_WORD.test(w));
}

/**
 * Is this the same landmark under another listing?
 *
 * The feed carries "Lotte World Tower – Seoul Sky" and "Lotte World Tower & Mall"
 * as separate entries, and a day that visits both is a day that visits one place
 * twice. Name-equality dedup cannot see it; two shared distinctive words can.
 */
function samePlaceAs(candidate: Spot, chosen: Spot[]): boolean {
  const mine = distinctiveWords(candidate.name);
  if (!mine.length) return false;
  // "Gwangjang Market" and "Gwangjang Market street food" are one market. When a
  // name carries only one word that identifies it, that word alone is the test.
  const needed = mine.length === 1 ? 1 : 2;
  return chosen.some((s) => {
    const theirs = new Set(distinctiveWords(s.name));
    return mine.filter((w) => theirs.has(w)).length >= needed;
  });
}

function fits(spot: Spot, block: Block): boolean {
  if (block === "any") return true;
  return spot.blocks.includes(block) || spot.blocks.includes("any");
}

/**
 * How well a candidate sits with the day already planned.
 *
 * Theme fit alone produced a day that ran Gayang-dong → Yeonnam → Nowon: three
 * fine places and ninety minutes of subway between them, handed to someone who
 * had just said their mother walks slowly. Restricting the pool to a band of
 * zones was supposed to prevent that, but a live listing whose address we could
 * not parse carries zone "any" and so qualifies for every band.
 *
 * So the day pulls itself together as it goes: once a stop is placed, the next
 * one is ranked partly on being near it. Someone who asked to take it easy —
 * or told us walking is hard — gets that pull much harder, because for them
 * crossing the city is the thing that ruins the day, not a weaker second stop.
 */
export function proximity(spot: Spot, sameDay: Spot[], profile?: TravelProfile): number {
  const tight = profile?.mobility === "easy" || profile?.pace === "relaxed";
  // The first stop sets where the day happens. For someone who needs it compact,
  // opening on a listing we cannot place leaves the rest of the day nothing to
  // cluster around, so prefer a stop with a known address to start from.
  if (!sameDay.length) return tight && spot.zone === "any" ? -2 : 0;
  // Anchor on the last stop we actually know the location of. When the morning
  // was an unplaceable listing, measuring from it makes every candidate equally
  // "far" and the pull collapses — which is how a slow-walker's day still went
  // Seosomun → Seongsu → Nowon after the ranking was supposed to prevent it.
  const anchor = [...sameDay].reverse().find((s) => s.zone !== "any" || coordOf(s));
  if (!anchor) return 0;
  const pull = tight ? 9 : 4;

  // Real distance where we have it. Zones are a stand-in for this and a coarse
  // one — Jongno and Jung-gu are different zones and often a ten-minute walk
  // apart, while two ends of "south" are half an hour on the subway.
  const here = coordOf(spot);
  const there = coordOf(anchor);
  if (here && there) {
    const km = haversineKm(here, there);
    if (km <= 1.2) return pull + 3; // walkable, and pleasant
    if (km <= 3) return pull; // one or two stops
    if (km <= 6) return 0; // a normal city hop
    return -pull * Math.min(2, km / 6); // across town, and worse the further out
  }

  if (spot.area && spot.area !== "Seoul" && spot.area === anchor.area) return pull + 2;
  if (spot.zone !== "any" && spot.zone === anchor.zone) return pull;
  // We don't know where it is; it might be next door, it might be an hour away.
  // For most travellers that gamble is worth a good stop. For the ones who told
  // us distance is the problem it is not — a slow-walker's day came back as
  // Seongsu → Noryangjin → Nowon, every hop an unplaceable listing.
  if (spot.zone === "any") return pull > 4 ? -pull : -1;
  return -pull;
}

/**
 * Build one day from a candidate pool.
 *
 * `offset` is what makes "give me another one" mean anything: at 0 every slot
 * takes its best-scoring candidate, and each step down takes the next one, so a
 * second ask returns a different day rather than the same itinerary again.
 *
 * `fallback` is the wider pool used when the primary one cannot fill the day —
 * a narrow filter (indoor, one zone) was producing two-stop "courses".
 */
function buildDay(
  title: string,
  pool: Spot[],
  themes: string[],
  template: { key: string; block: Block; food?: boolean; any?: string[] }[],
  used: Set<string>,
  offset = 0,
  fallback: Spot[] = [],
  profile?: TravelProfile,
  /** Stops already placed on earlier days — the same market twice is still twice. */
  alreadyPlaced: Spot[] = [],
): DayPlan {
  const rank = (list: Spot[]): Spot[] =>
    [...list].sort((a, b) => score(b, themes) - score(a, themes) || a.id.localeCompare(b.id));
  const ranked = rank(pool);
  const wider = rank(fallback.filter((s) => !pool.includes(s)));
  const stops: Stop[] = [];
  /** Alternatives already offered today — shown once, but still pickable later. */
  const shownAlts = new Set<string>();
  const tightDay = profile?.mobility === "easy" || profile?.pace === "relaxed";
  for (const [slotIndex, slot] of template.entries()) {
    // Where the day has settled. The first stop may come from anywhere in the
    // city; after that, a day promised as walkable has to stay put — the zone
    // band alone did not guarantee it, because the opening stop could be drawn
    // from the city-wide fallback and drag the day across two districts.
    const anchorZone = tightDay ? stops.map((st) => st.spot.zone).find((z) => z !== "any") : undefined;
    // Promised as walkable, so measured: every stop near every other. A place we
    // cannot put on the map cannot be promised to be near.
    const reach = profile?.mobility === "easy" ? 1.6 : 3;
    const near = (s: Spot): boolean => {
      if (!tightDay || s.area === "anywhere") return true;
      const here = whereIs(s);
      return Boolean(here) && stops.every((st) => st.spot.area === "anywhere" || haversineKm(here!, whereIs(st.spot)!) <= reach);
    };
    const suits = (s: Spot): boolean =>
      !used.has(s.id) &&
      near(s) &&
      (!anchorZone || s.zone === anchorZone || s.zone === "any") &&
      fits(s, slot.block) &&
      allowedBy(s, profile) &&
      (!s.onlyIf || themes.includes(s.onlyIf)) &&
      (!slot.food || s.themes.includes("food") || s.themes.includes("market")) &&
      // An evening is dinner, a bar or a view — not a stationery shop that
      // happened to be the next candidate in the list.
      (!slot.any || slot.any.some((t) => s.themes.includes(t)));
    const chosen = [...alreadyPlaced, ...stops.map((st) => st.spot)];
    const notATwin = (s: Spot) => !samePlaceAs(s, chosen);
    const ok = ranked.filter(suits).filter(notATwin);
    // The city-wide fallback exists so a narrow filter cannot produce a two-stop
    // "course". For someone who told us walking is hard it does the opposite:
    // it reaches across Seoul to fill a slot, and a day of three stops in three
    // districts is worse for them than a day of two they can manage. Let it fill
    // the first stop, then keep the day where it started.
    let candidates = ok.length ? ok : tightDay && stops.length ? [] : wider.filter(suits).filter(notATwin);
    if (!candidates.length) continue;
    // Keep the day about what they asked for. As the best matches get struck off
    // across variants, the fallback used to hand a foodie asking for another day
    // a dermatology consultation and a sauna — every stop technically unused and
    // none of them food. Drop the theme only when nothing on-theme is left.
    if (themes.length) {
      const onTheme = candidates.filter((c) => c.themes.some((t) => themes.includes(t)));
      if (onTheme.length) candidates = onTheme;
    }
    // The first stop is the one that has to sell the day. Later variants were
    // opening on entries the feed gave us as a bare name — "Garden of
    // Gratitude", "Cheonggye 5-ga Underground Shopping Center" — which reads as
    // a directory listing, not a recommendation. Lead with something we can say
    // a sentence about, and only drop the rule if nothing qualifies.
    if (!stops.length) {
      const withReason = candidates.filter((c) => c.note);
      if (withReason.length) candidates = withReason;
    }
    // A day of three markets is a list, not an itinerary. Prefer a stop whose
    // lead theme hasn't been used yet, and fall back if that leaves nothing.
    const usedThemes = stops.map((st) => st.spot.themes[0]);
    const fresh = candidates.filter((c) => !usedThemes.includes(c.themes[0]));
    // Re-rank against the day so far, so the second stop is near the first.
    const sameDay = stops.map((st) => st.spot);
    const shortlist = (fresh.length ? fresh : candidates)
      .slice()
      .sort(
        (a, b) =>
          score(b, themes) +
          proximity(b, sameDay, profile) -
          (score(a, themes) + proximity(a, sameDay, profile)) ||
          a.id.localeCompare(b.id),
      );
    // Walk further down the list at every variant, and a different distance in
    // each slot — otherwise the one crowd-pleasing venue wins the morning of
    // every variant and three "different" courses share the same first stop.
    //
    // The stride has to be 1 in the first slot. Multiplying the variant by the
    // template length aliased the moment a shortlist was as short as the day
    // (`3 % 3 === 6 % 3`), and a traveller who asked twice for something else got
    // the same morning both times. Stepping by one guarantees a new headline stop
    // for as many variants as there are candidates; the later slots keep their
    // wider strides so the rest of the day moves too.
    const stride = [1, 2, 3, 5, 7][slotIndex % 5];
    const step = offset * stride;
    const pick = shortlist[step % shortlist.length];
    used.add(pick.id);
    // The alternative is a suggestion, not somewhere they went. Striking it off
    // the same list as the picks burned the pool twice as fast, and a four-stop
    // day across four variants was consuming most of a city — which is how
    // "give me another" started circling back to a stop already shown.
    const alt = shortlist.find((s) => !used.has(s.id) && !shownAlts.has(s.id) && s.id !== pick.id);
    if (alt) shownAlts.add(alt.id);
    stops.push({ block: BLOCK_LABEL[slot.key] ?? slot.key, spot: pick, alt });
  }
  return { title, stops };
}

const EVENING_THEMES = ["food", "nightlife", "view", "market", "cafe"];

const ONE_DAY_TEMPLATE: { key: string; block: Block; food?: boolean; any?: string[] }[] = [
  { key: "morning", block: "morning" },
  { key: "lunch", block: "afternoon", food: true },
  { key: "afternoon", block: "afternoon" },
  { key: "evening", block: "evening", any: EVENING_THEMES },
];
/**
 * Someone asking what to do "on our first evening" does not want a morning.
 * The generic half-day starts at breakfast and reads as an answer to a question
 * they did not ask.
 */
const EVENING_HALF_DAY_TEMPLATE: { key: string; block: Block; food?: boolean; any?: string[] }[] = [
  { key: "afternoon", block: "any" },
  { key: "food", block: "any", food: true },
  { key: "evening", block: "evening", any: EVENING_THEMES },
];

const HALF_DAY_TEMPLATE: { key: string; block: Block; food?: boolean; any?: string[] }[] = [
  { key: "morning", block: "any" },
  { key: "food", block: "any", food: true },
  { key: "afternoon", block: "any" },
];

/** Top zones in a city by total theme score (so each day clusters to minimise travel). */
function rankZones(themes: string[], city: City, catalogue: Spot[] = ALL_SPOTS): string[] {
  const byZone = new Map<string, number>();
  for (const s of catalogue) {
    if (cityOf(s) !== city || s.zone === "any") continue;
    byZone.set(s.zone, (byZone.get(s.zone) ?? 0) + score(s, themes));
  }
  return [...byZone.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([z]) => z);
}

const SPOT_BY_ID = new Map(ALL_SPOTS.map((s) => [s.id, s]));

// Hand-tuned "golden" 1-day courses for the marquee single personas (the
// signature half of the hybrid). Combos and other durations use the engine.
const SIGNATURES: Record<string, { block: string; id: string }[]> = {
  "beauty:1-day": [
    { block: "🌅 Morning", id: "gyeongbokgung" },
    { block: "🍜 Lunch / market", id: "gwangjang" },
    { block: "☕ Afternoon", id: "seongsu" },
    { block: "📸 Photo", id: "insaengnecut" },
    { block: "🌃 Evening", id: "myeongdong" },
  ],
  "family:1-day": [
    { block: "🌅 Morning", id: "gyeongbokgung" },
    { block: "🍜 Lunch / market", id: "gwangjang" },
    { block: "☀️ Afternoon", id: "coexaqua" },
    { block: "🌃 Evening", id: "hangang" },
  ],
  "kpop:1-day": [
    { block: "🌅 Morning", id: "hybe" },
    { block: "🛍️ Afternoon", id: "hongdaeshop" },
    { block: "🍜 Eat", id: "gwangjang" },
    { block: "🌃 Evening", id: "bbq" },
  ],
  "foodie:1-day": [
    { block: "🌅 Morning / market", id: "gwangjang" },
    { block: "🍜 Lunch", id: "tongin" },
    { block: "☕ Afternoon", id: "yeonnam" },
    { block: "🌃 Evening", id: "bbq" },
  ],
  "culture:1-day": [
    { block: "🌅 Morning", id: "changdeokgung" },
    { block: "🏯 Then", id: "bukchon" },
    { block: "🍜 Lunch / market", id: "gwangjang" },
    { block: "☀️ Afternoon", id: "insadong" },
    { block: "🏺 Evening", id: "nationalmuseum" },
  ],
  "couple:1-day": [
    { block: "🌅 Morning", id: "bukchon" },
    { block: "👘 Then", id: "gyeongbokgung" },
    { block: "🍜 Lunch / market", id: "gwangjang" },
    { block: "☕ Afternoon", id: "ikseon" },
    { block: "🌃 Evening", id: "nseoultower" },
  ],
};

export interface Course {
  days: DayPlan[];
  themes: string[];
}

/** One entry per place, keeping the first (curated) of any duplicate name. */
function dedupeByName(spots: Spot[]): Spot[] {
  const seen = new Map<string, Spot>();
  /** distinctive word → the kept spots carrying it, so a twin is a lookup. */
  const byWord = new Map<string, Spot[]>();
  const out: Spot[] = [];
  for (const s of spots) {
    // "Tongin Market" and "Tongin Market (coin lunchbox)" are one place.
    const key = s.name
      .toLowerCase()
      .replace(/\([^)]*\)/g, "")
      .replace(/[^a-z가-힣0-9]/g, "");
    if (!key) continue;
    // An exact key is not enough: "Gwangjang Market" and "Gwangjang Market
    // street food" are the same market under two keys, and both were surviving
    // — so a day could hold one of each, and the copy that won the slot was
    // whichever had the longer blurb rather than the one carrying coordinates.
    //
    // Looked up through a word index rather than by scanning what we have kept:
    // the scan was O(n²) over five hundred candidates and pushed the course tool
    // past its own five-second budget.
    const words = distinctiveWords(s.name);
    const nearby = new Set<Spot>();
    for (const w of words) for (const o of byWord.get(w) ?? []) nearby.add(o);
    const twin = [...nearby].find((o) => samePlaceAs(s, [o]));
    const kept = seen.get(key) ?? twin;
    if (kept) {
      // The curated entry wins, because it carries the hand-written reason to
      // go. But the live twin knows where the place actually is and which exit
      // to use, and throwing that away was leaving the curated half of every day
      // unroutable — the transit summary simply never appeared.
      //
      // The curated entries are module-level objects, so this fills them in once
      // and they keep it — which is the point: it is the same place every time.
      if (kept.lat == null && s.lat != null) {
        kept.lat = s.lat;
        kept.lng = s.lng;
      }
      if (!kept.access && s.access) kept.access = s.access;
      continue;
    }
    seen.set(key, s);
    for (const w of words) {
      const list = byWord.get(w);
      if (list) list.push(s);
      else byWord.set(w, [s]);
    }
    out.push(s);
  }
  return out;
}

/** Compose a course for the (personas, duration, themes, city) request. */
export function composeCourse(
  personas: PersonaDef[],
  duration: Duration,
  explicitThemes: string[],
  city: City = "Seoul",
  indoor = false,
  /** 0 is the best answer; each step is a different one, for "give me another". */
  variant = 0,
  /** Live candidates from the city's tourism data, behind the curated ones. */
  extra: Spot[] = [],
  /** What the traveller told us about how they want to travel. */
  profile?: TravelProfile,
  /** They asked about an evening specifically — anchor the plan there. */
  eveningOnly = false,
  /**
   * Lower-cased names of stops the traveller has already been shown.
   *
   * The variant counter recomposes earlier variants to know what to strike off,
   * which only works if the candidate pool is identical between calls — and it
   * is not, because the live pool fills in behind the answer. Naming what was
   * actually served makes "another one" reliable rather than usually right.
   */
  alreadyShown: string[] = [],
): Course {
  const themes = wantedThemes(personas, explicitThemes);
  // Someone who asked to take it easy gets a day with room in it, not the same
  // four stops at the same speed; someone who asked to see everything gets more.
  const dayTemplate =
    profile?.pace === "relaxed"
      ? ONE_DAY_TEMPLATE.filter((t) => t.key !== "afternoon")
      : profile?.pace === "packed"
        ? [...ONE_DAY_TEMPLATE, { key: "late", block: "evening" as Block, any: EVENING_THEMES }]
        : ONE_DAY_TEMPLATE;
  // Curated and live overlap — "Tongin Market" arrives from both, and a day that
  // sends you to the same market twice is worse than one that never mentions it.
  // Curated wins, because it is the entry with the reason to go written on it.
  const month = new Date(Date.now() + 9 * 3600_000).getUTCMonth() + 1;
  const inSeason = (s: Spot): boolean => !s.months || s.months.includes(month);
  const catalogue = (extra.length ? dedupeByName([...ALL_SPOTS, ...extra]) : ALL_SPOTS).filter((s) => inSeason(s) && !cannotVisit(s.name) && (indoor || !s.rainyDay));
  const zones = rankZones(themes, city, catalogue);
  const used = new Set<string>();
  const inZones = (zs: string[]) => {
    const pool = catalogue.filter((s) => cityOf(s) === city && (zs.includes(s.zone) || s.zone === "any"));
    // Raining? Keep only sheltered stops — unless that leaves too few to fill a day,
    // in which case lead with them and let the rest follow.
    if (!indoor) return pool;
    const sheltered = pool.filter(isIndoorSpot);
    if (sheltered.length >= 3) return sheltered;
    // A garden is no use in the rain however near it is: look across town first.
    const across = catalogue.filter((s) => cityOf(s) === city && isIndoorSpot(s));
    return across.length >= 3 ? across : [...sheltered, ...pool.filter((s) => !isIndoorSpot(s))];
  };
  // Every whole city in the pool, for when a narrow filter starves a day.
  const wholeCity = catalogue.filter((s) => cityOf(s) === city);
  const dryCity = wholeCity.filter(isIndoorSpot);
  const cityPool = indoor && dryCity.length >= 3 ? dryCity : wholeCity;
  // A day's 1-2 adjacent zones. The variant rotates which part of the city
  // anchors the day, so "another" moves you across town rather than shuffling
  // the same three streets.
  //
  // The step is one, not two. Two is a no-op whenever the zone count divides it
  // — with two zones in play every variant landed on the same band, and a
  // traveller asking "something else please" got back a byte-identical day.
  const band = (i: number) => {
    if (!zones.length) return zones;
    const start = (i + variant) % zones.length;
    const picked = [...zones, ...zones].slice(start, start + 2);
    return picked.length ? picked : zones.slice(0, 2);
  };
  /**
   * One whole course at a given variant, drawing from — and adding to — `seen`.
   *
   * Stepping further down a ranked list was not enough on its own: a different
   * variant reshuffles which part of the city anchors the day, and the same
   * crowd-pleaser can sit at index 1 of one shortlist and index 2 of the next.
   * A traveller who asks twice for something else should never be handed a stop
   * they have already been shown, so every earlier variant is composed first and
   * its picks are struck off before this one is built.
   */
  // Told by name what they have seen, the best of what is left is the next day;
  // stepping further down the list as well only skipped the good ones.
  const named = alreadyShown.length > 0;
  const compose = (v: number, seen: Set<string>): DayPlan[] => {
    const bandAt = (i: number) => {
      if (!zones.length) return zones;
      const start = (i + v) % zones.length;
      // One zone for someone who told us distance is the problem, two for
      // everyone else. Two adjacent zones is still half of Seoul when the day
      // has to be walkable — a "less walking" plan came back Jungnang → Mapo.
      const width = profile?.mobility === "easy" || profile?.pace === "relaxed" ? 1 : 2;
      const picked = [...zones, ...zones].slice(start, start + width);
      return picked.length ? picked : zones.slice(0, 2);
    };
    const out: DayPlan[] = [];
    const placed: Spot[] = [];
    const day = (title: string, bandIndex: number, tpl = dayTemplate) => {
      const build = (i: number, used: Set<string>) => buildDay(title, inZones(bandAt(i)), themes, tpl, used, named ? 0 : v, cityPool, profile, placed);
      // A day that has to be walkable depends on where it starts. Try each part of
      // the city and keep the first that fills, rather than two stops and a gap.
      let at = bandIndex;
      if (profile?.mobility === "easy" || profile?.pace === "relaxed") {
        let best = 0;
        for (let i = 0; i < Math.max(1, zones.length); i++) {
          const n = build(bandIndex + i, new Set(seen)).stops.filter((st) => st.spot.area !== "anywhere").length;
          if (n > best) [best, at] = [n, bandIndex + i];
          if (n >= tpl.length) break;
        }
      }
      const built = build(at, seen);
      placed.push(...built.stops.map((st) => st.spot));
      out.push(built);
    };
    if (duration === "half-day") day(eveningOnly ? "Evening" : "Half-day", 0, eveningOnly ? EVENING_HALF_DAY_TEMPLATE : HALF_DAY_TEMPLATE);
    else if (duration === "2-day") {
      day("Day 1", 0);
      day("Day 2", 2);
    } else if (duration === "3-day") {
      day("Day 1", 0);
      day("Day 2", 2);
      day("Day 3", 4);
    } else day("1-day", 0);
    return out;
  };

  // 1-day Seoul single-persona has a hand-written signature day, which is the
  // single best answer — so it is variant 0 only, and only when the traveller has
  // not told us anything a fixed sequence cannot honour (a bad knee, a budget,
  // shelter from the rain).
  const signature =
    duration === "1-day" &&
    !indoor &&
    city === "Seoul" &&
    personas.length === 1 &&
    (!profile || isEmptyProfile(profile))
      ? SIGNATURES[`${personas[0].key}:1-day`]?.map((x) => {
          const spot = SPOT_BY_ID.get(x.id);
          // The river evening out of season becomes the view from indoors.
          return spot && !inSeason(spot) ? { ...x, id: "seoulsky" } : x;
        })
      : undefined;
  if (signature && variant === 0) {
    const stops = signature.map((x) => ({ block: x.block, spot: SPOT_BY_ID.get(x.id)! })).filter((st) => st.spot);
    return { days: [{ title: "1-day", stops }], themes };
  }

  // What the traveller has already been shown is what must not come back. When
  // variant 0 was answered with the signature, striking off the *engine's*
  // variant 0 struck off a day nobody saw — and the hand-written day's stops
  // came round again on the very next ask. Strike off what was actually served.
  // Anything already served is struck off by name before a single slot is
  // filled, so it cannot come back however the pool has changed underneath us.
  if (alreadyShown.length) {
    for (const spot of catalogue) {
      const n = spot.name.toLowerCase();
      if (alreadyShown.some((shown) => n.includes(shown) || shown.includes(n))) used.add(spot.id);
    }
  }
  if (signature) for (const x of signature) used.add(x.id);
  if (!named) for (let k = signature ? 1 : 0; k < variant; k++) compose(k, used);
  let days = compose(variant, used);
  // Every candidate struck off eventually — a two-stop "course" is worse than
  // one that circles back, so start the rotation over rather than thinning out.
  const total = days.reduce((n, d) => n + d.stops.length, 0);
  if (total < days.length * 2) days = compose(variant, new Set<string>());
  return { days, themes };
}
