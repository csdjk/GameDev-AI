import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";

// These values are serialized in shared preview links.
export const AA = { off: 0, fxaa: 1, msaa2: 2, msaa4: 3, msaa8: 4, taa: 5, smaa: 6 } as const;
const sampleRequest = [0, 0, 2, 4, 8];
const jitter = [
  [1 / 16, -1 / 6], [-3 / 16, 1 / 6], [5 / 16, -7 / 18], [-5 / 16, -1 / 18],
  [3 / 16, 5 / 18], [-1 / 16, -5 / 18], [7 / 16, 1 / 18], [-7 / 16, 7 / 18],
];

const fragmentShader = /* glsl */ `
  varying vec2 uvScreen;
  uniform sampler2D source, previous, depthMap;
  uniform mat4 inverseViewProjection, lastViewProjection;
  uniform bool displayInput, hasDepth;
  uniform int method;
  uniform float historyWeight;
  uniform vec2 texel;
  vec3 readColor(vec2 uv) {
    vec3 raw = texture2D(source, uv).rgb;
    vec3 finite = mix(raw, vec3(0.), isinf(raw));
    finite = mix(vec3(0.), min(finite, vec3(65504.)), greaterThanEqual(finite, vec3(0.)));
    return displayInput ? sRGBTransferEOTF(vec4(finite, 1.)).rgb : finite;
  }
  float luma(vec3 c) { return sqrt(dot(c, vec3(.299,.587,.114))); }
  vec3 fxaa(vec2 uv, vec3 center) {
    float m = luma(center);
    float nw = luma(readColor(uv + vec2(-1.,1.)*texel));
    float ne = luma(readColor(uv + texel));
    float sw = luma(readColor(uv - texel));
    float se = luma(readColor(uv + vec2(1.,-1.)*texel));
    float lo = min(m,min(min(nw,ne),min(sw,se))), hi = max(m,max(max(nw,ne),max(sw,se)));
    if (hi-lo < max(.013, hi*.09)) return center;
    vec2 dir = vec2(sw+se-nw-ne, nw+sw-ne-se);
    float reduce = max((nw+ne+sw+se)*.03125,.0078125);
    dir = clamp(dir/(min(abs(dir.x),abs(dir.y))+reduce),-6.,6.)*texel;
    vec3 a = (readColor(uv-dir/6.)+readColor(uv+dir/6.))*.5;
    vec3 b = a*.5+(readColor(uv-dir*.5)+readColor(uv+dir*.5))*.25;
    float lb = luma(b);
    return lb < lo || lb > hi ? a : b;
  }
  void main() {
    vec2 uv = uvScreen;
    vec3 current = readColor(uv);
    float z = hasDepth ? texture2D(depthMap, uv).r : 1.;
    if (method == 1) current = fxaa(uv, current);
    if (method == 5 && historyWeight > 0.) {
      vec2 oldUV = uv;
      float projectedDepth = z;
      float weight = historyWeight;
      if (hasDepth) {
        vec4 world = inverseViewProjection * vec4(uv*2.-1., z*2.-1., 1.);
        vec4 clip = lastViewProjection * world;
        if (clip.w <= 0.) weight = 0.;
        else {
          vec3 ndc = clip.xyz / clip.w;
          oldUV = ndc.xy*.5+.5;
          projectedDepth = ndc.z*.5+.5;
        }
      }
      if (any(lessThan(oldUV,vec2(0.))) || any(greaterThan(oldUV,vec2(1.)))) weight = 0.;
      vec4 old = texture2D(previous, oldUV);
      if (hasDepth && abs(old.a - projectedDepth) > .0015 + 2.*fwidth(z)) weight = 0.;
      vec3 lo = current, hi = current;
      for (int y=-1; y<=1; y++) for (int x=-1; x<=1; x++) {
        vec3 neighbor = readColor(uv+vec2(x,y)*texel);
        lo = min(lo, neighbor); hi = max(hi, neighbor);
      }
      vec3 clamped = clamp(old.rgb, lo, hi);
      current = mix(current, clamped, weight);
    }
    gl_FragColor = vec4(current, z);
  }
`;

export function createAntialias(renderer: T.WebGLRenderer, type: T.TextureDataType, target?: T.WebGLRenderTarget) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const counts = (format: number): number[] =>
    Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) ?? []);
  const depthFormat = target?.stencilBuffer ? gl.DEPTH24_STENCIL8 : gl.DEPTH_COMPONENT24;
  const depthCounts = target?.depthBuffer ? counts(depthFormat) : null;
  const supported = target ? counts(target.texture.type === T.HalfFloatType ? gl.RGBA16F : gl.RGBA8)
    .filter(n => n > 1 && n <= 8 && (!depthCounts || depthCounts.includes(n))).sort((a,b) => a-b) : [];
  const initial = target ? AA.msaa8 : AA.taa;
  let mode: number = initial;
  let samples = 0, age = 0, phase = 0, settled = 0, width = 1, height = 1;
  let smaa: SMAAPass | undefined;
  let smaaRedraw = false;
  let buffer: T.WebGLRenderTarget | undefined, history: T.WebGLRenderTarget | undefined;
  const currentVP = new T.Matrix4(), lastVP = new T.Matrix4(), savedProjection = new T.Matrix4();
  const position = new T.Vector3(), lastPosition = new T.Vector3();
  const rotation = new T.Quaternion(), lastRotation = new T.Quaternion();
  let useStableHistory = false, wasPaused = false, previousLensScale = 1;
  const uniforms = {
    source: { value: null as T.Texture | null }, previous: { value: null as T.Texture | null },
    depthMap: { value: null as T.DepthTexture | null }, hasDepth: { value: false }, displayInput: { value: false },
    lastViewProjection: { value: lastVP }, inverseViewProjection: { value: new T.Matrix4() },
    texel: { value: new T.Vector2(1,1) }, method: { value: 0 }, historyWeight: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    vertexShader: "varying vec2 uvScreen;void main(){uvScreen=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader, uniforms, toneMapped: false, blending: T.NoBlending, depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  const makeBuffer = () => new T.WebGLRenderTarget(width, height, {type, depthBuffer: false});
  function resetHistory() { age = phase = settled = 0; useStableHistory = false; }
  function resize(w: number, h: number) {
    if (w === width && h === height) return;
    width = w; height = h;
    buffer?.setSize(w,h); history?.setSize(w,h); smaa?.setSize(w,h);
    uniforms.texel.value.set(1/w,1/h);
    resetHistory();
  }
  function sampleCount(value: number) {
    const requested = sampleRequest[value];
    if (!requested || !supported.length) return 0;
    return supported.filter(n => n <= requested).at(-1) ?? supported[0];
  }
  function apply(value: number) {
    mode = value;
    const next = sampleCount(value);
    if (target && target.samples !== next) {
      target.dispose(); // Three allocates new color and depth renderbuffers on the next bind.
      target.samples = next;
    }
    samples = next;
    resetHistory();
    uniforms.previous.value = null;
    uniforms.source.value = null;
    smaaRedraw = false;
    if (value !== AA.smaa) { smaa?.dispose(); smaa = undefined; }
    buffer?.dispose(); buffer = undefined;
    history?.dispose(); history = undefined;
  }
  apply(initial);
  function capture(camera: T.Camera, w: number, h: number, draw: () => void, paused = false) {
    resize(w,h);
    if (mode !== AA.taa) { draw(); return; }
    camera.updateWorldMatrix(true,false);
    savedProjection.copy(camera.projectionMatrix);
    currentVP.multiplyMatrices(savedProjection, camera.matrixWorldInverse);
    position.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldQuaternion(rotation);
    const lensScale = savedProjection.elements[5];
    if (age && (paused !== wasPaused || Math.abs(rotation.dot(lastRotation)) < .94 ||
        position.distanceTo(lastPosition) > Math.max(1, position.length() * .5) ||
        Math.abs(lensScale / previousLensScale - 1) > .15)) resetHistory();
    wasPaused = paused;
    previousLensScale = lensScale;
    lastRotation.copy(rotation); lastPosition.copy(position);
    if (!currentVP.equals(lastVP)) settled = 0;
    useStableHistory = paused && settled >= jitter.length;
    if (useStableHistory) { draw(); return; }
    uniforms.inverseViewProjection.value.copy(currentVP).invert();
    const [x,y] = jitter[phase];
    const e = camera.projectionMatrix.elements;
    if ((camera as T.PerspectiveCamera).isPerspectiveCamera) {
      e[8] -= 2*x/w; e[9] -= 2*y/h;
    } else if ((camera as T.OrthographicCamera).isOrthographicCamera) {
      e[12] += 2*x/w; e[13] += 2*y/h;
    }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    try { draw(); }
    finally {
      camera.projectionMatrix.copy(savedProjection);
      camera.projectionMatrixInverse.copy(savedProjection).invert();
    }
  }
  function resolve(texture: T.Texture, depth: T.DepthTexture | null, displayInput = false) {
    if (mode !== AA.taa && mode !== AA.fxaa && mode !== AA.smaa) return texture;
    if (mode === AA.taa && useStableHistory && history) return history.texture;
    buffer ??= makeBuffer();
    const destination = renderer.getRenderTarget();
    uniforms.source.value = texture;
    uniforms.depthMap.value = depth;
    uniforms.hasDepth.value = !!depth;
    uniforms.displayInput.value = displayInput;
    uniforms.method.value = mode;
    if (mode === AA.taa) {
      history ??= makeBuffer();
      // Authored framebuffer copies have no depth. Discard stale pixels on camera movement.
      if (!depth && !currentVP.equals(lastVP)) age = 0;
      uniforms.historyWeight.value = age / (age + 1);
      uniforms.previous.value = history.texture;
    }
    try {
      if (mode === AA.smaa) {
        if (!smaa) {
          const pass = smaa = new SMAAPass();
          // Edges and blend weights only contain normalized values. RGBA8 also
          // works on WebGL2 implementations without half-float color attachments.
          if (type === T.UnsignedByteType) {
            const targets = pass as SMAAPass & { _edgesRT: T.WebGLRenderTarget; _weightsRT: T.WebGLRenderTarget };
            targets._edgesRT.texture.type = targets._weightsRT.texture.type = T.UnsignedByteType;
          }
          pass.setSize(width,height);
          // Three decodes its embedded lookup PNGs asynchronously. Repaint a paused
          // preview once they reach the GPU even when no other input event occurs.
          type Lookups = { _areaTexture: {image: HTMLImageElement}; _searchTexture: {image: HTMLImageElement} };
          const lut = pass as SMAAPass & Lookups;
          Promise.all([lut._areaTexture.image, lut._searchTexture.image].map((img: HTMLImageElement) => img.decode()))
            .then(() => { if (smaa === pass) smaaRedraw = true; }, () => {});
        }
        smaaRedraw = false;
        // SMAA's edge detector operates in linear sRGB even for a source-authored display pass.
        let input = target;
        if (!input || input.texture !== texture || displayInput) {
          history ??= makeBuffer();
          renderer.setRenderTarget(history); quad.render(renderer);
          input = history;
        }
        smaa.render(renderer, buffer, input, 0, false);
      } else {
        renderer.setRenderTarget(buffer); quad.render(renderer);
      }
    } finally { renderer.setRenderTarget(destination); }
    if (mode !== AA.taa) return buffer.texture;
    [history,buffer] = [buffer,history];
    age = Math.min(age+1, jitter.length-1);
    settled = Math.min(settled+1, jitter.length);
    phase = (phase+1) % jitter.length;
    lastVP.copy(currentVP);
    return history.texture;
  }
  const options = [AA.off, AA.fxaa, ...(target ? [AA.msaa2, AA.msaa4, AA.msaa8] : []), AA.taa, AA.smaa];
  return {
    binding: { initial, options, sampleCount, apply }, capture, resolve, resetHistory,
    get mode() { return mode; }, get samples() { return samples; },
    get needsSamples() { return (mode === AA.taa && settled < jitter.length) || smaaRedraw; },
    dispose() { smaa?.dispose(); history?.dispose(); buffer?.dispose(); material.dispose(); quad.dispose(); },
  };
}
