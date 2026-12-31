import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { createMeadow } from "./meadow";

type Meadow = ReturnType<typeof createMeadow>;
type PropLight = { characterLight: Pick<Meadow["characterLight"], "daylight"> };

// The asset is centered on Quinn's grip, +Y toward the point. Both faces
// share the painted enamel, including the asymmetric lines of the sunburst.
export async function loadEclipse() {
  const url = new URL("../assets/eclipse.glb", import.meta.url);
  const { scene } = await new GLTFLoader().loadAsync(url.href);
  const mesh = scene.getObjectByName("Eclipse");
  if (!(mesh instanceof T.Mesh) || !(mesh.material instanceof T.MeshStandardMaterial) || !mesh.material.map)
    throw new Error("Invalid Eclipse mesh or missing enamel texture");
  const enamel = mesh.material.map;
  const geometry: T.BufferGeometry = mesh.geometry;
  mesh.material.dispose();
  return {
    geometry,
    enamel,
    dispose() {
      geometry.dispose();
      enamel.dispose();
      if (enamel.image instanceof ImageBitmap) enamel.image.close();
    },
  };
}

export type Eclipse = Awaited<ReturnType<typeof loadEclipse>>;

export function cloudRegalia(
  meadow: PropLight & { uniforms: Pick<Meadow["uniforms"], "sun" | "fireHue" | "swordFlame" | "swordGlow"> },
  model: Eclipse,
) {
  const { uniforms: u, characterLight } = meadow;
  const pulse = { value: 0 }, rush = { value: 0 };
  const mat = new T.ShaderMaterial({
    // The painted enamel already has a compressed highlight range.
    // A second filmic curve turns the yellow tracery white and lifts the reds.
    toneMapped: false,
    uniforms: {
      enamel: { value: model.enamel },
      sun: u.sun,
      daylight: characterLight.daylight,
      hue: u.fireHue,
      power: u.swordFlame,
      glow: u.swordGlow,
      pulse,
      rush,
    },
    vertexShader: /* glsl */ `
      uniform float hue;
      varying vec2 st;
      varying vec3 N, eye, tint;
      void main() {
        st = uv;
        N = mat3(modelMatrix) * normal;
        vec4 world = modelMatrix * vec4(position, 1.);
        eye = cameraPosition - world.xyz;
        // Cyclic RGB weights. At the authored flame hue (18 degrees)
        // the original vermilion, orange and ivory gradient is unchanged.
        float shift = (hue - 18.) / 120.;
        tint = max(vec3(0.), 1. - abs(mod(shift - vec3(0.,1.,2.) + 1.5, 3.) - 1.5));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D enamel;
      uniform vec3 sun;
      uniform vec2 daylight;
      uniform float power, glow, pulse, rush;
      varying vec2 st;
      varying vec3 N, eye, tint;
      void main() {
        vec3 n = normalize(N);
        vec3 v = normalize(eye);
        vec3 paint = texture2D(enamel, st).rgb;
        float key = max(0., dot(n, sun));
        float glint = pow(max(0., dot(reflect(-sun, n), v)), 32.);
        float rim = pow(max(0., 1.-abs(dot(n, v))), 3.);
        vec3 lit = paint * (.21 + .65*daylight.y + (.12+.19*key)*daylight.x);
        float polish = .1 + .9*smoothstep(.09,.56,paint.r);
        lit += polish * (.18*glint*daylight.x + .065*rim*daylight.y) * vec3(1.,.78,.5);

        // The dark disc and bronze fittings stay opaque even at full heat.
        vec2 disc = (st - vec2(.326,.514)) * vec2(2.652,1.);
        float ring = 1. - smoothstep(.115,.14,length(disc));
        float glass = max(ring,smoothstep(.345,.385,st.x)) * smoothstep(.12,.38,paint.r);
        float energy = min(2.,power*glow);
        float crest = sin(17.*st.x + 5.*abs(st.y-.514) - 3.2*pulse);
        vec3 hot = paint*tint.x + paint.brg*tint.y + paint.gbr*tint.z;
        hot *= (1. + .055*crest + .27*rush) * energy;
        vec3 color = mix(lit, .17*lit + .83*hot, glass);
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(model.geometry, mat);
  mesh.name = "Sunshard";
  return { mesh, pulse, rush };
}

// Two weighted silk ends in one dynamic strip buffer. The pinned particles
// follow the actual prop, including between rendered animation samples.
export function cloudSilk(
  meadow: PropLight & { uniforms: Pick<Meadow["uniforms"], "flow" | "strength"> },
) {
  const count = 12,
    stride = count + 1;
  const points = Array.from({ length: 2 * stride }, () => new T.Vector3());
  const old = points.map(() => new T.Vector3());
  const pos = new T.BufferAttribute(new Float32Array(6 * points.length), 3).setUsage(T.DynamicDrawUsage);
  const uv: number[] = [],
    index: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const k = i % stride,
      j = i * 2;
    uv.push(-1, k / count, 1, k / count);
    if (k) index.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  const g = new T.BufferGeometry();
  g.setIndex(index);
  g.setAttribute("position", pos);
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const mat = new T.ShaderMaterial({
    uniforms: { daylight: meadow.characterLight.daylight },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      void main(){ st=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      varying vec2 st;
      uniform vec2 daylight;
      void main(){
        float s=abs(st.x), t=st.y;
        float line=min(abs(s-.79)*.09,abs(t-.84));
        float aa=clamp(fwidth(line),.001,.045);
        float gold=1.-smoothstep(.003,.009+aa,line);
        vec3 c=mix(vec3(.22,.003,.009),vec3(.94,.038,.012),.52+.32*cos(t*17.+s*1.9)+.16*s);
        c=mix(c,vec3(1.,.54,.128),gold*(1.-aa*15.));
        gl_FragColor=vec4(c*dot(daylight,vec2(.34,.66)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.name = "Cloud silk";
  mesh.frustumCulled = false;
  const pin = new T.Vector3(),
    last = new T.Vector3(),
    delta = new T.Vector3(),
    width = new T.Vector3();
  const segment = (i: number) => (i < stride ? 0.026 : 0.021);
  let ready = false,
    stepTime = 0;
  function update(prop: T.Object3D, dt: number, time: number, reduced: boolean, present: boolean) {
    pin.set(0, -0.171, 0).applyQuaternion(prop.quaternion).add(prop.position);
    if (!ready || last.distanceToSquared(pin) > 0.49 || dt > 0.12) {
      ready = true;
      last.copy(pin);
      stepTime = 0;
      for (let i = 0; i < points.length; i++)
        old[i].copy(
          points[i]
            .copy(pin)
            .addScaledVector(
              delta.set(0.003, -0.021, i < stride ? 0.006 : -0.006).setLength(segment(i)),
              i % stride,
            ),
        );
    }
    const wind = meadow.uniforms.flow.value;
    const gust = reduced ? 0 : Math.min(1.6, meadow.uniforms.strength.value);
    const h = 1 / 120;
    stepTime += Math.min(0.1, dt);
    while (stepTime >= h) {
      stepTime -= h;
      for (let i = 0; i < points.length; i++) {
        const k = i % stride,
          p = points[i],
          side = i < stride ? 1 : -1;
        if (!k) {
          p.lerpVectors(last, pin, 1 - stepTime / dt);
          continue;
        }
        delta.subVectors(p, old[i]).multiplyScalar(0.945);
        old[i].copy(p);
        p.add(delta);
        p.y -= 13 * h * h;
        p.x += h * h * (wind.x * gust * 7 + side * 2.5);
        p.z += h * h * (wind.y * gust * 7 + side * 3.5 + gust * 3 * Math.sin(8 * time - k * 0.49));
      }
      for (let pass = 0; pass < 3; pass++)
        for (let i = 1; i < points.length; i++) {
          if (i === stride) continue;
          delta.subVectors(points[i], points[i - 1]);
          const correction = 1 - segment(i) / Math.max(0.00001, delta.length());
          // Relax in both directions, then project once from the pin outwards.
          // Sharing the final correction would stretch the first links on fast turns.
          const share = pass === 2 || i % stride === 1 ? 0 : 0.37;
          points[i - 1].addScaledVector(delta, share * correction);
          points[i].addScaledVector(delta, (share - 1) * correction);
        }
    }
    last.copy(pin);
    if (!present) return;
    // A fractional simulation step may remain. Carry the entire rendered
    // strip to the current pin without feeding that displacement into Verlet.
    const offset = pin.sub(points[0]);
    for (let i = 0; i < points.length; i++) {
      const k = i % stride,
        p = points[i],
        side = i < stride ? 1 : -1;
      const a = side * (0.7 + k * 0.105) + gust * 0.36 * Math.sin(k * 0.41 - time * 4);
      width.set(Math.cos(a), 0, Math.sin(a));
      delta.subVectors(points[k < count ? i + 1 : i], points[k ? i - 1 : i]).normalize();
      width
        .addScaledVector(delta, -width.dot(delta))
        .setLength((0.012 + 0.004 * Math.sin(0.34 * k)) * (k === count ? 0.19 : 1));
      delta.addVectors(p, offset);
      pos.setXYZ(i * 2, delta.x - width.x, delta.y - width.y, delta.z - width.z);
      pos.setXYZ(i * 2 + 1, delta.x + width.x, delta.y + width.y, delta.z + width.z);
    }
    pos.needsUpdate = true;
  }
  return {
    mesh,
    update,
    reset() {
      ready = false;
    },
  };
}
