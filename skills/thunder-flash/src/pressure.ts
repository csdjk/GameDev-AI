import * as T from "three";
import { ease, random } from "../../tide-cut/src/motion";
import { LAUNCH, BRAKE } from "./pose";
import type { Ink } from "./strokes";
import type { FlashSettings } from "./index";

const { sin, cos, PI } = Math;

// A local ignition and a much smaller contact at the stop. Both are in
// the world: neither a full-screen colour flash nor a change to the studio.
export function impulse(ink: Ink, settings: FlashSettings) {
  const origin = new T.Vector3(),
    end = new T.Vector3(),
    p = new T.Vector3(),
    rand = random(633);
  const rays = Array.from({ length: 28 }, (_, i) => {
    const angle = ((i + 0.15 + rand() * 0.74) / 28) * 2 * PI;
    return {
      v: new T.Vector3(cos(angle), sin(angle) * 0.86, rand() - 0.5).normalize(),
      size: 0.62 + rand() ** 2 * 1.81,
      start: rand() * 0.85,
      colour: i % 4 === 0 ? 0.09 : 0.98,
      r: 0.018 + rand() ** 1.7 * 0.084,
    };
  });
  const amount = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { amount },
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 coord;
      varying float height;
      void main(){
        coord=position.xy;
        vec4 eye=modelViewMatrix*vec4(0.,0.,0.,1.);
        vec2 offset=position.xy*length(modelMatrix[0].xyz);
        height=modelMatrix[3].y+dot(viewMatrix[1].xy,offset);
        eye.xy+=offset;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float height;
      uniform float amount;
      void main(){
        float r=length(coord);
        float beam=exp(-abs(coord.y)*65.)*(1.-smoothstep(.03,.98,abs(coord.x)));
        float spot=exp(-r*r*26.);
        float mist=exp(-r*r*5.)*(1.-smoothstep(.72,1.,r));
        vec3 bloom=vec3(3.5,2.4,.62)*(1.1*spot+.35*beam)+vec3(1.08,.418,.012)*mist;
        float alpha=amount*smoothstep(.0,.33,height)*(1.-smoothstep(.66,.99,r));
        gl_FragColor=vec4(bloom,alpha);
      }`,
  });
  const glow = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  glow.renderOrder = 6;
  glow.frustumCulled = false;

  function draw(f: number, guard: T.Vector3) {
    const age = f - LAUNCH;
    const t = f - BRAKE;
    const refined = settings.style !== "original";
    const ignite = refined
      ? ease(-0.46, 0.27, age) * (1 - ease(0.49, 3.24, age))
      : ease(-1, 0.52, age) * (1 - ease(0.56, 3.9, age));
    const contact = ease(-1.21, 0, t) * (1 - ease(0, 3, t));
    const focus =
      ease(34, 35.5, f) * (1 - ease(35.5, 38.8, f)) + ease(110.8, 111.5, f) * (1 - ease(111.5, 114.5, f));
    amount.value = 0.86 * ignite + 0.46 * contact + 0.19 * focus;
    glow.visible = amount.value > 0;
    if (glow.visible) {
      if (contact) glow.position.set(-6.18, 0.08, 0.26);
      else if (ignite && refined) glow.position.set(3.79, 0.28, -0.15);
      else if (ignite) glow.position.set(3.42, 0.69, -0.145);
      else glow.position.copy(guard);
      glow.position.z += 0.12;
      glow.scale.setScalar(ignite ? (refined ? 1.36 : 1.85) : contact ? 1.09 : 0.61);
    }
    if (age > -0.53 && age < 6.4) {
      if (refined) origin.set(3.78, 0.115, -0.105);
      else origin.set(3.24, 0.61, -0.29);
      for (const r of rays) {
        const a = age + 0.5 - r.start;
        if (a <= 0 || a > 5.7) continue;
        const extent = r.size * ease(0, 4.8, a),
          fade = 1 - ease(1, 5.7, a);
        const center = ease(0.4, 5.8, a);
        for (let k = 0; k <= 4; k++) {
          const u = k / 4;
          const s = center + (1 - center) * u;
          end.copy(origin).addScaledVector(r.v, s * extent);
          end.y = Math.max(0.014, end.y);
          ink.point(end, settings.boltWidth * r.r * (1 - u) * fade, fade * 1.22 * (1 - u * u), r.colour, k === 0);
        }
      }
    }
    // Pressure travels up and back from the floor, with a sharp leading
    // edge and a detached, thinner filament that dissolves into the dust.
    if (t > -0.85 && t < 22) {
      for (let j = 0; j < 3; j++) {
        const a = t + 0.85 - j * 1.38;
        if (a <= 0) continue;
        const life = ease(0, 3, a) * (1 - ease(5, 18, a));
        const spread = ease(0, 16, a) * settings.dust;
        for (let i = 0; i <= 35; ++i) {
          const u = i / 35,
            arc = u * (1.55 + 1.87 * spread);
          const x = -6.11 + 0.13 * j + spread * (u * 1.13 + 1.74 * sin(arc));
          const y = 0.019 + spread * (0.59 + 0.09 * j) * (1 - cos(arc));
          p.set(x, y, 0.39 - 0.4 * j + u * 0.25 * sin(arc));
          const tip = sin(PI * u);
          ink.point(
            p,
            (0.021 + 0.023 * j) * tip * tip * life,
            0.42 * life * tip * settings.dust,
            j === 0 ? 0.89 : 0.54,
            i === 0,
          );
        }
      }
    }
  }
  return {
    mesh: glow,
    draw,
    dispose() {
      glow.geometry.dispose();
      material.dispose();
    },
  };
}
