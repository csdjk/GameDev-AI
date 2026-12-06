import * as T from "three";
import { brush, vertexShader, fragmentShader } from "./brush";
export const presets = {
  ink: { radius: 2.55, speed: 1, color: "#151619", dry: 0.25, count: 86 },
  dry: { radius: 2.85, speed: 0.86, color: "#383733", dry: 0.91, count: 60 },
  red: { radius: 2.65, speed: 1.14, color: "#bd3020", dry: 0.45, count: 125 },
};
export type Settings = typeof presets.ink;
const clamp = T.MathUtils.clamp;
export const contact = 0.36;
export function createInkSlash(parent: T.Object3D) {
  const settings = { ...presets.ink },
    root = new T.Group();
  parent.add(root);
  const ink = brush(),
    geometry = new T.PlaneGeometry(1, 1, 100, 1);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = geometry.attributes.uv.getX(i),
      v = geometry.attributes.uv.getY(i) - 0.5,
      a = (u - 0.53) * 4.25,
      r = 1 + v * 0.67;
    pos.setXYZ(
      i,
      r * Math.cos(a),
      0.97 + 0.72 * Math.sin(a) + v * 1.04,
      r * Math.sin(a),
    );
  }
  const wash = new T.Color(0xaaa395);
  const layers = [0, 1, 2].map((i) => {
    const material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ink: { value: ink },
        tint: { value: new T.Color() },
        head: { value: 0 },
        fade: { value: 0 },
        dry: { value: 0 },
      },
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.rotation.y = i * 0.13;
    mesh.position.y = i === 1 ? 0.19 : i === 2 ? -0.22 : 0;
    root.add(mesh);
    return mesh;
  });
  const dropGeo = new T.SphereGeometry(1, 6, 4),
    material = new T.MeshBasicMaterial({ transparent: true }),
    drops = new T.InstancedMesh(dropGeo, material, 180);
  drops.frustumCulled = false;
  root.add(drops);
  const dummy = new T.Object3D(),
    point = new T.Vector3();
  const seeds = Array.from({ length: 180 }, () =>
    Array.from({ length: 6 }, Math.random),
  );
  let time = 2,
    hit = false;
  root.visible = false;
  function trigger(origin: T.Vector3, direction: T.Vector3) {
    root.position.copy(origin);
    root.rotation.y = -Math.atan2(direction.z, direction.x);
    time = 0;
    hit = false;
    root.visible = true;
    update(0);
  }
  function impact(localPoint: T.Vector3) {
    point.copy(localPoint);
    hit = true;
  }
  function update(seconds: number) {
    time += seconds * settings.speed;
    root.visible = time < 1.22;
    if (!root.visible) return;
    const fade = clamp((time - 0.46) / 0.59, 0, 1);
    layers.forEach((m, i) => {
      const r = settings.radius * (i === 0 ? 1 : i === 1 ? 1.14 : 0.82);
      m.scale.set(r, i ? 0.38 : 1, r);
      const u = m.material.uniforms;
      u.tint.value.set(settings.color).lerp(wash, i ? 0.16 : 0);
      u.head.value = clamp((time - 0.19) * 3.3 - i * 0.055, 0, 1.06);
      u.fade.value = Math.min(1, fade + i * 0.16);
      u.dry.value = settings.dry + i * 0.22;
      m.visible = time > 0.19 && fade < 1;
    });
    material.color.set(settings.color);
    material.opacity = clamp((1.22 - time) * 4, 0, 1);
    drops.count = 0;
    const gathering = time < 0.19,
      t = Math.max(0, time - contact + 0.045);
    const count = gathering ? 14 : hit ? Math.min(180, settings.count) : 0;
    for (let i = 0; i < count; i++) {
      const [a, b, c, d, e, f] = seeds[i],
        angle = a * 6.283,
        size = (0.012 + 0.074 * b ** 4) * (1 - 0.65 * fade);
      if (gathering) {
        const r = 1.1 * (1 - time / 0.19);
        dummy.position.set(
          r * Math.cos(angle),
          0.8 + c * 0.6,
          r * Math.sin(angle),
        );
        dummy.scale.setScalar(0.023);
        dummy.rotation.set(0, 0, 0);
      } else {
        const vy = 1 + c * 6.6,
          land = (vy + Math.sqrt(vy * vy + 32 * point.y)) / 16,
          s = Math.min(t, land);
        dummy.position.set(
          point.x + s * (2.3 + Math.cos(angle) * d * 9),
          Math.max(0.009, point.y + vy * s - 8 * s * s),
          point.z + s * Math.sin(angle) * e * 9,
        );
        if (t >= land) {
          const spread = size * (2 + Math.min(1, (t - land) * 5) * 2);
          dummy.scale.set(spread, 0.008, spread * 0.63);
          dummy.rotation.set(0, angle, 0);
        } else {
          dummy.scale.set(size, size * (1 + f * 2), size);
          dummy.rotation.set(angle + t * 4, 0, -1 + t * 5);
        }
      }
      dummy.updateMatrix();
      drops.setMatrixAt(drops.count++, dummy.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    parent.remove(root);
    geometry.dispose();
    ink.dispose();
    layers.forEach((m) => m.material.dispose());
    drops.dispose();
    dropGeo.dispose();
    material.dispose();
  }
  return {
    settings,
    trigger,
    impact,
    update,
    dispose,
    get time() {
      return time;
    },
  };
}
