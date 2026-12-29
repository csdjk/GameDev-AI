import * as T from "three";
import { PI, pose, cos, sin, clamp, ease, random, length } from "./motion";
import { charge } from "./charge";
import { aboveLake, landing, lakePlane, slope } from "./surface";
import { burstDrops } from "./lace";
import { thrownSpray } from "./cast-off";
import { arcRotation, intoArc } from "./continuous";
import { rain } from "./rain";
import { beads } from "./breaker";
import { profile } from "./sword";
import { wake, defaults } from "./torrent";
import { overfallSpray } from "./overfall";

type Frame = ReturnType<typeof wake>;

// Each thread is a double-sided strip with a tapered, broken white lip.
const rows = 96;
function thread() {
  const geometry = new T.PlaneGeometry(1, 1, rows, 1);
  const pos = geometry.attributes.position as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `varying vec2 coord; varying float waterline;
    void main(){
      vec3 world=(modelMatrix*vec4(position,1.)).xyz;
      waterline=${lakePlane};
      coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `varying vec2 coord; varying float waterline;
      void main(){
        float x=coord.x,y=coord.y;
        if(waterline<-.078+.076*sin(49.*x)+.034*cos(116.*x))discard;
        vec3 c=vec3(.021,.428,.72);
        if(y<.12)c=vec3(.006,.06,.17);
        if(y>.47+.21*sin(25.*x)+.053*sin(x*69.))c=vec3(.76,.97,1.);
        if(y>.94)c=vec3(.13,.67,.88);
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  function shape(
    power: number,
    path: (s: number, side: number, p: T.Vector3) => void,
  ) {
    mesh.visible = power > 0.003;
    if (!mesh.visible) return;
    const p = new T.Vector3();
    for (let i = 0; i <= rows; i++)
      for (const f of [0, 1]) {
        path(i / rows, f - 0.5, p);
        pos.setXYZ(i + (rows + 1) * f, p.x, p.y, p.z);
      }
    pos.needsUpdate = true;
  }
  return { mesh, shape };
}

export function sparkle() {
  const material = new T.ShaderMaterial({
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 p;
      void main(){
        p=2.*uv-1.;
        vec4 anchor=modelViewMatrix*vec4(0.,0.,0.,1.);
        anchor.xy+=position.xy*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*anchor;
      }`,
    fragmentShader: `
      varying vec2 p;
      void main(){
        vec2 q=mat2(.94,-.342,.342,.94)*p;
        vec2 a=abs(q);
        float r=length(p);
        float glint=pow(max(0.,1.-r),1.4);
        float star=smoothstep(.926,1.,1.-sqrt(a.x*a.y)*1.5);
        float flare=exp(-a.y*138.)+exp(-a.x*115.)*.68;
        vec3 color=vec3(.05,.59,1.)*.71*exp(-r*5.4)+vec3(.97,1.,1.)*(star+flare)*glint;
        gl_FragColor=vec4(color,1.-smoothstep(.74,1.,r));
      }`,
  });
  const glint = new T.Mesh(new T.PlaneGeometry(1, 1), material);
  glint.renderOrder = 24;
  return glint;
}

export function currents(sword: T.Group) {
  const group = new T.Group();
  const rand = random(118);
  const gather = charge(sword);
  const skim = Array.from({ length: 12 }, (_, i) => ({
    ...thread(),
    v: i % 3 === 2 ? -0.03 : 1,
    a: rand() * 0.86,
    w: 0.08 + rand() * 0.25,
    radius: 0.067 + 0.33 * rand(),
    rate: 0.89 + rand() * 1.63,
  }));
  const gleam = sparkle();
  sword.add(gleam);
  group.add(...skim.map((a) => a.mesh));
  function draw(
    frame: Frame,
    t = frame.t,
    sample?: (lag: number, previous: T.Group) => void,
  ) {
    const { span, travel, power, release } = frame;
    gather.draw(t, frame.params, sample);
    const glimmer =
      (sample ? 0.285 : 0.78) * Math.pow(sin(PI * ease(0.24, 1.12, t)), 4) +
      1.79 * ease(1.57, 1.92, t) * (1 - ease(1.93, 2.35, t)) +
      1.01 * ease(1.24, 1.393, t) * (1 - ease(1.393, 1.54, t)) +
      1.68 * ease(2.826, 3.06, t) * (1 - ease(3.13, 3.33, t)) +
      1.48 * ease(3.69, 3.97, t) * (1 - ease(4.15, 4.59, t)) +
      (sample
        ? 0.82 * ease(4.336, 4.536, t) * (1 - ease(4.522, 4.684, t))
        : 1.27 * ease(4.336, 4.781, t) * (1 - ease(4.801, 5.168, t))) +
      0.84 * ease(5.884, 6.3, t) * (1 - ease(6.3, 6.68, t));
    const u =
      0.053 +
      0.932 * ease(0.24, 1.12, t) -
      0.774 * ease(4.338, 4.978, t) * (1 - ease(5.369, 5.717, t));
    const { back, width } = profile(u);
    gleam.visible = glimmer > 0.02;
    gleam.position.set(u * length, back - width, 0.032);
    gleam.scale.setScalar(glimmer);
    skim.forEach(({ shape, v, a, w, radius, rate }, k) => {
      const sector = a * 5.34 + (frame.t - 2.13) * rate;
      const behind = travel - sector;
      const fade =
        power *
        (sample ? 1 - ease(2.5, 2.708, frame.t) : 1) *
        ease(0, 0.4, behind) *
        (1 - ease(span * 0.84, span + 0.09, behind));
      shape(fade, (s, side, p) => {
        const along = clamp(
          (behind + s * w * 4.2 - 0.23) / Math.max(0.01, span),
        );
        const wt = sin(s * PI) * fade;
        const offset =
          radius * (0.32 + 0.85 * s + 0.22 * cos(s * 6 + frame.t * 3 + k));
        const outer = v > 0 ? 1 : -1;
        frame.sample(
          along,
          v + outer * offset * 0.25 + side * wt * (0.024 + 0.034 * radius),
          p,
        );
        p.y += offset * wt * (0.31 + 0.6 * sin(k * 47)) + 0.19 * s * release;
        p.z += offset * wt * 0.64;
      });
    });
  }
  return { draw, group, runoff: gather.runoff, dispose: gather.dispose };
}

// World-space spray is emitted only once per pass. Each droplet gets a
// tangential velocity at birth and keeps falling after its source arc is gone.
export function droplets(
  runoff: ReturnType<typeof thrownSpray> = [],
  launch?: (time: number) => number,
  extras: ReturnType<typeof thrownSpray> = [],
) {
  const rand = random(7474);
  const blade = new T.Group();
  const src = Array.from({ length: 417 }, (_, i) => {
    const patch = i % 4;
    const t =
      [1.643, 1.824, 2.031, 2.413][patch] +
      (rand() - 0.5) * [0.168, 0.189, 0.278, 0.296][patch];
    const { a, sweep } = pose(t, blade);
    const film = wake(a, sweep, t, defaults);
    const d = Math.min(
      film.span * 0.915,
      [0.15, 0.334, 0.21, 0.087][patch] * film.span + 0.034 + 0.609 * rand(),
    );
    const s = d / film.span,
      u = 0.64 + 0.353 * rand();
    const p = film.sample(s, u, new T.Vector3());
    const v = film
      .sample(Math.max(0, s - 0.018), u, new T.Vector3())
      .sub(p)
      .normalize();
    const radial = p
      .clone()
      .sub(film.sample(s, u - 0.038, new T.Vector3()))
      .normalize();
    const lateral = new T.Vector3().crossVectors(radial, v);
    v.multiplyScalar(0.917 + 3.1 * rand())
      .addScaledVector(radial, 0.31 + 1.784 * rand())
      .addScaledVector(lateral, 0.38 + 1.99 * rand());
    v.y += 0.23 + 2.115 * rand();
    return {
      p,
      v,
      t,
      life: 0.55 + 0.624 * rand(),
      width: 0.004 + 0.031 * rand() ** 2.583,
    };
  });
  src.push(
    ...runoff,
    ...thrownSpray(),
    ...burstDrops(),
    ...overfallSpray(defaults),
  );
  if (launch) {
    let write = 0;
    for (const event of src) {
      const time = launch(event.t);
      if (!Number.isFinite(time)) continue;
      event.t = time;
      intoArc(event.p);
      event.v.applyQuaternion(arcRotation);
      src[write++] = event;
    }
    src.length = write;
  }
  src.push(...extras);
  const mesh = beads(src.length);
  const rings = rain(src.length);
  const drop = new T.Object3D(),
    velocity = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  function draw(frame: Frame, seconds = frame.t) {
    let k = 0;
    for (const { p, v, t, life, width } of src) {
      const dt = seconds - t;
      if (dt <= 0 || dt >= life + 0.31) continue;
      const impulse = frame.params.spray;
      velocity.copy(v).multiplyScalar(impulse);
      const hit = landing(p.y, p.z, velocity.y, velocity.z, 10.6);
      if (hit <= 0) continue;
      const flight = Math.min(dt, hit);
      if (flight >= life) continue;
      let r =
        width * ease(0, 0.09, flight) * (1 - ease(life * 0.45, life, flight));
      drop.position.copy(p).addScaledVector(velocity, flight);
      drop.position.y -= flight * flight * 5.3;
      if (dt >= hit) {
        const rest = dt - hit;
        rings.add(drop.position.x, drop.position.z, rest, r);
        if (r < 0.026 || rest > 0.114) continue;
        // Small rebound above only the most energetic contacts.
        velocity.multiplyScalar(0.28);
        velocity.y = 1.27 - slope * velocity.z;
        drop.position.addScaledVector(velocity, rest);
        drop.position.y -= rest * rest * 11;
        velocity.y -= 22 * rest;
        r *= 0.49 * (1 - ease(0.054, 0.114, rest));
      } else {
        if (aboveLake(drop.position.y, drop.position.z) < 0) continue;
        velocity.y -= 10.6 * dt;
      }
      drop.scale.set(r, r * (1 + velocity.length() * 0.45), r);
      drop.quaternion.setFromUnitVectors(up, velocity.normalize());
      drop.updateMatrix();
      mesh.setMatrixAt(k++, drop.matrix);
    }
    rings.finish();
    mesh.count = k;
    mesh.visible = k > 0;
    if (k) mesh.instanceMatrix.needsUpdate = true;
  }
  return {
    draw,
    mesh,
    rings: rings.mesh,
    dispose() {
      mesh.dispose();
      rings.mesh.dispose();
    },
  };
}
