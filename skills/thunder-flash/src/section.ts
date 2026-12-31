import * as T from "three";

type Vertex = { point: T.Vector3; normal: T.Vector3; distance: number };

// The shell shares vertices, but the flat face needs its own normals all
// the way to the edge. Each half owns its buffers after the split.
function half() {
  const points: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const slots = new Map<Vertex, number>();
  function add(point: T.Vector3, normal: T.Vector3) {
    const index = points.length / 3;
    point.toArray(points, points.length);
    normal.toArray(normals, normals.length);
    return index;
  }
  function slot(v: Vertex) {
    let i = slots.get(v);
    if (i === undefined) {
      i = add(v.point, v.normal);
      slots.set(v, i);
    }
    return i;
  }
  return {
    face(polygon: Vertex[]) {
      for (let i = 2; i < polygon.length; i++) {
        indices.push(slot(polygon[0]), slot(polygon[i - 1]), slot(polygon[i]));
      }
    },
    seal(center: T.Vector3, rim: T.Vector3[], normal: T.Vector3) {
      const hub = add(center, normal);
      const ring = rim.map(point => add(point, normal));
      for (let i = 0; i < ring.length; i++) indices.push(hub, ring[i], ring[(i + 1) % ring.length]);
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
      geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
      geometry.setIndex(indices);
      return geometry;
    },
  };
}

/** Slice a convex capsule in its own coordinates. The positive half is upper. */
export function splitCapsule(geometry: T.BufferGeometry, plane: T.Plane) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const cut = plane.clone().normalize();
  const rim: T.Vector3[] = [];
  const vertices: Vertex[] = [];
  const welded = new Map<string, number>();
  // CapsuleGeometry duplicates its poles and longitudinal UV seam. Weld
  // those first, so that even a cut through a pole has a single closed rim.
  const source = Array.from({ length: position.count }, (_, i) => {
    const point = new T.Vector3().fromBufferAttribute(position, i);
    const key = point
      .toArray()
      .map(x => Math.round(x * 1e7))
      .join(",");
    const seen = welded.get(key);
    if (seen !== undefined) return seen;
    const index = vertices.length;
    welded.set(key, index);
    let distance = cut.distanceToPoint(point);
    if (Math.abs(distance) < 1e-5) {
      point.addScaledVector(cut.normal, -distance);
      distance = 0;
      rim.push(point);
    }
    vertices.push({ point, normal: new T.Vector3().fromBufferAttribute(normal, i), distance });
    return index;
  });
  const edges = new Map<number, Vertex>();
  const upper = half(),
    lower = half();
  const above: Vertex[] = [],
    below: Vertex[] = [];
  const index = geometry.index;
  const vertexAt = (i: number) => source[index ? index.getX(i) : i];
  const count = index ? index.count : source.length;
  for (let i = 0; i < count; i += 3) {
    const a = vertexAt(i),
      b = vertexAt(i + 1),
      c = vertexAt(i + 2);
    if (a === b || b === c || c === a) continue;
    above.length = below.length = 0;
    let start = c;
    for (const end of [a, b, c]) {
      const u = vertices[start],
        v = vertices[end];
      if (u.distance * v.distance < 0) {
        const key = Math.min(start, end) * vertices.length + Math.max(start, end);
        let hit = edges.get(key);
        if (!hit) {
          const t = u.distance / (u.distance - v.distance);
          const point = u.point.clone().lerp(v.point, t);
          hit = { point, normal: u.normal.clone().lerp(v.normal, t).normalize(), distance: 0 };
          edges.set(key, hit);
          rim.push(point);
        }
        above.push(hit);
        below.push(hit);
      }
      if (v.distance >= 0) above.push(v);
      if (v.distance <= 0) below.push(v);
      start = end;
    }
    upper.face(above);
    lower.face(below);
  }

  // Every section of this convex shell is convex. Retain even collinear
  // edge crossings so the cap and shell have exactly matching edges.
  if (rim.length < 3) throw new Error("Cut plane does not split the capsule");
  const center = new T.Vector3();
  for (const point of rim) center.add(point);
  center.divideScalar(rim.length);
  const x = rim[0].clone().sub(center).normalize();
  const y = new T.Vector3().crossVectors(cut.normal, x);
  const offset = new T.Vector3();
  function angle(point: T.Vector3) {
    offset.subVectors(point, center);
    return Math.atan2(offset.dot(y), offset.dot(x));
  }
  rim.sort((a, b) => angle(a) - angle(b));
  return {
    upper: upper.seal(center, rim.slice().reverse(), cut.normal.clone().negate()),
    lower: lower.seal(center, rim, cut.normal),
    rim,
  };
}
