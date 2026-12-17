import * as THREE from "three";

export type DemoContext = {
  THREE?: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
};
export type Parameters = Record<string, string | number | boolean>;

export function createRimMaterial() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPower: { value: 2.8 },
      uIntensity: { value: 1.3 },
      uColor: { value: new THREE.Color("#53eaff") },
    },
    vertexShader: `
      varying vec3 vN, vEye;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vN = normalMatrix * normal;
        vEye = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uPower, uIntensity;
      varying vec3 vN, vEye;
      void main() {
        float base = 1. - clamp(dot(normalize(vN), normalize(vEye)), 0., 1.);
        float rim = uPower <= 0. ? 1. : pow(base, uPower);
        gl_FragColor = vec4(uColor * uIntensity * rim, rim);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return {
    material,
    set(p: Parameters) {
      if (p.power !== undefined)
        material.uniforms.uPower.value = Number(p.power);
      if (p.intensity !== undefined)
        material.uniforms.uIntensity.value = Number(p.intensity);
      if (p.color !== undefined)
        material.uniforms.uColor.value.set(String(p.color));
    },
    dispose() {
      material.dispose();
    },
  };
}

export function createDemo({ scene }: DemoContext | Pick<DemoContext, "scene">) {
  const group = new THREE.Group();
  const rim = createRimMaterial();
  const shell = new THREE.MeshStandardMaterial({
    color: 0x354456,
    roughness: 0.42,
    metalness: 0.26,
  });
  const collar = new THREE.MeshStandardMaterial({
    color: 0x465967,
    roughness: 0.35,
    metalness: 0.45,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x112736,
    roughness: 0.18,
    metalness: 0.3,
  });
  const lens = new THREE.MeshBasicMaterial({ color: 0x91eeec });
  const geos = new Set<THREE.BufferGeometry>();
  function part(
    geometry: THREE.BufferGeometry,
    base: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number],
    withRim = true,
  ) {
    geos.add(geometry);
    const obj = new THREE.Mesh(geometry, base);
    obj.position.set(...pos);
    obj.scale.set(...scale);
    if (withRim) obj.add(new THREE.Mesh(geometry, rim.material));
    group.add(obj);
    return obj;
  }
  const ball = new THREE.SphereGeometry(1, 64, 48);
  part(ball, shell, [0, 0.01, 0], [0.84, 0.73, 0.76]);
  part(ball, glass, [0, 0.03, 0.53], [0.67, 0.45, 0.32]);
  part(ball, lens, [0, 0.04, 0.829], [0.23, 0.065, 0.036], false);
  for (const sign of [-1, 1]) {
    const ear = part(
      new THREE.CylinderGeometry(0.31, 0.33, 0.18, 48),
      collar,
      [sign * 0.79, 0.04, 0],
      [1, 1, 1],
    );
    ear.rotation.z = Math.PI / 2;
  }
  const antenna = part(
    new THREE.CylinderGeometry(0.022, 0.027, 0.34, 16),
    collar,
    [-0.36, 0.82, -0.03],
    [1, 1, 1],
  );
  antenna.rotation.z = 0.28;
  part(ball, lens, [-0.405, 0.98, -0.03], [0.055, 0.055, 0.055], false);
  group.rotation.y = 0.2;
  scene.add(group);
  return {
    set: rim.set,
    update(_seconds: number) {},
    dispose() {
      scene.remove(group);
      for (const geo of geos) geo.dispose();
      for (const mat of [shell, collar, glass, lens]) mat.dispose();
      rim.dispose();
    },
  };
}
