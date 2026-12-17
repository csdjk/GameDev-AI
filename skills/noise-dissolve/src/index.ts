import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type DemoContext = {
  THREE?: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
};
export type Parameters = Record<string, string | number | boolean>;

// The lattice wraps in each octave so mipmaps can repeat across UV boundaries.
function makeNoiseMap(size = 256) {
  const data = new Uint8Array(size * size * 4);
  function hash(x: number, y: number) {
    let n = Math.imul(x + 713, 1597334677) ^ Math.imul(y + 197, 3812015801);
    n = Math.imul(n ^ (n >>> 16), 2246822519);
    return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
  }
  function value(u: number, v: number, period: number) {
    const x = u * period,
      y = v * period;
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const fx = x - ix,
      fy = y - iy;
    const a = fx * fx * (3 - 2 * fx),
      b = fy * fy * (3 - 2 * fy);
    const sample = (dx: number, dy: number) =>
      hash((ix + dx) % period, (iy + dy) % period);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(sample(0, 0), sample(1, 0), a),
      THREE.MathUtils.lerp(sample(0, 1), sample(1, 1), a),
      b,
    );
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size;
      const n =
        value(u, v, 5) * 0.55 +
        value(u, v, 11) * 0.27 +
        value(u, v, 23) * 0.13 +
        value(u, v, 47) * 0.05;
      const gray = Math.round(
        255 * THREE.MathUtils.clamp((n - 0.16) / 0.68, 0, 1),
      );
      data.set([gray, gray, gray, 255], (y * size + x) * 4);
    }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = texture.needsUpdate = true;
  return texture;
}

export function createDissolveMaterial() {
  const map = makeNoiseMap();
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uNoise: { value: map },
      uThreshold: { value: 0.5 },
      uWidth: { value: 0.1 },
      uEdge: { value: new THREE.Color("#ff7139") },
      uMaskView: { value: false },
      uBase: { value: false },
    },
    vertexShader: `
      varying vec2 vUV;
      varying vec3 vN;
      void main() {
        vUV = uv;
        vN = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D uNoise;
      uniform float uThreshold, uWidth;
      uniform vec3 uEdge;
      uniform bool uMaskView, uBase;
      varying vec3 vN;
      varying vec2 vUV;
      void main() {
        float maskValue = texture2D(uNoise, vUV).r;
        vec3 color;
        if (uMaskView) {
          color = vec3(maskValue);
        } else {
          if (!uBase && (uThreshold >= 1. || maskValue < uThreshold)) discard;
          vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
          float diffuse = max(dot(n, normalize(vec3(-.6,.9,.7))), 0.);
          float fill = max(dot(n, normalize(vec3(.8,-.1,.35))), 0.);
          color = vec3(.54,.62,.65) * (.24 + .73 * diffuse + .2 * fill);
          float delta = maskValue - uThreshold;
          if (!uBase && uThreshold > 0. && delta < uWidth) {
            color = uEdge * (1.1 + .65 * (1. - delta / max(.001, uWidth)));
          }
        }
        gl_FragColor = vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return {
    material,
    set(p: Parameters) {
      if (p.threshold !== undefined)
        material.uniforms.uThreshold.value = Number(p.threshold);
      if (p.edge !== undefined) material.uniforms.uWidth.value = Number(p.edge);
      if (p.edgeColor !== undefined)
        material.uniforms.uEdge.value.set(String(p.edgeColor));
      if (p.view !== undefined) {
        material.uniforms.uMaskView.value = p.view === "noise";
        material.uniforms.uBase.value = p.view === "base";
      }
    },
    dispose() {
      material.dispose();
      map.dispose();
    },
  };
}

export function createDemo({ scene }: DemoContext | Pick<DemoContext, "scene">) {
  const effect = createDissolveMaterial();
  const geometry = new RoundedBoxGeometry(1.62, 1.62, 1.62, 5, 0.17);
  const mesh = new THREE.Mesh(geometry, effect.material);
  mesh.rotation.set(0.08, -0.25, -0.09);
  scene.add(mesh);
  return {
    set: effect.set,
    update(_seconds: number) {},
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      effect.dispose();
    },
  };
}
