import * as T from "three";
import { MeshBasicNodeMaterial, RenderPipeline } from "three/webgpu";
import {
  texture,
  screenUV,
  uniform,
  vec2,
  vec3,
  vec4,
  positionWorld,
  smoothstep,
  abs,
  fwidth,
  mix,
  dot,
  length,
} from "three/tsl";
import { resolveLayout } from "../rendering/layout";
import type { Device } from "../rendering/backend";
import { createEffect, effectLayout, type Case } from "./effects";

export type State = {
  time: number;
  angle: number;
  amount: number;
  reflection: boolean;
  depth: boolean;
  post: boolean;
  graph: boolean;
};
export const defaults: State = {
  time: 3.5,
  angle: 0.22,
  amount: 0.5,
  reflection: true,
  depth: false,
  post: true,
  graph: false,
};
const vertexShader = `varying vec3 world;
void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`;
const output = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

// Same world-space filtered graphite checker as the studio. Isolate the
// floor and mirror math from the authored HDR and shadow systems.
function floorMaterial(
  modern: boolean,
  mirror: T.Texture,
  weight: { value: number },
  size: T.Vector2,
) {
  if (!modern)
    return new T.ShaderMaterial({
      uniforms: { mirror: { value: mirror }, weight, res: { value: size } },
      vertexShader,
      fragmentShader:
        `
  varying vec3 world;uniform sampler2D mirror;uniform float weight;uniform vec2 res;
  void main(){
    vec2 p=world.xz/2., pool=p+vec2(.23,.08);
    vec2 s=vec2(dot(pool,vec2(.853,.522)),dot(pool,vec2(-.522,.853)))*vec2(.77,1.32);
    vec2 b=(p-vec2(1.35,-1.4))*vec2(.59,.7);
    vec3 g=vec3(.005,.007,.012)+vec3(.036,.038,.044)*exp(-dot(s,s))+vec3(.009,.020,.042)*exp(-dot(b,b));
    vec2 q=world.xz/.25+vec2(.28,-.21),w=max(fwidth(q),vec2(.001));
    vec2 a=clamp((abs(mod(q-.5*w,2.)-1.)-abs(mod(q+.5*w,2.)-1.))/w,-1.,1.);
    float v=1.-smoothstep(1.,3.2,length(p));
    vec2 st=gl_FragCoord.xy/res;
    gl_FragColor=vec4(g*(1.+.38*a.x*a.y*v)+texture2D(mirror,vec2(1.-st.x,st.y)).rgb*weight*v,1.);` +
        output,
    });
  const m = new MeshBasicNodeMaterial();
  const p = positionWorld.xz.div(2),
    pool = p.add(vec2(0.23, 0.08));
  const s = vec2(
    dot(pool, vec2(0.853, 0.522)),
    dot(pool, vec2(-0.522, 0.853)),
  ).mul(vec2(0.77, 1.32));
  const b = p.sub(vec2(1.35, -1.4)).mul(vec2(0.59, 0.7));
  const g = vec3(0.005, 0.007, 0.012)
    .add(vec3(0.036, 0.038, 0.044).mul(dot(s, s).negate().exp()))
    .add(vec3(0.009, 0.02, 0.042).mul(dot(b, b).negate().exp()));
  const q = positionWorld.xz.div(0.25).add(vec2(0.28, -0.21)),
    w = fwidth(q).max(0.001);
  const a = abs(q.sub(w.mul(0.5)).mod(2).sub(1))
    .sub(abs(q.add(w.mul(0.5)).mod(2).sub(1)))
    .div(w)
    .clamp(-1, 1);
  const v = smoothstep(1, 3.2, length(p)).oneMinus();
  const strength = uniform(0).onRenderUpdate(() => weight.value);
  const reflection = texture(
    mirror,
    vec2(screenUV.x.oneMinus(), screenUV.y),
  ).rgb;
  m.fragmentNode = vec4(
    g
      .mul(a.x.mul(a.y).mul(0.38).mul(v).add(1))
      .add(reflection.mul(strength).mul(v)),
    1,
  );
  return m;
}

export function pipeline(device: Device, id: Case) {
  const modern = device.route !== "A",
    r = device.renderer;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.08, 60),
    mirrorCam = camera.clone();
  const effect = createEffect(scene, id, modern);
  const layout = resolveLayout(effectLayout(id, effect.model));
  if (!layout.standard) throw Error("Expected a spatial prototype");
  const ground = (layout.groundY ?? layout.motion.min.y) - 0.002;
  const light = new T.DirectionalLight(0xfff1e3, 2.35);
  light.position.set(2, 3, 4);
  scene.add(light, new T.HemisphereLight(0xc6ddff, 0x604b41, 1.5));
  const target = (options: T.RenderTargetOptions) =>
    modern
      ? new T.RenderTarget(1, 1, options)
      : new T.WebGLRenderTarget(1, 1, options);
  function bind(output: T.RenderTarget | null) {
    if (device.route !== "A") device.renderer.setRenderTarget(output);
    else if (output === null || output instanceof T.WebGLRenderTarget)
      device.renderer.setRenderTarget(output);
    else throw Error("Incompatible WebGL target");
  }
  const hdr = target({
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  const mirror = target({ type: T.HalfFloatType });
  const weight = { value: 0 },
    size = new T.Vector2();
  const floor = new T.Mesh(
    new T.PlaneGeometry(320, 320),
    floorMaterial(modern, mirror.texture, weight, size),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = ground;
  scene.add(floor);
  const debug = uniform(0),
    lens = uniform(0),
    aspect = uniform(1);
  const screen = new T.Scene(),
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const node = new MeshBasicNodeMaterial();
  const p = screenUV.sub(0.5),
    radial = p.mul(vec2(aspect, 1));
  const coords = screenUV.add(p.mul(lens).div(dot(radial, radial).add(0.02)));
  const z = texture(hdr.depthTexture!, coords).r;
  const depth = vec3(z.oneMinus().mul(45).clamp());
  const composite = vec4(
    mix(texture(hdr.texture, coords).rgb, depth, debug),
    1,
  );
  node.fragmentNode = composite;
  let graph: RenderPipeline | undefined;
  const gl = new T.ShaderMaterial({
    uniforms: {
      image: { value: hdr.texture },
      depth: { value: hdr.depthTexture },
      debug,
      lens,
      aspect,
    },
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:
      `varying vec2 st;uniform sampler2D image,depth;uniform float debug,lens,aspect;
    void main(){vec2 p=st-.5,d=p*vec2(aspect,1.);vec2 q=st+p*lens/(dot(d,d)+.02);
    float z=texture2D(depth,q).r;
    gl_FragColor=vec4(mix(texture2D(image,q).rgb,vec3(clamp((1.-z)*45.,0.,1.)),debug),1.);` +
      output,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), modern ? node : gl);
  quad.frustumCulled = false;
  screen.add(quad);
  r.info.autoReset = false;
  r.setPixelRatio(1);
  r.setClearColor(0x101622, 1);
  function resize(w: number, h: number) {
    size.set(w, h);
    r.setSize(w, h, false);
    hdr.setSize(w, h);
    mirror.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    aspect.value = camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function update(s: State) {
    const distance =
      (id === "particles" || id === "rainbow" ? 6.6 : 4.25) /
      Math.min(1, camera.aspect);
    camera.position
      .set(Math.sin(s.angle), 0.34, Math.cos(s.angle))
      .normalize()
      .multiplyScalar(distance);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    effect.update(s.time, s.amount);
    if (id === "rainbow")
      effect.model.quaternion
        .copy(camera.quaternion)
        .multiply(
          new T.Quaternion().setFromAxisAngle(
            new T.Vector3(0, 0, 1),
            0.18 * Math.sin((s.time * Math.PI) / 5),
          ),
        );
    weight.value = s.reflection ? 0.18 : 0;
    debug.value = +s.depth;
    lens.value = id === "rainbow" ? 0.003 * s.amount : 0;
  }
  async function compile(s: State) {
    update(s);
    try {
      bind(s.post ? hdr : null);
      await r.compileAsync(scene, camera);
      r.setRenderTarget(null);
      if (s.post && !(modern && s.graph)) await r.compileAsync(screen, ortho);
    } finally {
      r.setRenderTarget(null);
    }
  }
  function render(s: State) {
    r.info.reset();
    update(s);
    try {
      if (s.reflection) {
        mirrorCam.copy(camera);
        mirrorCam.position.y = 2 * ground - camera.position.y;
        mirrorCam.up.set(0, -1, 0);
        mirrorCam.lookAt(0, 2 * ground, 0);
        floor.visible = false;
        bind(mirror);
        r.render(scene, mirrorCam);
        floor.visible = true;
      }
      bind(s.post ? hdr : null);
      r.render(scene, camera);
      if (s.post) {
        r.setRenderTarget(null);
        if (s.graph && device.route !== "A") {
          graph ??= new RenderPipeline(device.renderer, composite);
          graph.render();
        } else r.render(screen, ortho);
      }
    } finally {
      floor.visible = true;
      r.setRenderTarget(null);
    }
  }
  return {
    render,
    compile,
    resize,
    dispose() {
      graph?.dispose();
      effect.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      hdr.dispose();
      mirror.dispose();
      quad.geometry.dispose();
      gl.dispose();
      node.dispose();
    },
  };
}
