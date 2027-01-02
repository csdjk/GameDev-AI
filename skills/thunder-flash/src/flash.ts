import * as T from "three";
import { BLADE, spineY } from "./katana";
import { ease, clamp, random } from "../../tide-cut/src/motion";
import { brine } from "../../tide-cut/src/brine";
import { FPS, LAUNCH } from "./pose";
import type { FlashSettings, Performer } from "./index";
import type { Ink } from "./strokes";

const { min, max, pow, sin, cos } = Math;
const Y = new T.Vector3(0, 1, 0);
const V = T.Vector3;

export function linework(
  performer: Performer,
  ink: Ink,
  settings: FlashSettings,
  trailAt: (x: number, p: T.Vector3) => T.Vector3,
) {
  const rand = random(142),
    p = new V(),
    center = new V(),
    axis = new V();
  const lines = Array.from({ length: 21 }, (_, i) => ({
    delay: rand() * 3,
    speed: 0.61 + rand() * 0.45,
    length: 0.07 + 0.41 * rand(),
    height: (i % 2 ? -1 : 1) * (0.13 + rand() ** 2 * 0.88),
    slope: (rand() - 0.5) * 0.26,
    z: (rand() - 0.5) * 1.2,
    size: 0.009 + 0.027 * rand() ** 2,
  }));
  function glint(scale: number, power: number) {
    if (power < 0.001) return;
    for (let j = 0; j < 4; ++j) {
      const a = j * Math.PI * 0.25 + 0.15;
      axis.set(cos(a), sin(a), 0.15);
      const length = scale * [1, 0.38, 0.74, 0.28][j];
      for (let k = -3; k <= 3; k++) {
        const v = k / 3;
        p.copy(center).addScaledVector(axis, length * v);
        ink.point(
          p,
          scale * (0.004 + 0.069 * pow(1 - Math.abs(v), 4)),
          power * (1 - 0.93 * Math.abs(v)),
          0.92,
          k === -3,
        );
      }
    }
  }

  return (f: number, origin: T.Vector3, alternate = false) => {
    performer.sheath.getWorldPosition(center);
    center.z += 0.065;
    const unseal = ease(33.9, 35.5, f) * (1 - ease(35.5, 40, f));
    const click = ease(110.5, 111.5, f) * (1 - ease(111.5, 117, f));
    glint(0.51, alternate ? click : unseal + click);
    const refined = settings.style !== "original";
    if (!alternate && refined) {
      glint(0.64, ease(49.5, 53.6, f) * (1 - ease(53.6, 55.3, f)));
      glint(0.84, ease(56.6, 57.3, f) * (1 - ease(57.3, 58.7, f)));
    } else if (!alternate) glint(0.91, ease(54.2, 56.6, f) * (1 - ease(57, 59, f)));

    // The visible steel lights up from the guard to the point. No light
    // crosses the lacquer when the tip slips back into its sheath.
    if (f > 57 && f < 99) {
      const heat = ease(57, 60.1, f) * (1 - ease(68, 87, f)) + 0.47 * ease(87, 93.2, f) * (1 - ease(93.2, 98, f));
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        p.set(BLADE * u, spineY(u) - 0.022 * (1 - u), 0.009).applyMatrix4(performer.blade.matrixWorld);
        ink.point(p, (0.008 + 0.014 * heat) * settings.boltWidth, heat * (0.43 + u * 0.64), 0.83, i === 0);
      }
      center.copy(p);
      glint(
        0.52,
        ease(60, 61.33, f) * (1 - ease(61.33, 63, f)) + 0.77 * ease(91, 93.6, f) * (1 - ease(93.6, 96, f)),
      );
    }

    if (refined || f < LAUNCH || f >= 92) return;
    const travel = clamp((f - LAUNCH) / 8);
    const dash = ease(57, 60, f) * (1 - ease(63, 72, f));
    // Keep the luminous afterimage aligned with the mark on the shell.
    const left = 3.63 - 10.47 * ease(60.38, 63.92, f);
    const finish = 4.1 + 0.42 * ease(60, 65, f);
    const decay = ease(66, 87, f);
    for (let k = 0; k <= 240; k++) {
      const u = k / 240;
      const chip = sin(53 * u) + 0.7 * sin(132 * u + 0.5) + 0.43 * sin(221 * u);
      const mask = 1 - ease(0.03, 0.32, decay * 1.26 - 0.52 - u * 0.28 - 0.29 * chip);
      const shine = ease(59.55, 61.7, f) * (1 - ease(72, 85, f)) * mask;
      trailAt(left + (finish - left) * u, p);
      const taper =
        (1 - ease(75 + (1 - u) * 9, 79 + (1 - u) * 9, f)) * ease(0, 0.026, u) * (1 - ease(0.927, 1, u));
      ink.point(
        p,
        (0.011 + 0.01 * dash) * (0.7 + 0.3 * mask) * settings.boltWidth,
        shine * (0.81 + 0.41 * dash) * taper,
        1,
        k === 0,
      );
    }
    if (dash <= 0) return;
    trailAt(left + 0.23, center);
    glint(0.47, dash * ease(62.55, 63.5, f) * (1 - ease(63.8, 65.3, f)));
    for (const l of lines) {
      const q = clamp(((f - 57 - l.delay) * l.speed) / 12);
      const first = max(0, q * 1.48 - l.length),
        last = min(1, 1.48 * q, travel * 1.2);
      if (last <= first) continue;
      for (let i = 0; i <= 7; i++) {
        const v = i / 7,
          s = first + (last - first) * v;
        const w = sin(v * Math.PI);
        p.set(4.62 - 11.12 * s, 1.16 + l.height * (1.22 - 0.36 * s) + l.slope * s, l.z + 0.62 * s - 0.42);
        ink.point(p, (0.21 + 0.65 * w) * l.size * settings.boltWidth, dash * w * 0.87, 1, i === 0);
      }
    }
    // Root glow follows the jet at launch, then hangs at the takeoff toe.
    center.copy(origin).addScaledVector(Y, 0.14);
    glint(0.85, ease(57.2, 58, f) * (1 - ease(58, 61, f)));
  };
}

// Subframe sweeps carry the actual twist and height of the blade through
// its fastest part. Bake the release poses once, retain no playback history.
export function steelSweep(performer: Performer, settings: FlashSettings) {
  const samples = 100,
    tip = new V(),
    base = new V();
  const geometry = new T.PlaneGeometry(1, 1, samples, 1);
  const pos = geometry.getAttribute("position");
  for (let k = 0; k <= samples; k++) {
    performer.sample((59.4 + k * 0.07) / FPS);
    base.set(0.025, 0, 0).applyMatrix4(performer.blade.matrixWorld);
    tip.set(BLADE, spineY(1), 0).applyMatrix4(performer.blade.matrixWorld);
    pos.setXYZ(k, tip.x, tip.y, tip.z);
    pos.setXYZ(samples + k + 1, base.x, base.y, base.z);
  }
  performer.sample(0);
  const frame = { value: 0 },
    width = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { frame, width },
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: `
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float frame,width;
      varying vec2 st;
      void main(){
        float age=frame-59.4-7.*st.x;
        float d=(1.-st.y)/width;
        float life=smoothstep(-.02,.11,age)*(1.-smoothstep(.21,2.54,age));
        float arc=(1.-smoothstep(0.,.63,d))*.57+exp(-d*31.);
        float edge=1.-smoothstep(.0,.061,d);
        float a=min(1.,arc)*life*smoothstep(.0,.1,st.x)*(1.-smoothstep(.63,1.,st.x));
        vec3 tint=mix(vec3(1.86,.46,.036),vec3(4.56,3.42,1.21),edge);
        gl_FragColor=vec4(tint*a,.76*a);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Edge sweep";
  mesh.renderOrder = 4;
  return {
    mesh,
    draw(f: number) {
      mesh.visible = f > 59.4 && f < 69;
      frame.value = f;
      width.value = settings.boltWidth;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

// A broken, faceted gold-white wake. Thin strips on different planes
// converge behind the runner, rather than a screen-fixed horizontal bar.
export function jet(settings: FlashSettings) {
  const geometry = new T.PlaneGeometry(1, 1, 80, 8);
  const frame = { value: 0 },
    head = { value: new V() },
    width = { value: 1 };
  const group = new T.Group();
  const sheets = [0, 1, 2].map(layer => {
    const mat = new T.ShaderMaterial({
      uniforms: { frame, head, width, layer: { value: layer } },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      premultipliedAlpha: true,
      vertexShader: `
        varying vec2 st;
        varying float life;
        uniform vec3 head;
        uniform float frame,layer,width;
        void main(){
          st=uv;
          float u=uv.x,v=uv.y*2.-1.;
          float spread=smoothstep(56.9,59.6,frame);
          float decay=smoothstep(62.2+layer*.57,69.4+layer*.31,frame);
          life=spread*(1.-decay);
          vec3 p=mix(head,vec3(4.19,1.12,-.48),u);
          float angle=layer==0.?.13:layer==1.?1.13:-.85;
          vec2 side=vec2(cos(angle),sin(angle));
          float bevel=pow(max(0.,sin(u*3.14159)),.48);
          float r=(layer==0.?.59:.48)*width*bevel*(1.-.39*u)*life;
          p.yz+=side*(v*r+bevel*.07*sin(layer*6.7+u*5.2-frame*.33));
          // Sweep the hot core behind the target, with a clear leading edge.
          p.z-=.36+layer*.21+1.09*bevel;
          p.y+=layer==2.?-.48:.24*layer;
          p.y+=layer==0.?-.12*u:.34*u;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `
        uniform float frame,layer;
        varying vec2 st;
        varying float life;
        ${brine}
        void main(){
          float u=st.x,v=st.y*2.-1.;
          float t=frame-57.;
          float h=noise(vec2(u*3.1+t*.44,v*8.+.36*sin(u*7.)+layer*6.));
          float rake=noise(vec2(1.4*u+.25*t,v*20.+u*2.1));
          float facets=h*.71+.29*rake;
          float ridge=abs(v)*.53+u*.38+(1.-life)*.94;
          float mask=smoothstep(.0,.098,u)*(1.-smoothstep(.74,.99,u));
          float flame=facets*.92+.13-ridge;
          float tip=1.-smoothstep(.0,.18,u);
          float opacity=smoothstep(.0,.042,flame-.21*tip)*smoothstep(.16,.31,rake+.08*h);
          opacity*=.39+.61*smoothstep(.025,.21,abs(v-.24*cos(9.*u+layer*1.5)));
          float white=smoothstep(.51,.54,flame);
          vec3 c=mix(vec3(.93,.085,.001),vec3(1.64,.55,.002),cut(flame,.102));
          c=mix(c,vec3(2.06,1.19,.012),cut(flame,.31));
          c=mix(c,vec3(3.32,3.01,1.31),white);
          float a=life*mask*opacity*(layer==0.?.84:.62);
          gl_FragColor=vec4(c*a,.94*a);
        }`,
    });
    const mesh = new T.Mesh(geometry, mat);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mat;
  });
  return {
    group,
    draw(f: number, pivot: T.Vector3) {
      group.visible = settings.style === "original" && f > 57 && f < 70;
      if (!group.visible) return;
      frame.value = f;
      head.value.copy(pivot);
      head.value.y += 0.47;
      head.value.x -= 0.86;
      width.value = settings.boltWidth;
    },
    dispose() {
      geometry.dispose();
      for (const m of sheets) m.dispose();
    },
  };
}
