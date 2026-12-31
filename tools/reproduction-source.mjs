import { withPoolFoamTextures } from "../website/unity/pool-inputs.ts";
import { galleryDates } from "./gallery-dates.mjs";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { zipSync } from "fflate";

// Only public application inputs. Never archive the working tree, .env, local
// overrides, recordings, git metadata or links to files outside the project.
function sourceArchive() {
  const files = Object.create(null);
  const add = (path) => { files[path] = readFileSync(path); };
  function walk(root, accept) {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || ["node_modules", "dist", "coverage", "Temp", "Verification"].includes(entry.name)) continue;
      const name = root + "/" + entry.name;
      if (entry.isDirectory() && name !== "website/public") walk(name, accept);
      if (entry.isFile() && accept(name)) add(name);
    }
  }
  for (const path of ["LICENSE", "package-lock.json", "vite.config.js", "tsconfig.json",
    "docs/quinn-preview-model.md", "docs/environment-assets.md",
    "tools/page-start.js", "tools/gallery-retirement.mjs", "tools/effect-heat.mjs", "tools/gallery-curation.mjs", "tools/preview-defaults.mjs",
    "tools/gallery-dates.mjs",
    "tools/reproduction-source.mjs", "tools/replay.mjs", "tools/effect-sources.mjs", "tools/meadow-assets.mjs", "tools/unity-local.js"]) {
    if (path !== "tools/unity-local.js" || existsSync(path)) add(path);
  }
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  pkg.scripts = { start: "node tools/replay.mjs", dev: pkg.scripts.dev, build: pkg.scripts.build };
  files["package.json"] = Buffer.from(JSON.stringify(pkg, null, 2));
  const application = file => /\.(?:js|mjs|ts|css|html|json|md|unityshader|glsl|png|webp|svg|bin|jpg|glb|woff2?|wav|txt|webm)$/i.test(file)
    || /^website\/urp\/assets\/wet-floor\/water-(normal|ripple)\.tga$/.test(file)
    || file.endsWith("/LICENSE") || file === "website/sources/effect-references.zip";
  for (const dir of ["website", "skills"]) walk(dir, application);
  if (existsSync("community")) walk("community", application);
  files["website/content/gallery-dates.json"] = Buffer.from(JSON.stringify(galleryDates(".")));

  const pub = "website/public/";
  const geometry = "unity-assets/meshes/", maps = "unity-assets/textures/";
  // Large binary inputs are added per scene, once per actual file, by the
  // in-browser exporter or by tools/replay.mjs for a text-only prompt.
  // A replay kit only contains its scene's binary inputs. Reuse the original
  // hashes when it is exported again, never fold local replacements into source.zip.
  const replay = existsSync("replay-assets.json") && JSON.parse(readFileSync("replay-assets.json", "utf8"));
  const { scenes, digests } = replay || { scenes: {}, digests: {} };
  for (const entry of replay ? [] : readdirSync(pub + "unity-assets/scenes")) {
    if (!/^[a-f0-9]{32}\.json$/.test(entry)) continue;
    const scene = withPoolFoamTextures(JSON.parse(readFileSync(pub + "unity-assets/scenes/" + entry, "utf8")));
    const meshIds = [...scene.nodes.map(node => node.mesh), ...(scene.meshAssets || []).map(m => m.id)];
    const paths = new Set([...meshIds.filter(Boolean).map(id => geometry + id + ".bin"),
      ...scene.textures.filter(t => t.file).map(t => "unity-assets/" + t.file)]);
    scenes[scene.id] = [...paths].sort();
    for (const file of paths) {
      if (!/^unity-assets\/(?:meshes|textures)\/[a-zA-Z0-9_.-]+$/.test(file)) throw Error("Unexpected replay file " + file);
      if (!digests[file]) digests[file] = createHash("sha256").update(readFileSync(pub + file)).digest("hex");
    }
  }
  const probe = maps + "1da76ebad5e381b45b12e68a5c5c511e_8900000.exr";
  walk("website/public", name => {
    const file = name.slice(pub.length);
    if (file === probe) return true;
    if (file.startsWith(geometry) || file.startsWith(maps)) return false;
    if (file.startsWith("media/")) return file === "media/post-process-reference.webp"
      || /^media\/post-inputs\/game-\d+(?:-thumb)?\.webp$/.test(file);
    if (file.startsWith("effect-covers/")) return /\.webp$/.test(file);
    return /^(?:unity-assets|unity-play|unity-thumbs|brand|environments|models|term-covers|sponsor)\//.test(file)
      || /^(?:gallery-profile.json|unity-index.json|unity-shader-notices.md|favicon.ico|brand.svg)$/.test(file);
  });
  // A replay needs the live material inputs, not full-size gallery covers.
  // Retain route/catalog compatibility with smaller decorative images.
  for(const path of Object.keys(files)){
    if(!/^website\/public\/effect-covers\/.+\.webp$/.test(path))continue;
    const small=path.replace("/effect-covers/","/effect-thumbnails/");
    if(existsSync(small))files[path]=readFileSync(small);
  }
  files["replay-assets.json"] = Buffer.from(JSON.stringify({ scenes, digests }));
  files["RUN.md"] = Buffer.from("Node.js 22.12+\n\nKeep recipe.json beside package.json, then run npm ci and npm start. " +
    "The browser export includes the selected scene assets and any replacement images. " +
    "Use the source paths in recipe.json to extract the effect. The standalone implementation brief is in prompt.md. " +
    "Browser captures and upstream Unity installations are not required.\n\n" +
    "Third-party assets retain their original terms. See website/public/unity-assets/CREDITS.md, website/public/unity-shader-notices.md, " +
    "website/public/models/*md and docs/environment-assets.md for credits and conditions.\n\n" +
    "将 recipe.json 与 package.json 放在一起，依次运行 npm ci、npm start，打开终端打印的本地地址。\n" +
    "recipe.json 中的 sources 列出源码位置。prompt.md 提供独立实现所需的效果说明。\n" +
    "第三方模型、动画、贴图和着色器沿用原有条款，项目代码许可不改变素材授权。分享前请检查本地图片及其元数据。\n");
  return zipSync(files, { level: 1, mtime: new Date(2020, 0, 1) });
}

export function reproductionSource(base) {
  const name = "reproduce/source.zip";
  const portable = existsSync("replay-assets.json");
  return {
    name: "reproduction-source",
    config() {
      return { define: { __GD_REPLAY__: JSON.stringify(portable && existsSync("recipe.json")
        ? JSON.parse(readFileSync("recipe.json", "utf8")) : null) } };
    },
    configureServer(server) {
      let cache;
      server.watcher.on("all", (event, file) => {
        if (/[\\/](?:website|skills|community|tools)[\\/]|vite\.config\.js$/.test(file)) cache = undefined;
      });
      server.middlewares.use((req, res, next) => {
        if (req.url?.split("?")[0] !== base + name) return next();
        try {
          cache ??= sourceArchive();
          res.setHeader("Content-Type", "application/zip");
          res.setHeader("Cache-Control", "no-store");
          res.end(Buffer.from(cache));
        } catch (error) { next(error); }
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: name, source: sourceArchive() });
    },
  };
}
