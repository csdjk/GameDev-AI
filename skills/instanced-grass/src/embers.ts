import { bladeFire } from "./blade-fire";
import { crownFire } from "./crown-fire";
import { fireVolume } from "./fire-volume";
import * as T from "three";
import { randomStream, terrainHeight } from "./landscape";
import type { createMeadow } from "./meadow";

// A single secondary stream for smoke, sword glints, ash and clippings.
const vertex = /* glsl */ `
attribute vec4 anchor, style;
varying vec2 coord;
varying vec3 effect;
void main(){
  vec2 q=uv*2.-1.;
  vec2 p=q*style.xy*.5;
  float a=style.z;
  p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  vec4 eye=viewMatrix*vec4(anchor.xyz,1.);
  eye.xy+=p;
  gl_Position=projectionMatrix*eye;
  coord=vec2(q.x,uv.y);
  effect=vec3(anchor.w,style.w,fract(13.71*anchor.x+5.3*anchor.z));
}`;

const fragment = /* glsl */ `
uniform vec3 emberColor, tipColor;
uniform float pulse;
varying vec2 coord;
varying vec3 effect;
void main(){
  float kind=effect.x, opacity=effect.y, seed=effect.z;
  float x=coord.x, y=coord.y;
  float t=pulse+seed*23.;
  vec3 rgb;
  float alpha;
  if(kind<.5){
    // Soft rolling smoke, with warm bounce near its base.
    vec2 p=vec2(x,2.*y-1.);
    float billow=.09*sin(8.*p.x+t)*sin(7.*p.y+.7*t);
    alpha=.42*pow(max(0.,1.-dot(p,p)+billow),2.);
    rgb=mix(vec3(.095,.072,.09),vec3(.34,.33,.36),y);
  }else if(kind<1.5){
    // The fourth component carries remaining life for loose sparks.
    float mask=1.-smoothstep(.08,.98,x*x+abs(2.*y-1.));
    alpha=mask*smoothstep(.0,.43,opacity);
    rgb=mix(emberColor*vec3(.83,.25,.23),vec3(1.7,.69,.117),opacity*opacity);
    opacity=min(1.,opacity*2.);
  }else if(kind<2.5){
    alpha=1.-smoothstep(.25,.94,x*x+abs(2.*y-1.));
    rgb=vec3(1.6,.8,.12)+emberColor;
  }else if(kind<3.5){
    alpha=1.-smoothstep(.7,1.,abs(x)+.6*y*y);
    rgb=(tipColor+vec3(.17,.125,.013))*(.72+1.6*seed)*(.65+.72*y);
  }else if(kind>4.5){
    alpha=1.-smoothstep(.64,.99,abs(x)+abs(y*2.-1.)*.81);
    rgb=mix(vec3(.071,.035,.021),emberColor*1.6,smoothstep(.2,.88,y));
  }else{
    alpha=1.-smoothstep(.24,.98,x*x+abs(2.*y-1.));
    rgb=vec3(.16,.115,.085);
  }
  gl_FragColor=vec4(rgb,clamp(opacity*alpha,0.,1.));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function emberPool(meadow: ReturnType<typeof createMeadow>, compact: boolean) {
  const { uniforms: u, scars, values: v } = meadow;
  const max = compact ? 470 : 900;
  const geo = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry();
  geo.setIndex(quad.index);
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute("uv", quad.attributes.uv);
  const stream = new T.InstancedInterleavedBuffer(new Float32Array(max * 8), 8);
  stream.setUsage(T.DynamicDrawUsage);
  geo.setAttribute("anchor", new T.InterleavedBufferAttribute(stream, 4, 0));
  geo.setAttribute("style", new T.InterleavedBufferAttribute(stream, 4, 4));
  const pulse = { value: 0 },
    gust = { value: 0 };
  const flame = bladeFire(meadow, compact);
  const volume = fireVolume(meadow, compact, pulse, gust);
  const crowns = crownFire(meadow, compact, pulse, gust, volume.noise);
  const mat = new T.ShaderMaterial({
    uniforms: {
      pulse,
      emberColor: u.emberColor,
      tipColor: u.tipColor,
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "Meadow embers";
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  meadow.root.add(mesh);
  let count = 0,
    cursor = 0,
    time = 0;
  const random = randomStream(2013);
  // Emit by swept distance, not one burst per rendered frame.
  let sparkCarry = 0,
    nextSpark = 0;
  const sparks = Array.from({ length: compact ? 32 : 68 }, () => ({
    age: 1,
    origin: new T.Vector3(),
    velocity: new T.Vector3(),
    seed: 0,
  }));
  const flicker = randomStream(710);
  const bits = Array.from({ length: compact ? 100 : 210 }, () => ({
    age: 2,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    seed: 0,
  }));
  function debris(x: number, z: number, amount: number, dx: number, dz: number) {
    const n = Math.min(20, Math.round(amount * v.cutDebris * 1.35));
    for (let i = 0; i < n; i++) {
      const b = bits[cursor++ % bits.length];
      b.age = 0;
      b.x = x + random() * 0.32 - 0.16;
      b.z = z + random() * 0.32 - 0.16;
      b.y = terrainHeight(b.x, b.z) + 0.23;
      b.seed = random();
      const push = 0.68 + random() * 1.72;
      b.vx = dx * push + random() * 1.95 - 0.975;
      b.vz = dz * push + random() * 1.95 - 0.975;
      b.vy = 1.25 + random() * 2.35;
    }
  }
  function put(
    x: number,
    y: number,
    z: number,
    kind: number,
    w: number,
    h: number,
    angle: number,
    opacity: number,
  ) {
    if (count >= max || opacity <= 0) return;
    const a = stream.array;
    let i = count++ * 8;
    a[i++] = x;
    a[i++] = y;
    a[i++] = z;
    a[i++] = kind;
    a[i++] = w;
    a[i++] = h;
    a[i++] = angle;
    a[i] = opacity;
  }
  function update(
    dt: number,
    camera: T.Camera,
    reduced: boolean,
    base: T.Vector3,
    tip: T.Vector3,
    sword: boolean,
    travel = 0,
  ) {
    count = 0;
    time += dt;
    pulse.value = time * (reduced ? 0.28 : 1);
    const wind = u.flow.value;
    gust.value = Math.min(0.55, u.strength.value * v.fireWind * 0.39);
    volume.update(camera);
    const eye = camera.position;
    crowns.update(eye, reduced, put);
    const lit = scars.lit;
    const coverage = Math.min(1, (compact ? 102 : 185) / Math.max(1, lit.length));
    // Sample the whole front even when the pool is saturated.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < lit.length; i++) {
        const c = lit[i],
          s = c.seed;
        // Stable thinning: changing the number of burning cells must not
        // reshuffle the surviving sprites from one update to the next.
        const rank = (s * 193) % 1;
        if (rank > coverage) continue;
        const x = c.x / scars.scale + 0.13 * (((s * 53) % 1) - 0.5),
          z = c.z / scars.scale + 0.15 * (((s * 89) % 1) - 0.5);
        const d2 = (eye.x - x) ** 2 + (eye.z - z) ** 2;
        if (d2 > 490 || (d2 > 185 && s > 0.45)) continue;
        const age = (pulse.value * (0.55 + s * 0.25) + s * 41) % 1;
        const drift = age * gust.value;
        const opacity =
          c.heat * (1 - T.MathUtils.smoothstep(d2, 196, 480)) * Math.min(1, (coverage - rank) * 35);
        if (pass === 0) {
          if (s < 0.24 && v.fireSmoke > 0) {
            const size = 0.41 + age * 1.02;
            put(
              x + wind.x * drift * 5,
              c.y + 0.49 + age * 1.8,
              z + wind.y * drift * 5,
              0,
              size,
              size * 1.24,
              age,
              v.fireSmoke * opacity * Math.sin(age * Math.PI) * 0.47,
            );
          }
        } else if (s < 0.34 * v.fireSparks && !reduced) {
          put(
            x + wind.x * drift * 3,
            c.y + 0.32 + age * 1.45,
            z + wind.y * drift * 3,
            s < 0.07 ? 4 : 2,
            0.024 + 0.036 * s,
            0.06 + 0.12 * s,
            -wind.x * gust.value,
            opacity * (1 - age * age),
          );
        }
      }
    }
    const energy = u.swordFlame.value * u.swordGlow.value;
    const litBlade = sword && energy > 0;
    flame.update(dt, reduced, base, tip, litBlade);
    if (!litBlade || reduced || !u.fireSparks.value) {
      sparkCarry = 0;
      for (const b of sparks) b.age = 1;
    } else {
      // Dwell contributes a low, steady rate, motion adds distance-based
      // bursts. Sample the local velocity once; free sparks never follow the rig.
      sparkCarry += (dt * 17 + travel * 6) * u.fireSparks.value * Math.min(1.4, energy);
      while (sparkCarry >= 1) {
        sparkCarry--;
        const b = sparks[nextSpark++ % sparks.length];
        const a = 0.15 + 0.83 * flicker();
        b.seed = flicker();
        b.age = 0;
        b.origin.lerpVectors(base, tip, a);
        b.velocity.lerpVectors(flame.baseV, flame.tipV, a).multiplyScalar(0.18);
        b.velocity.x += 0.42 * (flicker() - 0.5);
        b.velocity.y += 0.55 + 0.93 * b.seed;
        b.velocity.z += 0.42 * (flicker() - 0.5);
      }
      for (const b of sparks) {
        if (b.age >= 1) continue;
        const life = 0.23 + 0.26 * b.seed;
        b.age += dt / life;
        if (b.age >= 1) continue;
        const t = b.age * life;
        const drift = gust.value * t * t * 3.2;
        const lag = t / (1 + 1.6 * t);
        const w = (0.006 + 0.009 * b.seed) * Math.min(1.3, energy);
        put(
          b.origin.x + lag * b.velocity.x + wind.x * drift,
          b.origin.y + t * b.velocity.y - t * t * 0.48,
          b.origin.z + lag * b.velocity.z + wind.y * drift,
          1,
          w,
          w * (1.5 + 1.4 * b.seed),
          2.7 * b.seed - 0.9,
          1 - b.age,
        );
      }
    }
    for (const b of bits) {
      if (b.age >= 1) continue;
      const t = (b.age += dt);
      const y = b.y + t * (b.vy - 5 * t);
      if (y < b.y - 0.22) {
        b.age = 2;
        continue;
      }
      put(
        b.x + (b.vx * t) / (1 + 1.2 * t) + wind.x * t * t * 0.55,
        y,
        b.z + (b.vz * t) / (1 + 1.2 * t) + wind.y * t * t * 0.55,
        3,
        (0.023 + 0.018 * b.seed) * (0.22 + 0.78 * Math.abs(Math.sin(17 * t + b.seed * 9))),
        0.11 + 0.12 * b.seed,
        (6 + 10 * b.seed) * t + b.seed * 6,
        1 - t * t,
      );
    }
    mesh.visible = count > 0;
    geo.instanceCount = count;
    if (count) {
      stream.clearUpdateRanges();
      stream.addUpdateRange(0, count * 8);
      stream.needsUpdate = true;
    }
  }
  return {
    debris,
    update,
    reset() {
      for (const b of bits) b.age = 2;
      for (const b of sparks) b.age = 1;
      sparkCarry = 0;
      mesh.visible = false;
      flame.reset();
      time = 0;
    },
    dispose() {
      flame.dispose();
      crowns.dispose();
      volume.dispose();
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}
