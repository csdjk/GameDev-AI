import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { extname, resolve, sep } from "node:path";

const mime = {
  ".bin": "application/octet-stream",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".exr": "application/octet-stream",
  ".hdr": "application/octet-stream",
};
const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const digest = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

function matchingPack(root, library) {
  const dir = resolve(root, "gallery-covers");
  try {
    const manifest = json(resolve(dir, "pack.json"));
    if (
      manifest.version !== 2 ||
      !Array.isArray(manifest.cases) ||
      !manifest.cases.length ||
      !/^[0-9a-f]{64}$/.test(manifest.preview) ||
      manifest.preview !==
        json(resolve(library, "effect-covers/revision.json")).unity ||
      manifest.inventory !== digest(resolve(library, "unity-index.json")) ||
      manifest.export !== digest(resolve(root, "export-report.json")) ||
      manifest.cases.some(
        (id) =>
          !/^[0-9a-f]{32}$/.test(id) ||
          !existsSync(resolve(dir, "unity", id + ".webp")),
      )
    )
      return undefined;
    return new Set(manifest.cases);
  } catch {
    return undefined;
  }
}

function inkInputs() {
  const root = "skills/ink-slash/src";
  const skill = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => resolve(file.parentPath, file.name));
  return [
    ...["demo.ts", "scene.ts", "ink-sword.ts"].map((name) =>
      resolve("website", name),
    ),
    ...skill,
  ]
    .filter((file) => existsSync(file))
    .map((file) => [
      file
        .slice(resolve(".").length + 1)
        .split(sep)
        .join("/"),
      digest(file),
    ]);
}

function matchingInk(dir) {
  try {
    const manifest = json(resolve(dir, "ink.json"));
    if (!manifest.inputs) return false;
    const files = inkInputs();
    return (
      Object.keys(manifest.inputs).length === files.length &&
      files.every(([file, hash]) => manifest.inputs[file] === hash) &&
      ["webp", "mp4"].every((ext) =>
        existsSync(resolve(dir, "skills", "ink-slash." + ext)),
      )
    );
  } catch {
    return false;
  }
}

// Each edition serves its own scene data and the still captured from that data.
export function localUnityAssets(base) {
  const root = resolve(process.env.UNITY_ASSETS_DIR || "Temp/unity-assets");
  const privateCovers = resolve(root, "gallery-covers");
  const library = resolve("website/public");
  function serve(server) {
    const mode = process.env.UNITY_ASSET_PROFILE;
    // A new checkout, an author's workstation and a static deployment use identical data.
    // Private Unity captures are opt-in and never replace published scenes automatically.
    if (mode !== "capture-local" && mode !== "local") return;
    const local = existsSync(resolve(root, "export-report.json"));
    const inkDir = resolve("Temp/gallery-card-media");
    let current;
    let signature;
    function edition() {
      const marker = resolve(privateCovers, "pack.json");
      const stamp = (file) => {
        try {
          return statSync(file).mtimeMs;
        } catch {
          return 0;
        }
      };
      const nextSignature = [
        marker,
        resolve(root, "export-report.json"),
        resolve(library, "unity-index.json"),
        resolve(library, "effect-covers/revision.json"),
      ]
        .map(stamp)
        .join("/");
      if (!current || signature !== nextSignature) {
        const cases =
          local && mode !== "public" ? matchingPack(root, library) : undefined;
        current = {
          cases,
          unity:
            local &&
            mode !== "public" &&
            (Boolean(cases) || mode === "capture-local"),
        };
        signature = nextSignature;
      }
      return current;
    }
    server.middlewares.use((req, res, next) => {
      const path = (req.url || "").split("?")[0];
      if (!["GET", "HEAD"].includes(req.method)) return next();
      if (
        ![
          "gallery-profile.json",
          "effect-covers/",
          "unity-assets/",
          "unity-play/",
        ].some((p) => path.startsWith(base + p))
      )
        return next();
      const profile = edition();
      const ink =
        mode !== "public" &&
        (path === base + "gallery-profile.json" ||
          path.startsWith(base + "effect-covers/skills/ink-slash.")) &&
        matchingInk(inkDir);
      if (path === base + "gallery-profile.json") {
        res.setHeader("Content-Type", mime[".json"]);
        res.setHeader("Cache-Control", "no-store");
        return res.end(
          req.method === "HEAD"
            ? undefined
            : JSON.stringify({
                unity: profile.unity ? "local" : "public",
                ink: ink ? "local" : "public",
              }),
        );
      }
      let folder = root,
        rel;
      const mount = base + "unity-assets/",
        play = base + "unity-play/";
      if (profile.unity && path.startsWith(mount))
        rel = path.slice(mount.length);
      else if (profile.unity && path === play + "index.json")
        rel = "play-index.json";
      else if (profile.unity && path.startsWith(play + "frames/"))
        rel = "play-references/" + path.slice((play + "frames/").length);
      else if (path.startsWith(base + "effect-covers/unity/")) {
        const name = path.slice((base + "effect-covers/unity/").length);
        if (
          !profile.cases ||
          !/^[0-9a-f]{32}\.(webp|mp4)$/.test(name) ||
          !existsSync(resolve(privateCovers, "unity", name)) ||
          !profile.cases.has(name.slice(0, 32))
        )
          return next();
        folder = privateCovers;
        rel = "unity/" + name;
      } else if (
        ink &&
        path.startsWith(base + "effect-covers/") &&
        /^skills\/ink-slash\.(mp4|webp)$/.test(
          path.slice((base + "effect-covers/").length),
        )
      ) {
        folder = inkDir;
        rel = path.slice((base + "effect-covers/").length);
      } else return next();
      let file;
      try {
        file = resolve(folder, decodeURIComponent(rel));
      } catch {
        return next();
      }
      if (
        !file.startsWith(folder + sep) ||
        !existsSync(file) ||
        !statSync(file).isFile()
      )
        return next();
      res.setHeader(
        "Content-Type",
        mime[extname(file)] || "application/octet-stream",
      );
      res.setHeader("Content-Length", String(statSync(file).size));
      res.setHeader("Cache-Control", "no-cache");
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
