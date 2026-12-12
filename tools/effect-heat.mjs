import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { isIP } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { curationPath, removalsPath, knownGalleryKeys, readCuration } from "./gallery-curation.mjs";

const dayMs = 86_400_000;
const idPattern = /^[a-zA-Z0-9._:-]{16,128}$/;
const digest = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest();
const require = createRequire(import.meta.url);

function openStore(path) {
  // Static builds never open the database.
  const { DatabaseSync } = require("node:sqlite");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS heat_total (key TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS heat_daily (key TEXT, day INTEGER, n INTEGER NOT NULL, PRIMARY KEY(key, day)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS heat_visits (day INTEGER, mark BLOB, PRIMARY KEY(day, mark)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS heat_events (mark BLOB PRIMARY KEY, day INTEGER NOT NULL) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS heat_events_day ON heat_events(day);
  `);
  const claimEvent = db.prepare("INSERT OR IGNORE INTO heat_events (mark, day) VALUES (?, ?)");
  const clearEvents = db.prepare("DELETE FROM heat_events WHERE day < ?");
  const claimVisit = db.prepare("INSERT OR IGNORE INTO heat_visits VALUES (?, ?)");
  const increment = db.prepare("INSERT INTO heat_total VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET n=n+1");
  const incrementDay = db.prepare("INSERT INTO heat_daily VALUES (?, ?, 1) ON CONFLICT(key,day) DO UPDATE SET n=n+1");
  const clearVisits = db.prepare("DELETE FROM heat_visits WHERE day < ?");
  const clearDaily = db.prepare("DELETE FROM heat_daily WHERE day < ?");
  const query = `SELECT t.key, t.n AS total, COALESCE((SELECT SUM(d.n) FROM heat_daily AS d
    WHERE d.key=t.key AND d.day BETWEEN ? AND ?), 0) AS week FROM heat_total AS t`;
  const all = db.prepare(query);
  const one = db.prepare(query + " WHERE t.key=?");
  let cleanedDay;
  return {
    close: () => db.close(),
    list: day => all.all(day - 6, day),
    copy(key, visitorId, eventId, day) {
      db.exec("BEGIN IMMEDIATE");
      try {
        if (day !== cleanedDay) {
          clearVisits.run(day - 6);
          clearDaily.run(day - 6);
          clearEvents.run(day - 6);
        }
        const newEvent = !eventId || claimEvent.run(digest(key, visitorId, eventId), day).changes === 1;
        const counted = newEvent && claimVisit.run(day, digest(key, day, visitorId)).changes === 1;
        if (counted) {
          increment.run(key);
          incrementDay.run(key, day);
        }
        const { total, week } = one.get(day - 6, day, key);
        db.exec("COMMIT");
        cleanedDay = day;
        return { counted, week, total };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function listedKeys(root) {
  let known, hidden, stamp, refreshed = 0;
  return () => {
    const file = statSync(join(root, curationPath), { bigint: true });
    const removals = statSync(join(root, removalsPath), { bigint: true, throwIfNoEntry: false });
    const version = [file.ino, file.mtimeNs, file.size,
      removals?.ino, removals?.mtimeNs, removals?.size].join("/");
    const now = Date.now();
    if (!known || now - refreshed > 60_000 || stamp !== version) {
      known = knownGalleryKeys(root);
      hidden = new Set(readCuration(root).hidden);
      refreshed = now;
      stamp = version;
    }
    return key => known.has(key) && !hidden.has(key);
  };
}

function writeLimiter(trustProxy) {
  const secret = randomBytes(32);
  const counts = new Map();
  let minute;
  return req => {
    const bucket = Math.floor(Date.now() / 60_000);
    if (bucket !== minute) { counts.clear(); minute = bucket; }
    const peer = req.socket.remoteAddress || "";
    const proxy = trustProxy && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer);
    const forwarded = req.headers["x-real-ip"];
    const ip = proxy && typeof forwarded === "string" && isIP(forwarded) ? forwarded : peer;
    const mark = createHmac("sha256", secret).update(ip).digest("base64url");
    const used = counts.get(mark) || 0;
    if (used >= 180 || (!used && counts.size >= 8192)) return false;
    counts.set(mark, used + 1);
    return true;
  };
}

async function readCopy(req) {
  const limit = 2048;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) { req.resume(); return { status: 413 }; }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (value && typeof value.key === "string" && value.key.length <= 160 &&
        typeof value.visitorId === "string" && idPattern.test(value.visitorId) &&
        (value.eventId === undefined || (typeof value.eventId === "string" && idPattern.test(value.eventId))))
      return { value };
  } catch { /* Respond with the same status as a malformed event. */ }
  return { status: 400 };
}

export function createHeatApi({ root, base = "/", dbPath, origins, dev = false,
    trustProxy = false, now = Date.now }) {
  const allowed = new Set(origins ?? ["https://csdjk.github.io"]);
  const routes = new Set(["/api/effect-heat", base.replace(/\/$/, "") + "/api/effect-heat"]);
  const defaultDir = process.env.LOCALAPPDATA || process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
  const path = resolve(dbPath || join(defaultDir, "GameDev-AI", "effect-heat", dev ? "development.sqlite" : "production.sqlite"));
  const currentKeys = listedKeys(root);
  const acceptWrite = writeLimiter(trustProxy);
  let store;
  async function handle(req, res, next) {
    const path = (req.url || "/").split("?", 1)[0];
    const copy = path.endsWith("/copy");
    if (!routes.has(copy ? path.slice(0, -5) : path)) return next();
    const reply = (code, value) => {
      res.statusCode = code;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(value === undefined ? undefined : JSON.stringify(value));
    };
    const origin = req.headers.origin;
    const self = (req.socket.encrypted ? "https://" : "http://") + req.headers.host;
    res.setHeader("Vary", "Origin");
    if (origin && !(allowed.has(origin) || (dev && origin === self)))
      return reply(403, { error: "Origin not allowed" });
    if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
    const method = copy ? "POST" : "GET";
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", method);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Max-Age", "600");
      return reply(204);
    }
    if (req.method !== method) {
      res.setHeader("Allow", method + ", OPTIONS");
      return reply(405, { error: "Method not allowed" });
    }
    try {
      if (copy) {
        if (!origin) return reply(403, { error: "Origin required" });
        if (!acceptWrite(req)) {
          res.setHeader("Retry-After", "60");
          return reply(429, { error: "Too many requests" });
        }
        if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json")
          return reply(415, { error: "JSON required" });
        const { value, status } = await readCopy(req);
        if (status) return reply(status, { error: "Invalid copy event" });
        if (!currentKeys()(value.key)) return reply(404, { error: "Unknown effect" });
        return reply(200, database().copy(value.key, value.visitorId, value.eventId, Math.floor(now() / dayMs)));
      }
      const visible = currentKeys();
      const stats = Object.create(null);
      for (const { key, week, total } of database().list(Math.floor(now() / dayMs))) {
        if (visible(key)) stats[key] = { week, total };
      }
      return reply(200, { stats });
    } catch (error) {
      console.error("Effect heat unavailable:", error.message);
      return reply(503, { error: "Heat service unavailable" });
    }
  }
  function database() { return store ??= openStore(path); }
  return { handle, close() { store?.close(); store = undefined; } };
}

export function galleryHeat(base, root) {
  function attach(server) {
    const api = createHeatApi({ root, base, dev: true, dbPath: process.env.EFFECT_HEAT_DB, origins: [] });
    server.middlewares.use(api.handle);
    server.httpServer?.once("close", () => api.close());
  }
  return { name: "gallery-heat", configureServer: attach, configurePreviewServer: attach };
}
