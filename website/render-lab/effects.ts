import * as T from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn,
  If,
  Discard,
  normalView,
  positionViewDirection,
  vec2,
  vec3,
  vec4,
  float,
  texture,
  uniform,
  uv,
  smoothstep,
  cos,
  length,
  abs,
  attribute,
  modelViewMatrix,
  positionLocal,
  cameraProjectionMatrix,
} from "three/tsl";
import { createDemo as rim } from "../../skills/fresnel-rim/src/index";
import { createDemo as dissolve } from "../../skills/noise-dissolve/src/index";
import type { EffectLayout } from "../rendering/layout";

export const cases = [
  "stage",
  "fresnel",
  "dissolve",
  "particles",
  "rainbow",
] as const;
export type Case = (typeof cases)[number];
const vertex = `varying vec2 st;
void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const output = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

function skill(scene: T.Scene, id: "fresnel" | "dissolve", modern: boolean) {
  const demo = (id === "fresnel" ? rim : dissolve)({ scene });
  const node = new MeshBasicNodeMaterial();
  const amount = uniform(0.5);
  const model = scene.children.at(-1)!;
  // Keep the standalone mesh hierarchy, UVs and authored noise map on every backend.
  if (modern) {
    if (id === "fresnel") {
      node.transparent = true;
      node.depthWrite = false;
      node.blending = T.AdditiveBlending;
      const base = normalView.dot(positionViewDirection).clamp().oneMinus();
      const power = amount.mul(5.6);
      const edge = power
        .lessThanEqual(0)
        .select(float(1), base.pow(power.max(0.0001)));
      node.fragmentNode = vec4(
        uniform(new T.Color("#53eaff")).mul(1.3).mul(edge),
        edge,
      );
    } else {
      node.side = T.DoubleSide;
      const map = (model as T.Mesh<T.BufferGeometry, T.ShaderMaterial>).material
        .uniforms.uNoise.value as T.Texture;
      const edge = uniform(new T.Color("#ff7139"));
      node.fragmentNode = Fn(() => {
        const mask = texture(map, uv()).r;
        const delta = mask.sub(amount);
        If(amount.greaterThanEqual(1).or(delta.lessThan(0)), () => {
          Discard();
        });
        const a = normalView.dot(vec3(-0.6, 0.9, 0.7).normalize()).max(0);
        const b = normalView.dot(vec3(0.8, -0.1, 0.35).normalize()).max(0);
        const lit = vec3(0.54, 0.62, 0.65).mul(
          a.mul(0.73).add(b.mul(0.2)).add(0.24),
        );
        const hot = edge.mul(delta.div(0.1).oneMinus().mul(0.65).add(1.1));
        return vec4(
          amount.greaterThan(0).and(delta.lessThan(0.1)).select(hot, lit),
          1,
        );
      })();
    }
    model.traverse((obj) => {
      if (obj instanceof T.Mesh && obj.material.isShaderMaterial)
        obj.material = node;
    });
  }
  return {
    model,
    update(_t: number, value: number) {
      amount.value = value;
      demo.set({ power: value * 5.6, threshold: value });
    },
    dispose() {
      node.dispose();
      demo.dispose();
    },
  };
}

function particles(scene: T.Scene, modern: boolean) {
  const source = new T.TorusKnotGeometry(0.72, 0.22, 192, 12, 2, 3).rotateZ(
    Math.PI / 2,
  );
  const geometry = new T.InstancedBufferGeometry();
  const plane = new T.PlaneGeometry(0.034, 0.034);
  geometry.setIndex(plane.index);
  for (const [key, attribute] of Object.entries(plane.attributes))
    geometry.setAttribute(key, attribute);
  const n = source.attributes.position.count;
  geometry.instanceCount = n;
  let seed = 93716;
  const phases = Float32Array.from(
    { length: n },
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
  );
  const positions = new T.InstancedBufferAttribute(
    new Float32Array(n * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("center", positions);
  const node = new MeshBasicNodeMaterial();
  const eye = modelViewMatrix.mul(vec4(attribute("center", "vec3"), 1));
  node.vertexNode = cameraProjectionMatrix.mul(
    eye.add(vec4(positionLocal.xy, 0, 0)),
  );
  const d = uv().sub(0.5).length();
  node.fragmentNode = vec4(
    vec3(0.12, 0.84, 1.5),
    smoothstep(0.08, 0.5, d).oneMinus(),
  );
  const gl = new T.ShaderMaterial({
    vertexShader: `attribute vec3 center;varying vec2 st;void main(){
      st=uv;vec4 eye=modelViewMatrix*vec4(center,1.);eye.xy+=position.xy;
      gl_Position=projectionMatrix*eye;}`,
    fragmentShader:
      `varying vec2 st;void main(){gl_FragColor=vec4(.12,.84,1.5,1.-smoothstep(.08,.5,length(st-.5)));` +
      output,
  });
  const material = modern ? node : gl;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = T.AdditiveBlending;
  const model = new T.Mesh(geometry, material);
  model.frustumCulled = false;
  scene.add(model);
  return {
    model,
    update(t: number, value: number) {
      const p = source.attributes.position,
        normals = source.attributes.normal;
      for (let i = 0; i < n; i++) {
        const age = (phases[i] + t * 0.5) % 1;
        const drift = age * age * value * 0.65;
        positions.setXYZ(
          i,
          p.getX(i) + drift * normals.getX(i),
          p.getY(i) + drift * (normals.getY(i) + 0.35),
          p.getZ(i) + drift * normals.getZ(i),
        );
      }
      positions.needsUpdate = true;
    },
    dispose() {
      model.removeFromParent();
      geometry.dispose();
      source.dispose();
      plane.dispose();
      node.dispose();
      gl.dispose();
    },
  };
}

function rainbow(scene: T.Scene, modern: boolean) {
  const phase = uniform(0),
    energy = uniform(1);
  const node = new MeshBasicNodeMaterial();
  // A minimal disk, photon ring and event horizon. Lensing happens in the HDR pass.
  const p = uv().sub(0.5).mul(2),
    radius = length(p);
  const disk = length(p.mul(vec2(1, 3.6)));
  const bands = cos(disk.mul(95).sub(phase.mul(8)))
    .mul(0.32)
    .add(0.68);
  const plasma = smoothstep(0.29, 0.39, disk)
    .mul(smoothstep(0.39, 0.99, disk).oneMinus())
    .mul(bands);
  const ring = abs(radius.sub(0.29)).mul(-46).exp();
  const hue = cos(vec3(0, 2.1, 4.2).add(p.x.mul(4).add(disk.mul(3)).add(phase)))
    .mul(0.5)
    .add(0.5);
  const intensity = ring.mul(1.4).add(plasma).mul(energy);
  node.fragmentNode = vec4(
    hue
      .mul(intensity)
      .mul(2)
      .mul(smoothstep(0.25, 0.28, radius)),
    smoothstep(0.26, 0.295, radius).oneMinus().add(intensity).clamp(),
  );
  const gl = new T.ShaderMaterial({
    uniforms: { phase, energy },
    vertexShader: vertex,
    fragmentShader:
      `
  varying vec2 st;uniform float phase,energy;
  void main(){vec2 p=(st-.5)*2.;float r=length(p),d=length(p*vec2(1.,3.6));
  float bands=.68+.32*cos(d*95.-phase*8.);
  float plasma=smoothstep(.29,.39,d)*(1.-smoothstep(.39,.99,d))*bands;
  float ring=exp(-abs(r-.29)*46.);
  vec3 hue=.5+.5*cos(vec3(0.,2.1,4.2)+p.x*4.+d*3.+phase);
  float i=(ring*1.4+plasma)*energy;
  gl_FragColor=vec4(2.*hue*i*smoothstep(.25,.28,r),clamp(1.-smoothstep(.26,.295,r)+i,0.,1.));` +
      output,
  });
  const material = modern ? node : gl;
  material.transparent = true;
  material.depthWrite = false;
  material.side = T.DoubleSide;
  const model = new T.Mesh(new T.PlaneGeometry(3.5, 3.5), material);
  scene.add(model);
  return {
    model,
    update(t: number, value: number) {
      phase.value = (t * Math.PI) / 5;
      energy.value =
        (0.8 + 0.2 * Math.sin(phase.value * 3)) * (0.4 + value * 1.6);
      model.rotation.z = 0.18 * Math.sin(phase.value);
    },
    dispose() {
      model.removeFromParent();
      model.geometry.dispose();
      node.dispose();
      gl.dispose();
    },
  };
}

export function createEffect(scene: T.Scene, id: Case, modern: boolean) {
  if (id === "particles") return particles(scene, modern);
  if (id === "rainbow") return rainbow(scene, modern);
  if (id !== "stage") return skill(scene, id, modern);
  const model = new T.Mesh(
    new T.SphereGeometry(0.85, 64, 48),
    new T.MeshStandardMaterial({
      color: 0xb6c6dc,
      roughness: 0.36,
      metalness: 0.22,
    }),
  );
  scene.add(model);
  return {
    model,
    update(_t: number, _value: number) {},
    dispose() {
      model.removeFromParent();
      model.geometry.dispose();
      model.material.dispose();
    },
  };
}
export function effectLayout(id: Case, model: T.Object3D): EffectLayout {
  if (id === "particles" || id === "rainbow") {
    const r = id === "particles" ? 2.25 : 1.76;
    const motion = new T.Box3(
      new T.Vector3(-r, -r, -r),
      new T.Vector3(r, r, r),
    );
    return { kind: "floating", motion, clearance: 0.12 };
  }
  const motion = new T.Box3().setFromObject(model, true);
  return { kind: "grounded", motion };
}
