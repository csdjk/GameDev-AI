import { Quaternion, Vector3, type Object3D } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { stopOrbitMotion } from "./fly-camera";

// Only an unmodified primary mouse drag belongs to the model. OrbitControls
// keeps touch, the wheel, middle drag and modifier gestures.
export function mountModelRotation(canvas: HTMLCanvasElement, orbit: OrbitControls, subject: Object3D,
  options: { invalidate(): void; enabled(): boolean; start?(): void; center?: Vector3 }) {
  const events = new AbortController();
  const listeners = { capture: true, signal: events.signal };
  const up = new Vector3(0, 1, 0), authored = subject.quaternion.clone();
  const turn = new Quaternion();
  // Imported meshes may have a tilted parent and an off-center origin.
  const pivot = options.center?.clone();
  if (pivot && subject.parent) {
    subject.parent.worldToLocal(pivot);
    up.applyQuaternion(subject.parent.getWorldQuaternion(turn).invert());
  }
  const offset = pivot && subject.position.clone().sub(pivot);
  let pointer = -1, x = 0, scale = 0, yaw = 0, dirty = false;

  function apply(angle: number) {
    turn.setFromAxisAngle(up, angle);
    subject.quaternion.multiplyQuaternions(turn, authored);
    if (pivot && offset) subject.position.copy(offset).applyQuaternion(turn).add(pivot);
    subject.updateMatrixWorld(true);
  }
  function update() {
    if (!dirty) return;
    dirty = false;
    apply(yaw);
    options.invalidate();
  }
  function finish() {
    if (pointer < 0) return;
    const id = pointer;
    pointer = -1;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  canvas.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button !== 0 || e.buttons !== 1 ||
        !orbit.enabled || orbit.domElement !== canvas || !options.enabled() ||
        e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    options.start?.();
    stopOrbitMotion(orbit);
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    scale = 2 * Math.PI / Math.max(360, canvas.clientHeight);
    x = e.clientX;
  }, listeners);
  canvas.addEventListener("pointermove", e => {
    if (e.pointerId !== pointer) return;
    if (!(e.buttons & 1)) { finish(); return; }
    e.stopImmediatePropagation();
    if (e.clientX === x) return;
    yaw = (yaw + (e.clientX - x) * scale) % (2 * Math.PI);
    dirty = true;
    x = e.clientX;
  }, listeners);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    canvas.addEventListener(type, e => { if (e.pointerId === pointer) finish(); }, listeners);
  window.addEventListener("blur", finish, listeners);
  document.addEventListener("visibilitychange", finish, listeners);
  document.addEventListener("gallerypreviewvisibility", finish, listeners);

  return {
    update,
    // Fitting a new action or viewport must use the same bounds as reset.
    measure<T>(read: () => T): T {
      if (!yaw) return read();
      apply(0);
      try { return read(); } finally { apply(yaw); }
    },
    snapshot() {
      const value = Number(yaw.toFixed(7));
      return value ? String(value) : undefined;
    },
    restore(value: string | null) {
      finish();
      // Older point-cloud links stored yaw,pitch. Keep the horizontal angle only.
      const parts = (value ?? "0").split(",");
      if (parts.length > 2 || parts.some(n => !n.trim() || !Number.isFinite(Number(n)))) return;
      yaw = Number(parts[0]) % (2 * Math.PI);
      dirty = true;
      update();
    },
    dispose() { finish(); events.abort(); },
  };
}
