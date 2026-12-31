import * as T from "three";
import { ease, styles, type BrushSettings } from "./motion";

// Each plume has an independent fan angle, depth, delay and pigment.
const fans = [
  [0, 0.035, 3.08, .94, 0, 0],
  [0.75, .64, 2.18, 1.14, 0.022, 0],
  [2.7, 0.19, 1.32, .55, 0.042, 0],
  [0.42, -.23, 2.4, 1.06, 0.03, 0],
  [0.16, 0.08, 2.8, 0.36, 0.019, 1],
  [2.92, 0.27, 1.12, 0.25, 0.061, 1],
  [0, 0, 3.8, 2.52, 0.036, 3],
  [2.7, 0, 2.37, 1.96, 0.058, 3],
  [1.27, 0, 1.8, 1.56, 0.075, 3],
] as const;
export function impactFan(map: T.Texture) {
  const geo = new T.PlaneGeometry(1, 1, 24, 1);
  const pigment = new T.InstancedBufferAttribute(
    new Float32Array(fans.length * 4),
    4,
  );
  geo.setAttribute("pigment", pigment);
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
    uniforms: { stamp: { value: map }, age: { value: 0 } },
    vertexShader: `
 attribute vec4 pigment;
 uniform float age;
 varying vec4 dye;
 varying vec2 p;
 void main(){
 p=uv;dye=pigment;
 vec4 q=instanceMatrix*vec4(uv.x-.10,uv.y-.16-.44*(uv.x-.10),0.,1.);
 float airborne=step(.05,instanceMatrix[3].y);
 q.y+=airborne*(.42-1.9*age)*uv.x*uv.x;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(q.xyz,1.);
 }`,
    fragmentShader: `
 uniform sampler2D stamp; uniform float age;
 varying vec2 p;
 varying vec4 dye;
 void main(){
 float soak=smoothstep(0.,.42,age);
 vec2 uv=vec2(p.x,.16+(p.y-.16)/(1.+.13*soak));
 float ink=1.-texture2D(stamp,uv).r;
 float wet=1.-texture2D(stamp,uv,3.8).r;
 float density=max(ink,wet*soak*.64);
 float grain=fract(sin(dot(floor(p*vec2(530.,270.)),vec2(35.7,17.1)))*43758.54);
 float fade=max(0.,1.-dye.a*1.5);
 float a=smoothstep(.02,.38,density-fade*(.44+grain))*dye.a;
 a*=smoothstep(0.,.06,min(p.y,1.-p.y))*smoothstep(0.,.07,p.x);
 vec3 pigment=mix(vec3(.23,.24,.255)+dye.rgb*.66,dye.rgb,smoothstep(.13,.84,ink)); gl_FragColor=vec4(pigment*(.9+.19*grain),a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.InstancedMesh(geo, mat, fans.length);
  mesh.frustumCulled = false;
  mesh.renderOrder = 0;
  const pose = new T.Object3D(),
    tint = new T.Color();
  function sample(age: number, point: T.Vector3 | null, s: BrushSettings) {
    mesh.visible = !!point && age >= 0 && age < 1.12;
    if (!point || !mesh.visible) return;
    mesh.count = 0;
    mat.uniforms.age.value = age;
    const palette = styles[s.style];
    for (const [yaw, pitch, length, width, delay, kind] of fans) {
      const t = age - delay,
        ground = kind === 3;
      if (t < 0) continue;
      const growth = 1 - Math.exp(-t * (ground ? 7 : 16)),
        fade = ease(ground ? 0.51 : 0.16, ground ? 1.12 : 0.58, t);
      if (fade >= 1) continue;
      // Bias the raised plumes behind the contact, leaving room for the
      // defender's silhouette. The floor splash still starts under the hit.
      pose.position.set(point.x, ground ? 0.022 : point.y * .97, point.z - (ground ? 0 : .14));
      pose.rotation.set(
        ground ? -Math.PI / 2 : 0,
        yaw,
        pitch * (1 - 0.38 * t),
        "YZX",
      );
      pose.scale.set(
        length * growth,
        width * (0.22 + 0.78 * growth) * (1 + 0.4 * t) * s.width,
        1,
      );
      pose.updateMatrix();
      if (kind === 1)
        tint
          .set(palette.accent)
          .multiplyScalar(s.style === "ink" ? 0.65 : 1.35);
      else tint.set(s.color).multiplyScalar(ground ? 0.56 : 1);
      mesh.setMatrixAt(mesh.count, pose.matrix);
      pigment.setXYZW(
        mesh.count++,
        tint.r,
        tint.g,
        tint.b,
        (1 - fade) * (ground ? 0.68 : kind === 1 ? 0.69 : 1),
      );
    }
    mesh.instanceMatrix.needsUpdate = true;
    pigment.needsUpdate = true;
  }
  return {
    mesh,
    sample,
    dispose() {
      mesh.dispose();
      geo.dispose();
      mat.dispose();
      map.dispose();
    },
  };
}
