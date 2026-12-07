import { MathUtils, PerspectiveCamera, Vector3 } from "three";

type Contact = { x: number; y: number; startX: number; startY: number };

export function createInkCamera(
  canvas: HTMLCanvasElement,
  direction: Vector3,
  strike: (event: PointerEvent) => void,
) {
  const initialYaw = Math.atan2(direction.x, direction.z);
  const initialPitch = Math.atan2(
    direction.y,
    Math.hypot(direction.x, direction.z),
  );
  const contacts = new Map<number, Contact>();
  const offset = new Vector3();
  const focus = new Vector3();
  const lockedFocus = new Vector3();
  let yaw = initialYaw;
  let pitch = initialPitch;
  let zoom = 1;
  let manual = false;
  let distanceRatio = 1;
  let lockedRatio = 1;
  let dragged = false;

  function inspect() {
    if (manual) return;
    manual = true;
    lockedFocus.copy(focus);
    lockedRatio = distanceRatio;
  }
  function reset() {
    manual = false;
    yaw = initialYaw;
    pitch = initialPitch;
    zoom = 1;
  }
  function rotate(dx: number, dy: number) {
    inspect();
    const scale =
      Math.PI /
      Math.max(180, Math.min(canvas.clientWidth, canvas.clientHeight));
    yaw -= dx * scale;
    pitch = MathUtils.clamp(pitch + dy * scale, 0.14, 1.38);
  }
  function dolly(factor: number) {
    inspect();
    zoom = MathUtils.clamp(zoom * factor, 0.45, 2.2);
  }
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    if (contacts.size === 0) dragged = false;
    contacts.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
    });
    if (contacts.size > 1) dragged = true;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    const point = contacts.get(e.pointerId);
    if (!point) return;
    const previousX = point.x,
      previousY = point.y;
    point.x = e.clientX;
    point.y = e.clientY;
    if (contacts.size > 1) {
      if (contacts.size === 2) {
        const [a, b] = [...contacts.values()];
        const other = point === a ? b : a;
        const before = Math.hypot(previousX - other.x, previousY - other.y);
        const after = Math.hypot(point.x - other.x, point.y - other.y);
        if (before > 2 && after > 2) dolly(before / after);
      }
    } else {
      const dx = point.x - point.startX,
        dy = point.y - point.startY;
      if (!dragged && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 8 : 5))
        return;
      rotate(
        dragged ? point.x - previousX : dx,
        dragged ? point.y - previousY : dy,
      );
      dragged = true;
    }
    canvas.classList.add("orbiting");
  }
  function end(e: PointerEvent) {
    const point = contacts.get(e.pointerId);
    if (!point) return;
    const distance = Math.hypot(
      e.clientX - point.startX,
      e.clientY - point.startY,
    );
    const tap =
      e.type === "pointerup" &&
      !dragged &&
      contacts.size === 1 &&
      distance < (e.pointerType === "touch" ? 8 : 5);
    contacts.delete(e.pointerId);
    if (contacts.size === 0) canvas.classList.remove("orbiting");
    else dragged = true;
    if (tap) strike(e);
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    const unit =
      e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    dolly(Math.exp(MathUtils.clamp(e.deltaY * unit, -500, 500) * 0.0015));
  }
  function key(e: KeyboardEvent) {
    switch (e.key) {
      case "ArrowLeft":
        rotate(-24, 0);
        break;
      case "ArrowRight":
        rotate(24, 0);
        break;
      case "ArrowUp":
        rotate(0, 16);
        break;
      case "ArrowDown":
        rotate(0, -16);
        break;
      case "+":
      case "=":
        dolly(0.88);
        break;
      case "-":
        dolly(1 / 0.88);
        break;
      case "Home":
        reset();
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  const resetButton = document.querySelector<HTMLButtonElement>("#reset-view");
  resetButton?.addEventListener("click", reset);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("lostpointercapture", end);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("keydown", key);
  return {
    place(
      camera: PerspectiveCamera,
      target: Vector3,
      distance: number,
      baseDistance: number,
    ) {
      focus.copy(target);
      distanceRatio = distance / baseDistance;
      // Keep the inspection pivot steady during attack recoil and cinematic framing.
      const pivot = manual ? lockedFocus : focus;
      const radius = manual ? baseDistance * lockedRatio * zoom : distance;
      offset.set(
        Math.cos(pitch) * Math.sin(yaw),
        Math.sin(pitch),
        Math.cos(pitch) * Math.cos(yaw),
      );
      camera.position.copy(pivot).addScaledVector(offset, radius);
      camera.lookAt(pivot);
      camera.updateMatrixWorld();
    },
    dispose() {
      resetButton?.removeEventListener("click", reset);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", end);
      canvas.removeEventListener("pointercancel", end);
      canvas.removeEventListener("lostpointercapture", end);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("keydown", key);
      contacts.clear();
    },
  };
}
