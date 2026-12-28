/**
 * One way to call a language model, for every part of the service that does.
 *
 * Understanding a question, translating an answer, composing it and reranking
 * search results all go through here, to BizRouter — a Korean gateway that
 * speaks the OpenAI chat format and bills in won. It replaced a direct Gemini
 * key that was retired on 2026-11-18; nobody noticed the live chat had been
 * running on keyword rules for five weeks, because a missing model looks
 * exactly like a quiet one. So this module also keeps score: what answered,
 * what it cost, and whether anything has answered lately (`llmStatus`), which
 * the health endpoint reports and the daily check reads.
 *
 * Three rules hold it together:
 *  - A fallback never makes an answer later than its caller could afford. The
 *    chain shares one time budget, and the first model may not spend all of it.
 *  - A slow purpose does not switch off the others. Each caller has its own
 *    circuit, so reranking timing out cannot stop us reading questions.
 *  - There is a daily spending cap. Past it the service answers from rules, as
 *    it does with no key at all; it does not stop.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fetchWithTimeout } from "../http.js";

const ENDPOINT = "https://api.bizrouter.ai/v1";

/** Preferred first. Measured 2026-12-26 on a follow-up question: 0.7s, 1.5s, 1.8s. */
const CHAIN = ["google/gemini-3.5-flash-lite", "google/gemini-3.1-flash-lite", "google/gemini-3.8-flash"];

export interface LlmMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LlmFunction {
  name: string;
  description: string;
  parameters: object;
}

export interface LlmRequest {
  system?: string;
  messages: LlmMessage[];
  tools?: LlmFunction[];
  /** Ask for a JSON object back. */
  json?: boolean;
  temperature?: number;
  maxTokens: number;
}

export interface LlmReply {
  text: string;
  toolCall?: { name: string; args: Record<string, unknown> };
  /** Cut off at maxTokens — half an answer, which nobody should be shown. */
  truncated: boolean;
  model: string;
}

export function llmKey(): string {
  return (process.env.BIZROUTER_API_KEY ?? "").trim();
}

/* ---------------------------------- spend ---------------------------------- */

const SPEND_PATH = (): string => process.env.LLM_SPEND_FILE ?? "eval/.llm-spend.json";

/** Won per day. Generous next to the traffic, small next to the balance. */
function dailyCap(): number {
  const n = Number(process.env.LLM_DAILY_KRW ?? 3000);
  return Number.isFinite(n) && n >= 0 ? n : 3000;
}

function kstDay(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

let spend: { day: string; krw: number; calls: number } | undefined;

function today(): { day: string; krw: number; calls: number } {
  const day = kstDay();
  if (!spend) {
    // Restarts must not reset the cap, so the running total lives on disk.
    try {
      spend = JSON.parse(readFileSync(SPEND_PATH(), "utf8")) as typeof spend;
    } catch {
      /* first run */
    }
  }
  if (!spend || spend.day !== day || !Number.isFinite(spend.krw)) spend = { day, krw: 0, calls: 0 };
  return spend;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

/** Count one billed call. `krw` is the gateway's own figure for it. */
export function recordSpend(krw: unknown): void {
  const t = today();
  t.krw += Number.isFinite(Number(krw)) ? Number(krw) : 0;
  t.calls += 1;
  if (saveTimer || process.env.VITEST) return;
  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    try {
      mkdirSync(dirname(SPEND_PATH()), { recursive: true });
      writeFileSync(SPEND_PATH(), JSON.stringify(today()), "utf8");
    } catch {
      /* a total we cannot save is still counted in memory */
    }
  }, 2000);
  saveTimer.unref?.();
}

export function overBudget(): boolean {
  return today().krw >= dailyCap();
}

/** A key, and money left today. */
export function llmAvailable(): boolean {
  return Boolean(llmKey()) && !overBudget();
}

/* ---------------------------------- health --------------------------------- */

const spentUntil = new Map<string, number>();
let lastOkAt = 0;
let lastModel = "";
let lastError = "";

export interface LlmStatus {
  /** Set up and allowed to spend — says nothing about whether it works. */
  configured: boolean;
  /** Something actually answered in the last hour (null: not tried since start). */
  answering: boolean | null;
  model?: string;
  lastError?: string;
  skipped?: Record<string, string>;
  today: { krw: number; calls: number; cap: number };
}

/**
 * What the health endpoint says. "llm: true" used to mean only that a key was
 * set, and it said so through five weeks of every call being refused.
 */
export function llmStatus(): LlmStatus {
  const now = Date.now();
  const skipped = Object.fromEntries(
    [...spentUntil.entries()].filter(([, t]) => t > now).map(([m, t]) => [m, new Date(t).toISOString()]),
  );
  const t = today();
  return {
    configured: llmAvailable(),
    answering: lastOkAt ? now - lastOkAt < 60 * 60_000 && !lastError : lastError ? false : null,
    ...(lastModel ? { model: lastModel } : {}),
    ...(lastError ? { lastError } : {}),
    ...(Object.keys(skipped).length ? { skipped } : {}),
    today: { krw: Math.round(t.krw * 10) / 10, calls: t.calls, cap: dailyCap() },
  };
}

/* ----------------------------------- call ---------------------------------- */

function modelsFor(prefer?: string): string[] {
  const first = (prefer ?? process.env.LLM_MODEL ?? CHAIN[0]).trim();
  const now = Date.now();
  const order = [first, ...CHAIN.filter((m) => m !== first)];
  const live = order.filter((m) => (spentUntil.get(m) ?? 0) <= now);
  // If every model is marked spent, try the preferred one anyway: the marks are
  // estimates, and a reset we did not predict should not keep us offline.
  return live.length ? live : [first];
}

/** How long to leave a model alone after this answer. 0 = try it again next time. */
function holdFor(status: number): number {
  if (status === 404) return 24 * 60 * 60_000;
  if (status === 429) return 60_000;
  if (status >= 500) return 30_000;
  return 0;
}

/** The key or the account, not the model: no other model will do better. */
const accountProblem = (status: number): boolean => status === 401 || status === 402 || status === 403;

interface ChatCompletion {
  choices?: {
    message?: {
      content?: string | null;
      tool_calls?: { function?: { name?: string; arguments?: string } }[];
    };
    finish_reason?: string;
  }[];
  usage?: { cost?: number };
}

function parseArgs(raw: string | undefined): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Ask the first model that will answer, within `timeoutMs` in total. Null when
 * none did — every caller already falls back to rules or to the card.
 */
export async function generate(
  req: LlmRequest,
  opts: { timeoutMs: number; purpose: string; prefer?: string },
): Promise<LlmReply | null> {
  if (!llmAvailable()) return null;
  const deadline = Date.now() + opts.timeoutMs;
  const models = modelsFor(opts.prefer);
  for (const [i, model] of models.entries()) {
    const left = deadline - Date.now();
    if (left < 600) break;
    // Leave the next model room to answer: one stuck call used to use up the
    // whole budget, and the chain behind it never got a turn.
    const slice = i < models.length - 1 && left > 2500 ? Math.round(left * 0.65) : left;
    try {
      const res = await fetchWithTimeout(
        `${ENDPOINT}/chat/completions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${llmKey()}` },
          body: JSON.stringify({
            model,
            messages: [...(req.system ? [{ role: "system", content: req.system }] : []), ...req.messages],
            max_tokens: req.maxTokens,
            ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
            ...(req.json ? { response_format: { type: "json_object" } } : {}),
            ...(req.tools?.length
              ? { tools: req.tools.map((f) => ({ type: "function", function: f })), tool_choice: "auto" }
              : {}),
          }),
        },
        slice,
        `llm:${opts.purpose}`,
      );
      if (res.ok) {
        const json = (await res.json()) as ChatCompletion;
        recordSpend(json.usage?.cost);
        const choice = json.choices?.[0];
        const fn = choice?.message?.tool_calls?.[0]?.function;
        const text = (choice?.message?.content ?? "").trim();
        if (!text && !fn?.name) {
          console.warn(`[llm] ${opts.purpose}: ${model} replied with nothing (${choice?.finish_reason ?? "?"})`);
          continue;
        }
        if (lastModel && lastModel !== model && !opts.prefer) console.warn(`[llm] answering on ${model}`);
        lastModel = model;
        lastOkAt = Date.now();
        lastError = "";
        return {
          text,
          ...(fn?.name ? { toolCall: { name: fn.name, args: parseArgs(fn.arguments) } } : {}),
          truncated: choice?.finish_reason === "length",
          model,
        };
      }
      lastError = `HTTP ${res.status}`;
      const hold = holdFor(res.status);
      if (hold) spentUntil.set(model, Date.now() + hold);
      console.warn(`[llm] ${opts.purpose}: ${model} HTTP ${res.status}`);
      if (accountProblem(res.status)) return null;
    } catch (err) {
      lastError = err instanceof Error ? err.message.slice(0, 80) : "failed";
      console.warn(`[llm] ${opts.purpose}: ${model} ${lastError}`);
    }
  }
  return null;
}

/* ------------------------------- conversation ------------------------------ */

/** A message as the gateway takes it. Tool calls go back exactly as they came. */
export type WireMessage =
  | { role: "system" | "user" | "assistant"; content: string }
  | { role: "assistant"; content: string | null; tool_calls: object[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ConverseReply {
  text: string;
  calls: { id: string; name: string; args: Record<string, unknown> }[];
  /** The assistant turn, to append before the tool results. */
  message: WireMessage;
  truncated: boolean;
}

interface CallDelta {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
  [other: string]: unknown;
}

/**
 * One turn of a longer exchange, streamed: `onText` gets the answer so far, so
 * a reader sees the first line in seconds rather than the last. One model, no
 * chain — the caller has a whole other way to answer.
 */
export async function converse(
  req: { messages: WireMessage[]; tools?: LlmFunction[]; maxTokens: number; model: string; temperature?: number },
  opts: { timeoutMs: number; purpose: string; onText?: (soFar: string) => void },
): Promise<ConverseReply | null> {
  if (!llmAvailable() || (spentUntil.get(req.model) ?? 0) > Date.now()) return null;
  try {
    const res = await fetch(`${ENDPOINT}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${llmKey()}` },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
        max_tokens: req.maxTokens,
        reasoning_effort: "low",
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        stream: true,
        stream_options: { include_usage: true },
        ...(req.tools?.length ? { tools: req.tools.map((f) => ({ type: "function", function: f })), tool_choice: "auto" } : {}),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
    if (!res.ok || !res.body) {
      lastError = `HTTP ${res.status}`;
      const hold = holdFor(res.status);
      if (hold) spentUntil.set(req.model, Date.now() + hold);
      console.warn(`[llm] ${opts.purpose}: ${req.model} HTTP ${res.status}`);
      return null;
    }
    let text = "";
    let finish = "";
    let cost: unknown;
    const calls: CallDelta[] = [];
    const take = (line: string): void => {
      if (!line.startsWith("data:")) return;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") return;
      const j = JSON.parse(data) as {
        choices?: { delta?: { content?: string | null; tool_calls?: CallDelta[] }; finish_reason?: string | null }[];
        usage?: { cost?: number };
      };
      if (j.usage?.cost !== undefined) cost = j.usage.cost;
      const c = j.choices?.[0];
      if (c?.finish_reason) finish = c.finish_reason;
      for (const d of c?.delta?.tool_calls ?? []) {
        const i = d.index ?? calls.length;
        const { index: _index, function: fn, ...rest } = d;
        const had = calls[i];
        calls[i] = {
          ...(had ?? {}),
          ...rest,
          function: {
            ...(had?.function ?? {}),
            ...(fn ?? {}),
            name: fn?.name || had?.function?.name,
            arguments: (had?.function?.arguments ?? "") + (fn?.arguments ?? ""),
          },
        };
      }
      if (c?.delta?.content) {
        text += c.delta.content;
        opts.onText?.(text);
      }
    };
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const l of lines) take(l);
    }
    if (buffer) take(buffer);
    recordSpend(cost);
    const made = calls.filter((c) => c?.function?.name).map((c, i) => ({ type: "function", ...c, id: c.id || `call_${i}` }));
    if (!text.trim() && !made.length) {
      console.warn(`[llm] ${opts.purpose}: ${req.model} replied with nothing (${finish || "?"})`);
      return null;
    }
    lastModel = req.model;
    lastOkAt = Date.now();
    lastError = "";
    return {
      text,
      calls: made.map((c) => ({ id: c.id, name: String(c.function?.name), args: parseArgs(c.function?.arguments) })),
      message: made.length ? { role: "assistant", content: text || null, tool_calls: made } : { role: "assistant", content: text },
      truncated: finish === "length",
    };
  } catch (err) {
    lastError = err instanceof Error ? err.message.slice(0, 80) : "failed";
    console.warn(`[llm] ${opts.purpose}: ${req.model} ${lastError}`);
    return null;
  }
}
