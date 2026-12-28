// ── General Hangul → Latin transliteration (Revised Romanization, simplified;
// no cross-syllable liaison). Covers ANY Korean text — restaurant names,
// addresses, residual station names — so we never show raw Hangul. ─────────────
const RR_CHO = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
const RR_JUNG = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"];
const RR_JONG = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"];

/**
 * Transliterate Korean to readable Latin. Each Hangul "run" is capitalized at its
 * start (so "near 충정로" → "near Chungjeongro", not "Near ..."); non-Hangul passes
 * through unchanged. Phonetic, not a translation — names become pronounceable.
 */
export function romanizeHangul(text: string): string {
  let out = "";
  let runStart = true; // capitalize the first romanized letter of each Hangul run
  for (const ch of text ?? "") {
    const code = ch.codePointAt(0)!;
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00;
      let r = RR_CHO[Math.floor(s / 588)] + RR_JUNG[Math.floor((s % 588) / 28)] + RR_JONG[s % 28];
      if (runStart && r) {
        r = r[0].toUpperCase() + r.slice(1);
        runStart = false;
      }
      out += r;
    } else {
      out += ch;
      runStart = true;
    }
  }
  // Y5: addresses transliterate to run-together strings ("Wausanro35Gil") — the
  // one string a visitor pastes into Maps. Space the embedded numbers and hyphenate
  // the number+suffix units so it's legible ("Wausanro 35-gil"). Only split at
  // lowercase→digit and digit→Uppercase boundaries so pre-romanized English like
  // "T2" / "B1" is left intact.
  return out
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([A-Z])/g, "$1 $2")
    .replace(/\b(\d+) (Gil|Ga|Ro)\b/g, (_m, n: string, suf: string) => `${n}-${suf.toLowerCase()}`)
    .replace(/\s{2,}/g, " ");
}
