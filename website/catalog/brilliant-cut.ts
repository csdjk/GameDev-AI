import * as T from "three";

// Unit outward normals and signed offsets: inside iff dot(n, p) <= w.
// These planes are shared by the mesh cutter and the internal optics.
function facets(count: number, slope: number, height: number, phase: number) {
  const inv = 1 / Math.hypot(slope, 1);
  return Array.from({ length: count }, (_, i) => {
    const a = (i + phase) * 2 * Math.PI / count;
    return new T.Vector4(Math.sin(a) * inv, slope * inv, Math.cos(a) * inv, height * inv);
  });
}
export const brilliantPlanes = [
  new T.Vector4(0, 1, 0, 1.46),   // table
  ...facets(8, 1.38, 2.67, 0),   // bezel
  ...facets(8, 2.12, 3.71, .5),  // stars
  ...facets(16, 1.01, 2.27, .5), // upper girdle
  ...facets(8, -1.16, 0, 0),     // pavilion
  ...facets(16, -1.01, .152, .5), // lower girdle
];

/** Cut a convex solid by clipping the polygon on each facet against its neighbours. */
export function brilliantCut() {
  const positions: number[] = [], uvs: number[] = [];
  for (const face of brilliantPlanes) {
    const normal = new T.Vector3(face.x, face.y, face.z);
    const axis = Math.abs(face.y) > .99 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
    const x = axis.cross(normal).normalize();
    const y = normal.clone().cross(x);
    const center = normal.clone().multiplyScalar(face.w);
    let polygon = [[-4,-4], [4,-4], [4,4], [-4,4]].map(([u,v]) =>
      center.clone().addScaledVector(x, u).addScaledVector(y, v));
    for (const plane of brilliantPlanes) {
      if (plane === face || !polygon.length) continue;
      const next: T.Vector3[] = [];
      const distance = (p: T.Vector3) => p.x*plane.x + p.y*plane.y + p.z*plane.z - plane.w;
      let a = polygon[polygon.length-1], da = distance(a);
      for (const b of polygon) {
        const db = distance(b);
        if ((da < 0) !== (db < 0)) next.push(a.clone().lerp(b, da / (da-db)));
        if (db < 0) next.push(b);
        a = b; da = db;
      }
      polygon = next;
    }
    for (let i = 2; i < polygon.length; i++) {
      const a = polygon[0], b = polygon[i-1], c = polygon[i];
      if (new T.Triangle(a, b, c).getArea() < 1e-9) continue;
      for (const p of [a,b,c]) {
        positions.push(p.x, p.y, p.z);
        uvs.push(.5 + p.dot(x) / 4, .5 + p.dot(y) / 4);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}
