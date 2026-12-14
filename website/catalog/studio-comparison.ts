import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { createStudioPipeline } from "./studio-post";
import { isStudioEffectOverride, type StudioBindings } from "./studio-panel";

type Pipeline = ReturnType<typeof createStudioPipeline>;
type Key = keyof StudioBindings;

// The reference shares the camera input and studio settings. An AA lesson alone
// needs its own geometry draw so that its reference really has zero samples.
export function compareStudio(renderer: T.WebGLRenderer, primary: Pipeline, createReference: () => Pipeline) {
  let reference: Pipeline | undefined;
  let referenceControls: StudioBindings = {};
  let split: number | null = null;
  let drawOriginal: (() => void) | undefined;
  let capture: T.FramebufferTexture | undefined;
  let overlay: FullScreenQuad | undefined;
  let shader: T.ShaderMaterial | undefined;
  let width = 1, height = 1, scale = 1;
  const size = new T.Vector2();
  const values = new Map<Key, number>();
  const controls: StudioBindings = {};
  const bindings: StudioBindings = { ...primary.displayControls, ...primary.controls };

  function applyReference(key: Key, value: number) {
    const binding = referenceControls[key];
    if (!binding) return;
    // Strength, selector and enable values all use zero as bypass. Secondary
    // controls (e.g. LUT strength) become inert once their feature is off.
    const bypass = isStudioEffectOverride(renderer.domElement, key);
    binding.apply(bypass ? 0 : value);
  }
  for (const key of Object.keys(bindings) as Key[]) {
    const binding = bindings[key]!;
    values.set(key, binding.initial);
    controls[key] = { ...binding, apply(value) {
      values.set(key, value);
      binding.apply(value);
      applyReference(key, value);
    }};
  }
  function release() {
    reference?.dispose();
    reference = undefined;
    referenceControls = {};
    capture?.dispose();
    capture = undefined;
    overlay?.dispose();
    overlay = undefined;
    shader?.dispose();
    shader = undefined;
  }
  function captureFrame() {
    renderer.getDrawingBufferSize(size);
    if (!capture || capture.image.width !== size.x || capture.image.height !== size.y) {
      capture?.dispose();
      capture = new T.FramebufferTexture(size.x, size.y);
      capture.minFilter = capture.magFilter = T.NearestFilter;
    }
    renderer.copyFramebufferToTexture(capture);
  }
  return {
    ...primary,
    displayControls: controls,
    hasTemporalEffects: () => !!(values.get("grain") || values.get("autoExposure") || values.get("motionBlur")),
    setComparison(value: number | null, drawAuthoredOriginal?: () => void) {
      split = value;
      drawOriginal = drawAuthoredOriginal;
      if (value === null) { release(); return; }
      if (reference) return;
      reference = createReference();
      referenceControls = { ...reference.displayControls, ...reference.controls };
      values.forEach((v, k) => applyReference(k, v));
      reference.resize(width, height);
      reference.setScale(scale);
      primary.resetHistory();
      shader = new T.ShaderMaterial({
        uniforms: { captured: { value: null }, split: { value }, capturedIsEffect: { value: !!drawOriginal } },
        vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: "varying vec2 v;uniform sampler2D captured;uniform float split;uniform bool capturedIsEffect;void main(){if((v.x<split)==capturedIsEffect)discard;gl_FragColor=texture2D(captured,v);}",
        blending: T.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
      });
      overlay = new FullScreenQuad(shader);
    },
    render(authored?: () => void) {
      if (!reference || split === null || !shader || !overlay) { primary.render(authored); return; }
      const baseline = reference;
      if (drawOriginal && authored) {
        // The authored pass captures its camera input while producing the effect.
        // Grade each complete image before clipping, so a lens warp, bloom or
        // temporal filter cannot distort the divider or sample the other half.
        primary.render(authored);
        captureFrame();
        baseline.render(drawOriginal);
      } else if (isStudioEffectOverride(renderer.domElement, "aa")) {
        baseline.render();
        captureFrame();
        primary.render(authored);
      } else {
        primary.render(authored, (color, depth, w, h) => {
          baseline.presentCameraInput(color, depth, w, h);
          captureFrame();
        });
      }
      shader.uniforms.captured.value = capture;
      shader.uniforms.split.value = split;
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      try { overlay.render(renderer); }
      finally { renderer.autoClear = clear; }
    },
    setScale(value: number) {
      scale = value;
      primary.setScale(scale);
      reference?.setScale(scale);
    },
    resize(w: number, h: number) {
      width = w; height = h;
      primary.resize(w, h);
      reference?.resize(w, h);
    },
    needsSamples: () => primary.needsSamples() || !!reference?.needsSamples(),
    resetHistory() { primary.resetHistory(); reference?.resetHistory(); },
    dispose() { release(); primary.dispose(); },
  };
}
