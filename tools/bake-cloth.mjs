// node tools/bake-cloth.mjs <Cloth.FBX>
import { readFileSync, writeFileSync } from "node:fs";
import { Vector3 } from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

const buffer = readFileSync(process.argv[2]);
const scene = new FBXLoader().parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length), "");
scene.updateMatrixWorld();
const mesh = scene.getObjectByName("pPlane4");
if (!mesh?.isMesh) throw Error("Missing cloth surface");
const geometry = mergeVertices(mesh.geometry.applyMatrix4(mesh.matrixWorld), 1e-6);
const { position, normal, uv } = geometry.attributes;
const indices = geometry.index.array;
if (position.count !== 6561 || indices.length !== 38400) throw Error("Unexpected cloth topology");
geometry.computeBoundingBox();
const bounds = geometry.boundingBox;
const center = bounds.getCenter(new Vector3());
const scale = 2.4 / bounds.getSize(new Vector3()).x;
geometry.translate(-center.x, -bounds.min.y, -center.z).scale(scale, scale, scale);

// Approximate diffuse occlusion by each nearby triangle's projected solid
// angle. The swatch is fixed, so this only runs when baking the source asset.
const point = i => new Vector3().fromBufferAttribute(position, i);
const patches = [];
for (let k = 0; k < indices.length; k += 3) {
  const a = point(indices[k]), b = point(indices[k+1]), c = point(indices[k+2]);
  const centroid = a.clone().add(b).add(c).multiplyScalar(1/3);
  const areaNormal = b.sub(a).cross(c.sub(a)).multiplyScalar(.5 / Math.PI);
  patches.push({ centroid, areaNormal });
}
const occlusion = Buffer.alloc(position.count);
const n = new Vector3(), d = new Vector3();
for (let i = 0; i < position.count; i++) {
  const p = point(i);
  n.fromBufferAttribute(normal, i);
  let sum = 0;
  for (const patch of patches) {
    d.subVectors(patch.centroid, p);
    const r2 = d.lengthSq(), facing = n.dot(d);
    if (r2 > .49 || facing <= 0) continue;
    sum += facing * Math.abs(d.dot(patch.areaNormal)) * (1-r2/.49) / (r2+.00015)**2;
  }
  occlusion[i] = Math.round(255 * (1 - Math.exp(-1.65*sum)));
}

const packed = Buffer.alloc(position.count*16 + indices.length*2);
let offset = 0;
for (const attribute of [position, normal, uv]) {
  for (const v of attribute.array) offset = packed.writeInt16LE(Math.round(v*25000), offset);
}
for (const i of indices) offset = packed.writeUInt16LE(i, offset);
writeFileSync(new URL("../website/catalog/assets/cloth-drape.bin", import.meta.url), Buffer.concat([packed, occlusion]));
