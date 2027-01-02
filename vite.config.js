import { createHash } from "node:crypto";
import { defineConfig } from "vite";
import { urpGalleryIndex, urpEntries } from "./website/urp/catalog.ts";
import { galleryPreviewDefaults } from "./tools/preview-defaults.mjs";
import { pageStart, pageStartHead } from "./tools/page-start.js";
import { communityCovers } from "./website/community/cover-plugin.mjs";
import { galleryCuration, knownGalleryKeys, readCuration, readRemovals } from "./tools/gallery-curation.mjs";
import { galleryHeat } from "./tools/effect-heat.mjs";
import { galleryDatePlugin } from "./tools/gallery-dates.mjs";
import { retiredPage, retiredURL } from "./tools/gallery-retirement.mjs";
import { renderPromptTemplate } from "./website/catalog/effect-brief.ts";
import { preset as inkPreset } from "./skills/ink-slash/src/presets.ts";
import { meadowAssets } from "./tools/meadow-assets.mjs";
import { localUnityAssets } from "./tools/unity-local.js";
import { reproductionSource } from "./tools/reproduction-source.mjs";
import { effectSources } from "./tools/effect-sources.mjs";
import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { zipSync } from "three/addons/libs/fflate.module.js";

const base = "/GameDev-AI/";
const site = "https://csdjk.github.io" + base;
const folder = resolve("skills");
const json = (path) =>
  JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const validSlug = (s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
function entries(includeRemoved = false) {
  const removed = new Set(readRemovals(resolve(".")));
  return readdirSync(folder)
    .filter((name) => existsSync(join(folder, name, "entry.json")) &&
      (includeRemoved || !removed.has("skills:" + name)))
    .map((name) => {
      const entry = json(join(folder, name, "entry.json"));
      if (entry.slug !== name || !validSlug(name))
        throw new Error("Invalid skill ID in " + name);
      return entry;
    });
}
function removedSkillTarget(slug) {
  const key = "skills:" + slug;
  if (!readRemovals(resolve(".")).includes(key)) return undefined;
  const target = json(resolve("website/content/gallery-duplicates.json"))[key];
  if (!target || readRemovals(resolve(".")).includes(target)) return base + "?unlisted=1";
  const [collection, id] = target.split(":");
  return collection === "skills" ? base + id + "/" :
    base + "effects/?collection=" + collection + "&case=" + id;
}
function terms() {
  const file = resolve("website/content/terms.json");
  return existsSync(file) ? json(file) : [];
}
function unityCardIndex() {
  const { groups, scenes, programs } = json(resolve("website/public/unity-index.json"));
  const items = [...scenes, ...programs].map(({ id, kind, name, group, path, shaderName }) =>
    ({ id, kind, name, group, path, shaderName }));
  return JSON.stringify({ groups, items });
}
export function archive(name, skillsDirectory = folder) {
  const pkg = join(skillsDirectory, name);
  const files = {};
  const ink = name === "ink-slash";
  const entry = ink ? undefined : json(join(pkg, "entry.json"));
  const defaults = entry ? Object.fromEntries(entry.controls.map(c => [c.key, c.default])) : inkPreset("ink");
  // Bundle only public skill inputs. Build products and development dependencies never belong to a skill.
  const keepFiles = [
    "LICENSE",
    "SKILL.md",
    "README.md",
    "entry.json",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "vite.config.js",
    "vite.config.ts",
    "index.html",
  ];
  function storeFile(relative) {
    const bytes = readFileSync(join(pkg, relative));
    if (/^prompts\/(?:en|zh)\.md$/.test(relative)) {
      const prompt = renderPromptTemplate(bytes.toString("utf8").replace(/\r\n/g, "\n"), defaults) + "\n";
      files[name + "/" + relative] = Buffer.from(prompt);
      return;
    }
    if (/^examples\/main\.(?:ts|js)$/.test(relative)) {
      files[name + "/" + relative] = Buffer.from(bytes.toString("utf8")
        .replace("../../../website/ui/standalone-parameters.ts", "./standalone-parameters.ts")
        .replace("../../../website/public/models/RobotExpressive.glb", "../assets/RobotExpressive.glb")
        .replace("../../../website/public/models/Quinn.glb", "../assets/Quinn.glb")
        .replace(/\r\n/g, "\n"));
      return;
    }
    const isText =
      relative === "LICENSE" ||
      /\.(?:ts|js|json|md|html|css|glsl|vert|frag|txt|yaml|yml)$/i.test(
        relative,
      );
    files[name + "/" + relative] = isText
      ? Buffer.from(bytes.toString("utf8").replace(/\r\n/g, "\n"))
      : bytes;
  }
  function add(relative) {
    const absolute = join(pkg, relative);
    if (!existsSync(absolute)) return;
    const nodes = readdirSync(absolute, { withFileTypes: true });
    for (const node of nodes) {
      if (
        node.name.startsWith(".") ||
        ["node_modules", "dist", "coverage"].includes(node.name) ||
        node.isSymbolicLink()
      )
        continue;
      const item = relative + "/" + node.name;
      if (node.isDirectory()) add(item);
      if (node.isFile()) storeFile(item);
    }
  }
  for (const file of keepFiles)
    if (existsSync(join(pkg, file))) storeFile(file);
  for (const dir of [
    "assets",
    "src",
    "examples",
    "prompts",
    "references",
    "scripts",
  ])
    add(dir);
  if (name === "tide-cut") {
    for (const script of ["build.mjs", "model.mjs", "swing.mjs", "timing-model.mjs"]) storeFile(script);
  }
  const portableModels = [
    "export async function meadowModelSources() {",
    '  return { quinnModel: import.meta.env.BASE_URL + "models/Quinn.glb", quinn: undefined };',
    "}", "",
  ].join("\n");
  const write = (path, body) => { files[name + "/" + path] = Buffer.from(body.replace(/\r\n/g, "\n")); };
  if (name === "crimson-cross") {
    // Only the public rig is available to the portable example. Keep the original
    // skeletal animation sources together and resolve imports inside the ZIP.
    const local = source => source
      .replaceAll("../../instanced-grass/src/", "./shared/")
      .replaceAll("../../perfect-parry/src/", "./shared/")
      .replace("../../../website/catalog/meadow-models", "./shared/models");
    for (const source of ["sequence", "performer", "choreography", "score"]) {
      const path = "src/" + source + ".ts";
      write(path, local(files[name + "/" + path].toString()));
    }
    for (const path of ["examples/main.ts", "examples/shot.ts", "src/index.ts"])
      write(path, files[name + "/" + path].toString().replaceAll("../../../website/", "../website/"));
    // Preserve the studio's module paths. No gallery data, other models or
    // large skyboxes are needed for the full-screen example.
    const studio = {
      "website": ["language", "locales/config", "locales/translation"],
      "website/catalog": [
        "blade-shots", "bloom", "flare-harbor", "post-adjustments", "preview-default-state", "preview-model-options",
        "reflection-capture", "studio", "studio-color-transform", "studio-comparison", "studio-depth-effects",
        "studio-environment", "studio-environment-presets", "studio-environment-resources", "studio-light-gizmos",
        "studio-lights", "studio-optics", "studio-panel", "studio-panel.css", "studio-post", "studio-presets",
        "studio-quality", "studio-radiance", "studio-state", "studio-sweep", "subject-framing",
      ],
      "website/rendering": ["capture", "effect", "layout", "resources", "stage"],
      "website/ui": [
        "action-icons", "action-icons.css", "fly-camera", "model-rotation", "motion", "number-entry", "number-entry.css",
        "parameter-language", "parameter-language.css", "parameter-modules", "preview-model-toolbar", "preview-model-toolbar.css",
        "preview-picker", "preview-popups",
      ],
      "website/unity": ["pool-layers", "water-appearance-labels"],
      "skills/ink-slash/src": ["antialias", "studio-bloom", "studio-floor", "studio-lens", "studio-lut", "studio-white-balance"],
      "skills/panini-projection/src": ["projection"],
    };
    for (const [dir, modules] of Object.entries(studio)) for (const unit of modules) {
      const path = dir + "/" + unit + (unit.endsWith(".css") ? "" : ".ts");
      write(path, readFileSync(path, "utf8"));
    }
    const night = json("website/public/environments/sources.json").assets.find(asset => asset.id === "rain-night");
    write("examples/public/environments/rain-night-source.json", JSON.stringify(night, null, 2) + "\n");
    const lighting = "environments/rain-night-lighting.hdr";
    files[name + "/examples/public/" + lighting] = readFileSync("website/public/" + lighting);
    for (const module of ["quinn-rig", "quinn-npr", "quinn-maps", "quinn-style", "armor", "quinn", "sword-rig", "wardrobe"])
      write("src/shared/" + module + ".ts", readFileSync(join(skillsDirectory, "instanced-grass/src", module + ".ts"), "utf8"));
    write("src/shared/striker.ts", readFileSync(join(skillsDirectory, "perfect-parry/src/striker.ts"), "utf8")
      .replace("../../instanced-grass/src/quinn-npr", "./quinn-npr"));
    write("src/shared/models.ts", portableModels);
    for (const file of ["Quinn.glb", "Quinn-SOURCE.md"])
      files[name + "/examples/public/models/" + file] = readFileSync("website/public/models/" + file);
    write("export.mjs", readFileSync(join(pkg, "export.mjs"), "utf8")
      .replace("../instanced-grass/src/quinn-rig.ts", "./src/shared/quinn-rig.ts")
      .replace("../../website/public/models/", "./examples/public/models/")
      .replace("node skills/crimson-cross/export.mjs", "node export.mjs"));
  }
  if (ink) {
    // Dev serves the skill root, while the standalone build uses examples/ as its root.
    write("vite.config.js", 'export default { publicDir: "examples/public" };\n');
    write("src/fighters.ts", files[name + "/src/fighters.ts"].toString()
      .replaceAll("../../instanced-grass/src/", "../skills/instanced-grass/src/")
      .replace("../../../website/ink-sword", "./ink-sword"));
    write("src/ink-sword.ts", readFileSync("website/ink-sword.ts", "utf8")
      .replace("../skills/ink-slash/src/jian", "./jian")
      .replace("../skills/ink-slash/src/motion", "./motion"));
    const rig = "skills/instanced-grass/src/sword-rig.ts";
    write(rig, readFileSync(rig, "utf8"));
  }
  if (entry?.elemental) {
    write("examples/host.ts", readFileSync("skills/elemental/examples/host.ts","utf8")
      .replace("../../../website/ui/standalone-parameters", "./standalone-parameters")
      .replace("../../../website/rendering/elemental", "../src/elemental"));
    write("examples/layout.html", readFileSync("skills/elemental/examples/layout.html","utf8"));
    // Keep the composed scene and the individual studies on the same sources.
    // Flatten only the explicitly listed sibling modules into this ZIP.
    const parts = entry.elemental.parts ?? [];
    const localModule = source => source
      .replace("../../../website/rendering/elemental", "./elemental")
      .replace("../../../website/catalog/preview-model", "../website/catalog/preview-model")
      .replace("../../../website/catalog/preview-capsule", "../website/catalog/preview-capsule")
      .replace(/\.\.\/\.\.\/([a-z0-9-]+)\/(src\/index|entry\.json)"/g, (_, slug, file) => {
        if (!parts.includes(slug)) throw Error(name + " is missing dependency " + slug);
        return "./" + slug + (file === "entry.json" ? ".json" : "") + '"';
      });
    for (const slug of parts) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw Error("Invalid skill dependency");
      const part = join(skillsDirectory, slug);
      write("src/" + slug + ".ts", readFileSync(join(part, "src/index.ts"), "utf8"));
      write("src/" + slug + ".json", readFileSync(join(part, "entry.json"), "utf8"));
    }
    for (const file of Object.keys(files).filter(key => key.startsWith(name + "/src/") && key.endsWith(".ts")))
      write(file.slice(name.length + 1), localModule(files[file].toString())
        .replace("../../instanced-grass/src/quinn-npr", "../skills/instanced-grass/src/quinn-npr"));
    write("src/elemental.ts", readFileSync("website/rendering/elemental.ts","utf8")
      .replaceAll("../../skills/instanced-grass/src/", "../skills/instanced-grass/src/"));
  }
  if (ink || entry?.elemental) {
    write("examples/main.ts", files[name + "/examples/main.ts"].toString()
      .replace("../../elemental/examples/host","./host")
      .replace("../../../website/catalog/preview-model","../website/catalog/preview-model"));
    for (const unit of ["quinn-npr", "quinn-style"]) {
      const path = "skills/instanced-grass/src/" + unit + ".ts";
      write(path, readFileSync(path, "utf8"));
    }
    // A choreographed caster uses the cached rig without a selectable target.
    if (ink || entry.elemental.model || entry.elemental.caster) {
      write("website/catalog/meadow-models.ts", portableModels);
      for (const unit of ["preview-model","local-preview-model","preview-model-options","preview-capsule","brilliant-cut","lotus-bowl"]) {
        const path = "website/catalog/" + unit + ".ts";
        write(path, readFileSync(path,"utf8"));
      }
      const quinn = "skills/instanced-grass/src/quinn.ts";
      write(quinn,readFileSync(quinn,"utf8"));
      const maps = "skills/instanced-grass/src/quinn-maps.ts";
      write(maps,readFileSync(maps,"utf8"));
      const cloth = "website/catalog/assets/cloth-drape.bin";
      files[name + "/" + cloth] = readFileSync(cloth);
      for (const file of ["Quinn.glb","Quinn-SOURCE.md"])
        files[name + "/examples/public/models/" + file] = readFileSync("website/public/models/" + file);
    }
  }
  // A standalone interaction must not reach back into the site checkout.
  for (const [path, contents] of Object.entries(files)) {
    if (!path.startsWith(name + "/src/") || !path.endsWith(".ts")) continue;
    const source = contents.toString("utf8");
    if (!source.includes("../../../website/rendering/field-input")) continue;
    files[path] = Buffer.from(source.replaceAll("../../../website/rendering/field-input", "./field-input"));
    for (const unit of ["field-input", "subject-drag"])
      files[name + "/src/" + unit + ".ts"] = Buffer.from(readFileSync("website/rendering/" + unit + ".ts","utf8").replace(/\r\n/g, "\n"));
  }
  if (name === "mesh-particles") {
    // The site puts the shared Quinn NPR surface in front of the emitter; the
    // download keeps that path inside its own src folder.
    for (const unit of ["quinn-npr", "quinn-style"])
      files[name + "/src/" + unit + ".ts"] = Buffer.from(
        readFileSync("skills/instanced-grass/src/" + unit + ".ts", "utf8").replace(/\r\n/g, "\n"));
    for (const path of Object.keys(files)) {
      if (!path.startsWith(name + "/src/") || !path.endsWith(".ts")) continue;
      const source = files[path].toString("utf8");
      if (!source.includes("../../instanced-grass/src/quinn-npr")) continue;
      files[path] = Buffer.from(source.replaceAll("../../instanced-grass/src/quinn-npr.ts", "./quinn-npr.ts"));
    }
  }
  for (const shared of ["standalone-parameters.ts", "parameter-history-core.ts", "action-icons.ts", "action-icons.css"]) {
    const source = readFileSync(resolve("website/ui", shared), "utf8").replace(/\r\n/g, "\n");
    files[name + "/examples/" + shared] = Buffer.from(source);
  }
  if (name === "instanced-grass") {
    const example = name + "/examples/main.js";
    files[example] = Buffer.from(files[example].toString().replace("../../../website/catalog/meadow-models", "./models"));
    files[name + "/examples/models.ts"] = Buffer.from(portableModels);
    for (const file of ["Quinn.glb", "Quinn-SOURCE.md", "RobotExpressive.glb", "RobotExpressive-LICENSE.md"]) {
      const bytes = readFileSync(resolve("website/public/models", file));
      files[name + "/assets/" + file] = file.endsWith(".md")
        ? Buffer.from(bytes.toString("utf8").replace(/\r\n/g, "\n")) : bytes;
    }
  }
  const sortedFiles = Object.fromEntries(
    Object.keys(files)
      .sort()
      .map((name) => [name, files[name]]),
  );
  // Static downloads should have the same bytes on Windows and on GitHub Pages.
  return zipSync(sortedFiles, { level: 6, mtime: new Date(2000, 0, 1) });
}
function withMetadata(html, path, title, desc, image, unlisted = false) {
  const url = site + path;
  const meta = [
    "<title>" + esc(title) + " · GameDev-AI</title>",
    '<meta name="description" content="' + esc(desc) + '">',
    '<link rel="canonical" href="' + esc(url) + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:title" content="' + esc(title) + ' · GameDev-AI">',
    '<meta property="og:description" content="' + esc(desc) + '">',
    '<meta property="og:url" content="' + esc(url) + '">',
    '<meta property="og:image" content="' + esc(new URL(image, site).href) + '">',
    ...(unlisted ? ['<meta name="robots" content="noindex">'] : []),
    '<meta name="twitter:card" content="summary_large_image">',
  ].join("\n");
  const page = html.replace(/<!--meta:start-->[\s\S]*?<!--meta:end-->/,
    () => "<!--meta:start-->" + meta + "<!--meta:end-->");
  return pageStart(page, base, path, { title: esc(title), description: esc(desc) });
}
const mime = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};
function legacyAssets() {
  const directory = join(folder, "ink-slash/assets");
  return readdirSync(directory, { withFileTypes: true })
    .filter(
      (node) =>
        node.isFile() &&
        Object.hasOwn(mime, node.name.split(".").pop().toLowerCase()),
    )
    .map((node) => node.name);
}
// Pair each cover with its own recording so a recapture only expires that card.
const cardVersions = {};
const cardThumbnails = {};
const mediaRegistryPath = resolve("website/content/preview-media.json");
const mediaRegistry = existsSync(mediaRegistryPath) ? json(mediaRegistryPath) : {};
// Full-size posters and the small scene manifests are the only per-card
// resources hinted by the gallery. Keep 3D assets out of the gallery bundle.
const previewAssets = {};
const sceneFor = new Map(json(resolve("website/public/unity-index.json")).programs
  .filter(item => item.kind === "shader")
  .map(item => [item.id, item.scenes[0]]));
for (const collection of ["unity", "urp", "skills"]) {
  const dir = resolve("website/public/effect-covers", collection);
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(".webp")) continue;
    const id = file.slice(0, -5);
    const thumbnail = resolve("website/public/effect-thumbnails", collection, file);
    const coverBytes = readFileSync(join(dir, file));
    const recorded = mediaRegistry[collection + ":" + id];
    if (existsSync(thumbnail) && recorded &&
        recorded.coverSha256 === createHash("sha256").update(coverBytes).digest("hex")) {
      const hash = createHash("sha256").update(readFileSync(thumbnail)).digest("hex");
      if (hash === recorded.thumbnailSha256) cardThumbnails[collection + ":" + id] = hash.slice(0,12);
    }
    const poster = resolve("website/public/effect-posters", collection, file);
    if (existsSync(poster)) {
      const digest = createHash("sha256").update(readFileSync(poster));
      for (const folder of ["wide", "mobile"]) {
        const variant = resolve("website/public/effect-posters", folder, collection, file);
        if (existsSync(variant)) digest.update(readFileSync(variant));
      }
      const hash = digest.digest("hex").slice(0, 12);
      const scene = collection === "unity" && (sceneFor.get(id) || id);
      previewAssets[collection + ":" + id] = scene && existsSync(resolve("website/public/unity-assets/scenes", scene + ".json"))
        ? [hash, scene === id ? true : scene] : [hash];
    }
    const movie = join(dir, id + ".mp4");
    if (!existsSync(movie)) continue;
    cardVersions[collection + ":" + id] = createHash("sha256")
      .update(coverBytes).update(readFileSync(movie))
      .digest("hex").slice(0, 12);
  }
}
function shareCover(slugs, examples = [], curation = readCuration(resolve("."))) {
  const hidden = new Set([...curation.hidden, ...readRemovals(resolve("."))]);
  const equivalents = json(resolve("website/content/gallery-duplicates.json"));
  const keys = [...examples, ...slugs.map(slug => "skills:" + slug)];
  const cover = keys.map(key => hidden.has(key) ? equivalents[key] : key).find(key => key && !hidden.has(key));
  if (!cover) return "brand/logo.png?v=13ee1654065a";
  const version = cardVersions[cover];
  return curation.cards?.[cover]?.image ?? ("effect-covers/" + cover.replace(":", "/") + ".webp" + (version ? "?rev=" + version : ""));
}
const catalog = {
  name: "effect-catalog",
  configResolved(config) {
    // Keep the original plates and the offline lab outside the public gallery.
    config.server.fs.deny.push("**/LocalArt/parallax-foil/**");
  },
  config(config, { command }) {
    if (command === "serve" && !config.cacheDir) {
      // Independent gallery previews can discover Three.js modules in different orders.
      const port = config.server?.port ?? 5173;
      return { cacheDir: resolve("Temp/vite-cache", String(port || process.pid)) };
    }
  },
  transformIndexHtml: {
    order: "pre",
    handler(html, ctx) {
      const requested = new URL(ctx.originalUrl || ctx.path, "http://local").pathname;
      const path = requested.startsWith(base) ? requested.slice(base.length) : requested.slice(1);
      if (/\/ink-slash\/(?:index\.html)?$/.test(ctx.path)) {
        html = html.replace(/<header>[\s\S]*?<\/header>/, "<!--site-start--><!--site-start:end-->")
          .replace(site + "media/ink-slash.jpg", () => esc(new URL(shareCover(["ink-slash"]), site).href))
          .replace("media/ink-slash.mp4", "effect-covers/skills/ink-slash.mp4");
      } else if (/\/(?:index\.html)?$/.test(ctx.path)) {
        html = html.replace(site + "media/noise-dissolve.jpg", () => esc(new URL(shareCover(["thin-film", ...entries().map(entry => entry.slug), "ink-slash"]), site).href));
      }
      // The HTML entrypoints and generated routes must paint without waiting for modules.
      html = html.replace(/<meta name="theme-color" content="[^"]*"\s*\/?>/gi, "")
        .replace("<head>", () => "<head>" + pageStartHead())
        .replace("</head>", '<link rel="stylesheet" href="/ui/page-start.css"></head>');
      return pageStart(html, base, path, { dev: Boolean(ctx.server), brandSrc: "/brand/logo.webp?v=13ee1654065a" });
    },
  },
  configureServer(server) {
    const urpCards = JSON.stringify(urpGalleryIndex());
    server.middlewares.use((req, res, next) => {
      const url = new URL(req.url || "/", "http://local");
      if (!url.pathname.startsWith(base)) return next();
      const part = url.pathname.slice(base.length).replace(/(?:^|\/)index\.html$/, "").replace(/^\/+|\/+$/g, "");
      if (part === "render-lab/parallax-foil") {
        // The browser carries the legacy #yaw=…&pitch=… fragment through this redirect.
        return res.writeHead(302, { Location: base + "parallax-foil/" + url.search, "Cache-Control": "no-store" }).end();
      }
      if (part === "render-lab/parallax-foil/eclipse") {
        const file = resolve("LocalArt/parallax-foil/preview/eclipse.html");
        const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
        if (!local || req.method !== "GET" || !existsSync(file)) return res.writeHead(404).end();
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
          "Cross-Origin-Resource-Policy": "same-origin",
        });
        return createReadStream(file).on("error", error => res.destroy(error)).pipe(res);
      }
      if (part === "urp-index.json" || part === "unity-cards.json") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        return res.end(part === "urp-index.json" ? urpCards : unityCardIndex());
      }
      if (part === "effects") {
        req.url = base + "unity/index.html" + url.search;
        return next();
      }
      if (validSlug(part)) {
        const target = removedSkillTarget(part);
        if (target) {
          res.writeHead(302, { Location: retiredURL(target, url.href), "Cache-Control": "no-store" });
          return res.end();
        }
      }
      const ext = part.split(".").pop().toLowerCase();
      if (!part.includes("/") && Object.hasOwn(mime, ext) && legacyAssets().includes(part)) {
        res.setHeader(
          "Content-Type",
          mime[part.split(".").pop().toLowerCase()],
        );
        return res.end(readFileSync(join(folder, "ink-slash/assets", part)));
      }
      if (part.endsWith(".zip")) {
        const id = part.slice(0, -4);
        if (validSlug(id) && (id === "ink-slash" || existsSync(join(folder, id, "entry.json"))) && existsSync(join(folder, id, "SKILL.md"))) {
          res.setHeader("Content-Type", "application/zip");
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="' + id + '.zip"',
          );
          return res.end(Buffer.from(archive(id)));
        }
      }
      if (
        part === "terms" ||
        (part.startsWith("terms/") && terms().some((t) => part === "terms/" + t.slug)) ||
        (validSlug(part) && existsSync(join(folder, part, "entry.json")) &&
          !json(join(folder, part, "entry.json")).independentPage) ||
        (part === "ink-slash" && readCuration(resolve(".")).hidden.includes("skills:ink-slash"))
      )
        req.url = base + "index.html" + url.search;
      next();
    });
  },
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "unity-cards.json", source: unityCardIndex() });
    this.emitFile({ type: "asset", fileName: "urp-index.json", source: JSON.stringify(urpGalleryIndex()) });
    const ids = new Set(["ink-slash", ...entries(true).map((e) => e.slug)]);
    for (const id of ids) {
      if (!existsSync(join(folder, id, "SKILL.md"))) continue;
      this.emitFile({
        type: "asset",
        fileName: id + ".zip",
        source: archive(id),
      });
    }
    for (const asset of legacyAssets())
      this.emitFile({
        type: "asset",
        fileName: asset,
        source: readFileSync(join(folder, "ink-slash/assets", asset)),
      });
  },
  writeBundle(options) {
    const dist = options.dir ?? resolve("dist");
    const homePath = join(dist, "index.html");
    const home = readFileSync(homePath, "utf8");
    // Start the two list requests alongside the gallery modules, only on the gallery homepage.
    const hints = ["unity-cards.json", "urp-index.json"].map(file =>
      `<link rel="preload" as="fetch" crossorigin="anonymous" fetchpriority="low" href="${base}${file}">`).join("\n");
    writeFileSync(homePath, home.replace("</head>", hints + "\n</head>"));
    mkdirSync(join(dist, "effects"), { recursive: true });
    writeFileSync(join(dist, "effects/index.html"), readFileSync(join(dist, "unity/index.html")));
    const items = entries();
    const glossary = terms();
    const ids = new Set([...items.map((e) => e.slug), "ink-slash"]);
    const galleryKeys = knownGalleryKeys(resolve("."));
    for (const t of glossary) {
      if (
        !validSlug(t.slug) ||
        !(t.demos.length || t.examples?.length || t.lab || t.definitionOnly === true) ||
        t.examples?.some(key => !galleryKeys.has(key)) ||
        (t.lab && !existsSync(resolve("website/public/term-covers", t.slug + ".webp"))) ||
        t.demos.some((s) => !ids.has(s))
      )
        throw new Error("Invalid glossary links: " + t.slug);
    }
    function page(path, title, description, image, template = home, unlisted = false) {
      const output = join(dist, path, "index.html");
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(
        output,
        withMetadata(template, path, title, description, image, unlisted),
      );
    }
    for (const key of readRemovals(resolve(".")).filter(key => key.startsWith("skills:"))) {
      const slug = key.slice(7), target = removedSkillTarget(slug);
      const output = join(dist, slug, "index.html");
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, retiredPage(target, site));
    }
    const curation = readCuration(resolve("."));
    const hidden = new Set(curation.hidden);
    const ink = { slug: "ink-slash", title: { en: "Ink Slash" }, summary: { en: "Strike with an ink brush arc and scatter droplets on impact." } };
    for (const item of [...items, ink]) {
      const key = "skills:" + item.slug, path = item.slug + "/";
      if (hidden.has(key)) {
        // Social crawlers and browsers with JavaScript disabled see no retired card copy.
        page(path, "Effect unlisted", "This effect is no longer listed in the library.", "brand/logo.png?v=13ee1654065a", home, true);
        continue;
      }
      const card = curation.cards?.[key];
      const template = item === ink || item.independentPage ? readFileSync(join(dist, path, "index.html"), "utf8") : home;
      page(path, card?.title?.en ?? item.title.en, card?.summary?.en ?? item.summary.en,
        shareCover([item.slug], [], curation), template);
    }
    page(
      "terms/",
      "Game development glossary",
      "Look up a game development term, then see it in action.",
      shareCover(["noise-dissolve", ...items.map(item => item.slug)], [], curation),
    );
    for (const term of glossary)
      page(
        "terms/" + term.slug + "/",
        term.title.en,
        term.summary.en,
        term.lab ? `term-covers/${term.slug}.webp` : shareCover(term.demos, term.examples, curation),
      );
  },
};
// Three r187 checks color attachment support even for sampled WebGL2 textures
// (DFG_LUT and skeleton matrices). Keep the check for actual render targets.
const threeFloatAttachments = {
  name: "three-float-attachments",
  transform(code, id) {
    if (!id.replaceAll("\\", "/").endsWith("/three/build/three.module.js")) return;
    const signature = "function getInternalFormat( internalFormatName,";
    const call = "getInternalFormat( texture.internalFormat,";
    const request = "extensions.get( 'EXT_color_buffer_float' );";
    if (!code.includes(signature) || !code.includes(call) || !code.includes(request))
      throw new Error("Review the WebGLTextures float attachment check after upgrading Three.js");
    return code
      .replace(signature, "function getInternalFormat( { internalFormat: internalFormatName, isRenderTargetTexture },")
      .replaceAll(call, "getInternalFormat( texture,")
      .replace(request, `if ( isRenderTargetTexture &&
        !( internalFormat === _gl.RGBA16F && extensions.has( 'EXT_color_buffer_half_float' ) ) ) {
        ${request}
      }`);
  },
};

export default defineConfig({
  root: "website",
  publicDir: "public",
  optimizeDeps: {
    include: ["three/addons/loaders/OBJLoader.js", "three/addons/loaders/FBXLoader.js", "three/addons/libs/meshopt_decoder.module.js"],
    rolldownOptions: { plugins: [threeFloatAttachments] },
  },
  define: {
    __CARD_MEDIA_VERSIONS__: JSON.stringify(cardVersions),
    __CARD_THUMBNAILS__: JSON.stringify(cardThumbnails),
    __PREVIEW_ASSETS__: JSON.stringify(previewAssets),
    // A downloaded replay contains only the mesh and texture files its own scene uses.
    "import.meta.env.GAMEDEV_REPLAY_FILES": JSON.stringify(existsSync("replay-assets.json")
      ? Object.keys(json("replay-assets.json").digests).filter(file => existsSync(resolve("website/public", file)))
      : null),
  },
  base,
  plugins: [galleryDatePlugin(resolve(".")), {
    name: "gallery-supabase-config",
    configResolved({ env }) {
      const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = env;
      if (!url && !key) return;
      if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? "") ||
          !/^(https:\/\/[a-z0-9-]+\.supabase\.co|http:\/\/(localhost|127\.0\.0\.1):\d+)\/?$/.test(url ?? ""))
        throw Error("Set both VITE_SUPABASE_URL and a Supabase publishable key (sb_publishable_…).");
    },
  }, threeFloatAttachments, meadowAssets(base), reproductionSource(base), effectSources(base), communityCovers(resolve("community/cases")), galleryCuration(base,resolve(".")), galleryPreviewDefaults(base, resolve("."), urpEntries), galleryHeat(base, resolve(".")), catalog, localUnityAssets(base)],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        home: resolve("website/index.html"),
        library: resolve("website/library/index.html"),
        palettes: resolve("website/palettes/index.html"),
        games: resolve("website/games/index.html"),
        renderLab: resolve("website/render-lab/index.html"),
        admin: resolve("website/admin/index.html"),
        community: resolve("website/community/index.html"),
        contribute: resolve("website/contribute/index.html"),
        slash: resolve("website/ink-slash/index.html"),
        unity: resolve("website/unity/index.html"),
      },
    },
  },
});
