import { createPreviewPopup } from "./preview-popups";

/** Same choices and keyboard focus on both layouts. Collapse only the
 * container on phones so the preview does not move when the picker opens. */
export function mountPreviewPicker(
  host: HTMLElement, grid: HTMLElement, current: () => HTMLButtonElement | undefined, signal: AbortSignal,
) {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "preview-picker-toggle";
  const chevron = document.createElementNS("http://www.w3.org/2000/svg","svg");
  chevron.setAttribute("viewBox","0 0 12 12");
  chevron.setAttribute("aria-hidden","true");
  chevron.innerHTML = '<path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
  host.prepend(toggle);
  grid.classList.add("preview-picker-grid");
  const popup = createPreviewPopup(host.closest(".preview-workspace"), () => setOpen(false));
  const compact = matchMedia("(max-width: 800px)");
  let opened = false;
  function setOpen(next: boolean, focus = false) {
    opened = next && compact.matches;
    if (opened) popup.activate(); else popup.release();
    toggle.hidden = !compact.matches;
    toggle.setAttribute("aria-expanded", String(opened));
    grid.hidden = compact.matches && !opened;
    if (focus) (opened ? current() : toggle)?.focus({ preventScroll: true });
  }
  toggle.addEventListener("click", () => setOpen(!opened, true), { signal });
  grid.addEventListener("click", event => {
    if (opened && (event.target as Element).closest("button")) setOpen(false, true);
  }, { signal });
  host.addEventListener("keydown", event => {
    if (!opened || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false, true);
  }, { signal });
  compact.addEventListener("change", () => {
    const inside = host.contains(document.activeElement);
    setOpen(false);
    if (inside) (compact.matches ? toggle : current())?.focus({ preventScroll: true });
  }, { signal });
  function outside(event: Event) {
    if (opened && !host.contains(event.target as Node)) setOpen(false);
  }
  for (const type of ["pointerdown", "focusin"])
    document.addEventListener(type, outside, { capture: true, signal });
  signal.addEventListener("abort", () => { popup.release(); toggle.remove(); }, { once: true });
  setOpen(false);
  return function reflect() {
    const selected = current();
    const icon = selected?.firstElementChild;
    if (!selected || !icon) return;
    toggle.title = grid.getAttribute("aria-label") + " · " + selected.title;
    toggle.setAttribute("aria-label", toggle.title);
    toggle.replaceChildren(icon.cloneNode(true), chevron);
  };
}
