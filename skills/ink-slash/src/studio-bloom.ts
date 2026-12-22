import * as T from "three";

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;
const downsample = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 offset;
  uniform bool extractBright, displayInput;
  uniform float threshold, knee;
  vec3 tap(vec2 uv) {
    vec3 c = texture2D(source, uv).rgb;
    if (!extractBright) return c;
    c = mix(c, vec3(0.), isinf(c));
    c = mix(vec3(0.), min(c, vec3(65504.)), greaterThanEqual(c, vec3(0.)));
    if (displayInput) c = sRGBTransferEOTF(vec4(c, 1.)).rgb;
    float peak = max(c.r, max(c.g, c.b));
    float k = threshold * knee;
    float soft = clamp(peak - threshold + k, 0., 2. * k);
    float excess = max(peak - threshold, soft * soft / max(4. * k, .00001));
    // Bound scattered highlights without clipping the direct image or changing their hue.
    return c * (min(excess, 8.) / max(peak, .00001));
  }
  void main() {
    vec2 d = offset;
    vec3 sum = tap(vUv + d) + tap(vUv - d) + tap(vUv + vec2(d.x,-d.y)) + tap(vUv + vec2(-d.x,d.y));
    #ifdef DUAL_KAWASE
      gl_FragColor = vec4((4. * tap(vUv) + sum) * .125, 1.);
    #else
      gl_FragColor = vec4(.25 * sum, 1.);
    #endif
  }
`;
const upsample = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D coarse, detail;
  uniform float spread;
  void main() {
    vec2 d = .5 / vec2(textureSize(coarse, 0));
    vec2 x = vec2(2. * d.x, 0.), y = vec2(0., 2. * d.y);
    vec3 axes = texture2D(coarse, vUv + x).rgb + texture2D(coarse, vUv - x).rgb
              + texture2D(coarse, vUv + y).rgb + texture2D(coarse, vUv - y).rgb;
    vec3 corners = texture2D(coarse, vUv + d).rgb + texture2D(coarse, vUv - d).rgb
                 + texture2D(coarse, vUv + vec2(d.x,-d.y)).rgb
                 + texture2D(coarse, vUv + vec2(-d.x,d.y)).rgb;
    vec3 halo = (axes + 2. * corners) / 12.;
    gl_FragColor = vec4(mix(texture2D(detail, vUv).rgb, halo, spread), 1.);
  }
`;
// The foil's registered print highlights have their own authored four-band response.
const combine = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D narrowMap, midMap, broadMap, wideMap;
  uniform float radius;
  vec3 tent(sampler2D map) {
    vec2 texel = 1. / vec2(textureSize(map, 0));
    vec2 d = texel * .85;
    return .25 * (texture2D(map, vUv + d).rgb + texture2D(map, vUv - d).rgb
      + texture2D(map, vUv + vec2(d.x,-d.y)).rgb + texture2D(map, vUv + vec2(-d.x,d.y)).rgb);
  }
  void main() {
    vec3 near = tent(narrowMap);
    vec3 medium = tent(midMap);
    vec3 far = tent(broadMap);
    vec3 spread = tent(wideMap);
    // Weights sum to one. The radius changes the support rather than amplifying a uniform field.
    vec3 col = mix(.78*near + .18*medium + .04*far, .08*near + .14*medium + .30*far + .48*spread, radius);
    gl_FragColor = vec4(col, 1.);
  }
`;
type Pass = (material: T.ShaderMaterial, target: T.WebGLRenderTarget) => void;

export function createStudioBloom(type: T.TextureDataType, initialThreshold: number, mobile: boolean,
  filter: "dual-kawase" | "multiscale" = "dual-kawase") {
  function target() {
    return new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false, colorSpace: T.LinearSRGBColorSpace });
  }
  const levels = Array.from({ length: 4 }, target);
  const high = {
    source: { value: levels[0].texture },
    offset: { value: new T.Vector2() },
    extractBright: { value: true }, displayInput: { value: false },
    threshold: { value: initialThreshold }, knee: { value: .5 },
  };
  const material = (fragmentShader: string, uniforms: Record<string, T.IUniform>) => new T.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const down = material(downsample, high);
  const dual = filter === "dual-kawase";
  if (dual) down.defines.DUAL_KAWASE = 1;
  const radius = { value: .5 };
  const up = dual ? material(upsample, {
    coarse: { value: null }, detail: { value: null }, spread: { value: 0 },
  }) : material(combine, {
    narrowMap: { value: levels[0].texture }, midMap: { value: levels[1].texture },
    broadMap: { value: levels[2].texture }, wideMap: { value: levels[3].texture }, radius,
  });
  // Keep each fine level readable until its matching reconstruction pass has finished.
  const outputs = Array.from({ length: dual ? levels.length - 1 : 1 }, target);
  return {
    controls: {
      threshold: { initial: initialThreshold, apply(value: number) { high.threshold.value = value; } },
      bloomKnee: { initial: .5, apply(value: number) { high.knee.value = value; } },
      bloomRadius: { initial: .5, apply(value: number) { radius.value = value; } },
    },
    render(color: T.Texture, width: number, height: number, displayReferred: boolean, pass: Pass) {
      let w = width, h = height;
      let source = color;
      for (let i = 0; i < levels.length; i++) {
        const first = i === 0;
        const factor = first && mobile ? 4 : 2;
        const next = levels[i];
        next.setSize(Math.max(1, Math.ceil(w / factor)), Math.max(1, Math.ceil(h / factor)));
        high.source.value = source;
        high.extractBright.value = first;
        high.displayInput.value = first && displayReferred;
        const spread = first ? factor / 4 : 1;
        high.offset.value.set(spread / w, spread / h);
        pass(down, next);
        source = next.texture; w = next.width; h = next.height;
      }
      for (let i = outputs.length - 1; i >= 0; i--) {
        const fine = levels[i], output = outputs[i];
        output.setSize(fine.width, fine.height);
        if (dual) {
          up.uniforms.coarse.value = source;
          up.uniforms.detail.value = fine.texture;
          // Vary how much light travels up from deeper levels without changing DC gain.
          up.uniforms.spread.value = .2 + .72 * radius.value;
        }
        pass(up, output);
        source = output.texture;
      }
      return source;
    },
    dispose() {
      for (const level of levels) level.dispose();
      for (const output of outputs) output.dispose();
      down.dispose();
      up.dispose();
    },
  };
}
