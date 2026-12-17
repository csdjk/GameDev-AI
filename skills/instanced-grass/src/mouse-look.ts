import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

export type LookMode = "ready" | "locked" | "denied" | "unavailable";

export function mouseLook(
  canvas: HTMLCanvasElement,
  orbit: OrbitControls,
  signal: AbortSignal,
  enabled: () => boolean,
  invalidate: () => void,
  attack: (held: boolean) => void,
  release: () => void,
  status: (mode: LookMode) => void,
) {
  const doc = canvas.ownerDocument;
  const supported = typeof canvas.requestPointerLock === "function";
  const locked = () => doc.pointerLockElement === canvas;
  let pending = false,
    acquired = false,
    firstEntry = true,
    denied = false;
  let pointer = -1,
    pressed = false,
    firstMotion = false;
  let dx = 0,
    dy = 0;

  function end() {
    if (pointer >= 0 && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = -1;
    if (pressed) attack(false);
    pressed = false;
  }
  function leave() {
    pending = false;
    dx = dy = 0;
    end();
    // Retire this session now. The native unlock notification can arrive
    // after the next keydown, when release() would clear the new movement.
    if (acquired) {
      acquired = false;
      if (!signal.aborted) status("ready");
    }
    if (locked()) doc.exitPointerLock();
  }
  function refused(error: unknown) {
    if (!pending || signal.aborted) return;
    pending = false;
    denied = true;
    console.warn("Meadow: pointer lock denied; right-drag available until retry", error);
    status("denied");
  }
  function enter() {
    if (!enabled() || !supported || pending || acquired || doc.pointerLockElement) return;
    firstEntry = false;
    pending = true;
    end();
    dx = dy = 0;
    canvas.focus({ preventScroll: true });
    try {
      canvas.requestPointerLock()?.then(() => {
        if (signal.aborted && locked()) doc.exitPointerLock();
      }, refused);
    } catch (error) {
      refused(error);
    }
  }
  // Browser activation is required. A movement key can start the first
  // session, but after Esc or focus loss only a deliberate click resumes it.
  function startMoving() {
    if (firstEntry && matchMedia("(any-pointer: fine)").matches) enter();
  }
  doc.addEventListener("pointerlockerror", refused, { signal });
  doc.addEventListener(
    "pointerlockchange",
    () => {
      if (locked()) {
        if (acquired) return;
        if (!pending || !enabled()) {
          leave();
          return;
        }
        acquired = firstMotion = true;
        pending = denied = false;
        status("locked");
      } else if (acquired) {
        // An external unlock still needs the host to cancel input and leave.
        release();
      }
    },
    { signal },
  );

  // Chrome can clear pointerLockElement before dispatching Escape and
  // deliver pointerlockchange afterwards. Own that key until cleanup.
  function ownsPointer() {
    return acquired || pending || locked() || pointer >= 0;
  }

  // Coalesce high-frequency motion into one orbit change before locomotion.
  function rotate(horizontal: number, vertical: number) {
    dx += horizontal;
    dy += vertical;
    invalidate();
  }
  function update() {
    if (!dx && !dy) return;
    if (!orbit.enableRotate || !enabled()) {
      dx = dy = 0;
      return;
    }
    const sensitivity = 3.1 / Math.max(480, canvas.clientHeight);
    const damping = orbit.enableDamping;
    const min = orbit.minPolarAngle,
      max = orbit.maxPolarAngle;
    orbit.enableDamping = false;
    orbit.minPolarAngle = Math.max(0.17, min);
    orbit.maxPolarAngle = Math.min(1.64, max);
    orbit.rotateLeft(dx * sensitivity);
    orbit.rotateUp(dy * sensitivity);
    orbit.enableDamping = damping;
    orbit.minPolarAngle = min;
    orbit.maxPolarAngle = max;
    dx = dy = 0;
  }
  doc.addEventListener(
    "mousemove",
    (e) => {
      if (!acquired || !locked() || !enabled()) return;
      // Ignore a cursor warp on entry without discarding normal first motion.
      if (firstMotion) {
        firstMotion = false;
        if (
          Math.abs(e.movementX) > canvas.clientWidth / 4 ||
          Math.abs(e.movementY) > canvas.clientHeight / 4
        )
          return;
      }
      rotate(e.movementX, e.movementY);
    },
    { signal },
  );

  function input(e: PointerEvent) {
    if (e.pointerType !== "mouse" || orbit.domElement !== canvas || !enabled()) return;
    if (!locked() && (e.buttons & 4 || e.button === 1)) return; // OrbitControls zoom
    e.stopImmediatePropagation();
    if (e.type === "pointerdown") {
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      if (pending) return;
      if (e.button === 0 && supported && !locked()) {
        enter();
        return;
      }
      if (!locked()) {
        if (supported && !denied) return;
        canvas.focus({ preventScroll: true });
        pointer = e.pointerId;
        canvas.setPointerCapture(pointer);
      }
      if (e.button === 0 && (!supported || acquired)) {
        pressed = true;
        attack(true);
      }
    }
    if (pointer === e.pointerId && e.type === "pointermove" && e.buttons & 2)
      rotate(e.movementX, e.movementY);
    if (e.type === "pointerup" || (pressed && !(e.buttons & 1))) end();
  }
  for (const type of ["pointerdown", "pointermove", "pointerup"] as const)
    canvas.addEventListener(type, input, { capture: true, signal });
  for (const type of ["pointercancel", "lostpointercapture"] as const)
    canvas.addEventListener(
      type,
      (e) => {
        if (e.pointerId === pointer || (e.type === "pointercancel" && e.pointerType === "mouse")) end();
      },
      { signal },
    );
  signal.addEventListener("abort", leave, { once: true });
  status(supported ? "ready" : "unavailable");
  return { leave, ownsPointer, enter, startMoving, update };
}
