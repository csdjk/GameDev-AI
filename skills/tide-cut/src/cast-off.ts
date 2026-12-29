import * as T from "three";
import { sin, cos, random, ease, pose } from "./motion";
import { edgeAt } from "./river-path";
import { aboveLake, lakePlane } from "./surface";
import { brine } from "./brine";
import type { Options } from "./torrent";

const weapon = new T.Group(),
  delta = new T.Vector3();
const strips = [
  // onset, end of contact, trailing time, root station, width, side
  [2.393, 2.628, 0.332, 0.208, 0.161, 1],
  [2.415, 2.667, 0.419, 0.465, 0.147, -1],
  [2.468, 2.701, 0.384, 0.776, 0.119, 1],
  [2.499, 2.725, 0.396, 0.909, 0.107, -1],
  [5.106, 5.281, 0.214, 0.157, 0.074, 1],
  [5.163, 5.328, 0.251, 0.284, 0.079, -1],
  [5.183, 5.362, 0.263, 0.512, 0.077, 1],
  [5.212, 5.403, 0.249, 0.693, 0.05, -1],
  [5.216, 5.364, 0.193, 0.834, 0.044, 1],
  [5.217, 5.393, 0.204, 0.954, 0.041, -1],
];
function launch(time: number, u: number, pos: T.Vector3, vel: T.Vector3) {
  pose(time - 0.004, weapon);
  edgeAt(weapon, u, delta);
  pose(time, weapon);
  edgeAt(weapon, u, pos);
  vel.subVectors(pos, delta).multiplyScalar(250);
}

// The thin edge splits into tendrils. Emission times are fixed in the cut,
// so drops inherit the blade velocity even after pausing or scrubbing back.
export function thrownSpray() {
  const rand = random(72519);
  return Array.from({ length: 836 }, (_, i) => {
    const [start, end, , root, w] = strips[i % strips.length];
    const k = rand() ** 0.646;
    const t = start + (end - start) * k;
    const u = Math.min(1, root + (1 - root) * 0.327 * k + w * (rand() - 0.46));
    const p = new T.Vector3(),
      v = new T.Vector3();
    launch(t, u, p, v);
    v.multiplyScalar(0.089 + 0.211 * rand());
    const f = rand() * Math.PI * 2;
    const speed = 0.511 + rand() * 2.91;
    v.x += cos(f) * speed;
    v.z += sin(f) * speed;
    v.y += (rand() - 0.565) * 2.967;
    return {
      p,
      v,
      t,
      life: (0.471 + 0.647 * rand()) * (start < 3 ? 0.867 : 1),
      width: 0.004 + (start < 3 ? 0.023 : 0.027) * rand() ** 2.71,
    };
  });
}
export function castOff() {
  const group = new T.Group(),
    n = 46,
    m = 8;
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: `
     varying vec2 coords;
     varying float height;
     void main(){
       vec3 world=(modelMatrix*vec4(position,1.)).xyz;
       height=${lakePlane};coords=uv;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
    fragmentShader: `
     varying vec2 coords;
     varying float height;
     ${brine}
     void main(){
       float age=coords.x, y=coords.y;
       float phase=floor(y*.5);
       y-=2.*phase;
       vec2 p=vec2(age*6.7+phase*2.37,2.8*y);
       float n=ridge(p,phase*1.91-age*2.);
       float q=noise(3.47*p+1.72*n);
       float edge=abs(2.*y-1.);
       float end=smoothstep(3.5,4.5,phase);
       float tension=.5+.5*sin(11.2*age-2.373*phase+.846*n);
       float wear=.523*n+.217*q+.118*edge+age*.957+end*(.054+.096*tension+.054*edge);
       vec3 col=mix(navy,lake,cut(y+.221*n,.327));
       col=mix(col,glass,cut(y+.178*n,.549));
       col=mix(col,rim,cut(n+.254*edge+.48*age,.637));
       col=mix(col,pearl,cut(n+.286*edge+.53*age,.766));
       col=mix(col,ink,cut(edge,.937));
       col=mix(col,pearl,cut(wear,.78));
       float a=(1.-smoothstep(.365,.854,age))*(.78+.22*edge);
       if(height<0.||wear>.826)discard;
       gl_FragColor=vec4(pow(col,vec3(2.2)),a);
     }`,
  });
  const rows = strips.map((_, index) => {
    const g = new T.PlaneGeometry(1, 1, n, m);
    for (const key of ["position", "uv"])
      (g.attributes[key] as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
    const sheet = new T.Mesh(g, material);
    sheet.frustumCulled = false;
    // The strands peel off in succession. Give each a stable layer.
    sheet.renderOrder = 7.1 + index * 0.03;
    group.add(sheet);
    return sheet;
  });
  const p = new T.Vector3(),
    v = new T.Vector3(),
    sideways = new T.Vector3();
  function draw(tick: number, params: Options, fore = tick) {
    group.visible = false;
    for (let k = 0; k < strips.length; k++) {
      const [begin, end, trail, root, w, side] = strips[k];
      const t = k < 4 ? fore : tick;
      const life = trail * params.linger;
      const left = Math.max(t - life, begin),
        right = Math.min(t, end);
      const mesh = rows[k];
      mesh.visible = right - left > 0.0001;
      if (!mesh.visible) continue;
      group.visible = true;
      const { position, uv } = mesh.geometry.attributes;
      for (let i = 0; i <= n; i++) {
        const at = right + ((left - right) * i) / n;
        const age = t - at,
          q = age / life;
        const flow = (at - begin) / (end - begin);
        const pull = k < 4 ? 0.327 : 0.372 + 0.107 * sin(k * 2.21);
        const station = root + (1 - root) * pull * flow;
        launch(at, station, p, v);
        sideways.set(1, 0, 0).applyQuaternion(weapon.quaternion);
        p.addScaledVector(
          v,
          age * (k < 4 ? 0.121 : 0.181 + 0.067 * sin(k * 1.34)),
        );
        // A thread is carried away by the tip before gravity stretches it.
        const final = k >= 4;
        const out = k === strips.length - 1;
        p.x +=
          age *
          (final
            ? 1.717 * sin(k * 2.52) + 0.654
            : 0.366 * sin(k * 18.77) - 0.286);
        if (final) {
          const hook = sin(Math.PI * Math.min(1, q * 1.744));
          p.x += hook * (out ? 0.319 : 0.161) * side * ease(0, 0.486, flow);
          p.y += hook * 0.094 * cos(k + 2 * flow);
        }
        p.z += age * side * (0.74 + 0.214 * cos(k));
        p.y -= age * (7.223 * age + 0.23);
        const envelope = ease(0, 0.157, flow) * (1 - ease(0.67, 1, flow));
        const taper = final
          ? (1 - 0.639 * ease(0.06, 0.53, q)) *
            (0.852 + 0.196 * sin(16 * q + 3.59 * k))
          : 1;
        const width = w * (1.06 - 0.732 * q) * envelope * params.width * taper;
        for (let j = 0; j <= m; j++) {
          const r = j / m;
          const b =
            (r - 0.5) *
            width *
            3.238 *
            (0.818 + 0.182 * cos(39 * at + 3 * q + 6 * k));
          const ripple =
            age *
            (sin(22 * at + k * 7.53 + r * 3.861) +
              0.516 * cos(35 * at + 5 * r));
          const z = p.z + b * sideways.z + 0.418 * ripple;
          const y = p.y + b * sideways.y + 0.316 * ripple;
          const index = i + j * (n + 1);
          position.setXYZ(
            index,
            p.x + b * sideways.x + 0.503 * ripple,
            y - Math.min(0, aboveLake(y, z) + 0.02),
            z,
          );
          uv.setXY(index, q, r + k * 2);
        }
      }
      position.needsUpdate = uv.needsUpdate = true;
    }
  }
  return { group, draw };
}
