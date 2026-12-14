// Source-package entry point. A complete browser export never fetches scene
// assets. The same project can be hydrated from the JSON in a copied prompt.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
import { createServer } from "vite";

const json = file => JSON.parse(readFileSync(file, "utf8"));
const recipe = json("recipe.json");
const { scenes, digests } = json("replay-assets.json");
const { key, scene, route, site, textures } = recipe;
if (recipe.version !== 1 || !/^(?:unity|urp|skills):[a-z0-9-]+$/.test(key) ||
    !/^[a-z0-9-]+\/\?[^\s#]*$/.test(route) || (scene && !Object.hasOwn(scenes, scene))) {
  throw Error("Invalid GameDev-AI recipe");
}
// Complete kits are self-contained. Older recipes may specify an asset host.
const base = site === undefined ? undefined : new URL(site);
if (base && (!/^https?:$/.test(base.protocol) || base.username || base.password || base.pathname !== "/GameDev-AI/")) {
  throw Error("Invalid source site");
}
const hash = data => createHash("sha256").update(data).digest("hex");
for (const image of textures) {
  if (!/^replacements\/\d+\.[a-z0-9]+$/.test(image.path) || !existsSync("website/public/" + image.path)) {
    throw Error("Provide the local texture from the browser export: " + image.path);
  }
}
if (recipe.model && (recipe.model.path !== "replacements/model.bin" ||
    recipe.model.format !== "gd-mesh-v1" || !existsSync("website/public/replacements/model.bin"))) {
  throw Error("Provide the local model from the browser replay kit.");
}
for (const asset of scenes[scene] || []) {
  if (!/^unity-assets\/(?:textures|meshes)\/[\w-]+\.[\w]+$/.test(asset)) throw Error("Invalid asset path");
  const path = "website/public/" + asset;
  if (existsSync(path) && hash(readFileSync(path)) === digests[asset]) continue;
  if (!base) throw Error("Missing or corrupt scene asset in replay kit: " + asset);
  const response = await fetch(new URL(asset, base), { redirect: "error" });
  if (!response.ok) throw Error("Missing scene asset: " + asset);
  const data = Buffer.from(await response.arrayBuffer());
  if (hash(data) !== digests[asset]) throw Error("Scene version mismatch: " + asset);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}
const server = await createServer({ server: { host: "127.0.0.1", open: false } });
await server.listen();
const url = new URL(route, server.resolvedUrls.local[0]);
console.log("GameDev-AI " + key + "\n" + url.href);
