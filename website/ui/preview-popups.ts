// The four top-bar popups share one owner per live viewport. State belongs
// to the popup itself; switching only dismisses its UI (not render settings).
type Owner = { dismiss(): void };
const active = new WeakMap<HTMLElement, Owner>();

export function createPreviewPopup(surface: HTMLElement | null | undefined, dismiss: () => void) {
  const owner: Owner = { dismiss };
  return {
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
      if (surface && active.get(surface) === owner) active.delete(surface);
    },
  };
}

export function dismissPreviewPopup(surface: HTMLElement) {
  const owner = active.get(surface);
  active.delete(surface);
  owner?.dismiss();
}
