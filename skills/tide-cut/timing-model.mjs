import * as T from "three";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { runnerImport } from "vite";
import { checkSwing } from "./swing.mjs";

const [, , input, dest] = process.argv;
if (!input?.endsWith(".glb") || !dest?.endsWith(".glb")) {
  throw Error("Supply the static Nichirin.glb and a new .glb output path");
}
const load = async (rel) =>
  (
    await runnerImport(fileURLToPath(new URL(rel, import.meta.url)), {
      configFile: false,
    })
  ).module;
const { frameRate, duration, timingAt } = await load("./examples/timing.ts");
const { pose, length } = await load("./src/motion.ts");
const file = await readFile(input);
const loader = new GLTFLoader();
const source = await loader.parseAsync(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
  "",
);
const sword = source.scene.getObjectByName("Nichirin");
const steel = sword?.getObjectByName("Black_steel");
if (!steel?.isMesh || source.animations.length) {
  throw Error("Use the static export of the sword");
}
sword.removeFromParent();
steel.geometry.computeBoundingBox();
const metres = steel.geometry.boundingBox.max.x / length;
const count = Math.round(duration * frameRate);
const times = [],
  points = [],
  angles = [];
const anchor = new T.Group();
const stamp = new Float32Array(1);
const bits = new Uint32Array(stamp.buffer);
for (let i = 0; i <= count; i++) {
  const t = i / frameRate;
  // Keep the start of a held pose on its frame when the player seeks
  // in double precision and the stored timestamp rounds upward.
  stamp[0] = t;
  if (i < count && stamp[0] > t) bits[0]--;
  times.push(stamp[0]);
  pose(timingAt(t).pose, anchor);
  points.push(...anchor.position.multiplyScalar(metres).toArray());
  angles.push(...anchor.quaternion.toArray());
}
const clip = new T.AnimationClip("Tide_Cut_Timing", times[count], [
  new T.VectorKeyframeTrack(
    sword.name + ".position",
    times,
    points,
    T.InterpolateDiscrete,
  ),
  new T.QuaternionKeyframeTrack(
    sword.name + ".quaternion",
    times,
    angles,
    T.InterpolateDiscrete,
  ),
]);
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const data = await new GLTFExporter().parseAsync(sword, {
  binary: true,
  animations: [clip],
});
const gltf = await loader.parseAsync(data, "");
if (
  gltf.animations.length !== 1 ||
  gltf.animations[0].tracks.some(
    (k) => k.getInterpolation() !== T.InterpolateDiscrete,
  )
)
  throw Error("Lost step interpolation");
checkSwing(gltf, gltf.scene.getObjectByName(sword.name), clip);
await writeFile(dest, new Uint8Array(data), { flag: "wx" });
