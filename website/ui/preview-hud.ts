import "./preview-hud.css";

/** Keep the canvas interactive while its player controls are idle. */
export function mountPreviewHud(surface: HTMLElement, ...layers: HTMLElement[]) {
  for (const layer of layers) layer.classList.add("preview-hud-layer");
  surface.dataset.hudVisible = "false";
  const events = new AbortController();
  const options = { capture: true, passive: true, signal: events.signal };
  const control = ".preview-hud-layer :is(button, input, select, a[href])";
  let timer = 0;
  let touch = false;
  let hoverPoint: { x: number; y: number } | undefined;
  let pressed: number | undefined;

  function hide() {
    window.clearTimeout(timer);
    surface.dataset.hudVisible = "false";
  }
  function keyboardFocus() {
    return surface.matches(":focus-visible") || Boolean(surface.querySelector(":focus-visible"));
  }
  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (pressed !== undefined || keyboardFocus()) return;
      if (hoverPoint) {
        // Waking the HUD can put a button under a stationary mouse before :hover updates.
        const underPointer = document.elementFromPoint(hoverPoint.x, hoverPoint.y);
        if (underPointer?.closest(control) && surface.contains(underPointer)) return;
      }
      hide();
    }, touch ? 2800 : 1800);
  }
  function show() {
    if (surface.dataset.hudVisible !== "true") surface.dataset.hudVisible = "true";
    schedule();
  }
  function pointer(event: PointerEvent) {
    if (!event.isPrimary) return;
    touch = event.pointerType === "touch";
    hoverPoint = touch ? undefined : { x: event.clientX, y: event.clientY };
    if (event.type === "pointerdown" && event.target instanceof Element && event.target.closest(control)) {
      pressed = event.pointerId;
    }
    show();
  }
  function release(event: PointerEvent) {
    if (event.pointerId === pressed) {
      pressed = undefined;
      schedule();
    }
  }
  surface.addEventListener("pointerenter", pointer, { passive: true, signal: events.signal });
  surface.addEventListener("pointermove", pointer, options);
  surface.addEventListener("pointerdown", pointer, options);
  surface.addEventListener("pointerleave", event => {
    // A touch pointer leaves after every tap. Keep the controls up for the next tap.
    hoverPoint = undefined;
    if (event.pointerType !== "touch" && pressed === undefined && !keyboardFocus()) hide();
  }, { passive: true, signal: events.signal });
  window.addEventListener("pointerup", release, options);
  window.addEventListener("pointercancel", release, options);
  surface.addEventListener("wheel", show, options);
  surface.addEventListener("focusin", show, options);
  surface.addEventListener("focusout", schedule, options);
  surface.addEventListener("keydown", show, options);
  function reset() {
    pressed = undefined;
    hoverPoint = undefined;
    hide();
  }
  window.addEventListener("blur", reset, { signal: events.signal });
  window.addEventListener("pagehide", event => {
    reset();
    if (!event.persisted) events.abort();
  }, options);
  return { reset, dispose() { reset(); events.abort(); } };
}
