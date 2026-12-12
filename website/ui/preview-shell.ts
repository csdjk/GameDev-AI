import { mountPreviewWorkspace } from "./preview-workspace";
import { mountPreviewHud } from "./preview-hud";
import type { Locale } from "../language";

type ShellOptions = {
  lang: Locale;
  inspector: HTMLElement;
  delivery: HTMLElement;
  guide: HTMLElement;
  hud: HTMLElement[];
};
export function mountPreviewShell(surface: HTMLElement, options: ShellOptions) {
  const workspace = mountPreviewWorkspace(surface, options);
  const hud = mountPreviewHud(surface, ...options.hud);
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    hud.dispose();
    workspace.dispose();
    window.removeEventListener("pagehide", pagehide);
  }
  function pagehide(event: PageTransitionEvent) { if (!event.persisted) dispose(); }
  window.addEventListener("pagehide", pagehide);
  surface.dataset.previewShell = "studio";
  return {
    ...workspace,
    get isOpen() { return workspace.isOpen; },
    reset() { workspace.close(false); hud.reset(); },
    dispose,
  };
}
