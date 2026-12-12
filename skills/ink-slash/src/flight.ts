import * as T from "three";
import { travel, airTurn, styles, type BrushSettings } from "./motion";

// Sample the moving silhouette once. The shader reveals a short window of
// this path, including the suspended turn and the diagonal return.
export function flightTrail(stamp: T.Texture) {
  const geo = new T.PlaneGeometry(1, 1, 240, 1),
    pos = geo.attributes.position,
    uv = geo.attributes.uv;
  const center = new T.Vector3();
  for (let j = 0; j < pos.count; j++) {
    const t = 0.69 + uv.getX(j) * 1.4,
      side = uv.getY(j) - 0.5;
    travel(t, center);
    const angle = airTurn(t),
      orbit = 1 - T.MathUtils.smoothstep(t, 1.86, 1.97);
    const radius = (1.12 + side * 0.75) * orbit;
    pos.setXYZ(
      j,
      center.x + radius * Math.cos(angle),
      center.y + 0.73 + radius * Math.sin(angle) + side * (1 - orbit) * 1.15,
      center.z + 0.14,
    );
  }
  const uniforms = {
    stamp: { value: stamp },
    time: { value: 0 },
    color: { value: new T.Color() },
    accent: { value: new T.Color() },
  };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms,
    vertexShader: `varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
 varying vec2 p;uniform sampler2D stamp;uniform float time;uniform vec3 color,accent;
 void main(){
 float age=time-(.69+1.4*p.x);
 float u=1.-age/.31;
 float ink=1.-texture2D(stamp,vec2(u,p.y)).r;
 float coverage=smoothstep(.0,.12,u)*(1.-smoothstep(.87,1.,u))*smoothstep(.025,.5,ink);
 gl_FragColor=vec4(mix(color,accent,smoothstep(.39,.83,ink)),coverage*.94);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  function sample(t: number, s: BrushSettings) {
    mesh.visible = t > 0.69 && t < 2.4;
    if (!mesh.visible) return;
    // Each segment contributes six indices. Skip the erased and future arc.
    const first = Math.max(0, Math.floor(((t - 0.69 - 0.31) / 1.4) * 240));
    const end = Math.min(240, Math.ceil(((t - 0.69) / 1.4) * 240));
    geo.setDrawRange(first * 6, (end - first) * 6);
    uniforms.time.value = t;
    uniforms.color.value.set(styles[s.style].edge).multiplyScalar(1.2);
    uniforms.accent.value.set(styles[s.style].accent).multiplyScalar(2.3);
  }
  return {
    mesh,
    sample,
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
