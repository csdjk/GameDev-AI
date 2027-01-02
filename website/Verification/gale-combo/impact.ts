import * as T from "three";
import { previewCapsule } from "../../catalog/preview-capsule";
import { quinnMaterial } from "../../../skills/instanced-grass/src/quinn-npr";
import { beats, capsule, shaft, targetRadius, type Strikes } from "./contacts";

const vertexShader = /* glsl */ `
varying vec2 coord;
void main() {
  coord = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;
function flareMaterial(fragment: string) {
  return new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: { tint: { value: new T.Color() }, energy: { value: 0 }, age: { value: 0 } },
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec2 coord;
      uniform vec3 tint;
      uniform float energy, age;
      void main(){
        ${fragment}
        gl_FragColor = vec4(rgb, max(0., energy * a));
      }`,
  });
}

function afterglow(root: T.Group, strikes: Strikes) {
  // A thin strip in the moving plane of the actual knuckles or shoe.
  const count = 30,
    points = new T.BufferAttribute(new Float32Array((count + 1) * 6), 3);
  points.setUsage(T.DynamicDrawUsage);
  const uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= count; i++) {
    uv.push(i / count, 0, i / count, 1);
    const k = i * 2;
    if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", points);
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const mat = flareMaterial(/* glsl */ `
    float u = coord.x, v = coord.y;
    float y = v-.47-.07*sin(5.*u+1.5*age);
    float rim = exp(-abs(y-.18)*95.)+.42*exp(-abs(y+.31)*110.);
    float core = exp(-abs(y)*32.);
    float haze = .44*exp(-abs(y)*6.);
    float streak = sin(v*70. + u*6. + age)*.22+.78;
    vec3 rgb = tint*(haze*streak+rim) + mix(tint,vec3(1.),.73)*core;
    float a = pow(u,1.4)*smoothstep(0.,.08,1.-u)*smoothstep(0.,.06,min(v,1.-v));
  `);
  const strip = new T.Mesh(geo, mat);
  strip.frustumCulled = false;
  strip.renderOrder = 3;
  root.add(strip);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    mid = new T.Vector3(),
    side = new T.Vector3();
  const front = new T.Vector3();
  return (frame: number, camera: T.Camera) => {
    const index = beats.findIndex((x) => frame >= x.start && frame < x.end + 4);
    strip.visible = index >= 0;
    if (index < 0) return;
    const beat = beats[index],
      kick = index >= 2,
      end = Math.min(frame, beat.end);
    const start = Math.max(beat.start, frame - (kick ? 10 : 7));
    const impact = strikes.hits.find((h) => h.index === index);
    const cutoff = impact ? impact.frame + 2.5 : beat.end;
    const now = Math.min(end, cutoff);
    if (start >= now) {
      strip.visible = false;
      return;
    }
    mat.uniforms.age.value = frame - beat.start;
    mat.uniforms.tint.value.set(index === 3 ? 0xffb349 : 0x4de3fc);
    mat.uniforms.energy.value = (kick ? 1.6 : 1.18) * (1 - T.MathUtils.smoothstep(frame, cutoff - 1, cutoff + 4));
    camera.getWorldDirection(front);
    for (let i = 0; i <= count; i++) {
      const t = i / count,
        f = T.MathUtils.lerp(start, now, t);
      strikes.position(index, f, mid);
      strikes.position(index, f - 0.12, a);
      strikes.position(index, f + 0.12, b);
      side.crossVectors(front, b.sub(a)).normalize();
      const width = (kick ? 0.174 : 0.098) * Math.sqrt(t) * (1 - 0.45 * t ** 4);
      a.copy(mid).addScaledVector(side, width);
      b.copy(mid).addScaledVector(side, -width);
      points.setXYZ(i * 2, a.x, a.y, a.z);
      points.setXYZ(i * 2 + 1, b.x, b.y, b.z);
    }
    points.needsUpdate = true;
  };
}

function impactBurst(root: T.Group, strikes: Strikes) {
  const burst = new T.Group();
  root.add(burst);
  const glow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    flareMaterial(/* glsl */ `
    vec2 p=(coord-.5)*2.;
    float d=length(p);
    float ray=exp(-abs(p.y)*95. - abs(p.x)*4.);
    float pin=exp(-abs(.77*p.x-.23*p.y)*110.-abs(p.y)*5.);
    vec3 rgb=tint*exp(-d*5.)*.75 + vec3(1.)*(exp(-d*16.)*3.+ray+.6*pin);
    float a=1.-smoothstep(.65,1.,d);
  `),
  );
  const ring = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    flareMaterial(/* glsl */ `
    vec2 p=(coord-.5)*2.;
    float r=length(p);
    float angle=atan(p.y,p.x);
    float crest=.82+.011*sin(7.*angle+1.9*age)+.021*sin(4.*angle);
    float line=exp(-abs(r-crest)*75.)+.35*exp(-abs(r-.88*crest)*140.);
    float fan=smoothstep(-.75,.8,sin(angle*3.+2.1*age))+.23;
    vec3 rgb=mix(tint,vec3(1.),.25)*line*fan + .16*tint*exp(-abs(r-crest)*13.);
    float a=1.-smoothstep(.91,.99,r);
  `),
  );
  glow.renderOrder = 6;
  ring.renderOrder = 4;
  burst.add(glow, ring);
  const rays = Array.from({ length: 34 }, (_, i) => {
    const a = 2.39996 * i;
    const seed = (k: number) => Math.abs(Math.sin(i * 34.17 + k * 79.31) * 193.737) % 1;
    const dir = new T.Vector3(seed(3) * 0.8 - 0.52, Math.cos(a), Math.sin(a)).normalize();
    return {
      dir,
      speed: 0.45 + seed(1) * 1.03,
      span: 0.075 + seed(2) * 0.27,
      life: 6 + seed(5) * 15,
      delay: seed(9) * 2,
    };
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [0, 0, -0.5, -0.5, 0, 0.04, 0, 0.22, 0.1, 0.5, 0, 0.04, 0, 0, 0.5, 0, -0.24, 0.07],
      3,
    ),
  );
  geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 5, 0, 5, 1, 4, 2, 1, 4, 3, 2, 4, 5, 3, 4, 1, 5]);
  const sparks = new T.InstancedMesh(
    geo,
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      side: T.DoubleSide,
    }),
    rays.length,
  );
  sparks.frustumCulled = false;
  sparks.renderOrder = 5;
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  burst.add(sparks);
  const stamp = new T.Object3D(),
    axis = new T.Vector3(0, 0, 1);
  const tint = new T.Color(),
    fadeTint = new T.Color(),
    white = new T.Color(1, 0.98, 0.89),
    normal = new T.Vector3();
  return (frame: number, camera: T.Camera) => {
    let hit;
    for (const event of strikes.hits) if (event.frame <= frame) hit = event;
    burst.visible = !!hit && frame - hit.frame < 22;
    if (!burst.visible || !hit) return;
    const age = frame - hit.frame,
      final = hit.index === 3;
    const size = [0.58, 0.77, 0.85, 1.07][hit.index];
    tint.set(final ? 0xffa13b : 0x42ddea);
    burst.position.copy(hit.position);
    glow.quaternion.copy(camera.quaternion);
    glow.position.copy(camera.position).sub(hit.position).setLength(0.07);
    glow.scale.setScalar(size * (1.53 + age * 0.07));
    ring.scale.setScalar(size * (0.2 + 1.19 * (1 - Math.exp(-age * 0.23))));
    normal.copy(hit.direction).multiplyScalar(-1);
    normal.x -= 0.34;
    ring.quaternion.setFromUnitVectors(axis, normal.normalize());
    ring.position.copy(normal).multiplyScalar(0.025);
    for (const mesh of [ring, glow]) {
      const u = mesh.material.uniforms;
      u.tint.value.copy(tint);
      u.age.value = age * 0.12;
      u.energy.value = mesh === glow ? 3.2 * Math.exp(-age * 0.46) : 1.85 * (1 - T.MathUtils.smoothstep(age, 1, 11));
      mesh.visible = u.energy.value > 0.003;
    }
    for (let i = 0; i < rays.length; i++) {
      const ray = rays[i];
      const t = Math.max(0, age - ray.delay),
        k = T.MathUtils.clamp(t / ray.life, 0, 1);
      const reach = (1 - Math.exp(-t * 0.116)) * ray.speed * size;
      stamp.position.copy(ray.dir).multiplyScalar(reach);
      stamp.position.y -= 0.00091 * t * t;
      stamp.position.z += 0.023 * t * size;
      stamp.quaternion.setFromUnitVectors(axis, ray.dir);
      const scale = t > 0 ? (1 - k) ** 1.6 * size : 0;
      stamp.scale.set(scale * (i % 5 ? 0.022 : 0.058), scale * 0.037, scale * ray.span);
      stamp.updateMatrix();
      sparks.setMatrixAt(i, stamp.matrix);
      fadeTint
        .copy(tint)
        .lerp(white, i % 4 ? 0.28 : 0.9)
        .multiplyScalar(2.5 * (1 - k));
      sparks.setColorAt(i, fadeTint);
    }
    sparks.instanceMatrix.needsUpdate = true;
    sparks.instanceColor!.needsUpdate = true;
  };
}

export function createImpact(strikes: Strikes) {
  const root = new T.Group();
  const target = new T.Group(),
    fx = new T.Group();
  const body = new T.Mesh(previewCapsule(targetRadius, shaft), quinnMaterial());
  body.material.color.set(0xffffff);
  // The outline is a separate hull. Only the solid capsule casts shadows.
  const hull = new T.Mesh(
    previewCapsule(targetRadius + 0.011, shaft),
    new T.MeshBasicMaterial({ color: 0x191e2c, side: T.BackSide }),
  );
  hull.userData.quinnOutline = true;
  target.add(body, hull);
  body.position.y = hull.position.y = shaft * 0.5;
  root.add(target, fx);
  const trail = afterglow(fx, strikes),
    strike = impactBurst(fx, strikes);
  const top = new T.Vector3(),
    sight = new T.Vector3();
  // Looking along the strike axis puts the target directly in front of the
  // performer. Fade only that foreground obstruction as the viewer orbits.
  function keepActorVisible(camera: T.Camera) {
    const z = -camera.getWorldDirection(sight).z;
    const amount = T.MathUtils.smoothstep(z, 0.84, 0.979);
    for (const mesh of [body, hull]) {
      const material = mesh.material;
      const transparent = amount > 0;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.depthWrite = !transparent;
        material.needsUpdate = true;
      }
      material.opacity = 1 - amount * (mesh === body ? 0.91 : 0.98);
    }
  }
  return {
    root,
    target,
    fx,
    sample(f: number, camera: T.Camera) {
      if (target.visible) keepActorVisible(camera);
      target.rotation.x = capsule(f, target.visible ? strikes.hits : [], target.position, top);
      if (fx.visible) {
        trail(f, camera);
        if (target.visible) strike(f, camera);
        else strike(-1, camera);
      }
    },
    dispose() {
      root.traverse((n) => {
        if (n instanceof T.InstancedMesh) n.dispose();
        if (n instanceof T.Mesh) {
          n.geometry.dispose();
          n.material.dispose();
        }
      });
      root.removeFromParent();
    },
  };
}
