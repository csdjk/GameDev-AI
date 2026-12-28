import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { slider } from "./behaviors/types";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { Edit } from "./material-inputs";
import type { Program } from "./index-types";
import { createUnityShaderMaterial } from "./shaders";

export function imageDefaults(name: string, material: T.ShaderMaterial) {
  const u = material.uniforms;
  if (
    name === "001_BrightnessSaturationAndContrast" &&
    ["_Brightness", "_Saturation", "_Contrast"].every(
      (k) => Math.abs(Number(u[k]?.value) - 1) < 0.001,
    )
  ) {
    u._Saturation.value = 0.32;
  }
  if (name === "004_MotionBlur" && Number(u._BlurAmount?.value) >= 0.99)
    u._BlurAmount.value = 0.24;
}

const blurId = "599a6706848d54f169df9e37fcb67574";
export async function imageSequence(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  scene: T.Scene,
  program: Program,
  primary: T.ShaderMaterial,
) {
  const gaussian = program.name.toLowerCase() === "gaussblur",
    separable = program.name === "SeparableBlur";
  const glass = program.name === "GlassWithoutGrab",
    motion = program.name === "004_MotionBlur";
  if (!gaussian && !separable && !glass && !motion) return null;
  const geometry = new T.PlaneGeometry(2, 2),
    screen = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 3);
  ortho.position.z = 1;
  ortho.updateMatrixWorld();
  const identity = new T.ShaderMaterial({
    uniforms: { src: { value: null as T.Texture | null } },
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:
      "varying vec2 v;uniform sampler2D src;void main(){gl_FragColor=texture2D(src,v);}",
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
  });
  const plane = new T.Mesh(geometry, identity);
  screen.add(plane);
  const opts = {
    type: renderer.extensions.has("EXT_color_buffer_float")
      ? T.HalfFloatType
      : T.UnsignedByteType,
    depthBuffer: motion,
  };
  const a = new T.WebGLRenderTarget(1, 1, opts),
    b = a.clone(),
    final = glass
      ? new T.WebGLRenderTarget(1, 1, { ...opts, depthBuffer: true })
      : null;
  const blur = glass
    ? await createUnityShaderMaterial({ shaderGuid: blurId })
    : primary;
  const alphaPass = motion
    ? await createUnityShaderMaterial({ shaderGuid: program.id }, new Map(), 1)
    : null;
  if (!blur || (motion && !alphaPass))
    throw Error("Required source image pass unavailable");
  const disposeLater: T.Material[] = [identity];
  if (glass) disposeLater.push(blur);
  if (alphaPass) disposeLater.push(alphaPass);
  function screenState(m: T.ShaderMaterial) {
    m.side = T.DoubleSide;
    m.depthTest = false;
    m.depthWrite = false;
    m.blending = T.NoBlending;
  }
  if (!glass) screenState(primary);
  screenState(blur);
  const paneGeometry = glass ? new RoundedBoxGeometry(1.38, 1.02, .13, 4, .061) : null;
  const pane = paneGeometry ? new T.Mesh(paneGeometry, primary) : null;
  if (pane) {
    pane.position.set(0.14, 0.82, 0.71);
    pane.rotation.set(0,-.14,-.27);
    primary.depthTest = primary.depthWrite = true;
    primary.side = T.DoubleSide;
  }
  const marker = motion ? scene.getObjectByName("Image motion subject") : null;
  const resting = marker?.position.clone();
  const oldHook = scene.onBeforeRender;
  let pace = 2.6;
  function positionAt(t: number) {
    if (marker && resting) {
      const phase=t*pace+.24;
      marker.position.x = .97*Math.sin(phase);
      marker.position.y = resting.y+.071*Math.cos(phase*2.);
      marker.rotation.set(.19,phase*1.6,.11*Math.sin(phase));
      marker.updateMatrixWorld();
    }
  }
  let capturedTime: number | undefined;
  if (motion) {
    scene.onBeforeRender = function (...args) {
      oldHook.apply(this, args);
      positionAt(capturedTime ?? Number(scene.userData.unityTime || 0));
    };
    primary.transparent = true;
    primary.blending = T.CustomBlending;
    primary.blendSrc = T.SrcAlphaFactor;
    primary.blendDst = T.OneMinusSrcAlphaFactor;
    primary.blendSrcAlpha = T.ZeroFactor;
    primary.blendDstAlpha = T.OneFactor;
    screenState(alphaPass!);
    alphaPass!.transparent = true;
    alphaPass!.blending = T.CustomBlending;
    alphaPass!.blendSrc = T.ZeroFactor;
    alphaPass!.blendDst = T.OneFactor;
    alphaPass!.blendSrcAlpha = T.OneFactor;
    alphaPass!.blendDstAlpha = T.ZeroFactor;
  }
  const draw = (
    mat: T.ShaderMaterial,
    input: T.Texture,
    dest: T.WebGLRenderTarget,
  ) => {
    if (mat === identity) identity.uniforms.src.value = input;
    else if (mat.uniforms._MainTex) mat.uniforms._MainTex.value = input;
    plane.material = mat;
    renderer.setRenderTarget(dest);
    renderer.render(screen, ortho);
  };
  const zh = document.documentElement.lang.startsWith("zh");
  const radius: Edit = { label: zh ? "模糊半径" : "Blur radius", value: separable ? .64 : glass ? .74 : 1, min: 0, max: 4, step: .05, set(v) {this.value=v;} };
  const aspect: Edit = { label: zh ? "纵向扩散" : "Vertical spread", value: 1, min: 0, max: 3, step: .05, set(v) {this.value=v;} };
  const axis: Edit = {label:zh?"横向 / 纵向 / 双向":"Horizontal / Vertical / Both",value:2,min:0,max:2,step:1,set(v){this.value=Math.round(v);}};
  let initialized = false,
    lastTime = -1;
  const render: StudioPostEffect = (color, _depth, width, height) => {
    const old = renderer.getRenderTarget(),
      clear = renderer.autoClear;
    const downsample = separable || glass ? 2 : gaussian ? 2 : 1;
    const w = Math.max(1, Math.ceil(width / downsample)),
      h = Math.max(1, Math.ceil(height / downsample));
    if (a.width !== w || a.height !== h) {
      a.setSize(w, h);
      b.setSize(w, h);
      final?.setSize(width, height);
      initialized = false;
    }
    try {
      if (motion) {
        const t = Number(scene.userData.unityTime || 0);
        const seed = !initialized || t < lastTime;
        if (seed) {
          // Seed the accumulator with the same real scene at an earlier pose for paused stills.
          capturedTime = t - .066;
          renderer.autoClear = true;
          renderer.setRenderTarget(a);
          renderer.render(scene, camera);
          capturedTime = undefined;
          positionAt(t);
          initialized = true;
        }
        // Preserve the previous simulated frame so a paused redraw or a
        // divider drag cannot advance the accumulation or erase its trail.
        renderer.autoClear = true;
        if (seed || t !== lastTime) draw(identity, a.texture, b);
        else draw(identity, b.texture, a);
        renderer.autoClear = false;
        draw(primary, color, a);
        draw(alphaPass!, color, a);
        lastTime = t;
        return a.texture;
      }
      draw(identity, color, a);
      const steps = gaussian ? [2.6] : [2, 4];
      for (const base of steps) {
        const scale = base * radius.value;
        if (gaussian) {
          blur.uniforms._MainTex_TexelSize.value = [1 / w, 1 / h, w, h];
          blur.uniforms._offsets.value = [scale, 0, 0, 0];
        } else blur.uniforms.offsets.value = [scale / width, 0, 0, 0];
        if (separable && axis.value === 1) draw(identity, a.texture, b);
        else draw(blur, a.texture, b);
        if (gaussian) blur.uniforms._offsets.value = [0, scale * aspect.value, 0, 0];
        else blur.uniforms.offsets.value = [0, scale * aspect.value / height, 0, 0];
        if (separable && axis.value === 0) draw(identity,b.texture,a);
        else draw(blur, b.texture, a);
      }
      if (glass && pane && final) {
        primary.uniforms._GrabBlurTexture.value = a.texture;
        primary.uniforms._GrabBlurTexture_TexelSize.value = [
          1 / w,
          1 / h,
          w,
          h,
        ];
        renderer.autoClear = true;
        renderer.setRenderTarget(final);
        scene.add(pane);
        try {
          renderer.render(scene, camera);
        } finally {
          pane.removeFromParent();
        }
        return final.texture;
      }
      return a.texture;
    } finally {
      capturedTime = undefined;
      renderer.autoClear = clear;
      renderer.setRenderTarget(old);
    }
  };
  return {
    render,
    controls: motion ? [slider("Travel speed","往返速度",pace,.5,5,.05,v=>{pace=v;initialized=false;})] : separable ? [radius,aspect,axis] : [radius,aspect],
    dispose() {
      if (motion) {
        scene.onBeforeRender = oldHook;
        if (marker && resting) marker.position.copy(resting);
      }
      disposeLater.forEach((m) => m.dispose());
      a.dispose();
      b.dispose();
      final?.dispose();
      geometry.dispose();
      paneGeometry?.dispose();
    },
  };
}
