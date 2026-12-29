import * as T from "three";
import { brine } from "./brine";
import { sin, cos, PI, ease, clamp } from "./motion";
import { lakePlane } from "./surface";
import type { Options } from "./torrent";

// Blade-relative heads keep feeding the face of the wave. The independent
// peaks below overtake the falling side and continue moving after the cut.
// Reference time, station, speed, span, blade fraction, signed radius, phase.
const inrush = [
  [0, 0.023, 0, 1.464, 0.293, -0.489, 1.73],
  [0, 0.104, 0, 1.056, 0.543, 0.452, 3.14],
  [0, 0.047, 0, 1.722, 0.804, 0.597, 4.76],
  [0, 0.234, 0, 1.846, 0.128, -0.289, 6.32],
];
const first = [
  ...inrush,
  [1.687, 1.21, 2.19, 1.19, 0.37, -0.728, 0.673],
  [1.807, 2.02, 1.48, 1.65, 0.61, 0.79, 2.84],
  [2.07, 2.78, 1.31, 1.819, 0.284, -0.664, 3.33],
  [2.14, 3.38, 1.469, 1.54, 0.64, 0.698, 5.74],
  [2.33, 4.36, 0.861, 1.643, 0.672, -0.816, 7.07],
];
const second = [
  ...inrush,
  [3.237, 0.766, 1.432, 1.1, 0.64, 0.715, 3.33],
  [3.418, 1.729, 1.681, 1.759, 0.551, -0.61, 1.68],
  [3.81, 2.511, 2.36, 1.479, 0.741, 0.659, 0.197],
  [4.011, 3.559, 1.29, 1.453, 0.373, -0.583, 4.08],
  [4.11, 4.192, 2.63, 1.831, 0.562, 0.874, 0.97],
  [4.351, 5.61, 1.74, 1.617, 0.364, -0.884, 1.419],
  [4.626, 7.471, 1.58, 1.833, 0.447, -0.941, 2.573],
  [4.768, 8.964, 4.05, 1.122, 0.49, -0.87, 2.841],
  [4.876, 8.631, 1.47, 1.39, 0.551, 0.62, 3.76],
  [5.02, 9.221, 1.76, 1.57, 0.224, -0.716, 4.367],
];

const columns = 64,
  rows = 16;
function tongue() {
  const geometry = new T.PlaneGeometry(1, 1, columns, rows);
  (geometry.attributes.position as T.BufferAttribute).setUsage(
    T.DynamicDrawUsage,
  );
  const material = new T.ShaderMaterial({
    userData: { tideSurface: true },
    side: T.DoubleSide,
    uniforms: { advect: { value: 0 }, seed: { value: 0 }, power: { value: 0 } },
    vertexShader: `
      varying vec2 st;
      varying float height;
      varying vec3 N;
      void main(){
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        height=${lakePlane};
        st=uv;N=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      varying float height;
      varying vec3 N;
      uniform float advect,seed,power;
      ${brine}
      void main(){
        float x=st.x+advect;
        float y=st.y;
        float arc=sin(3.141593*st.x);
        float roll=sin(8.47*x+seed+1.37*y);
        float beat=cos(14.7*x-seed-.419*y);
        vec2 cell=vec2(13.7*x,3.2*y)+seed;
        float shade=noise(cell*vec2(.367,1.2)+.36*roll);
        float f=ridge(cell+.43*shade,advect*2.74);
        float b=noise(3.3*cell+f*1.93);
        float mottled=noise(cell*7.3+vec2(f,b)*2.63);
        float edge=.717+.074*roll-.103*beat+.113*shade+.193*(f-.5)+.079*(b-.5);
        float wet=1.-smoothstep(.073,.254,height);
        float sheen=clamp(abs(N.z)*inversesqrt(max(dot(N,N),.000001)),0.,1.);
        float d=y-edge;
        float foam=.62*f+.21*b+.17*mottled;
        float turn=y+.162*roll+.091*beat+.19*(shade-.5);
        float trough=.145+.09*beat;
        vec3 c=mix(navy,blue,cut(turn,trough));
        c=mix(c,vec3(.113,.552,.821),cut(turn,.271));
        c=mix(c,glass,cut(turn,.398));
        c=mix(c,blue,cut(turn,.542));
        c=mix(c,navy,cut(turn,.617));
        c=mix(c,ink,line(turn-trough,.013+.007*roll));
        c=mix(c,ink,line(turn-.377,.009+.006*beat));
        c=mix(c,glass,line(turn-.319,.029+.021*beat));
        c*=.824+.176*sheen+.098*shade;
        c=mix(c,rim,line(turn-.424,.018+.014*roll));
        c=mix(c,pearl,line(turn-.46,.007+.005*beat));
        c=mix(c,ink,1.-smoothstep(.018,.047,y));
        float curl=d+.118*roll+.327*(f-.5)+.102*b+.49*wet+.039+.052*beat;
        c=mix(c,ink,cut(curl,-.157));
        c=mix(c,vec3(.283,.701,.882),cut(curl,-.128));
        c=mix(c,vec3(.68,.821,.933),cut(curl,-.082));
        c=mix(c,pearl,cut(curl,-.044));
        c=mix(c,pearl,cut(foam+.157*y,.86));
        float erosion=d+.081*(mottled-.48)+.231*(foam-.49)+.074*(1.-arc)+.34*(1.-power);
        float tear=foam+.226*edge+.069*beat+.13*wet+.421*(1.-power)+.077*(1.-arc);
        c=mix(c,ink,cut(erosion,-.019));
        c=mix(c,pearl,cut(erosion,-.098)*(1.-cut(erosion,-.025)));
        c=mix(c,ink,cut(tear,.992));
        c=mix(c,pearl,wet*cut(foam,.487));
        float a=.797+.194*smoothstep(.08,.39,y);
        float seam=abs(y-.393+.092*roll-.065*beat)-max(0.,.046+.061*roll-.028*beat);
        seam+=.091*(foam-.439)+.032*(mottled-.541);
        c=mix(c,ink,1.-smoothstep(.004,.016,seam));
        c=mix(c,rim,line(seam-.019,.006));
        if(height<-.027||erosion>.0||tear>1.031||st.x>.994||seam<0.)discard;
        gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2))*a,a);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

// The base of each breaker follows the actual deflected surface by bilinear
// interpolation. Its cross section turns past vertical and falls back into it.
export function rollers(parent: T.Mesh<T.PlaneGeometry>, returning = false) {
  const { widthSegments: n, heightSegments: m } = parent.geometry.parameters;
  const source = parent.geometry.attributes.position;
  const specs = returning ? second : first;
  const lips = specs.map((spec) => {
    const mesh = tongue();
    mesh.material.uniforms.seed.value = spec[6];
    parent.add(mesh);
    return mesh;
  });
  const scratch = new T.Vector3(),
    other = new T.Vector3();
  function sample(u: number, v: number, out: T.Vector3) {
    const x = clamp(u) * n,
      y = (1 - clamp(v)) * m;
    const i = Math.min(Math.floor(x), n - 1),
      j = Math.min(Math.floor(y), m - 1);
    const index = i + j * (n + 1);
    out
      .fromBufferAttribute(source, index)
      .lerp(scratch.fromBufferAttribute(source, index + 1), x - i);
    other
      .fromBufferAttribute(source, index + n + 1)
      .lerp(scratch.fromBufferAttribute(source, index + n + 2), x - i);
    return out.lerp(other, y - j);
  }
  const origin = new T.Vector3(),
    across = new T.Vector3(),
    front = new T.Vector3(),
    path = new T.Vector3(),
    p = new T.Vector3();
  function draw(
    t: number,
    head: number,
    span: number,
    power: number,
    params: Options,
  ) {
    for (let k = 0; k < lips.length; k++) {
      const [ref, station, rate, run, level, amp, seed] = specs[k];
      const mesh = lips[k];
      const offset = ref === 0 ? station : head - station - (t - ref) * rate;
      const start = offset,
        stop = offset + run;
      const gather = returning ? ease(3.114, 3.476, t) : 1;
      const overlap = Math.min(span, stop) - Math.max(0, start);
      // A new roller catches up from behind the blade. It must first
      // leave the edge before taking the full weight of the fold.
      const rise =
        !returning || ref === 0 ? 1 : ease(ref - 0.087, ref + 0.124, t);
      const life = ease(0.028, 0.432, overlap) * power * gather * rise;
      mesh.visible = life > 0.002 && start < span && stop > 0.0;
      if (!mesh.visible) continue;
      const { uniforms } = mesh.material;
      const advect = t * (ref === 0 ? 1.17 : 0.439);
      uniforms.advect.value = advect + (start - offset) / run;
      uniforms.power.value = life;
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i <= columns; i++) {
        const u = i / columns;
        const distance = start + (stop - start) * u;
        const s = distance / span;
        const x = (distance - offset) / run;
        const phase = 6.37 * (x + advect) + seed;
        const roll = sin(phase) + 0.362 * cos(phase * 1.92 - seed);
        const station = level + 0.094 * roll + 0.119 * (x - 0.41) * cos(seed);
        sample(s, station, origin);
        across
          .subVectors(sample(s, 0.986, p), sample(s, 0.061, front))
          .normalize();
        path
          .subVectors(
            sample(s - 0.023, station, p),
            sample(s + 0.023, station, front),
          )
          .normalize();
        front.crossVectors(path, across).multiplyScalar(0.369);
        front.y += 0.384;
        front.z += 0.883;
        front.normalize();
        const shape = Math.pow(Math.max(0, sin(PI * clamp(x))), 0.822);
        const opening = returning ? 0 : 1 - ease(1.818, 2.103, t);
        const pinch =
          ease(0.018 + 0.167 * opening, 0.417 + 0.228 * opening, distance) *
          (1 - ease(0.628, 0.954, s));
        const decay = returning
          ? 1 -
            0.26 * ease(0.33, 0.786, distance) * (1 - ease(1.9, 2.87, distance))
          : 1;
        const weight = shape * pinch * life * (0.659 + 0.138 * roll) * decay;
        const radius = amp * weight * params.width;
        const range = Math.abs(amp) * weight * params.foam;
        const crest = 2.84 + 0.937 * sin(phase * 0.69 + seed) + 0.299 * roll;
        for (let j = 0; j <= rows; j++) {
          const y = 1 - j / rows;
          const a = crest * y;
          const knuckle =
            sin(phase * 3.1 + 4.72 * y) + 0.6 * cos(phase * 5.73 + seed);
          const h =
            range * (0.546 * (1 - cos(a)) - 0.097 + 0.059 * knuckle * y);
          const w = radius * (0.86 * sin(a) + 0.617 * y + 0.041 * knuckle);
          const rush =
            range * (0.328 * y * y - 0.063 * cos(a) + 0.067 * y * knuckle);
          p.copy(origin)
            .addScaledVector(across, w)
            .addScaledVector(front, h)
            .addScaledVector(path, rush);
          p.y -= 0.149 * range * y * y;
          pos.setXYZ(i + j * (columns + 1), p.x, p.y, p.z);
        }
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  }
  return draw;
}
