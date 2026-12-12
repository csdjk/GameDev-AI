import * as T from "three";
import { finishGeometry } from "./preview-model";

const maxBytes = 64 * 1024 * 1024;
const maxVertices = 300_000;
const maxIndices = 1_500_000;
const attributes = [["position", 3], ["normal", 3], ["uv", 2], ["tangent", 4], ["color", 4]] as const;
const magic = 0x314d4447; // GDM1, little endian
const modelExtension = /\.(glb|gltf|fbx|obj)$/i;
const blankImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0ioAAAAASUVORK5CYII=";

function checkCounts(vertices: number, indices: number) {
  if (!Number.isInteger(vertices) || !Number.isInteger(indices) || vertices < 3 ||
      vertices > maxVertices || indices < 3 || indices > maxIndices || indices % 3)
    throw Error("Model must contain 3–300,000 vertices and at most 500,000 triangles.");
}

// Imported materials are not used. Removing them before GLTF parsing avoids
// decoding unrelated textures and prevents material URI network requests.
function geometryOnlyGltf(document: any) {
  for (const mesh of document.meshes ?? []) for (const primitive of mesh.primitives ?? []) {
    delete primitive.material;
    if (primitive.extensions) delete primitive.extensions.KHR_materials_variants;
  }
  const keep = (name: string) => !/^(?:KHR_materials_|KHR_texture_|EXT_texture_|MSFT_texture_|EXT_lights_|KHR_lights_)/.test(name);
  for (const name of ["extensionsUsed", "extensionsRequired"])
    if (Array.isArray(document[name])) document[name] = document[name].filter(keep);
  for (const name of ["materials", "textures", "images", "samplers", "animations", "cameras"]) delete document[name];
  for (const node of document.nodes ?? []) {
    delete node.camera;
    if (node.extensions) delete node.extensions.KHR_lights_punctual;
  }
  return document;
}

function stripGlbMaterials(source: ArrayBuffer) {
  const view = new DataView(source);
  if (source.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 ||
      view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== source.byteLength)
    throw Error("Invalid GLB 2.0 model.");
  const size = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || size > source.byteLength - 20)
    throw Error("Invalid GLB JSON chunk.");
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(source, 20, size)).trim());
  const raw = new TextEncoder().encode(JSON.stringify(geometryOnlyGltf(json)));
  const padded = (raw.byteLength + 3) & ~3;
  const result = new Uint8Array(20 + padded + source.byteLength - 20 - size);
  result.set(new Uint8Array(source, 0, 20));
  const header = new DataView(result.buffer);
  header.setUint32(8, result.length, true);
  header.setUint32(12, padded, true);
  result.fill(32, 20, 20 + padded);
  result.set(raw, 20);
  result.set(new Uint8Array(source, 20 + size), 20 + padded);
  return result.buffer;
}

function disposeImported(root: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), maps = new Set<T.Texture>();
  root.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    geometries.add(node.geometry);
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(mat);
      for (const value of Object.values(mat)) if (value instanceof T.Texture) maps.add(value);
    }
    if (node instanceof T.SkinnedMesh) node.skeleton.dispose();
  });
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); maps.forEach(t => t.dispose());
}

/** Bake mesh transforms and rest poses to one surface, preserving UV0 and color.
 * Use the same geometry for every comparison/pass; no source textures or scripts.
 */
export function flattenLocalModel(root: T.Object3D) {
  root.updateMatrixWorld(true);
  const parts: { mesh: T.Mesh; matrix: T.Matrix4; count: number; triangles: number }[] = [];
  let count = 0, indexCount = 0;
  root.traverseVisible(node => {
    if (!(node instanceof T.Mesh)) return;
    const geo = node.geometry, p = geo.getAttribute("position");
    if (!p || p.itemSize < 3 || !p.count) return;
    if (node instanceof T.SkinnedMesh) node.skeleton.update();
    const n = geo.index?.count ?? p.count;
    if (n < 3 || n % 3) throw Error("Non-triangular mesh.");
    const instances = node instanceof T.InstancedMesh ? node.count : 1;
    if (count + p.count * instances > maxVertices || indexCount + n * instances > maxIndices)
      throw Error("Model exceeds the preview geometry limit.");
    for (let i = 0; i < instances; i++) {
      const matrix = node.matrixWorld.clone();
      if (node instanceof T.InstancedMesh) { const transform = new T.Matrix4(); node.getMatrixAt(i, transform); matrix.multiply(transform); }
      parts.push({ mesh: node, matrix, count: p.count, triangles: n });
      count += p.count; indexCount += n;
    }
  });
  checkCounts(count, indexCount);
  const g = new T.BufferGeometry();
  const positions = new T.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new T.Float32BufferAttribute(new Float32Array(count * 2), 2);
  const colors = new T.Float32BufferAttribute(new Float32Array(count * 4).fill(1), 4);
  const normals = new T.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const hasNormal = new Uint8Array(count), hasUV = new Uint8Array(count);
  const indices = new Uint32Array(indexCount);
  const point = new T.Vector3(), normal = new T.Vector3();
  let offset = 0, corner = 0;
  for (const { mesh, matrix, count: vertices, triangles } of parts) {
    const src = mesh.geometry, srcUV = src.getAttribute("uv"), srcColor = src.getAttribute("color"), srcNormal = src.getAttribute("normal");
    const normalMatrix = new T.Matrix3().getNormalMatrix(matrix);
    const flipped = matrix.determinant() < 0;
    for (let i = 0; i < vertices; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(matrix);
      if (![point.x, point.y, point.z].every(Number.isFinite)) throw Error("Model contains non-finite positions.");
      positions.setXYZ(offset + i, point.x, point.y, point.z);
      if (srcUV && Number.isFinite(srcUV.getX(i)) && Number.isFinite(srcUV.getY(i))) {
        uv.setXY(offset + i, srcUV.getX(i), srcUV.getY(i)); hasUV[offset + i] = 1;
      }
      if (srcColor) {
        const a = srcColor.itemSize >= 4 ? srcColor.getW(i) : 1;
        const rgba = [srcColor.getX(i), srcColor.getY(i), srcColor.getZ(i), a];
        if (rgba.every(Number.isFinite)) colors.setXYZW(offset + i, rgba[0], rgba[1], rgba[2], rgba[3]);
      }
      if (srcNormal && !(mesh instanceof T.SkinnedMesh) && !mesh.morphTargetInfluences?.some(Boolean)) {
        normal.fromBufferAttribute(srcNormal, i).applyNormalMatrix(normalMatrix);
        if (Number.isFinite(normal.lengthSq()) && normal.lengthSq() > 1e-12) {
          normals.setXYZ(offset + i, normal.x, normal.y, normal.z); hasNormal[offset + i] = 1;
        }
      }
    }
    for (let i = 0; i < triangles; i += 3) {
      const a = src.index?.getX(i) ?? i, b = src.index?.getX(i + 1) ?? i + 1, c = src.index?.getX(i + 2) ?? i + 2;
      if (![a,b,c].every(v => Number.isInteger(v) && v >= 0 && v < vertices)) throw Error("Invalid model index.");
      indices[corner++] = offset + a; indices[corner++] = offset + (flipped ? c : b); indices[corner++] = offset + (flipped ? b : c);
    }
    offset += vertices;
  }
  g.setAttribute("position", positions); g.setAttribute("uv", uv); g.setAttribute("color", colors);
  g.setIndex(new T.BufferAttribute(indices, 1));
  g.computeBoundingBox();
  const box = g.boundingBox!, size = box.getSize(new T.Vector3()), center = box.getCenter(new T.Vector3());
  const extent = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(extent) || extent <= 0) throw Error("Model has no visible extent.");
  const axes = [0, 1, 2].sort((a,b) => size.getComponent(b) - size.getComponent(a));
  const pivot = new T.Vector3(center.x, box.min.y, center.z);
  for (let i = 0; i < count; i++) {
    point.fromBufferAttribute(positions, i);
    if (!hasUV[i]) uv.setXY(i, (point.getComponent(axes[0]) - box.min.getComponent(axes[0])) / extent,
      (point.getComponent(axes[1]) - box.min.getComponent(axes[1])) / extent);
    point.sub(pivot).multiplyScalar(2.4 / extent);
    positions.setXYZ(i, point.x, point.y, point.z);
  }
  g.computeVertexNormals();
  const computed = g.getAttribute("normal");
  for (let i = 0; i < count; i++) if (hasNormal[i]) computed.setXYZ(i, normals.getX(i), normals.getY(i), normals.getZ(i));
  finishGeometry(g);
  return g;
}

export async function loadLocalPreviewModel(files: File[]) {
  const roots = files.filter(file => modelExtension.test(file.name));
  if (roots.length !== 1) throw Error("Select exactly one GLB, GLTF, FBX or OBJ model (and any GLTF .bin files).");
  if (files.reduce((sum, file) => sum + file.size, 0) > maxBytes) throw Error("Model files must be at most 64 MB.");
  const file = roots[0], ext = file.name.split(".").pop()!.toLowerCase();
  const manager = new T.LoadingManager();
  const urls = new Map<string, string>(), allocated: string[] = [];
  for (const side of files) {
    if (side === file) continue;
    const url = URL.createObjectURL(side); allocated.push(url);
    const path = (side.webkitRelativePath || side.name).replaceAll("\\", "/");
    if (!urls.has(path)) urls.set(path, url);
    if (path !== side.name && !urls.has(side.name)) urls.set(side.name, url);
  }
  // The import never contacts an external host. Sidecar buffers must have been
  // explicitly selected; FBX material image requests get a local placeholder.
  manager.setURLModifier(uri => {
    if (uri.startsWith("data:") || uri.startsWith("blob:")) return uri;
    if (ext === "fbx") return blankImage;
    const path = decodeURIComponent(uri).replaceAll("\\", "/").replace(/^\.\//, "");
    const url = urls.get(path) ?? urls.get(path.split("/").pop()!);
    if (!url) throw Error("Missing selected GLTF buffer: " + path.split("/").pop());
    return url;
  });
  let root: T.Object3D | undefined;
  try {
    if (ext === "obj") {
      const { OBJLoader } = await import("three/addons/loaders/OBJLoader.js");
      root = new OBJLoader(manager).parse(await file.text());
    } else if (ext === "fbx") {
      const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
      root = new FBXLoader(manager).parse(await file.arrayBuffer(), "");
    } else {
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
      const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
      const payload = ext === "glb" ? stripGlbMaterials(await file.arrayBuffer())
        : JSON.stringify(geometryOnlyGltf(JSON.parse(await file.text())));
      root = (await loader.parseAsync(payload, "")).scene;
    }
    return flattenLocalModel(root);
  } finally {
    if (root) disposeImported(root);
    for (const url of allocated) URL.revokeObjectURL(url);
  }
}

// Stable, compact geometry snapshot instead of the source model's materials,
// paths or sidecars. Same vertices on the original preview and replay.
export function encodeLocalGeometry(g: T.BufferGeometry) {
  const vertices = g.getAttribute("position").count, index = g.index!;
  checkCounts(vertices, index.count);
  const bytes = new ArrayBuffer(16 + vertices * 16 * 4 + index.count * 4);
  const header = new DataView(bytes);
  header.setUint32(0, magic, true); header.setUint32(4, vertices, true); header.setUint32(8, index.count, true);
  let offset = 16;
  for (const [name, size] of attributes) {
    const src = g.getAttribute(name);
    if (!src || src.count !== vertices || src.itemSize !== size) throw Error("Missing preview attribute.");
    const dest = new Float32Array(bytes, offset, vertices * size);
    for (let i = 0; i < vertices; i++) for (let j = 0; j < size; j++) dest[i * size + j] = src.getComponent(i, j);
    offset += dest.byteLength;
  }
  const dest = new Uint32Array(bytes, offset, index.count);
  for (let i = 0; i < dest.length; i++) dest[i] = index.getX(i);
  return new Blob([bytes], { type: "application/octet-stream" });
}
export function decodeLocalGeometry(bytes: ArrayBuffer) {
  if (bytes.byteLength < 16) throw Error("Invalid local geometry.");
  const header = new DataView(bytes), vertices = header.getUint32(4,true), indices = header.getUint32(8,true);
  checkCounts(vertices, indices);
  if (header.getUint32(0,true) !== magic || bytes.byteLength !== 16 + vertices * 16 * 4 + indices * 4)
    throw Error("Invalid local geometry.");
  const g = new T.BufferGeometry();
  let offset = 16;
  for (const [name,size] of attributes) {
    const values = new Float32Array(bytes, offset, vertices * size);
    if (!values.every(Number.isFinite)) throw Error("Invalid local geometry attributes.");
    g.setAttribute(name,new T.BufferAttribute(values, size)); offset += values.byteLength;
  }
  const values = new Uint32Array(bytes,offset,indices);
  if (!values.every(value => value < vertices)) throw Error("Invalid local geometry indices.");
  g.setIndex(new T.BufferAttribute(values,1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  if (!Number.isFinite(g.boundingSphere!.radius) || g.boundingSphere!.radius <= 0) throw Error("Invalid local geometry bounds.");
  return g;
}
