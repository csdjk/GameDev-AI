import * as T from "three";

/**
 * Stable surface samples for an animated triangle mesh. Triangle membership and
 * barycentric weights are chosen once from the reference pose; only positions
 * and interpolated normals change during playback.
 */
export function createGeometrySurfacePoints(source: T.BufferGeometry, budget = 7600, distribution: "per-face" | "area" = "per-face") {
  const reference = source.getAttribute("position");
  if (!reference || reference.itemSize < 3) throw new Error("Surface sampling needs 3D positions.");
  if (!Number.isFinite(budget) || budget < 1) throw new Error("Surface point budget must be positive.");
  const triangles = Math.floor((source.index?.count ?? reference.count) / 3);
  const minimum = distribution === "per-face" ? 1 : 0;
  const total = triangles ? Math.max(minimum * triangles, Math.round(budget)) : 0;
  const vertices = new Uint32Array(triangles * 3);
  const areas = new Float64Array(triangles);
  const counts = new Uint32Array(triangles);
  const starts = new Uint32Array(triangles + 1);
  const weights = new Float32Array(total * 3);
  let areaSum = 0, highestVertex = -1;
  for (let face = 0; face < triangles; face++) {
    for (let corner = 0; corner < 3; corner++) {
      const index = source.index?.getX(face * 3 + corner) ?? face * 3 + corner;
      if (!Number.isInteger(index) || index < 0 || index >= reference.count)
        throw new Error("Surface triangle index is outside its vertex buffer.");
      vertices[face * 3 + corner] = index;
      highestVertex = Math.max(highestVertex, index);
    }
    const a = vertices[face * 3], b = vertices[face * 3 + 1], c = vertices[face * 3 + 2];
    const abx = reference.getX(b) - reference.getX(a), aby = reference.getY(b) - reference.getY(a),
      abz = reference.getZ(b) - reference.getZ(a);
    const acx = reference.getX(c) - reference.getX(a), acy = reference.getY(c) - reference.getY(a),
      acz = reference.getZ(c) - reference.getZ(a);
    const area = .5 * Math.hypot(aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx);
    if (!Number.isFinite(area)) throw new Error("Surface sampling needs finite triangle positions.");
    areas[face] = area;
    areaSum += area;
  }
  if (distribution === "area") {
    // Round cumulative area, so even a patch of hundreds of sub-pixel faces
    // gets its fair share without spending the budget on every seam.
    let area = 0;
    for (let face = 0; face < triangles; face++) {
      area += areas[face];
      starts[face + 1] = Math.round(total * (areaSum > 0 ? area / areaSum : (face + 1) / triangles));
      counts[face] = starts[face + 1] - starts[face];
    }
  } else {
    // Preserve one sample per face and the original layout in the topology comparison.
    const remaining = total - triangles;
    const remainders: { face: number; fraction: number }[] = [];
    let assigned = triangles;
    for (let face = 0; face < triangles; face++) {
      const quota = remaining * (areaSum > 0 ? areas[face] / areaSum : 1 / triangles);
      const whole = Math.floor(quota);
      counts[face] = 1 + whole;
      assigned += whole;
      remainders.push({ face, fraction: quota - whole });
    }
    remainders.sort((a, b) => b.fraction - a.fraction || a.face - b.face);
    for (let i = 0; assigned < total; i++, assigned++) counts[remainders[i % triangles].face]++;
  }

  const radicalInverse = (value: number) => {
    let result = 0, factor = .5;
    while (value > 0) {
      result += (value & 1) * factor;
      factor *= .5;
      value >>>= 1;
    }
    return result;
  };
  for (let face = 0; face < triangles; face++) {
    starts[face + 1] = starts[face] + counts[face];
    const rotation = ((Math.imul(face + 1, 0x9e3779b1) >>> 0) + .5) / 4294967296;
    for (let sample = 0; sample < counts[face]; sample++) {
      const offset = (starts[face] + sample) * 3;
      if (counts[face] === 1) {
        weights[offset] = weights[offset + 1] = weights[offset + 2] = 1 / 3;
      } else {
        // A rotated Hammersley set is uniform in triangle area after the
        // square-root map. It has no random per-frame state or boundary clumps.
        const root = Math.sqrt((sample + .5) / counts[face]);
        const v = (radicalInverse(sample) + rotation) % 1;
        weights[offset] = 1 - root;
        weights[offset + 1] = root * (1 - v);
        weights[offset + 2] = root * v;
      }
    }
  }

  const positions = new T.BufferAttribute(new Float32Array(total * 3), 3).setUsage(T.DynamicDrawUsage);
  const normals = new T.BufferAttribute(new Float32Array(total * 3), 3).setUsage(T.DynamicDrawUsage);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("normal", normals);
  geometry.boundingBox = new T.Box3();
  geometry.boundingSphere = new T.Sphere();
  const outPosition = positions.array, outNormal = normals.array;
  const faceNormal = new T.Vector3(), edge = new T.Vector3();
  let disposed = false;
  function update() {
    if (disposed) return;
    const position = source.getAttribute("position"), normal = source.getAttribute("normal");
    if (!position || position.itemSize < 3 || position.count <= highestVertex)
      throw new Error("The sampled triangle topology no longer matches its position buffer.");
    const hasNormals = !!normal && normal.itemSize >= 3 && normal.count > highestVertex;
    for (let face = 0; face < triangles; face++) {
      if (!counts[face]) continue;
      const a = vertices[face * 3], b = vertices[face * 3 + 1], c = vertices[face * 3 + 2];
      const ax = position.getX(a), ay = position.getY(a), az = position.getZ(a);
      const bx = position.getX(b), by = position.getY(b), bz = position.getZ(b);
      const cx = position.getX(c), cy = position.getY(c), cz = position.getZ(c);
      let faceNormalReady = false;
      const nax = hasNormals ? normal.getX(a) : 0, nay = hasNormals ? normal.getY(a) : 0, naz = hasNormals ? normal.getZ(a) : 0;
      const nbx = hasNormals ? normal.getX(b) : 0, nby = hasNormals ? normal.getY(b) : 0, nbz = hasNormals ? normal.getZ(b) : 0;
      const ncx = hasNormals ? normal.getX(c) : 0, ncy = hasNormals ? normal.getY(c) : 0, ncz = hasNormals ? normal.getZ(c) : 0;
      for (let sample = starts[face]; sample < starts[face + 1]; sample++) {
        const offset = sample * 3, wa = weights[offset], wb = weights[offset + 1], wc = weights[offset + 2];
        outPosition[offset] = ax * wa + bx * wb + cx * wc;
        outPosition[offset + 1] = ay * wa + by * wb + cy * wc;
        outPosition[offset + 2] = az * wa + bz * wb + cz * wc;
        let nx = nax * wa + nbx * wb + ncx * wc;
        let ny = nay * wa + nby * wb + ncy * wc;
        let nz = naz * wa + nbz * wb + ncz * wc;
        const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (length > 1e-12) { nx /= length; ny /= length; nz /= length; }
        else {
          // A geometric normal is only needed for missing or cancelling vertex normals.
          if (!faceNormalReady) {
            faceNormal.set(bx - ax, by - ay, bz - az).cross(edge.set(cx - ax, cy - ay, cz - az));
            if (faceNormal.lengthSq() > 1e-24) faceNormal.normalize();
            else faceNormal.set(0, 1, 0);
            faceNormalReady = true;
          }
          nx = faceNormal.x; ny = faceNormal.y; nz = faceNormal.z;
        }
        outNormal[offset] = nx;
        outNormal[offset + 1] = ny;
        outNormal[offset + 2] = nz;
      }
    }
    positions.needsUpdate = normals.needsUpdate = true;
    // Respect a source envelope spanning the whole animation when it exists.
    if (source.boundingBox) geometry.boundingBox!.copy(source.boundingBox);
    else geometry.computeBoundingBox();
    if (source.boundingSphere) geometry.boundingSphere!.copy(source.boundingSphere);
    else geometry.boundingBox!.getBoundingSphere(geometry.boundingSphere!);
  }
  update();
  return {
    geometry,
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      geometry.dispose();
    },
  };
}
