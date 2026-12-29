import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { runnerImport } from "vite";
import { swing, checkSwing } from "./swing.mjs";

const dest = process.argv[2];
if (!dest?.endsWith(".glb")) throw Error("Provide an output .glb path");
const {
  module: { makeSword, finish },
} = await runnerImport(
  fileURLToPath(new URL("./src/sword.ts", import.meta.url)),
  { configFile: false },
);
const mesh = makeSword({ value: 0 }).getObjectByName("Nichirin");
mesh.removeFromParent();
const geo = mesh.geometry;
const coat = geo.getAttribute("lacquer");
const colors = new T.BufferAttribute(new Float32Array(coat.count * 3), 3);
const p = geo.getAttribute("position");
const rgb = new T.Color(),
  seam = new T.Color(0.006, 0.004, 0.009);
for (let i = 0; i < coat.count; i++) {
  rgb.setRGB(coat.getX(i), coat.getY(i), coat.getZ(i));
  const finish = coat.getW(i);
  if (finish > 0.1 && finish < 0.25) {
    const y = Math.abs(p.getY(i));
    const dx =
      Math.abs(
        T.MathUtils.euclideanModulo((p.getX(i) + 0.148) / 0.1675 + 0.5, 1) -
          0.5,
      ) * 0.1675;
    const shadow = T.MathUtils.smoothstep(dx + 0.735 * y, 0.035, 0.057);
    rgb
      .multiplyScalar(0.741 - 0.432 * shadow)
      .lerp(seam, T.MathUtils.smoothstep(y, 0.034, 0.068));
  }
  // The shader can push polished steel beyond white. glTF COLOR_0 is
  // bounded, so scale only these highlights and preserve their tint.
  const peak = Math.max(rgb.r, rgb.g, rgb.b);
  if (peak > 1) rgb.multiplyScalar(1 / peak);
  colors.setXYZ(i, rgb.r, rgb.g, rgb.b);
}
// Partition by finish so the fabric stays matte under the viewer's lights.
const finishes = [
  [finish.braid, "Indigo silk", 0.017, 0.865],
  [finish.ray, "Red rayskin", 0.04, 0.722],
  [finish.iron, "Blackened iron", 0.658, 0.379],
  [finish.silver, "Brushed silver", 0.775, 0.276],
  [finish.gold, "Gilt brass", 0.741, 0.253],
  [finish.steel, "Black steel", 0.714, 0.251],
];
const groups = new Map(finishes.map(([type]) => [Math.fround(type), []]));
for (let i = 0; i < geo.index.count; i += 3) {
  const a = geo.index.getX(i),
    b = geo.index.getX(i + 1),
    c = geo.index.getX(i + 2);
  const type = coat.getW(a);
  if (type !== coat.getW(b) || type !== coat.getW(c))
    throw Error("Ambiguous finish");
  groups.get(type).push(a, b, c);
}
geo.deleteAttribute("lacquer");
geo.setAttribute("color", colors);
geo.computeBoundingBox();
const metres = 0.88 / geo.boundingBox.getSize(new T.Vector3()).x;
geo.scale(metres, metres, metres);
// Give each finish an independent, tightly indexed mesh so that the
// six materials can also be edited independently after import.
const sword = new T.Group();
sword.name = mesh.name;
let vertices = 0;
for (const [type, name, metalness, roughness] of finishes) {
  const used = new Map();
  const faces = groups.get(Math.fround(type));
  const mapped = faces.map((index) => {
    if (!used.has(index)) used.set(index, used.size);
    return used.get(index);
  });
  vertices += used.size;
  const part = new T.BufferGeometry();
  for (const [key, source] of Object.entries(geo.attributes)) {
    const n = source.itemSize;
    const buffer = new Float32Array(n * used.size);
    for (const [old, current] of used) {
      for (let j = 0; j < n; j++)
        buffer[current * n + j] = source.array[old * n + j];
    }
    part.setAttribute(key, new T.BufferAttribute(buffer, n));
  }
  part.setIndex(mapped);
  const surface = new T.Mesh(
    part,
    new T.MeshStandardMaterial({
      name,
      vertexColors: true,
      metalness,
      roughness,
      side: T.DoubleSide,
    }),
  );
  surface.name = name.replaceAll(" ", "_");
  sword.add(surface);
}
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const animations = process.argv.includes("--swing")
  ? [await swing(sword.name, metres)]
  : [];
const data = await new GLTFExporter().parseAsync(sword, {
  binary: true,
  animations,
});
const gltf = await new GLTFLoader().parseAsync(data, "");
const result = gltf.scene.getObjectByName("Nichirin");
if (gltf.animations.length !== animations.length)
  throw Error("Lost motion track");
if (animations.length) checkSwing(gltf, result, animations[0]);
const box = new T.Box3().setFromObject(result);
let saved = 0,
  indices = 0,
  parts = 0;
result.traverse((node) => {
  if (!node.isMesh) return;
  if (
    !node.material.vertexColors ||
    node.geometry.attributes.position.count !==
      node.geometry.attributes.color.count
  )
    throw Error("Missing geometry or colours");
  if (!node.geometry.getAttribute("color").array.every((v) => v >= 0 && v <= 1))
    throw Error("Invalid glTF vertex colour");
  if (
    !node.geometry.getAttribute("uv") ||
    !node.geometry.getAttribute("normal") ||
    !node.geometry.index.count
  )
    throw Error("Incomplete surface");
  console.log(node.material.name, node.geometry.index.count / 3, "triangles");
  saved += node.geometry.attributes.position.count;
  parts++;
  indices += node.geometry.index.count;
});
if (
  parts !== finishes.length ||
  saved !== vertices ||
  indices !== geo.index.count ||
  Math.abs(box.getSize(new T.Vector3()).x - 0.88) > 1e-5
)
  throw Error("GLB failed round trip");
await writeFile(dest, new Uint8Array(data), { flag: "wx" });
console.log(dest, box.getSize(new T.Vector3()).toArray(), vertices, "vertices");
