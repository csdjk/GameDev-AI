import * as THREE from "three";

export type DemoContext = {
  THREE?: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
};
export type Parameters = Record<string, string | number | boolean>;

type Finish = "clay" | "chrome" | "jade";

function makeCapture(finish: Finish) {
  const size = 256,
    pixels = new Uint8Array(size * size * 4);
  const light = new THREE.Vector3(-0.42, 0.63, 0.66).normalize();
  const n = new THREE.Vector3(),
    reflection = new THREE.Vector3();
  const white = new THREE.Vector3(0.62, 0.85, -0.4).normalize();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const nx = (2 * (x + 0.5)) / size - 1,
        ny = (2 * (y + 0.5)) / size - 1;
      n.set(
        nx,
        ny,
        Math.sqrt(Math.max(0.0001, 1 - nx * nx - ny * ny)),
      ).normalize();
      reflection.set(0, 0, -1).reflect(n);
      const lambert = Math.max(0, n.dot(light));
      const gloss = Math.pow(Math.max(0, reflection.dot(light)), 20);
      const rim = Math.pow(1 - Math.max(0, n.z), 2.2);
      let r: number, g: number, b: number;
      if (finish === "chrome") {
        const horizon = THREE.MathUtils.smoothstep(reflection.y, -0.12, 0.05);
        const strip =
          Math.exp(
            -Math.pow((reflection.x + 0.46 * reflection.y + 0.3) / 0.13, 2),
          ) * THREE.MathUtils.smoothstep(reflection.y, -0.35, 0.2);
        const overhead = Math.pow(Math.max(0, reflection.dot(white)), 12);
        const value =
          0.055 + 0.23 * horizon + 0.7 * strip + 0.5 * overhead + 0.09 * rim;
        r = value * 0.91 + 0.08 * (1 - horizon);
        g = value * 0.99 + 0.033;
        b = value * 1.14 + 0.055 * horizon;
      } else if (finish === "jade") {
        const back = Math.max(0, -n.dot(light)) * 0.15 + rim * 0.2;
        const lightness = 0.17 + 0.67 * lambert;
        r = 0.034 * lightness + 0.12 * gloss + back * 0.24;
        g = 0.53 * lightness + 0.5 * gloss + back;
        b = 0.37 * lightness + 0.41 * gloss + back * 0.86;
      } else {
        const soft = 0.2 + 0.68 * lambert + 0.14 * rim;
        r = 0.97 * soft + 0.24 * gloss;
        g = 0.3 * soft + 0.16 * gloss;
        b = 0.145 * soft + 0.11 * gloss;
      }
      pixels.set(
        [r, g, b, 1].map((v) =>
          Math.round(255 * THREE.MathUtils.clamp(v, 0, 1)),
        ),
        4 * (y * size + x),
      );
    }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.name = "MatCap · " + finish;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = texture.needsUpdate = true;
  return texture;
}

export function createCaptureMaterial() {
  const maps = {
    clay: makeCapture("clay"),
    chrome: makeCapture("chrome"),
    jade: makeCapture("jade"),
  };
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: maps.clay },
      uTint: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: `varying vec3 vN; void main() {
      vN=normalMatrix*normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying vec3 vN;
      void main() {
        vec2 lookup=normalize(vN).xy*.5+.5;
        gl_FragColor=vec4(texture2D(uMap,lookup).rgb*uTint,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return {
    material,
    maps,
    set(p: Parameters) {
      if (p.finish === "clay" || p.finish === "chrome" || p.finish === "jade")
        material.uniforms.uMap.value = maps[p.finish];
      if (p.tint !== undefined)
        material.uniforms.uTint.value.set(String(p.tint));
    },
    dispose() {
      material.dispose();
      Object.values(maps).forEach((t) => t.dispose());
    },
  };
}

export function createDemo({ scene, camera }: DemoContext) {
  const effect = createCaptureMaterial();
  const geometry = new THREE.TorusKnotGeometry(0.62, 0.245, 224, 40, 2, 3);
  const sculpture = new THREE.Mesh(geometry, effect.material);
  sculpture.rotation.set(0.42, -0.2, 0.35);
  const disc = new THREE.CircleGeometry(0.292, 64);
  const swatch = new THREE.MeshBasicMaterial({ map: effect.maps.clay });
  const sample = new THREE.Mesh(disc, swatch);
  const right = new THREE.Vector3(),
    up = new THREE.Vector3();
  scene.add(sculpture, sample);
  function layout() {
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    sculpture.position.copy(right).multiplyScalar(sample.visible ? -0.23 : 0);
    sample.position.copy(right).multiplyScalar(0.89).addScaledVector(up, -0.42);
    sample.quaternion.copy(camera.quaternion);
  }
  layout();
  return {
    set(p: Parameters) {
      effect.set(p);
      swatch.map = effect.material.uniforms.uMap.value;
      if (p.showMap !== undefined) sample.visible = p.showMap === true;
      layout();
    },
    update(_seconds: number) {
      layout();
    },
    dispose() {
      scene.remove(sculpture, sample);
      geometry.dispose();
      disc.dispose();
      swatch.dispose();
      effect.dispose();
    },
  };
}
