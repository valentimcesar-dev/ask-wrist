import { test } from "node:test";
import assert from "node:assert/strict";

process.env.STT_PROVIDER = "deepgram";
process.env.DEEPGRAM_API_KEY = "dg-test";
process.env.GROQ_API_KEY = "gq-test";
const { config } = await import("../lib/config.js");
const { transcribe, estimateSttCostUsd } = await import("../lib/stt.js");

test("deepgram request shape and parsing", async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ metadata: { duration: 6 }, results: { channels: [{ alternatives: [{ transcript: "hello watch" }] }] } }), { status: 200 });
  };
  config.sttProvider = "deepgram";
  const r = await transcribe(Buffer.from("abc"), "audio/ogg");
  assert.equal(r.text, "hello watch");
  assert.match(seen.url, /^https:\/\/api\.deepgram\.com\/v1\/listen\?model=nova-3/);
  assert.equal(seen.init.headers.Authorization, "Token dg-test");
  assert.equal(seen.init.headers["Content-Type"], "audio/ogg");
  assert.ok(Math.abs(estimateSttCostUsd(r) - 0.00043) < 1e-9);
});

test("groq request shape and parsing", async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ text: "hi there" }), { status: 200 });
  };
  config.sttProvider = "groq";
  const r = await transcribe(Buffer.from("abc"), "audio/ogg");
  assert.equal(r.text, "hi there");
  assert.equal(seen.url, "https://api.groq.com/openai/v1/audio/transcriptions");
  assert.equal(seen.init.body.get("model"), "whisper-large-v3-turbo");
  assert.equal(seen.init.body.get("file").name, "voice.ogg");
});

test("provider errors become friendly messages", async () => {
  globalThis.fetch = async () => new Response("nope", { status: 429 });
  config.sttProvider = "groq";
  const orig = console.error; console.error = () => {};
  await assert.rejects(transcribe(Buffer.from("a"), "audio/ogg"), /Speech limit reached/);
  console.error = orig;
});
