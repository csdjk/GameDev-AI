// Overlay only the gallery modules modified by this migration. No checkout or change to the working tree.
import { createServer, normalizePath } from "vite";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const ref = process.argv[2] || "41e2e84941686d5cc1c261ba4c67c98578ebc148";
if (!/^[0-9a-f]{7,40}$/.test(ref)) throw Error("Use a baseline commit hash");
const files = [
  "website/catalog/detail.ts",
  "website/catalog/effect-prompt.ts",
  "website/unity/shaders-frame.ts",
  "website/urp/preview-model.ts",
  "website/urp/reflection-filter.ts",
  "website/urp/sspr.ts",
  "website/urp/ssr.ts",
  "website/water-impulses.ts",
  "skills/instanced-grass/src/meadow.ts",
  "skills/rainbow-black-hole/src/layers.ts",
  "website/catalog/studio.ts",
  "website/catalog/studio-post.ts",
  "skills/mesh-particles/src/index.ts",
  "website/ui/preview-performance.ts",
  "website/ui/preview-runtime.ts",
  "website/unity/viewer.ts",
  "website/urp/effects.ts",
  "website/scene.ts",
  ...["fresnel-rim", "noise-dissolve", "rainbow-black-hole"].map(
    (id) => "skills/" + id + "/src/index.ts",
  ),
];
const before = new Map(
  files.map((file) => [
    normalizePath(resolve(file)),
    execFileSync("git", ["show", ref + ":" + file], { encoding: "utf8" }),
  ]),
);
const server = await createServer({
  cacheDir: resolve("Temp/render-baseline-cache"),
  server: { host: "127.0.0.1", port: 5317, strictPort: true, hmr: false },
  plugins: [
    {
      name: "gallery-baseline",
      enforce: "pre",
      load(id) {
        return before.get(normalizePath(id.split("?")[0]));
      },
    },
  ],
});
await server.listen();
server.printUrls();
