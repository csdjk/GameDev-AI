const storageKey = "gamedev.preview.performance-position.v1";
type Position = { x: number; y: number };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
function loadPosition(): Position {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (value && Number.isFinite(value.x) && Number.isFinite(value.y)) {
      return { x: clamp(value.x, 0, 1), y: clamp(value.y, 0, 1) };
    }
  } catch { /* Storage may be unavailable in an embedded preview. */ }
  return { x: 0, y: 0 };
}

export function mountPerformanceDrag(surface: HTMLElement, panel: HTMLElement, label: string) {
  const heading = panel.querySelector<HTMLElement>(".perf-heading")!;
  const topbar = surface.querySelector<HTMLElement>(".preview-topbar");
  const events = new AbortController(), opts = { signal: events.signal };
  let position = loadPosition();
  let active: { id: number; x: number; y: number; left: number; top: number } | undefined;
  heading.title = label;
  heading.setAttribute("aria-label", label);

  function bounds() {
    const style = getComputedStyle(surface);
    const edge = parseFloat(style.getPropertyValue("--preview-edge")) || 12;
    const minX = edge;
    const minY = Math.max(edge, topbar ? topbar.offsetTop + topbar.offsetHeight + 8 : edge + 44);
    return {
      minX, minY,
      maxX: Math.max(minX, surface.clientWidth - panel.offsetWidth - edge),
      maxY: Math.max(minY, surface.clientHeight - panel.offsetHeight - edge - 46),
    };
  }
  function restore() {
    if (panel.hidden) return;
    const b = bounds();
    panel.style.left = b.minX + position.x * (b.maxX - b.minX) + "px";
    panel.style.top = b.minY + position.y * (b.maxY - b.minY) + "px";
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(position)); } catch { /* optional preference */ }
  }
  function move(left: number, top: number) {
    const b = bounds();
    if (b.maxX > b.minX) position.x = clamp((left - b.minX) / (b.maxX - b.minX), 0, 1);
    if (b.maxY > b.minY) position.y = clamp((top - b.minY) / (b.maxY - b.minY), 0, 1);
    restore();
  }
  function end() {
    if (!active) return;
    const id = active.id; active = undefined;
    delete panel.dataset.dragging;
    if (heading.hasPointerCapture(id)) heading.releasePointerCapture(id);
    save();
  }
  heading.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest("button") || active) return;
    e.preventDefault(); e.stopPropagation();
    const rect = surface.getBoundingClientRect();
    const scaleX = surface.offsetWidth / (rect.width || 1);
    const scaleY = surface.offsetHeight / (rect.height || 1);
    active = { id: e.pointerId, x: e.clientX * scaleX, y: e.clientY * scaleY, left: panel.offsetLeft, top: panel.offsetTop };
    heading.setPointerCapture(e.pointerId);
    panel.dataset.dragging = "true";
  }, opts);
  heading.addEventListener("pointermove", e => {
    if (active?.id !== e.pointerId) return;
    e.preventDefault(); e.stopPropagation();
    const rect = surface.getBoundingClientRect();
    move(active.left + e.clientX * surface.offsetWidth / (rect.width || 1) - active.x,
         active.top + e.clientY * surface.offsetHeight / (rect.height || 1) - active.y);
  }, opts);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    heading.addEventListener(type, e => { if (active?.id === e.pointerId) { e.stopPropagation(); end(); } }, opts);
  }
  heading.addEventListener("keydown", e => {
    if (e.target !== heading) return;
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!direction) return;
    e.preventDefault(); e.stopPropagation();
    const step = e.shiftKey ? 32 : 8;
    move(panel.offsetLeft + direction[0] * step, panel.offsetTop + direction[1] * step); save();
  }, opts);
  // The panel is an overlay, never a scene-control input surface.
  for (const type of ["pointerdown", "pointermove", "pointerup", "click", "dblclick", "wheel"] as const) {
    panel.addEventListener(type, e => e.stopPropagation(), opts);
  }
  const observer = new ResizeObserver(restore);
  observer.observe(surface); observer.observe(panel);
  if (topbar) observer.observe(topbar);
  return { restore, end, dispose() { end(); observer.disconnect(); events.abort(); } };
}
