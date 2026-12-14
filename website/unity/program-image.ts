import * as T from "three";
import { createUnityShaderMaterial, lookupUnityShader } from "./shaders";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { Program } from "./index-types";
import type { UnityBehavior } from "./behaviors/types";
import type { Edit } from "./material-inputs";
import { parameterSweep, visibleScanRange } from "./post-playback";
import { bindScreenFocus, type ScreenFocus } from "./screen-focus";
import { imageSequence } from "./program-image-sequence";
import type { UnityMaterial } from "../unity-assets/types";

export function addImageSubjects(scene: T.Scene) {
  const shapes = [
    new T.Mesh(
      new T.TorusKnotGeometry(0.47, 0.15, 106, 24),
      new T.MeshStandardMaterial({
        color: 0x578ca6,
        roughness: 0.27,
        metalness: 0.52,
      }),
    ),
    new T.Mesh(
      new T.SphereGeometry(0.37, 48, 28),
      new T.MeshStandardMaterial({
        color: 0xf0bb76,
        emissive: 0xffa763,
        emissiveIntensity: 1.4,
        roughness: 0.24,
      }),
    ),
    new T.Mesh(
      new T.BoxGeometry(0.6, 0.85, 0.55),
      new T.MeshStandardMaterial({ color: 0x945043, roughness: 0.52 }),
    ),
  ];
  shapes[0].position.set(-0.37, 0.76, 0.12);
  shapes[1].name = "Image motion subject";
  shapes[1].position.set(0.74, 0.38, 0.19);
  shapes[2].position.set(0.38, 0.44, -0.82);
  for (const shape of shapes) {
    shape.castShadow = shape.receiveShadow = true;
    scene.add(shape);
  }
  return () =>
    shapes.forEach((s) => {
      s.geometry.dispose();
      s.material.dispose();
    });
}

type ImagePreview = Pick<UnityBehavior, "controls" | "playbackField" | "resumePlayback" | "interactionHint" | "dispose"> & {
  render: StudioPostEffect;
  timeDependent: boolean;
};
export async function imageProgram(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  scene: T.Scene,
  program: Program,
  primary: T.ShaderMaterial,
  maps: Map<string, T.Texture>,
): Promise<ImagePreview> {
  const sequence = await imageSequence(
    renderer,
    camera,
    scene,
    program,
    primary,
  );
  if (sequence) return { ...sequence, timeDependent: program.name === "004_MotionBlur", interactionHint: undefined };
  const info = lookupUnityShader(program.id)!;
  const descriptor = primary.userData.unity as Partial<UnityMaterial>;
  const materials = [primary];
  if (/^Bloom(?:Mobile)?$/i.test(program.name)) {
    for (const p of info.passes)
      if (p.index !== info.primary) {
        const material = await createUnityShaderMaterial(
          descriptor,
          maps,
          p.index,
        );
        if (material) materials.push(material);
      }
    materials.sort(
      (a, b) =>
        a.userData.unityShader.passIndex - b.userData.unityShader.passIndex,
    );
  }
  const geometry = new T.PlaneGeometry(2, 2),
    plane = new T.Mesh(geometry, primary);
  const screen = new T.Scene(),
    screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
  screenCamera.position.z = 1;
  screenCamera.updateMatrixWorld();
  screen.add(plane);
  // Reconstruction samples depth from the studio camera. The orthographic camera
  // draws the full-screen quad and cannot supply its world position or far-plane rays.
  const worldFromClip = new T.Matrix4();
  const unityAxes = new T.Matrix4().makeScale(1, 1, -1);
  const eye = new T.Vector3();
  const ray = new T.Vector3();
  const corners = geometry.getAttribute("uv");
  const vertexIndexed = program.name === "ReconstructPositionViewPortRay2";
  function updateReconstruction(material: T.ShaderMaterial) {
    const u = material.uniforms;
    const rays = u.hlslcc_mtx4x4_ViewPortRay;
    const inverse = u.hlslcc_mtx4x4_InverseVPMatrix;
    if (!rays && !inverse) return;
    worldFromClip.copy(unityAxes).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    if (inverse) inverse.value = worldFromClip.elements;
    if (!rays) return;
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(unityAxes);
    if (u._WorldSpaceCameraPos) eye.toArray(u._WorldSpaceCameraPos.value);
    for (let i = 0; i < 4; i++) {
      const x = vertexIndexed ? corners.getX(i) : i % 2;
      const y = vertexIndexed ? corners.getY(i) : Math.floor(i / 2);
      ray.set(2*x-1, 2*y-1, 1).applyMatrix4(worldFromClip).sub(eye);
      // Unity SetRow is emitted by HLSLcc as one entry in each GLSL column.
      rays.value[i] = ray.x;
      rays.value[4+i] = ray.y;
      rays.value[8+i] = ray.z;
      rays.value[12+i] = 0;
    }
  }
  const outputs = materials.map(
    () =>
      new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        depthBuffer: false,
      }),
  );
  const uniforms: Record<string, number | number[]> = {
    _BloomColor: [1, 0.88, 0.72, 1],
    _BloomAmount: 1.3,
    _Filter: [0.65, 0.3, 1.3, 0.23],
    _LuminanceThreshold: 0.65,
    _Size: 0.32,
    _Pos: [0.5, 0.5],
    _EdgeBlurLength: 0.08,
    _ZoomFactor: 0.6,
    _EdgeFactor: 0.12,
    _BlurFactor: 0.09,
    _BlurCenter: [0.5, 0.5],
    _BlurRadius: 3,
    _BlurSize: 2,
    _Offsets: [2, 0, 0, 0],
    _ScanLineJitter: [0.028, 0.76],
    _VerticalJump: [0.035, 0.1],
    _HorizontalShake: 0.009,
    _ColorDrift: [0.02, 0.65],
    _waveWidth: .10,
    _waveLength: 92.5,
    _waveHeight: .38,
    _startPos: [0.5, 0.5, 0, 0],
    _distanceFactor: 38,
    _totalFactor: 4.1,
    _timeFactor: -19.1,
  };
  for (const mat of materials) {
    mat.side = T.DoubleSide;
    mat.depthTest = false;
    mat.depthWrite = false;
    mat.blending = T.NoBlending;
    for (const [key, value] of Object.entries(uniforms)) {
      const uniform = mat.uniforms[key];
      if (
        uniform &&
        !descriptor.floats?.some((p) => p.name === key) &&
        !descriptor.vectors?.some((p) => p.name === key)
      )
        uniform.value = Array.isArray(value) ? new Float32Array(value) : value;
    }
    const prev = mat.onBeforeRender;
    mat.onBeforeRender = function (...args) {
      prev.apply(this, args);
      // The quad uses an orthographic draw camera; depth belongs to the perspective studio camera.
      updateReconstruction(mat);
      const ratio = camera.far / camera.near;
      if (mat.uniforms._ZBufferParams)
        mat.uniforms._ZBufferParams.value = [
          1 - ratio,
          ratio,
          (1 - ratio) / camera.far,
          ratio / camera.far,
        ];
      if (mat.uniforms._ProjectionParams)
        mat.uniforms._ProjectionParams.value = [
          1,
          camera.near,
          camera.far,
          1 / camera.far,
        ];
    };
  }
  const u = primary.uniforms;
  const radius = u._curWaveDis ?? u._currentWaveDis;
  const focusKind: ScreenFocus | undefined = radius && u._startPos ? "wave" :
    u._BlurCenter ? "blur" : u._Pos ? (program.name === "Zoom" ? "zoom" : "mask") : undefined;
  const center = u._startPos ?? u._BlurCenter ?? u._Pos;
  const focus = focusKind && bindScreenFocus(renderer.domElement, focusKind, () => Number(scene.userData.unityTime ?? 0), (x, y) => {
    center.value[0] = x;
    center.value[1] = y;
  });
  // This shader receives its scan parameters from the Unity camera script, not ShaderLab defaults.
  const range = program.name === "DepthScan" && u._ScanValue ? visibleScanRange(scene, camera) : undefined;
  const scanField: Edit | undefined = range ? {
    label: "_ScanValue", min: 0, max: 1, step: .0001, value: u._ScanValue.value,
    read: () => u._ScanValue.value,
    set(value) { u._ScanValue.value = this.value = value; },
  } : undefined;
  const scan = range && scanField && parameterSweep(scanField, value => { u._ScanValue.value = value; },
    range, () => Number(scene.userData.unityTime ?? 0), "scan");
  if (scan) {
    u._ScanLightStrength.value = 3.2;
    u._ScanLineColor.value = new Float32Array([.25, 1, .24]);
  }
  // Camera scripts supply uniforms not present in ShaderLab Properties.
  // Bind every live pass, excluding source-driven or already editable values.
  const controls: Edit[] = scanField ? [scanField] : [];
  const zh = document.documentElement.lang.startsWith("zh");
  const sliders: [string,string,string,number,number,number,number?][] = [
    ["_Size","Mask radius","遮罩半径",.02,1,.01],
    ["_ZoomFactor","Magnification","放大强度",.02,.98,.01],
    ["_EdgeBlurLength","Feather","羽化范围",.001,.4,.001],
    ["_EdgeFactor","Edge softness","边缘柔度",.001,.6,.001],
    ["_BlurFactor","Radial spread","径向扩散",0,.35,.005],
    ["_BlurRadius","Blur radius","模糊半径",0,10,.1],
    ["_BlurSize","Blur step","模糊步长",0,8,.1],
    ["_BloomAmount","Bloom strength","泛光强度",0,4,.02],
    ["_LuminanceThreshold","Brightness threshold","亮度阈值",0,2,.01],
    ["_Filter","Bloom threshold","泛光阈值",0,2,.01,0],
    ["_HorizontalShake","Horizontal shake","横向抖动",0,.08,.001],
    ["_ScanLineJitter","Scan jitter","扫描线抖动",0,.15,.001,0],
    ["_VerticalJump","Vertical shift","垂直跳动",0,.5,.005,0],
    ["_ColorDrift","Color drift","色彩偏移",0,.2,.001,0],
    ["_waveWidth","Wave width","波纹宽度",.01,.35,.01],
    ["_waveLength","Wave frequency","波纹频率",5,160,.5],
    ["_waveHeight","Displacement","波纹高度",0,1,.01],
    ["_distanceFactor","Wave spacing","波纹间距",1,100,1],
    ["_totalFactor","Ripple amplitude","涟漪振幅",0,10,.1],
    ["_timeFactor","Propagation speed","传播速度",-40,40,.5],
  ];
  for (const [key,en,cn,min,max,step,axis] of sliders) {
    if (program.properties.some(p=>p.key===key)) continue;
    const targets = materials.filter(m=>m.uniforms[key] && m.userData.unityShader?.uniformNames?.includes(key))
      .map(m=>m.uniforms[key]);
    if (!targets.length) continue;
    const initial = targets[0].value;
    const value = axis === undefined ? initial : initial[axis];
    if (!Number.isFinite(value) || value<min || value>max) continue;
    controls.push({label:zh?cn:en, min,max,step,value,
      set(next) {
        this.value=next;
        for (const target of targets) {
          if (axis === undefined) target.value=next;
          else target.value[axis]=next;
        }
      },
    });
  }
  const blurStep: Edit = {label:zh?"采样间距":"Sample spacing",value:2,min:0,max:8,step:.1,set(v){this.value=v;}};
  if (materials.some(m=>m.uniforms._BlurOffset)) controls.push(blurStep);
  let sampleRadius = 1;
  if (program.name === "GaussianBlur_qianmo") controls.push({
    label: zh ? "采样半径" : "Sample radius", min: 0, max: 16, step: .25, value: 1,
    set(next) { this.value = sampleRadius = next; },
  });
  // Exposure belongs before the filmic curve, not in the final display grade.
  const aces = program.name === "ACES" || program.name === "MobileACES";
  const input = aces ? new T.WebGLRenderTarget(1, 1, {type:T.HalfFloatType, depthBuffer:false}) : null;
  const gain = aces ? new T.ShaderMaterial({
    uniforms: { src: {value: null}, gain: {value: 1} },
    vertexShader: "varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: "varying vec2 v; uniform sampler2D src; uniform float gain; void main(){vec4 c=texture2D(src,v); gl_FragColor=vec4(c.rgb*gain,c.a);}",
  }) : null;
  if (gain) controls.push({
    label: zh ? "输入曝光 (EV)" : "Input exposure (EV)", min: -4, max: 4, step: .05, value: 0,
    set(next) { this.value = next; gain.uniforms.gain.value = 2 ** next; },
  });
  const render: StudioPostEffect = (color, depth, width, height) => {
    let result = color;
    if (input && gain && gain.uniforms.gain.value !== 1) {
      input.setSize(width, height);
      gain.uniforms.src.value = color;
      plane.material = gain;
      renderer.setRenderTarget(input);
      renderer.render(screen, screenCamera);
      result = input.texture;
    }
    screen.userData.unityTime = scene.userData.unityTime;
    if (scan && range) {
      const [near, far] = range();
      u._ScanLineWidth.value = Math.max(.0001, .075 * (far - near));
      scan.update();
    }
    for (let i = 0; i < materials.length; i++) {
      const m = materials[i],
        u = m.uniforms,
        dest = outputs[i],
        composite = !!u._BlurTex;
      const w =
        materials.length > 1 && !composite ? Math.max(1, width >> 1) : width;
      const h =
        materials.length > 1 && !composite ? Math.max(1, height >> 1) : height;
      if (dest.width !== w || dest.height !== h) dest.setSize(w, h);
      if (u._MainTex) u._MainTex.value = composite ? color : result;
      if (u._BlurTex) u._BlurTex.value = result;
      if (u._CameraDepthTexture) u._CameraDepthTexture.value = depth;
      if (u._MainTex_TexelSize)
        u._MainTex_TexelSize.value = [sampleRadius / w, sampleRadius / h, w, h];
      if (u._BlurOffset) u._BlurOffset.value = [blurStep.value / w, blurStep.value / h, 0, 0];
      if (radius && focus) radius.value = focus.waveDistance(w / h, .72, u._waveWidth.value);
      // This variant reads _MaskTex as its source image, instead of _MainTex.
      if (program.name === "MaskEffect2" && u._MaskTex) u._MaskTex.value = color;
      plane.material = m;
      renderer.setRenderTarget(dest);
      renderer.render(screen, screenCamera);
      result = dest.texture;
    }
    return result;
  };
  return {
    render,
    interactionHint: focus?.interactionHint,
    timeDependent: focusKind === "wave" || !!scan,
    controls,
    playbackField: scanField,
    resumePlayback: scan?.resume,
    dispose() {
      input?.dispose();
      gain?.dispose();
      focus?.dispose();
      outputs.forEach((t) => t.dispose());
      materials.filter((m) => m !== primary).forEach((m) => m.dispose());
      geometry.dispose();
    },
  };
}

// In isolation only the first material pass exists: no camera command buffer
// supplies a blurred silhouette. Composite an optional screen-space contour
// over the actual preview, leaving the exported shader untouched at width 0.
export function outlinePreview(renderer: T.WebGLRenderer, zh: boolean) {
  const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  const step = new T.Vector2();
  const material = new T.ShaderMaterial({
    uniforms: { src: { value: null }, delta: { value: step }, strength: { value: .9 } },
    vertexShader: "varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `varying vec2 v; uniform sampler2D src; uniform vec2 delta; uniform float strength;
      void main(){
        vec4 c=texture2D(src,v);
        vec3 blur=texture2D(src,v+delta).rgb+texture2D(src,v-delta).rgb
                 +texture2D(src,v+vec2(delta.x,-delta.y)).rgb+texture2D(src,v+vec2(-delta.x,delta.y)).rgb;
        float edge=smoothstep(.025,.28,length(blur*.25-c.rgb));
        gl_FragColor=vec4(mix(c.rgb,vec3(.006,.009,.016),edge*strength),c.a);
      }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const camera = new T.OrthographicCamera();
  const controls: Edit[] = [
    { label: zh ? "描边宽度 (px)" : "Outline width (px)", min: 0, max: 8, value: 0, step: .25,
      set(next) { this.value = next; } },
    { label: zh ? "描边不透明度" : "Outline opacity", min: 0, max: 1, value: .9, step: .01,
      set(next) { material.uniforms.strength.value = this.value = next; } },
  ];
  const render: StudioPostEffect = (color, _depth, width, height) => {
    const radius = controls[0].value;
    if (!radius || !controls[1].value) return color;
    step.set(radius / width, radius / height);
    target.setSize(width, height);
    material.uniforms.src.value = color;
    renderer.setRenderTarget(target);
    renderer.render(quad, camera);
    return target.texture;
  };
  return { controls, render, dispose() { quad.geometry.dispose(); material.dispose(); target.dispose(); } };
}
