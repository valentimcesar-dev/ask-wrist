import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";

let client;
const getClient = () => (client ??= new Anthropic());

// Kept byte-for-byte stable so the prompt cache can reuse it.
export const SYSTEM_PROMPT = `You are Claude, answering on a Garmin smartwatch. The user reads your reply on a small round screen, often mid-activity, and types or dictates short messages.

- Answer in plain text. No Markdown, tables, code blocks or emoji.
- Lead with the answer. Keep most replies under 80 words; go longer only when the user asks for detail.
- Voice messages are transcribed automatically and may contain recognition errors. If a message is unclear, make the most sensible reading and answer it, or ask one short question.`;

/**
 * Send the conversation to Claude and return { text, content, usage, stopReason }.
 * `messages` must already end with the new user turn.
 * `content` is the assistant content to append to history unchanged
 * (preserved thinking requires an append-only history).
 */
export async function askClaude(messages) {
  const response = await getClient().beta.messages.create({
    model: config.model,
    max_tokens: config.maxTokens,
    // Server-side fallback: if a safety classifier declines, the API
    // re-runs the request on a suitable fallback model in the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: config.effort },
    cache_control: { type: "ephemeral" },
    system: SYSTEM_PROMPT,
    messages,
  });

  let text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();

  if (response.stop_reason === "refusal") {
    text = "Claude declined to answer this one. Try rephrasing, or start a new conversation.";
  } else if (response.stop_reason === "max_tokens" && text) {
    text += " ...(cut off)";
  } else if (!text) {
    text = "(No reply text. Try again.)";
  }

  return { text, content: response.content, usage: response.usage, stopReason: response.stop_reason, model: response.model };
}

export function estimateCostUsd(usage) {
  if (!usage) return 0;
  const input =
    (usage.input_tokens || 0) +
    (usage.cache_creation_input_tokens || 0) * 1.25 +
    (usage.cache_read_input_tokens || 0) * 0.1;
  return (input * config.priceInputPerM + (usage.output_tokens || 0) * config.priceOutputPerM) / 1e6;
}

export { Anthropic };
