import { Vector2 } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

type SubjectDrag = {
  hit(point: Vector2): boolean;
  begin?(point: Vector2): void;
  move(point: Vector2): void;
  end(cancelled: boolean): void;
};

// Only a primary press on the subject owns the drag. OrbitControls keeps
// background drags, pan, wheel and modified clicks. Points are canvas NDC.
export function bindSubjectDrag(canvas: HTMLElement, drag: SubjectDrag, orbit?: OrbitControls) {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const point = new Vector2();
  let active: number | undefined;
  let cursor: string | undefined;
  let restoreTouch: (() => void) | undefined;
  function highlight(value?: string) {
    if (value) {
      cursor ??= canvas.style.cursor;
      canvas.style.cursor = value;
    } else if (cursor !== undefined) {
      canvas.style.cursor = cursor;
      cursor = undefined;
    }
  }
  function aim(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    point.set(2 * (e.clientX - rect.left) / rect.width - 1, 1 - 2 * (e.clientY - rect.top) / rect.height);
    return true;
  }
  function finish(cancelled: boolean, pinch = false) {
    const id = active;
    active = undefined;
    highlight();
    restoreTouch?.();
    restoreTouch = undefined;
    if (id === undefined) return;
    if (!pinch && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    drag.end(cancelled);
  }
  canvas.addEventListener("pointerdown", e => {
    if (active !== undefined && e.pointerType === "touch" && !e.isPrimary) {
      finish(true, true);
      return;
    }
    if (!e.isPrimary || active !== undefined || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey ||
        !aim(e) || !drag.hit(point)) return;
    // OrbitControls must track the moving first finger, otherwise pinch
    // distance would start at the original press and abruptly change zoom.
    if (e.pointerType === "touch" && orbit) {
      const { enableRotate, enablePan } = orbit;
      orbit.enableRotate = orbit.enablePan = false;
      restoreTouch = () => { orbit.enableRotate = enableRotate; orbit.enablePan = enablePan; };
    } else e.stopImmediatePropagation();
    e.preventDefault();
    active = e.pointerId;
    canvas.setPointerCapture(active);
    highlight("grabbing");
    drag.begin?.(point);
    drag.move(point);
  }, options);
  canvas.addEventListener("pointermove", e => {
    if (!e.isPrimary || !aim(e)) return;
    if (e.pointerId === active) {
      if (!restoreTouch) e.stopImmediatePropagation();
      drag.move(point);
    } else if (active === undefined && e.pointerType !== "touch" && !e.buttons) {
      highlight(drag.hit(point) ? "grab" : undefined);
    }
  }, options);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, e => {
      if (e.pointerId !== active) return;
      if (!restoreTouch) e.stopImmediatePropagation();
      if (type === "pointerup" && aim(e)) drag.move(point);
      finish(type !== "pointerup");
    }, options);
  }
  canvas.addEventListener("pointerleave", () => { if (active === undefined) highlight(); }, options);
  window.addEventListener("blur", () => finish(true), options);
  window.addEventListener("keydown", e => {
    if (e.key !== "Escape" || active === undefined) return;
    e.preventDefault();
    finish(true);
  }, options);
  return () => { controller.abort(); finish(true); };
}
