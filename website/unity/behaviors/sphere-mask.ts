import * as T from "three";
import type { UnityBehavior, UnityBehaviorContext } from "./types";

export function installSphereMask(
  ctx: UnityBehaviorContext,
): UnityBehavior | null {
  const source = "Assets/Scenes/Mask/SphereMask/SphereMask.shader",
    targets: T.Mesh[] = [],
    mats = new Set<T.ShaderMaterial>();
  ctx.scene.traverse((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]) {
      if (
        m.userData.unity?.shaderPath === source &&
        (m as T.ShaderMaterial).uniforms?._MaskCenter
      ) {
        mats.add(m as T.ShaderMaterial);
        targets.push(mesh);
        break;
      }
    }
  });
  if (!targets.length) return null;
  const centers = Array.from(mats, (m) => ({
    slot: m.uniforms._MaskCenter,
    original: m.uniforms._MaskCenter.value,
  }));
  const ray = new T.Raycaster(),
    uv = new T.Vector2();
  let drag = false;
  function move(event: PointerEvent) {
    if (event.type === "pointerdown") {
      if (!event.shiftKey || event.button !== 0) return;
      drag = true;
      ctx.element.setPointerCapture?.(event.pointerId);
    }
    if (!drag) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const rect = ctx.element.getBoundingClientRect();
    uv.set(
      (2 * (event.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (event.clientY - rect.top)) / rect.height,
    );
    ray.layers.enableAll();
    ray.setFromCamera(uv, ctx.camera as T.PerspectiveCamera);
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return;
    for (const { slot } of centers)
      slot.value = new Float32Array([
        hit.point.x,
        hit.point.y,
        -hit.point.z,
        1,
      ]);
  }
  function finish(e: PointerEvent) {
    if (!drag) return;
    drag = false;
    e.stopImmediatePropagation();
    if (ctx.element.hasPointerCapture?.(e.pointerId))
      ctx.element.releasePointerCapture(e.pointerId);
  }
  ctx.element.addEventListener("pointerdown", move, true);
  ctx.element.addEventListener("pointermove", move, true);
  ctx.element.addEventListener("pointerup", finish, true);
  ctx.element.addEventListener("pointercancel", finish, true);
  return {
    implemented: [source],
    dispose() {
      ctx.element.removeEventListener("pointerdown", move, true);
      ctx.element.removeEventListener("pointermove", move, true);
      ctx.element.removeEventListener("pointerup", finish, true);
      ctx.element.removeEventListener("pointercancel", finish, true);
      for (const pair of centers) pair.slot.value = pair.original;
    },
  };
}
