import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PI } from "./motion";

export const iron = 0x242331,
  dark = 0x101421,
  silver = 0xaeb9c8,
  brass = 0xc18a4d,
  gold = 0xf4ce84;
export const finish = {
  braid: 0.04,
  ray: 0.18,
  iron: 0.8,
  silver: 1,
  gold: 1.26,
  steel: 2,
};

// Independent surfaces are combined once. The same positions, weave UVs
// and linear metal colours are used for the runtime and the glTF export.
export function forge() {
  const parts: T.BufferGeometry[] = [];
  function add(
    g: T.BufferGeometry,
    color: number,
    material: number = finish.iron,
  ) {
    const rgb = new T.Color(color);
    const attr = new T.BufferAttribute(
      new Float32Array(4 * g.attributes.position.count),
      4,
    );
    for (let i = 0; i < attr.count; i++)
      attr.setXYZW(i, rgb.r, rgb.g, rgb.b, material);
    g.setAttribute("lacquer", attr);
    if (!g.index) g.setIndex(Array.from({ length: attr.count }, (_, i) => i));
    parts.push(g);
    return g;
  }
  function skin(
    n: number,
    m: number,
    sample: (u: number, v: number) => number[],
    color: number,
    material: number = finish.iron,
  ) {
    const pos = [],
      uv = [],
      idx = [];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const k = pos.length / 3;
        pos.push(...sample(i / n, j / m));
        uv.push(i / n, j / m);
        if (i * j) idx.push(k - m - 2, k - 1, k, k, k - m - 1, k - m - 2);
      }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return add(g, color, material);
  }
  // Revolve a section around the long axis. A short lip on either end
  // catches a specular line even when viewed exactly side-on.
  function sleeve(
    x: number,
    r: number,
    w: number,
    color: number,
    aspect = 1,
    material: number = finish.iron,
    bevel = 0.005,
  ) {
    const f = Math.min(w * 0.27, bevel);
    const section = [
      [0, -w / 2],
      [r - f, -w / 2],
      [r - 0.22 * f, -w / 2 + 0.33 * f],
      [r, -w / 2 + f],
      [r, w / 2 - f],
      [r - 0.22 * f, w / 2 - 0.33 * f],
      [r - f, w / 2],
      [0, w / 2],
    ];
    return add(
      new T.LatheGeometry(
        section.map(([y, x]) => new T.Vector2(y, x)),
        52,
      )
        .rotateZ(-PI / 2)
        .scale(1, 1, aspect)
        .translate(x, 0, 0),
      color,
      material,
    );
  }
  function line(
    points: T.Vector3[],
    r: number,
    c: number,
    material: number = finish.gold,
    n = 14,
  ) {
    const curve = new T.CatmullRomCurve3(points);
    add(new T.TubeGeometry(curve, n, r, 5), c, material);
  }
  function bead(
    p: T.Vector3,
    r: number,
    color: number,
    material: number = finish.gold,
    x = 1,
    y = 1,
    z = 1,
  ) {
    return add(
      new T.SphereGeometry(r, 9, 6).scale(x, y, z).translate(p.x, p.y, p.z),
      color,
      material,
    );
  }
  function result() {
    const geo = mergeGeometries(parts);
    // Revolved caps share their centre and the two kissaki edges meet
    // at a single point. Drop the collapsed half-quad at each pole.
    const p = geo.attributes.position,
      index = geo.getIndex()!;
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3();
    let count = 0;
    for (let i = 0; i < index.count; i += 3) {
      const ia = index.getX(i),
        ib = index.getX(i + 1),
        ic = index.getX(i + 2);
      a.fromBufferAttribute(p, ia);
      b.fromBufferAttribute(p, ib).sub(a);
      c.fromBufferAttribute(p, ic).sub(a);
      if (b.cross(c).lengthSq() < 1e-28) continue;
      index.setX(count++, ia);
      index.setX(count++, ib);
      index.setX(count++, ic);
    }
    geo.setIndex(new T.BufferAttribute(index.array.slice(0, count), 1));
    const normal = geo.attributes.normal as T.BufferAttribute;
    const prev = new T.Vector3();
    for (let i = 0; i < normal.count; i++) {
      prev.fromBufferAttribute(normal, i);
      if (prev.lengthSq() < 1e-12) {
        if (i > 1) prev.fromBufferAttribute(normal, i - 2);
        if (prev.lengthSq() < 1e-12) prev.set(0, 0, 1);
        normal.setXYZ(i, prev.x, prev.y, prev.z);
      }
    }
    for (const g of parts) g.dispose();
    return geo;
  }
  return { add, skin, sleeve, line, bead, result };
}
export type Workshop = ReturnType<typeof forge>;
