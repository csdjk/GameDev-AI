function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

/** Keep the original stage controls and their event targets when arranging the workbench. */
export function mountInkWorkbench() {
  const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const main = document.querySelector("main")!;
  const stage = byId("stage");
  const title = stage.querySelector("h1")!;
  const resources = document.querySelector<HTMLElement>(".ink-resources")!;
  const settings = stage.querySelector("aside")!;
  const tune = byId<HTMLButtonElement>("tune");
  const guide = element("button", "ink-tab");
  const tabs = element("div", "ink-tabs gd-tab-rail");
  const intro = element("div", "ink-heading");
  const preview = element("div", "ink-preview-panel gd-glass gd-rim");
  const viewport = stage.querySelector<HTMLElement>(".viewport") || element("div", "viewport");
  const playback = stage.querySelector<HTMLElement>(".controls") || element("div", "controls");
  const inspector = element("div", "ink-inspector gd-glass gd-rim");
  const footer = element("div", "ink-inspector-footer");
  const presetsTitle = element("h2", "ink-section-heading");
  const subtitle = element("p", "ink-category");

  document.body.classList.add("ink-page");
  main.className = "ink-shell";
  main.id = "main-content";
  main.tabIndex = -1;
  subtitle.dataset.t = "Visual effects / Three.js|视觉特效 / Three.js";
  intro.append(byId("ink-back"), subtitle, title);
  main.prepend(intro);
  stage.prepend(preview);
  viewport.append(stage.querySelector("canvas")!, stage.querySelector(".view-actions")!, byId("error"));
  playback.prepend(byId("bar"));
  const timeline = byId("timeline");
  if (timeline) playback.prepend(timeline);
  playback.append(stage.querySelector(".caption")!);
  preview.append(viewport, playback);

  presetsTitle.dataset.t = "Brush presets|笔触预设";
  settings.prepend(presetsTitle, byId("presets"));
  const paramsHeading = element("h2", "ink-section-heading");
  paramsHeading.dataset.t = "Brush parameters|笔触参数";
  byId("fields").before(paramsHeading);
  const sceneSettings = element("div", "ink-scene-settings");
  sceneSettings.id = "scene-settings";
  settings.prepend(sceneSettings);
  settings.id = "ink-material-controls";
  resources.id = "ink-guide";
  tune.dataset.t = "Parameters|效果参数";
  tune.classList.add("ink-tab");
  guide.id = "ink-guide-tab";
  guide.type = "button";
  guide.dataset.t = "Prompt & resources|提示词与资源";
  title.id = "ink-title";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-labelledby", title.id);
  const pair = [[tune, settings], [guide, resources]] as const;
  for (const [tab, panel] of pair) {
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
  }
  tabs.append(tune, guide);
  footer.append(resources.querySelector(".ink-actions")!, byId("ink-status"), byId("ink-manual"));
  inspector.append(tabs, settings, resources, footer);
  stage.replaceChildren(preview, inspector);

  const compact = matchMedia("(max-width: 800px)");
  let selected: HTMLButtonElement = tune;
  function positionActions() {
    const focused = document.activeElement;
    if (compact.matches) tabs.after(footer);
    else inspector.append(footer);
    if (focused instanceof HTMLElement && footer.contains(focused)) focused.focus({ preventScroll: true });
  }
  positionActions();
  function select(tab: HTMLButtonElement) {
    selected = tab;
    for (const [button, panel] of pair) {
      const active = button === tab;
      panel.hidden = !active;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    }
    tune.setAttribute("aria-expanded", String(!settings.hidden));
    if (tab === guide) resources.dispatchEvent(new Event("panelopen"));
  }
  function bindTabs() {
    tune.onclick = () => select(tune);
    guide.onclick = () => select(guide);
    select(selected);
  }
  tabs.onkeydown = event => {
    const target = event.key === "Home" ? tune : event.key === "End" ? guide :
      ["ArrowLeft", "ArrowRight"].includes(event.key) ? (selected === tune ? guide : tune) : null;
    if (target && !target.disabled) {
      event.preventDefault();
      select(target);
      target.focus();
    }
  };
  bindTabs();
  compact.addEventListener("change", positionActions);
  new MutationObserver(() => {
    if (!document.body.classList.contains("clean")) select(selected);
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  function ready() {
    bindTabs();
    const outputs = new Map<HTMLInputElement, HTMLOutputElement>();
    for (const input of settings.querySelectorAll<HTMLInputElement>("#fields input")) {
      const row = input.closest("label")!;
      if (row.querySelector("output")) continue;
      const output = document.createElement("output");
      output.htmlFor.add(input.id);
      // The adjacent value is visual feedback; native range/color controls already expose it.
      output.setAttribute("aria-hidden", "true");
      row.append(output);
      outputs.set(input, output);
    }
    const syncValues = () => {
      for (const [field, output] of outputs) if (output.value !== field.value) output.value = field.value;
    };
    settings.addEventListener("input", event => {
      if (!(event.target instanceof HTMLInputElement)) return;
      const output = outputs.get(event.target);
      if (output) output.value = event.target.value;
    });
    byId("presets").addEventListener("click", syncValues);
    syncValues();
  }
  function unavailable() {
    tune.disabled = true;
    select(guide);
  }
  return { ready, unavailable };
}
