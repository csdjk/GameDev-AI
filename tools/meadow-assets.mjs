import { existsSync, createReadStream } from "node:fs";
import { resolve } from "node:path";

// Private reference models never enter public/, build manifests or ZIPs.
// Only serve named inputs to a local developer, not to LAN clients.
export function meadowAssets(base) {
  const projects = resolve("../..");
  const quinn = resolve(projects, "LearnURP/Assets/CommonRaw/Models/Actor/Textures/Quinn");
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
    quinn: add(quinn, ["01","02"].flatMap(slot =>
      ["D","BN","MSA"].map(kind => "T_Quinn_" + slot + "ID_" + kind + ".png"))),
    yae: add(yae, ["YaeMiko.fbx", "MaterialParams.json", ...[
      "Body_Diffuse", "Hair_Diffuse", "Face_Diffuse", "Body_LightMap", "Hair_LightMap",
      "Face_LightMap", "FaceMap", "Body_Ramp", "Hair_Ramp", "MetalMap",
    ].map(name => "Textures/" + name + ".png")]),
  };
  return {
    name: "local-meadow-models",
    apply: "serve",
    configResolved(config) {
      // Keep the working .blend and source samples out of Vite's file server.
      config.server.fs.deny.push("**/LocalArt/instanced-grass/**");
    },
    configureServer(server) {
      server.middlewares.use(base + "local-meadow", (req, res) => {
        const local = ["::1","127.0.0.1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
        const key = req.url.slice(1);
        const file = files.get(key);
        if (!local || req.method !== "GET" || (!file && key !== "models.json")) {
          res.writeHead(404).end();
          return;
        }
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        if (!file) {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(available));
          return;
        }
        res.setHeader("Cache-Control", "private, max-age=600");
        res.setHeader("Content-Type", file.endsWith(".json") ? "application/json" : file.endsWith(".png") ? "image/png" : "application/octet-stream");
        createReadStream(file).on("error", err => res.destroy(err)).pipe(res);
      });
    },
  };
}
