/**
 * Simplified and Traditional characters, both ways.
 *
 * Our data holds Chinese names in Simplified. Travellers from Taiwan and Hong
 * Kong write 龍山站, and so do Japanese ones (龍山駅): the same station, and a
 * lookup that knew only 龙山 could not find it. Built from the system's own
 * mapping over the GB2312 set, so it is not a list of the names we thought of.
 */

import DATA from "./data/hanzi.json" with { type: "json" };

const S2T = new Map<string, string>();
const T2S = new Map<string, string>();
const chars = [...DATA.s2t];
for (let i = 0; i + 1 < chars.length; i += 2) {
  S2T.set(chars[i], chars[i + 1]);
  if (!T2S.has(chars[i + 1])) T2S.set(chars[i + 1], chars[i]);
}

export const toTraditionalChar = (c: string): string => S2T.get(c) ?? c;

/** For looking a name up — never for showing: 里/裡 and 后/後 are one-way streets. */
export function toSimplified(text: string): string {
  return (text ?? "").replace(/[㐀-鿿]/g, (c) => T2S.get(c) ?? c);
}
