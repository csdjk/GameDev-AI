import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { runnerImport } from "vite";

const output = process.argv[2];
if (!output?.toLowerCase().endsWith(".glb"))
  throw Error("Usage: node skills/crimson-cross/export.mjs output.glb");
const load = async (path) =>
  (
    await runnerImport(fileURLToPath(new URL(path, import.meta.url)), {
      configFile: false,
      logLevel: "error",
    })
  ).module;
const { loadQuinnRig } = await load("../instanced-grass/src/quinn-rig.ts");
const { choreography } = await load("./src/choreography.ts");
const { weapon } = await load("./src/weapon.ts");
const { bakeClip } = await load("./src/clip.ts");

// Three's GLB loader and writer expect these two DOM APIs in Node.
globalThis.ProgressEvent ??= class {
  constructor(type, init) {
    this.type = type;
    Object.assign(this, init);
  }
};
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const source = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
const asset = await loadQuinnRig("data:model/gltf-binary;base64," + source.toString("base64"), {});
const rig = choreography(asset.actor);
rig.blade.parent.name = "SwordGrip";
weapon(rig.blade, { value: 1 });
const clip = bakeClip(rig, true);
if (!clip.validate()) throw Error("Invalid animation track");

// Preserve the skeleton and the two Quinn material slots. GLB uses
// emissive PBR surfaces in place of the procedural blade shader.
const scene = new T.Scene();
scene.name = "Quinn";
const body = asset.actor.getObjectByName("SKM_Quinn_Simple_LOD2");
// The screen-space outline is a render pass, not a second exported skin.
body.children.find(node => node.userData.quinnOutline)?.removeFromParent();
body.geometry.deleteAttribute("outlineNormal");
// Skinning already accounts for the armature transform in joint space.
scene.add(asset.actor, body);
scene.updateMatrixWorld(true);
rig.blade.traverse((n) => {
  if (!n.isMesh) return;
  n.geometry.deleteAttribute("uv");
  if (n.material.isShaderMaterial) {
    n.material = new T.MeshStandardMaterial({
      name: "Blade",
      color: 0xffaeaf,
      emissive: 0xff344a,
      emissiveIntensity: 2.25,
      side: T.DoubleSide,
      roughness: 0.24,
      metalness: 0.24,
    });
  } else if (n.material.isMeshBasicMaterial) {
    n.material = new T.MeshStandardMaterial({
      name: "Ruby",
      color: 0xff351f,
      emissive: 0xff3011,
      emissiveIntensity: 1.67,
      roughness: 0.32,
    });
  }
});
const exporter = new GLTFExporter();
exporter.register((writer) => ({
  name: "QuinnRoot",
  afterParse() {
    // The first weighted joint in Quinn is a finger. The skeleton property
    // must instead reference an ancestor of every weighted joint.
    const { nodes, skins } = writer.json;
    const root = nodes.findIndex((node) => node.name === "root");
    if (root < 0) throw Error("Missing Quinn armature");
    for (const skin of skins) skin.skeleton = root;
  },
}));
const result = await exporter.parseAsync(scene, { binary: true, animations: [clip], trs: true });
await writeFile(output, new Uint8Array(result), { flag: "wx" });
console.log(output, clip.name, clip.duration + " s", clip.tracks.length + " tracks");
