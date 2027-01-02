import * as T from "three";

export type Shard = {
  geometry: T.BufferGeometry;
  center: T.Vector3;
  seams: [T.Vector3, T.Vector3][];
  planes: T.Plane[];
};

type Vertex = { point: T.Vector3; normal: T.Vector3 };
type Face = { loop: number[]; plane?: T.Plane };

// In the hit frame +X points out of the barrel, +Y up and +Z around it.
// Three sites at equal distance from the strike put a junction right under
// the point. Stagger the deeper sites so the cracks fan out into larger slabs.
function sites(contact: T.Vector3) {
  const radial = new T.Vector3(contact.x, 0, contact.z).normalize();
  const tangent = new T.Vector3(-radial.z, 0, radial.x);
  function offset(x: number, y: number, z: number) {
    return new T.Vector3(0, y, 0).addScaledVector(radial, x).addScaledVector(tangent, z);
  }
  return [
    offset(-0.64, -0.18, -0.75).setLength(0.12).add(contact),
    offset(-0.44, 0.83, 0.34).setLength(0.12).add(contact),
    offset(-0.55, -0.71, 0.48).setLength(0.12).add(contact),
    offset(0.099, -0.428, -0.054),
    offset(-0.077, -0.206, 0.195),
    offset(-0.158, -0.117, -0.115),
    offset(-0.116, -0.482, -0.041),
    offset(-0.168, 0.085, -0.002),
    offset(0.004, 0.218, -0.17),
    offset(-0.124, 0.349, 0.091),
    offset(0.062, 0.197, 0.209),
    offset(-0.049, 0.519, -0.102),
  ];
}

function shell(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const vertices: Vertex[] = [], faces: Face[] = [];
  // CapsuleGeometry repeats vertices along its UV seam and at both poles.
  const weld = new Map<string, number>();
  const slots = Array.from({ length: position.count }, (_, i) => {
    const point = new T.Vector3().fromBufferAttribute(position, i);
    const key = point.toArray().map(x => Math.round(x * 1e7)).join(",");
    const prior = weld.get(key);
    if (prior !== undefined) return prior;
    const slot = vertices.length;
    vertices.push({ point, normal: new T.Vector3().fromBufferAttribute(normal, i) });
    weld.set(key, slot);
    return slot;
  });
  const index = geometry.index;
  const at = (i: number) => slots[index ? index.getX(i) : i];
  for (let i = 0; i < (index?.count ?? slots.length); i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2);
    if (a !== b && b !== c && c !== a) faces.push({ loop: [a, b, c] });
  }
  return { vertices, faces };
}

function edge(a: number, b: number, count: number) {
  return Math.min(a, b) * count + Math.max(a, b);
}

function mean(vertices: Vertex[], loop: number[]) {
  const center = new T.Vector3();
  for (const i of loop) center.add(vertices[i].point);
  return center.divideScalar(loop.length);
}

// Keep the negative half-space. Adjacent polygons must reuse their
// intersection vertex, including where a later cut crosses an earlier cap.
function clip(vertices: Vertex[], faces: Face[], plane: T.Plane) {
  const distance = vertices.map(({ point }) => {
    const d = plane.distanceToPoint(point);
    return Math.abs(d) < 1e-7 ? 0 : d;
  });
  const hits = new Map<number, number>(), rim = new Set<number>();
  const kept: Face[] = [];
  for (const face of faces) {
    const polygon = face.loop;
    if (polygon.every(i => distance[i] <= 0)) {
      kept.push(face);
      continue;
    }
    if (polygon.every(i => distance[i] > 0)) continue;
    const loop: number[] = [];
    let a = polygon[polygon.length - 1];
    for (const b of polygon) {
      if (distance[a] * distance[b] < 0) {
        const key = edge(a, b, distance.length);
        let id = hits.get(key);
        if (id === undefined) {
          const t = distance[a] / (distance[a] - distance[b]);
          const u = vertices[a], v = vertices[b];
          id = vertices.length;
          vertices.push({
            point: u.point.clone().lerp(v.point, t),
            normal: u.normal.clone().lerp(v.normal, t),
          });
          hits.set(key, id);
        }
        rim.add(id);
        loop.push(id);
      }
      if (distance[b] === 0) rim.add(b);
      if (distance[b] <= 0) loop.push(b);
      a = b;
    }
    if (loop.length >= 3) kept.push({ loop, plane: face.plane });
  }
  if (rim.size >= 3) {
    const loop = [...rim], center = mean(vertices, loop);
    const x = vertices[loop[0]].point.clone().sub(center).normalize();
    const y = new T.Vector3().crossVectors(plane.normal, x);
    const v = new T.Vector3();
    function angle(i: number) {
      v.subVectors(vertices[i].point, center);
      return Math.atan2(v.dot(y), v.dot(x));
    }
    loop.sort((a, b) => angle(a) - angle(b));
    kept.push({ loop, plane });
  }
  return kept;
}

// Tetrahedra with a shared origin give the solid's center of mass even
// when one rounded end has far more triangles than the rest of the shard.
function centroid(points: T.Vector3[], indices: number[]) {
  const center = new T.Vector3(), cross = new T.Vector3();
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]], b = points[indices[i + 1]], c = points[indices[i + 2]];
    const weight = a.dot(cross.crossVectors(b, c));
    center.addScaledVector(a, weight).addScaledVector(b, weight).addScaledVector(c, weight);
    volume += weight;
  }
  if (volume <= 0) throw Error("Empty capsule fragment");
  return center.divideScalar(4 * volume);
}

function solid(vertices: Vertex[], faces: Face[]): Shard {
  const points: T.Vector3[] = [], normals: number[] = [], indices: number[] = [];
  const shellSlots = new Map<number, number>();
  const boundary = new Map<number, [number, number]>();
  const planes: T.Plane[] = [];
  function add(point: T.Vector3, normal: T.Vector3) {
    normal.toArray(normals, normals.length);
    return points.push(point) - 1;
  }
  function smooth(i: number) {
    let slot = shellSlots.get(i);
    if (slot === undefined) {
      const v = vertices[i];
      slot = add(v.point, v.normal.clone().normalize());
      shellSlots.set(i, slot);
    }
    return slot;
  }
  for (const { loop, plane } of faces) {
    if (plane) continue;
    const ring = loop.map(smooth);
    for (let i = 2; i < ring.length; i++) indices.push(ring[0], ring[i - 1], ring[i]);
    // Paired shell edges cancel, leaving just the outer lips of the cuts.
    let a = ring[ring.length - 1];
    for (const b of ring) {
      const key = edge(a, b, vertices.length);
      if (!boundary.delete(key)) boundary.set(key, [a, b]);
      a = b;
    }
  }
  const shellCount = indices.length;
  for (const { loop, plane } of faces) {
    if (!plane) continue;
    planes.push(plane);
    // The hub keeps every collinear rim vertex without zero-area triangles.
    const hub = add(mean(vertices, loop), plane.normal);
    const ring = loop.map(i => add(vertices[i].point, plane.normal));
    let a = ring[ring.length - 1];
    for (const b of ring) {
      indices.push(hub, a, b);
      a = b;
    }
  }
  const center = centroid(points, indices);
  const local = points.map(p => p.clone().sub(center));
  const positions: number[] = [];
  for (const p of local) p.toArray(positions, positions.length);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  geometry.addGroup(0, shellCount, 0);
  geometry.addGroup(shellCount, indices.length - shellCount, 1);
  return {
    geometry,
    center,
    seams: Array.from(boundary.values(), ([a, b]) => [local[a], local[b]]),
    planes: planes.map(p => new T.Plane(p.normal, p.distanceToPoint(center))),
  };
}

/** Clip the centered practice capsule into stable, independently movable Voronoi cells. */
export function fracture(geometry: T.BufferGeometry, contact: T.Vector3): Shard[] {
  const source = shell(geometry), seeds = sites(contact);
  return seeds.map(site => {
    const vertices = source.vertices.slice();
    let faces = source.faces;
    const neighbors = seeds.filter(p => p !== site);
    neighbors.sort((a, b) => site.distanceToSquared(a) - site.distanceToSquared(b));
    for (const other of neighbors) {
      const normal = other.clone().sub(site).normalize();
      const midpoint = other.clone().lerp(site, 0.5);
      faces = clip(vertices, faces, new T.Plane().setFromNormalAndCoplanarPoint(normal, midpoint));
    }
    return solid(vertices, faces);
  });
}
