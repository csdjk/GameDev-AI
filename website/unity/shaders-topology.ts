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

const attributeVersion = (attribute?: T.BufferAttribute | T.InterleavedBufferAttribute) =>
  attribute ? ("data" in attribute ? attribute.data.version : attribute.version) : -1;

const topologyChanged = 1, positionChanged = 2, uvChanged = 8;
const sourceChannels = [["position", positionChanged], ["normal", 4], ["uv", uvChanged], ["tangent", 16]] as const;

/** Observe buffer replacement as well as in-place edits, without per-frame allocation. */
function observeGeometry(g: T.BufferGeometry) {
  const channels = sourceChannels.map(([name, flag]) => {
    const attribute = g.getAttribute(name);
    return { name, flag, attribute, version: attributeVersion(attribute), count: attribute?.count ?? 0 };
  });
  let index = g.index, version = attributeVersion(index ?? undefined), count = index?.count ?? 0;
  return () => {
    let changed = 0;
    const nextIndex = g.index, nextVersion = attributeVersion(nextIndex ?? undefined);
    const nextCount = nextIndex?.count ?? 0;
    if (nextIndex !== index || nextVersion !== version || nextCount !== count) {
      changed |= topologyChanged;
      index = nextIndex; version = nextVersion; count = nextCount;
    }
    for (const channel of channels) {
      const next = g.getAttribute(channel.name), nextVersion = attributeVersion(next);
      const nextCount = next?.count ?? 0;
      if (next !== channel.attribute || nextVersion !== channel.version || nextCount !== channel.count) {
        changed |= channel.flag;
        if (channel.name === "position" && nextCount !== channel.count) changed |= topologyChanged;
        channel.attribute = next; channel.version = nextVersion; channel.count = nextCount;
      }
    }
    return changed;
  };
}

/** Build line primitives from triangle edges, never from consecutive triangle indices. */
function triangleEdges(g: T.BufferGeometry) {
  const geometry = new T.BufferGeometry();
  let sourceIndex = g.index, indexVersion = attributeVersion(g.index ?? undefined), indexCount = g.index?.count ?? 0;
  let sourcePosition = g.getAttribute("position"), positionVersion = attributeVersion(sourcePosition);
  let vertexCount = sourcePosition.count;
  let start = g.drawRange.start, count = g.drawRange.count;
  let disposed = false;
  const detachSharedAttributes = () => {
    // BufferGeometry.dispose releases the attributes it sees. These vertex
    // buffers belong to the source and can still be used by the other views.
    for (const name of Object.keys(geometry.attributes)) geometry.deleteAttribute(name);
  };
  const shareAttributes = () => {
    for (const name of Object.keys(geometry.attributes))
      if (!g.hasAttribute(name)) geometry.deleteAttribute(name);
    for (const [name, attribute] of Object.entries(g.attributes))
      if (geometry.getAttribute(name) !== attribute) geometry.setAttribute(name, attribute);
  };
  const buildEdges = () => {
    const edges: number[] = [], seen = new Set<string>();
    const end = Math.min(g.index?.count ?? g.getAttribute("position").count,
      g.drawRange.start + g.drawRange.count);
    for (let i = Math.max(0, g.drawRange.start); i + 2 < end; i += 3) {
      const triangle = [indexAt(g, i), indexAt(g, i + 1), indexAt(g, i + 2)];
      for (let corner = 0; corner < 3; corner++) {
        const a = triangle[corner], b = triangle[(corner + 1) % 3];
        if (a === b) continue;
        const key = Math.min(a, b) + ":" + Math.max(a, b);
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push(a, b);
      }
    }
    // Replacing topology must release the old, owned index buffer while
    // leaving the shared position/normal/UV buffers untouched.
    if (geometry.index) {
      detachSharedAttributes();
      geometry.dispose();
    }
    geometry.setIndex(edges);
    shareAttributes();
  };
  const refreshBounds = () => {
    // Animated subjects can supply an envelope covering the entire clip.
    if (g.boundingBox) geometry.boundingBox = (geometry.boundingBox ?? new T.Box3()).copy(g.boundingBox);
    else geometry.computeBoundingBox();
    if (g.boundingSphere) geometry.boundingSphere = (geometry.boundingSphere ?? new T.Sphere()).copy(g.boundingSphere);
    else geometry.computeBoundingSphere();
  };
  buildEdges();
  refreshBounds();
  return {
    geometry,
    update() {
      if (disposed) return;
      const nextPosition = g.getAttribute("position");
      const nextPositionVersion = attributeVersion(nextPosition);
      const nextIndexVersion = attributeVersion(g.index ?? undefined);
      if (g.index !== sourceIndex || nextIndexVersion !== indexVersion || (g.index?.count ?? 0) !== indexCount ||
          (!g.index && nextPosition.count !== vertexCount) ||
          g.drawRange.start !== start || g.drawRange.count !== count) {
        sourceIndex = g.index;
        indexVersion = nextIndexVersion;
        indexCount = g.index?.count ?? 0;
        start = g.drawRange.start;
        count = g.drawRange.count;
        buildEdges();
      }
      shareAttributes();
      if (nextPosition !== sourcePosition || nextPositionVersion !== positionVersion || nextPosition.count !== vertexCount) {
        sourcePosition = nextPosition;
        positionVersion = nextPositionVersion;
        vertexCount = nextPosition.count;
        refreshBounds();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      detachSharedAttributes();
      geometry.dispose();
    },
  };
}

function expanded(g: T.BufferGeometry, kind: string): {
  geometry: T.BufferGeometry;
  update?: (camera: T.Camera) => void;
  dispose?: () => void;
} {
  if (kind === "GeometryShader1") return { geometry: g };
  if (kind === "GeometryShader2") return triangleEdges(g);
  const fan = kind === "Geometry_hair" || kind === "GeometryShader4";
  const points = kind === "Geometry_particl";
  const verticesPerTriangle = points ? 1 : fan ? 4 : 3;
  const out = new T.BufferGeometry();
  const channels = [["position", 3], ["uv", 2], ["atlasFace", 3], ["atlasTip", 1], ["atlasRandom", 1]] as const;
  let positions: T.BufferAttribute, faces: T.BufferAttribute, tex: T.BufferAttribute,
    tips: T.BufferAttribute, seeds: T.BufferAttribute;
  let capacity = -1, disposed = false;
  const corners = [new T.Vector3(), new T.Vector3(), new T.Vector3()],
    uv = corners.map(() => new T.Vector3());
  const center = new T.Vector3(), middle = new T.Vector3(),
    normal = new T.Vector3(), edge = new T.Vector3();
  let cursor = 0, noise = 0, writeStatic = true;
  const append = (point: T.Vector3, texture: T.Vector3, isTip: number) => {
    positions.setXYZ(cursor, point.x, point.y, point.z);
    faces.setXYZ(cursor, normal.x, normal.y, normal.z);
    if (writeStatic) {
      tex.setXY(cursor, texture.x, texture.y);
      tips.setX(cursor, isTip);
      seeds.setX(cursor, noise);
    }
    cursor++;
  };
  const refresh = (staticChanged: boolean) => {
    const count = triangleCount(g) * verticesPerTriangle;
    if (count !== capacity) {
      // Only these generated streams are owned here; the source remains live.
      // Release the old GPU capacity before replacing the BufferAttributes.
      if (capacity >= 0) out.dispose();
      capacity = count;
      if (fan) {
        // Keep each face's normal and seed independent. Within the face all
        // three sides share the same corners and the same animated tip.
        const Index = count > 65535 ? Uint32Array : Uint16Array;
        const indices = new Index(count / 4 * 9);
        let dst = 0;
        for (let base = 0; base < count; base += 4) {
          for (let i = 0; i < 3; i++) {
            indices[dst++] = base + i;
            indices[dst++] = base + (i + 1) % 3;
            indices[dst++] = base + 3;
          }
        }
        out.setIndex(new T.BufferAttribute(indices, 1));
      }
      for (const [name, size] of channels)
        out.setAttribute(name, new T.BufferAttribute(new Float32Array(count * size), size)
          .setUsage(name === "position" || name === "atlasFace" ? T.DynamicDrawUsage : T.StaticDrawUsage));
      positions = out.getAttribute("position") as T.BufferAttribute;
      tex = out.getAttribute("uv") as T.BufferAttribute;
      faces = out.getAttribute("atlasFace") as T.BufferAttribute;
      tips = out.getAttribute("atlasTip") as T.BufferAttribute;
      seeds = out.getAttribute("atlasRandom") as T.BufferAttribute;
      staticChanged = true;
    }
    writeStatic = staticChanged;
    cursor = 0;
    for (let tri = 0; tri < triangleCount(g); tri++) {
      center.set(0, 0, 0);
      if (writeStatic) middle.set(0, 0, 0);
      for (let i = 0; i < 3; i++) {
        const index = indexAt(g, tri * 3 + i);
        read(g, "position", index, corners[i]);
        center.add(corners[i]);
        if (writeStatic) {
          read(g, "uv", index, uv[i]);
          middle.add(uv[i]);
        }
      }
      center.multiplyScalar(1 / 3);
      normal.subVectors(corners[1], corners[0])
        .cross(edge.subVectors(corners[2], corners[0])).normalize();
      if (writeStatic) {
        middle.multiplyScalar(1 / 3);
        // The export reverses triangle winding: Unity input[1] is our third vertex.
        const hash = Math.sin(12.9898 * uv[2].x + 78.233 * uv[2].y) * 43758.5453;
        noise = hash - Math.floor(hash);
      }
      if (points) append(center, middle, 1);
      else {
        for (let i = 0; i < 3; i++) append(corners[i], uv[i], 0);
        if (fan) append(center, middle, 1);
      }
    }
    positions.needsUpdate = true;
    faces.needsUpdate = true;
    if (writeStatic) {
      tex.needsUpdate = true;
      tips.needsUpdate = true;
      seeds.needsUpdate = true;
    }
    out.computeBoundingBox();
    out.computeBoundingSphere();
  };
  refresh(true);
  const changes = observeGeometry(g);
  return {
    geometry: out,
    update() {
      if (disposed) return;
      const changed = changes();
      if (changed) refresh(Boolean(changed & (topologyChanged | uvChanged)));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      out.dispose();
    },
  };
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
  reuse?: Uint8Array,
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
  const result = reuse?.length === base ? reuse : new Uint8Array(base);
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
function subdivide(g: T.BufferGeometry, n: Uint8Array, existing?: T.BufferGeometry) {
  if (n.every((i) => i === 1)) return g;
  const out = existing ?? new T.BufferGeometry();
  const count = n.reduce((sum, v) => sum + v * v, 0) * 3;
  const names = sourceChannels.map(([key]) => key).filter(key => g.hasAttribute(key));
  const needsStorage = names.length !== Object.keys(out.attributes).length ||
    names.some(key => out.getAttribute(key)?.count !== count ||
      out.getAttribute(key)?.itemSize !== g.getAttribute(key).itemSize);
  if (needsStorage) {
    if (existing) out.dispose();
    for (const name of Object.keys(out.attributes)) out.deleteAttribute(name);
    for (const name of names) {
      const size = g.getAttribute(name).itemSize;
      out.setAttribute(name, new T.BufferAttribute(new Float32Array(count * size), size).setUsage(T.DynamicDrawUsage));
    }
  }
  const channels = names.map(key => ({
    attr: g.getAttribute(key), output: out.getAttribute(key) as T.BufferAttribute,
    data: (out.getAttribute(key) as T.BufferAttribute).array,
  }));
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
  for (const { output } of channels) output.needsUpdate = true;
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
  const expandedGeometry = tess ? undefined : expanded(g, kind);
  const geometry = expandedGeometry?.geometry ?? g;
  const node =
    kind === "GeometryShader1" || kind === "Geometry_particl"
      ? new T.Points(geometry, material)
      : kind === "GeometryShader2"
        ? new T.LineSegments(geometry, material)
        : new T.Mesh(geometry, material);
  node.frustumCulled = false;
  let prior: Uint8Array | undefined, candidate: Uint8Array | undefined;
  let lastFactor = "", lastEye = new T.Vector3(Infinity, Infinity, Infinity);
  const eye = new T.Vector3(), lastWorld = new T.Matrix4(), changes = observeGeometry(g);
  let disposed = false;
  const update = (camera: T.Camera) => {
    if (disposed) return;
    const changed = changes();
    const key =
      String(material.uniforms._TessellationFactors?.value) + ":" +
      String(material.uniforms._DistanceRange?.value);
    const distanceBased = kind === "DistanceBasedTessell";
    if (distanceBased) camera.getWorldPosition(eye);
    const levelsChanged = !prior || key !== lastFactor || Boolean(changed & topologyChanged) ||
      distanceBased && (Boolean(changed & positionChanged) ||
        eye.distanceToSquared(lastEye) >= .001 || !node.matrixWorld.equals(lastWorld));
    if (!changed && !levelsChanged) return;
    let differentLevels = !prior;
    if (levelsChanged) {
      candidate = subdivisions(g, material, node, camera, kind, candidate);
      differentLevels = prior?.length !== candidate.length || candidate.some((value, index) => value !== prior![index]);
      if (differentLevels) [prior, candidate] = [candidate, prior];
      lastFactor = key;
      lastEye.copy(eye);
      lastWorld.copy(node.matrixWorld);
    }
    if (!changed && !differentLevels) return;
    // Animation and UV replacement update existing generated arrays even when
    // subdivision factors are unchanged. Stable source frames do no work.
    const owned = node.geometry !== g ? node.geometry : undefined;
    const next = subdivide(g, prior!, owned);
    if (owned && next !== owned) owned.dispose();
    node.geometry = next;
  };

  return {
    node,
    update: tess ? update : expandedGeometry?.update,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (expandedGeometry?.dispose) expandedGeometry.dispose();
      else if (node.geometry !== g) node.geometry.dispose();
    },
  };
}
