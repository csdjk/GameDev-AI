import { defineConfig } from "vite";
import { urpGalleryIndex } from "./website/urp/catalog.ts";
import { pageStart, pageStartHead } from "./tools/page-start.js";
import { communityCovers } from "./website/community/cover-plugin.mjs";
import { galleryCuration, knownGalleryKeys, readCuration } from "./tools/gallery-curation.mjs";
import { galleryHeat } from "./tools/effect-heat.mjs";
import { renderPromptTemplate } from "./website/catalog/effect-brief.ts";
import { presets as inkPresets } from "./skills/ink-slash/src/presets.ts";
import { localUnityAssets } from "./tools/unity-local.js";
import {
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
function entries() {
  return readdirSync(folder)
    .filter((name) => existsSync(join(folder, name, "entry.json")))
    .map((name) => {
      const entry = json(join(folder, name, "entry.json"));
      if (entry.slug !== name || !validSlug(name))
        throw new Error("Invalid skill ID in " + name);
      return entry;
    });
}
function terms() {
  const file = resolve("website/content/terms.json");
  return existsSync(file) ? json(file) : [];
}
function archive(name) {
  const pkg = join(folder, name);
  const files = {};
  const defaults = name === "ink-slash" ? inkPresets.ink :
    Object.fromEntries(json(join(pkg, "entry.json")).controls.map(c => [c.key, c.default]));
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
function shareCover(slugs, examples = [], curation = readCuration(resolve("."))) {
  const hidden = new Set(curation.hidden);
  const equivalents = json(resolve("website/content/gallery-duplicates.json"));
  const keys = [...examples, ...slugs.map(slug => "skills:" + slug)];
  const cover = keys.map(key => hidden.has(key) ? equivalents[key] : key).find(key => key && !hidden.has(key));
  return cover ? curation.cards?.[cover]?.image ?? ("effect-covers/" + cover.replace(":", "/") + ".webp") : "brand.svg";
}
const catalog = {
  name: "effect-catalog",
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
      return pageStart(html, base, path, { dev: Boolean(ctx.server), brandSrc: "/brand.svg" });
    },
  },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = new URL(req.url || "/", "http://local");
      if (!url.pathname.startsWith(base)) return next();
      const part = url.pathname.slice(base.length).replace(/(?:^|\/)index\.html$/, "").replace(/^\/+|\/+$/g, "");
      if (part === "urp-index.json") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        return res.end(JSON.stringify(urpGalleryIndex()));
      }
      if (part === "effects") {
        req.url = base + "unity/index.html" + url.search;
        return next();
      }
      if (!part.includes("/") && legacyAssets().includes(part)) {
        res.setHeader(
          "Content-Type",
          mime[part.split(".").pop().toLowerCase()],
        );
        return res.end(readFileSync(join(folder, "ink-slash/assets", part)));
      }
      const skills = entries();
      if (part.endsWith(".zip")) {
        const id = part.slice(0, -4);
        if (id === "ink-slash" || skills.some((e) => e.slug === id)) {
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
        terms().some((t) => part === "terms/" + t.slug) ||
        skills.some((s) => s.slug === part) ||
        (part === "ink-slash" && readCuration(resolve(".")).hidden.includes("skills:ink-slash"))
      )
        req.url = base + "index.html" + url.search;
      next();
    });
  },
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "urp-index.json", source: JSON.stringify(urpGalleryIndex()) });
    const ids = new Set(["ink-slash", ...entries().map((e) => e.slug)]);
    for (const id of ids)
      this.emitFile({
        type: "asset",
        fileName: id + ".zip",
        source: archive(id),
      });
    for (const asset of legacyAssets())
      this.emitFile({
        type: "asset",
        fileName: asset,
        source: readFileSync(join(folder, "ink-slash/assets", asset)),
      });
  },
  writeBundle(options) {
    const dist = options.dir ?? resolve("dist");
    const home = readFileSync(join(dist, "index.html"), "utf8");
    mkdirSync(join(dist, "effects"), { recursive: true });
    writeFileSync(join(dist, "effects/index.html"), readFileSync(join(dist, "unity/index.html")));
    const items = entries();
    const glossary = terms();
    const ids = new Set([...items.map((e) => e.slug), "ink-slash"]);
    const galleryKeys = knownGalleryKeys(resolve("."));
    for (const t of glossary) {
      if (
        !validSlug(t.slug) ||
        !(t.demos.length || t.examples?.length || t.lab) ||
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
    const curation = readCuration(resolve("."));
    const hidden = new Set(curation.hidden);
    const ink = { slug: "ink-slash", title: { en: "Ink Slash" }, summary: { en: "Strike with an ink brush arc and scatter droplets on impact." } };
    for (const item of [...items, ink]) {
      const key = "skills:" + item.slug, path = item.slug + "/";
      if (hidden.has(key)) {
        // Social crawlers and browsers with JavaScript disabled see no retired card copy.
        page(path, "Effect unlisted", "This effect is no longer listed in the library.", "brand.svg", home, true);
        continue;
      }
      const card = curation.cards?.[key];
      const template = item === ink ? readFileSync(join(dist, path, "index.html"), "utf8") : home;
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
export default defineConfig({
  root: "website",
  publicDir: "public",
  base,
  plugins: [communityCovers(resolve("community/cases")), galleryCuration(base,resolve(".")), galleryHeat(base, resolve(".")), catalog, localUnityAssets(base)],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        home: resolve("website/index.html"),
        admin: resolve("website/admin/index.html"),
        community: resolve("website/community/index.html"),
        contribute: resolve("website/contribute/index.html"),
        slash: resolve("website/ink-slash/index.html"),
        unity: resolve("website/unity/index.html"),
      },
    },
  },
});
