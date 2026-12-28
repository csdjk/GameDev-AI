import * as T from "three";
import { createUnityShaderMaterial, lookupUnityShader } from "./shaders";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { Program } from "./index-types";
import { slider, type UnityBehavior } from "./behaviors/types";
import type { Edit } from "./material-inputs";
import { parameterSweep, visibleScanRange } from "./post-playback";
import { bindScreenFocus, type ScreenFocus } from "./screen-focus";
import { opticsBench } from "./optics-bench";
import { imageSequence } from "./program-image-sequence";
import { nightLayer, sampleNight } from "./post-layer";
import type { UnityMaterial } from "../unity-assets/types";
import { defaultBloomIntensity } from "../catalog/bloom";

export function addImageSubjects(scene: T.Scene, name: string) {
  if (/^(Bloom|BloomMobile|ACES|MobileACES)$/.test(name)) return () => {};
  if (/^(GlassWithoutGrab|SeparableBlur|004_MotionBlur)$/.test(name)) return opticsBench(scene,name);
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
  const bloom = program.name === "Bloom", mobileBloom = program.name === "BloomMobile";
  const qianmo = program.name === "GaussianBlur_qianmo";
  if (bloom || mobileBloom || qianmo) {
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
    _BloomColor: bloom ? [defaultBloomIntensity, defaultBloomIntensity, defaultBloomIntensity, 1] : [1,1,1,1],
    _BloomAmount: defaultBloomIntensity,
    _BlurAmount: 1.35,
    _Filter: [.65,.325,.65,.25/.325],
    _LuminanceThreshold: .79,
    _Size: program.name === "Zoom" ? .16 : .29,
    _Pos: [0.5, 0.5],
    _EdgeBlurLength: 0.08,
    _ZoomFactor: 0.6,
    _EdgeFactor: .064,
    _BlurFactor: .02,
    _BlurCenter: [0.5, 0.5],
    _BlurRadius: 3,
    _BlurSize: 2,
    _Offsets: [2, 0, 0, 0],
    _ScanLineJitter: [0.028, 0.76],
    _VerticalJump: [0.035, 0.1],
    _HorizontalShake: 0.009,
    _ColorDrift: [0.02, 0.65],
    _waveWidth: .10,
    _waveLength: 45,
    _waveHeight: .46,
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
  const layered = program.name === "MaskEffect2";
  const singleMask = program.name === "MaskEffect";
  const softMask = program.name === "MaskEffect1";
  if (singleMask || softMask) {
    // Keep the original radius and feather. An elliptical aperture can
    // isolate a wider subject without stretching the photograph.
    const distance = "u_xlat0.x = _ScreenParams.x / _ScreenParams.y;";
    if (!primary.fragmentShader.includes(distance)) throw new Error("Mask aspect pass changed");
    u.maskStretch={value:singleMask ? 1.23 : 1.16};
    primary.fragmentShader=primary.fragmentShader
      .replace("void main()", "uniform float maskStretch; void main()")
      .replace(distance, distance+" u_xlat0.x/=maskStretch;");
    if (singleMask) {
      u.outerLight={value:.12};
      primary.fragmentShader=primary.fragmentShader
        .replace("void main()", "uniform float outerLight; void main()")
        .replace("SV_Target0.xyz = u_xlat0.xxx * u_xlat1.xyz;", `
          float light=dot(u_xlat1.rgb,vec3(.2126,.7152,.0722));
          vec3 shade=outerLight*(.32*u_xlat1.rgb+.68*light*vec3(.52,.72,1.));
          SV_Target0.xyz=mix(shade,u_xlat1.rgb,u_xlat0.x);`);
    }
  }
  const lineArt = program.name === "002_EdgeDetectionAdd";
  if(lineArt) {
    u.inkWeight={value:1.48};
    u._EdgeColor.value.set([.036,.085,.162,1]);
    primary.fragmentShader=primary.fragmentShader
      .replace("void main()", "uniform float inkWeight; void main()")
      .replace("u_xlat16_0 = (-u_xlat16_0) + 1.0;", `
        float line=smoothstep(.16,.86,u_xlat16_0*inkWeight)*_EdgeColor.a;
        u_xlat16_0=1.-line;`);
  }
  const night = layered || softMask ? await nightLayer() : null;
  if (night) {
    u._BaseTex.value=night;
    u._Size.value=.29;
    u._EdgeBlurLength.value=layered ? .17 : .085;
    u.plateAspect={value:1};
    // The second mask shader uses uncorrected square UVs for its distance test.
    primary.fragmentShader = primary.fragmentShader
      .replace("void main()", "uniform float plateAspect;\n"+sampleNight+"\nvoid main()")
      .replace("texture(_BaseTex, vs_TEXCOORD0.xy)", "vec4(nightColor(_BaseTex,vs_TEXCOORD0.xy,plateAspect),1.)")
      .replace("(-vs_TEXCOORD0.xy) + _Pos.xy;", "(_Pos.xy-vs_TEXCOORD0.xy)*vec2(plateAspect,1.);");
    if (layered) {
      u.innerMask={value:.43};
      primary.fragmentShader=primary.fragmentShader.replace("void main()", "uniform float innerMask; void main()")
      .replace("texture(_MaskTex, vs_TEXCOORD0.xy)",`mix(
        texture(_MaskTex,vs_TEXCOORD0.xy),
        vec4(nightColor(_BaseTex,vs_TEXCOORD0.xy,plateAspect),1.),
        innerMask*(1.-smoothstep(.42*_Size,.68*_Size,length((vs_TEXCOORD0.xy-_Pos.xy)*vec2(plateAspect,1.)))))`)
        .replace("SV_Target0 = u_xlat16_2 * vec4(u_xlat8) + u_xlat16_1;", `
          float d=length((vs_TEXCOORD0.xy-_Pos.xy)*vec2(plateAspect,1.));
          float rim=exp(-218.*abs(d-_Size-.42*_EdgeBlurLength));
          vec4 layer=u_xlat16_2*vec4(u_xlat8)+u_xlat16_1;
          SV_Target0=vec4(layer.rgb+vec3(.37,.61,.73)*rim*innerMask,layer.a);`);
    }
  }
  const glitch = program.name === "GlitchArt";
  if (glitch) {
    primary.fragmentShader = primary.fragmentShader.replace(/void\s+main\s*\(\s*\)/,"void displaced()")+`
      void main(){
        displaced();
        float burst=.10+.9*smoothstep(.80,.99,cos(_Time.y*2.4));
        SV_Target0=mix(texture(_MainTex,vs_TEXCOORD0.xy),SV_Target0,burst);
      }`;
  }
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
  // Camera scripts supply uniforms not present in ShaderLab Properties.
  // Bind every live pass, excluding source-driven or already editable values.
  const controls: Edit[] = scanField ? [scanField] : [];
  if(singleMask || softMask) controls.push(slider("Aperture aspect","窗口宽高比",u.maskStretch.value,.35,2.2,.01,v=>u.maskStretch.value=v));
  if(singleMask) controls.push(slider("Outside light","遮罩外亮度",u.outerLight.value,0,.65,.01,v=>u.outerLight.value=v));
  if(layered) controls.push(slider("Inner mask","内层遮罩",u.innerMask.value,0,1,.01,v=>u.innerMask.value=v));
  if(lineArt) controls.push(slider("Ink weight","墨线粗细",u.inkWeight.value,.2,3,.01,v=>u.inkWeight.value=v));
  let scanWidth = .075;
  if (scan) {
    u._ScanLightStrength.value = 6;
    const color = u._ScanLineColor.value = new Float32Array([.2, .91, 1]);
    controls.push(
      {label:"scanWidthRatio", min:.01, max:.3, step:.001, value:scanWidth,
        set(v){this.value = scanWidth = v;}},
      {label:"scanLightStrength", min:0, max:12, step:.1, value:u._ScanLightStrength.value,
        set(v){this.value = u._ScanLightStrength.value = v;}},
      ...["r","g","b"].map((axis, i) => ({
        label:"scanLineColor."+axis, min:0, max:1, step:.001, value:color[i],
        set(v: number){this.value = color[i] = v;},
      })),
    );
  }
  const zh = document.documentElement.lang.startsWith("zh");
  let glowRadius = 1.4;
  if (bloom || mobileBloom) {
    controls.push({label:zh?"光晕半径":"Glow radius", min:.1,max:4,step:.05,value:glowRadius,
      set(value){ glowRadius=this.value=value; }});
    if (bloom) controls.push({label:zh?"泛光强度":"Bloom strength", min:0,max:4,step:.02,value:materials.at(-1)!.uniforms._BloomColor.value[0],
      set(value){ this.value=value; materials.at(-1)!.uniforms._BloomColor.value.fill(value,0,3); }});
  }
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
          else if(key==="_Filter") {
            const knee=Math.max(.001,next*.5);
            target.value=[next,next-knee,2*knee,.25/knee];
          } else target.value[axis]=next;
        }
      },
    });
  }
  const blurStep: Edit = {label:zh?"采样间距":"Sample spacing",value:2,min:0,max:8,step:.1,set(v){this.value=v;}};
  if (materials.some(m=>m.uniforms._BlurOffset)) controls.push(blurStep);
  const repeat: Edit = {label:zh?"采样次数":"Iterations",value:1,min:1,max:6,step:1,set(v){this.value=Math.round(v);}};
  const boxTarget = program.name==="BoxBlur" ? outputs[0].clone() : null;
  if (boxTarget) controls.push(repeat);
  let sampleRadius = 2, blurAxes = 2;
  if (qianmo) controls.push({
    label: zh ? "采样半径" : "Sample radius", min: 0, max: 16, step: .25, value: sampleRadius,
    set(next) { this.value = sampleRadius = next; },
  },{
    label:zh?"横向 / 纵向 / 双向":"Horizontal / Vertical / Both", min:0,max:2,step:1,value:blurAxes,
    set(next){ this.value=blurAxes=Math.round(next); },
  });
  // Exposure belongs before the filmic curve, not in the final display grade.
  const aces = program.name === "ACES" || program.name === "MobileACES";
  const edges = program.name.startsWith("002_EdgeDetection");
  const input = aces || edges ? new T.WebGLRenderTarget(1, 1, {type:T.HalfFloatType, depthBuffer:false}) : null;
  const gain = input ? new T.ShaderMaterial({
    uniforms: { src: {value: null}, gain: {value: 1} },
    vertexShader: "varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: "varying vec2 v; uniform sampler2D src; uniform float gain; void main(){vec4 c=texture2D(src,v); gl_FragColor=vec4(c.rgb*gain,c.a);}",
  }) : null;
  if (aces && gain) controls.push({
    label: zh ? "输入曝光 (EV)" : "Input exposure (EV)", min: -4, max: 4, step: .05, value: 0,
    set(next) { this.value = next; gain.uniforms.gain.value = 2 ** next; },
  });
  const render: StudioPostEffect = (color, depth, width, height) => {
    let result = color;
    if (night) u.plateAspect.value=width/height;
    if (input && gain && (edges || gain.uniforms.gain.value !== 1)) {
      input.setSize(edges ? Math.max(1,width>>1) : width, edges ? Math.max(1,height>>1) : height);
      gain.uniforms.src.value = color;
      plane.material = gain;
      renderer.setRenderTarget(input);
      renderer.render(screen, screenCamera);
      result = input.texture;
    }
    screen.userData.unityTime = scene.userData.unityTime;
    if (scan && range) {
      const [near, far] = range();
      u._ScanLineWidth.value = Math.max(.0001, scanWidth * (far - near));
      scan.update();
    }
    for (let i = 0; i < materials.length; i++) {
      const m = materials[i],
        u = m.uniforms,
        dest = outputs[i],
        composite = !!u._BlurTex;
      if (qianmo && ((i === 1 && blurAxes === 1) || (i === 2 && blurAxes === 0))) continue;
      const shift = composite || materials.length === 1 ? 0 : mobileBloom && i === 1 ? 2 : 1;
      const w = Math.max(1,width >> shift), h = Math.max(1,height >> shift);
      if (dest.width !== w || dest.height !== h) dest.setSize(w, h);
      if (u._MainTex) u._MainTex.value = composite ? color : result;
      if (u._BlurTex) u._BlurTex.value = result;
      if (u._CameraDepthTexture) u._CameraDepthTexture.value = depth;
      if (u._MainTex_TexelSize)
        u._MainTex_TexelSize.value = [1 / w, 1 / h, w, h];
      if (qianmo && u._DownSampleValue) u._DownSampleValue.value = sampleRadius;
      if (mobileBloom && u._BlurAmount) u._BlurAmount.value = i === 0 ? .55 : glowRadius;
      if (bloom && i === 1) {
        // The exported pass expects a direction per draw, not the _Offsets property of other kernels.
        plane.material = m;
        for (const factor of [1,2,3]) {
          const distance = factor * glowRadius;
          u._offsets.value = [distance,0,0,0];
          renderer.setRenderTarget(dest);
          renderer.render(screen, screenCamera);
          u._MainTex.value = dest.texture;
          u._offsets.value = [0,distance,0,0];
          renderer.setRenderTarget(outputs[0]);
          renderer.render(screen, screenCamera);
          u._MainTex.value = outputs[0].texture;
        }
        result = outputs[0].texture;
        continue;
      }
      if (u._BlurOffset) u._BlurOffset.value = [blurStep.value / w, blurStep.value / h, 0, 0];
      if (radius && focus) radius.value = focus.waveDistance(w / h, .72, u._waveWidth.value);
      // This variant reads _MaskTex as its source image, instead of _MainTex.
      if (program.name === "MaskEffect2" && u._MaskTex) u._MaskTex.value = color;
      plane.material = m;
      renderer.setRenderTarget(dest);
      renderer.render(screen, screenCamera);
      result = dest.texture;
      if (boxTarget && repeat.value>1) {
        boxTarget.setSize(w,h);
        for (let draw=1;draw<repeat.value;draw++) {
          const out = draw%2 ? boxTarget : dest;
          u._MainTex.value=result;
          renderer.setRenderTarget(out);
          renderer.render(screen,screenCamera);
          result=out.texture;
        }
      }
    }
    return result;
  };
  return {
    render,
    interactionHint: focus?.interactionHint,
    timeDependent: glitch || focusKind === "wave" || !!scan,
    controls,
    playbackField: scanField,
    resumePlayback: scan?.resume,
    dispose() {
      input?.dispose();
      gain?.dispose();
      night?.dispose();
      boxTarget?.dispose();
      focus?.dispose();
      outputs.forEach((t) => t.dispose());
      materials.filter((m) => m !== primary).forEach((m) => m.dispose());
      geometry.dispose();
    },
  };
}

// Render the preview model into its own coverage mask. Feed its silhouette to
// the authored Unity blur and composite passes, independently of surface detail.
export async function outlinePreview(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera,
  name: string, primary: T.ShaderMaterial) {
  const directional = name === "OutLine_c";
  const descriptor = primary.userData.unity as UnityMaterial;
  const horizontal = directional ? primary : await createUnityShaderMaterial(descriptor, new Map(), 1);
  const merge = await createUnityShaderMaterial(descriptor, new Map(), directional ? 1 : 2);
  if (!horizontal || !merge) throw Error("Missing Unity outline filter or composite pass");
  const root = scene.getObjectByName("Shared material preview");
  const model = root?.getObjectByProperty("isMesh", true);
  if (!(model instanceof T.Mesh)) throw Error("Outline preview requires a surface");
  const mask = new T.WebGLRenderTarget(1, 1, { samples: Math.min(4,renderer.capabilities.maxSamples) });
  const maskScene = new T.Scene();
  maskScene.background = new T.Color(0);
  const silhouette = new T.Mesh(model.geometry, new T.MeshBasicMaterial({toneMapped:false}));
  silhouette.matrixAutoUpdate = false;
  maskScene.add(silhouette);
  const a = new T.WebGLRenderTarget(1,1,{depthBuffer:false}), b = a.clone();
  const quad = new T.Mesh(new T.PlaneGeometry(2,2), primary);
  const screen = new T.Scene(), ortho = new T.OrthographicCamera(-1,1,1,-1,.1,5);
  ortho.position.z = 1;
  screen.add(quad);
  for (const m of [primary, horizontal, merge]) {
    m.depthWrite = m.depthTest = false;
    m.blending = T.NoBlending;
    m.side = T.DoubleSide;
  }
  const zh = document.documentElement.lang.startsWith("zh");
  const controls: Edit[] = [
    { label: zh ? "描边宽度 (px)" : "Outline width (px)", min: 0, max: 8, value: 3, step: .25,
      set(next) { this.value = next; } },
    { label: zh ? "描边不透明度" : "Outline opacity", min: 0, max: 1, value: .9, step: .01,
      set(next) { this.value = next; } },
  ];
  if (directional) controls.push({
    label:zh?"剪影 / 柔边 / 合成":"Mask / Blur / Composite", min:0,max:2,step:1,value:2,
    set(next) {this.value = Math.round(next);},
  });
  const draw = (m: T.ShaderMaterial, src: T.Texture, dst: T.WebGLRenderTarget) => {
    m.uniforms._MainTex.value = src;
    quad.material = m;
    renderer.setRenderTarget(dst);
    renderer.render(screen, ortho);
  };
  const render: StudioPostEffect = (color, _depth, width, height) => {
    const radius = controls[0].value, strength = controls[1].value, phase = controls[2]?.value ?? 2;
    if (phase === 2 && (!radius || !strength)) return color;
    mask.setSize(width, height);
    silhouette.geometry = model.geometry;
    silhouette.matrix.copy(model.matrixWorld);
    renderer.setRenderTarget(mask);
    renderer.render(maskScene,camera);
    if (phase === 0) return mask.texture;
    a.setSize(width,height); b.setSize(width,height);
    for (const m of [primary, horizontal]) {
      m.uniforms._MainTex_TexelSize.value = [1/width,1/height,width,height];
      if (!directional) m.uniforms._BlurSize.value = radius;
    }
    if (directional) primary.uniforms._offsets.value = [0,radius,0,0];
    draw(primary,mask.texture,a);
    if (directional) horizontal.uniforms._offsets.value = [radius,0,0,0];
    draw(horizontal,a.texture,b);
    if (phase === 1) return b.texture;
    const u = merge.uniforms;
    u._SrcTex.value = mask.texture;
    u._BlurTex.value = b.texture;
    u._OutlineColor.value = [.09*strength,2.4*strength,1.45*strength,0];
    if (u._OutlinePower) u._OutlinePower.value=1.35;
    draw(merge,color,a);
    return a.texture;
  };
  return { controls,render,dispose(){
    mask.dispose(); silhouette.material.dispose();
    a.dispose(); b.dispose(); quad.geometry.dispose(); if (!directional) horizontal.dispose(); merge.dispose();
  }};
}
