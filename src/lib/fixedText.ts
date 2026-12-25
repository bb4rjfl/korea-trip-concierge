/**
 * What we wrote ourselves, already in Korean, Japanese and Chinese.
 *
 * Sixty landmark notes, seventy-six course stops, the area guides, the payment
 * and service cards: all fixed English, and every answer that used them paid a
 * model two to five seconds to translate them again — and showed them in English
 * whenever it was slow. They are translated once by scripts/build-fixed-text.ts,
 * checked, and kept in data/fixedText.json. A text changed in the source without
 * running the script again fails test/fixed_text.test.ts.
 */

import DATA from "./data/fixedText.json" with { type: "json" };
import { AREAS } from "../tools/getAreaGuide.js";
import { DECLINED_NOW, GENERIC as PAY_GENERIC, GUIDES } from "../tools/explainPayment.js";
import { GENERIC as SERVICE_GENERIC, SERVICES } from "../tools/explainKoreanService.js";
import { ESSENTIALS } from "../tools/findForeignerFriendlyStore.js";
import { lastTrainAnswer } from "../tools/trackSubwayArrival.js";
import { JEJU_ICONS } from "../tools/getJejuInfo.js";
import { ACCESS } from "./access.js";
import { ALL_SPOTS } from "./courses.js";
import { CITIES, NATIONAL } from "./gettingAround.js";
import { ACCESSIBILITY_CARD, ETIQUETTE_CARD } from "./culture.js";
import { EXITS } from "./exits.js";
import { DIET_TEXT, TRAIN_TEXT } from "./plainAnswers.js";
import { LANDMARKS } from "./landmarks.js";

type Lang = "ko" | "ja" | "zh";
const TABLE = DATA as unknown as Record<string, Record<Lang, string>>;

/** Fields that hold something other than a sentence to show. */
const NOT_SHOWN = new Set(["id", "name", "area", "zone", "themes", "blocks", "city", "aliases", "query", "queries", "emoji", "onlyIf", "keys", "match", "hours", "cmdEn", "cmdKo", "url", "key"]);

/** Headings the cards write inline. */
const HEADINGS = [
  "What works",
  "What to avoid / won't work",
  '(I gave general guidance — name the exact situation, e.g. "taxi", "tipping", "Apple Pay", for tailored tips.)',
  "General payment in Korea",
  "Paying as a foreign visitor",
];

/** Every sentence of ours a card can print. */
export function fixedTexts(): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === "string") {
      // Line by line: a card is shown, and matched, in lines.
      for (const t of v.split("\n").map((l) => l.replace(/^\s*(?:\d+\.|-)\s+/, "").trim())) {
        if (/[A-Za-z]{3,}/.test(t) && !/^https?:/.test(t)) out.add(t);
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object" && !(v instanceof RegExp)) for (const [k, x] of Object.entries(v)) if (!NOT_SHOWN.has(k)) walk(x);
  };
  [LANDMARKS, ALL_SPOTS, AREAS, ACCESS, JEJU_ICONS, GUIDES, PAY_GENERIC, SERVICES, SERVICE_GENERIC, ESSENTIALS, CITIES, NATIONAL, ETIQUETTE_CARD, ACCESSIBILITY_CARD, EXITS.map((e) => e.hint.walk), DECLINED_NOW, HEADINGS, DIET_TEXT, TRAIN_TEXT, lastTrainAnswer("")].forEach(walk);
  return [...out];
}

const KEYS = Object.keys(TABLE).sort((a, b) => b.length - a.length);

/** Our own sentences in the reader's language; anything not ours is left as it is. */
export function withFixedText(text: string, lang: string): string {
  if (lang !== "ko" && lang !== "ja" && lang !== "zh") return text;
  let out = text;
  for (const en of KEYS) {
    const at = out.indexOf(en);
    // Short entries ("Daily", "Mondays") must stand alone, not sit inside a word.
    if (at < 0 || (en.length < 16 && /[A-Za-z]/.test(`${out[at - 1] ?? ""}${out[at + en.length] ?? ""}`))) continue;
    out = out.split(en).join(TABLE[en][lang]);
  }
  return out;
}

export function untranslated(): string[] {
  return fixedTexts().filter((t) => !TABLE[t]);
}
