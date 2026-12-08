import * as T from "three";
import { bindCanvasTap } from "../../ui/canvas-tap";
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
  const centers = Array.from(mats, (material) => ({
    slot: material.uniforms._MaskCenter,
    original: material.uniforms._MaskCenter.value,
  }));
  // The Unity property is stored as a Vector, but the compiled GLSL reads a vec3.
  const center = new T.Vector3();
  const bounds = ctx.scene.getObjectByName("SphereBound");
  const originalBounds = bounds?.position.clone();
  const ray = new T.Raycaster(),
    uv = new T.Vector2();
  let drag: number | undefined;
  function move(event: PointerEvent) {
    if (event.type === "pointerdown") {
      if (!event.shiftKey || event.button !== 0) return;
      drag = event.pointerId;
      ctx.element.setPointerCapture?.(event.pointerId);
    }
    if (drag !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const rect = ctx.element.getBoundingClientRect();
    place((event.clientX - rect.left) / rect.width, (rect.bottom - event.clientY) / rect.height);
  }
  function place(x: number, y: number) {
    uv.set(2 * x - 1, 2 * y - 1);
    ray.layers.enableAll();
    ray.setFromCamera(uv, ctx.camera as T.PerspectiveCamera);
    const hit = ray.intersectObjects(targets, false)[0];
    if (!hit) return;
    center.set(hit.point.x, hit.point.y, -hit.point.z);
    for (const { slot } of centers) slot.value = center;
    if (bounds?.parent) {
      bounds.position.copy(hit.point);
      bounds.parent.worldToLocal(bounds.position);
    }
  }
  function finish(e: PointerEvent) {
    if (drag !== e.pointerId) return;
    drag = undefined;
    e.stopImmediatePropagation();
    if (ctx.element.hasPointerCapture?.(e.pointerId))
      ctx.element.releasePointerCapture(e.pointerId);
  }
  const release = bindCanvasTap(ctx.element, ({ x, y }) => place(x, y));
  ctx.element.addEventListener("pointerdown", move, true);
  ctx.element.addEventListener("pointermove", move, true);
  ctx.element.addEventListener("pointerup", finish, true);
  ctx.element.addEventListener("pointercancel", finish, true);
  return {
    implemented: [source],
    interactionHint: { en: "Tap a surface to place the mask, or Shift-drag to move it", zh: "点按表面放置遮罩，按住 Shift 拖动可连续移动" },
    dispose() {
      release();
      ctx.element.removeEventListener("pointerdown", move, true);
      ctx.element.removeEventListener("pointermove", move, true);
      ctx.element.removeEventListener("pointerup", finish, true);
      ctx.element.removeEventListener("pointercancel", finish, true);
      for (const pair of centers) pair.slot.value = pair.original;
      if (bounds && originalBounds) bounds.position.copy(originalBounds);
    },
  };
}
