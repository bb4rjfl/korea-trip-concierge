/**
 * A bus stop's name, as a visitor can use it.
 *
 * Machine romanization of a whole stop sign gave "Suwonyeok 10 Beonchulgu.
 * Heonhyeoluijip" and "Jejugukjegonghang 1(Pyoseon,Seongsan,Namwon)" — neither
 * readable nor matchable against anything. A stop sign names the place first
 * and a second landmark or the lines it serves after a dot or a bracket, and
 * most of what is on it is a handful of words: station, exit, entrance,
 * terminal, market. So the first name is translated where it is a known word
 * and romanized where it is a name, and the full Korean — the thing to match
 * against the sign and the bus screen — follows in brackets.
 */

import { romanizeHangul, romanizeStation } from "./romanize.js";

const WORDS: [RegExp, string][] = [
  [/(\d+)\s*번\s*출구/g, " Exit $1 "],
  [/국제공항/g, " Int'l Airport "],
  [/시외버스터미널/g, " Intercity Bus Terminal "],
  [/고속버스터미널/g, " Express Bus Terminal "],
  [/종합버스터미널|버스터미널|터미널/g, " Bus Terminal "],
  [/공항/g, " Airport "],
  [/환승센터/g, " Transfer Center "],
  [/승강장/g, " Bay "],
  // Only the word station — not the 역 inside 역전시장.
  [/역(?=$|\d|앞|입구|중앙|환승|광장|\s|\[)/g, " Station "],
  [/광장/g, " Plaza "],
  [/국립/g, " National "],
  [/입구/g, " Entrance "],
  [/해수욕장/g, " Beach "],
  [/선착장/g, " Pier "],
  [/시장/g, " Market "],
  [/매표소/g, " Ticket Office "],
  [/주차장/g, " Car Park "],
  [/사거리|삼거리|교차로/g, " Junction "],
  [/앞$/g, ""],
  [/\[동\]/g, " (east side)"],
  [/\[서\]/g, " (west side)"],
  [/\[남\]/g, " (south side)"],
  [/\[북\]/g, " (north side)"],
];

/** The rest of what Seoul's signs are made of: buildings that a stop is named after. */
const BUILDINGS: [RegExp, string][] = [
  [/아파트/g, " Apts "],
  [/초등학교/g, " Elementary School "],
  [/중학교/g, " Middle School "],
  [/고등학교/g, " High School "],
  [/대학교/g, " Univ. "],
  [/주민센터|동주민센터/g, " Community Center "],
  [/구청/g, " District Office "],
  [/시청/g, " City Hall "],
  [/경찰서/g, " Police Station "],
  [/소방서/g, " Fire Station "],
  [/우체국/g, " Post Office "],
  [/도서관/g, " Library "],
  [/박물관/g, " Museum "],
  [/미술관/g, " Art Museum "],
  [/백화점/g, " Dept. Store "],
  [/병원/g, " Hospital "],
  [/교회/g, " Church "],
  [/성당/g, " Cathedral "],
  [/공원/g, " Park "],
  [/호텔/g, " Hotel "],
  [/차고지/g, " Bus Depot "],
  [/전철역/g, " Station "],
];

/** "신사역1번출구" → 신사 — the station a sign's name is about, if it is about one. */
const STATION_NAME = /^([가-힣0-9]{1,12}?)역(?=$|\d|앞|입구|중앙|환승|광장|\s|\[)/u;

export function busStopLabel(ko: string): string {
  const raw = (ko ?? "").trim();
  if (!/[가-힣]/.test(raw)) return raw;
  const names = raw
    .replace(/지하철\s*\d*호선/g, "")
    .split(/[.·(),]/)
    .map((x) => x.trim())
    .filter(Boolean);
  // A sign often names a building first and the station second; the station is
  // the one a visitor has on their map.
  let head = names.find((x) => STATION_NAME.test(x)) ?? names[0] ?? raw;
  const station = STATION_NAME.exec(head)?.[1];
  if (station) {
    const en = romanizeStation(station);
    if (en && !/[가-힣]/.test(en)) head = `${en}${head.slice(station.length)}`;
  }
  for (const [re, en] of [...WORDS, ...BUILDINGS]) head = head.replace(re, en);
  // "대치SK뷰": Latin set solid into Hangul is a separate word once romanized.
  head = head.replace(/([가-힣])([A-Za-z])/g, "$1 $2").replace(/([A-Za-z])([가-힣])/g, "$1 $2");
  const en = romanizeHangul(head).replace(/\s{2,}/g, " ").trim();
  return en && en !== raw ? `${en} (${raw})` : raw;
}
