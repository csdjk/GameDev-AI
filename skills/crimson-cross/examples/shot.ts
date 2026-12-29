import * as T from "three";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { bell, DURATION, FPS, HIT, smooth } from "../src/score";

export function cinema(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera) {
  const color = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 });
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.116, 0.105, 0.69);
  bloom.bloomTintColors.forEach((v, i) => v.set(1, 0.29 - i * 0.056, 0.45 - i * 0.074));
  const kick = { value: 0 },
    pulse = { value: 0 };
  const finish = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { color: { value: color.texture }, kick, pulse },
    vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position,1.);}
    `,
    fragmentShader: `
      uniform sampler2D color;
      uniform float kick,pulse;
      varying vec2 st;
      vec3 film(vec3 c){
        c=max(c,vec3(.0));
        return (c*(1.51*c+.14))/(c*(1.49*c+.64)+.122);
      }
      void main(){
        vec2 delta=st-.5;
        float dist=length(delta);
        vec2 base=st-delta*pulse*.032;
        vec3 c=texture2D(color,base).rgb;
        if(kick>.001){
          vec2 ray=delta*dist*.009*kick;
          c+=texture2D(color,base-ray).rgb+texture2D(color,base-2.*ray).rgb
            +texture2D(color,base-3.*ray).rgb+texture2D(color,base-4.*ray).rgb;
          c*=.2;
        }
        c*=1.-smoothstep(.22,.78,dist)*.566;
        c=film(c*.95);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const quad = new FullScreenQuad(finish);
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
    pulse.value = (impact + contact) * cameraKick;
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
  function expose(f: number) {
    aim(f);
    renderer.setRenderTarget(color);
    renderer.render(scene, camera);
  }
  function draw(f: number, target: T.WebGLRenderTarget | null = null) {
    expose(f);
    bloom.render(renderer, color, color, 0, false);
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }
  function resize(w: number, h: number) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    resizeTargets(w, h);
  }
  function resizeTargets(w: number, h: number) {
    if (color.width === w && color.height === h) return;
    color.setSize(w, h);
    const bloomHeight = Math.max(
      1,
      Math.min(810, Math.floor((renderer.capabilities.maxTextureSize * h) / w)),
    );
    bloom.setSize(Math.max(1, Math.round((w * bloomHeight) / h)), bloomHeight);
  }
  function dispose() {
    color.dispose();
    // UnrealBloomPass r187 leaves its luminosity filter to the owner.
    bloom.materialHighPassFilter.dispose();
    bloom.dispose();
    finish.dispose();
    quad.dispose();
  }
  return { draw, expose, resize, resizeTargets, view, dispose };
}
