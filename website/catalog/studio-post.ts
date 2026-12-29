import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { acquireCapture } from "../rendering/capture";
import { studioRenderSize, createQualityGovernor } from "./studio-quality";
import { createStudioWhiteBalance, studioWhiteBalanceGLSL } from "../../skills/ink-slash/src/studio-white-balance";
import { createStudioColorStudy, studioStudyGLSL } from "./studio-color-transform";
import { createStudioLut, studioLutGLSL } from "../../skills/ink-slash/src/studio-lut";
import { createStudioOptics, opticsResolveGLSL } from "./studio-optics";
import { createDepthEffects } from "./studio-depth-effects";
import { createStudioBloom } from "../../skills/ink-slash/src/studio-bloom";
import { defaultBloomIntensity } from "./bloom";
import { createStudioLens, studioLensGLSL } from "../../skills/ink-slash/src/studio-lens";
import { paniniProjectionGLSL } from "../../skills/panini-projection/src/projection";
import { bindPostAdjustment } from "./post-adjustments";
import { AA, createAntialias } from "../../skills/ink-slash/src/antialias";

const screenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// A malformed channel must not propagate through FXAA or the bloom pyramid.
// Ordered comparisons also reject NaNs on WebGL2 without sampler readback.
const sceneColor = /* glsl */ `
  vec3 studioFiniteRGB(vec3 c) {
    c = mix(c, vec3(0.), isinf(c));
    return mix(vec3(0.), min(c, vec3(65504.)), greaterThanEqual(c, vec3(0.)));
  }
  vec3 studioSample(sampler2D map, vec2 uv) {
    return studioFiniteRGB(texture2D(map, uv).rgb);
  }
`;

const resolveFragment = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source, sourceDepth, bloomTex;
  uniform vec2 cameraRange, tanHalfFov;
  uniform float aoRadius, aoStrength, bloomStrength;
  uniform bool displayInput;
  uniform float saturation, contrast, linearExposure;
  uniform vec3 tonalRanges;
  uniform float curveBlend, blackProtection, highlightProtection, whiteProtection;
  uniform float grainChroma, lensSqueeze, detailThreshold, irisSoftness;

  ${sceneColor}
  vec3 readColor(vec2 p) {
    vec3 c = studioSample(source, p);
    return displayInput ? sRGBTransferEOTF(vec4(c, 1.)).rgb : c;
  }
  ${studioLensGLSL}
  ${studioLutGLSL}
  ${studioWhiteBalanceGLSL}
  ${studioStudyGLSL}
  ${opticsResolveGLSL}
  #ifdef VIGNETTE_STUDY
    uniform vec3 studyIris;
    float irisTransmission(vec2 uv) {
      if(lensVignette <= 0.) return 1.;
      // Fit the optical circle to the frame without squeezing the lit
      // region into a thin stripe on a portrait or panoramic viewport.
      float aspect=clamp(lensTexel.y/lensTexel.x,.52,2.24);
      float width=pow(aspect,.33);
      vec2 q=(uv-studyIris.xy)*vec2(width,1./width)/(studyIris.z*lensScale);
      float r=length(q);
      if (r<=.112) return 1.;
      float slope=(r-.112)*1.96;
      #ifdef IRIS_SOFTNESS
        slope*=mix(1.34,.71,irisSoftness);
      #endif
      float cos2=1./(1.+slope*slope);
      // Off-axis rays see a clipped exit pupil. Use the actual overlap
      // area of two circles and soften the corners of the eight blades.
      float facet=cos(8.*atan(q.y,q.x));
      float stop=r*(1.+.014*facet);
      #ifdef IRIS_SOFTNESS
        float offset=smoothstep(.28-.19*irisSoftness,.58+.31*irisSoftness,stop);
      #else
        float offset=smoothstep(.195,.712,stop);
      #endif
      float pupil=.63661977*(acos(offset)-offset*sqrt(max(0.,1.-offset*offset)));
      float transmission=cos2*cos2*(.086+.914*pupil);
      float exposure=1.-pow(max(0.,1.-lensVignette),2.23);
      return mix(1.,transmission,exposure);
    }
  #endif
  vec3 studioLensSource(vec2 p) { return readColor(p); }
  vec3 viewPoint(vec2 p) {
    float z=texture2D(sourceDepth,p).x;
    float depth=cameraRange.x*cameraRange.y / (cameraRange.y - z*(cameraRange.y-cameraRange.x));
    return vec3((2.*p-1.)*tanHalfFov*depth,-depth);
  }
  float ambientOcclusion(vec2 p) {
    vec3 center=viewPoint(p);
    vec3 crossN=cross(dFdx(center),dFdy(center));
    float normSq=dot(crossN,crossN);
    if(normSq<1.e-12 || center.z < -35.) return 0.;
    vec3 n=crossN*inversesqrt(normSq);
    if(dot(n,-center)<0.) n=-n;
    vec2 radiusUV=min(vec2(.09), .5*aoRadius/(tanHalfFov*max(-center.z,.01)));
    float sum=0.;
    #ifdef STUDIO_MOBILE
      const int sampleCount=4;
    #else
      const int sampleCount=8;
    #endif
    for(int i=0;i<sampleCount;i++) {
      float f=float(i);
      float angle=(f+.35)*6.2831853/float(sampleCount);
      float radius=.42+.48*mod(f,2.);
      vec2 uv=clamp(p+vec2(cos(angle),sin(angle))*radiusUV*radius,0.001,.999);
      vec3 delta=viewPoint(uv)-center;
      float distanceToSample=length(delta);
      float falloff=1.-smoothstep(.03*aoRadius,aoRadius,distanceToSample);
      sum += max(dot(delta,n) / max(distanceToSample,.0001) - .135,0.)*falloff;
    }
    return sum/float(sampleCount);
  }
  #ifdef PANINI_PROJECTION
    ${paniniProjectionGLSL}
  #endif
  void main() {
    vec2 uv = vUv;
    #ifdef PANINI_PROJECTION
      uv = paniniSourceUV(uv, tanHalfFov);
      if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) {
        gl_FragColor = vec4(0., 0., 0., 1.);
        return;
      }
    #endif
    vec2 p = studioLensUV(uv);
    vec3 color = studioLensFilter(p, readColor(p));
    if (aoStrength > 0.) color *= 1. - aoStrength * ambientOcclusion(p);
    if (bloomStrength > 0.) color += texture2D(bloomTex,p).rgb * bloomStrength;
    color += studioLensFlare(p, lensTexel.y / lensTexel.x);
    #ifdef VIGNETTE_STUDY
      color *= irisTransmission(vUv);
    #else
      color *= studioVignette(vUv);
    #endif
    #ifdef WHITE_PROTECTION
      float bright=smoothstep(.45,1.,dot(color,vec3(.2126,.7152,.0722)));
      color=mix(studioWhiteBalance(color),color,bright*whiteProtection)*linearExposure*studioAutoExposure();
    #else
      color = studioWhiteBalance(color) * linearExposure * studioAutoExposure();
    #endif
    #ifdef CURVE_BLEND
      color=mix(color,studioStudyGrade(color),curveBlend);
    #elif defined(BLACK_PROTECTION)
      float toe=1.-smoothstep(.0,.11,dot(color,vec3(.2126,.7152,.0722)));
      color=mix(studioStudyGrade(color),color,toe*blackProtection);
    #else
      color = studioStudyGrade(color);
    #endif
    #ifdef LUT_HIGHLIGHTS
      float shoulder=smoothstep(.46,1.,max(color.r,max(color.g,color.b)));
      gl_FragColor=vec4(mix(studioGradeLut(color),color,shoulder*highlightProtection),1.);
    #else
      gl_FragColor = vec4(studioGradeLut(color), 1.);
    #endif
    #include <tonemapping_fragment>
    vec3 mapped = gl_FragColor.rgb;
    if (any(notEqual(tonalRanges, vec3(0.)))) {
      float level = dot(mapped, vec3(.2126,.7152,.0722));
      float dark = 1.-smoothstep(.0,.22,level);
      float light = smoothstep(.18,.85,level);
      vec3 weights = vec3(dark, 1.-dark-light, light);
      mapped *= exp2(1.5*dot(weights,tonalRanges));
    }
    float y = dot(mapped, vec3(.2126, .7152, .0722));
    // Pivot contrast at middle grey without shifting hue or lifting true black.
    vec3 graded = mix(vec3(y), mapped, saturation);
    gl_FragColor.rgb = max(graded, 0.) * pow(max(y, .00001) / .18, contrast - 1.);
    #include <colorspace_fragment>
    // Static sub-LSB triangular dither keeps the graphite gradient smooth.
    vec2 q=gl_FragCoord.xy;
    float a=fract(52.9829189*fract(dot(q,vec2(.06711056,.00583715))));
    float b=fract(52.9829189*fract(dot(q+19.17,vec2(.06711056,.00583715))));
    gl_FragColor.rgb = studioFilmGrain(gl_FragColor.rgb, q) + vec3((a-b)/380.);
  }
`;

// Show normalized diagnostic values directly (0 = black, 1 = white), without scene grading.
export type StudioPostEffect = (color: T.Texture, depth: T.DepthTexture, width: number, height: number, captureVP?: T.Matrix4) =>
  T.Texture | { diagnostic: T.Texture };

export function createStudioPipeline(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  hdr: boolean,
  benchmark: boolean,
  authoredOutput: boolean,
  filmStudio: boolean,
  study: string,
  reference = false,
) {
  const mobile =
    typeof matchMedia === "function" && matchMedia("(pointer:coarse)").matches;
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const nativeTone = renderer.toneMapping;
  const nativeExposure = renderer.toneMappingExposure;
  const toneModes = [T.NoToneMapping, T.NeutralToneMapping, T.ACESFilmicToneMapping, T.ReinhardToneMapping] as const;
  const imageReference = scene.userData.studioReferenceImage === true;
  const defaultTone = authoredOutput || imageReference ? 0 : filmStudio ? 1 : 2;
  let toneMode = defaultTone;
  let exposureEV = 0;
  const capture = acquireCapture(renderer, type, !reference && !authoredOutput);
  const { beauty, depthTexture } = capture;
  const bloom = createStudioBloom(type, hdr && !authoredOutput ? .95 : .78, mobile);
  const lens = createStudioLens(authoredOutput || imageReference ? 0 : .105);
  const lut = createStudioLut();
  const whiteBalance = createStudioWhiteBalance();
  if (!reference) scene.userData.studyLensScale = lens.uniforms.lensScale;
  const colorStudy = createStudioColorStudy(study);
  // Authored comparison samples the geometry already captured by the primary pass.
  const authoredGeometry = reference ? undefined : scene.userData.studioGeometryTarget as T.WebGLRenderTarget | undefined;
  const geometryTarget = authoredOutput ? authoredGeometry : beauty;
  const aa = createAntialias(renderer, type, geometryTarget);
  // The sword sequence has already resolved its own 4x MSAA and tinted bloom.
  const finishedShot = authoredOutput && study === "crimson-cross";
  if (finishedShot) aa.binding.apply(AA.off);
  const depthEffects = createDepthEffects(type);
  const optics = createStudioOptics(type);
  const material = (
    fragmentShader: string,
    uniforms: Record<string, T.IUniform>,
    toneMapped = false,
  ) =>
    new T.ShaderMaterial({
      vertexShader: screenVertex,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped,
    });
  const resolve = material(
    resolveFragment,
    {
      source: { value: beauty.texture },
      sourceDepth: { value: depthTexture },
      bloomTex: { value: null },
      ...lens.uniforms,
      ...lut.uniforms,
      ...whiteBalance.uniforms,
      ...colorStudy?.uniforms,
      ...optics.uniforms,
      displayInput: { value: authoredOutput },
      tonalRanges: { value: new T.Vector3() },
      saturation: { value: 1 },
      contrast: { value: 1 },
      linearExposure: { value: 1 },
      cameraRange: { value: new T.Vector2() },
      tanHalfFov: { value: new T.Vector2() },
      aoRadius: { value: 0.28 },
      aoStrength: { value: benchmark || authoredOutput || imageReference || study === "hbao" ? 0 : .78 },
      bloomStrength: { value: finishedShot ? 0 : defaultBloomIntensity },
    },
    true,
  );
  const unbindAdjustment = reference ? undefined : bindPostAdjustment(scene,resolve,study);
  if (mobile) resolve.defines.STUDIO_MOBILE = 1;
  if (colorStudy) resolve.defines[colorStudy.define] = 1;
  if (!reference && study === "vignette") {
    resolve.defines.VIGNETTE_STUDY = 1;
    const iris = new T.Vector3(.5,.5,1);
    resolve.uniforms.studyIris = { value: iris };
    scene.userData.studyIris = iris;
  }
  if (study === "panini-projection") {
    resolve.defines.PANINI_PROJECTION = 1;
    const parameters = new T.Vector2(0, 1);
    resolve.uniforms.paniniParameters = { value: parameters };
    if (!reference) scene.userData.paniniParameters = parameters;
  }
  const quad = new FullScreenQuad(resolve);
  // Drop the old allocation listeners while their context is still lost.
  // The next render binds the same targets again at the current resolution.
  function releaseFrameTargets() {
    beauty.dispose();
    displayCopy?.dispose();
    bloom.dispose();
    depthEffects.dispose();
  }
  renderer.domElement.addEventListener("webglcontextlost", releaseFrameTargets);
  function pass(shader: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    quad.material = shader;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }
  let diagnosticCopy: T.ShaderMaterial | undefined;
  function presentDiagnostic(texture: T.Texture, target: T.WebGLRenderTarget | null) {
    diagnosticCopy ??= material(
      "uniform sampler2D source; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(source, vUv).rgb, 1.); }",
      { source: { value: texture } },
    );
    diagnosticCopy.uniforms.source.value = texture;
    pass(diagnosticCopy, target);
  }
  const scaled = new T.Vector2(1, 1);
  let requestedWidth=1,requestedHeight=1,quality=0,lastRender=0;
  const governor=createQualityGovernor();
  const adaptiveAllowed=mobile && !benchmark && !authoredOutput && !reference &&
    typeof document!=="undefined" && !document.body.classList.contains("capture");
  function resizeBeauty(){
    const [w,h]=studioRenderSize(requestedWidth,requestedHeight,quality,mobile,governor.scale);
    if(beauty.width!==w||beauty.height!==h){beauty.setSize(w,h);aa.resetHistory();depthEffects.resetHistory();}
    scaled.set(w,h);return scaled;
  }
  let postEffect: StudioPostEffect | undefined;
  const captureVP = new T.Matrix4();
  let displayCopy: T.FramebufferTexture | undefined;
  const drawingSize = new T.Vector2();
  const grading = resolve.uniforms;
  let debugColor: T.Texture | undefined, debugDepth: T.Texture | undefined, debugBloom: T.Texture | undefined;

  function present(target: T.WebGLRenderTarget | null) {
    // Only the presentation pass applies these settings. Exposure also works in None mode.
    colorStudy?.sync(reference ? undefined : scene.userData.studioColorStudy);
    renderer.toneMapping = toneModes[toneMode];
    renderer.toneMappingExposure = 1;
    grading.linearExposure.value = (authoredOutput ? 1 : nativeExposure) * 2 ** exposureEV;
    try { pass(resolve, target); }
    finally {
      renderer.toneMapping = nativeTone;
      renderer.toneMappingExposure = nativeExposure;
    }
  }
  function presentWithBloom(color: T.Texture, width: number, height: number, displayInput: boolean, target: T.WebGLRenderTarget | null) {
    grading.source.value = color;
    grading.displayInput.value = displayInput;
    lens.uniforms.lensTexel.value.set(1 / width, 1 / height);
    lens.uniforms.lensTime.value = scene.userData.studioTime ?? scene.userData.unityTime ?? 0;
    if (grading.bloomStrength.value > 0) {
      grading.bloomTex.value = bloom.render(color, width, height, displayInput, pass);
      debugBloom = grading.bloomTex.value as T.Texture;
    }
    present(target);
  }
  function presentScene(source: T.Texture, depth: T.DepthTexture, width: number, height: number, target: T.WebGLRenderTarget | null) {
    const antialiased = aa.resolve(source, depth);
    optics.update(antialiased, depth, scene.userData.studioTime ?? scene.userData.unityTime ?? 0, camera, scene.userData.studioFlareSource, pass);
    const color = depthEffects.apply(antialiased, depth, camera, width, height, pass);
    const t = 1 / camera.projectionMatrix.elements[5];
    resolve.uniforms.tanHalfFov.value.set(t * camera.aspect, t);
    resolve.uniforms.cameraRange.value.set(camera.near, camera.far);
    grading.sourceDepth.value = depth;
    presentWithBloom(color, width, height, false, target);
  }
  return {
    presentCameraInput(color: T.Texture, depth: T.DepthTexture, w: number, h: number) {
      // The primary pipeline already rasterized this frame with the shared jitter.
      aa.capture(camera, w, h, () => {}, scene.userData.studioPaused);
      presentScene(color, depth, w, h, renderer.getRenderTarget());
    },
    tonalRanges: grading.tonalRanges.value as T.Vector3,
    hasPostEffect: () => !!postEffect,
    diagnosticBuffers: () => ({ color: debugColor, depth: debugDepth, bloom: debugBloom }),
    displayControls: {
      ...lens.controls,
      ...lut.controls,
      ...whiteBalance.controls,
      ...bloom.controls,
      bloom: { initial: grading.bloomStrength.value as number, apply(value: number) { grading.bloomStrength.value = value; } },
      aa: finishedShot ? { ...aa.binding, initial: AA.off } : aa.binding,
      ...(!authoredOutput&&!benchmark?{quality:{initial:0,apply(value:number){quality=value;governor.reset();resizeBeauty();}}}:{}),
      toneMapping: { initial: defaultTone, apply(v: number) { toneMode = v; } },
      exposure: { initial: 0, apply(v: number) { exposureEV = v; } },
      saturation: { initial: 1, apply(v: number) { grading.saturation.value = v; } },
      contrast: { initial: 1, apply(v: number) { grading.contrast.value = v; } },
    },
    controls: authoredOutput ? {} : {
      ...depthEffects.controls,
      ...optics.exposureControls,
      ...(study === "lens-flare" ? { lensFlare: optics.flareControl } : {}),
      ...(study === "hbao" ? {} : {
        ao: { initial: resolve.uniforms.aoStrength.value as number, apply(value: number) { resolve.uniforms.aoStrength.value = value; } },
      }),
    },
    resetHistory() { aa.resetHistory(); depthEffects.resetHistory(); },
    needsSamples: () => aa.needsSamples,
    setPostEffect(effect?: StudioPostEffect) { postEffect = effect; aa.resetHistory(); },
    setScale(s: number) {
      resolve.uniforms.aoRadius.value = T.MathUtils.clamp(s * 0.15, 0.16, 0.48);
    },
    resize(w: number, h: number) {
      requestedWidth=w;requestedHeight=h;return resizeBeauty();
    },
    render(renderAuthored?: () => void, beforeEffect?: (color: T.Texture, depth: T.DepthTexture, width: number, height: number) => void) {
      debugColor = debugDepth = debugBloom = undefined;
      const now=performance.now();
      if(adaptiveAllowed&&quality===0&&!scene.userData.studioPaused&&lastRender&&governor.sample(now-lastRender))resizeBeauty();
      lastRender=now;
      const previousTarget = renderer.getRenderTarget();
      try {
        if (renderAuthored) {
          renderer.getDrawingBufferSize(drawingSize);
          aa.capture(camera, drawingSize.x, drawingSize.y, renderAuthored, scene.userData.studioPaused);
          if (!lens.active() && !lut.active() && grading.bloomStrength.value === 0 && aa.mode === AA.off && toneMode === 0 && exposureEV === 0 &&
              grading.tonalRanges.value.lengthSq() === 0 && grading.saturation.value === 1 && grading.contrast.value === 1 && !whiteBalance.active()) return;
          // Preserve original gamma and stencil reads. Only after the source pipeline
          // finishes do we linearize its display pixels and apply the optional grade.
          renderer.getDrawingBufferSize(drawingSize);
          if (!displayCopy || displayCopy.image.width !== drawingSize.x || displayCopy.image.height !== drawingSize.y) {
            displayCopy?.dispose();
            displayCopy = new T.FramebufferTexture(drawingSize.x, drawingSize.y);
            displayCopy.magFilter = displayCopy.minFilter = T.LinearFilter;
          }
          renderer.copyFramebufferToTexture(displayCopy);
          const color = aa.resolve(displayCopy, null, true);
          presentWithBloom(color, drawingSize.x, drawingSize.y, color === displayCopy, previousTarget);
          return;
        }
        aa.capture(camera, beauty.width, beauty.height, () => {
          renderer.setRenderTarget(beauty);
          renderer.render(scene, camera);
          captureVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        }, scene.userData.studioPaused);
        debugColor = beauty.texture; debugDepth = depthTexture;
        const stats = renderer.info.render;
        const calls = stats.calls,
          triangles = stats.triangles,
          points = stats.points,
          lines = stats.lines;
        if (beforeEffect) {
          const captureTarget = renderer.getRenderTarget();
          renderer.setRenderTarget(previousTarget);
          try { beforeEffect(beauty.texture, depthTexture, beauty.width, beauty.height); }
          finally { renderer.setRenderTarget(captureTarget); }
        }
        const output = postEffect?.(beauty.texture, depthTexture, beauty.width, beauty.height,captureVP) ?? beauty.texture;
        if ("diagnostic" in output) {
          presentDiagnostic(aa.resolve(output.diagnostic, depthTexture), previousTarget);
        } else {
          presentScene(output, depthTexture, beauty.width, beauty.height, previousTarget);
        }
        // Keep mesh counts meaningful to the host benchmark. Fullscreen passes
        // do not represent grass batches; the frame ID still belongs to Three.
        stats.calls = calls;
        stats.triangles = triangles;
        stats.points = points;
        stats.lines = lines;
      } finally {
        if (renderer.getRenderTarget() !== previousTarget) renderer.setRenderTarget(previousTarget);
      }
    },
    dispose() {
      unbindAdjustment?.();
      if (resolve.defines.VIGNETTE_STUDY && scene.userData.studyIris === resolve.uniforms.studyIris.value)
        delete scene.userData.studyIris;
      renderer.domElement.removeEventListener("webglcontextlost", releaseFrameTargets);
      aa.dispose();
      depthEffects.dispose();
      displayCopy?.dispose();
      capture.release();
      bloom.dispose();
      lut.dispose();
      optics.dispose();
      diagnosticCopy?.dispose();
      resolve.dispose();
      quad.dispose();
    },
  };
}
