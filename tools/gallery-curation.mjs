import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, normalize } from "node:path";
import { categories, effectTagLabels } from "../website/catalog/effect-tags.ts";
import { validCardImage } from "../website/catalog/card-image.ts";
import { meadowKey } from "../website/catalog/field-presets.ts";

export const curationPath = "website/content/gallery-curation.json";
export const removalsPath = "website/content/gallery-removals.json";
const load = (file) =>
  JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));

export function knownGalleryKeys(root) {
  const unity = load(join(root, "website/public/unity-index.json"));
  const urp = load(join(root, "website/urp/source-index.json"));
  const dir = join(root, "skills");
  const skills = readdirSync(dir).filter((slug) =>
    existsSync(join(dir, slug, "entry.json")),
  );
  const removed = new Set(readRemovals(root));
  return new Set([
    "skills:ink-slash",
    ...skills.map((slug) => "skills:" + slug),
    ...[...unity.scenes, ...unity.programs].map((item) => "unity:" + item.id),
    ...urp.items.map((item) => "urp:" + item.id),
  ].filter(key => !removed.has(key)));
}

const keyPattern = /^(?:skills:[a-z0-9-]+|(?:unity|urp):[a-f0-9]{32})$/;

export function readRemovals(root) {
  const file = join(root, removalsPath);
  if (!existsSync(file)) return [];
  const data = load(file);
  if (!data || !Array.isArray(data.removed) ||
      !data.removed.every(key => typeof key === "string" && keyPattern.test(key)) ||
      new Set(data.removed).size !== data.removed.length)
    throw new Error("Invalid gallery removal registry");
  return data.removed;
}
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);

function normalizeText(value, max) {
  if (!record(value) || Object.keys(value).some(key => key !== "en" && key !== "zh"))
    throw new Error("Expected Chinese and English text");
  const result = {};
  for (const lang of ["zh", "en"]) {
    if (typeof value[lang] !== "string") throw new Error("Missing card translation");
    const text = value[lang].trim();
    if (!text || text.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text))
      throw new Error("Invalid card text");
    result[lang] = text;
  }
  return result;
}

function normalizeImage(value) {
  const image = typeof value === "string" ? value.trim() : "";
  if (!validCardImage(image)) throw new Error("Expected a site-relative path or HTTPS");
  return image;
}

function normalizeCard(value) {
  if (value === null) return null;
  const fields = ["title", "summary", "category", "tags", "image"];
  if (!record(value) || Object.keys(value).some(name => !fields.includes(name)))
    throw new Error("Unknown card field");
  const card = {};
  if (Object.hasOwn(value, "title")) card.title = normalizeText(value.title, 120);
  if (Object.hasOwn(value, "summary")) card.summary = normalizeText(value.summary, 600);
  if (Object.hasOwn(value, "category")) {
    if (typeof value.category !== "string" || !Object.hasOwn(categories, value.category)) throw new Error("Unknown category");
    card.category = value.category;
  }
  if (Object.hasOwn(value, "tags")) {
    if (!Array.isArray(value.tags) || value.tags.length > 32 ||
        !value.tags.every(tag => typeof tag === "string" && Object.hasOwn(effectTagLabels, tag)))
      throw new Error("Unknown card tags");
    card.tags = [...new Set(value.tags)];
  }
  if (Object.hasOwn(value, "image")) card.image = normalizeImage(value.image);
  return Object.keys(card).length ? card : null;
}

function normalizeState(data) {
  if (
    !record(data) ||
    !Array.isArray(data.hidden) ||
    !data.hidden.every((v) => typeof v === "string") ||
    (Object.hasOwn(data, "cards") && !record(data.cards))
  ) {
    throw new Error("Invalid gallery curation file");
  }
  const cards = {};
  for (const key of Object.keys(data.cards ?? {}).sort()) {
    if (!keyPattern.test(key)) throw new Error("Invalid card key");
    const card = normalizeCard(data.cards[key]);
    if (card) cards[key] = card;
  }
  return { hidden: [...new Set(data.hidden)].sort(), cards };
}

export function readCuration(root) {
  return normalizeState(load(join(root, curationPath)));
}

function publicState(state) {
  const hidden = new Set(state.hidden);
  const cards = Object.fromEntries(Object.entries(state.cards).filter(([key]) => !hidden.has(key)));
  return { hidden: state.hidden, cards };
}

export function applyCuration(current, changes, allowed) {
  if (
    !Array.isArray(changes) ||
    !changes.length ||
    changes.length > allowed.size
  ) {
    throw new Error("Invalid number of gallery changes");
  }
  const hidden = new Set(current.hidden);
  const cards = { ...current.cards };
  const seen = new Set();
  for (const change of changes) {
    if (
      !record(change) ||
      Object.keys(change).some(key => !["key", "hidden", "card", "expectedCard"].includes(key)) ||
      (!Object.hasOwn(change, "hidden") && !Object.hasOwn(change, "card")) ||
      (Object.hasOwn(change, "hidden") && typeof change.hidden !== "boolean") ||
      (Object.hasOwn(change, "expectedCard") && !Object.hasOwn(change, "card")) ||
      !allowed.has(change.key) ||
      seen.has(change.key)
    ) {
      throw new Error("Invalid or repeated gallery key");
    }
    seen.add(change.key);
    if (change.key === meadowKey && change.hidden === true)
      throw new Error("Interactive Grasslands must remain listed");
    if (Object.hasOwn(change, "card")) {
      const card = normalizeCard(change.card);
      if (Object.hasOwn(change, "expectedCard")) {
        const expected = normalizeCard(change.expectedCard);
        const before = JSON.stringify(cards[change.key] ?? null);
        if (before !== JSON.stringify(expected) && before !== JSON.stringify(card))
          throw new Error("Card changed since the publishing list was prepared: " + change.key);
      }
      if (card) cards[change.key] = card;
      else delete cards[change.key];
    }
    if (change.hidden === true) hidden.add(change.key);
    if (change.hidden === false) hidden.delete(change.key);
  }
  return normalizeState({ hidden: [...hidden], cards });
}

// Supabase keeps card overrides and listing decisions independently. An
// omitted field belongs to the repository, while card: null resets a card.
export function applyGalleryExport(current, patches, allowed) {
  if (!record(patches)) throw new Error("Invalid gallery export");
  const edits = Object.entries(patches).map(([key, patch]) => {
    if (!record(patch) || Object.keys(patch).some(field => field !== "hidden" && field !== "card") ||
        (record(patch.card) && !Object.keys(patch.card).length))
      throw new Error("Invalid gallery patch");
    return { key, ...patch };
  });
  return edits.length ? applyCuration(current, edits, allowed) : current;
}

export function writeCuration(root, state) {
  const file = join(root, curationPath);
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(state, null, 2) + "\n", { flag: "wx" });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function revision(state) {
  return createHash("sha256")
    .update(JSON.stringify(state))
    .digest("hex");
}

export function localRequest(req) {
  const remote = req.socket.remoteAddress;
  const loopback =
    remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
  const host = req.headers.host;
  if (
    !loopback || Object.keys(req.headers).some(key => key === "forwarded" || key.startsWith("x-forwarded-")) ||
    !host ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
  )
    return false;
  const origin = (req.socket.encrypted ? "https://" : "http://") + host;
  return (
    (!req.headers.origin || req.headers.origin === origin) &&
    req.headers["sec-fetch-site"] !== "cross-site" &&
    (req.method !== "POST" || req.headers.origin === origin)
  );
}

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > 2 * 1024 * 1024) throw new Error("Gallery change list is too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function repositoryBaseline(root) {
  // Compare against the owner's remote-tracking copy; a local save must never
  // send a blanket replacement of someone else's published list.
  for (const ref of ["refs/remotes/origin/main", "HEAD"]) {
    try {
      const text = execFileSync("git", ["show", ref + ":" + curationPath], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      return normalizeState(JSON.parse(text));
    } catch {
      /* A project may not yet contain a committed visibility list. */
    }
  }
  return { hidden: [], cards: {} };
}

export function galleryCuration(base, root) {
  const file = normalize(join(root, curationPath));
  return {
    name: "gallery-curation",
    enforce: "pre",
    load(id) {
      // The catalogue always imports the visitor projection, including on a LAN preview.
      // The local editor obtains the full snapshot from its loopback-only endpoint.
      if (normalize(id.split("?", 1)[0]) === file) return JSON.stringify(publicState(readCuration(root)));
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "gallery-curation.json",
        source: JSON.stringify(publicState(readCuration(root))),
      });
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || "").split("?")[0];
        if (
          path !== base + "__admin/curation" &&
          path !== base + "gallery-curation.json"
        )
          return next();
        const reply = (status, data) => {
          res.writeHead(status, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          res.end(JSON.stringify(data));
        };
        const local = path === base + "__admin/curation";
        if (local && !localRequest(req))
          return reply(403, { error: "Local editor only" });
        if (req.method === "GET") {
          try {
            const state = readCuration(root);
            if (!local) return reply(200, publicState(state));
            const baseline = repositoryBaseline(root);
            return reply(200, { ...state, revision: revision(state), baseline: baseline.hidden, baselineCards: baseline.cards });
          } catch {
            return reply(500, { error: "Could not read curation file" });
          }
        }
        if (!local || req.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (
          req.headers["content-type"]?.split(";")[0].trim() !==
          "application/json"
        )
          return reply(415, { error: "JSON required" });
        let payload;
        try {
          payload = await body(req);
        } catch {
          return reply(400, { error: "Invalid change list" });
        }
        if (!payload || typeof payload.revision !== "string")
          return reply(400, { error: "Revision required" });
        // A short exclusive lock serializes editors opened on different dev server ports.
        const temp = join(root, "Temp");
        const lock = join(temp, "gallery-curation.lock");
        try {
          mkdirSync(temp, { recursive: true });
          writeFileSync(lock, String(process.pid), { flag: "wx" });
        } catch (err) {
          if (err.code === "EEXIST")
            return reply(423, { error: "Another local editor is saving" });
          return reply(500, { error: "Could not lock curation file" });
        }
        try {
          const current = readCuration(root);
          if (revision(current) !== payload.revision)
            return reply(409, { ...current, revision: revision(current) });
          const allowed = knownGalleryKeys(root);
          let updated;
          try {
            updated = applyCuration(current, payload.changes, allowed);
          } catch {
            return reply(400, { error: "Invalid gallery change" });
          }
          if (revision(updated) !== payload.revision)
            writeCuration(root, updated);
          reply(200, { ...updated, revision: revision(updated) });
        } catch {
          reply(500, { error: "Could not save curation file" });
        } finally {
          rmSync(lock, { force: true });
        }
      });
    },
  };
}
