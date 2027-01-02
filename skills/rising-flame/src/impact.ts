import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { WebGLContext } from "../../../website/rendering/effect";
import { profile } from "../../tide-cut/src/blade";
import { ease, length as bladeLength } from "../../tide-cut/src/motion";
import { launch, type Fighter } from "./path";
import { FPS } from "./pose";

export const targetCenter = new T.Vector3(-1.8414, 0.7, 0.5119);
export const radius = 0.32,
  barrel = 0.76;
export type Contact = { frame: number; point: T.Vector3; direction: T.Vector3 };

// Use the cutting edge of the curved blade, including the tapered point.
const edge = Array.from({ length: 129 }, (_, i) => {
  const u = 1 - i / 128;
  const { back, width } = profile(u);
  return new T.Vector3(u * bladeLength, back - width, 0);
});

export function firstContact(fighter: Fighter, center = targetCenter): Contact | undefined {
  const delta = new T.Vector3();
  const matrix = fighter.blade.matrixWorld;
  function overlap(frame: number) {
    fighter.sample(frame / FPS);
    return edge.find((p) => {
      delta.copy(p).applyMatrix4(matrix).sub(center);
      delta.y = Math.max(0, Math.abs(delta.y) - barrel / 2);
      return delta.lengthSq() <= radius * radius;
    });
  }

  // The sword can enter and leave between two whole frames. Bracket the
  // first entry during the upswing, then refine only that interval.
  const step = 1 / 8;
  for (let f = 38; f <= launch; f += step) {
    const inside = overlap(f);
    if (!inside) continue;
    let lo = Math.max(38, f - step),
      hi = f,
      local = inside;
    while (hi - lo > 1e-6) {
      const mid = (lo + hi) / 2;
      const p = overlap(mid);
      if (p) {
        hi = mid;
        local = p;
      } else lo = mid;
    }
    // Follow the same material point for both velocity samples.
    fighter.sample((hi - 0.01) / FPS);
    const previous = local.clone().applyMatrix4(matrix);
    fighter.sample((hi + 0.01) / FPS);
    const direction = local.clone().applyMatrix4(matrix).sub(previous).normalize();
    fighter.sample(hi / FPS);
    return { frame: hi, point: local.clone().applyMatrix4(matrix), direction };
  }
}

// Spend 50 ms on the contact pose. Repay that time smoothly in recovery
// so frame seeks, iteration boundaries and the next strike stay in sync.
export function strikeFrame(raw: number, hit: number, hold: boolean) {
  if (!hold || raw <= hit) return raw;
  const delay = Math.min(raw - hit, 0.05 * FPS);
  return raw - delay * (1 - ease(82, 104, raw));
}

const fragmentShader = `
  varying vec2 uv0;
  uniform sampler2D colorMap;
  uniform vec2 point, axis;
  uniform float aspect, beat, strength;
  float hash(float x) { return fract(sin(x*89.456)*753.23); }
  void main() {
    vec4 src = texture2D(colorMap, uv0);
    vec2 delta = (uv0-point)*vec2(aspect,1.);
    vec2 q = vec2(dot(delta,vec2(axis.y,-axis.x)),dot(delta,axis));
    float r = length(q);
    float envelope = 1.-smoothstep(.12,.66,r);
    if(envelope <= 0.) { gl_FragColor = src; return; }
    float a = atan(q.y,q.x+1.e-7);
    float ang = (a+3.1415926)*4.456338;
    float cell = floor(ang);
    float rand = hash(cell), offset = hash(cell+21.);
    float punch = smoothstep(0.,.18,beat)*(1.-smoothstep(.80,1.28,beat));
    float fade = smoothstep(0.,.46,beat)*(1.-smoothstep(1.1,5.6,beat));

    // A broken red corona behind the near-black silhouette. Keep the
    // brightest edges of the fire and the fractured shell distinct.
    float streak = sin(7.*a-1.)*.024+sin(14.*a+1.7)*.012+sin(21.*a-.4)*.016;
    float rim = 1.-smoothstep(.143,.187,r+streak);
    float y = dot(src.rgb,vec3(.24,.68,.08));
    float subject = smoothstep(.025,.14,y);
    vec3 ink = mix(vec3(.012,.002,.003),vec3(.35,.009,.0003),smoothstep(.03,.25,y));
    ink = mix(ink,vec3(.92,.052,.0002),smoothstep(.45,.61,y));
    ink = mix(ink,vec3(.006,.002,.009),subject*rim*.87);
    ink += vec3(1.07,.125,.002)*rim*(1.-subject);
    ink = mix(ink,vec3(1.68,.74,.1),smoothstep(.86,1.32,y));

    // Vary the gaps between the sparks. Clear a lane around the rising cut.
    float side = smoothstep(.09,.35,abs(q.x)/max(r,.001));
    float wind = max(0.,1.-abs(fract(ang)-.5+(offset-.5)*.42)*2.8);
    float spit = (.63*rand+.13)*pow(wind,5.);
    float spray = (1.-smoothstep(.017,.021,r-.32*spit-streak*.48))*smoothstep(.012,.045,r)*side;
    float cut = abs(q.x+q.y*q.y*.35-.014*q.y);
    float blade = max(0.,1.-abs(q.y-.015)*4.9);
    float stroke = (1.-smoothstep(.001,.0028,cut-.0038*blade))*
                   (1.-smoothstep(.145,.213,abs(q.y-.04)));
    ink = mix(ink,vec3(3.1,1.63,.37),max(stroke,spray));
    vec3 col = mix(src.rgb,ink,punch*envelope*min(strength,1.));

    // Concentrate the white heat at the point. The red spill and the
    // narrow glint stop short of washing out the cracks on either side.
    vec2 focus = q*vec2(1.09,.82);
    float core = exp2(-5400.*dot(focus,focus));
    float lead = exp2(-cut*195.-abs(q.y-.015)*19.);
    vec3 heat = vec3(7.4,5.1,2.65)*core + vec3(2.55,1.41,.32)*lead;
    col += strength*(punch*heat + fade*vec3(2.17,.27,.01)*exp2(-57.*r));

    float l = r-max(0.,beat-.25)*(.012+.035*rand);
    float st = abs(fract(ang)-.5+(rand-.5)*.44)*r;
    float lance = (1.-smoothstep(.001,.01,st))*(1.-smoothstep(.008,.026+.09*offset,l))*
                  smoothstep(-.03,.018,l)*step(.42,rand)*smoothstep(.015,.046,r)*side;
    col += vec3(2.23,.61,.045)*lance*fade*strength;
    gl_FragColor = vec4(col,src.a);
  }`;

export function makeImpact(
  { renderer, setPostEffect }: Partial<Pick<WebGLContext, "renderer" | "setPostEffect">>,
  contact: Contact,
) {
  // The standalone pose sampler has no render pipeline.
  if (!renderer || !setPostEffect) return;
  const point = new T.Vector2(),
    axis = new T.Vector2();
  const colorMap = { value: null as T.Texture | null };
  const aspect = { value: 1 },
    beat = { value: 0 },
    strength = { value: 0 };
  const shader = new T.ShaderMaterial({
    uniforms: {
      colorMap,
      point: { value: point },
      axis: { value: axis },
      aspect,
      beat,
      strength,
    },
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    toneMapped: false,
    vertexShader: `varying vec2 uv0;
      void main() { uv0=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader,
  });
  const pass = new FullScreenQuad(shader);
  const out = new T.WebGLRenderTarget(1, 1, {
    colorSpace: T.LinearSRGBColorSpace,
    depthBuffer: false,
  });
  const p = new T.Vector4(),
    d = new T.Vector4();
  let warmup = false;
  setPostEffect((color, _depth, w, h, vp) => {
    if (!vp) return color;
    const active = strength.value > 0 && beat.value > 0 && beat.value < 5.6;
    if (!active && !warmup) return color;
    const { point: origin, direction } = contact;
    p.set(origin.x, origin.y, origin.z, 1).applyMatrix4(vp);
    if (p.w <= 0 || Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > p.w) return color;
    point.set(0.5 + (0.5 * p.x) / p.w, 0.5 + (0.5 * p.y) / p.w);
    // Project the tangent in the actual capture camera, in pixel proportions.
    d.set(direction.x, direction.y, direction.z, 0).applyMatrix4(vp);
    aspect.value = w / h;
    axis.set((d.x * p.w - p.x * d.w) * aspect.value, d.y * p.w - p.y * d.w);
    if (axis.lengthSq() < 1e-12) return color;
    axis.normalize();
    if (out.texture.type !== color.type) {
      out.dispose();
      out.texture.type = color.type;
    }
    out.setSize(w, h);
    colorMap.value = color;
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(out);
      pass.render(renderer);
      // Do not replace the studio image during the hidden first draw.
      warmup = false;
      return active ? out.texture : color;
    } finally {
      renderer.setRenderTarget(previous);
    }
  });
  return {
    prime() {
      warmup = true;
    },
    draw(age: number, amount: number) {
      beat.value = age;
      strength.value = amount;
    },
    dispose() {
      setPostEffect();
      colorMap.value = null;
      pass.dispose();
      shader.dispose();
      out.dispose();
    },
  };
}
