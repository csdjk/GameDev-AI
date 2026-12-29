import * as T from "three";
import { sin, cos, PI, ease, clamp, pose, length, random } from "./motion";
import { edgeAt } from "./river-path";
import { brine } from "./brine";
import { lakePlane } from "./surface";
import { profile } from "./blade";
import { defaults, type Options } from "./torrent";

const columns = 83,
  rows = 13;
// The point and the heel feed separate counter-currents before the cut.
const springs = [
  [0.244, 0.423, 0.509, 0.761, 0.324, 0.921],
  [0.409, 0.173, 0.27, 0.561, 0.328, 0.847],
  [0.629, 0.16, 0.147, 0.927, 0.141, 0.431],
];

export function intake(sword: T.Group) {
  const previous = new T.Group();
  const inverse = new T.Quaternion();
  const old = new T.Vector3();
  const channels = springs.map((_, i) => {
    const geometry = new T.PlaneGeometry(1, 1, columns, rows);
    (geometry.attributes.position as T.BufferAttribute).setUsage(
      T.DynamicDrawUsage,
    );
    const material = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        clock: { value: 0 },
        seed: { value: i * 2.459 },
        dissolve: { value: 0 },
      },
      vertexShader: `
        varying vec2 st;
        varying float waterline;
        varying vec3 N;
        void main(){
          vec3 world=(modelMatrix*vec4(position,1.)).xyz;
          waterline=${lakePlane};
          N=normalMatrix*normal;
          st=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 st;
        varying float waterline;
        varying vec3 N;
        uniform float clock,seed,dissolve;
        ${brine}
        void main(){
          float s=st.x,y=st.y;
          float x=s-clock*.961+seed;
          float f=ridge(vec2(x*7.8,y*2.84),clock);
          float m=noise(vec2(23.*x,8.*y+f*1.183));
          float spot=noise(vec2(x*56.,y*16.)+m*1.87);
          float wave=sin(x*9.42+2.89*y);
          float v=y+.086*wave+.057*cos(17.*x)+.07*(f-.5);
          float shine=.5+.5*cos(6.21*x-2.416*y);
          float strength=clamp(abs(N.z)*inversesqrt(max(.000001,dot(N,N))),0.,1.);
          vec3 c=mix(navy,blue,cut(v,.183));
          c=mix(c,lake,cut(v,.314));
          c=mix(c,glass,cut(v,.472));
          c=mix(c,blue,cut(v,.712));
          c=mix(c,navy,cut(v,.848));
          c=mix(c,ink,line(v-.188,.013));
          c=mix(c,ink,line(v-.611,.012));
          c=mix(c,rim,line(v-.457,.017+.021*shine));
          c*=.73+.281*strength+.148*shine;
          c=mix(c,ink,max(line(y,.041),line(y-1.,.043)));
          float edge=abs(2.*y-1.);
          float flux=f*.64+.237*m+.123*spot+.263*edge+.182*shine+.183*s+.093*edge+.171*dissolve;
          c=mix(c,ink,cut(flux,.921));
          c=mix(c,vec3(.51,.786,.9),cut(flux,.955));
          c=mix(c,pearl,cut(flux,.981));
          c=mix(c,rim,line(v-.619,.014)*cut(shine,.48));
          float dry=.59*f+.21*m+.15*spot+.174*edge+.494*smoothstep(.593,.986,s)+.534*dissolve+.205*smoothstep(.911,1.274,clock)*smoothstep(.26,.74,edge);
          c=mix(c,pearl,cut(dry,.895));
          c=mix(c,ink,cut(dry,.965));
          if(dry>.993||waterline<-.068)discard;
          float a=1.-.131*strength;
          gl_FragColor=vec4(a*pow(c,vec3(2.2)),a);
        }`,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    sword.add(mesh);
    return mesh;
  });
  function draw(
    t: number,
    params: Options,
    weapon = sword,
    sample?: (lag: number, previous: T.Group) => void,
  ) {
    const second = t > 2;
    const time = second ? (t - 2.619) * 1.582 : t;
    inverse.copy(weapon.quaternion).invert();
    for (let k = 0; k < channels.length; k++) {
      const [begin, heel, outward, run, breadth, rise] = springs[k];
      const m = channels[k];
      const form = ease(begin + 0.086, 0.913 + 0.068 * k, time);
      const release =
        k === 1
          ? ease(0.828, 1.162, time)
          : k === 0
            ? ease(0.987, 1.478, time)
            : ease(1.036, 1.386, time);
      const returning = sample && !second;
      const split = returning ? 0.946 * (1 - ease(1.112, 1.341, time)) : 0;
      const power = form * (1 - release) * (1 - split);
      m.visible = power > 0.0005;
      if (!m.visible) continue;
      const { uniforms } = m.material;
      uniforms.clock.value = time;
      uniforms.dissolve.value = release + 0.42 * split;
      const skim = ease(0.781, 1.178, time);
      const start =
        heel +
        (outward - heel) * form +
        0.19 * release +
        (k === 0 ? 0.166 : k === 1 ? 0.062 : 0.043) * skim;
      const twist = k === 1 ? -1 : 1;
      const pos = m.geometry.attributes.position;
      const lag = (second ? 0.064 : 0.058) * power * (k === 1 ? 1.39 : 1);
      for (let i = 0; i <= columns; i++) {
        const s = i / columns;
        const at = t - lag * (0.34 + 0.66 * s) * s;
        const u = clamp(start + (1 - start) * run * (0.862 + 0.24 * power) * s);
        const { back, width } = profile(u);
        if (sample) sample(t - at, previous);
        else pose(at, previous);
        edgeAt(previous, u, old).sub(weapon.position).applyQuaternion(inverse);
        const phase = s * 6.269 - 6.391 * time + k * 1.965;
        const wave = sin(phase) + 0.27 * sin(2.47 * phase);
        const ripple = sin(2.36 * phase + 0.91 * k);
        const envelope = Math.max(0, sin(s * PI)) ** 0.486;
        const knot = ease(0, 0.197, s);
        const count =
          rise *
          power *
          (second ? 1.093 : 1) *
          (1 - skim * (k === 0 ? 0.284 : 0.127));
        const r = (0.112 + 0.689 * envelope + 0.114 * wave) * count * knot;
        const a =
          twist * (s * 2.35 - 1.29 + wave * 0.28) +
          (0.93 - time) * 2.92 +
          (k === 2 ? PI : 0);
        const w =
          breadth *
          power *
          params.width *
          (0.078 + 0.922 * envelope) *
          (1 + 0.291 * wave + 0.126 * ripple);
        const x0 =
          old.x + 0.318 * s * s * power + 0.094 * wave * envelope * power;
        const y0 = old.y + 0.29 * width * knot;
        const z0 = old.z;
        for (let j = 0; j <= rows; j++) {
          const v = 1 - j / rows;
          const c = v - 0.5;
          const phi = a + c * w * (0.87 + 0.15 * wave);
          const bump = w * (c + 0.082 * sin(5.16 * v + 0.61 * phase));
          const level =
            (r + 0.023 * knot * power) * (0.984 + 0.048 * ripple * c);
          const x = x0 + knot * (bump * 0.51 + 0.16 * s * wave * w);
          const y =
            y0 +
            (0.081 * wave * power - 0.113 * width) * knot -
            level * cos(phi) +
            bump * knot;
          const z = z0 + level * sin(phi) + 0.36 * bump * cos(a) * knot;
          pos.setXYZ(
            i + j * (columns + 1),
            i ? x : u * length,
            i ? y : back - width,
            i ? z : 0,
          );
        }
      }
      pos.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  }
  // At the bottom of the shorter runlet the first large bead tears loose.
  // Cache the attachment in world space while the source is still present.
  const rand = random(19455),
    needle = new T.Group(),
    p = new T.Vector3();
  const runoff = [];
  for (let i = 0; i < 18; i++) {
    const t = 0.743 + 0.327 * rand();
    pose(t, needle);
    draw(t, defaults, needle);
    const mesh = channels[i % 3 === 2 ? 0 : 1];
    if (!mesh.visible) continue;
    const pos = mesh.geometry.attributes.position;
    const start = 17 + Math.floor(rand() * 31);
    const origin = new T.Vector3(0, Infinity, 0);
    for (let x = start; x < start + 21; x++)
      for (let y = 0; y <= rows; y += 3) {
        p.fromBufferAttribute(pos, x + y * (columns + 1))
          .applyQuaternion(needle.quaternion)
          .add(needle.position);
        if (p.y < origin.y) origin.copy(p);
      }
    const v = new T.Vector3(
      0.52 + 1.69 * rand(),
      -1.17 - 1.81 * rand(),
      1.34 * (rand() - 0.482),
    );
    const size = 0.012 + 0.019 * rand();
    for (let j = 0; j < 3; j++)
      runoff.push({
        t: t + 0.006 * j,
        p: origin.clone(),
        v: v.clone().multiplyScalar(1 - 0.139 * j),
        life: 0.261 + 0.204 * rand(),
        width: size / (1 + 0.863 * j),
      });
  }
  return { draw, runoff };
}
