import * as T from "three";
import { PI, sin, cos, length, ease, random } from "./motion";
import { intake } from "./intake";
import { brine } from "./brine";
import { beads } from "./breaker";
import { profile } from "./blade";
import type { Options } from "./torrent";

const columns = 130,
  rows = 7;
// Water running up a curved blade. Each cord has an azimuth, radial
// thickness and a turned-up lip. They separate as the blade pulls through.
export function charge(sword: T.Group) {
  const influx = intake(sword);
  const strands = Array.from({ length: 5 }, (_, i) => {
    const material = new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, layer: { value: i } },
      side: T.DoubleSide,
      vertexShader: `varying vec2 st;void main(){
        st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
        varying vec2 st;
        uniform float time,layer;
        ${brine}
        void main(){
          float s=st.x,u=s-time*.82+layer*.78,v=st.y;
          float n=ridge(vec2(u*15.,v*2.5),time*2.);
          float h=noise(vec2(u*5.,v*3.2)+.42*n);
          float x=v+.163*sin(9.*u+2.*v)+.186*(n-.54);
          vec3 c=mix(blue,glass,smoothstep(.12,.76,x));
          c=mix(c,navy,line(x-.42,.104+.073*sin(u*16.)));
          c=mix(c,pearl,cut(.78*v+.31*n+.21*h,.878));
          c=mix(c,rim,line(x-.25,.07+.052*cos(u*12.)));
          if(layer>1.5)c=mix(c,pearl,.79);
          c=mix(c,ink,line(v-.02,.067));
          c=mix(c,pearl,cut(n*.63+h*.37,.668));
          if(n>.764 && (layer>1. || v<.52))discard;
          gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
        }`,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, columns, rows), material);
    (mesh.geometry.attributes.position as T.BufferAttribute).setUsage(
      T.DynamicDrawUsage,
    );
    sword.add(mesh);
    mesh.frustumCulled = false;
    return mesh;
  });
  const rng = random(19831);
  const src = Array.from({ length: 146 }, () => ({
    a: rng() * 2 * PI,
    r: 0.16 + rng() * 0.49,
    w: 0.003 + rng() ** 2 * 0.012,
    u: rng(),
    x: rng(),
    rate: 0.41 + rng() * 1.1,
  }));
  const drops = beads(src.length);
  sword.add(drops);
  const bead = new T.Object3D();
  const widths = [0.178, 0.118, 0.037, 0.023, 0.017];
  function draw(
    t: number,
    params: Options,
    sample?: (lag: number, previous: T.Group) => void,
  ) {
    influx.draw(t, params, sword, sample);
    const inhale =
      ease(sample ? 0.895 : 0.184, sample ? 1.218 : 0.81, t) *
      (1 - ease(1.234, 1.586, t));
    const reverse =
      ease(2.531, sample ? 2.911 : 3.004, t) * (1 - ease(3.137, 3.54, t));
    const turn =
      0.491 *
      ease(4.211, 4.594, t) *
      (1 - ease(sample ? 4.519 : 4.596, sample ? 4.673 : 4.915, t));
    const still = 0.49 * ease(4.906, 5.222, t) * (1 - ease(5.223, 5.399, t));
    const show = inhale + reverse + still + turn;
    drops.visible = show > 0.002;
    for (const m of strands) m.visible = drops.visible;
    if (!drops.visible) return;
    const phase =
      t < 2
        ? t
        : t < 4
          ? (t - 2.46) * (sample ? 1.997 : 1.47)
          : (t - 4.2) * 0.931;
    const start =
      0.053 +
      0.682 * ease(1.16, 1.58, t) * (1 - ease(1.91, 2.21, t)) +
      0.83 * ease(5.44, 6.62, t) +
      0.27 * turn;
    const arc = 1.17 + 0.29 * sin(phase * 4.37);
    for (let k = 0; k < strands.length; k++) {
      const m = strands[k],
        pos = m.geometry.attributes.position;
      const to =
        t > 4
          ? 0.992
          : 0.061 + 0.939 * ease(0.153 + 0.035 * k, 1.03 + 0.039 * k, phase);
      m.visible = to > start + 0.008;
      if (!m.visible) continue;
      for (let i = 0; i <= columns; i++) {
        const s = i / columns;
        const u = start + (to - start) * s;
        const { back, width } = profile(u);
        const fold =
          sin(12.3 * u - t * 8 + k) + 0.43 * cos(s * 24 + k * 2.8 - 13 * t);
        const pulse = show * Math.pow(Math.max(0, sin(PI * s)), 0.64);
        const drift =
          (0.138 + 0.074 * fold + 0.077 * (k > 1 ? 1 : 0.0)) * pulse;
        const angle =
          (k === 0
            ? 0
            : k === 1
              ? 2.971
              : k === 2
                ? 0.228
                : k === 3
                  ? 2.126
                  : 4.91) +
          s * PI * 2 * arc -
          phase * 6.9 +
          0.19 * fold;
        const radius = width * 0.57 + drift;
        const w = widths[k] * (1 + 0.32 * fold) * pulse * params.width;
        for (let j = 0; j <= rows; j++) {
          const b = j / rows - 0.5,
            phi = angle + b * w * 4.71;
          const h = radius + b * w * 0.66 + 0.13 * w * sin(b * PI * 2);
          pos.setXYZ(
            i + (columns + 1) * j,
            u * length,
            back - 0.5 * width + sin(phi) * h,
            cos(phi) * (0.84 * h - 0.019),
          );
        }
      }
      pos.needsUpdate = true;
      m.material.uniforms.time.value = t;
    }
    let j = 0;
    for (const f of src) {
      const x = (phase * f.rate + f.x) % 1;
      const u = (0.067 + x * 0.933) * ease(0.02, 0.889, phase);
      if (u < 0.056) continue;
      const { back, width } = profile(u);
      const a = f.a + 7 * x + 1.7 * t;
      const radius =
        width * 0.61 + f.r * 0.93 * Math.pow(1 - x, 0.91) * params.spray;
      const r = f.w * show * sin(PI * x);
      bead.position.set(
        u * length,
        back - 0.5 * width + radius * sin(a),
        radius * cos(a),
      );
      bead.scale.set(r * (1.04 + 1.88 * f.u), r, r);
      bead.rotation.set(0, 0.46 * sin(a), 0.66 * cos(a));
      bead.updateMatrix();
      drops.setMatrixAt(j++, bead.matrix);
    }
    drops.count = j;
    drops.instanceMatrix.needsUpdate = true;
  }
  return { draw, runoff: influx.runoff, dispose: () => drops.dispose() };
}
