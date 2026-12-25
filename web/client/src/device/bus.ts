/**
 * Which bus from here — worked out on the phone.
 *
 * The server sends every bus that stops at the destination and the stops it
 * calls at on the way; that list is the same whoever asks. Which of those stops
 * is round the corner is something only this phone knows, so it is picked here
 * (src/lib/busPick.ts, the same function the server uses when the start is a
 * place someone named).
 */

import type { RouteTask } from "../../../../src/lib/deviceTask.js";
import { pickBuses, type BusOption } from "../../../../src/lib/busPick.js";
import { busStopLabel } from "../../../../src/lib/stopLabel.js";
import { distance, fill, walkMinutes, type Lang } from "./strings.js";
import type { Fix } from "./card.js";

interface BusStrings {
  head: string;
  option: string;
  walkTo: string;
  board: string;
  ride: string;
  walkFrom: string;
  fare: string;
  asleep: string;
  none: string;
  instead: string;
  credit: string;
  or: string;
}

export const BUS_STRINGS: Record<Lang, BusStrings> = {
  en: {
    head: "🚌 **{to}** — by bus, from where you are",
    option: "**Bus {nos} — about {min} min door to door**",
    walkTo: "🚶 Walk **{m}** (about {min} min) to the stop",
    board: "🚏 Board at **{stop}**, heading for {toward}",
    ride: "🔔 Ride {n} stops (about {min} min), get off at **{stop}**",
    walkFrom: "🚶 Then **{m}** (about {min} min) to {to}",
    fare: "💳 Around **₩1,500** by transit card. Tap when you board **and again when you get off**.",
    asleep: "⛔ **These buses aren't running right now** (about {first}–{last}). At this hour a taxi is the way — Kakao T works with a foreign card.",
    none: "🚌 **No single bus goes to {to} from within a walk of here.** The way without one:",
    instead: "By bus instead?",
    credit: "_Stops from Seoul bus open data (ⓒ서울특별시); ride times are typical, not live._",
    or: " or ",
  },
  ko: {
    head: "🚌 **{to}** — 현재 위치에서 버스로",
    option: "**{nos}번 — 도착까지 약 {min}분**",
    walkTo: "🚶 정류장까지 **{m}** 걸어가세요 (약 {min}분)",
    board: "🚏 **{stop}** 정류장에서 {toward} 방면 승차",
    ride: "🔔 {n}정거장 (약 {min}분) 뒤 **{stop}**에서 하차",
    walkFrom: "🚶 {to}까지 **{m}** (약 {min}분)",
    fare: "💳 교통카드 약 **1,500원**. 탈 때와 **내릴 때 모두** 찍으세요.",
    asleep: "⛔ **지금은 이 버스들이 다니지 않아요** (운행 약 {first}–{last}). 이 시간에는 택시가 좋아요.",
    none: "🚌 **걸어갈 수 있는 거리에서 {to}까지 한 번에 가는 버스가 없어요.** 다른 방법이에요:",
    instead: "버스로는 어떻게 가?",
    credit: "_정류장 정보: 서울시 버스 공공데이터 (ⓒ서울특별시). 소요 시간은 평균값이에요._",
    or: " 또는 ",
  },
  ja: {
    head: "🚌 **{to}** — 現在地からバスで",
    option: "**{nos}番バス — 到着まで約{min}分**",
    walkTo: "🚶 停留所まで**{m}**（約{min}分）",
    board: "🚏 **{stop}**で{toward}方面に乗車",
    ride: "🔔 {n}停留所（約{min}分）乗って**{stop}**で下車",
    walkFrom: "🚶 {to}まで**{m}**（約{min}分）",
    fare: "💳 交通カードで約**₩1,500**。乗るときと**降りるときの両方**でタッチしてください。",
    asleep: "⛔ **今はこのバスの運行時間外です**（約{first}〜{last}）。この時間はタクシーが確実です。Kakao Tは海外カードでも使えます。",
    none: "🚌 **歩ける範囲から{to}へ乗り換えなしで行くバスはありません。** 別の行き方です：",
    instead: "バスで行くには？",
    credit: "_停留所情報：ソウル市バスオープンデータ（ⓒ서울특별시）。所要時間は目安です。_",
    or: "・",
  },
  zh: {
    head: "🚌 **{to}** — 从你现在的位置坐公交",
    option: "**{nos}路 — 全程约{min}分钟**",
    walkTo: "🚶 步行**{m}**（约{min}分钟）到公交站",
    board: "🚏 在**{stop}**上车，开往{toward}方向",
    ride: "🔔 坐{n}站（约{min}分钟），在**{stop}**下车",
    walkFrom: "🚶 再步行**{m}**（约{min}分钟）到{to}",
    fare: "💳 交通卡约**₩1,500**。上车和**下车都要刷卡**。",
    asleep: "⛔ **现在这些公交已停运**（运营约{first}–{last}）。这个时间建议打车，Kakao T可用海外银行卡。",
    none: "🚌 **步行范围内没有直达{to}的公交。** 可以这样去：",
    instead: "坐公交怎么去？",
    credit: "_站点信息：首尔市公交开放数据（ⓒ서울특별시）。所需时间为估计值。_",
    or: "或",
  },
};

const stopName = (ko: string, lang: Lang): string => (lang === "ko" ? ko : busStopLabel(ko));

function optionLines(o: BusOption, to: string, lang: Lang): string[] {
  const t = BUS_STRINGS[lang];
  return [
    fill(t.option, { nos: o.nos.join(t.or), min: o.totalMin }),
    `   ${fill(t.walkTo, { m: distance(o.walkTo, lang), min: walkMinutes(o.walkTo) })}`,
    `   ${fill(t.board, { stop: stopName(o.board, lang), toward: stopName(o.toward, lang) })}`,
    `   ${fill(t.ride, { n: o.stops, min: o.rideMin, stop: stopName(o.alight, lang) })}`,
    ...(o.walkFrom >= 60 ? [`   ${fill(t.walkFrom, { m: distance(o.walkFrom, lang), min: walkMinutes(o.walkFrom), to })}`] : []),
  ];
}

/** The body of the bus card, or undefined when no listed bus stops within a walk of here. */
export function busLines(task: RouteTask, at: Fix, lang: Lang): string[] | undefined {
  if (!task.buses) return undefined;
  const options = pickBuses(task.buses, at, { limit: 2 });
  if (!options.length) return undefined;
  const t = BUS_STRINGS[lang];
  const { first, last } = options[0].line;
  return [
    fill(t.head, { to: task.to }),
    ...(options[0].running ? [] : ["", fill(t.asleep, { first: first ?? "05:00", last: last ?? "23:00" })]),
    "",
    ...options.flatMap((o, i) => [...(i ? [""] : []), ...optionLines(o, task.to, lang)]),
    "",
    t.fare,
    ...(task.access ? [task.access] : []),
  ];
}
