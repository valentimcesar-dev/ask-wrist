// Runs the relay against a fake Claude API; no real API calls or spend.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TOKEN = "t".repeat(32);
let fake, relay, base, requests = [], nextReply = "Hello from fake Claude.", nextStop = "end_turn";

before(async () => {
  fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      requests.push({ headers: req.headers, body: JSON.parse(body) });
      const content = [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: nextReply }];
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-5",
        content: nextStop === "refusal" ? [] : content, stop_reason: nextStop, stop_sequence: null,
        usage: { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      }));
    });
  });
  await new Promise((r) => fake.listen(0, r));
  Object.assign(process.env, {
    ANTHROPIC_API_KEY: "sk-test", ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`,
    WATCH_TOKEN: TOKEN, STT_PROVIDER: "none", DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "cg-")), PAGE_CHARS: "100", DAILY_BUDGET_USD: "1",
  });
  const { createServer } = await import("../server.js");
  relay = createServer();
  await new Promise((r) => relay.listen(0, r));
  base = `http://127.0.0.1:${relay.address().port}`;
});
after(() => { relay.close(); fake.close(); });

const call = (p, { method = "POST", body, token = TOKEN, raw } = {}) =>
  fetch(base + p, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  }).then(async (r) => ({ status: r.status, json: await r.json() }));

test("health needs no token", async () => {
  const r = await call("/health", { method: "GET", token: null });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
});

test("rejects missing or wrong token", async () => {
  assert.equal((await call("/api/chat", { body: { text: "hi" }, token: null })).status, 401);
  assert.equal((await call("/api/chat", { body: { text: "hi" }, token: "x".repeat(32) })).status, 401);
});

test("chat creates a conversation, sends the right request, and keeps history append-only", async () => {
  requests = [];
  const r1 = await call("/api/chat", { body: { text: "What is VO2 max?" } });
  assert.equal(r1.json.ok, true);
  assert.equal(r1.json.text, "Hello from fake Claude.");
  const sent = requests[0];
  assert.equal(sent.body.model, "claude-sonnet-5-5");
  assert.equal(sent.body.fallbacks, "default");
  assert.deepEqual(sent.body.output_config, { effort: "low" });
  assert.match(sent.headers["anthropic-beta"], /server-side-fallback-2026-07-01/);

  const r2 = await call("/api/chat", { body: { conversationId: r1.json.conversationId, text: "And how do I raise it?" } });
  assert.equal(r2.json.conversationId, r1.json.conversationId);
  const msgs = requests[1].body.messages;
  assert.equal(msgs.length, 3);
  // Assistant turn echoed back unchanged, including the thinking block.
  assert.deepEqual(msgs[1].content[0], { type: "thinking", thinking: "", signature: "sig" });
});

test("long replies are paginated and pages can be fetched", async () => {
  nextReply = "Sentence number one is here. ".repeat(12);
  const r = await call("/api/chat", { body: { text: "long please" } });
  assert.ok(r.json.pages > 1);
  const p1 = await call(`/api/page?conversationId=${r.json.conversationId}&page=1`, { method: "GET" });
  assert.equal(p1.json.page, 1);
  assert.ok(p1.json.text.length > 0 && p1.json.text.length <= 100);
  assert.equal(r.json.all.length, r.json.pages);
  nextReply = "Hello from fake Claude.";
});

test("markdown is stripped for the watch", async () => {
  nextReply = "## Title\n**Bold** and “quotes” — done";
  const r = await call("/api/chat", { body: { text: "fmt" } });
  assert.equal(r.json.text, 'Title\nBold and "quotes" - done');
  nextReply = "Hello from fake Claude.";
});

test("refused turns are not stored", async () => {
  const r1 = await call("/api/chat", { body: { text: "first" } });
  nextStop = "refusal";
  const r2 = await call("/api/chat", { body: { conversationId: r1.json.conversationId, text: "bad" } });
  assert.match(r2.json.text, /declined/);
  nextStop = "end_turn";
  requests = [];
  await call("/api/chat", { body: { conversationId: r1.json.conversationId, text: "next" } });
  assert.equal(requests[0].body.messages.length, 3);
});

test("voice without STT configured returns a clear error", async () => {
  const r = await call("/api/voice", { raw: Buffer.alloc(500) });
  assert.equal(r.json.ok, false);
  assert.match(r.json.error, /not set up/);
});

test("unknown conversation id is a 404", async () => {
  const r = await call("/api/chat", { body: { conversationId: "0123456789abcdef", text: "hi" } });
  assert.equal(r.status, 404);
});

test("list conversations", async () => {
  const r = await call("/api/conversations", { method: "GET" });
  assert.ok(r.json.conversations.length >= 1);
});

test("daily budget stops paid calls", async () => {
  // Each fake call costs ~$0.003; push past $1.
  const { addSpend } = await import("../lib/store.js");
  await addSpend(5);
  const r = await call("/api/chat", { body: { text: "hi" } });
  assert.equal(r.json.ok, false);
  assert.match(r.json.error, /budget/i);
});
