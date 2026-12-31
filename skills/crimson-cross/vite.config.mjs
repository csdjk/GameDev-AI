import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { meadowAssets } from "../../tools/meadow-assets.mjs";

const root = fileURLToPath(new URL("./examples/", import.meta.url));
const source = resolve(root, "../../../website/public/models/Quinn.glb");
const lighting = "environments/rain-night-lighting.hdr";
const hdr = resolve(root, "../../../website/public", lighting);
const embedded = (file, mime) => JSON.stringify("data:" + mime + ";base64," + readFileSync(file).toString("base64"));
export default defineConfig(({ command }) => ({
  root,
  publicDir: false,
  base: "/",
  server: { fs: { allow: [resolve(root, "../../..")] } },
  plugins: [
    meadowAssets("/"),
    {
      name: "crimson-cross",
      enforce: "pre",
      transform(code, id) {
        if (command !== "build") return;
        // Even when the offline page is served from localhost, the public rig
        // must not consult that machine's private character inventory.
        if (id.endsWith("/website/catalog/meadow-models.ts"))
          return "export async function meadowModelSources() { return { quinnModel: " + embedded(source, "model/gltf-binary") + " }; }";
        // This canvas has no gallery UI. Avoid embedding every site dictionary
        // when the single-file build inlines all dynamic imports.
        if (id.endsWith("/website/language.ts"))
          return code.replace(/import\.meta\.glob<Dictionary>\([^;]+\)/, "{}");
        if (id.endsWith("/website/catalog/studio-environment-presets.ts")) {
          const path = 'assetBase + "' + lighting + '"';
          if (!code.includes(path)) this.error("Missing studio lighting preset: " + lighting);
          return code.replace(path, embedded(hdr, "application/octet-stream"));
        }
      },
      configureServer(server) {
        server.middlewares.use("/models/Quinn.glb", (req, res) => {
          res.setHeader("Content-Type", "model/gltf-binary");
          res.end(readFileSync(source));
        });
        server.middlewares.use("/" + lighting, (req, res) => {
          res.setHeader("Content-Type", "application/octet-stream");
          res.end(readFileSync(hdr));
        });
      },
      generateBundle(_, bundle) {
        const chunks = Object.values(bundle).filter(item => item.type === "chunk");
        if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length)
          this.error("The offline preview requires one self-contained module");
        const [entry] = chunks;
        const page = readFileSync(resolve(root, "index.html"), "utf8");
        const html = page.replace(
          /<script [^>]+><\/script>/,
          () => '<script type="module">' + entry.code.replaceAll("</script", "<\\/script") + "</script>",
        );
        this.emitFile({ type: "asset", fileName: "index.html", source: html });
      },
    },
  ],
  build: {
    outDir: resolve(root, "../../../Temp/crimson-cross"),
    emptyOutDir: false,
    rolldownOptions: { output: { codeSplitting: false } },
    lib: {
      entry: resolve(root, "start.ts"),
      formats: ["es"],
      fileName: () => "crimson-cross.js",
    },
  },
}));
