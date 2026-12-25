/**
 * Translate the sentences we wrote, once, and keep the result.
 *
 *   npx tsx scripts/build-fixed-text.ts
 *
 * Only what is missing is asked for, so running it after an edit costs one line.
 */
import "../src/lib/loadEnv.js";
import { readFileSync, writeFileSync } from "node:fs";
import { fixedTexts } from "../src/lib/fixedText.js";
import { generate } from "../src/lib/sources/llmClient.js";
import { wrongLanguage } from "../web/server/script.js";

const FILE = "src/lib/data/fixedText.json";
type Row = { ko: string; ja: string; zh: string };
const table = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Row>;
const wanted = fixedTexts();
for (const k of Object.keys(table)) if (!wanted.includes(k)) delete table[k];

const digits = (s: string): string => (s.match(/\d+/g) ?? []).sort().join(",");
const hangul = (s: string): string[] => s.match(/[가-힣]{2,}/g) ?? [];
const urls = (s: string): string[] => s.match(/https?:\/\/[^\s)]+/g) ?? [];

function wrong(en: string, r: Partial<Row> | undefined): string | undefined {
  for (const l of ["ko", "ja", "zh"] as const) {
    const t = r?.[l]?.trim();
    if (!t) return `${l} missing`;
    if (digits(t) !== digits(en) && !/am|pm|two|three|one|half|\d+(?:st|nd|rd|th)|s\b/i.test(en)) return `${l} numbers`;
    if (!digits(en).split(",").filter(Boolean).every((d) => digits(t).split(",").includes(d)) && !/\d\.5|am|pm/i.test(en)) return `${l} lost a number`;
    if (urls(en).some((u) => !t.includes(u))) return `${l} lost a link`;
    if (l !== "ko" && hangul(en).some((w) => !t.includes(w))) return `${l} lost the Korean to show`;
    if ((t.match(/\*\*/g) ?? []).length % 2) return `${l} bold`;
    const bad = wrongLanguage(t, l, en);
    if (bad) return `${l} ${bad}`;
  }
  return undefined;
}

const PROMPT = `Translate each English text of a travel guide for visitors to Korea into Korean (ko), Japanese (ja) and Simplified Chinese (zh).
Rules:
- Natural, polite, plain language a traveller reads at a glance. Korean in 해요체, Japanese in です・ます or short noun phrases, whichever the English is.
- Keep every number, time, price, phone number, link, emoji and **bold** marker. Keep digits as digits.
- Keep any Korean words in the English exactly as they are (they are shown to staff). In ja and zh keep the Hangul next to its meaning.
- Do not add Korean writing that is not in the English: write 景福宮, not 景福宮(경복궁).
- Use the official local name for places (景福宮/景福宫, 명동/明洞). Never invent Chinese characters for a Korean name: if unsure use katakana (ja) or keep the romanized name (zh).
- Brand names (Kakao T, T-money, Naver Map, KTX) stay as they are.
- Add nothing, leave nothing out.
Return only a JSON array, one object per input in order: {"i":number,"ko":"…","ja":"…","zh":"…"}.`;

const queue: string[][] = [];
const todo = wanted.filter((t) => !table[t]);
for (let i = 0, batch: string[] = [], size = 0; i < todo.length; i++) {
  batch.push(todo[i]);
  size += todo[i].length;
  if (size > 420 || batch.length >= 6 || i === todo.length - 1) {
    queue.push(batch);
    batch = [];
    size = 0;
  }
}
console.log(`${wanted.length} texts, ${todo.length} to translate in ${queue.length} batches`);
const save = (): void => writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(wanted.filter((t) => table[t]).map((t) => [t, table[t]])), null, 1)}\n`);
/** Stop asking after a minute; run it again for the rest. */
const until = Date.now() + 60_000;
const refused = new Map<string, string>();
await Promise.all(
  Array.from({ length: 16 }, async () => {
    for (let batch = queue.shift(); batch && Date.now() < until; batch = queue.shift()) {
      const reply = await generate(
        { messages: [{ role: "user", content: `${PROMPT}\n\n${JSON.stringify(batch.map((en, i) => ({ i, en })))}` }], temperature: 0.4, maxTokens: 8192 },
        { timeoutMs: 60_000, purpose: "fixed-text" },
      );
      let rows: (Partial<Row> & { i: number })[] = [];
      try {
        rows = JSON.parse(/\[[\s\S]*\]/.exec(reply?.text ?? "")?.[0] ?? "[]");
      } catch {
        /* the whole batch is reported below */
      }
      batch.forEach((en, i) => {
        const r = rows.find((x) => x.i === i);
        // A gloss we did not ask for: 景福宮（경복궁）.
        for (const l of ["ja", "zh"] as const) {
          if (typeof r?.[l] === "string") r[l] = r[l]!.replace(/\s*[（(\[]([가-힣·\s]+)[)）\]]/g, (all, ko: string) => (en.includes(ko.trim()) ? all : ""));
        }
        const why = wrong(en, r);
        if (why) refused.set(en, `${why}: ${JSON.stringify(r)?.slice(0, 300)}`);
        else table[en] = { ko: r!.ko!.trim(), ja: r!.ja!.trim(), zh: r!.zh!.trim() };
      });
      save();
    }
  }),
);
save();
for (const [en, why] of refused) console.log(`- ${en.slice(0, 90)}\n    ${why}`);
console.log(`${Object.keys(table).length} kept, ${refused.size} refused`);
process.exit(0);
