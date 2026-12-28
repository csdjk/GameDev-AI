// The top-bar popups share one owner per live viewport. State belongs
// to the popup itself; switching only dismisses its UI (not render settings).
type Owner = { dismiss(): void };
const active = new WeakMap<HTMLElement, Owner>();

export function onPreviewHover(trigger: HTMLButtonElement, show: () => void, signal?: AbortSignal) {
  // Closing an overlapping reader with Escape can fire pointerenter under a
  // stationary cursor. Only a real mouse move should reopen a preview.
  let entered = false;
  trigger.addEventListener("pointerleave", () => { entered = false; }, { signal });
  trigger.addEventListener("pointermove", event => {
    if (entered || event.pointerType !== "mouse") return;
    entered = true;
    if (!event.buttons && !trigger.disabled && trigger.getAttribute("aria-expanded") !== "true") show();
  }, { signal });
}

export function createPreviewPopup(surface: HTMLElement | null | undefined, dismiss: () => void) {
  const owner: Owner = { dismiss };
  let transient: AbortController | undefined;
  function pin() {
    if (!transient) return false;
    transient.abort();
    transient = undefined;
    return true;
  }
  return {
    pin,
    // Only a hover preview expires. Allow travel across the gap, including
    // to a floating performance panel previously dragged away from its icon.
    preview(trigger: HTMLElement, panel: HTMLElement) {
      pin();
      transient = new AbortController();
      const { signal } = transient;
      let timer = 0;
      const stay = () => clearTimeout(timer);
      function leave() {
        stay();
        timer = window.setTimeout(dismiss, 420);
      }
      for (const node of [trigger, panel]) {
        node.addEventListener("pointerenter", stay, { signal });
        node.addEventListener("pointerleave", leave, { signal });
      }
      panel.addEventListener("pointerdown", pin, { signal, capture: true });
      panel.addEventListener("focusin", pin, { signal });
      window.addEventListener("blur", leave, { signal });
      document.addEventListener("keydown", e => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }, { signal, capture: true });
      signal.addEventListener("abort", stay, { once: true });
    },
    get blocked() {
      const previous = surface && active.get(surface);
      return !!previous && previous !== owner;
    },
    activate() {
      if (!surface) return;
      const previous = active.get(surface);
      if (previous === owner) return;
      // Transfer ownership first: closing the previous popup must not
      // clear the newly active owner or steal focus from its trigger.
      active.set(surface, owner);
      previous?.dismiss();
    },
    release() {
      pin();
      if (surface && active.get(surface) === owner) active.delete(surface);
    },
  };
}

export function dismissPreviewPopup(surface: HTMLElement) {
  const owner = active.get(surface);
  active.delete(surface);
  owner?.dismiss();
}
