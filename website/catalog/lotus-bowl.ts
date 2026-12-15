import * as T from "three";

// Radius, height, relief and relative transmission. Both sides of the lip are
// part of one continuous section, so they share a UV island and a thickness map.
const section = [
  [0, .04, 0, .06], [.47, .04, 0, .09], [.51, 0, 0, .14],
  [.61, 0, 0, .24], [.64, .045, 0, .21], [.61, .10, 0, .12],
  [.49, .16, 0, .06], [.49, .23, 0, .09], [.55, .26, 0, .17],
  [.56, .31, 0, .18], [.54, .34, 0, .12], [.69, .41, .012, .17],
  [.91, .55, .045, .27], [1.07, .78, .079, .38], [1.16, 1.08, .085, .49],
  [1.22, 1.41, .074, .63], [1.27, 1.60, .055, .75], [1.34, 1.73, .05, .86],
  [1.37, 1.76, .05, .94], [1.37, 1.80, .05, 1], [1.34, 1.82, .05, .99],
  [1.31, 1.80, .05, .88], [1.21, 1.63, .05, .81], [1.14, 1.44, .06, .72],
  [1.06, 1.10, .061, .59], [.96, .84, .05, .47], [.76, .65, .02, .33],
  [.46, .56, 0, .17], [0, .54, 0, .06],
].map(values => new T.Vector4().fromArray(values));

function profile(v: number) {
  const x = v * (section.length - 1), i = Math.min(Math.floor(x), section.length - 2);
  return section[i].clone().lerp(section[i+1], x-i);
}
function petal(u: number, v: number) {
  return Math.cos(24 * Math.PI * u + 1.5 * v);
}
export function lotusTransmission(u: number, v: number) {
  const p = profile(v);
  return p.w * (1 - 2.8 * p.z * (1 + petal(u,v)));
}

export function lotusBowl() {
  const geometry = new T.LatheGeometry(section.map(p => new T.Vector2(p.x, p.y)), 216);
  const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
  const color = new T.BufferAttribute(new Float32Array(position.count * 4), 4);
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), v = uv.getY(i), p = profile(v);
    const lobe = petal(u,v), r = p.x + p.z * lobe;
    const lift = T.MathUtils.smoothstep(p.y, 1.25, 1.8) * .073 * lobe;
    position.setXYZ(i, r * Math.sin(2*Math.PI*u), p.y + lift, r * Math.cos(2*Math.PI*u));
    const transmission = lotusTransmission(u,v);
    color.setXYZW(i, transmission, transmission, transmission, 1);
  }
  geometry.setAttribute("color", color);
  geometry.computeVertexNormals();
  // Smooth across the duplicated meridian, but keep its UVs separate.
  const normals = geometry.getAttribute("normal");
  for (let i = 0; i < section.length; i++) {
    const last = position.count - section.length + i;
    const n = new T.Vector3().fromBufferAttribute(normals,i)
      .add(new T.Vector3().fromBufferAttribute(normals,last)).normalize();
    for (const j of [i,last]) normals.setXYZ(j, n.x, n.y, n.z);
  }
  return geometry;
}
