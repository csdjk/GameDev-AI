import { existsSync, createReadStream } from "node:fs";
import { dirname, resolve } from "node:path";

const quinnMaps = ["01", "02"].flatMap(slot =>
  ["D", "BN", "MSA"].map(kind => `T_Quinn_${slot}ID_${kind}.png`));

function quinnDirectory(checkout) {
  // Nested worktrees and replay kits can use the enclosing checkout's
  // LearnURP project. Never combine slots from different copies.
  const relative = "../../LearnURP/Assets/CommonRaw/Models/Actor/Textures/Quinn";
  let partial;
  for (let dir = checkout; dir !== dirname(dir); dir = dirname(dir)) {
    if (dir !== checkout && !existsSync(resolve(dir, "tools/meadow-assets.mjs"))) continue;
    const candidate = resolve(dir, relative);
    if (!existsSync(candidate)) continue;
    if (quinnMaps.every(name => existsSync(resolve(candidate, name)))) return candidate;
    partial ??= candidate;
  }
  return partial;
}

// Private reference models never enter public/, build manifests or ZIPs.
// Only serve named inputs to a local developer, not to LAN clients.
function localModels(checkout, preview) {
  const projects = resolve(checkout, "../..");
  // The same Unity checkout has been used under both directory names.
  // Always take the complete set from one project, never mix its textures.
  const yae = ["miHoYoTestTA", "LcL-SilkAndShade"]
    .map(name => resolve(projects, name, "Assets/AssetsRaw/YaeMiko"))
    .find(dir => existsSync(dir));
  const files = new Map();
  const add = (dir, paths) => {
    if (!dir) return false;
    const missing = paths.filter(path => !existsSync(resolve(dir, path)));
    if (missing.length) {
      console.warn("[local-meadow] Missing model inputs:", missing.join(", "));
      return false;
    }
    for (const path of paths) files.set(path.split("/").pop(), resolve(dir, path));
    return true;
  };
  const available = {
    quinn: add(quinnDirectory(checkout), quinnMaps),
    yae: !preview && add(yae, ["YaeMiko.fbx", "MaterialParams.json", ...[
      "Body_Diffuse", "Hair_Diffuse", "Face_Diffuse", "Body_LightMap", "Hair_LightMap",
      "Face_LightMap", "FaceMap", "Body_Ramp", "Hair_Ramp", "MetalMap",
    ].map(name => "Textures/" + name + ".png")]),
  };
  return { files, available };
}

export function meadowAssets(base) {
  function serve(server, preview) {
    const { files, available } = localModels(dirname(server.config.root), preview);
    server.middlewares.use(base + "local-meadow", (req, res) => {
      const local = ["::1","127.0.0.1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
      const key = req.url.slice(1);
      const file = files.get(key);
      if (!local || req.headers?.["sec-fetch-site"] === "cross-site" || req.method !== "GET" || (!file && key !== "models.json")) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      if (!file) {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(available));
        return;
      }
      res.setHeader("Cache-Control", "private, max-age=600");
      res.setHeader("Content-Type", file.endsWith(".json") ? "application/json" : file.endsWith(".png") ? "image/png" : "application/octet-stream");
      createReadStream(file).on("error", err => res.destroy(err)).pipe(res);
    });
  }
  return {
    name: "local-meadow-models",
    apply: "serve",
    configResolved(config) {
      // Keep the working .blend and source samples out of Vite's file server.
      config.server.fs.deny.push("**/LocalArt/instanced-grass/**");
    },
    configureServer(server) { serve(server, false); },
    configurePreviewServer(server) { serve(server, true); },
  };
}
