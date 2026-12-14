import { MathUtils, Spherical, Vector3, type Camera } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

const keys = new Set(["KeyW", "KeyS", "KeyA", "KeyD", "KeyQ", "KeyE", "ShiftLeft", "ShiftRight"]);

// Keep an orbit pivot in front of the eye so releasing RMB needs no camera handoff.
export function mountFlyCamera(canvas: HTMLCanvasElement, camera: Camera,
  begin: () => Vector3 | undefined, changed: () => void) {
  const events = new AbortController();
  const options = { capture: true, signal: events.signal };
  const held = new Set<string>();
  const offset = new Vector3(), delta = new Vector3(), right = new Vector3();
  const angles = new Spherical();
  const axis = (a: string, b: string) => Number(held.has(a)) - Number(held.has(b));
  let target: Vector3 | undefined;
  let pointer = -1, speed = 0, scale = 0, dx = 0, dy = 0, cursor = "";
  function finish() {
    if (!target) return;
    update(0); // A quick drag can end between two draws.
    target = undefined;
    held.clear();
    canvas.style.cursor = cursor;
    if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = -1;
  }
  // Consume high-frequency mouse input and keyboard motion together, just before drawing.
  function update(elapsed: number) {
    if (!target) return false;
    const dt = MathUtils.clamp(elapsed, 0, .06);
    const turning = dx !== 0 || dy !== 0;
    if (turning) {
      // Smooth uneven mouse reports across refresh rates. Flush subpixel tails
      // and the final release so the view never drifts after RMB is up.
      const fraction = !dt || Math.abs(dx) + Math.abs(dy) < .05 ? 1 : 1 - Math.exp(-dt / .012);
      angles.setFromVector3(offset.subVectors(camera.position, target));
      angles.theta -= dx * scale * fraction;
      angles.phi = MathUtils.clamp(angles.phi - dy * scale * fraction, .01, Math.PI - .01);
      target.copy(camera.position).sub(offset.setFromSpherical(angles));
      dx *= 1 - fraction;
      dy *= 1 - fraction;
    } else if (!held.size) return false;
    offset.subVectors(target, camera.position).normalize();
    right.crossVectors(offset, camera.up).normalize();
    delta.copy(offset).multiplyScalar(axis("KeyW", "KeyS")).addScaledVector(right, axis("KeyD", "KeyA"));
    delta.y += axis("KeyE", "KeyQ");
    const moving = delta.lengthSq() > 0 && dt > 0;
    if (moving) {
      delta.normalize().multiplyScalar(speed * dt * (held.has("ShiftLeft") || held.has("ShiftRight") ? 3 : 1));
      camera.position.add(delta);
      target.add(delta);
    }
    if (turning || moving) changed();
    return turning || moving;
  }
  canvas.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button !== 2 || e.buttons !== 2 || target) return;
    target = begin();
    if (!target) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = -1;
    canvas.focus({ preventScroll: true });
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    cursor = canvas.style.cursor;
    canvas.style.cursor = "none";
    scale = Math.PI / Math.max(360, canvas.clientHeight);
    speed = camera.position.distanceTo(target) * .85;
  }, options);
  canvas.addEventListener("pointermove", e => {
    if (!target || e.pointerId !== pointer) return;
    if (!(e.buttons & 2)) { finish(); return; }
    e.stopImmediatePropagation();
    dx += e.movementX;
    dy += e.movementY;
  }, options);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    canvas.addEventListener(type, e => { if (e.pointerId === pointer) finish(); }, options);
  canvas.addEventListener("contextmenu", e => e.preventDefault(), options);
  window.addEventListener("keydown", e => {
    if (!target || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      finish();
      return;
    }
    if (!keys.has(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    held.add(e.code);
  }, options);
  window.addEventListener("keyup", e => held.delete(e.code), options);
  window.addEventListener("blur", finish, { signal: events.signal });
  document.addEventListener("visibilitychange", finish, options);
  document.addEventListener("gallerypreviewvisibility", finish, options);
  document.addEventListener("focusin", e => { if (e.target !== canvas) finish(); }, options);
  return { update, dispose() { finish(); events.abort(); } };
}

// A flight or a shared view can point above the horizon of a turntable scene.
export function includeOrbitAngle(orbit: OrbitControls, offset: Vector3) {
  const phi = offset.angleTo(orbit.object.up);
  orbit.minPolarAngle = Math.min(orbit.minPolarAngle, phi);
  orbit.maxPolarAngle = Math.max(orbit.maxPolarAngle, phi);
}

// Stop residual damping without moving the camera when another gesture takes over.
export function stopOrbitMotion(orbit: OrbitControls) {
  orbit.autoRotate = false;
  const eye = orbit.object.position.clone(), pivot = orbit.target.clone();
  const damping = orbit.enableDamping;
  orbit.enableDamping = false;
  orbit.update();
  orbit.enableDamping = damping;
  orbit.object.position.copy(eye);
  orbit.target.copy(pivot);
  orbit.update();
}

export function mountOrbitFly(canvas: HTMLCanvasElement, orbit: OrbitControls,
  enabled: () => boolean, start: () => void, invalidate: () => void) {
  const offset = new Vector3();
  return mountFlyCamera(canvas, orbit.object, () => {
    if (orbit.domElement !== canvas || !enabled()) return;
    start();
    stopOrbitMotion(orbit);
    return orbit.target;
  }, () => {
    includeOrbitAngle(orbit, offset.subVectors(orbit.object.position, orbit.target));
    orbit.update();
    invalidate();
  });
}
