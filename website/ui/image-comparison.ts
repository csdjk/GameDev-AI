import { translate } from "../language";
import { setIconAction } from "./action-icons";
import "./image-comparison.css";

type ComparisonOptions = { imageReference: boolean; compareByDefault?: boolean; initialPosition?: number; shareSplit?: boolean };

export function mountImageComparison(stage: HTMLElement, toolbar: HTMLElement, update: (split: number | null) => void,
    { imageReference, compareByDefault = true, initialPosition = 50, shareSplit = false }: ComparisonOptions) {
  const original = translate("Original", "原图");
  const effect = translate("Effect", "效果");
  const button = document.createElement("button");
  button.id = "compare-original";
  button.type = "button";
  setIconAction(button, "wipe", translate("Compare original and effect", "原图与效果对比"));
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-controls", "image-comparison");
  toolbar.insertBefore(button, toolbar.querySelector("#expand-stage, #expand"));

  const overlay = document.createElement("div");
  overlay.id = "image-comparison";
  overlay.className = "image-comparison";
  overlay.hidden = true;
  const left = document.createElement("span");
  left.className = "image-comparison-original";
  left.textContent = original;
  const right = document.createElement("span");
  right.className = "image-comparison-effect";
  right.textContent = effect;
  const divider = document.createElement("div");
  divider.className = "image-comparison-divider";
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "image-comparison-handle";
  handle.setAttribute("role", "slider");
  handle.setAttribute("aria-label", translate("Original image comparison position", "原图对比位置"));
  handle.setAttribute("aria-valuemin", "0");
  handle.setAttribute("aria-valuemax", "100");
  handle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8-4 4 4 4m8-8 4 4-4 4"/></svg>';
  overlay.append(left, right, divider, handle);
  stage.append(overlay);
  const query = new URLSearchParams(location.search);
  const saved = shareSplit ? query.get("compareAt") : null;
  let position = saved?.trim() && Number(saved) >= 0 && Number(saved) <= 100 ? Number(saved) : initialPosition;
  const events = new AbortController();
  const options = { signal: events.signal };
  const topbar = stage.closest(".preview-workspace")?.querySelector<HTMLElement>(":scope > .preview-topbar");
  // The FPS badge may mount after the comparison overlay.
  const obstacles = () => [...(topbar?.children ?? [])] as HTMLElement[];
  type Box = { left: number; right: number; top: number; bottom: number };
  let labelSpace = { width: 0, left: 0, right: 0, height: 0, gap: 10, inset: 12, blockers: [] as Box[] };
  function fitLabels() {
    const { width, gap, inset, height, blockers } = labelSpace;
    const split = width * position / 100;
    const leftFits = split >= labelSpace.left + gap + inset;
    const rightFits = width - split >= labelSpace.right + gap + inset;
    left.dataset.fits = String(leftFits);
    right.dataset.fits = String(rightFits);

    // Anchor the pair to the actual divider at the top of the viewport.
    // Only visible labels and the occupied toolbar islands can collide.
    // Moving the pair together preserves its common baseline.
    const spans = [
      ...(leftFits ? [{ left: split - gap - labelSpace.left, right: split - gap }] : []),
      ...(rightFits ? [{ left: split + gap, right: split + gap + labelSpace.right }] : []),
    ];
    let top = inset;
    const clearance = 5;
    for (const box of blockers) {
      const overlapsX = spans.some(span =>
        span.right > box.left - clearance && span.left < box.right + clearance);
      if (overlapsX && top < box.bottom + clearance && top + height > box.top - clearance)
        top = Math.ceil(box.bottom + clearance);
    }
    const next = top + "px";
    if (overlay.style.getPropertyValue("--comparison-label-top") !== next)
      overlay.style.setProperty("--comparison-label-top", next);
  }
  function measureLabels() {
    if (overlay.hidden) return;
    const bounds = overlay.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const style = getComputedStyle(overlay);
    const gap = parseFloat(style.getPropertyValue("--comparison-label-gap")) || 10;
    const inset = parseFloat(style.getPropertyValue("--comparison-label-inset")) || 0;
    const sx = overlay.clientWidth / bounds.width, sy = overlay.clientHeight / bounds.height;
    const a = left.getBoundingClientRect(), b = right.getBoundingClientRect();
    const blockers = obstacles().flatMap(node => {
      const rect = node.getBoundingClientRect();
      if (node.hidden || !rect.width || !rect.height || getComputedStyle(node).visibility === "hidden") return [];
      return [{
        left: (rect.left - bounds.left) * sx, right: (rect.right - bounds.left) * sx,
        top: (rect.top - bounds.top) * sy, bottom: (rect.bottom - bounds.top) * sy,
      }];
    }).sort((a, b) => a.top - b.top);
    labelSpace = {
      width: overlay.clientWidth,
      left: a.width * sx,
      right: b.width * sx,
      height: Math.max(a.height, b.height) * sy,
      gap, inset, blockers,
    };
    fitLabels();
  }
  // Cache actual control bounds on layout changes; dragging never measures DOM.
  const labelObserver = new ResizeObserver(measureLabels);
  for (const node of [overlay, left, right, topbar, ...obstacles()])
    if (node) labelObserver.observe(node);
  window.addEventListener("resize", measureLabels, { passive: true, signal: events.signal });
  document.addEventListener("fullscreenchange", measureLabels, options);
  function move(value: number) {
    position = Math.min(100, Math.max(0, value));
    overlay.style.setProperty("--split", position + "%");
    handle.setAttribute("aria-valuenow", String(Math.round(position)));
    handle.setAttribute("aria-valuetext", original + " " + Math.round(position) + "%");
    fitLabels();
    update(position / 100);
  }
  function toggle() {
    overlay.hidden = !overlay.hidden;
    button.setAttribute("aria-pressed", String(!overlay.hidden));
    if (overlay.hidden) { cancelDrag(); update(null); }
    else { measureLabels(); move(position); }
  }
  button.addEventListener("click", toggle, options);
  function scrub(event: PointerEvent) {
    const box = overlay.getBoundingClientRect();
    if (box.width) move((event.clientX - box.left) / box.width * 100);
  }
  let dragging: { id: number; target: HTMLElement } | undefined;
  let clickStart: PointerEvent | undefined;
  function startDrag(event: PointerEvent, target: HTMLElement = handle) {
    if (overlay.hidden || !event.isPrimary || event.button !== 0 || dragging !== undefined) return;
    event.preventDefault();
    if (event.pointerType !== "touch") handle.focus({ preventScroll: true });
    target.setPointerCapture(event.pointerId);
    dragging = { id: event.pointerId, target };
    scrub(event);
  }
  // Scrub the image on contact. In an orbitable scene, wait for a single
  // tap or click so camera drags and two-finger gestures keep their meaning.
  const capture = { ...options, capture: true };
  stage.addEventListener("pointerdown", event => {
    clickStart = undefined;
    if (overlay.hidden || !event.isPrimary || (event.pointerType !== "mouse" && event.pointerType !== "touch") ||
        event.button !== 0 || event.buttons !== 1 ||
        event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
        !(event.target instanceof HTMLCanvasElement) || event.target.parentElement !== stage) return;
    if (imageReference) startDrag(event, event.target);
    else clickStart = event;
  }, capture);
  function isClick(event: PointerEvent) {
    return clickStart?.pointerId === event.pointerId &&
      Math.hypot(event.clientX-clickStart.clientX, event.clientY-clickStart.clientY) <= (event.pointerType === "touch" ? 8 : 4);
  }
  stage.addEventListener("pointermove", event => {
    if (dragging?.id === event.pointerId) scrub(event);
    if (clickStart && !isClick(event)) clickStart = undefined;
  }, capture);
  stage.addEventListener("pointerup", event => {
    if (!overlay.hidden && isClick(event)) scrub(event);
    clickStart = undefined;
  }, capture);
  function cancelDrag() {
    clickStart = undefined;
    if (dragging?.target.hasPointerCapture(dragging.id)) dragging.target.releasePointerCapture(dragging.id);
    dragging = undefined;
  }
  stage.addEventListener("pointercancel", cancelDrag, capture);
  stage.addEventListener("lostpointercapture", event => {
    if (event.pointerId === dragging?.id) dragging = undefined;
  }, capture);
  window.addEventListener("blur", cancelDrag, options);
  handle.addEventListener("pointerdown", startDrag, options);
  divider.addEventListener("pointerdown", startDrag, options);
  handle.addEventListener("keydown", event => {
    const step = event.shiftKey ? 10 : 1;
    const actions: Record<string, number> = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageUp: 10, PageDown: -10, Home: -100, End: 100 };
    if (event.key === "Escape") {
      event.preventDefault(); event.stopPropagation();
      toggle(); button.focus(); return;
    }
    if (!(event.key in actions)) return;
    event.preventDefault(); event.stopPropagation();
    move(Math.round(position) + actions[event.key]);
  }, options);
  // Explicit links override the viewer's opening composition.
  const compare = query.has("compare") ? query.get("compare") !== "0" : compareByDefault;
  if (compare && query.get("capture") !== "1") toggle();
  return {
    dispose() { cancelDrag(); events.abort(); labelObserver.disconnect(); button.remove(); overlay.remove(); },
    write: shareSplit ? (params: URLSearchParams) => {
      params.set("compare", overlay.hidden ? "0" : "1");
      if (position === initialPosition) params.delete("compareAt");
      else params.set("compareAt", String(Number(position.toFixed(4))));
    } : undefined,
  };
}
