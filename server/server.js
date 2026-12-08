import http from "node:http";
import crypto from "node:crypto";
import { URL } from "node:url";
import { config, assertConfig } from "./lib/config.js";
import * as store from "./lib/store.js";
import { askClaude, estimateCostUsd, Anthropic } from "./lib/claude.js";
import { transcribe, estimateSttCostUsd, SttError } from "./lib/stt.js";
import { paginate, watchFriendly } from "./lib/paging.js";

const MAX_TEXT_CHARS = 2000;
const MAX_JSON_BYTES = 16 * 1024;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- helpers ----------

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(json),
    "Cache-Control": "no-store",
  });
  res.end(json);
}

// App-level problems go back as HTTP 200 with ok:false so the watch always
// gets a parsable body and can show the message.
const fail = (res, message, extra = {}) => send(res, 200, { ok: false, error: message, ...extra });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, "Request too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, MAX_JSON_BYTES);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString("utf8")); }
  catch { throw new HttpError(400, "Body must be JSON"); }
}

const tokenHash = crypto.createHash("sha256").update(config.watchToken).digest();
const failedAuth = new Map(); // ip -> { count, until }

function authorized(req) {
  const ip = req.socket.remoteAddress || "?";
  const f = failedAuth.get(ip);
  if (f && f.until > Date.now()) return false;
  const header = req.headers.authorization || "";
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const ok = given.length > 0 &&
    crypto.timingSafeEqual(crypto.createHash("sha256").update(given).digest(), tokenHash);
  if (!ok) {
    const count = (f?.count || 0) + 1;
    // After 5 bad tokens, lock that address out for 15 minutes.
    failedAuth.set(ip, { count, until: count >= 5 ? Date.now() + 15 * 60_000 : 0 });
  } else if (f) failedAuth.delete(ip);
  return ok;
}

async function budgetLeft() {
  return (await store.getSpendToday()) < config.dailyBudgetUsd;
}

function replyPayload(conv, pageIndex = 0, extra = {}) {
  const pages = conv.lastReply?.pages || [""];
  const i = Math.min(Math.max(0, pageIndex), pages.length - 1);
  const out = { ok: true, conversationId: conv.id, title: conv.title, page: i, pages: pages.length, text: pages[i], ...extra };
  if (pages.join("").length <= config.inlineChars) out.all = pages;
  return out;
}

// ---------- core chat turn ----------

async function chatTurn(conversationId, userText, extra = {}) {
  let conv = conversationId ? await store.loadConversation(conversationId) : null;
  if (conversationId && !conv) throw new HttpError(404, "Conversation not found");
  conv ??= store.newConversation();

  return store.withLock(conv.id, async () => {
    // Reload inside the lock in case another request just wrote it.
    conv = (await store.loadConversation(conv.id)) || conv;
    if (conv.messages.length / 2 >= config.maxTurns) {
      return { ok: false, error: "This conversation is full. Start a new one.", conversationId: conv.id };
    }

    const messages = [...conv.messages, { role: "user", content: userText }];
    const result = await askClaude(messages);
    await store.addSpend(estimateCostUsd(result.usage));

    const shown = watchFriendly(result.text);
    if (result.stopReason === "refusal") {
      // Don't keep a refused turn in history; the user can rephrase.
      return { ok: true, conversationId: conv.id, title: conv.title, page: 0, pages: 1, text: shown, ...extra };
    }

    messages.push({ role: "assistant", content: result.content });
    conv.messages = messages;
    if (!conv.title) conv.title = userText.slice(0, 40);
    conv.lastReply = { pages: paginate(shown, config.pageChars) };
    await store.saveConversation(conv);
    return replyPayload(conv, 0, extra);
  });
}

// ---------- routes ----------

async function route(req, res) {
  const url = new URL(req.url, "http://localhost");
  // Passenger/cPanel may mount the app under a sub-path; match on the suffix.
  const p = url.pathname.replace(/\/+$/, "");

  if (req.method === "GET" && (p === "" || p.endsWith("/health"))) {
    return send(res, 200, { ok: true, service: "claude-garmin", model: config.model });
  }

  if (!authorized(req)) return send(res, 401, { ok: false, error: "Unauthorized" });

  if (req.method === "POST" && p.endsWith("/api/chat")) {
    const body = await readJson(req);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) throw new HttpError(400, "text is required");
    if (text.length > MAX_TEXT_CHARS) return fail(res, "Message too long");
    if (!(await budgetLeft())) return fail(res, "Daily budget reached. Try again tomorrow.");
    return send(res, 200, await chatTurn(body.conversationId || null, text));
  }

  if (req.method === "POST" && p.endsWith("/api/voice")) {
    const audio = await readBody(req, config.maxAudioBytes);
    if (audio.length < 100) return fail(res, "No audio received");
    if (!(await budgetLeft())) return fail(res, "Daily budget reached. Try again tomorrow.");
    const mime = url.searchParams.get("format") === "wav" ? "audio/wav" : "audio/ogg";
    let stt;
    try {
      stt = await transcribe(audio, mime);
    } catch (e) {
      if (e instanceof SttError) return fail(res, e.message);
      throw e;
    }
    await store.addSpend(estimateSttCostUsd(stt));
    const transcript = (stt.text || "").trim();
    if (!transcript) return fail(res, "Didn't catch that. Try again.");
    return send(res, 200, await chatTurn(url.searchParams.get("conversationId") || null, transcript.slice(0, MAX_TEXT_CHARS), { transcript }));
  }

  if (req.method === "GET" && p.endsWith("/api/page")) {
    const conv = await store.loadConversation(url.searchParams.get("conversationId"));
    if (!conv || !conv.lastReply) throw new HttpError(404, "Conversation not found");
    return send(res, 200, replyPayload(conv, Number(url.searchParams.get("page") || 0)));
  }

  if (req.method === "GET" && p.endsWith("/api/conversations")) {
    return send(res, 200, { ok: true, conversations: await store.listConversations(8) });
  }

  if (req.method === "POST" && p.endsWith("/api/delete")) {
    const body = await readJson(req);
    return send(res, 200, { ok: await store.deleteConversation(body.conversationId) });
  }

  throw new HttpError(404, "Not found");
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    try {
      await route(req, res);
    } catch (e) {
      if (e instanceof HttpError) {
        send(res, e.status, { ok: false, error: e.message });
      } else if (e instanceof Anthropic.RateLimitError) {
        fail(res, "Claude is busy. Try again in a minute.");
      } else if (e instanceof Anthropic.AuthenticationError) {
        console.error("Anthropic authentication failed: check ANTHROPIC_API_KEY");
        fail(res, "Server API key problem.");
      } else if (e instanceof Anthropic.APIConnectionError) {
        fail(res, "Couldn't reach Claude. Try again.");
      } else if (e instanceof Anthropic.APIError) {
        console.error(`Anthropic API error ${e.status}: ${e.message}`);
        fail(res, `Claude error ${e.status ?? ""}`.trim());
      } else {
        console.error(e);
        if (!res.headersSent) send(res, 500, { ok: false, error: "Server error" });
      }
    } finally {
      // Log method, path and timing only; never message text or tokens.
      console.log(`${req.method} ${req.url.split("?")[0]} ${res.statusCode} ${Date.now() - started}ms`);
    }
  });
}

export function start() {
  const problems = assertConfig();
  if (problems.length) {
    for (const p of problems) console.error("Config error:", p);
    process.exit(1);
  }
  return createServer().listen(config.port, () => console.log(`claude-garmin listening on ${config.port}, model ${config.model}`));
}
