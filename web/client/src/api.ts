/** Thin client for the stateless chat API. */

import type { DeviceTask } from "../../../src/lib/deviceTask.js";

export type Lang = "en" | "ja" | "zh" | "ko";

export interface Chip {
  emoji: string;
  cmdEn: string;
  cmdKo?: string;
  /** Not a question to send: take a GPS fix on this phone and run this task here (src/lib/deviceTask.ts). */
  locate?: { task: DeviceTask };
}

/** What an answer was — worked out by the server from the traveller's words, handed back to it with the conversation. */
export interface Act {
  tool: string;
  args: Record<string, string>;
  places?: string[];
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  act?: Act;
}

export interface PlaceImage {
  title: string;
  image: string;
}

export interface ChatApiResponse {
  reply?: string;
  toolMarkdown?: string;
  images?: PlaceImage[];
  chips: Chip[];
  /** Work for this phone when the answer depends on where the traveller is; the rest is the fallback. */
  device?: DeviceTask;
  meta: { tool?: string; act?: Act; lang: Lang; engine: string; ms: number };
}

export type StatusEvent = { stage: "routing" } | { stage: "tool"; tool: string } | { stage: "localizing" };

/**
 * Chat over SSE: live stage events drive the typing indicator, the final
 * `result` frame carries the same payload as the plain JSON API. Falls back
 * transparently to JSON when the server doesn't stream.
 */
export async function sendChat(
  messages: ChatTurn[],
  uiLang: Lang,
  onStatus?: (e: StatusEvent) => void,
  /** Fires with a readable card before its translation lands. */
  onDraft?: (d: { toolMarkdown: string; chips: Chip[] }) => void,
): Promise<ChatApiResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 40_000);
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      // The conversation and the language — never where the traveller is.
      body: JSON.stringify({ messages: messages.slice(-12), uiLang }),
      signal: controller.signal,
    });
    if (res.status === 429) throw new Error("rate_limited");
    if (!res.ok) throw new Error(`http_${res.status}`);

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream") || !res.body) {
      return (await res.json()) as ChatApiResponse;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let result: ChatApiResponse | null = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const event = /^event: (.+)$/m.exec(frame)?.[1];
        const data = /^data: (.+)$/m.exec(frame)?.[1];
        if (!event || !data) continue;
        try {
          const parsed = JSON.parse(data) as unknown;
          if (event === "status") onStatus?.(parsed as StatusEvent);
          else if (event === "draft") onDraft?.(parsed as { toolMarkdown: string; chips: Chip[] });
          else if (event === "result") result = parsed as ChatApiResponse;
        } catch {
          /* skip malformed frame */
        }
      }
    }
    if (!result) throw new Error("stream_no_result");
    return result;
  } finally {
    clearTimeout(timer);
  }
}
