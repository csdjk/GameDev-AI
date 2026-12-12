import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { Values } from "../catalog/data";

const vertex = /* glsl */ `
  varying vec2 coord;
  void main() { coord = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

const geometry = /* glsl */ `
  varying vec2 coord;
  uniform sampler2D depthBuffer;
  uniform vec2 fullSize, rawSize, invFocal, centerOffset, depthProjection;
  uniform float radius;
  vec2 texelCenter(vec2 uv) {
    return (clamp(floor(uv * fullSize), vec2(0.), fullSize - 1.) + .5) / fullSize;
  }
  float zAt(vec2 uv) { return texture2D(depthBuffer, uv).r; }
  vec3 viewAt(vec2 uv, float depth) {
    float eye = depthProjection.y / (2. * depth - 1. + depthProjection.x);
    return vec3((2. * uv - 1. + centerOffset) * invFocal * eye, -eye);
  }
  // Hardware depth is affine across a projected triangle. Extrapolate each
  // side's depth back to the center to avoid deriving a normal across a silhouette.
  vec3 derivative(vec2 uv, vec2 stepUV, float depth, vec3 p) {
    vec2 l = texelCenter(uv - stepUV), r = texelCenter(uv + stepUV);
    float dl = zAt(l), dr = zAt(r);
    float errL = abs(2. * dl - zAt(texelCenter(l-stepUV)) - depth);
    float errR = abs(2. * dr - zAt(texelCenter(r+stepUV)) - depth);
    if (dl >= .999999 || all(equal(l,uv))) errL += 1.;
    if (dr >= .999999 || all(equal(r,uv))) errR += 1.;
    // At equal curvature, use the shorter eye-depth jump.
    if (abs(errL-errR) < .0000002) return abs(dl-depth) < abs(dr-depth)
      ? p-viewAt(l,dl) : viewAt(r,dr)-p;
    return errL < errR ? p-viewAt(l,dl) : viewAt(r,dr)-p;
  }
  vec3 normalAt(vec2 uv, float depth, vec3 p) {
    vec3 dx = derivative(uv,vec2(1./fullSize.x,0.),depth,p);
    vec3 dy = derivative(uv,vec2(0.,1./fullSize.y),depth,p);
    vec3 n = cross(dx,dy);
    float n2 = dot(n,n);
    if (n2 < 1.e-18) return normalize(-p);
    return n * (dot(n,p) > 0. ? -1. : 1.) * inversesqrt(n2);
  }
`;

const estimate = /* glsl */ `
  ${geometry}
  uniform float sinBias;
  void main() {
    vec2 uv = texelCenter(coord);
    float depth = zAt(uv);
    if (depth >= .999999) { gl_FragColor=vec4(.5,.5,1.,0.); return; }
    vec3 p = viewAt(uv,depth), n = normalAt(uv,depth,p);
    float projected = min(radius * .5 * fullSize.y / (-p.z * invFocal.y),
                          .45 * min(fullSize.x,fullSize.y));
    if (projected < 1.) { gl_FragColor=vec4(n*.5+.5,0.); return; }
    // Interleaved, frame-invariant angular and radial offsets avoid coherent
    // spokes and do not need temporal accumulation or camera motion vectors.
    // Two stratified ranks per 4x4 neighborhood. A co-prime permutation of the
    // radial ranks breaks the phase correlation that can draw stripes on flat walls.
    ivec2 tile = ivec2(gl_FragCoord.xy) & ivec2(3);
    int low = ((tile.x & 1) ^ (tile.y & 1))*2 + (tile.y & 1);
    int high = ((tile.x >> 1) ^ (tile.y >> 1))*2 + (tile.y >> 1);
    int rank = 4*low + high;
    float phase = (float(rank)+.5)/16.;
    float radialPhase = (float((rank*7 + 3) & 15)+.5)/16.;
    float occlusion = 0.;
    for (int i=0; i<HORIZON_DIRECTIONS; ++i) {
      float angle = (float(i) + phase) * (6.28318530718 / float(HORIZON_DIRECTIONS));
      vec2 ray = vec2(cos(angle),sin(angle));
      float horizon = sinBias;
      float stagger = fract(radialPhase + float(i) * .618034);
      vec2 previousOffset = vec2(0.);
      for (int j=0; j<HORIZON_STEPS; ++j) {
        // Cover each entire radial stratum; gaps here become visible bands on walls.
        float t = (float(j) + fract(stagger + float(j)*.414214)) / float(HORIZON_STEPS);
        vec2 offset = round(ray * max(1., projected * t*t));
        if (all(equal(offset, previousOffset))) continue;
        previousOffset = offset;
        vec2 tap = uv + offset/fullSize;
        if (any(lessThanEqual(tap,vec2(0.))) || any(greaterThanEqual(tap,vec2(1.)))) break;
        float d = zAt(tap);
        if (d >= .999999) continue;
        vec3 v = viewAt(tap,d) - p;
        float sq = dot(v,v), range = sq / (radius*radius);
        if (sq < 1.e-12 || range >= 1.) continue;
        float elevation = dot(n,v) * inversesqrt(sq);
        // Integrate only newly occluded elevations, weighted at the distance
        // of the horizon advance. Repeated samples on a wall cannot double-count it.
        occlusion += max(0.,elevation-horizon) * (1.-range);
        horizon = max(horizon,elevation);
      }
    }
    occlusion /= float(HORIZON_DIRECTIONS) * (1.-sinBias);
    gl_FragColor = vec4(n*.5+.5,clamp(occlusion,0.,1.));
  }`;

const compose = /* glsl */ `
  ${geometry}
  uniform sampler2D estimateMap, beauty;
  uniform float strength;
  uniform bool maskOnly;
  void main() {
    vec2 uv = texelCenter(coord);
    float depth = zAt(uv), visibility = 1.;
    if (strength > 0. && depth < .999999) {
      vec3 p = viewAt(uv,depth);
      // Raw pixels carry their receiver normal; on a reduced grid reconstruct
      // the full-resolution receiver normal to distinguish foreground and background.
      vec2 at = floor(uv * rawSize);
      vec3 n = all(equal(rawSize,fullSize))
        ? normalize(texture2D(estimateMap,(at+.5)/rawSize).rgb*2.-1.)
        : normalAt(uv,depth,p);
      float footprint = -p.z * 2. * invFocal.y / rawSize.y;
      float planeWidth = max(.012*radius,footprint*.65);
      float total = 0., sum = 0.;
      for(int y=-FILTER_RADIUS;y<=FILTER_RADIUS;++y) for(int x=-FILTER_RADIUS;x<=FILTER_RADIUS;++x) {
        vec2 cell = at + vec2(float(x),float(y));
        if (any(lessThan(cell,vec2(0.))) || any(greaterThanEqual(cell,rawSize))) continue;
        vec2 center = (cell+.5)/rawSize, sampleUV = texelCenter(center);
        float d = zAt(sampleUV);
        if (d >= .999999) continue;
        vec3 v = viewAt(sampleUV,d) - p;
        vec4 sampleAO = texture2D(estimateMap,center);
        vec3 otherNormal = normalize(sampleAO.rgb*2.-1.);
        float agreement = max(0.,dot(n,otherNormal));
        vec2 offset = (center-uv)*rawSize;
        float planeError = max(abs(dot(v,n)),abs(dot(v,otherNormal)));
        float weight = exp2(-(.85/float(FILTER_RADIUS))*dot(offset,offset) - 2.*planeError/planeWidth)
                     * pow(agreement,12.);
        sum += sampleAO.a * weight; total += weight;
      }
      float blocked = total > .0001 ? sum/total : 0.;
      visibility = pow(max(.03,1.-blocked),2.45*strength);
    }
    vec4 src = texture2D(beauty,uv);
    gl_FragColor = maskOnly ? vec4(vec3(visibility),1.) : vec4(src.rgb*visibility,src.a);
  }`;

const presets = {
  performance: { directions: 6, steps: 4, scale: .5, budget: 360000 },
  balanced: { directions: 8, steps: 6, scale: .75, budget: 650000 },
  high: { directions: 12, steps: 7, scale: 1, budget: 1100000 },
} as const;

export function installHbao(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera,
    amount: { value: number }, register: (fn?: StudioPostEffect) => void) {
  const half = renderer.extensions.has("EXT_color_buffer_float") ? T.HalfFloatType : T.UnsignedByteType;
  // The estimate contains bounded normals and occlusion, and never needs HDR.
  const raw = new T.WebGLRenderTarget(1,1,{ depthBuffer:false, minFilter:T.NearestFilter, magFilter:T.NearestFilter });
  const output = new T.WebGLRenderTarget(1,1,{ depthBuffer:false, type:half });
  raw.texture.name = "HBAO receiver normals and directional occlusion";
  output.texture.name = "HBAO filtered composite";
  let quality: keyof typeof presets = "high";
  const uniforms = {
    fullSize: { value:new T.Vector2() }, rawSize: { value:new T.Vector2() },
    invFocal: { value:new T.Vector2() }, centerOffset: { value:new T.Vector2() }, depthProjection: { value:new T.Vector2() },
    radius: { value:.48 }, sinBias: { value: Math.sin(T.MathUtils.degToRad(7)) },
    strength: amount, maskOnly: { value:false }, estimateMap: { value:raw.texture },
    beauty: { value:null as T.Texture | null }, depthBuffer: { value:null as T.DepthTexture | null },
  };
  const createMaterial = (shader: string) => new T.ShaderMaterial({
    vertexShader:vertex, fragmentShader:shader, uniforms, depthTest:false, depthWrite:false, toneMapped:false, blending:T.NoBlending,
  });
  const horizon = createMaterial(estimate), composite = createMaterial(compose);
  horizon.defines = { HORIZON_DIRECTIONS:presets.high.directions, HORIZON_STEPS:presets.high.steps };
  composite.defines = { FILTER_RADIUS:2 };
  const quad = new FullScreenQuad(horizon);
  register((color,depth,w,h) => {
    if (amount.value === 0 && !uniforms.maskOnly.value) return color;
    const preset = presets[quality];
    const ratio = Math.min(preset.scale,Math.sqrt(preset.budget/(w*h)));
    const rw = Math.max(1,Math.round(w*ratio)), rh = Math.max(1,Math.round(h*ratio));
    raw.setSize(rw,rh); output.setSize(w,h);
    uniforms.fullSize.value.set(w,h); uniforms.rawSize.value.set(rw,rh);
    const m = camera.projectionMatrix.elements;
    uniforms.invFocal.value.set(1/m[0],1/m[5]);
    uniforms.centerOffset.value.set(m[8],m[9]);
    uniforms.depthProjection.value.set(m[10],m[14]);
    uniforms.depthBuffer.value = depth; uniforms.beauty.value = color;
    const previous = renderer.getRenderTarget();
    try {
      if (amount.value > 0) {
        renderer.setRenderTarget(raw); quad.material = horizon; quad.render(renderer);
      }
      renderer.setRenderTarget(output); quad.material = composite; quad.render(renderer);
    } finally {
      renderer.setRenderTarget(previous);
    }
    return uniforms.maskOnly.value ? { diagnostic:output.texture } : output.texture;
  });
  return {
    setHbao(values: Values) {
      const r = Number(values.radius), b = Number(values.bias);
      uniforms.radius.value = Number.isFinite(r) ? T.MathUtils.clamp(r,.08,1.2) : .48;
      uniforms.sinBias.value = Math.sin(T.MathUtils.degToRad(Number.isFinite(b) ? T.MathUtils.clamp(b,0,25) : 7));
      const next = values.quality === "balanced" || values.quality === "performance" ? values.quality : "high";
      if (quality !== next) {
        quality = next;
        horizon.defines.HORIZON_DIRECTIONS = presets[next].directions;
        horizon.defines.HORIZON_STEPS = presets[next].steps;
        horizon.needsUpdate = true;
        composite.defines.FILTER_RADIUS = next === "high" ? 2 : 1;
        composite.needsUpdate = true;
      }
      uniforms.maskOnly.value = values.view === "occlusion";
    },
    dispose() { register(); quad.dispose(); horizon.dispose(); composite.dispose(); raw.dispose(); output.dispose(); },
  };
}
