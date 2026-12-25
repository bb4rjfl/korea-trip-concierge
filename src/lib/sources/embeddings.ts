/**
 * Text embeddings, for ranking our own corpus against what someone actually typed.
 *
 * Why this does not breach D-009 (no runtime LLM grounding)
 * --------------------------------------------------------
 * An embedding model here never writes a sentence. It turns a phrase into a
 * vector so we can *rank documents we authored ourselves* — curated spots, the
 * city's own tourism blurbs, our dish and service guides. Every word that
 * reaches the traveller still comes from that corpus, so there is no
 * hallucination surface and nothing third-party is generated. What changes is
 * only which of our own answers we choose.
 *
 * Why a hosted model rather than a local one
 * ------------------------------------------
 * The box this runs on is four cores with no GPU. A local multilingual encoder
 * would either be too slow at request time or too weak to be worth the RAM.
 * Qwen3-Embedding-4B through BizRouter covers the four languages we serve and
 * answers in about 0.3 s, against 1.0 s or more for the alternatives we timed —
 * and this sits on the request path.
 *
 * Failure is not an error. If the key is missing, the call is slow, or the
 * service is down, the caller falls back to lexical search, which is worse at
 * paraphrase and perfectly serviceable at names.
 */

import { fetchWithTimeout, ExternalApiError } from "../http.js";
import { TtlCache } from "../cache.js";
import { llmAvailable, llmKey, recordSpend } from "./llmClient.js";

const MODEL = "bizrouter/qwen3-embedding-4b";
const ENDPOINT = "https://api.bizrouter.ai/v1/embeddings";

/**
 * 768 rather than the full width. The model is trained so a truncated vector
 * stays useful (Matryoshka), and a corpus of about a thousand short documents
 * gains nothing from more memory.
 */
export const EMBED_DIMS = 768;

/** Part of every cache key: vectors from two models cannot be compared. */
export const EMBED_SPACE = `${MODEL}@${EMBED_DIMS}`;

/** A query is embedded on the request path, so it gets a tight leash. */
const QUERY_TIMEOUT_MS = 1200;
/** Indexing runs in the background and may take its time. */
const INDEX_TIMEOUT_MS = 20_000;

/** Queries repeat far more than documents do; 6h of them costs nothing to hold. */
const queryCache = new TtlCache<number[]>(6 * 60 * 60_000);

export function embeddingsAvailable(): boolean {
  return llmAvailable();
}

/**
 * This model reads a question differently from a document, and wants to be told
 * which it is given: the instruction goes on the query side only.
 */
const QUERY_INSTRUCTION =
  "Instruct: Given a traveller's question about Korea in any language, retrieve the place, dish or guide that answers it\nQuery: ";

async function embed(texts: string[], timeoutMs: number, circuit: string): Promise<number[][]> {
  if (!embeddingsAvailable() || !texts.length) return [];
  const res = await fetchWithTimeout(
    ENDPOINT,
    {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${llmKey()}` },
      body: JSON.stringify({ model: MODEL, input: texts, dimensions: EMBED_DIMS }),
    },
    timeoutMs,
    circuit,
  );
  if (!res.ok) throw new ExternalApiError(`embeddings HTTP ${res.status}`);
  const json = (await res.json()) as { data?: { index?: number; embedding?: number[] }[]; usage?: { cost?: number } };
  recordSpend(json.usage?.cost);
  const rows = [...(json.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return rows.map((r) => normalize(r.embedding ?? []));
}

/**
 * Unit-length vectors, so similarity is a dot product.
 *
 * Truncated Matryoshka vectors are *not* unit length as returned, and skipping
 * this makes every score subtly wrong in a way that still looks plausible.
 */
function normalize(v: number[]): number[] {
  let sum = 0;
  for (const x of v) sum += x * x;
  const len = Math.sqrt(sum);
  return len > 0 ? v.map((x) => x / len) : v;
}

/** Embed corpus documents. Batched by the caller; empty array on any failure. */
export async function embedDocuments(texts: string[]): Promise<number[][]> {
  return embed(texts, INDEX_TIMEOUT_MS, "embed:index").catch((err: unknown) => {
    console.warn(`[embed] indexing failed: ${err instanceof Error ? err.message : err}`);
    return [];
  });
}

/** Embed one search phrase. Cached, and undefined rather than throwing. */
export async function embedQuery(text: string): Promise<number[] | undefined> {
  const q = text.trim().slice(0, 800);
  if (!q || !embeddingsAvailable()) return undefined;
  const cached = queryCache.get(q.toLowerCase());
  if (cached) return cached;
  const [vec] = await embed([QUERY_INSTRUCTION + q], QUERY_TIMEOUT_MS, "embed:query").catch(() => []);
  if (vec?.length) queryCache.set(q.toLowerCase(), vec);
  return vec?.length ? vec : undefined;
}

/** Both vectors are unit length, so this is the cosine. */
export function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}
