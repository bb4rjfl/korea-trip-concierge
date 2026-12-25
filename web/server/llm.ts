/**
 * Optional LLM intent layer — function calling through the shared client
 * (src/lib/sources/llmClient.ts). No key, or the day's budget spent = layer off,
 * and the rule router carries everything. ANY failure returns null so the caller
 * falls back — the LLM is a comprehension booster, never a dependency.
 */

import { CATALOG, type FunctionDeclaration } from "./catalog.js";
import { generate, llmAvailable } from "../../src/lib/sources/llmClient.js";
import type { Act } from "./followup.js";
import { wrongLanguage } from "./script.js";
import type { Lang } from "./router.js";

export interface LlmToolCall {
  kind: "tool";
  name: string;
  args: Record<string, unknown>;
}
export interface LlmText {
  kind: "text";
  text: string;
}
export type LlmDecision = LlmToolCall | LlmText;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  /** What an answer was — see followup.ts. */
  act?: Act;
}

const LANG_NAMES: Record<Lang, string> = { en: "English", ja: "Japanese", zh: "Chinese (Simplified)", ko: "Korean" };

export function llmEnabled(): boolean {
  return llmAvailable();
}

// Trim tool descriptions for the prompt — full MCP descriptions are ~1k chars each.
let declarationsCache: FunctionDeclaration[] | null = null;
function declarations(): FunctionDeclaration[] {
  declarationsCache ??= CATALOG.map((t) => ({
    ...t.declaration,
    description: t.declaration.description.slice(0, 400),
  }));
  return declarationsCache;
}

function systemInstruction(lang: Lang): string {
  return [
    "You are the intent router for 'Korea Trip Concierge', a real-time travel-help chat for visitors in Korea.",
    "STRONGLY prefer calling exactly one tool for anything about traveling in Korea: places, food/menus, transit routes, bus/subway arrivals, weather/air, payments, Korean apps & identity verification, Jeju, neighborhoods, opening hours, itineraries.",
    "Pass slot values in the user's own words — tools fuzzy-match names in any language; do not translate or romanize place names yourself.",
    "For search-like tools put the user's full request (minus filler) in `query`, and the neighborhood/area in `area` when mentioned.",
    `When a tool has a 'language' parameter, set it to '${lang}'.`,
    "If the message is a follow-up, a correction or a change of mind ('what about Busan?', 'no bus?', 'I said Yongsan Station', 'cheaper'), call the tool of the LAST ACTION again with its arguments, changing only what they changed. Keep the destination, area and city from it.",
    "Never pass a place, bus number or station the user did not say and the conversation does not contain. Leave the argument out instead.",
    "Finding which bus or train goes somewhere is getTransitRoute (mode 'bus' or 'subway' when they name one). trackBusArrival is only for a bus number they gave.",
    "Resolve pronouns from the conversation: 'here', 'there', 'this place', 'one of these', 'that bus' all refer to something already named above — pass the concrete name, never the pronoun.",
    "Never ask the user to repeat something the conversation already established (which city, which place, where you are) — take it from the conversation.",
    `Only when no tool fits (greetings, thanks, questions about this service): reply directly in ${LANG_NAMES[lang]}, at most 2 short sentences, warmly, and mention one or two things you can help with.`,
    "Never state facts about Korea from your own knowledge — real facts must come from tools.",
    "You are Korea Trip Concierge, a travel service. Never describe yourself as a language model, name the company that built you, or mention tools, prompts or internal plumbing. If asked what you are, say you are a travel assistant for visitors in Korea and offer to help.",
  ].join(" ");
}

/* ----------------------------- output translation ---------------------------- */

// The 13 tools answer English-first (their MCP host translated for users; on the
// web we are the host). Translate tool Markdown for ko/ja/zh readers, with a small
// TTL cache so chip round-trips don't re-pay the call.
const translateCache = new Map<string, { value: string; exp: number }>();
const TRANSLATE_TTL_MS = 60 * 60 * 1000;
const TRANSLATE_CACHE_MAX = 300;
/** Slower and dearer than the first choice, and steadier across languages. */
const SECOND_MODEL = "google/gemini-3.8-flash";

export async function llmTranslate(
  markdown: string,
  lang: Lang,
  timeoutMs = 9000,
  /** The reader wrote in Traditional characters, so answer in them. */
  traditional = false,
): Promise<string | null> {
  if (!llmEnabled() || lang === "en") return null;
  const cacheKey = `${lang}${traditional ? "-hant" : ""}:${markdown}`;
  const hit = translateCache.get(cacheKey);
  if (hit && hit.exp > Date.now()) return hit.value;

  // Swap long URLs for tiny placeholders before translating — cuts tokens hard
  // (map links dominate place lists) and makes URL corruption impossible.
  const urls: string[] = [];
  const masked = markdown.replace(/\((https?:\/\/[^\s)]+)\)/g, (_m, url: string) => {
    urls.push(url);
    return `(__L${urls.length - 1}__)`;
  });

  const prompt = [
    `Translate the following Markdown travel answer into ${
      traditional ? "Traditional Chinese (繁體中文, as written in Taiwan and Hong Kong)" : LANG_NAMES[lang]
    }.`,
    "Keep ALL Markdown structure, emoji, placeholders like (__L0__), numbers, and times unchanged.",
    "Proper nouns: keep a name you do not know as written. Copy 'Romanized (한글)' exactly, and never invent Chinese characters for a Korean name.",
    "Translate every sentence, label and description, including opening hours such as 'Closed now — opens 10:00' and day names; leave no English sentence behind. Do not add or remove information. Output ONLY the translated Markdown.",
    "",
    masked,
  ].join("\n");

  // The shared client already moves to the next model on an empty reply, all
  // inside one budget. Half a translation is no translation.
  // A reply in the wrong language gets one more try, on the next model up.
  const deadline = Date.now() + timeoutMs;
  let raw = "";
  for (const prefer of [undefined, SECOND_MODEL]) {
    const left = deadline - Date.now();
    if (left < 1200) break;
    const reply = await generate(
      { messages: [{ role: "user", content: prompt }], temperature: 0.1, maxTokens: 3072 },
      { timeoutMs: left, purpose: "translate", ...(prefer ? { prefer } : {}) },
    );
    if (!reply || reply.truncated || !reply.text) continue;
    const bad = wrongLanguage(reply.text, lang, markdown);
    if (!bad) {
      raw = reply.text;
      break;
    }
    console.warn(`[translate] ${reply.model} to ${lang}: ${bad}`);
  }
  if (!raw) return null;
  // Strip a chatty preamble ("Here is your translated Markdown:") — one leaked
  // into a live answer and read as if the service were talking to itself.
  raw = raw.replace(/^[^\n]{0,120}?(?:markdown|マークダウン|마크다운|Markdown)[^\n]{0,40}[:：]\s*\n+/i, "").trim();
  // Unwrap a fenced block if the model wrapped the whole answer in one.
  const fence = /^```[a-z]*\s*\n([\s\S]*?)\n```$/.exec(raw);
  if (fence) raw = fence[1].trim();

  // Restore URLs; if the model mangled a placeholder, fail closed (fallback note).
  const text = raw.replace(/__L(\d+)__/g, (_m, i: string) => urls[Number(i)] ?? "");
  if (/__L\d+__/.test(text) || (urls.length > 0 && !text.includes(urls[0]))) return null;

  if (translateCache.size >= TRANSLATE_CACHE_MAX) {
    const first = translateCache.keys().next().value;
    if (first !== undefined) translateCache.delete(first);
  }
  translateCache.set(cacheKey, { value: text, exp: Date.now() + TRANSLATE_TTL_MS });
  return text;
}

/**
 * Decide tool-vs-text for the latest user message. `history` is the recent
 * window (user + assistant turns, newest last). Returns null on any failure.
 */
export async function llmDecide(
  history: ChatTurn[],
  lang: Lang,
  contextHint = "",
  timeoutMs = 4500,
): Promise<LlmDecision | null> {
  if (!llmEnabled()) return null;

  const reply = await generate(
    {
      system: systemInstruction(lang) + (contextHint ? " " + contextHint : ""),
      messages: history.slice(-8).map((t) => ({ role: t.role, content: t.content.slice(0, 1200) })),
      tools: declarations(),
      temperature: 0.2,
      maxTokens: 512,
    },
    { timeoutMs, purpose: "decide" },
  );
  if (!reply) return null;
  if (reply.toolCall) return { kind: "tool", ...reply.toolCall };
  if (reply.text && !reply.truncated) return { kind: "text", text: reply.text };
  return null;
}
