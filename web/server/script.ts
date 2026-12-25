/**
 * Is this text in the language it was asked for?
 *
 * Asked of everything a model writes, because the check on facts cannot see it.
 * On one run "-9°C" came back as "-9°" and a Bengali word, a Japanese question
 * was answered in Korean, and a Chinese card kept every description in English.
 * Each was grounded; none was readable.
 */

import type { Lang } from "./router.js";

const HANGUL = /[가-힣]+/g;
const KANA = /[぀-ヿ]/g;
const HAN = /[㐀-鿿]/g;
/** Letters of a script nobody here reads. */
const OTHER = /[^\p{Script=Latin}\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Common}\p{Script=Inherited}]/u;

const bare = (s: string): string =>
  s.replace(/\]\([^)]*\)/g, "]").replace(/https?:\S+/g, "").replace(/__L\d+__/g, "");

/** Why this is not fit to show, or undefined when it is. `source` is what it was written from. */
export function wrongLanguage(text: string, lang: Lang, source: string): string | undefined {
  const t = bare(text);
  const other = OTHER.exec(t)?.[0];
  if (other && !source.includes(other)) return `a stray character "${other}"`;
  if (lang !== "ko") {
    // Korean words belong in an answer — on signs, to show to staff — but only
    // the ones we supplied.
    const made = (t.match(HANGUL) ?? []).find((w) => !source.includes(w));
    if (made) return `Korean of its own ("${made}")`;
  }
  if (lang === "en") return undefined;
  const count = (re: RegExp): number => t.match(re)?.length ?? 0;
  if (t.replace(/[^\p{L}]/gu, "").length < 12) return undefined;
  if (lang === "ko" && count(/[가-힣]/g) < 4) return "not in Korean";
  if (lang === "ja" && count(KANA) < 4) return "not in Japanese";
  if (lang === "zh" && (count(HAN) < 4 || count(KANA) > 6)) return "not in Chinese";
  const english = englishLeft(t);
  if (english > 14) return `${english} words left in English`;
  return undefined;
}

/** Lower-case English words outside bold names: names keep their capitals, sentences do not. */
export function englishLeft(text: string): number {
  return (
    bare(text)
      .replace(/\*\*[^*\n]+\*\*/g, " ")
      .replace(/[（(][^()（）]*[)）]/g, " ")
      .match(/(?<![A-Za-z'’])[a-z]{3,}(?![A-Za-z])/g) ?? []
  ).length;
}
