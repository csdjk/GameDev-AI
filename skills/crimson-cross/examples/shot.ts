import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { WebGLContext } from "../../../website/rendering/effect";
import { bell, DURATION, FPS, HIT, smooth } from "../src/score";

// Fit the studio to the fighter. The long-range fracture only affects clipping.
export function studioBounds() {
  return new T.Box3(new T.Vector3(-2.75, 0, -2.65), new T.Vector3(2.75, 3.8, 2.65));
}

export function cinema(camera: T.PerspectiveCamera) {
  const kick = { value: 0 };
  const offset = new T.Vector3(),
    target = new T.Vector3();
  const view = { yaw: 0, pitch: 0, zoom: 1, wide: false, steady: false, pan: new T.Vector3() };
  function aim(f: number) {
    const heavy = smooth(50.76, 58.78, f) * (1 - smooth(83.5, 121, f));
    const jump = smooth(32, 42.5, f) * (1 - smooth(46.9, 56, f));
    const impact = bell(f - HIT - 1.7, 2.4);
    const shake = Math.max(0, f - HIT);
    const cameraKick = view.steady ? 0 : 1;
    const contact = (bell(f - 8.2, 1.63) + bell(f - 18.5, 1.4)) * 0.28;
    kick.value = cameraKick * (impact + contact);
    const motion =
      (0.113 * Math.sin(shake * 2.41) * Math.exp(-0.21 * shake) + 0.019 * contact * Math.sin(2.52 * f)) *
      cameraKick;
    const aspect = camera.aspect;
    const landing = smooth(51, 62, f) * (1 - smooth(89, 123, f));
    // Move in for the over-shoulder turn, then follow the step down.
    // Cross the score seam continuously and release before the first arc.
    const t = f < 10 ? f + DURATION * FPS : f;
    const close = view.wide ? 0 : smooth(83.5, 105, t) * (1 - smooth(121.45, 129.39, t));
    const step = smooth(110, 122, t);
    const original = view.wide
      ? 16.03 + 4.85 * landing
      : 8.13 + 2.6 * jump + 12.66 * heavy - 0.68 * bell(f - 31, 5.7);
    const narrow = 1 - smooth(1.23, 1.65, aspect);
    const approach = smooth(114, 121.3, t) * (1 - 0.88 * narrow);
    const dolly = T.MathUtils.lerp(original, 4.94 + 0.31 * step - 0.87 * approach, close);
    const minFrame = 1.21 + 0.37 * heavy + 0.105 * bell(f - 55.6, 2.68);
    const radius = dolly * view.zoom * Math.max(1, minFrame / aspect);
    // Wide zoom-outs on a portrait screen can dolly beyond the far
    // plane. Keep the camera within the stage and widen the lens for the rest.
    const lens = Math.min(1, 84 / radius);
    if (camera.zoom !== lens) {
      camera.zoom = lens;
      camera.updateProjectionMatrix();
    }
    const tilt = (view.wide ? 0.696 - 0.09 * landing : 0.53 + 0.068 * heavy - 0.129 * jump) + view.pitch;
    const yaw =
      view.yaw +
      (view.wide
        ? 0
        : -0.19 +
          0.28 * smooth(1, 39, f) +
          0.11 * smooth(36, 47, f) -
          0.2 * smooth(47, 56.75, f) -
          0.19 * smooth(88, 126, f));
    const pitch = T.MathUtils.clamp(tilt - (0.228 - 0.071 * step) * close, 0.12, 1.43);
    const centerX = motion - 0.18 * heavy - (view.wide ? 0 : 0.4 * narrow * smooth(0, 2.4, f) * bell(f - 9.6, 5.35));
    target.set(
      centerX,
      view.wide ? 2.21 - 2.61 * landing : 1.26 + 1.42 * jump - 1.52 * heavy + motion * 0.67,
      0.12,
    );
    target.x = T.MathUtils.lerp(target.x, -0.047 + 0.558 * step, close);
    target.y = T.MathUtils.lerp(target.y, 1.178 - 0.295 * step, close);
    target.add(view.pan);
    camera.position
      .copy(target)
      .add(offset.setFromSphericalCoords(radius * lens, Math.PI * 0.5 - pitch, yaw + 0.184 * close * step));
    camera.lookAt(target);
    camera.rotateZ(motion * 0.073);
  }
  return { aim, view, kick };
}

// Distort only the impact frames. AA, bloom and display conversion stay in the studio.
export function attachImpact(
  { kick }: ReturnType<typeof cinema>,
  renderer: T.WebGLRenderer,
  setPostEffect: WebGLContext["setPostEffect"],
) {
  const color = { value: null as T.Texture | null };
  const material = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    toneMapped: false,
    uniforms: { color, kick },
    vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position,1.);}
    `,
    fragmentShader: `
      uniform sampler2D color;
      uniform float kick;
      varying vec2 st;
      void main(){
        vec2 delta=st-.5;
        vec2 base=st-delta*kick*.032;
        vec2 ray=delta*length(delta)*.009*kick;
        vec4 c=texture2D(color,base);
        c+=texture2D(color,base-ray)+texture2D(color,base-2.*ray)
          +texture2D(color,base-3.*ray)+texture2D(color,base-4.*ray);
        gl_FragColor=c*.2;
      }`,
  });
  const quad = new FullScreenQuad(material);
  const output = new T.WebGLRenderTarget(1, 1, { colorSpace: T.LinearSRGBColorSpace, depthBuffer: false });
  setPostEffect((source, _depth, width, height) => {
    if (kick.value <= 0.001) return source;
    if (output.texture.type !== source.type) {
      output.dispose();
      output.texture.type = source.type;
    }
    output.setSize(width, height);
    color.value = source;
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(output);
      quad.render(renderer);
      return output.texture;
    } finally {
      renderer.setRenderTarget(previous);
    }
  });
  return () => {
    setPostEffect();
    color.value = null;
    output.dispose();
    quad.dispose();
    material.dispose();
  };
}
