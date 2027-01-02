import * as T from "three";
import { strokes } from "../../animation/mountain-poses";
import { afterimage, charge, glow, gold, jade, type Path } from "./edge";

const vec = () => new T.Vector3();
const ease = T.MathUtils.smoothstep;
const tau = 2 * Math.PI;
function generator() {
  let a = 837325;
  return () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function wake(root: T.Group, path: Path) {
  const age = { value: 0 };
  const wave = new T.Mesh(
    new T.PlaneGeometry(4.8, 4.8),
    new T.ShaderMaterial({
      uniforms: { age },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      vertexShader: /* glsl */ `
      varying vec2 uv0;
      void main(){uv0=(uv-.5)*4.8;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
      fragmentShader: /* glsl */ `
      uniform float age;
      varying vec2 uv0;
      void main(){
        vec2 p=vec2(uv0.x,uv0.y*1.08);
        float r=length(p), theta=atan(p.y,p.x);
        float ripple=sin(8.*theta+age*.11)+.5*sin(19.*theta-age*.17)+.38*sin(37.*theta);
        float extent=1.86*(1.-exp(-age*.103));
        float d=r-extent-.031*ripple;
        float flick=clamp(.54+ripple*.6,.03,1.);
        float lines=2.4*exp(-abs(d)*61.)+.75*exp(-abs(d+.084)*90.);
        float puff=.53*exp(-abs(d)*9.);
        float wake=(lines*flick+puff)*(1.-smoothstep(.5,19.,age));
        float slash=exp(-abs(p.x+.012*sin(p.y*34.))*65.-abs(p.y)*1.95);
        float glint=exp(-abs(p.x)*10.-abs(p.y)*1.9);
        vec3 c=vec3(1.,.47,.11)*(wake+(slash*4.+glint*.8)*(1.-smoothstep(4.,37.,age)));
        c+=vec3(1.,.86,.39)*(1.5*exp(-r*4.3)+1.1*exp(-abs(p.x)*35.-abs(p.y)*2.))*exp(-age*.15);
        gl_FragColor=vec4(c,1.-smoothstep(2.05,2.4,r));
      }`,
    }),
  );
  wave.position.copy(path.land);
  wave.position.y = 0.006;
  wave.rotation.x = -Math.PI / 2;
  wave.renderOrder = 2;
  root.add(wave);
  const light = glow(root);
  const origin = path.land.clone();
  origin.y = 0.057;
  return (f: number, cam: T.Camera) => {
    const t = f - path.impactFrame;
    wave.visible = t >= 0 && t < 38;
    age.value = Math.max(t, 0);
    light(origin, cam, 2.28, gold, t < 0 ? 0 : 3.6 * Math.exp(-t * 0.34));
  };
}

function flecks(parent: T.Group, path: Path) {
  // Thin swept triangles from a fixed seeded launch table. World endpoints are
  // recorded on emission, so old fragments do not orbit the recovering wrist.
  const rand = generator();
  const particles = Array.from({ length: 462 }, (_, i) => {
    const k = i < 89 ? 0 : i < 186 ? 1 : 2;
    const s = strokes[k],
      floor = i >= 321;
    const birth = floor ? path.impactFrame + rand() ** 2 * 4 : s.start + (s.end - s.start) * (0.09 + 0.85 * rand());
    const r = 0.36 + 0.71 * Math.sqrt(rand());
    const p = floor ? path.land.clone() : path.sample(birth, r, vec());
    const v = vec()
      .set(rand() - 0.5, rand() - 0.37, rand() - 0.5)
      .multiplyScalar(0.052);
    if (floor) {
      const angle = rand() * tau;
      const speed = 0.013 + 0.087 * rand();
      v.set(Math.cos(angle) * speed, 0.02 + rand() ** 2 * 0.158, Math.sin(angle) * speed - 0.016);
      p.y = 0.023;
      p.z += (rand() - 0.5) * 0.61;
    } else {
      v.addScaledVector(vec().subVectors(p, path.sample(birth - 0.7, r, vec())), 0.038 + rand() * 0.117);
    }
    const life = (floor ? 16 : 10) + rand() * (floor ? 25 : 18),
      accent = rand();
    const color = k === 2 ? gold.clone() : jade.clone();
    if (k === 1) color.set(0x38bcfb);
    color.lerp(new T.Color(1, 0.94, 0.65), accent * 0.83);
    if (rand() < 0.15) color.setHex(0xffab4c);
    return {
      birth,
      p,
      v,
      life,
      color,
      length: 0.036 + rand() ** 2 * 0.23,
      width: 0.003 + rand() ** 3 * 0.017,
      gravity: floor ? 0.006 : 0.0013,
    };
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute(
    "position",
    new T.Float32BufferAttribute([0, 0, -0.65, -1, 0, 0.15, 0, 0, 0.4, 1, 0, 0.15, 0, 1, 0.15, 0, -1, 0.15], 3),
  );
  geo.setIndex([0, 1, 2, 0, 2, 3, 0, 4, 2, 0, 2, 5]);
  const sparks = new T.InstancedMesh(
    geo,
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      forceSinglePass: true,
    }),
    particles.length,
  );
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  sparks.renderOrder = 7;
  sparks.frustumCulled = false;
  parent.add(sparks);
  const axis = new T.Vector3(0, 0, 1),
    stamp = new T.Object3D(),
    vv = vec(),
    c = new T.Color();
  return (f: number) => {
    let j = 0;
    for (const particle of particles) {
      const t = f - particle.birth;
      if (t <= 0 || t >= particle.life) continue;
      const a = t / particle.life,
        fade = 1 - a * a;
      const reach = (1 - Math.exp(-t * 0.046)) / 0.046;
      stamp.position.copy(particle.p).addScaledVector(particle.v, reach);
      stamp.position.y -= particle.gravity * t * t * 0.5;
      if (stamp.position.y < 0) continue;
      vv.copy(particle.v).multiplyScalar(Math.exp(-t * 0.046));
      vv.y -= particle.gravity * t;
      stamp.quaternion.setFromUnitVectors(axis, vv.normalize());
      const w = particle.width * fade;
      stamp.scale.set(w, w, particle.length * fade * (0.26 + 0.74 * Math.exp(-t * 0.15)));
      stamp.updateMatrix();
      sparks.setMatrixAt(j, stamp.matrix);
      sparks.setColorAt(j, c.copy(particle.color).multiplyScalar(3.3 * fade));
      j++;
    }
    sparks.count = j;
    sparks.instanceMatrix.needsUpdate = true;
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
  };
}

function fragments(root: T.Group, path: Path) {
  const rand = generator();
  const chips = Array.from({ length: 42 }, () => {
    const phi = rand() * tau,
      speed = 0.02 + 0.055 * rand();
    return {
      delay: rand() * 3,
      offset: rand() - 0.5,
      axis: vec()
        .set(rand() - 0.5, rand() - 0.5, rand() - 0.5)
        .normalize(),
      v: vec().set(Math.cos(phi) * speed, 0.035 + 0.1 * rand(), Math.sin(phi) * speed - 0.018),
      size: 0.009 + rand() ** 2 * 0.059,
    };
  });
  const rock = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshStandardMaterial({
      color: 0x46505b,
      roughness: 0.72,
      flatShading: true,
    }),
    chips.length,
  );
  rock.frustumCulled = false;
  root.add(rock);
  const m = new T.Object3D();
  return (f: number) => {
    let j = 0;
    for (const chip of chips) {
      const t = f - path.impactFrame - chip.delay;
      if (t < 0 || t > 40) continue;
      m.position.copy(path.land).addScaledVector(chip.v, t);
      m.position.z += chip.offset * 0.63;
      m.position.y -= 0.004 * t * t;
      if (m.position.y < 0) continue;
      m.quaternion.setFromAxisAngle(chip.axis, t * 0.26);
      m.scale.set(1.32, 0.6, 0.79).multiplyScalar(chip.size * (1 - ease(t, 18, 37)));
      m.updateMatrix();
      rock.setMatrixAt(j++, m.matrix);
    }
    rock.count = j;
    rock.instanceMatrix.needsUpdate = true;
  };
}

export function spectacle(path: Path, focus: T.Vector3, tint: T.Color, power: T.IUniform<number>) {
  const root = new T.Group(),
    detail = new T.Group();
  const cuts = strokes.map((_, i) => afterimage(root, path, i));
  const gather = gathering(detail, path),
    blade = charge(root, path),
    sparks = flecks(detail, path),
    debris = fragments(detail, path),
    impact = wake(detail, path);
  root.add(detail);
  return {
    root,
    sample(f: number, camera: T.Camera, mode: string) {
      root.visible = mode !== "solo";
      detail.visible = mode === "full";
      power.value = 0;
      if (!root.visible) return;
      for (const cut of cuts) cut(f);
      blade(f, camera);
      tint.copy(f > 98 ? gold : jade);
      path.sample(f, 0.29, focus);
      power.value =
        strokes.reduce((sum, s) => sum + 1.15 * ease(f, s.start - 4, s.peak) * (1 - ease(f, s.peak, s.end + 5)), 0) +
        1.06 * ease(f, 104, 148) * (1 - ease(f, 155, 169));
      if (detail.visible) {
        gather(f);
        sparks(f);
        debris(f);
        impact(f, camera);
      }
    },
    dispose() {
      const geometry = new Set<T.BufferGeometry>();
      root.traverse((n) => {
        if (n instanceof T.InstancedMesh) n.dispose();
        if (n instanceof T.Mesh) {
          geometry.add(n.geometry);
          n.material.dispose();
        }
      });
      for (const g of geometry) g.dispose();
      root.removeFromParent();
    },
  };
}

// The gathering trails start on the support side and narrow onto the moving
// sword. Each head and its wake share a single trajectory, including a seek.
function gathering(root: T.Group, path: Path) {
  const count = 8,
    steps = 46,
    geometry = new T.BufferGeometry();
  const position = new T.BufferAttribute(new Float32Array(count * (steps + 1) * 6), 3);
  const uv: number[] = [],
    index: number[] = [];
  for (let s = 0; s < count; s++)
    for (let i = 0; i <= steps; i++) {
      const k = (s * (steps + 1) + i) * 2;
      uv.push(i / steps, -1, i / steps, 1);
      if (i) index.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  geometry.setIndex(index);
  geometry.setAttribute("position", position.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const gain = { value: 0 };
  const ribbon = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { gain },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: /*glsl*/ `varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: /*glsl*/ `uniform float gain; varying vec2 p;
    void main(){
      float y=abs(p.y), t=p.x;
      float tip=smoothstep(.68,.98,t);
      vec3 gold=mix(vec3(1.,.40,.078),vec3(1.,.91,.46),tip);
      float w=.14*exp(-3.*y)+.94*exp(-y*18.)+.18*exp(-80.*abs(y-.48));
      gl_FragColor=vec4(gold*w,pow(t,1.3)*(1.-smoothstep(.96,1.,t))*gain);
    }`,
    }),
  );
  ribbon.frustumCulled = false;
  ribbon.renderOrder = 7;
  root.add(ribbon);
  const motes = new T.InstancedMesh(
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({
      color: 0xffc369,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
    148,
  );
  motes.frustumCulled = false;
  motes.renderOrder = 8;
  root.add(motes);
  const dest = vec(),
    p = vec(),
    axis = vec(),
    offset = vec(),
    object = new T.Object3D();
  function converge(s: number, t: number, f: number) {
    const turn = s * 2.39996 + (3.1 * t + 0.62 * t * t) * Math.PI + f * 0.021;
    const r = (1.56 + 0.32 * Math.sin(s * 8.6)) * (1 - 0.78 * t) * Math.min(1, 4 * (1 - t));
    const k = ease(t, 0.3, 1);
    path.sample(f, 0.3 + 0.64 * (0.5 + 0.5 * Math.cos(s * 1.77)), dest);
    p.set(0.16 + Math.cos(turn) * r, 0.06 + 0.76 * t + Math.sin(turn * 2 + s) * 0.044, 0.91 + Math.sin(turn) * r);
    p.x += (dest.x - 0.16) * k;
    p.y += (dest.y - 0.82) * k;
    p.z += (dest.z - 0.91) * k;
  }
  return (f: number) => {
    ribbon.visible = motes.visible = f >= 94 && f < 161;
    if (!ribbon.visible) return;
    gain.value = 1.17 * ease(f, 94, 114) * (1 - ease(f, 148, 156));
    for (let s = 0; s < count; s++) {
      const flight = (f - 94 - s * 2.89) / (33 + (s % 3) * 5);
      for (let i = 0; i <= steps; i++) {
        const v = i / steps,
          t = T.MathUtils.clamp(flight - (1 - v) * 0.36, 0, 1);
        converge(s, t, f);
        const w = (s % 3 === 0 ? 0.045 : 0.024) * ease(v, 0, 0.68) * (1 - ease(t, 0.89, 1)) * ease(t, 0, 0.091);
        offset.set(0.13 * Math.sin(v * 4.8), 0.92, 0.36).multiplyScalar(w);
        const id = (s * (steps + 1) + i) * 2;
        position.setXYZ(id, p.x + offset.x, p.y + offset.y, p.z + offset.z);
        position.setXYZ(id + 1, p.x - offset.x, p.y - offset.y, p.z - offset.z);
      }
    }
    position.needsUpdate = true;
    let n = 0;
    for (let j = 0; j < 148; j++) {
      const t = (f - 93 - ((j * 5.033) % 36)) / (23 + ((j * 8.985) % 18));
      if (t <= 0 || t >= 1) continue;
      converge(j + 2, t, f);
      const a = j * 13.05 + 0.19 * f;
      const d = 0.44 * (1 - t);
      p.x += d * Math.cos(a);
      p.y += d * (1 + Math.sin(a * 1.7));
      p.z += d * Math.sin(a);
      const size = (0.0035 + 0.009 * Math.sin(j * 0.721) ** 4) * Math.sin(Math.PI * t) * (1 - ease(f, 148, 160));
      object.position.copy(p);
      object.scale.set(size, size * (1.7 + 2.7 * t), size);
      axis.set(Math.cos(a), 0.37, Math.sin(a)).normalize();
      object.quaternion.setFromAxisAngle(axis, a);
      object.updateMatrix();
      motes.setMatrixAt(n++, object.matrix);
    }
    motes.count = n;
    motes.instanceMatrix.needsUpdate = true;
  };
}
