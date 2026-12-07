// Keep shader pass order and public material inputs in a compact, synchronous prompt index.
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const source = "website/unity/shaders/";
const destination = "website/unity/prompt-passes.json";
const metadata = read(source + "index.json");
const result = {};
for (const [id, program] of Object.entries(metadata)) {
  const packed = read(source + "programs/" + id + ".unityshader");
  const passes = program.passes
    .map((pass) => {
      const stage = packed.programs.find((item) => item.index === pass.index);
      const state = Object.entries(stage?.state ?? {})
        .map(([key, value]) => key + "=" + value)
        .join(", ");
      return [!/^<.*>$/.test(pass.name) && pass.name, pass.mode, state]
        .filter(Boolean)
        .join(" · ");
    })
    .filter(Boolean);
  if (passes.length || program.needs.length)
    result[id] = { passes, needs: program.needs };
}
if (process.argv.includes("--check"))
  assert.deepEqual(read(destination), result);
else writeFileSync(destination, JSON.stringify(result, null, 2) + "\n");
