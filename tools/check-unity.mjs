import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";

const json = (path) =>
  JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const catalog = json("website/public/unity-index.json");
const shaders = json("website/unity/shaders/index.json");
const root = resolve("website/public/unity-assets");
const records = json(resolve(root, "index.json"));
const byId = new Map(records.map((r) => [r.id, r]));
const sourceScenes = [...catalog.scenes, ...(catalog.dependencies?.scenes ?? [])];
const sourcePrograms = [...catalog.programs, ...(catalog.dependencies?.programs ?? [])];
const sceneIds = new Set(sourceScenes.map((s) => s.id));
const ids = new Set(),
  programIds = new Set(sourcePrograms.map((s) => s.id));
assert.equal(
  byId.size,
  sceneIds.size,
  "The public asset pack and source scene inventory differ",
);
function file(name) {
  const path = resolve(root, name);
  assert(path.startsWith(root + sep) && existsSync(path), name);
}
for (const row of [...sourceScenes, ...sourcePrograms]) {
  assert(/^[a-f0-9]{32}$/.test(row.id) && !ids.has(row.id), row.path);
  ids.add(row.id);
  assert(row.path.startsWith("Assets/") && row.name, row.path);
  if (row.kind === "scene") {
    const summary = byId.get(row.id);
    assert.equal(summary?.source, row.path);
    const data = json(resolve(root, "scenes", row.id + ".json"));
    assert.equal(data.source, row.path);
    row.programs.forEach((p) => assert(programIds.has(p), p));
    for (const tex of data.textures) if (tex.file) file(tex.file);
    for (const n of data.nodes) if (n.mesh) file("meshes/" + n.mesh + ".bin");
    if (summary.reference) {
      file(summary.reference);
      assert.equal(data.reference.file, summary.reference);
    }
  } else {
    row.scenes.forEach((id) => assert(sceneIds.has(id), id));
    if (row.kind === "shader") {
      const program =
        shaders[row.id] ??
        Object.values(shaders).find((p) => p.source === row.path);
      assert(
        program && program.primary != null,
        "No main shader stage for " + row.path,
      );
    }
  }
}
const playFrames = json("website/public/unity-play/index.json");
for (const frame of playFrames) {
  const scene = byId.get(frame.id);
  assert(scene && !scene.withheld && scene.reference, frame.id);
  assert(
    existsSync(resolve("website/public/unity-play/frames", frame.id + ".jpg")),
    frame.id,
  );
}
const thumbs = json("website/public/unity-thumbs/index.json");
assert.equal(new Set(thumbs).size, thumbs.length);
for (const id of thumbs) {
  assert(byId.has(id) && !byId.get(id).reference, id);
  assert(existsSync(resolve("website/public/unity-thumbs", id + ".jpg")), id);
}
console.log(
  "Validated " +
    sceneIds.size +
    " scene manifests, " +
    Object.keys(shaders).length +
    " shader descriptors and " +
    sourcePrograms.filter((p) => p.kind === "compute").length +
    " compute sources.",
);
