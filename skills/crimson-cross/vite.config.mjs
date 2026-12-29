import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { meadowAssets } from "../../tools/meadow-assets.mjs";

const root = fileURLToPath(new URL("./examples/", import.meta.url));
const source = resolve(root, "../../../website/public/models/Quinn.glb");
export default defineConfig(({ command }) => ({
  root,
  publicDir: false,
  base: "/",
  server: { fs: { allow: [resolve(root, "../../..")] } },
  define: {
    __QUINN__:
      command === "build"
        ? JSON.stringify("data:model/gltf-binary;base64," + readFileSync(source).toString("base64"))
        : "undefined",
  },
  plugins: [
    meadowAssets("/"),
    {
      name: "crimson-cross",
      configureServer(server) {
        server.middlewares.use("/models/Quinn.glb", (req, res) => {
          res.setHeader("Content-Type", "model/gltf-binary");
          res.end(readFileSync(source));
        });
      },
      generateBundle(_, bundle) {
        const entry = Object.values(bundle).find((item) => item.type === "chunk" && item.isEntry);
        const page = readFileSync(resolve(root, "index.html"), "utf8");
        const html = page.replace(
          /<script [^>]+><\/script>/,
          () => "<script>" + entry.code.replaceAll("</script", "<\\/script") + "</script>",
        );
        this.emitFile({ type: "asset", fileName: "index.html", source: html });
      },
    },
  ],
  build: {
    outDir: resolve(root, "../../../Temp/crimson-cross"),
    emptyOutDir: false,
    lib: {
      entry: resolve(root, "start.ts"),
      formats: ["iife"],
      name: "CrimsonCross",
      fileName: () => "crimson-cross.js",
    },
  },
}));
