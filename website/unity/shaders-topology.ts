import * as T from "three";

const indexAt = (g: T.BufferGeometry, i: number) => g.index?.getX(i) ?? i;
const triangleCount = (g: T.BufferGeometry) =>
  Math.floor((g.index?.count ?? g.getAttribute("position").count) / 3);
const read = (
  g: T.BufferGeometry,
  attribute: string,
  i: number,
  out: T.Vector3,
) => {
  const a = g.getAttribute(attribute);
  return a
    ? out.set(
        a.getX(i),
        a.itemSize > 1 ? a.getY(i) : 0,
        a.itemSize > 2 ? a.getZ(i) : 0,
      )
    : out.set(0, 0, 0);
};

function expanded(g: T.BufferGeometry, kind: string) {
  if (kind === "GeometryShader1" || kind === "GeometryShader2") return g;
  const hair = kind === "Geometry_hair",
    pyramid = kind === "GeometryShader4",
    points = kind === "Geometry_particl";
  const p: number[] = [],
    tex: number[] = [],
    face: number[] = [],
    tip: number[] = [],
    random: number[] = [];
  const corners = [new T.Vector3(), new T.Vector3(), new T.Vector3()],
    uv = corners.map(() => new T.Vector3());
  const center = new T.Vector3(),
    middle = new T.Vector3(),
    normal = new T.Vector3(),
    edge = new T.Vector3();
  let noise = 0;
  const append = (v: T.Vector3, t: T.Vector3, isTip: number) => {
    p.push(v.x, v.y, v.z);
    tex.push(t.x, t.y);
    face.push(normal.x, normal.y, normal.z);
    tip.push(isTip);
    random.push(noise);
  };
  for (let tri = 0; tri < triangleCount(g); tri++) {
    center.set(0, 0, 0);
    middle.set(0, 0, 0);
    for (let i = 0; i < 3; i++) {
      const j = indexAt(g, tri * 3 + i);
      read(g, "position", j, corners[i]);
      read(g, "uv", j, uv[i]);
      center.add(corners[i]);
      middle.add(uv[i]);
    }
    center.multiplyScalar(1 / 3);
    middle.multiplyScalar(1 / 3);
    normal
      .subVectors(corners[1], corners[0])
      .cross(edge.subVectors(corners[2], corners[0]))
      .normalize();
    // The export reverses triangle winding. Unity's input[1] is our third vertex.
    const hash = Math.sin(12.9898 * uv[2].x + 78.233 * uv[2].y) * 43758.5453;
    noise = hash - Math.floor(hash);
    if (points) {
      append(center, middle, 1);
      continue;
    }
    for (let i = 0; i < 3; i++) {
      append(corners[i], uv[i], 0);
      if (hair || pyramid) {
        const j = (i + 1) % 3;
        append(corners[j], uv[j], 0);
        append(center, middle, 1);
      }
    }
  }
  const out = new T.BufferGeometry();
  for (const [key, arr, n] of [
    ["position", p, 3],
    ["uv", tex, 2],
    ["atlasFace", face, 3],
    ["atlasTip", tip, 1],
    ["atlasRandom", random, 1],
  ] as const) {
    out.setAttribute(key, new T.Float32BufferAttribute(arr, n));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

const tessellated = new Set([
  "DistanceBasedTessell",
  "TessellDemo1",
  "FloorShader",
  "SnowGround",
]);
function subdivisions(
  g: T.BufferGeometry,
  mat: T.ShaderMaterial,
  mesh: T.Object3D,
  camera: T.Camera,
  kind: string,
) {
  const factors = mat.uniforms._TessellationFactors?.value ?? 1;
  const desired =
    typeof factors === "number"
      ? factors
      : Math.max(...(factors as Float32Array));
  const base = triangleCount(g);
  // Keep the browser responsive on large source meshes. Limits apply only to subdivision.
  const limit = Math.max(
    1,
    Math.min(64, Math.floor(Math.sqrt(240000 / Math.max(1, base)))),
  );
  const result = new Uint8Array(base);
  const range = mat.uniforms._DistanceRange?.value;
  const p = new T.Vector3(),
    eye = camera.getWorldPosition(new T.Vector3());
  for (let i = 0; i < base; i++) {
    let count = desired;
    if (kind === "DistanceBasedTessell" && range) {
      // The original calls UnityDistanceBasedTess(v[0],v[0],v[0],...).
      read(g, "position", indexAt(g, i * 3), p).applyMatrix4(mesh.matrixWorld);
      const fraction =
        1 -
        (p.distanceTo(eye) - range[0]) / Math.max(1e-5, range[1] - range[0]);
      count = Math.max(0.01, Math.min(1, fraction)) * desired;
    }
    count = Math.max(1, Math.ceil(count));
    if (kind === "SnowGround" && count % 2) count++;
    if (kind === "FloorShader" && count % 2 === 0) count++;
    result[i] = Math.min(count, limit);
  }
  return result;
}
function subdivide(g: T.BufferGeometry, n: Uint8Array) {
  if (n.every((i) => i === 1)) return g;
  const out = new T.BufferGeometry();
  const triangles = n.reduce((sum, v) => sum + v * v, 0);
  const channels = ["position", "normal", "uv"]
    .filter((key) => g.hasAttribute(key))
    .map((key) => {
      const attr = g.getAttribute(key),
        data = new Float32Array(triangles * 3 * attr.itemSize);
      out.setAttribute(key, new T.BufferAttribute(data, attr.itemSize));
      return { attr, data };
    });
  let offset = 0;
  for (let t = 0; t < n.length; t++) {
    const a = indexAt(g, t * 3),
      b = indexAt(g, t * 3 + 1),
      c = indexAt(g, t * 3 + 2),
      segments = n[t];
    const add = (i: number, j: number) => {
      const u = i / segments,
        v = j / segments,
        w = 1 - u - v;
      for (const { attr, data } of channels) {
        for (let k = 0; k < attr.itemSize; k++)
          data[offset * attr.itemSize + k] =
            w * attr.getComponent(a, k) +
            u * attr.getComponent(b, k) +
            v * attr.getComponent(c, k);
      }
      offset++;
    };
    for (let i = 0; i < segments; i++)
      for (let j = 0; j < segments - i; j++) {
        add(i, j);
        add(i + 1, j);
        add(i, j + 1);
        if (j + 1 < segments - i) {
          add(i + 1, j);
          add(i + 1, j + 1);
          add(i, j + 1);
        }
      }
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function topologyObject(
  g: T.BufferGeometry,
  material: T.ShaderMaterial,
  kind: string,
) {
  const tess = tessellated.has(kind);
  const geometry = tess ? g : expanded(g, kind);
  const node =
    kind === "GeometryShader1" || kind === "Geometry_particl"
      ? new T.Points(geometry, material)
      : kind === "GeometryShader2"
        ? new T.LineSegments(geometry, material)
        : new T.Mesh(geometry, material);
  node.frustumCulled = false;
  let prior: Uint8Array | undefined;
  let lastFactor = "",
    lastEye = new T.Vector3(Infinity, Infinity, Infinity);
  const eye = new T.Vector3();
  const update = (camera: T.Camera) => {
    const key =
      String(material.uniforms._TessellationFactors?.value) +
      ":" +
      String(material.uniforms._DistanceRange?.value);
    camera.getWorldPosition(eye);
    if (
      key === lastFactor &&
      (kind !== "DistanceBasedTessell" ||
        eye.distanceToSquared(lastEye) < 0.001)
    )
      return;
    lastFactor = key;
    lastEye.copy(eye);
    const next = subdivisions(g, material, node, camera, kind);
    if (prior?.length === next.length && next.every((x, i) => x === prior![i]))
      return;
    prior = next;
    if (node.geometry !== g) node.geometry.dispose();
    node.geometry = subdivide(g, next);
  };
  return {
    node,
    update: tess ? update : undefined,
    dispose: () => {
      if (node.geometry !== g) node.geometry.dispose();
    },
  };
}
