import * as T from "three";
import type { createMeadow } from "./meadow";
import { randomStream, terrainHeight } from "./landscape";
import { falloutTime, falloutTarget } from "./woodland";

// Local plumes share the ground volume's 3D noise, palette and wind clock.
// The anchor and the noise sample stay in world space as the camera orbits.
const vertex = /* glsl */ `
attribute vec4 origin;
attribute vec3 shape;
varying vec3 delta, centre;
varying vec4 plume;
uniform vec2 flow;
uniform float gust;
void main(){
  centre=origin.xyz;
  plume=vec4(origin.w,shape);
  vec3 eye=cameraPosition-centre;
  vec3 right=normalize(vec3(eye.z,0.,-eye.x)+vec3(.000001,0.,0.));
  float h=uv.y*shape.x;
  delta=right*(uv.x-.5)*origin.w*2.+vec3(flow.x,0.,flow.y)*h*gust*.85;
  delta.y=h;
  gl_Position=projectionMatrix*viewMatrix*vec4(centre+delta,1.);
}`;
const fragment = /* glsl */ `
uniform highp sampler3D eddies;
uniform vec3 emberColor;
uniform float pulse, fireLight, gust;
uniform vec2 flow;
varying vec3 delta, centre;
varying vec4 plume;
void main(){
  float h=delta.y/plume.y;
  vec2 d=delta.xz-flow*delta.y*gust*.85;
  float r=length(d)/plume.x;
  if(r>.99)discard;
  vec3 pos=centre+delta;
  vec3 drift=vec3(flow.x*gust,1.,flow.y*gust);
  vec3 q=pos*2.2+vec3(0.,plume.w*19.,0.)-drift*pulse*2.8;
  vec3 roll=texture(eddies,q/32.).rgb-.5;
  vec3 curl=texture(eddies,(q*2.9+roll*1.74-drift*pulse*1.5)/32.).rgb-.5;
  float fine=texture(eddies,(q*6.3+curl*1.5-drift*pulse*3.)/32.).g-.5;
  vec2 bend=(roll.xz*.83+curl.xz*.34)*(.41+h);
  float cone=length(d/plume.x+bend);
  float t=.91-h*.79-cone*.86+.66*roll.y+.42*curl.y+.16*fine;
  float edge=(1.-smoothstep(.68,1.,r))*smoothstep(0.,.23,h)*(1.-smoothstep(.68,1.,h));
  float a=(.15*(1.-h)+.84*smoothstep(.055,.32,t))*edge*plume.z;
  vec3 color=emberColor*mix(vec3(.89,.23,.11),vec3(1.86,1.8,.85),smoothstep(.03,.38,t));
  color+=vec3(1.,.88,.19)*smoothstep(.29,.8,t);
  gl_FragColor=vec4(color*fireLight,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
type Emit = (
  x: number,
  y: number,
  z: number,
  kind: number,
  w: number,
  h: number,
  angle: number,
  opacity: number,
) => void;

export function crownFire(
  meadow: ReturnType<typeof createMeadow>,
  compact: boolean,
  pulse: T.IUniform<number>,
  gust: T.IUniform<number>,
  eddies: T.Data3DTexture,
) {
  const { trees, uniforms: u, values: v } = meadow;
  const quad = new T.PlaneGeometry(),
    geo = new T.InstancedBufferGeometry();
  geo.setIndex(quad.index);
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute("uv", quad.attributes.uv);
  const limit = compact ? 96 : 240;
  const data = new T.InstancedInterleavedBuffer(new Float32Array(limit * 7), 7);
  data.setUsage(T.DynamicDrawUsage);
  geo.setAttribute("origin", new T.InterleavedBufferAttribute(data, 4, 0));
  geo.setAttribute("shape", new T.InterleavedBufferAttribute(data, 3, 4));
  const material = new T.ShaderMaterial({
    uniforms: {
      pulse,
      gust,
      eddies: { value: eddies },
      flow: u.flow,
      emberColor: u.emberColor,
      fireLight: u.fireLight,
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.name = "Canopy fire";
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.visible = false;
  meadow.root.add(mesh);
  const random = randomStream(2957);
  const jets = Array.from({ length: 40 }, (_, i) => ({
    level: (i + 0.45 * random()) / 40,
    angle: i * 2.39996,
    seed: random(),
  }));
  const smooth = T.MathUtils.smoothstep;
  const destination = new T.Vector2();
  const active: typeof trees.stems = [];
  const byDistance = (a: (typeof trees.stems)[number], b: typeof a) =>
    a.base.distanceToSquared(eye) - b.base.distanceToSquared(eye);
  const eye = new T.Vector3();
  function update(camera: T.Vector3, reduced: boolean, put: Emit) {
    eye.copy(camera);
    active.length = 0;
    for (let i = 0; i < trees.count; i++) {
      const t = trees.stems[i];
      if (t.phase > 0 && t.phase < 1 && eye.distanceToSquared(t.base) < 3600)
        active.push(t);
    }
    // Prioritise close plumes only when there is a risk of saturating the pool.
    if (active.length * jets.length > limit) active.sort(byDistance);
    // Interleave primary and infill jets, so reaching capacity never
    // switches the entire forest to a different set of flames at once.
    let count = 0,
      debris = 0;
    const time = pulse.value,
      wind = u.flow.value;
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < active.length && count < limit; i++) {
        const { base, phase, height, seed, species, girth } = active[i];
        const dist = eye.distanceToSquared(base);

        const front = phase * 1.83;
        if (!pass && !reduced && v.fireSpread && v.fireSparks && dist < 625)
          for (let k = 0; k < 2; k++) {
            const remaining = (falloutTime(seed, k) - phase) * v.fireTreeTime;
            if (remaining <= 0 || remaining > 1) continue;
            falloutTarget(
              destination,
              active[i],
              k,
              wind,
              u.strength.value * v.fireWind,
            );
            const x = T.MathUtils.lerp(destination.x, base.x, remaining);
            const z = T.MathUtils.lerp(destination.y, base.z, remaining);
            const y = T.MathUtils.lerp(
              terrainHeight(destination.x, destination.y),
              base.y + height * 0.72,
              remaining * (2 - remaining),
            );
            put(x, y, z, 1, 0.095, 0.18, remaining * 8, 1 - remaining);
          }
        for (let j = pass; j < jets.length && count < limit; j += 2) {
          const { level, angle, seed: s } = jets[j];
          const age = front - 0.89 * level - 0.115 * s;
          if (age < 0 || age > 0.66) continue;
          const alpha =
            smooth(age, 0, 0.12) *
            (1 - smooth(age, 0.33, 0.66)) *
            (1 - smooth(dist, 1600, 3600));
          const high = smooth(level, species === 2 ? 0.21 : 0.32, 0.52);
          const span =
            species === 0
              ? 0.36 - 0.22 * level ** 3
              : species === 1
                ? 0.22 - 0.13 * level ** 3
                : 0.31 * (1 - level);
          const radius =
            height *
            (0.038 + high * span * u.canopyFill.value * (0.57 + 0.53 * s));
          const a = angle + seed * 6.28;
          const x = base.x + Math.cos(a) * radius * girth,
            y = base.y + level * height,
            z = base.z + Math.sin(a) * radius;
          const w = height * (0.071 + 0.109 * high) * (0.78 + 0.37 * s);
          let k = count++ * 7;
          data.array[k++] = x;
          data.array[k++] = y;
          data.array[k++] = z;
          data.array[k++] = w;
          data.array[k++] = w * (2.13 + 0.95 * s) * u.fireHeight.value;
          data.array[k++] = alpha;
          data.array[k] = s;
          if (debris >= limit || dist > 625) continue;
          const t = (time * (0.46 + 0.25 * s) + s * 31) % 1,
            f = Math.sin(t * Math.PI) * alpha;
          const dx = wind.x * gust.value * t,
            dz = wind.y * gust.value * t;
          if (j % 3 === 0 && v.fireSmoke > 0) {
            const width = w * (2 + 3 * t);
            put(
              x + dx * 5,
              y + w * 1.2 + 2.8 * t,
              z + dz * 5,
              0,
              width,
              width * 1.2,
              t,
              v.fireSmoke * f * 0.72,
            );
          }
          if (!reduced && s < 0.68 * v.fireSparks) {
            put(
              x + dx * 4,
              y + w + 2.1 * t,
              z + dz * 4,
              2,
              0.039,
              0.093,
              -dx,
              f,
            );
            if (high > 0.5 && j % 2 === 0)
              put(
                x + dx * 3 + 0.26 * Math.sin(a + t * 9),
                y + 0.2 - t * t * height * 0.8,
                z + dz * 3,
                5,
                0.11,
                0.18,
                a + 9 * t,
                f,
              );
          }
          debris++;
        }
      }
    mesh.visible = count > 0;
    geo.instanceCount = count;
    if (count) {
      data.clearUpdateRanges();
      data.addUpdateRange(0, count * 7);
      data.needsUpdate = true;
    }
  }
  return {
    update,
    dispose() {
      mesh.removeFromParent();
      material.dispose();
      geo.dispose();
    },
  };
}
