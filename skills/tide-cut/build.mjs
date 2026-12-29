import { build } from "vite";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";

const dir = fileURLToPath(new URL("./examples", import.meta.url));
const [{ output }] = await build({
  configFile: false,
  root: dir,
  publicDir: false,
  build: {
    write: false,
    minify: true,
    lib: { entry: resolve(dir, "main.ts"), formats: ["iife"], name: "TideCut" },
  },
});
const html = await readFile(resolve(dir, "index.html"), "utf8");
const license = await readFile(
  resolve(
    dirname(createRequire(import.meta.url).resolve("three")),
    "../LICENSE",
  ),
  "utf8",
);
const bundle = output.find((f) => f.type === "chunk" && f.isEntry);
const out = resolve(process.argv[2] ?? "Temp/tide-cut");
await mkdir(out, { recursive: true });
const page = html.replace(
  /<script [^>]+><\/script>/,
  () =>
    "<!-- Three.js\n" +
    license +
    "-->\n<script>" +
    bundle.code.replaceAll("</script", "<\\/script") +
    "</script>",
);
await writeFile(resolve(out, "index.html"), page);
await writeFile(
  resolve(out, "Timing.html"),
  page.replace("<canvas>", "<canvas data-timing>"),
);
console.log(out);
