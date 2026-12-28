/**
 * Korean→English romanization for Seoul subway/place names, so an English-first
 * product never shows raw Hangul a foreign visitor can't read (review item U1).
 *
 * Coverage is a curated set of major / transfer / tourist stations. Unknown
 * names fall back to the original Korean (never breaks). One canonical list
 * drives both directions: EN/alias→KO (input resolution) and KO→EN (display).
 */

import SIGNS_RAW from "./data/stationCoords.json" with { type: "json" };
import { cjkToKorean, resolveName, type Resolution } from "./fuzzy.js";
import { romanizeHangul } from "./hangul.js";

export interface StationPair {
  ko: string;
  en: string;
  aliases?: string[]; // extra English/colloquial inputs
}

// Curated Seoul Metro stations (lines 1–9 + key transfers/tourist stops).
const STATIONS: StationPair[] = [
  { ko: "강남", en: "Gangnam" },
  { ko: "역삼", en: "Yeoksam" },
  { ko: "선릉", en: "Seolleung" },
  { ko: "삼성", en: "Samseong", aliases: ["coex"] },
  { ko: "잠실", en: "Jamsil" },
  { ko: "잠실새내", en: "Jamsillaenae" },
  { ko: "종합운동장", en: "Sports Complex" },
  { ko: "건대입구", en: "Konkuk Univ.", aliases: ["konkuk", "konkuk university"] },
  { ko: "성수", en: "Seongsu" },
  { ko: "뚝섬", en: "Ttukseom" },
  { ko: "왕십리", en: "Wangsimni" },
  { ko: "신촌", en: "Sinchon" },
  { ko: "이대", en: "Ewha Womans Univ.", aliases: ["ewha"] },
  { ko: "홍대입구", en: "Hongik Univ.", aliases: ["hongdae", "hongik", "hongik university"] },
  { ko: "합정", en: "Hapjeong" },
  { ko: "당산", en: "Dangsan" },
  { ko: "신도림", en: "Sindorim" },
  { ko: "사당", en: "Sadang" },
  { ko: "교대", en: "Seoul Nat'l Univ. of Education", aliases: ["gyodae"] },
  { ko: "서울대입구", en: "Seoul Nat'l Univ.", aliases: ["snu", "seoul national university"] },
  { ko: "서초", en: "Seocho" },
  { ko: "방배", en: "Bangbae" },
  { ko: "낙성대", en: "Nakseongdae" },
  { ko: "봉천", en: "Bongcheon" },
  { ko: "신림", en: "Sillim" },
  { ko: "신대방", en: "Sindaebang" },
  { ko: "구로디지털단지", en: "Guro Digital Complex", aliases: ["guro digital"] },
  { ko: "대림", en: "Daerim" },
  { ko: "문래", en: "Mullae" },
  { ko: "잠실나루", en: "Jamsillaru" },
  { ko: "강동", en: "Gangdong" },
  { ko: "천호", en: "Cheonho" },
  { ko: "약수", en: "Yaksu" },
  { ko: "금호", en: "Geumho" },
  { ko: "시청", en: "City Hall" },
  { ko: "을지로입구", en: "Euljiro 1-ga", aliases: ["euljiro"] },
  { ko: "을지로3가", en: "Euljiro 3-ga" },
  { ko: "동대문역사문화공원", en: "Dongdaemun History & Culture Park", aliases: ["ddp"] },
  { ko: "동대문", en: "Dongdaemun" },
  { ko: "종로3가", en: "Jongno 3-ga" },
  { ko: "종각", en: "Jonggak" },
  { ko: "서울역", en: "Seoul Station" },
  // "서울" alone is the CITY. Mapping it to "Seoul Station" corrupted every name
  // that merely contains it: 서울교회 → "Seoul StationGyohoe", 서울도시가스 →
  // "Seoul StationDosigaseu", 북서울꿈의숲 → "BukSeoul StationKkumuisup".
  { ko: "서울", en: "Seoul", aliases: ["seoul"] },
  { ko: "용산", en: "Yongsan" },
  { ko: "청량리", en: "Cheongnyangni" },
  { ko: "신설동", en: "Sinseol-dong" },
  { ko: "명동", en: "Myeongdong" },
  { ko: "충무로", en: "Chungmuro" },
  { ko: "광화문", en: "Gwanghwamun" },
  { ko: "경복궁", en: "Gyeongbokgung" },
  { ko: "안국", en: "Anguk", aliases: ["insadong"] },
  { ko: "혜화", en: "Hyehwa" },
  { ko: "동대입구", en: "Dongguk Univ.", aliases: ["dongguk university"] },
  { ko: "압구정", en: "Apgujeong" },
  { ko: "신사", en: "Sinsa", aliases: ["garosugil"] },
  { ko: "고속터미널", en: "Express Bus Terminal", aliases: ["express bus terminal"] },
  { ko: "양재", en: "Yangjae" },
  { ko: "이태원", en: "Itaewon" },
  { ko: "녹사평", en: "Noksapyeong" },
  { ko: "삼각지", en: "Samgakji" },
  { ko: "공덕", en: "Gongdeok" },
  { ko: "디지털미디어시티", en: "Digital Media City", aliases: ["dmc", "digital media city"] },
  { ko: "김포공항", en: "Gimpo Int'l Airport", aliases: ["gimpo airport"] },
  { ko: "여의도", en: "Yeouido" },
  { ko: "노량진", en: "Noryangjin" },
  { ko: "서울숲", en: "Seoul Forest", aliases: ["seoul forest"] },
  { ko: "수유", en: "Suyu" },
  { ko: "창동", en: "Chang-dong" },
  { ko: "노원", en: "Nowon" },
  { ko: "회기", en: "Hoegi" },
  { ko: "군자", en: "Gunja" },
  { ko: "아차산", en: "Achasan" },
  { ko: "강변", en: "Gangbyeon" },
  { ko: "수서", en: "Suseo" },
  { ko: "가락시장", en: "Garak Market" },
  { ko: "중앙보훈병원", en: "Junggang Veterans Hospital" },
  { ko: "신논현", en: "Sinnonhyeon" },
  { ko: "봉은사", en: "Bongeunsa" },
  { ko: "올림픽공원", en: "Olympic Park" },
  { ko: "석촌", en: "Seokchon" },
  // Line 1 / Gyeongui–Jungang / Suin-Bundang termini & common destinations
  { ko: "광운대", en: "Gwangun-dae" },
  { ko: "문산", en: "Munsan" },
  { ko: "인천", en: "Incheon" },
  { ko: "소요산", en: "Soyosan" },
  { ko: "동두천", en: "Dongducheon" },
  { ko: "양주", en: "Yangju" },
  { ko: "의정부", en: "Uijeongbu" },
  { ko: "천안", en: "Cheonan" },
  { ko: "신창", en: "Sinchang" },
  { ko: "서동탄", en: "Seodongtan" },
  { ko: "병점", en: "Byeongjeom" },
  { ko: "오이도", en: "Oido" },
  { ko: "안산", en: "Ansan" },
  { ko: "부평", en: "Bupyeong" },
  { ko: "용문", en: "Yongmun" },
  { ko: "지평", en: "Jipyeong" },
  { ko: "대화", en: "Daehwa" },
  { ko: "구로", en: "Guro" },
  { ko: "온수", en: "Onsu" },
  { ko: "수원", en: "Suwon" },
  { ko: "정왕", en: "Jeongwang" },
  { ko: "범계", en: "Beomgye" },
  { ko: "당고개", en: "Danggogae" },
  { ko: "오금", en: "Ogeum" },
  { ko: "마천", en: "Macheon" },
  { ko: "암사", en: "Amsa" },
  { ko: "방화", en: "Banghwa" },
  { ko: "신논현", en: "Sinnonhyeon" },
  { ko: "사평", en: "Sapyeong" },
  { ko: "응암", en: "Eungam" },
  { ko: "장암", en: "Jangam" },
  { ko: "총신대입구", en: "Chongshin Univ." },
  { ko: "이수", en: "Isu" },
  { ko: "구파발", en: "Gupabal" },
  { ko: "지축", en: "Jichuk" },
  { ko: "대곡", en: "Daegok" },
  { ko: "왕십리", en: "Wangsimni" },
  { ko: "청구", en: "Cheonggu" },
  { ko: "보문", en: "Bomun" },
  { ko: "인천공항1터미널", en: "Incheon Airport T1" },
  { ko: "인천공항2터미널", en: "Incheon Airport T2" },
  { ko: "서강대", en: "Sogang Univ." },
  { ko: "공항화물청사", en: "Airport Cargo Terminal" },
  { ko: "검암", en: "Geomam" },
  { ko: "계양", en: "Gyeyang" },
  // more frequently-seen current-location / terminus stations
  { ko: "아현", en: "Ahyeon" },
  { ko: "한남", en: "Hannam" },
  { ko: "마곡나루", en: "Magongnaru" },
  { ko: "운서", en: "Unseo" },
  { ko: "야당", en: "Yadang" },
  { ko: "가좌", en: "Gajwa" },
  { ko: "일산", en: "Ilsan" },
  { ko: "덕소", en: "Deokso" },
  { ko: "영등포구청", en: "Yeongdeungpo-gu Office" },
  { ko: "곡산", en: "Goksan" },
  { ko: "대곡", en: "Daegok" },
  { ko: "행신", en: "Haengsin" },
  { ko: "능곡", en: "Neunggok" },
  { ko: "백석", en: "Baekseok" },
  { ko: "지축", en: "Jichuk" },
  { ko: "구반포", en: "Gubanpo" },
  { ko: "동작", en: "Dongjak" },
  { ko: "이촌", en: "Ichon" },
  { ko: "옥수", en: "Oksu" },
  { ko: "응봉", en: "Eungbong" },
  { ko: "중랑", en: "Jungnang" },
  { ko: "상봉", en: "Sangbong" },
  { ko: "망우", en: "Mangu" },
  { ko: "양원", en: "Yangwon" },
  { ko: "구리", en: "Guri" },
  { ko: "도농", en: "Donong" },
  // The Everline, whose station names came out as "Jeondae.Ebeoraendeu" once the
  // line was joined up and routes started using it (D-060). Signed names.
  { ko: "전대.에버랜드", en: "Jeondae·Everland" },
  { ko: "강남대", en: "Kangnam Univ." },
  { ko: "지석", en: "Jiseok" },
  { ko: "어정", en: "Eojeong" },
  { ko: "동백", en: "Dongbaek" },
  { ko: "삼가", en: "Samga" },
  { ko: "시청.용인대", en: "Yongin City Hall·Yongin Univ." },
  { ko: "명지대", en: "Myongji Univ." },
  { ko: "김량장", en: "Gimnyangjang" },
  { ko: "용인중앙시장", en: "Yongin Jungang Market" },
  { ko: "고진", en: "Gojin" },
  { ko: "보평", en: "Bopyeong" },
  { ko: "둔전", en: "Dunjeon" },
];

const KO_TO_EN = new Map<string, string>();
const INPUT_TO_KO = new Map<string, string>();
for (const s of STATIONS) {
  KO_TO_EN.set(s.ko, s.en);
  INPUT_TO_KO.set(s.en.toLowerCase(), s.ko);
  INPUT_TO_KO.set(s.ko, s.ko);
  for (const a of s.aliases ?? []) INPUT_TO_KO.set(a.toLowerCase(), s.ko);
}

/**
 * Every station in the capital area by the names on its own sign. The list above
 * has the ones visitors use most, with their nicknames; for the other half of
 * the network "Mangwon Station" used to be answered with trains at Yangwon.
 */
const bareName = (n: string): string => n.toLowerCase().replace(/[`’]/g, "'").replace(/\s+/g, " ").trim().replace(/\s*station$|[역駅站]$/, "").trim();
const ON_THE_SIGN = new Map<string, string>();
const SIGN_TO_PAIR = new Map<string, StationPair>();
const EVERY_STATION: StationPair[] = [...STATIONS];
for (const s of SIGNS_RAW as { k: string; e: string; j?: string; z?: string }[]) {
  const ko = s.k.replace(/역$/, "");
  const en = s.e.replace(/`/g, "'").replace(/ {2,}/g, " & ").replace(/^[a-z]/, (c) => c.toUpperCase());
  if (/^[A-Z]/.test(en)) ON_THE_SIGN.set(ko, en);
  const pair = STATIONS.find((p) => p.ko.replace(/역$/, "") === ko) ?? { ko, en };
  // 석남 and 성남 are both "Seongnam"; the city is the one people mean.
  for (const n of [...(ko === "석남" ? [] : [en, s.e]), s.j ?? "", s.z ?? ""]) if (n && !SIGN_TO_PAIR.has(bareName(n))) SIGN_TO_PAIR.set(bareName(n), pair);
  if (!STATIONS.includes(pair)) EVERY_STATION.push(pair);
}

// Longest Korean names first, so "을지로3가" wins over "을지로" during replace.
const KO_NAMES_BY_LEN = [...KO_TO_EN.keys()].sort((a, b) => b.length - a.length);

const stationKeys = (s: StationPair): string[] => [s.en, s.ko, ...(s.aliases ?? [])];

/**
 * Resolve user input to a station, tolerating typos/case/spacing and offering
 * "did you mean?" candidates when not confident:
 *  - exact: an exact map hit, Korean input, or a confident fuzzy match.
 *  - suggest: plausible but unsure → caller should ask the user.
 *  - none: nothing close.
 */
export function resolveStationFuzzy(input: string): Resolution<StationPair> {
  const raw = input.trim();
  if (!raw) return { kind: "none" };
  // Korean input → use as the API name directly (unknown Korean passes through).
  if (/[가-힣]/.test(raw)) {
    const ko = raw.replace(/\s*station$/i, "").replace(/역$/u, "");
    return { kind: "exact", item: STATIONS.find((s) => s.ko === ko) ?? { ko, en: ON_THE_SIGN.get(ko) ?? ko } };
  }
  // Exact English/alias hit (collapse repeated spaces first).
  const exactKo = INPUT_TO_KO.get(raw.toLowerCase().replace(/\s+/g, " "));
  if (exactKo) {
    const f = STATIONS.find((s) => s.ko === exactKo);
    if (f) return { kind: "exact", item: f };
  }
  const sign = SIGN_TO_PAIR.get(bareName(raw));
  if (sign) return { kind: "exact", item: sign };
  if (/[぀-ヿ㐀-鿿]/.test(raw)) {
    const ko = cjkToKorean(bareName(raw)).replace(/入口$/, "입구");
    const near = [ko, `${ko}입구`].find((n) => inTheCapital(n));
    if (near) return resolveStationFuzzy(near);
  }
  // Fuzzy fallback (typos, spacing, partial names).
  const known = resolveName(raw, STATIONS, stationKeys, { exact: 0.85, suggest: 0.6, maxSuggest: 3 });
  // "Jeonju" is a city, not a slip of the finger for Eonju: a typo keeps its first letter.
  if (known.kind === "exact" && stationKeys(known.item).some((k) => k[0].toLowerCase() === raw[0].toLowerCase())) return known;
  // Among all six hundred something always looks close, so there it only asks.
  return resolveName(raw, EVERY_STATION, stationKeys, { exact: 1.01, suggest: 0.6, maxSuggest: 3 });
}

/** Resolve user input (English, alias, Korean, or a close typo) to the Korean
 *  station name. Returns undefined when not confident (caller may then suggest). */
export function resolveStationKo(input: string): string | undefined {
  const r = resolveStationFuzzy(input);
  return r.kind === "exact" ? r.item.ko : undefined;
}

export { romanizeHangul };

const signOf = (ko: string): string | undefined => KO_TO_EN.get(ko) ?? ON_THE_SIGN.get(ko);

/** Romanize a single Korean station name. Falls back to the original Korean. */
/** Whether the capital has a station of this name (Korean, with or without 역). */
export const inTheCapital = (ko: string): boolean => KO_TO_EN.has(ko.replace(/역$/, "")) || ON_THE_SIGN.has(ko.replace(/역$/, ""));

export function romanizeStation(ko: string): string {
  const trimmed = (ko ?? "").trim();
  const name = trimmed.replace(/역$/, ""); // station names from the API omit 역
  return signOf(name) ?? romanizeHangul(name); // official name, else transliterate
}

/** Subway/rail line names → English (order matters: longest/most specific first). */
const LINE_PATTERNS: [RegExp, string][] = [
  [/수도권\s*(\d)호선/g, "Line $1"],
  [/(\d)호선/g, "Line $1"],
  [/경의중앙선/g, "Gyeongui–Jungang Line"],
  [/수인분당선/g, "Suin–Bundang Line"],
  [/신분당선/g, "Sinbundang Line"],
  [/분당선/g, "Bundang Line"],
  [/공항철도/g, "Airport Railroad"],
  [/경춘선/g, "Gyeongchun Line"],
  [/우이신설선/g, "Ui–Sinseol Line"],
  [/서해선/g, "Seohae Line"],
  [/김포골드라인/g, "Gimpo Goldline"],
  [/신림선/g, "Sillim Line"],
  [/지선/g, " Branch"], // e.g. 성수지선 → "Seongsu Branch", 신정지선 → "Sinjeong Branch"
  // common bus-stop descriptive suffixes from ODsay
  [/버스환승센터/g, " Bus Transfer Center"],
  [/(\d+)번\s*승강장/g, "Platform $1"],
  [/(\d+)번\s*출구/g, "Exit $1"],
  [/\(?급행\)?/g, " (express)"],
  [/\(?완행\)?/g, " (local)"],
];

/** Replace known Korean station + line names inside free text with English. */
export function romanizeText(text: string): string {
  let out = text ?? "";
  const whole = signOf(out.trim());
  if (whole) return whole;
  for (const ko of KO_NAMES_BY_LEN) {
    if (out.includes(ko)) out = out.split(ko).join(KO_TO_EN.get(ko)!);
  }
  for (const [re, en] of LINE_PATTERNS) out = out.replace(re, en);
  return romanizeHangul(out); // transliterate any Korean the maps didn't cover
}

/**
 * Format a subway direction string like "성수행 - 신설동방면" into English:
 * "to Seongsu (via Sinseol-dong)". Falls back to romanizing the whole string.
 */
export function formatSubwayDirection(trainLineNm: string): string {
  let s = (trainLineNm ?? "").trim();
  // Pull off an express/local marker first so it can't break the 행/방면 parse.
  const speed = /급행/.test(s) ? " (express)" : /완행/.test(s) ? " (local)" : "";
  s = s.replace(/\s*[(]?\s*(급행|완행)\s*[)]?\s*/g, " ").trim();
  const m = s.match(/^(.+?)행(?:\s*-\s*(.+?)방면)?$/);
  if (m) {
    // romanizeText (substring replace) handles compound names like "신촌(경의중앙선)".
    const dest = romanizeText(m[1]);
    return (m[2] ? `to ${dest} (via ${romanizeText(m[2])})` : `to ${dest}`) + speed;
  }
  return romanizeText(s) + speed;
}

/**
 * A station as a foreign visitor needs to see it: the name they can pronounce and
 * type, next to the Hangul printed on the platform sign they have to match.
 *
 * One without the other fails in a different way — romanization alone can't be
 * matched against a sign, and Hangul alone can't be read, said to a taxi driver,
 * or typed into a map.
 */
export function stationLabel(ko: string): string {
  const raw = (ko ?? "").trim();
  if (!raw || !/[가-힣]/.test(raw)) return raw;
  // romanizeStation strips the 역 suffix before looking a name up, so 서울역 comes
  // back as "Seoul" — the city, not the station. Put the word back when it was there.
  const base = romanizeStation(raw);
  const en = /역$/.test(raw) && !/\bstation$/i.test(base) ? `${base} Station` : base;
  return en && en !== raw ? `${en} (${raw})` : raw;
}
