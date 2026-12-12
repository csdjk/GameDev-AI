import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { knownGalleryKeys, localRequest } from "./gallery-curation.mjs";
import { isPreviewStateKey, readStudioState } from "../website/catalog/studio-state.ts";

export const previewDefaultsPath = "website/content/preview-defaults.json";
const cameraKeys = new Set(["camera", "orbit", "focus", "pan", "mode", "output", "preset", "angle", "auto", "slow"]);
const inkKeys = new Set(["radius", "speed", "color", "dry", "width", "count", "bloom", "exposure", "shake"]);
const transient = new Set(["t", "time", "paused", "preview.phase"]);
const keyPattern = /^(?:skills:[a-z0-9-]+|(?:unity|urp):[a-f0-9]{32})$/;
const readJSON = file => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));

export function normalizePreviewSnapshot(key, pairs, controlKeys = new Set()) {
  if (!keyPattern.test(key) || !Array.isArray(pairs) || pairs.length > 1200) throw Error("Invalid preview defaults");
  const result = new Map();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "string" || typeof pair[1] !== "string") throw Error("Invalid preview parameter");
    const [name, value] = pair;
    if (name.length > 96 || value.length > (name === "studio.lights" ? 24000 : 1024) || /[\u0000-\u001f\u007f]/u.test(name + value)) throw Error("Invalid preview parameter");
    if (transient.has(name)) throw Error("Playback time is not a default parameter");
    if (name === "edit" && key.startsWith("unity:")) {
      const edit = JSON.parse(value);
      if (!Array.isArray(edit) || edit.length !== 3 || typeof edit[0] !== "string" || typeof edit[1] !== "string" ||
          edit[0].length > 240 || edit[1].length > 240 || typeof edit[2] !== "number" || !Number.isFinite(edit[2]) || Math.abs(edit[2]) > 1e12)
        throw Error("Invalid material edit");
      result.set("edit:" + JSON.stringify(edit.slice(0, 2)), [name, JSON.stringify(edit)]);
    } else if (isPreviewStateKey(name)) {
      if (name === "studio.model" && value === "custom") throw Error("Local models cannot be published as defaults");
      if (name === "studio.lights" && !Array.isArray(JSON.parse(value))) throw Error("Invalid studio lights");
      if (!Object.hasOwn(readStudioState(new URLSearchParams([[name, value]])).values, name)) throw Error("Invalid scene parameter");
      result.set(name, [name, value]);
    } else if (controlKeys.has(name) || cameraKeys.has(name)) {
      if (["camera", "orbit", "focus", "pan"].includes(name)) {
        const parts = value.split(",");
        if (parts.length > 16 || parts.length < 2 || parts.some(n => !n.trim() || !Number.isFinite(Number(n)) || Math.abs(Number(n)) > 1e8))
          throw Error("Invalid camera");
      }
      result.set(name, [name, value]);
    } else throw Error("Unknown preview parameter: " + name);
  }
  return [...result.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, pair]) => pair);
}

export function readPreviewDefaults(root) {
  const file = join(root, previewDefaultsPath);
  if (!existsSync(file)) return { version: 1, defaults: {} };
  const data = readJSON(file);
  if (data?.version !== 1 || !data.defaults || typeof data.defaults !== "object" || Array.isArray(data.defaults)) throw Error("Invalid preview defaults file");
  return data;
}

function writeDefaults(root, state) {
  const file = join(root, previewDefaultsPath), temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(state, null, 2) + "\n", { flag: "wx" });
    renameSync(temp, file);
  } finally { rmSync(temp, { force: true }); }
}

export function galleryPreviewDefaults(base, root, urpEntries) {
  const urp = new Map(urpEntries.map(entry => ["urp:" + entry.id, new Set(entry.controls.map(c => c.key))]));
  function keysFor(key) {
    if (key === "skills:ink-slash") return inkKeys;
    if (key.startsWith("skills:")) {
      const slug = key.slice(7);
      const file = join(root, "skills", slug, "entry.json");
      return new Set(readJSON(file).controls.map(c => c.key));
    }
    return urp.get(key) ?? new Set();
  }
  function publicState() {
    const state = readPreviewDefaults(root);
    const known = knownGalleryKeys(root);
    return { version: 1, defaults: Object.fromEntries(Object.entries(state.defaults)
      .filter(([key]) => known.has(key))
      .map(([key, pairs]) => [key, normalizePreviewSnapshot(key, pairs, keysFor(key))])) };
  }
  return {
    name: "gallery-preview-defaults",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "preview-defaults.json", source: JSON.stringify(publicState()) });
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || "").split("?")[0], admin = path === base + "__admin/preview-defaults";
        if (!admin && path !== base + "preview-defaults.json") return next();
        const reply = (status, data) => {
          res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
          res.end(JSON.stringify(data));
        };
        if (admin && !localRequest(req)) return reply(403, { error: "Local editor only" });
        if (req.method === "GET") {
          try { return reply(200, publicState()); } catch { return reply(500, { error: "Could not read defaults" }); }
        }
        if (!admin || req.method !== "POST") return reply(405, { error: "Method not allowed" });
        if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") return reply(415, { error: "JSON required" });
        let payload;
        try {
          const chunks = []; let size = 0;
          for await (const chunk of req) {
            size += Buffer.byteLength(chunk); if (size > 512 * 1024) throw Error();
            chunks.push(chunk);
          }
          payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!payload || !keyPattern.test(payload.key) || !knownGalleryKeys(root).has(payload.key) || !Object.hasOwn(payload, "expected") || !Object.hasOwn(payload, "values")) throw Error();
        } catch { return reply(400, { error: "Invalid defaults request" }); }
        const lock = join(root, "Temp", "preview-defaults.lock");
        try { mkdirSync(join(root, "Temp"), { recursive: true }); writeFileSync(lock, String(process.pid), { flag: "wx" }); }
        catch (err) { return reply(err.code === "EEXIST" ? 423 : 500, { error: "Could not lock preview defaults" }); }
        try {
          const { key, expected, values } = payload, state = readPreviewDefaults(root), keys = keysFor(key);
          const before = state.defaults[key] ? normalizePreviewSnapshot(key, state.defaults[key], keys) : null;
          const old = expected === null ? null : normalizePreviewSnapshot(key, expected, keys);
          const updated = values === null ? null : normalizePreviewSnapshot(key, values, keys);
          if (JSON.stringify(before) !== JSON.stringify(old) && JSON.stringify(before) !== JSON.stringify(updated))
            return reply(409, { error: "Defaults changed in another editor", values: before });
          if (updated === null) delete state.defaults[key]; else state.defaults[key] = updated;
          state.defaults = Object.fromEntries(Object.entries(state.defaults).sort(([a], [b]) => a.localeCompare(b)));
          writeDefaults(root, state);
          return reply(200, { values: updated });
        } catch (err) { return reply(400, { error: String(err?.message ?? "Could not save defaults") }); }
        finally { rmSync(lock, { force: true }); }
      });
    },
  };
}
