import * as T from "three";
import { snowHeightAt } from "./snow-surface";

// Launch from the moving sole in world space. Only fresh bursts upload
// attributes. Gravity, drag and fading use the same clock as the gait.
export function snowPowder(scene: T.Scene, ground: T.ShaderMaterial) {
  const capacity = 384;
  const geometry = new T.BufferGeometry();
  const origin = new T.BufferAttribute(new Float32Array(capacity * 3), 3);
  const launch = new T.BufferAttribute(new Float32Array(capacity * 4), 4);
  const size = new T.BufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute("position", origin);
  geometry.setAttribute("launch", launch);
  geometry.setAttribute("diameter", size);
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { elapsed: { value: 0 }, height: { value: 1 } },
    vertexShader: `
      uniform float elapsed, height;
      attribute vec4 launch;
      attribute float diameter;
      varying float opacity, mist;
      void main() {
        float t = elapsed - launch.w;
        mist = step(.1, diameter);
        float drag = mix(1.7, 4.2, mist);
        float flight = (1. - exp(-drag * t)) / drag;
        vec3 p = position + launch.xyz * flight;
        p.y -= mix(15., 4., mist) * (t - flight) / drag;
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        float extent = diameter * (1. + mist * 2.6 * t);
        gl_PointSize = clamp(.5 * height * projectionMatrix[1][1] * extent / max(.1, -view.z), 1., 180.);
        opacity = mix(.96,.34,mist) * (1. - smoothstep(.12, mix(.54,.68,mist), t));
        if (opacity <= 0. || diameter == 0.) gl_Position = vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      varying float opacity, mist;
      void main() {
        vec2 q = gl_PointCoord * 2. - 1.;
        float r = dot(q,q);
        float a = 1. - smoothstep(.04, 1., r);
        a *= mix(1., a * (1. - .25 * r), mist);
        vec3 tint = mix(vec3(1.),vec3(.55,.72,.96),smoothstep(-.1,.91,q.y));
        gl_FragColor = vec4(tint, opacity * a);
      }`,
  });
  const spray = new T.Points(geometry, material);
  spray.name = "Kicked snow";
  spray.frustumCulled = false;
  spray.visible = false;
  const viewport = new T.Vector4();
  spray.onBeforeRender = renderer => {
    material.uniforms.height.value = renderer.getCurrentViewport(viewport).w;
  };
  scene.add(spray);
  let cursor = 0, latest = -Infinity, seed = 1741;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return {
    burst(sole: T.Vector3, heel: T.Vector3, toe: T.Vector3, side: number,
          energy: number, time: number, lifting: boolean) {
      const y = snowHeightAt(ground, sole.x, sole.z);
      const supply = T.MathUtils.smoothstep(y, .02, .28);
      const count = Math.round(supply * energy * (lifting ? 62 : 106));
      if (!count) return;
      const angle = Math.atan2(toe.x - heel.x, toe.z - heel.z);
      const dx = Math.sin(angle), dz = Math.cos(angle);
      for (let i = 0; i < count; i++) {
        const j = cursor++ % capacity;
        const cloud = i % 4 === 0;
        const outward = side * (random() < .82 ? 1 : -1);
        const across = outward * (.05 + .10 * random());
        const along = lifting ? .14 : (random() - .5) * .39;
        origin.setXYZ(j, sole.x + dx * along + dz * across, y - .055 + random() * .05,
          sole.z + dz * along - dx * across);
        const lateral = outward * (.4 + 2.4 * random()) * (.38 + energy);
        const forward = (random() - (lifting ? .82 : .64)) * (1.6 + 3.6 * energy);
        const up = (.85 + 3.85 * random()) * (.45 + .79 * energy) * (cloud ? .72 : 1);
        launch.setXYZW(j, dx * forward + dz * lateral, up, dz * forward - dx * lateral, time);
        size.setX(j, cloud ? .22 + .32 * random() : .022 + .047 * random() ** 2);
      }
      origin.needsUpdate = launch.needsUpdate = size.needsUpdate = true;
      latest = time;
    },
    update(time: number, visible: boolean) {
      material.uniforms.elapsed.value = time;
      spray.visible = visible && time - latest < .68;
    },
    dispose() {
      spray.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
