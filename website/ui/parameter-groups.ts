import { localized, translate, htmlLanguage, type Locale } from "../language";
import { parameterLanguage, parameterLanguageSwitch } from "./parameter-language";
import { icon, setIconAction } from "./action-icons";
import { animateArrival } from "./motion";
import "./parameter-groups.css";

type Scope = "effect" | "scene";
const groupObservers = new WeakMap<HTMLElement, () => void>();

export function mountParameterGroups(
  host: HTMLElement,
  effect: HTMLElement,
  scene: HTMLElement,
  site: Locale,
  onLanguageChange?: (lang: Locale) => void,
) {
  const panels = { effect, scene };
  effect.dataset.parameterScope = "effect"; scene.dataset.parameterScope = "scene";
  const inspector = host.closest<HTMLElement>(".preview-inspector");
  const split = !!inspector;
  const requestedScope = (): Scope => inspector?.dataset.inspectorScope === "scene" ? "scene" : "effect";
  let lang = parameterLanguage(site);
  const labels = { effect: { en: "Effect parameters", zh: "效果参数" }, scene: { en: "Preview scene", zh: "预览场景" } };
  const scopes: Scope[] = ["effect", "scene"];
  const rail = document.createElement("div");
  rail.className = "parameter-scope-tabs";
  rail.setAttribute("role", "tablist");
  rail.setAttribute("aria-label", translate("Parameter categories", "参数分类", lang));
  const heading = document.createElement("h3");
  heading.id = effect.id + "-scope-title";
  heading.className = "parameter-scope-title";
  const buttons = scopes.map(scope => {
    const button = document.createElement("button");
    button.type = "button";
    button.id = panels[scope].id + "-tab";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", panels[scope].id);
    button.textContent = localized(labels[scope], lang);
    rail.append(button);
    return button;
  });
  host.classList.add("parameter-scopes");
  const languageSwitch = parameterLanguageSwitch(site, next => {
    lang = next;
    localize();
    onLanguageChange?.(next);
  });
  function localize() {
    rail.lang = heading.lang = effect.lang = scene.lang = htmlLanguage(lang);
    rail.ariaLabel = translate("Parameter categories", "参数分类", lang);
    buttons.forEach((button, i) => { button.textContent = localized(labels[scopes[i]], lang); });
    heading.textContent = localized(labels[active], lang);
    updateToggle();
  }
  // The page language can change in place while history still owns its reset button.
  const tools = host.querySelector<HTMLElement>(".parameter-scope-tools") ?? document.createElement("div");
  tools.className = "parameter-scope-tools";
  tools.querySelector(".parameter-language-control")?.remove();
  const languageControl = document.createElement("span");
  languageControl.className = "parameter-language-control";
  languageControl.append(icon("language"), languageSwitch);
  tools.querySelector(".parameter-modules-toggle")?.remove();
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "parameter-modules-toggle";
  tools.prepend(languageControl, toggle);
  host.replaceChildren(rail, heading, tools);
  let active: Scope = requestedScope();
  const scroll = { effect: 0, scene: 0 };
  // One command per tab, including groups mounted later by the studio and editing tools.
  function visibleGroups() {
    const panel = panels[active];
    return [...panel.querySelectorAll<HTMLDetailsElement>(".parameter-module")].filter(module => {
      const hidden = module.closest("[hidden]");
      return !hidden || !panel.contains(hidden);
    });
  }
  function updateToggle() {
    const groups = visibleGroups();
    toggle.hidden = groups.length < 2;
    if (toggle.hidden) return;
    const expanded = groups.every(module => module.open);
    const label = expanded ? translate("Collapse groups", "收起分组", lang) : translate("Expand all", "全部展开", lang);
    toggle.setAttribute("aria-controls", panels[active].id);
    toggle.setAttribute("aria-expanded", String(expanded));
    if (toggle.title !== label) setIconAction(toggle, expanded ? "collapse-groups" : "expand-groups", label);
  }
  toggle.onclick = () => {
    const groups = visibleGroups();
    const expand = !groups.every(module => module.open);
    for (const group of groups) group.open = expand;
    updateToggle();
  };
  groupObservers.get(host)?.();
  const observer = new MutationObserver(records => {
    if (records.some(record => panels[active].contains(record.target) &&
        (record.type === "attributes" || [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element))))
      updateToggle();
  });
  for (const panel of [effect, scene])
    observer.observe(panel, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "hidden"] });
  function onScope(event: Event) {
    const { scope, offset } = (event as CustomEvent<{scope: Scope; offset?: number}>).detail;
    navigate(scope, offset);
  }
  host.addEventListener("previewparameterscope", onScope);
  const cleanup = () => { observer.disconnect(); host.removeEventListener("previewparameterscope", onScope); };
  groupObservers.set(host, cleanup);

  function select(scope: Scope) {
    active = scope;
    scopes.forEach((name, i) => {
      const selected = name === scope;
      buttons[i].setAttribute("aria-selected", String(selected));
      buttons[i].tabIndex = selected ? 0 : -1;
      panels[name].hidden = !selected;
    });
    heading.textContent = localized(labels[active], lang);
    updateToggle();
  }
  function navigate(scope: Scope, offset?: number) {
    if (scope === active) return;
    const body = host.closest<HTMLElement>(".inspector-scroll");
    if (body) scroll[active] = offset ?? body.scrollTop;
    select(scope);
    if (body) body.scrollTop = scroll[scope];
    animateArrival(panels[scope], "x", scope === "scene" ? 7 : -7);
  }
  buttons.forEach((button, i) => {
    button.onclick = () => {
      if (split && inspector?.closest(".preview-workspace"))
        inspector.dispatchEvent(new CustomEvent("previewinspectoropen", { detail: {scope:scopes[i]} }));
      else navigate(scopes[i]);
    };
    button.onkeydown = event => {
      let next: number;
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowRight": next = 1 - i; break;
        case "Home": next = 0; break;
        case "End": next = 1; break;
        default: return;
      }
      event.preventDefault();
      navigate(scopes[next]);
      buttons[next].focus({ preventScroll: true });
    };
  });
  function update(hasEffect: boolean, hasScene: boolean, preferred = active) {
    const both = hasEffect && hasScene;
    host.hidden = !hasEffect && !hasScene;
    rail.hidden = split || !both;
    heading.hidden = !split && both;
    select(split ? requestedScope() : hasEffect && hasScene ? preferred : hasScene ? "scene" : "effect");
    heading.textContent = localized(labels[active], lang);
    for (const [i, scope] of scopes.entries()) {
      const panel = panels[scope];
      panel.setAttribute("role", both && !split ? "tabpanel" : "region");
      panel.setAttribute("aria-labelledby", both && !split ? buttons[i].id : heading.id);
    }
    if (host.hidden) {
      effect.hidden = scene.hidden = true;
      scroll.effect = scroll.scene = 0;
    }
  }
  localize();
  update(false, false);
  return { update, get active() { return active; }, dispose() { cleanup(); if (groupObservers.get(host) === cleanup) groupObservers.delete(host); } };
}
