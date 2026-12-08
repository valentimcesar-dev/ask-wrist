import { config } from "./config.js";

export class SttError extends Error {}

// Speech-to-text for voice messages. Pick a provider with STT_PROVIDER.
// Request shapes follow each provider's docs as of Dec 2026:
//   Deepgram: https://developers.deepgram.com/reference/speech-to-text/listen-pre-recorded
//   Groq:     https://console.groq.com/docs/speech-to-text
const providers = {
  async deepgram(audio, mimeType) {
    if (!config.deepgramApiKey) throw new SttError("DEEPGRAM_API_KEY is not set on the server.");
    const params = new URLSearchParams({ model: config.deepgramModel, smart_format: "true" });
    if (config.sttLanguage) params.set("language", config.sttLanguage);
    else params.set("detect_language", "true");
    const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
      method: "POST",
      headers: { Authorization: `Token ${config.deepgramApiKey}`, "Content-Type": mimeType },
      body: audio,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.error(`Deepgram error ${res.status}: ${(await res.text()).slice(0, 300)}`);
      throw new SttError(`Speech service error ${res.status}`);
    }
    const json = await res.json();
    return {
      text: json?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "",
      seconds: json?.metadata?.duration ?? 0,
    };
  },

  async groq(audio, mimeType) {
    if (!config.groqApiKey) throw new SttError("GROQ_API_KEY is not set on the server.");
    const form = new FormData();
    const ext = mimeType === "audio/wav" ? "wav" : "ogg";
    form.append("file", new Blob([audio], { type: mimeType }), `voice.${ext}`);
    form.append("model", config.groqModel);
    form.append("response_format", "json");
    if (config.sttLanguage) form.append("language", config.sttLanguage.slice(0, 2));
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.groqApiKey}` },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.error(`Groq error ${res.status}: ${(await res.text()).slice(0, 300)}`);
      throw new SttError(res.status === 429 ? "Speech limit reached. Try later." : `Speech service error ${res.status}`);
    }
    const json = await res.json();
    return { text: json?.text ?? "" };
  },
};

/**
 * @param {Buffer} audio  Ogg/Opus (or WAV) bytes from the watch
 * @param {string} mimeType "audio/ogg" or "audio/wav"
 * @returns {Promise<{text: string, seconds?: number}>}
 */
export async function transcribe(audio, mimeType) {
  if (config.sttProvider === "none") {
    throw new SttError("Voice input is not set up on the server (STT_PROVIDER=none).");
  }
  const fn = providers[config.sttProvider];
  if (!fn) throw new SttError(`Unknown STT_PROVIDER "${config.sttProvider}".`);
  try {
    return await fn(audio, mimeType);
  } catch (e) {
    if (e instanceof SttError) throw e;
    console.error("STT request failed:", e.message);
    throw new SttError("Couldn't reach the speech service.");
  }
}

// Estimated USD cost, for the daily budget only.
export function estimateSttCostUsd(result) {
  if (config.sttProvider === "deepgram") return ((result.seconds || 0) / 60) * config.deepgramPricePerMin;
  return 0; // Groq free plan
}
