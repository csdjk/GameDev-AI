import * as T from "three";
import { ease, random } from "../../tide-cut/src/motion";
import { HIT, dashSlope, laneZ } from "./pose";
import type { FlashSettings } from "./index";
import type { createReceiver } from "./receiver";
import type { Ink } from "./strokes";

const { sin, cos, PI, abs, max, min } = Math;
type Cut = Pick<ReturnType<typeof createReceiver>, "front" | "tangent">;

// A faceted, swept volume behind the fighter, followed by the much thinner
// mark that stays in the world. The two have independent lifetimes.
export function lightningBeam(ink: Ink, settings: FlashSettings, { front, tangent }: Cut) {
  const time = { value: 0 },
    head = new T.Vector3(),
    radius = { value: 0 };
  const geometry = new T.CylinderGeometry(1, 1, 1, 18, 110, true);
  const material = new T.ShaderMaterial({
    uniforms: { time, head: { value: head }, radius },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: `
      uniform float time, radius;
      uniform vec3 head;
      varying vec3 brush;
      void main(){
        float u=position.y+.5;
        vec2 radial=vec2(position.x,-position.z);
        float tip=smoothstep(.0,.2,u);
        float cut=1.-smoothstep(.6,1.,u);
        float a=sin(33.*u+time*1.65)+.6*sin(71.*u-2.*time);
        float swell=(.12+.88*tip)*(.31+.69*cut)*(1.+.045*a);
        vec3 p=mix(head,vec3(4.45,.77,-.73),u);
        p.yz+=radial*radius*swell;
        p.z-=.48*sin(3.14159*u);
        vec3 n=normalMatrix*vec3(0.,radial);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        brush=vec3(u,abs(dot(normalize(n),normalize(-eye.xyz))),radial.x);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec3 brush;
      uniform float time;
      void main(){
        float u=brush.x, h=brush.z;
        float tooth=fract(1.7*h+u*.51+time*.043);
        float fringe=abs(tooth-.5)*2.;
        float erosion=smoothstep(3.2,5.65,time);
        float edge=brush.y+.12*fringe-.46*erosion;
        float end=1.-smoothstep(.85,.96,u+.11*fringe+erosion*.43);
        float a=smoothstep(.0,.038,u)*end*smoothstep(.13,.31,edge);
        vec3 hot=mix(vec3(1.4,.26,.002),vec3(2.7,1.65,.008),smoothstep(.3,.54,edge));
        hot=mix(hot,vec3(5.1,4.5,1.95),smoothstep(.68,.78,edge));
        // In the studio mirror, retain a soft warm pool under the stroke.
        gl_FragColor=vec4(hot,1.)*a*(cameraPosition.y<0. ? .052 : 1.);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Thunder beam";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const p = new T.Vector3(),
    fork = new T.Vector3(),
    rand = random(741);
  const cuts = Array.from({ length: 16 }, (_, i) => ({
    side: i % 2 ? 1 : -1,
    offset: 0.12 + 0.28 * rand(),
    flare: 0.16 + 0.72 * rand(),
    start: 0.01 + 0.51 * rand(),
    span: 0.14 + 0.48 * rand(),
    width: 0.018 + 0.056 * rand(),
    phase: 6.28 * rand(),
  }));

  // The small irregular discharges peel off the core. Their path stays
  // fixed as the pulse travels, instead of resampling random vertices.
  function discharge(start: number, travel: number, life: number, width: number, knots: number[][]) {
    const points = [new T.Vector3(...knots[0])];
    let length = 0;
    const distances = [0];
    for (let i = 1; i < knots.length; i++) {
      const a = points[points.length - 1],
        b = new T.Vector3(...knots[i]);
      const steps = Math.ceil(a.distanceTo(b) * 9);
      for (let j = 1; j <= steps; j++) {
        const u = j / steps;
        const v = new T.Vector3().lerpVectors(a, b, u);
        if (j < steps) v.addScaledVector(p.set(rand() - 0.5, rand() - 0.5, rand() - 0.5), 0.12);
        length += v.distanceTo(points[points.length - 1]);
        distances.push(length);
        points.push(v);
      }
    }
    const offsets = points.map(() => rand() * 2 * PI);
    return (f: number) => {
      if (f < start || f >= start + travel + life) return;
      for (let i = 0; i < points.length; i++) {
        const u = distances[i] / length,
          t = f - start - travel * u;
        const pulse = ease(0, 0.37, t) * (1 - ease(0.24 * life, life, t));
        const taper = 0.12 + 0.88 * sin(PI * u);
        p.copy(points[i]);
        p.y = max(0.024, p.y + 0.046 * sin(offsets[i] + f * 1.33) * taper);
        p.x += 0.065 * sin(19 * u + f * 0.94) * taper;
        const r = width * settings.boltWidth * taper * (0.89 + 0.27 * sin(27 * u + f));
        ink.point(p, r * pulse, 1.2 * pulse, 0, i === 0);
        if (i % 13 === 6 && pulse > 0.02 && settings.branches > 0) {
          const dir = i % 2 ? 1 : -1;
          fork.copy(p);
          for (let k = 1; k <= 4; k++) {
            fork.x -= k === 2 ? -0.047 : 0.13;
            fork.y = max(0.018, fork.y + dir * (k === 3 ? -0.042 : 0.104) * settings.branches);
            fork.z += 0.04;
            ink.point(fork, r * (0.43 - 0.1 * k) * pulse, pulse * (1 - 0.19 * k) * settings.branches, 0, false);
          }
          ink.point(p, r * pulse, 1.2 * pulse, 0, true);
        }
      }
    };
  }
  const arcs = [
    discharge(57, 1.8, 3.2, 0.048, [
      [3.9, 0.1, -0.1],
      [4.4, 0.58, -0.35],
      [4.08, 0.48, -0.5],
      [4.18, 1.36, -0.6],
      [3.53, 1.08, -0.7],
      [2.93, 1.76, -0.74],
      [2.05, 1.29, -0.58],
    ]),
    discharge(61.45, 3.35, 4.3, 0.058, [
      [4.33, 0.29, -0.52],
      [3.78, 0.75, -0.48],
      [3.03, 0.45, -0.6],
      [3.29, 0.73, -0.55],
      [2.36, 0.88, -0.45],
      [1.72, 0.43, -0.5],
      [0.68, 0.6, -0.59],
      [-0.27, 0.13, -0.63],
      [-0.72, 0.37, -0.61],
      [-1.25, 0.13, -0.58],
    ]),
    discharge(63.7, 4.8, 6.45, 0.054, [
      [3.96, 0.1, -0.27],
      [2.44, 0.24, 0.18],
      [2.79, 0.45, 0.14],
      [1.28, 0.34, -0.05],
      [0.47, 0.92, -0.23],
      [0.6, 0.62, -0.08],
      [-0.5, 0.49, -0.01],
      [-1.29, 0.05, -0.55],
      [-2.64, 0.25, 0.22],
      [-3.12, 0.13, 0.24],
      [-3.65, 0.53, 0.29],
      [-4.31, 0.16, 0.42],
      [-5.51, 0.025, 0.24],
    ]),
    discharge(67.5, 3.5, 6.3, 0.032, [
      [1.3, 0.3, 0.6],
      [0.49, 0.07, 0.9],
      [-0.39, 0.19, 1.04],
      [-0.24, 0.38, 0.83],
      [-1.12, 0.21, 0.97],
      [-2.22, 0.54, 0.83],
      [-2.38, 0.19, 0.98],
      [-3.53, 0.08, 0.83],
    ]),
  ];
  function draw(f: number, pivot: T.Vector3) {
    const t = f - HIT;
    const power = ease(57.3, 59.25, f) * (1 - ease(63.4, 65.8, f));
    mesh.visible = power > 0.002;
    if (mesh.visible) {
      time.value = t;
      const x = pivot.x - 0.46;
      head.set(x, 0.82 + 0.31 * ease(57, 60, f), laneZ(x) - 0.51);
      radius.value = (0.22 + 0.175 * ease(60.5, 62.25, f)) * settings.boltWidth * power;
      for (const s of cuts) {
        for (let i = 0; i <= 8; i++) {
          const v = i / 8,
            u = s.start + s.span * v;
          const w = sin(PI * v);
          p.set(
            x + (4.76 - x) * u,
            head.y - 0.16 * u + s.side * (s.offset + u * s.flare + 0.035 * sin(f + s.phase + v * 7)),
            head.z - 0.11 - u * 0.6,
          );
          ink.point(p, s.width * w * power * settings.boltWidth, power * (1 - 0.82 * v), 1, i === 0);
        }
      }
    }
    for (const arc of arcs) arc(f);
    if (t < 0 || t > 18) return;
    // Preserve the measured cut across the shell. Within a short distance
    // the luminous afterimage levels out and runs parallel to the dash.
    // Once the dash is over, pull the afterimage clear of the crouching face.
    const tip = front.x - 6.33 * ease(-0.1, 1.8, t) + 3.27 * ease(5, 8, t),
      end = front.x + 6.5 * ease(-0.1, 1.1, t);
    for (let i = 0; i <= 192; i++) {
      const u = i / 192,
        x = tip + (end - tip) * u,
        d = x - front.x;
      const bend = T.MathUtils.clamp(d, -0.32, 0.32);
      const tail = d - bend;
      const y = front.y + ((bend + 0.025 * tail) * tangent.y) / tangent.x;
      p.set(x, y, front.z + 0.012 - 0.21 * ease(0.32, 2.2, abs(d)) + dashSlope * tail);
      const edge = min(1, 8 * u, 9 * (1 - u));
      const fade = 1 - ease(10, 16, t + (1.65 * abs(d)) / 6 + sin(x * 5.3) + 0.62 * cos(x * 17.8));
      ink.point(p, edge * (0.018 + 0.019 * power) * settings.boltWidth, edge * fade * (1.4 + power), 1, i === 0);
    }
  }
  return {
    mesh,
    draw,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
