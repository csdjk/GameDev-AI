import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { unzipSync } from "three/addons/libs/fflate.module.js";

const read = path => readFileSync(resolve(path));
const studyModules = [
  "website/rendering/field-input.ts", "website/rendering/subject-drag.ts",
  "website/catalog/post-studies.ts", "website/catalog/studio-post.ts",
  "skills/leaf-cyclone/src/wind-spirit.ts",
  "skills/basalt-tide/src/stomper.ts", "skills/tidal-lance/src/caster.ts",
  "skills/perfect-parry/src/striker.ts", "skills/perfect-parry/src/sword.ts",
  "skills/prism-shockwave/src/fracture.ts",
  "skills/prism-shockwave/src/spall.ts",
  "skills/prism-shockwave/src/motes.ts",
  "skills/prism-shockwave/src/timing.ts",
  "skills/sdf-particle-collision/src/physics.ts", "skills/panini-projection/src/projection.ts",
  "skills/instanced-grass/src/quinn-npr.ts", "skills/instanced-grass/src/quinn-style.ts",
];
const valid = path => !path.includes("\\") && path.split("/").every(part =>
  part && !part.startsWith(".") && !/[<>:"|?*#%]/.test(part));

/** Expand the checked-in reference archive server-side. A browser requesting one
 * scene or shader never downloads the archive or needs an upstream checkout. */
export function sourceFiles(base) {
  const index = JSON.parse(read("website/sources/index.json"));
  const text = unzipSync(read("website/sources/effect-references.zip"));
  const files = new Map();
  function addCopy(key, suffix) {
    if (!valid(key) || !Object.hasOwn(text, key) || !text[key].length)
      throw Error("Missing or invalid reading copy: " + key);
    files.set(key + suffix, text[key]);
  }
  for (const key of index.text) addCopy(key, ".txt");
  for (const key of index.binary) addCopy(key, "");
  for (const [path, id] of Object.entries(index.converted)) {
    if (!valid(path) || !/^[0-9a-f]{32}$/.test(id)) throw Error("Invalid program: " + path);
    const program = JSON.parse(read("website/unity/shaders/programs/" + id + ".unityshader"));
    files.set("unity/" + path + ".txt", Buffer.from(JSON.stringify(program, null, 2)));
  }
  for (const [name, parts] of Object.entries(index.media)) {
    if (!valid(name) || !parts.length || !parts.every(p => p.startsWith("unity-assets/") && valid(p)))
      throw Error("Invalid resource mapping: " + name);
    // The same authored model may contain several independently loaded meshes.
    if (parts.length > 1) files.set("unity/" + name + ".json",
      Buffer.from(JSON.stringify({ source: name, meshes: parts.map(p => base + p) }, null, 2)));
  }
  files.set("urp/bundled.ts.txt", read("website/urp/bundled.ts"));
  files.set("website/rendering/elemental.ts.txt", read("website/rendering/elemental.ts"));
  for (const path of studyModules)
    files.set(path + ".txt", read(path));
  const removed = new Set(JSON.parse(read("website/content/gallery-removals.json")).removed);
  for (const slug of readdirSync("skills")) {
    if (removed.has("skills:" + slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) continue;
    const key = "skills/" + slug + "/src/index.ts";
    if (existsSync(key)) files.set(key + ".txt", read(key));
    if (slug === "tide-cut" || slug === "water-strike" || slug === "thunder-flash" || slug === "rising-flame") {
      for (const dir of slug === "tide-cut" ? ["src", "examples"] : ["src"]) {
        const folder = "skills/" + slug + "/" + dir + "/";
        for (const unit of readdirSync(folder)) {
          if (!/^[a-z][a-z-]*\.ts$/.test(unit) || unit === "main.ts" || unit === "index.ts") continue;
          files.set(folder + unit + ".txt", read(folder + unit));
        }
      }
    }
    if (slug === "crimson-cross") {
      for (const unit of ["sequence", "performer", "score", "choreography", "weapon", "sweeps", "embers", "rift", "particles", "dust", "floor", "art", "clip"]) {
        const path = "skills/crimson-cross/src/" + unit + ".ts";
        files.set(path + ".txt", read(path));
      }
      const shot = "skills/crimson-cross/examples/shot.ts";
      files.set(shot + ".txt", read(shot));
    }
    if (slug === "parallax-foil") {
      for (const file of ["card.ts", "print.vert.glsl", "foil.frag.glsl", "surface.frag.glsl", "reverse.ts", "reverse.frag.glsl"]) {
        const path = "skills/parallax-foil/src/" + file;
        files.set(path + ".txt", read(path));
      }
    }
    if (slug === "rainbow-black-hole") {
      files.set("skills/" + slug + "/LICENSE.txt", read("skills/" + slug + "/LICENSE"));
      for (const file of ["layers", "glsl", "gpu", "wgsl"]) {
        const path = "skills/" + slug + "/src/" + file + ".ts";
        files.set(path + ".txt", read(path));
      }
    }
    if (slug === "vfx-portal") {
      const shader = "skills/vfx-portal/src/vortex.ts";
      files.set(shader + ".txt", read(shader));
    }
  }
  return files;
}

export function effectSources(base) {
  const prefix = "effect-sources/";
  return {
    name: "effect-source-files",
    configureServer(server) {
      let sources;
      server.watcher.on("change", path => {
        if (studyModules.some(unit => path.replaceAll("\\", "/").endsWith(unit)) ||
            /[\\/]skills[\\/](?:tide-cut|water-strike|thunder-flash|rising-flame)[\\/]src[\\/][a-z-]+\.ts$/.test(path) ||
            /(?:elemental\.ts$|[\\/]LICENSE$|[\\/]sources[\\/]|[\\/]src[\\/](?:index|vortex|layers|glsl|gpu|wgsl)\.ts$|[\\/]urp[\\/]bundled\.ts$)/.test(path))
          sources = undefined;
      });
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        if (!path.startsWith(base + prefix) || !["GET", "HEAD"].includes(req.method)) return next();
        let name;
        try { name = decodeURIComponent(path.slice(base.length + prefix.length)); }
        catch { res.statusCode = 400; return res.end(); }
        const file = (sources ??= sourceFiles(base)).get(name);
        if (!file) { res.statusCode = 404; return res.end(); }
        const type = name.endsWith(".json") ? "application/json; charset=utf-8"
          : name.endsWith(".txt") ? "text/plain; charset=utf-8"
          : name.endsWith(".jpg") ? "image/jpeg"
          : name.endsWith(".png") ? "image/png" : "application/octet-stream";
        res.setHeader("Content-Type", type);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Length", file.byteLength);
        res.end(req.method === "HEAD" ? undefined : file);
      });
    },
    generateBundle() {
      for (const [name, source] of sourceFiles(base))
        this.emitFile({ type: "asset", fileName: prefix + name, source });
    },
  };
}
