import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

// Minimal .env loader so the app has no extra dependency.
// Real environment variables win over values in .env.
function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trimStart().startsWith("#")) continue;
    let value = m[2];
    if (/^".*"$|^'.*'$/.test(value)) value = value.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
loadDotEnv(path.join(root, ".env"));

const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  watchToken: env.WATCH_TOKEN || "",
  model: env.CHAT_MODEL || "claude-sonnet-5-5",
  effort: env.CHAT_EFFORT || "low",
  maxTokens: Number(env.CHAT_MAX_TOKENS || 4000),
  dailyBudgetUsd: Number(env.DAILY_BUDGET_USD || 2),
  dataDir: path.resolve(root, env.DATA_DIR || "./data"),
  // Characters per watch screen page.
  pageChars: Number(env.PAGE_CHARS || 300),
  // If the whole reply is at most this many characters, all pages are sent in
  // one response so the watch can page without more network calls. Garmin does
  // not document the response size limit; developers report failures between
  // ~8 KB and 32 KB, so this stays well below that.
  inlineChars: Number(env.INLINE_CHARS || 3500),
  // Cap on stored turns per conversation. History is kept append-only
  // (required for Claude's preserved thinking), so instead of trimming old
  // turns we ask the user to start a new conversation.
  maxTurns: Number(env.MAX_TURNS || 40),
  maxAudioBytes: Number(env.MAX_AUDIO_BYTES || 512 * 1024),
  sttProvider: (env.STT_PROVIDER || "none").toLowerCase(),
  // e.g. "en" or "pt-BR". Empty = let the provider detect the language.
  sttLanguage: env.STT_LANGUAGE || "",
  deepgramApiKey: env.DEEPGRAM_API_KEY || "",
  deepgramModel: env.DEEPGRAM_MODEL || "nova-3",
  // Nova-3 pay-as-you-go list price (Dec 2026); used only for the budget estimate.
  deepgramPricePerMin: Number(env.DEEPGRAM_PRICE_PER_MIN || 0.0043),
  groqApiKey: env.GROQ_API_KEY || "",
  groqModel: env.GROQ_MODEL || "whisper-large-v3-turbo",
  // USD per million tokens, used only for the daily budget estimate.
  // Defaults are Claude Sonnet 5.5 list prices as of Nov 2026; verify at
  // https://www.anthropic.com/pricing and override if they change.
  priceInputPerM: Number(env.PRICE_INPUT_PER_M || 2),
  priceOutputPerM: Number(env.PRICE_OUTPUT_PER_M || 10),
};

export function assertConfig() {
  const problems = [];
  if (!config.watchToken || config.watchToken === "change-me" || config.watchToken.length < 24)
    problems.push("WATCH_TOKEN must be set to a random string of at least 24 characters");
  if (!env.ANTHROPIC_API_KEY) problems.push("ANTHROPIC_API_KEY is not set");
  return problems;
}
