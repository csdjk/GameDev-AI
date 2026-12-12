import * as T from "three";

type Surface = T.Mesh | T.Points | T.Line;

function eachSurface(objects: readonly T.Object3D[], visit: (surface: Surface) => void) {
  for (const root of objects) {
    root.updateWorldMatrix(true, true);
    root.traverseVisible(object => {
      if (!(object instanceof T.Mesh || object instanceof T.Points || object instanceof T.Line) ||
          object.userData.previewFraming === false) return;
      const geometry = object.geometry;
      if (!geometry?.getAttribute("position")?.count || geometry.drawRange.count === 0) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.every(material => !material.visible)) return;
      visit(object);
    });
  }
}

function activeVertices(geometry: T.BufferGeometry, visit: (index: number) => void) {
  const positions = geometry.getAttribute("position"), index = geometry.index;
  const count = index?.count ?? positions.count;
  const start = Math.max(0, geometry.drawRange.start);
  const end = Math.min(count, start + geometry.drawRange.count);
  for (let i = start; i < end; i++) visit(index ? index.getX(i) : i);
}

function geometryBounds(geometry: T.BufferGeometry, box: T.Box3) {
  const positions = geometry.getAttribute("position"), count = geometry.index?.count ?? positions.count;
  box.makeEmpty();
  if (geometry.drawRange.start || geometry.drawRange.count < count) {
    const point = new T.Vector3();
    // Particle buffers can reserve unused slots far above their live emitter.
    activeVertices(geometry, index => box.expandByPoint(point.fromBufferAttribute(positions, index)));
  } else {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (geometry.boundingBox) box.copy(geometry.boundingBox);
  }
  return box;
}

function finiteBox(box: T.Box3) {
  return !box.isEmpty() && [...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite);
}

/** Measure rendered subjects only; the caller owns the studio/background exclusion. */
export function visibleSubjectBounds(objects: readonly T.Object3D[]) {
  const result = new T.Box3(), local = new T.Box3();
  eachSurface(objects, surface => {
    if (surface instanceof T.InstancedMesh) {
      if (!surface.count) return;
      surface.computeBoundingBox();
      local.makeEmpty();
      if (surface.boundingBox) local.copy(surface.boundingBox);
    } else geometryBounds(surface.geometry, local);
    if (!finiteBox(local)) return;
    local.applyMatrix4(surface.matrixWorld);
    if (finiteBox(local)) result.union(local);
  });
  return result;
}

/** Keep separate silhouettes: a rotated row's combined AABB contains large empty corners. */
export function visibleSubjectPoints(objects: readonly T.Object3D[]) {
  const points: T.Vector3[] = [], point = new T.Vector3(), local = new T.Box3();
  const instance = new T.Matrix4(), world = new T.Matrix4();
  const add = () => {
    if (Number.isFinite(point.x + point.y + point.z)) points.push(point.clone());
  };
  eachSurface(objects, surface => {
    const positions = surface.geometry.getAttribute("position");
    if (surface instanceof T.InstancedMesh) {
      geometryBounds(surface.geometry, local);
      if (!finiteBox(local)) return;
      // Eight local corners per instance keep dense grass and shell layers bounded
      // without allocating every repeated vertex or joining the whole field's box.
      for (let i = 0; i < surface.count; i++) {
        surface.getMatrixAt(i, instance);
        world.multiplyMatrices(surface.matrixWorld, instance);
        for (const x of [local.min.x, local.max.x])
          for (const y of [local.min.y, local.max.y])
            for (const z of [local.min.z, local.max.z]) {
              point.set(x, y, z).applyMatrix4(world); add();
            }
      }
    } else activeVertices(surface.geometry, index => {
      point.fromBufferAttribute(positions, index).applyMatrix4(surface.matrixWorld); add();
    });
  });
  return points;
}

/** Fit projected silhouettes, with optional world-space shader displacement. */
export function perspectiveSubjectDistance(
  bounds: T.Box3, bearing: T.Vector3, aspect: number, fov: number,
  points?: readonly T.Vector3[], padding?: T.Vector3,
) {
  if (bounds.isEmpty()) return 1;
  const direction = bearing.clone();
  if (direction.lengthSq() < 1e-12) direction.set(0, 0, 1);
  direction.normalize();
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), direction);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = new T.Vector3().crossVectors(direction, right);
  const center = bounds.getCenter(new T.Vector3()), corner = new T.Vector3();
  const tan = Math.tan(T.MathUtils.degToRad(T.MathUtils.clamp(fov, 1, 175) / 2));
  const horizontal = tan * Math.max(.05, aspect) * .86, vertical = tan * .82;
  const envelope = points?.length && padding ? padding : new T.Vector3();
  // Support of an axis-aligned displacement box along each frustum side plane.
  const support = (axis: T.Vector3, sign: number, limit: number) =>
    Math.abs(direction.x + sign * axis.x / limit) * envelope.x +
    Math.abs(direction.y + sign * axis.y / limit) * envelope.y +
    Math.abs(direction.z + sign * axis.z / limit) * envelope.z;
  const sides = [support(right, 1, horizontal), support(right, -1, horizontal),
    support(up, 1, vertical), support(up, -1, vertical)];
  const clearance = Math.max(1e-8, bounds.getSize(new T.Vector3()).length() * 1e-5);
  let distance = .01;
  const fit = (point: T.Vector3) => {
    corner.copy(point).sub(center);
    const depth = corner.dot(direction), x = corner.dot(right) / horizontal, y = corner.dot(up) / vertical;
    distance = Math.max(distance, depth + clearance, depth + x + sides[0],
      depth - x + sides[1], depth + y + sides[2], depth - y + sides[3]);
  };
  if (points?.length) points.forEach(fit);
  else for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) fit(new T.Vector3(x, y, z));
  return distance;
}
