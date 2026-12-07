import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";

// Local development can use the complete original export, including local-only assets.
export function localUnityAssets(base) {
  const root = resolve(process.env.UNITY_ASSETS_DIR || "Temp/unity-assets");
  const mount = base + "unity-assets/";
  const types = {
    ".bin": "application/octet-stream",
    ".json": "application/json",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".exr": "application/octet-stream",
    ".hdr": "application/octet-stream",
  };
  function serve(server) {
    if (!existsSync(resolve(root, "export-report.json"))) return;
    server.middlewares.use((req, res, next) => {
      const path = (req.url || "").split("?")[0];
      if (!["GET", "HEAD"].includes(req.method)) return next();
      const play = base + "unity-play/";
      let rel;
      if (path.startsWith(mount)) rel = path.slice(mount.length);
      else if (path === play + "index.json") rel = "play-index.json";
      else if (path.startsWith(play + "frames/"))
        rel = "play-references/" + path.slice((play + "frames/").length);
      else return next();
      let file;
      try {
        file = resolve(root, decodeURIComponent(rel));
      } catch {
        return next();
      }
      if (
        !file.startsWith(root + sep) ||
        !existsSync(file) ||
        !statSync(file).isFile()
      )
        return next();
      res.setHeader(
        "Content-Type",
        types[extname(file)] || "application/octet-stream",
      );
      res.setHeader("Content-Length", String(statSync(file).size));
      if (req.method === "HEAD") return res.end();
      const stream = createReadStream(file);
      stream.on("error", next);
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    });
  }
  return {
    name: "local-unity-assets",
    configureServer: serve,
    configurePreviewServer: serve,
  };
}
