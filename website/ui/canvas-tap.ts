export type CanvasPoint = { x: number; y: number };

/** Listen alongside OrbitControls. Coordinates use the bottom-left texture origin. */
export function bindCanvasTap(canvas: HTMLElement, onTap: (point: CanvasPoint) => void) {
  let start: { id: number; x: number; y: number } | undefined;
  const listeners = new AbortController();
  const options = { capture: true, passive: true, signal: listeners.signal };
  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || start) {
      start = undefined;
      return;
    }
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function move(event: PointerEvent) {
    if (start?.id === event.pointerId &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) start = undefined;
  }
  function up(event: PointerEvent) {
    move(event);
    if (!start || event.pointerId !== start.id) return;
    start = undefined;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (rect.bottom - event.clientY) / rect.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) onTap({ x, y });
  }
  const cancel = () => { start = undefined; };
  canvas.addEventListener("pointerdown", down, options);
  // Window also sees releases outside the stage when pointer capture is unavailable.
  window.addEventListener("pointermove", move, options);
  window.addEventListener("pointerup", up, options);
  window.addEventListener("pointercancel", cancel, options);
  canvas.addEventListener("lostpointercapture", cancel, options);
  // Ignore descendant blur events when the canvas takes focus from a control.
  window.addEventListener("blur", cancel, { signal: listeners.signal });
  return () => listeners.abort();
}
