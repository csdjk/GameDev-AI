import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// The surface and the narrow foam band read the same field. BA hold a
// two-stage delayed height for the foam, independent of screen resolution.
export const poolWaveField = /* glsl */ `
uniform highp sampler2D poolWaveMap;
uniform float poolWaveGain;
vec3 contactField(vec2 surface, float time) {
  if (poolWaveGain == 0.) return vec3(0.);
  vec2 d = 1. / vec2(textureSize(poolWaveMap, 0));
  vec2 l = textureLod(poolWaveMap, surface - vec2(d.x, 0.), 0.).ra;
  vec2 r = textureLod(poolWaveMap, surface + vec2(d.x, 0.), 0.).ra;
  vec2 b = textureLod(poolWaveMap, surface - vec2(0., d.y), 0.).ra;
  vec2 t = textureLod(poolWaveMap, surface + vec2(0., d.y), 0.).ra;
  vec4 h = time < contactTime ? vec4(l.y, r.y, b.y, t.y) : vec4(l.x, r.x, b.x, t.x);
  return poolWaveGain * vec3((h.xz - h.yw) / (210. * d), dot(h, vec4(.25)));
}`;

const batch = 8;
const simulation = /* glsl */ `
uniform sampler2D field;
uniform vec2 texel;
uniform bool activeField, advance;
uniform float damping, recovery, dt;
uniform int count;
uniform vec4 paths[${batch}];
uniform float amplitudes[${batch}];

// Integrate a soft brush along each new piece of the pointer path. Adjacent
// segments share the end caps, so dense input cannot repeatedly stamp a dip.
float disturb(vec2 uv, vec4 path) {
  vec2 delta = (uv - path.xy) / .013;
  vec2 edge = (path.zw - path.xy) / .013;
  float len = length(edge);
  if (len == 0.) {
    float q = dot(delta, delta) * .5;
    return (q - 1.) * exp(-q);
  }
  float along = dot(delta, edge) / len;
  float across = dot(delta, vec2(-edge.y, edge.x)) / len;
  float weight = smoothstep(-1.7, 1.7, along) - smoothstep(-1.7, 1.7, along - len);
  float q = across * across;
  return weight * (q - 1.) * exp(-.5 * q);
}

void main() {
  vec2 uv = gl_FragCoord.xy * texel;
  vec4 state = activeField ? texture2D(field, uv) : vec4(0.);
  if (advance) {
    // Clamp-to-edge gives a reflecting wall (zero normal derivative).
    float neighbours = texture2D(field, uv + vec2(texel.x, 0.)).r
                     + texture2D(field, uv - vec2(texel.x, 0.)).r
                     + texture2D(field, uv + vec2(0., texel.y)).r
                     + texture2D(field, uv - vec2(0., texel.y)).r;
    float velocity = (state.r - state.g) * damping;
    // A small restoring force keeps a trailing ripple behind the leading crest
    // and returns the mean height to rest after a long stroke against a wall.
    float next = state.r + velocity + .38 * (neighbours - 4. * state.r)
               - (18. * dt) * (18. * dt) * state.r;
    state.rg = vec2(next, state.r);
    state.ba = mix(state.ba, state.rb, recovery);
  }
  vec2 impulse = vec2(0.);
  for (int i = 0; i < count; ++i) {
    vec4 path = paths[i];
    if (any(greaterThan(abs(uv - .5 * (path.xy + path.zw)), .5 * abs(path.zw - path.xy) + .06))) continue;
    // A tap impacts one spot. A drag spreads a gentler push along its path.
    float speed = all(equal(path.xy, path.zw)) ? 240. : 72.;
    impulse += amplitudes[i] * disturb(uv, path) * vec2(1., 1. - speed * dt);
  }
  // Store velocity as the difference between current and previous height.
  state.rg += impulse;
  gl_FragColor = state;
}`;

export function createPoolWaves(renderer: T.WebGLRenderer, foamRecovery: T.IUniform<number>) {
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer:coarse)").matches;
  const size = coarse ? 128 : 256;
  // Keep speed = sqrt(.38) * Hz / size constant, below the 2D CFL limit.
  const hz = coarse ? 45 : 90;
  let read = new T.WebGLRenderTarget(size, size, {
    type: T.HalfFloatType, depthBuffer: false, stencilBuffer: false,
    minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false,
  });
  let write = read.clone();
  const uniforms = {
    poolWaveMap: { value: null as T.Texture | null },
    poolWaveGain: { value: 0 },
  };
  const inputs = {
    field: uniforms.poolWaveMap, activeField: { value: false }, dt: { value: 1 / hz },
    texel: { value: new T.Vector2(1 / size, 1 / size) },
    advance: { value: false }, damping: { value: Math.exp(-2.9 / hz) },
    recovery: { value: 1 }, count: { value: 0 },
    paths: { value: Array.from({ length: batch }, () => new T.Vector4()) },
    amplitudes: { value: new Float32Array(batch) },
  };
  const material = new T.ShaderMaterial({
    name: "Pool wave propagation", uniforms: inputs,
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: simulation, depthTest: false, depthWrite: false, blending: T.NoBlending,
  });
  const quad = new FullScreenQuad(material);
  const queue: number[] = [];
  let last = 0, remainder = 0, end = 0;
  function reset() {
    queue.length = 0;
    inputs.activeField.value = false;
    uniforms.poolWaveGain.value = 0;
    uniforms.poolWaveMap.value = null;
    remainder = 0;
  }
  function update(time: number, paused: boolean) {
    if (time < last) reset();
    const elapsed = time - last;
    last = time;
    if (!queue.length && time >= end) {
      if (inputs.activeField.value) reset();
      return;
    }
    if (inputs.activeField.value) remainder += elapsed * hz;
    const ticks = Math.floor(remainder);
    remainder -= ticks;
    // Bound catch-up after a suspended tab or a playback-speed change.
    let steps = Math.min(ticks, Math.ceil(hz * .1));
    if (!steps && (!queue.length || (inputs.activeField.value && !paused))) return;
    if (queue.length) end = time + 2;
    uniforms.poolWaveGain.value = Math.min(1, (end - time) * 2);
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear, xr = renderer.xr.enabled;
    renderer.autoClear = false;
    renderer.xr.enabled = false;
    try {
      inputs.recovery.value = 1 - Math.exp(-2 / Math.max(.001, hz * foamRecovery.value));
      let cursor = 0;
      do {
        inputs.advance.value = steps > 0;
        inputs.count.value = 0;
        // Apply inputs once, even on catch-up frames. Paused edits do not propagate.
        if (steps <= 1) {
          while (cursor < queue.length && inputs.count.value < batch) {
            const index = inputs.count.value++;
            inputs.paths.value[index].fromArray(queue, cursor);
            inputs.amplitudes.value[index] = queue[cursor + 4];
            cursor += 5;
          }
        }
        renderer.setRenderTarget(write);
        quad.render(renderer);
        uniforms.poolWaveMap.value = write.texture;
        inputs.activeField.value = true;
        const swap = read; read = write; write = swap;
        steps--;
      } while (steps > 0 || cursor < queue.length);
      queue.length = 0;
    } finally {
      renderer.setRenderTarget(target, face, level);
      renderer.autoClear = autoClear;
      renderer.xr.enabled = xr;
    }
  }
  return {
    uniforms, update, reset,
    add(x: number, y: number, amplitude: number, fromX = x, fromY = y) {
      queue.push(fromX, fromY, x, y, amplitude);
    },
    dispose() {
      reset();
      read.dispose(); write.dispose(); material.dispose(); quad.dispose();
    },
  };
}
