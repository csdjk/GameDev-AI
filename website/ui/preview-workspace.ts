import { translate, type Locale } from "../language";
import { setIconAction } from "./action-icons";
import { createPreviewPopup, dismissPreviewPopup, onPreviewHover } from "./preview-popups";
import { mountQuinnStyle } from "./quinn-style";
import "./preview-workspace.css";
import "./inspector-controls.css";

type InspectorScope = "effect" | "scene";

type WorkspaceOptions = {
  lang: Locale;
  inspector: HTMLElement;
  delivery: HTMLElement;
  guide: HTMLElement;
};

/** One live viewport owns its controls, including when moved into fullscreen. */
export function mountPreviewWorkspace(surface: HTMLElement, options: WorkspaceOptions) {
  const { inspector, delivery, guide, lang } = options;
  const events = new AbortController();
  const signal = events.signal;
  const workbench = surface.closest<HTMLElement>(".workbench, .workspace, .preview-workbench");
  workbench?.classList.add("preview-workbench");
  surface.classList.add("preview-workspace");
  inspector.classList.add("preview-floating-inspector");
  inspector.id ||= "preview-inspector";
  inspector.tabIndex = -1;
  delivery.classList.add("preview-delivery", "preview-hud-layer");

  const topbar = document.createElement("div");
  topbar.className = "preview-topbar";
  const models = document.createElement("div");
  models.className = "preview-model-tools";
  models.hidden = true;
  const utilities = document.createElement("div");
  utilities.className = "preview-utilities";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "preview-panel-toggle";
  toggle.setAttribute("aria-controls", inspector.id);
  setIconAction(toggle, "settings", translate("Effect parameters", "效果参数", lang));
  const sceneToggle = document.createElement("button");
  sceneToggle.type = "button"; sceneToggle.className = "preview-scene-toggle";
  sceneToggle.setAttribute("aria-controls", inspector.id);
  setIconAction(sceneToggle, "scene", translate("Scene settings", "场景设置", lang));
  utilities.append(guide, toggle, sceneToggle);
  topbar.append(models, utilities);
  if (new URLSearchParams(location.search).get("capture") !== "1") mountQuinnStyle(utilities, lang, signal);

  const close = document.createElement("button");
  close.type = "button";
  close.className = "preview-panel-close";
  setIconAction(close, "close", translate("Close", "关闭", lang));
  const headingRow = inspector.querySelector<HTMLElement>(".inspector-heading-row") ?? inspector;
  const sceneHeading = document.createElement("strong");
  sceneHeading.className = "preview-scene-heading";
  sceneHeading.textContent = translate("Scene settings", "场景设置", lang);
  sceneHeading.hidden = true;
  headingRow.append(sceneHeading, close);
  surface.append(topbar, inspector, delivery);

  // Observe mouse movement without laying a hit target over the live canvas.
  const finePointer = matchMedia("(any-hover: hover) and (any-pointer: fine)");
  const observe = { capture: true, passive: true, signal };
  let opened = false, automatic = false, blocked = false;
  let scope: InspectorScope = "effect";
  let effectTab: HTMLButtonElement | undefined;
  const tabs = [...headingRow.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const tabRail = headingRow.querySelector<HTMLElement>('[role="tablist"]');
  const railWasHidden = tabRail?.hidden ?? false;
  const parameterTab = tabs.find(tab => {
    const pane = document.getElementById(tab.getAttribute("aria-controls") ?? "");
    return !!pane?.querySelector("#parameter-categories,#ink-parameter-categories,.parameter-scopes");
  });
  function setScope(next: InspectorScope) {
    // Switching the heading can shrink the scroll range before the old panel is hidden.
    const groups = inspector.querySelector<HTMLElement>(".parameter-scopes");
    const scroller = groups?.closest<HTMLElement>(".inspector-scroll");
    const offset = scope !== next && scroller?.clientHeight ? scroller.scrollTop : undefined;
    if (scope !== next) {
      if (next === "scene") {
        effectTab = tabs.find(tab => tab.getAttribute("aria-selected") === "true");
        parameterTab?.click();
      } else if (effectTab && !effectTab.disabled && !effectTab.hidden) effectTab.click();
    }
    scope = next;
    inspector.dataset.inspectorScope = next;
    surface.dataset.inspectorScope = next;
    inspector.setAttribute("aria-label", next === "scene" ? translate("Scene settings", "场景设置", lang) :
      translate("Effect settings and resources", "效果参数与资料", lang));
    if (tabRail) tabRail.hidden = next === "scene" || railWasHidden;
    sceneHeading.hidden = next !== "scene";
    // Keep the original parameter DOM and event targets; only the selected
    // content view is visible, including its own reset and scroll state.
    groups?.dispatchEvent(new CustomEvent("previewparameterscope", {detail: {scope: next, offset}}));
  }
  let overPanel = false, pressed: number | undefined;
  let reveal = 0, dismiss = 0;
  let frame = 0;
  let disposed = false;
  const popup = createPreviewPopup(surface, () => setOpen(false, false));

  function cancelReveal() {
    clearTimeout(reveal);
    reveal = 0;
  }
  function stayOpen() {
    clearTimeout(dismiss);
    dismiss = 0;
  }
  function setOpen(next: boolean, focus: boolean, hover = false, view: InspectorScope = scope) {
    cancelReveal();
    if (disposed) return;
    if (next) { popup.activate(); setScope(view); }
    else popup.release();
    stayOpen();
    blocked = !next && opened && overPanel;
    automatic = next && hover;
    opened = next;
    overPanel = hover;
    pressed = undefined;
    surface.dataset.inspectorOpen = String(next);
    toggle.setAttribute("aria-expanded", String(next && scope === "effect"));
    sceneToggle.setAttribute("aria-expanded", String(next && scope === "scene"));
    inspector.hidden = !next;
    inspector.inert = !next;
    inspector.setAttribute("aria-hidden", String(!next));
    surface.dataset.scenePanelOpen = String(next && scope === "scene");
    surface.dispatchEvent(new CustomEvent("previewpanelchange", {detail:{open: next, scope}}));
    if (focus) {
      if (next) {
        const target = inspector.querySelector<HTMLElement>(
          '.inspector-heading-row [role="tab"][aria-selected="true"]:not([hidden])',
        );
        (scope === "scene" ? close : target ?? close).focus({ preventScroll: true });
      } else (scope === "scene" ? sceneToggle : toggle).focus({ preventScroll: true });
    }
  }
  setScope("effect");
  setOpen(false, false);
  for (const [button, view] of [[toggle, "effect"], [sceneToggle, "scene"]] as const) {
    onPreviewHover(button, () => setOpen(true, false, true, view), signal);
    button.addEventListener("click", () => setOpen(!opened || automatic || scope !== view, true, false, view), { signal });
  }
  close.addEventListener("click", () => setOpen(false, true), { signal });
  // Explicit opens stay up until dismissed. Hover opens never move keyboard focus.
  inspector.addEventListener("previewinspectoropen", event => {
    const view = (event as CustomEvent).detail?.scope === "scene" ? "scene" : "effect";
    setOpen(true, false, false, view);
    if (view === "effect") parameterTab?.click();
  }, { signal });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented || !opened) return;
    if (document.querySelector(".learning-reader[open]")) return;
    const inWorkspace = event.target instanceof Node && surface.contains(event.target);
    if (!inWorkspace && !automatic) return;
    event.preventDefault();
    setOpen(false, inWorkspace);
  }, { signal });

  function scheduleClose() {
    if (!automatic || overPanel || pressed !== undefined || dismiss) return;
    dismiss = window.setTimeout(() => {
      dismiss = 0;
      if (!automatic || overPanel || pressed !== undefined) return;
      const focus = document.activeElement;
      if (focus && inspector.contains(focus) &&
          focus.matches("input[type=number],input[type=text],input[type=color],select,textarea,:focus-visible")) return;
      setOpen(false, false);
    }, 320);
  }
  function trackPointer(event: PointerEvent) {
    if (!event.isPrimary || event.pointerType !== "mouse" || (opened && !automatic)) return;
    if (popup.blocked) { cancelReveal(); return; }
    if (event.buttons || !finePointer.matches) { cancelReveal(); return; }
    const target = event.target as Element;
    if (automatic && (inspector.contains(target) || toggle.contains(target) || sceneToggle.contains(target))) {
      overPanel = true;
      stayOpen();
      return;
    }
    const rect = surface.getBoundingClientRect();
    const right = rect.right - event.clientX;
    const atEdge = right >= 0 && right <= 32 && event.clientY >= rect.top + 56 &&
      event.clientY <= rect.bottom - 56 && !target.closest("button,.preview-topbar,.preview-hud-layer,.learning-reader,.preview-performance,.preview-debug-menu");
    if (!atEdge) {
      cancelReveal();
      blocked = false;
    }
    if (automatic) {
      // Include the gutter and the gap between the settings button and the drawer.
      overPanel = atEdge || (right <= inspector.offsetWidth + 16 &&
        event.clientY >= rect.top + 42 && event.clientY <= rect.bottom - 48);
      if (overPanel) stayOpen();
      else scheduleClose();
    } else if (atEdge && !blocked && !reveal) {
      reveal = window.setTimeout(() => {
        reveal = 0;
        if (!popup.blocked && toggle.getClientRects().length && surface.matches(":hover")) setOpen(true, false, true, "effect");
      }, 85);
    }
  }
  surface.addEventListener("pointermove", trackPointer, observe);
  surface.addEventListener("pointerleave", event => {
    if (event.pointerType !== "mouse" || event.target !== surface) return;
    cancelReveal();
    overPanel = blocked = false;
    scheduleClose();
  }, observe);
  surface.addEventListener("pointerdown", event => {
    cancelReveal();
    if (!automatic) return;
    overPanel = inspector.contains(event.target as Node);
    if (overPanel) {
      pressed = event.pointerId;
      stayOpen();
    } else scheduleClose();
  }, observe);
  function release(event: PointerEvent) {
    if (pressed !== event.pointerId) return;
    pressed = undefined;
    // Native sliders keep pointer capture even when dragged outside the drawer.
    overPanel = inspector.contains(document.elementFromPoint(event.clientX, event.clientY));
    scheduleClose();
  }
  window.addEventListener("pointerup", release, observe);
  window.addEventListener("pointercancel", release, observe);
  inspector.addEventListener("focusout", scheduleClose, { signal });
  function resetPointer() {
    cancelReveal();
    pressed = undefined;
    overPanel = blocked = false;
    scheduleClose();
  }
  window.addEventListener("blur", resetPointer, { signal });
  window.addEventListener("pagehide", resetPointer, { signal });

  // Inputs retain native selection/scrolling; their gestures never reach viewer handlers.
  for (const layer of [inspector, topbar, delivery]) {
    for (const name of ["pointerdown", "pointermove", "pointerup", "wheel"] as const)
      layer.addEventListener(name, event => event.stopPropagation(), { passive: true, signal });
  }

  const controls = surface.querySelector<HTMLElement>(".stage-bar, .viewer-bar, .controls");
  function dimension(name: string, value: number) {
    const next = Math.ceil(value) + "px";
    if (surface.style.getPropertyValue(name) !== next) surface.style.setProperty(name, next);
  }
  function measure() {
    frame = 0;
    if (disposed || !surface.isConnected || !surface.getClientRects().length) return;
    if (!document.documentElement.hasAttribute("data-preview-embedded") && !document.fullscreenElement?.contains(surface) && !surface.closest("dialog[open]")) {
      // Document position stays stable when scrolling; opening the drawer never changes the canvas.
      const top = surface.getBoundingClientRect().top + window.scrollY;
      const compact = window.innerWidth <= 700;
      const minimum = !compact && window.innerHeight <= 500 ? 260 : 300;
      const available = Math.max(minimum, window.innerHeight - top - 20);
      // Scale with the viewport so large screens and browser zoom retain a useful stage.
      const preferred = compact ? available : Math.max(minimum, window.innerHeight * .8);
      dimension("--preview-available-height", Math.min(available, preferred));
    }
    const barHeight = topbar.getBoundingClientRect().height;
    dimension("--preview-topbar-height", barHeight);
    // When the bars leave too little room, let the inspector use the bottom of the stage.
    const short = surface.clientHeight - barHeight < (window.innerWidth <= 700 ? 400 : 330);
    if (surface.hasAttribute("data-short-preview") !== short) surface.toggleAttribute("data-short-preview", short);
    dimension("--preview-delivery-height", delivery.getBoundingClientRect().height);
    if (controls) dimension("--preview-controls-height", controls.getBoundingClientRect().height);
  }
  function refresh() {
    if (!disposed && !frame) frame = requestAnimationFrame(measure);
  }
  const sizes = new ResizeObserver(refresh);
  for (const node of [surface, topbar, delivery, controls,
    workbench?.parentElement?.querySelector(".effect-heading, .ink-heading"), document.querySelector(".gd-header")])
    if (node) sizes.observe(node);
  window.addEventListener("resize", refresh, { passive: true, signal });
  document.addEventListener("fullscreenchange", refresh, { signal });
  window.addEventListener("pageshow", refresh, { signal });
  void document.fonts.ready.then(refresh);
  refresh();

  function dispose() {
    if (disposed) return;
    dismissPreviewPopup(surface);
    popup.release();
    disposed = true;
    cancelReveal();
    stayOpen();
    events.abort();
    sizes.disconnect();
    cancelAnimationFrame(frame);
  }
  window.addEventListener("pagehide", event => { if (!event.persisted) dispose(); }, { signal });
  return {
    get isOpen() { return opened; },
    open: (focus = true) => setOpen(true, focus, false, "effect"),
    openScene: (focus = true) => setOpen(true, focus, false, "scene"),
    close: (focus = false) => setOpen(false, focus),
    refresh,
    dispose,
  };
}
