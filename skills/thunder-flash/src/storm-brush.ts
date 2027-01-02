import * as T from "three";
import { ease } from "../../tide-cut/src/motion";
import type { Ink } from "./strokes";
import type { FlashSettings } from "./index";

// A strip swept in stage coordinates. The first edge is the cutting lip,
// the second edge is the torn, translucent back of the blade. The same
// geometry is seen by the studio camera and the floor mirror.
export function stormBrush(ink: Ink, settings: FlashSettings) {
  const geometry = new T.BufferGeometry();
  const data = new T.InterleavedBuffer(new Float32Array(3072 * 7), 7).setUsage(T.DynamicDrawUsage);
  const indices = new T.BufferAttribute(new Uint16Array(1536 * 6), 1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("position", new T.InterleavedBufferAttribute(data, 3, 0));
  geometry.setAttribute("paint", new T.InterleavedBufferAttribute(data, 4, 3));
  geometry.setIndex(indices);
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { time }, transparent: true, premultipliedAlpha: true,
    depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute vec4 paint;
      varying vec4 brush;
      void main(){
        brush=paint;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec4 brush;
      void main(){
        float u=brush.x, v=brush.y;
        float nib=abs(fract(u*7.3-time*.079+v*.56)-.5);
        float crack=abs(fract(u*19.+.29*time+v*.42+nib)-.5);
        float cut=v+.39*nib+.24*crack;
        float mask=1.-smoothstep(.91,.98,cut);
        float grain=1.-smoothstep(.015,.045,abs(fract(v*3.+u*1.3+time*.05)-.5));
        mask*=1.-.85*grain*smoothstep(.16,.46,v);
        vec3 deep=vec3(.009,.035,.24),edge=vec3(.024,.46,2.64);
        if(brush.z>3.5){ deep=vec3(.088,.006,.31);edge=vec3(.62,.11,3.9); }
        else if(brush.z>2.5){ deep=vec3(.025,.002,.014);edge=vec3(1.87,.012,.04); }
        else if(brush.z>1.5){ deep=vec3(.63,.07,.002);edge=vec3(2.,.79,.009); }
        vec3 shade=mix(edge,deep,smoothstep(.43,.49,cut));
        shade=mix(shade,vec3(2.81,3.61,4.8),1.-smoothstep(.03,.09,v));
        float alpha=mask*brush.w*(1.-.38*v);
        gl_FragColor=vec4(shade*alpha,alpha);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = "Thunder cutting planes";
  let count = 0, n = 0;
  const p = new T.Vector3(), spine = new T.Vector3(), fork = new T.Vector3();
  const { sin, cos, PI } = Math;
  function vertex(a: T.Vector3, u: number, v: number, color: number, strength: number) {
    const i = count++ * 7;
    a.toArray(data.array, i);
    data.array[i + 3] = u;
    data.array[i + 4] = v;
    data.array[i + 5] = color;
    data.array[i + 6] = strength;
  }
  function pair(a: T.Vector3, b: T.Vector3, u: number, color: number, strength: number, first: boolean) {
    const i = count;
    if (i + 2 > data.count) throw Error("Thunder blade strip capacity exceeded");
    vertex(a, u, 0, color, strength);
    vertex(b, u, 1, color, strength);
    if (first) return;
    indices.setX(n++, i - 2); indices.setX(n++, i - 1); indices.setX(n++, i);
    indices.setX(n++, i); indices.setX(n++, i - 1); indices.setX(n++, i + 1);
  }
  // Seeded micro-branches remain attached even when the main curve moves.
  // Amount scales their intensity and density without reseeding the shape.
  function branch(root: T.Vector3, seed: number, size: number, power: number, color: number) {
    const density = T.MathUtils.clamp((settings.branches - (0.7 + 0.65 * sin(seed * 37.4))) * 3.8 + 0.4, 0, 1);
    if (!density || !settings.branches || power < 0.015) return;
    const a = seed * 2.47;
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      const k = size * (t - (i === 3 ? 0.28 : 0));
      fork.set(root.x + k * cos(a), Math.max(0.014, root.y + k * sin(a) + size * 0.081 * sin(i * 7.7)),
        root.z + 0.36 * t * sin(a * 0.61));
      ink.point(fork, 0.034 * settings.boltWidth * (1 - t), power * density * (1 - 0.86 * t), color, i === 0);
    }
  }
  function arc(origin: T.Vector3, axis: T.Vector3, tangent: T.Vector3, span: number,
    depth: number, width: number, power: number, color: number, seed: number) {
    if (power <= 0.002) return;
    for (let i = 0; i <= 44; i++) {
      const u = i / 44, t = u * 2 - 1, taper = sin(PI * u);
      const teeth = 0.94 + 0.16 * sin(seed + i * 7.3) + 0.16 * sin(21 * u - time.value);
      p.copy(origin).addScaledVector(tangent, span * t).addScaledVector(axis, -depth * t * t);
      p.y = Math.max(0.022, p.y);
      spine.copy(p).addScaledVector(axis, -width * taper * teeth * settings.boltWidth);
      spine.y = Math.max(0.022, spine.y);
      pair(p, spine, u, color, power * ease(0, 0.19, taper), i === 0);
      p.addScaledVector(axis, 0.046 * sin(i * 17.3 + seed) * taper);
      ink.point(p, settings.boltWidth * (0.018 + width * 0.12) * teeth * taper, power * taper, color, i === 0);
      if (i % 9 === 4) branch(p, seed + i, 0.6, power, color);
    }
  }
  // Travelling discharge with a dominant kink at each short reversal.
  function bolt(start: T.Vector3, end: T.Vector3, width: number, strength: number, color: number, seed: number) {
    if (strength < 0.002) return;
    const sign = Math.sign(end.x - start.x);
    const t = time.value;
    for (let i = 0; i <= 30; ++i) {
      const u = i / 30, taper = sin(u * PI), phase = i * 2.73 + seed;
      const slip = i % 7 === 3 ? 0.095 : 0;
      p.lerpVectors(start, end, u - slip * taper);
      p.y += (0.16 * sin(17 * u + seed) + 0.076 * sin(phase + 0.43 * t) + slip * 1.33) * taper;
      p.x += (0.086 * cos(phase) + 0.14 * cos(26 * u + seed) - 0.05 * sign) * taper;
      p.z += 0.17 * sin(phase * 0.61) * taper;
      p.y = Math.max(0.014, p.y);
      ink.point(p, width * settings.boltWidth * (0.3 + 0.67 * taper) * (1 + 0.34 * sin(phase)),
        strength * (1 - 0.65 * u * u), color, i === 0);
      if (i % 8 === 5) branch(p, seed + i, 0.32 + 0.48 * taper, strength, color);
    }
  }
  return {
    mesh, pair, branch, arc, bolt,
    begin(f: number) { count = n = 0; time.value = f; },
    finish() {
      mesh.visible = n > 0;
      geometry.setDrawRange(0, n);
      if (!n) return;
      data.clearUpdateRanges();
      data.addUpdateRange(0, count * 7);
      data.needsUpdate = true;
      indices.clearUpdateRanges();
      indices.addUpdateRange(0, n);
      indices.needsUpdate = true;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
