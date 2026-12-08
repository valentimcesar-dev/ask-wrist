import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";

const convDir = () => path.join(config.dataDir, "conversations");
const usageFile = (day) => path.join(config.dataDir, `usage-${day}.json`);

const ID_RE = /^[a-f0-9]{16}$/;
export const isValidId = (id) => typeof id === "string" && ID_RE.test(id);

async function writeJsonAtomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file);
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
}

// Serialize work per key so two requests for the same conversation
// can't interleave their read-modify-write.
const locks = new Map();
export function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.catch(() => {});
  locks.set(key, tail);
  tail.then(() => { if (locks.get(key) === tail) locks.delete(key); });
  return next;
}

export function newConversation() {
  const now = new Date().toISOString();
  return { id: crypto.randomBytes(8).toString("hex"), title: "", createdAt: now, updatedAt: now, messages: [], lastReply: null };
}

export async function loadConversation(id) {
  if (!isValidId(id)) return null;
  return readJson(path.join(convDir(), `${id}.json`), null);
}

export async function saveConversation(conv) {
  conv.updatedAt = new Date().toISOString();
  await writeJsonAtomic(path.join(convDir(), `${conv.id}.json`), conv);
}

export async function listConversations(limit = 10) {
  let files = [];
  try { files = await fs.readdir(convDir()); } catch (e) { if (e.code !== "ENOENT") throw e; }
  const items = [];
  for (const f of files) {
    if (!f.endsWith(".json")) continue;
    const c = await readJson(path.join(convDir(), f), null);
    if (c) items.push({ id: c.id, title: c.title || "(untitled)", updatedAt: c.updatedAt, turns: Math.floor(c.messages.length / 2) });
  }
  items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return items.slice(0, limit);
}

export async function deleteConversation(id) {
  if (!isValidId(id)) return false;
  try { await fs.unlink(path.join(convDir(), `${id}.json`)); return true; }
  catch (e) { if (e.code === "ENOENT") return false; throw e; }
}

const today = () => new Date().toISOString().slice(0, 10); // UTC day

export async function getSpendToday() {
  const u = await readJson(usageFile(today()), { usd: 0 });
  return u.usd;
}

export function addSpend(usd) {
  return withLock("usage", async () => {
    const file = usageFile(today());
    const u = await readJson(file, { usd: 0, requests: 0 });
    u.usd += usd;
    u.requests += 1;
    await writeJsonAtomic(file, u);
    return u.usd;
  });
}
