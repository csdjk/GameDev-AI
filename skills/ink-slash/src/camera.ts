import { MathUtils, PerspectiveCamera, Vector3 } from "three";

type Contact = { x: number; y: number; startX: number; startY: number; button: number };

export function createInkCamera(
  canvas: HTMLCanvasElement,
  direction: Vector3,
  strike: (event: PointerEvent) => void,
  onChange: () => void,
) {
  const initialYaw = Math.atan2(direction.x, direction.z);
  const initialPitch = Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
  const contacts = new Map<number, Contact>();
  const offset = new Vector3();
  const focus = new Vector3();
  const lockedFocus = new Vector3();
  const right = new Vector3(), up = new Vector3();
  let yaw = initialYaw, pitch = initialPitch, zoom = 1;
  let manual = false, followFocus = true;
  let distanceRatio = 1, lockedRatio = 1, unitsPerPixel = 0;
  let dragged = false;

  function inspect() {
    if (!manual) lockedRatio = distanceRatio;
    if (followFocus) lockedFocus.copy(focus);
    manual = true;
    followFocus = false;
  }
  function reset() {
    manual = false;
    followFocus = true;
    yaw = initialYaw;
    pitch = initialPitch;
    zoom = 1;
    onChange();
  }
  function focusSubject() {
    followFocus = true;
    onChange();
  }
  function rotate(dx: number, dy: number) {
    inspect();
    const scale = Math.PI / Math.max(180, Math.min(canvas.clientWidth, canvas.clientHeight));
    yaw -= dx * scale;
    pitch = MathUtils.clamp(pitch + dy * scale, Math.min(pitch, .14), Math.max(pitch, 1.38));
    onChange();
  }
  function pan(dx: number, dy: number) {
    inspect();
    lockedFocus.addScaledVector(right, -dx * unitsPerPixel).addScaledVector(up, dy * unitsPerPixel);
    onChange();
  }
  function dolly(factor: number) {
    inspect();
    zoom = MathUtils.clamp(zoom * factor, .45, 2.2);
    onChange();
  }
  function down(e: PointerEvent) {
    if (e.button < 0 || e.button > 2) return;
    if (e.button !== 0) e.preventDefault();
    if (contacts.size === 0) dragged = false;
    contacts.set(e.pointerId, { x:e.clientX, y:e.clientY, startX:e.clientX, startY:e.clientY, button:e.button });
    if (contacts.size > 1) dragged = true;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    const point = contacts.get(e.pointerId);
    if (!point) return;
    const previousX = point.x, previousY = point.y;
    point.x = e.clientX;
    point.y = e.clientY;
    if (contacts.size === 2) {
      const [a, b] = [...contacts.values()];
      const other = point === a ? b : a;
      const before = Math.hypot(previousX - other.x, previousY - other.y);
      const after = Math.hypot(point.x - other.x, point.y - other.y);
      if (before > 2 && after > 2) dolly(before / after);
    } else if (contacts.size === 1) {
      const dx = point.x - (dragged ? previousX : point.startX);
      const dy = point.y - (dragged ? previousY : point.startY);
      if (!dragged && point.button === 0 && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 8 : 5)) return;
      if (!dx && !dy) return;
      if (point.button === 0) rotate(dx, dy);
      else pan(dx, dy);
      dragged = true;
    }
    canvas.classList.add("orbiting");
  }
  function end(e: PointerEvent) {
    const point = contacts.get(e.pointerId);
    if (!point) return;
    const tap = point.button === 0 && e.button === 0 && e.type === "pointerup" &&
      !dragged && contacts.size === 1 &&
      Math.hypot(e.clientX-point.startX, e.clientY-point.startY) < (e.pointerType === "touch" ? 8 : 5);
    contacts.delete(e.pointerId);
    if (!contacts.size) canvas.classList.remove("orbiting");
    else dragged = true;
    if (tap) strike(e);
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    dolly(Math.exp(MathUtils.clamp(e.deltaY * unit, -500, 500) * .0015));
  }
  function key(e: KeyboardEvent) {
    switch (e.key) {
      case "ArrowLeft": rotate(-24, 0); break;
      case "ArrowRight": rotate(24, 0); break;
      case "ArrowUp": rotate(0, 16); break;
      case "ArrowDown": rotate(0, -16); break;
      case "+": case "=": dolly(.88); break;
      case "-": dolly(1/.88); break;
      case "Home": reset(); break;
      default: return;
    }
    e.preventDefault();
  }
  const events = new AbortController();
  const options = { signal: events.signal };
  canvas.addEventListener("pointerdown", down, options);
  canvas.addEventListener("pointermove", move, options);
  canvas.addEventListener("pointerup", end, options);
  canvas.addEventListener("pointercancel", end, options);
  canvas.addEventListener("lostpointercapture", end, options);
  canvas.addEventListener("wheel", wheel, { ...options, passive: false });
  canvas.addEventListener("contextmenu", e => e.preventDefault(), options);
  canvas.addEventListener("auxclick", e => e.preventDefault(), options);
  canvas.addEventListener("keydown", key, options);
  return {
    beginFlight() {
      inspect();
      return lockedFocus;
    },
    updateFlight(camera: PerspectiveCamera) {
      offset.subVectors(camera.position, lockedFocus);
      yaw = Math.atan2(offset.x, offset.z);
      pitch = Math.atan2(offset.y, Math.hypot(offset.x, offset.z));
      onChange();
    },
    reset,
    focusSubject,
    snapshot() {
      if (!manual) return null;
      return [yaw, pitch, zoom, lockedRatio, Number(followFocus), ...lockedFocus.toArray()]
        .map(n => Number(n.toPrecision(10))).join(",");
    },
    restore(value: string | null) {
      if (!value) return;
      const parts = value.split(",");
      if (parts.length !== 8 || parts.some(part => !part.trim())) return;
      const values = parts.map(Number);
      if (values.some(n => !Number.isFinite(n) || Math.abs(n) > 1e6)) return;
      const [angle, elevation, scale, ratio, follow] = values;
      if (scale < .45 || scale > 2.2 || ratio <= 0 || ratio > 15 || (follow !== 0 && follow !== 1)) return;
      manual = true;
      yaw = angle;
      pitch = MathUtils.clamp(elevation, -1.56, 1.56);
      zoom = scale;
      lockedRatio = ratio;
      followFocus = follow === 1;
      lockedFocus.fromArray(values, 5);
      onChange();
    },
    place(camera: PerspectiveCamera, target: Vector3, distance: number, baseDistance: number) {
      focus.copy(target);
      distanceRatio = distance / baseDistance;
      // Manual inspection locks the cinematic dolly. Refocusing restores subject
      // tracking while retaining that distance and the chosen orbit direction.
      const pivot = followFocus ? focus : lockedFocus;
      const radius = manual ? baseDistance * lockedRatio * zoom : distance;
      offset.set(Math.cos(pitch)*Math.sin(yaw), Math.sin(pitch), Math.cos(pitch)*Math.cos(yaw));
      camera.position.copy(pivot).addScaledVector(offset, radius);
      camera.lookAt(pivot);
      camera.updateMatrixWorld();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      unitsPerPixel = 2 * radius * Math.tan(MathUtils.degToRad(camera.getEffectiveFOV()) / 2) /
        Math.max(1, canvas.clientHeight);
    },
    dispose() {
      events.abort();
      for (const id of contacts.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      contacts.clear();
      canvas.classList.remove("orbiting");
    },
  };
}
