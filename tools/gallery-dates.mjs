import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const snapshot = "website/content/gallery-dates.json";
const media = "website/content/preview-media.json";
const compositions = "website/content/gallery-compositions.json";
const unity = "website/public/unity-index.json";
const urp = "website/urp/source-index.json";
const defaults = "website/content/preview-defaults.json";
const entry = /^skills\/([^/]+)\/entry\.json$/;
const inventory = path => entry.test(path) || [unity, urp, defaults].includes(path);
const parse = text => JSON.parse(text.replace(/^\uFEFF/, ""));

// Shared inventories can change without any of the other cases changing.
// Compare only the individual registration and the inputs that drive a preview.
function registrations(path, data) {
  if (!data) return {};
  if (path === defaults) {
    const result = {};
    for (const [key, values] of Object.entries(data.defaults)) {
      const inputs = values.filter(([field]) => !field.startsWith("studio.") && !["camera", "orbit", "focus"].includes(field));
      if (inputs.length) result[key] = inputs;
    }
    return result;
  }
  if (path === unity) return Object.fromEntries([...data.scenes, ...data.programs].map(
    ({ id, name, group, scenes, ...inputs }) => ["unity:" + id, inputs]));
  if (path === urp) return Object.fromEntries(data.items.map(
    ({ id, sourcePath, kernel, variant }) => ["urp:" + id, [sourcePath, kernel, variant]]));
  const controls = data.controls?.map(({ key, type, min, max, step, default: initial, options }) =>
    [key, type, min, max, step, initial, options?.map(option => option.value)]);
  return { ["skills:" + entry.exec(path)[1]]: [controls, data.elemental] };
}

// Git emits only paths and object IDs. Fetch small registration JSON blobs in
// one batch, never the history of the binary media, meshes or texture library.
function readVersions(git, changes) {
  const ids = new Set();
  for (const { path, before, after } of changes) {
    if (inventory(path)) {
      for (const hash of [before, after]) if (hash && !/^0+$/.test(hash)) ids.add(hash);
    }
  }
  const versions = new Map();
  if (!ids.size) return versions;
  const bytes = git(["cat-file", "--batch"], [...ids].join("\n") + "\n");
  let offset = 0;
  for (const id of ids) {
    const end = bytes.indexOf(10, offset);
    const [hash, type, size] = bytes.toString("ascii", offset, end).split(" ");
    if (hash !== id || type !== "blob") throw Error("Cannot read gallery registration " + id);
    versions.set(id, parse(bytes.toString("utf8", end + 1, end + 1 + Number(size))));
    offset = end + 2 + Number(size);
  }
  return versions;
}

export function galleryDates(root) {
  const read = file => parse(readFileSync(join(root, file), "utf8"));
  const git = (args, input) => execFileSync("git", args, { cwd: root, input, maxBuffer: 32 * 1024 * 1024 });
  const keys = Object.keys(read(media)).sort();
  const saved = existsSync(join(root, snapshot)) ? read(snapshot) : {};
  const full = !existsSync(join(root, "replay-assets.json")) && existsSync(join(root, ".git"))
    && git(["rev-parse", "--is-shallow-repository"]).toString().trim() === "false";
  if (!full) {
    console.warn("[gallery-dates] No complete Git history. Using the bundled gallery dates.");
    const missing = keys.filter(key => !saved[key]);
    if (missing.length) throw Error("Missing gallery dates: " + missing.join(", "));
    return Object.fromEntries(keys.map(key => [key, saved[key]]));
  }

  // The checked-in snapshot bounds the history walk. During development
  // re-evaluate only later commits and genuinely modified or new files.
  const base = git(["log", "-1", "--format=%H", "--", snapshot]).toString().trim();
  const dates = Object.fromEntries(keys.map(key => [key, base && saved[key] ? { ...saved[key] } : {}]));
  const paths = ["skills/*/src/*", "skills/*/entry.json", "skills/*/assets/*", unity, urp, defaults,
    "website/public/unity-assets/scenes", "website/unity/shaders/programs", "website/urp", "website/scene.ts",
    "website/unity/pool-*.ts", "website/unity/behaviors/snow*.ts", "website/unity/behaviors/water-contact.ts",
    "website/unity/cloth-drape.ts", "website/unity/dissolve-surface.ts", "website/unity/stencil-subjects.ts"];
  const changes = [];
  function collect(args) {
    const records = git([...args, "--no-renames", "--raw", "--no-abbrev", "-z", "--", ...paths]).toString().split("\0");
    let time;
    for (let i = 0; i < records.length - 1; i++) {
      const line = records[i].trim();
      if (line.startsWith("@")) { time = Number(line.slice(1)); continue; }
      const [, , before, after, status] = line.split(" ");
      const path = records[++i];
      if (!time && status === "D") continue; // A pending deletion has no stable timestamp until committed.
      changes.push({ path, before, after, time });
    }
  }
  collect(["log", "--first-parent", "--reverse", "--format=@%ct", base ? base + "..HEAD" : "HEAD"]);
  collect(["diff", "HEAD"]);
  for (const path of git(["ls-files", "--others", "--exclude-standard", "-z", "--", ...paths]).toString().split("\0"))
    if (path) changes.push({ path });
  const versions = readVersions(git, changes);
  const owners = new Map();
  function link(path, key) {
    if (!owners.has(path)) owners.set(path, new Set());
    owners.get(path).add(key);
  }
  const unityModules = {
    "scene/Water_InteractionParticle": /^website\/unity\/(pool-.*|behaviors\/water-contact)\.ts$/,
    "scene/SnowGround": /^website\/unity\/behaviors\/snow.*\.ts$/,
    "scene/Cloth": /^website\/unity\/cloth-drape\.ts$/,
    "shader/DissolveEdgeColorBlendFromPoint": /^website\/unity\/dissolve-surface\.ts$/,
    "scene/ShieldOutline": /^website\/unity\/stencil-subjects\.ts$/,
  };
  for (const { key, owner, refs, programs } of read("docs/rendering/dependencies.json").rows) {
    // An imported helper (for example a character material) may never be
    // used in a skill. Track the skill's own sources and explicit URP owners.
    if (key.startsWith("urp:")) for (const path of refs) link(path, key);
    if (unityModules[owner]) for (const { path } of changes) if (unityModules[owner].test(path)) link(path, key);
    for (const id of programs) link("website/unity/shaders/programs/" + id + ".unityshader", key);
  }
  link("website/scene.ts", "skills:ink-slash");
  for (const { path, before, after, time } of changes) {
    const file = time ? null : statSync(join(root, path));
    const seconds = time ?? Math.floor(file.mtimeMs / 1000);
    function mark(key, added = false) {
      const row = dates[key];
      if (!row) return;
      if (added) {
        // A new skill can be edited several times before its first commit.
        const created = file && entry.test(path) && file.birthtimeMs > 0 ? Math.floor(file.birthtimeMs / 1000) : seconds;
        row.imported ??= saved[key]?.imported ?? created;
      }
      row.updated = Math.max(row.updated ?? 0, seconds);
    }
    if (inventory(path)) {
      const old = registrations(path, versions.get(before));
      const current = registrations(path, time ? versions.get(after) : read(path));
      for (const key of new Set([...Object.keys(old), ...Object.keys(current)])) {
        if (JSON.stringify(old[key]) !== JSON.stringify(current[key]))
          mark(key, path !== defaults && Object.hasOwn(current, key));
      }
      continue;
    }
    const skill = /^skills\/([^/]+)\/(src|assets)\//.exec(path);
    if (skill) mark("skills:" + skill[1], path === "skills/ink-slash/src/index.ts");
    const scene = /^website\/public\/unity-assets\/scenes\/([a-f0-9]{32})\.json$/.exec(path);
    if (scene) mark("unity:" + scene[1]);
    for (const key of owners.get(path) ?? []) mark(key);
  }
  for (const [key, row] of Object.entries(dates)) {
    if (!row.imported || !row.updated) throw Error("Missing gallery registration history for " + key);
    row.updated = Math.max(row.updated, row.imported);
  }
  for (const [preset, targets] of Object.entries(read(compositions))) {
    for (const key of targets) dates[key].updated = Math.max(dates[key].updated, dates[preset].updated);
  }
  return dates;
}

export function galleryDatePlugin(root) {
  return {
    name: "gallery-dates",
    enforce: "pre",
    load(id) {
      if (!id.endsWith("gallery-dates.json") || resolve(id) !== resolve(root, snapshot)) return;
      this.addWatchFile(join(root, media));
      this.addWatchFile(join(root, compositions));
      this.addWatchFile(join(root, defaults));
      return JSON.stringify(galleryDates(root));
    },
  };
}

// Explicitly refresh the portable snapshot. A normal build never writes into the source tree.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === "--write") {
  const dates = galleryDates(process.cwd());
  writeFileSync(snapshot, JSON.stringify(dates, null, 2) + "\n");
  console.log("Saved gallery dates for " + Object.keys(dates).length + " cases.");
}
