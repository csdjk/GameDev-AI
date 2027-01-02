import * as T from "three";
import { brine } from "../../tide-cut/src/brine";
import { clamp, ease } from "../../tide-cut/src/motion";
import type { createFighter } from "./fighter";
import type { WaterSettings } from "./index";

const { sin, cos, PI, max } = Math;
export const V = T.Vector3;

// Bake only the sweep intervals. A path evaluated at a fractional frame never
// depends on the previous RAF, including after a seek or a change of speed.
export function bladeSamples(fighter: ReturnType<typeof createFighter>) {
  const track = new Map<number, T.Vector3[]>();
  const rate = 8;
  for (const [a, b] of [
    [36, 46],
    [49, 60],
    [76, 86],
  ]) {
    for (let i = a * rate; i <= b * rate; i++) {
      fighter.pose(i / rate);
      fighter.sword.updateWorldMatrix(true, false);
      track.set(
        i,
        [new V(0.38, 0, 0), new V(4.12, 0.264, 0)].map((p) => p.applyMatrix4(fighter.sword.matrixWorld)),
      );
    }
  }
  const end = new V();
  return (f: number, t: number, out: T.Vector3) => {
    const n = f * rate,
      a = track.get(Math.floor(n))!,
      b = track.get(Math.ceil(n))!,
      mix = n % 1;
    out.lerpVectors(a[0], b[0], mix);
    end.lerpVectors(a[1], b[1], mix);
    return out.lerp(end, t);
  };
}

export type Blade = ReturnType<typeof bladeSamples>;
export const sweeps = [
  { start: 38.35, launch: 39.12, stop: 43.25, burst: 2.95, carry: 0, dissolve: 50.7, end: 59 },
  { start: 51.25, launch: 52.16, stop: 55.45, burst: 3, carry: 0.34, dissolve: 62, end: 75.5 },
  { start: 78.35, launch: 79.1, stop: 84.1, burst: 9, carry: 0.53, dissolve: 92, end: 108 },
];
// The front of the released surge moves much faster than the arm. Use
// the inverse of the same curve to anchor the foam and the airborne drops.
export function front(i: number, frame: number) {
  const s = sweeps[i];
  const t = clamp((frame - s.launch) / (s.stop - s.launch));
  return s.carry * t + (1 - s.carry) * (1 - (1 - t) ** s.burst);
}
const stamps = sweeps.map((s, i) => {
  const points = new Float32Array(257);
  let k = 0,
    previous = 0;
  for (let j = 1; j <= 1024; j++) {
    const position = front(i, s.launch + ((s.stop - s.launch) * j) / 1024);
    while (k <= 256 && k / 256 <= position) {
      const fraction = (k / 256 - previous) / (position - previous);
      points[k++] = s.launch + ((s.stop - s.launch) * (j - 1 + fraction)) / 1024;
    }
    previous = position;
  }
  points[256] = s.stop;
  return points;
});
export function releaseFrame(i: number, u: number) {
  const t = 256 * clamp(u);
  return T.MathUtils.lerp(stamps[i][Math.floor(t)], stamps[i][Math.ceil(t)], t % 1);
}
export function energy(frame: number, i: number) {
  const { start, stop, dissolve, end } = sweeps[i];
  return ease(start, stop - 2, frame) * (1 - ease(dissolve, end, frame));
}

const cross = new V(),
  source = new V();
export function section(blade: Blade, i: number, u: number, frame: number, p: T.Vector3, outward: T.Vector3) {
  const s = sweeps[i],
    vertical = i === 2;
  const stamp = Math.min(frame, s.start + (s.stop - s.start) * u);
  const age = max(0, frame - releaseFrame(i, u));
  // For the first few samples keep the jet on the steel. The blade reverses
  // before its wake drains, and the released wave keeps its angular momentum.
  const drift = ease(s.launch - 0.17, s.launch + 0.83, frame);
  const move = 1 - Math.exp(-age * 0.22);
  const t = frame / 30;
  if (!vertical) {
    const sign = i === 0 ? -1 : 1;
    const a = (i === 0 ? 3.03 : -3.66) + sign * (u * (i === 0 ? 5.61 : 5.81) + move * 0.37);
    const r = 4.02 + move * (i === 0 ? 0.28 : 0.62) + 0.1 * sin(3 * a - 3 * t);
    p.set(
      r * cos(a) - (i === 0 ? 0.43 : 0.31),
      (i === 0 ? 1.29 : 1.13) +
        (i === 0 ? -0.58 : 0.85) * sin(a) +
        0.08 * sin(a * 2 + 3.6 * t) -
        0.025 * max(0, age - 7),
      r * sin(a) + 0.17,
    );
    // Bank the face of the wave outwards, then let the top fold back.
    const lift = 0.54 + 0.43 * sin(2 * a + 1.4 * t) - 0.38 * sin(a);
    outward.set(cos(a), lift, sin(a)).normalize();
  } else {
    const a = -0.55 + u * (3.03 + 0.47 * ease(82.4, 95, frame));
    const r = 5.08 + 0.26 * move;
    p.set(
      0.16 + r * cos(a),
      2.45 + (4.06 + 0.13 * move) * sin(a) - 0.32 * (1 - ease(0, 0.14, u)),
      -0.9 * cos(a) - 0.67 - 0.31 * sin(a),
    );
    outward.set(cos(a), sin(a), -0.2 * cos(a) + 0.14 * sin(a)).normalize();
  }
  blade(stamp, 0.97, source);
  blade(stamp, 0.2, cross);
  cross.subVectors(source, cross).normalize();
  p.lerp(source, 1 - drift);
  outward.lerp(cross, 1 - drift).normalize();
  p.y = max(0.08, p.y);
  return age;
}

export const vertexShader = `
  varying vec2 st;
  void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
`;

// The dark outline, twin speed lines, turquoise facets and broken white cap
// share one set of travelling coordinates. The cuts open lengthways as the
// water sheds its momentum, leaving separate strands instead of fading a disc.
export const fragmentShader = `
  varying vec2 st;
  uniform float flow, drain, layer, flash;
  ${brine}
  void main(){
    float x=st.x, y=st.y;
    float u=9.*x-flow-1.61*layer;
    float longWave=sin(u*1.57+.86*sin(u*3.12));
    float eddy=noise(vec2(u*1.52, y*5.4+flow));
    float edge=noise(vec2(u*5.7, y*11.3));
    float lip=.035*longWave+.042*(eddy-.5);
    float v=y+lip+.028*(edge-.5);
    float tooth=noise(vec2(u*2.13+flow*.51,y*13.));
    float vanish=drain*1.49-tooth*.56-.72*eddy+.25*(1.-x);
    float d=min(min(v-.08,.925-v),.22-vanish);
    d=min(d,.68-abs(layer)*(.51+.29*sin(2.08*u)+.28*eddy));
    if(d<0.) discard;
    float run=sin(u*1.96+y*5.);
    float inside=v+.042*run+.052*(tooth-.50);
    vec3 c=waterColour(u*.32,v,flow*.36,.76,.25);
    vec3 deep=vec3(.008,.018,.34), mid=vec3(.008,.169,.93);
    vec3 sky=vec3(.012,.74,1.);
    float facet=.46+.09*longWave-.13*sin(.75*u);
    vec3 band=mix(deep,mid,cut(inside,.19));
    band=mix(band,sky,cut(inside,facet));
    band=mix(band,mid,cut(inside,.73-.08*run));
    c=mix(c,band,.9);
    c=mix(c,ink,line(inside-.19,.025));
    c=mix(c,navy,line(inside-facet,.022));
    c=mix(c,sky,line(inside-.24,.019+.019*run));
    c=mix(c,pearl,line(inside-facet-.054,.014+.016*longWave));
    c=mix(c,pearl,line(v-.117,.016));
    float foam=v+.1*tooth+.14*eddy+.046*edge-.081*run;
    c=mix(c,ink,cut(foam,.934));
    c=mix(c,rim,cut(foam,.957));
    c=mix(c,pearl,cut(foam,.984));
    c=mix(c,pearl,line(inside-.63,.009)*cut(run,.1));
    c=mix(c,mix(deep,sky,cut(v,.44)),abs(layer)*.79);
    c=mix(ink,c,cut(d,.024));
    vec3 pigment=c*c*vec3(.79,.86,1.13);
    float speed=line(v-.83,.016)+.5*line(v-.805,.008);
    float milk=smoothstep(.63,.91,c.r);
    vec3 white=vec3(.91,1.,1.08);
    vec3 kick=(.09+flash)*(.035+2.5*speed+.59*milk)*vec3(.024,.46,1.3);
    gl_FragColor=vec4(pigment+milk*white+kick*(1.-drain)*cut(d,.038),1.);
  }`;

export function makeStream(blade: Blade, i: number, settings: WaterSettings, strand = 0) {
  const sweep = sweeps[i],
    vertical = i === 2;
  const count = 120,
    rows = 6;
  const geo = new T.PlaneGeometry(1, 1, count, rows);
  const pos = geo.getAttribute("position") as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const uniforms = {
    flow: { value: 0 },
    drain: { value: 0 },
    flash: { value: 0 },
    layer: { value: [0, -0.82, 0.82][strand] },
  };
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: T.DoubleSide }),
  );
  mesh.frustumCulled = false;
  const p = new V(),
    outward = new V(),
    point = new V(),
    axis = new V(),
    last = new V(),
    dir = new V();
  function draw(f: number) {
    const life = f - sweep.start;
    const drain = ease(sweep.dissolve, sweep.end, f);
    const tail =
      (vertical ? ease(96, 106, f) * 0.52 : ease(sweep.launch + 0.6, sweep.end, f) * 0.6) + strand * 0.036;
    const head = front(i, f - 0.13 * strand) - 0.034 * strand;
    mesh.visible = f < sweep.end && head > tail + 0.001;
    if (!mesh.visible) return;
    uniforms.flow.value = life * 0.184;
    uniforms.drain.value = drain;
    uniforms.flash.value = (1 - ease(1.3, 6.75, life)) * (vertical ? 1.3 : 1);
    for (let k = 0; k <= count; k++) {
      const along = k / count,
        u = tail + along * (head - tail);
      const age = section(blade, i, u, f, p, outward);
      if (k === 0) {
        section(blade, i, u + 0.001, f, last, axis);
        dir.subVectors(last, p);
      } else dir.subVectors(p, last);
      last.copy(p);
      axis.crossVectors(dir, outward).normalize();
      const w = sin(PI * along);
      const taper = Math.pow(max(0, w), 0.43);
      const roll = sin(23 * u - 0.31 * life);
      let width =
        settings.waveWidth *
        (vertical ? 2.83 : 1.74) *
        (0.89 + 0.103 * roll + 0.042 * sin(49 * u - life * 0.38)) *
        (0.81 + 0.19 * ease(0, 1.9, age)) *
        (1 - drain * 0.5);
      if (strand) {
        const turn = 14 * u - life * 0.21 + 3 * strand;
        const offset = vertical
          ? 0.47 * width * taper * cos(turn)
          : (strand === 1 ? -1 : 1) *
            (0.32 * width * taper + 0.16 + 0.25 * sin(12 * u - 0.2 * life + 2.6 * strand));
        p.addScaledVector(outward, offset);
        p.addScaledVector(axis, vertical ? 0.27 * width * sin(turn) : 0.35 * sin(11 * u + strand - 0.19 * life));
        width *= vertical ? 0.29 : strand === 1 ? 0.24 : 0.17;
      }
      // A broad leading end feeds into the dragon's neck.
      width *=
        vertical && !strand
          ? max(
              taper,
              0.76 * settings.dragonScale * ease(0.35, 0.89, along) * ease(0, 2, age) * (1 - ease(94, 100, f)),
            )
          : taper;
      for (let j = 0; j <= rows; j++) {
        const y = 0.5 - j / rows;
        point.copy(p).addScaledVector(outward, y * width);
        point.addScaledVector(axis, (0.25 - 1.38 * y * y) * width * (0.45 + 0.26 * roll));
        pos.setXYZ(k + j * (count + 1), point.x, max(0.012, point.y), point.z);
      }
    }
    pos.needsUpdate = true;
  }
  return { mesh, draw };
}

// A short sheet follows the cutting edge out to the detached crest. Sample
// both ends in world space, including when the wrist turns towards the camera.
export function makeFan(blade: Blade) {
  const count = 52,
    rows = 6;
  const geo = new T.PlaneGeometry(1, 1, count, rows);
  const pos = geo.getAttribute("position") as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const flow = { value: 0 },
    strength = { value: 0 };
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: { flow, strength },
      vertexShader,
      fragmentShader: `
      varying vec2 st;
      uniform float flow,strength;
      ${brine}
      void main(){
        float x=st.x,y=st.y;
        float vane=noise(vec2(x*6.+y*1.4,y*11.-flow));
        float lip=noise(vec2(x*2.+flow,y*2.2));
        float shear=x+.23*vane+.18*lip+.3*y;
        float mist=smoothstep(.58,1.2,shear);
        float streak=sin(35.*y-1.7*flow+lip*5.);
        float inkEdge=cut(.62*vane+.45*lip+.14*streak,.62);
        float foam=line(shear-.94,.025)+line(y-.72-.1*lip,.026);
        float light=smoothstep(.82,.97,x);
        vec3 wash=mix(vec3(.003,.12,.54),vec3(.004,.73,1.75),inkEdge);
        wash+=vec3(.72,1.4,1.7)*(light+foam);
        float rim=1.-smoothstep(.87,.995,x-.17*(vane-.5));
        float mask=smoothstep(.0,.22,x)*smoothstep(0.,.16,y)*rim;
        gl_FragColor=vec4(wash,mask*strength*mist*(.26+.53*inkEdge+.17*light));
      }`,
      side: T.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      transparent: true,
    }),
  );
  mesh.frustumCulled = false;
  const edge = new V(),
    crest = new V(),
    outward = new V(),
    point = new V();
  function draw(f: number) {
    const i = sweeps.findIndex((s) => f > s.launch && f < s.stop + 0.3);
    mesh.visible = i !== -1;
    if (!mesh.visible) return;
    const s = sweeps[i];
    flow.value = (f - s.launch) * 0.65;
    strength.value = ease(s.launch, s.launch + 0.64, f) * (1 - ease(s.stop - 1.6, s.stop + 0.3, f));
    for (let k = 0; k <= count; k++) {
      const lag = (1 - k / count) * (i === 2 ? 1.5 : 1.09);
      const t = Math.max(s.launch, f - lag);
      const u = front(i, t);
      blade(t, 0.78 + (0.22 * k) / count, edge);
      section(blade, i, u, f, crest, outward);
      for (let j = 0; j <= rows; j++) {
        const h = 1 - j / rows;
        point.lerpVectors(edge, crest, h).addScaledVector(outward, -0.42 * h * (1 - h));
        const curl = h * (1 - h) * (0.48 + (0.52 * k) / count);
        if (i === 2) point.x += 1.95 * curl;
        else point.z += curl * (i === 0 ? 1.71 : -1.71);
        pos.setXYZ(k + j * (count + 1), point.x, point.y, point.z);
      }
    }
    pos.needsUpdate = true;
  }
  return { mesh, draw };
}

export function makeEdge(blade: Blade) {
  const count = 36,
    geo = new T.PlaneGeometry(1, 1, count, 1);
  const pos = geo.getAttribute("position") as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: `
      varying vec2 st;
      void main(){
        float k=st.x*st.x, v=st.y;
        float hot=smoothstep(.86,1.,v)*k;
        gl_FragColor=vec4(mix(vec3(.018,.26,.94),vec3(.81,1.,1.),hot), k*v*.73);
      }`,
    blending: T.AdditiveBlending,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    forceSinglePass: true,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const p = new V();
  function draw(f: number) {
    const s = sweeps.find((s) => f >= s.start - 0.3 && f <= s.stop + 1.4);
    mesh.visible = !!s;
    if (!s) return;
    for (let k = 0; k <= count; k++) {
      const t = max(s.start - 0.3, f - (1 - k / count) * 1.4);
      for (let j = 0; j < 2; j++) {
        blade(t, j === 0 ? 1 : 0.08, p);
        pos.setXYZ(k + j * (count + 1), p.x, p.y, p.z);
      }
    }
    pos.needsUpdate = true;
  }
  return { mesh, draw };
}
