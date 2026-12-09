import { localLanguage, type Language } from "../language";
import { mountParameterGroups } from "../ui/parameter-groups";
import { bindNumberEntry } from "../ui/number-entry";
import { bindHexEntry } from "../ui/hex-entry";
import { showDetailTags } from "../catalog/detail-tags";
import { savedCard } from "../catalog/card-overrides";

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
  const card = savedCard("skills:ink-slash");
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
  const englishName = element("p", "effect-english-name");
  englishName.lang = "en";
  englishName.textContent = card?.title?.en ?? title.dataset.t!.split("|")[0];
  const summary = element("p", "ink-summary");
  const tagList = element("nav", "detail-tags");

  document.body.classList.add("ink-page");
  main.className = "ink-shell";
  main.id = "main-content";
  main.tabIndex = -1;
  intro.append(byId("ink-back"), title, englishName, tagList);
  if (card?.summary) intro.append(summary);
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
  const scopeHost = element("div", "ink-parameter-groups");
  const effectScope = element("div", "ink-effect-scope");
  effectScope.id = "ink-effect-parameters";
  const sceneScope = element("div", "ink-preview-scope");
  sceneScope.id = "ink-preview-parameters";
  effectScope.append(...Array.from(settings.childNodes));
  const advanced = effectScope.querySelector<HTMLElement>("#advanced");
  if (advanced) {
    const fold = advanced.closest("details");
    sceneScope.append(advanced);
    fold?.remove();
  }
  sceneScope.append(sceneSettings);
  settings.append(scopeHost, effectScope, sceneScope);
  let scopeLanguage = localLanguage();
  let groups = mountParameterGroups(scopeHost, effectScope, sceneScope, scopeLanguage);
  function updateGroups(lang: Language) {
    if (card?.title) title.textContent = card.title[lang];
    englishName.hidden = lang !== "zh" || englishName.textContent === title.textContent;
    document.title = title.textContent + " · GameDev-AI";
    if (card?.summary) summary.textContent = card.summary[lang];
    if (tagList.lang !== lang) {
      tagList.lang = lang;
      showDetailTags(tagList, { collection: "skills", kind: "skill", slug: "ink-slash", category: "vfx", path: "", group: "" }, lang, card);
    }
    const previous = groups.active;
    if (lang !== scopeLanguage) {
      scopeLanguage = lang;
      groups = mountParameterGroups(scopeHost, effectScope, sceneScope, lang);
    }
    groups.update(true, Boolean(advanced?.childElementCount || sceneSettings.childElementCount), previous);
  }
  settings.id = "ink-material-controls";
  resources.id = "ink-guide";
  tune.dataset.t = "Parameters|参数";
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
    const syncValues: (() => void)[] = [];
    for (const input of settings.querySelectorAll<HTMLInputElement>("#fields input[id], #advanced input[id]")) {
      const label = input.closest("label")!;
      const row = element("div", "ink-parameter");
      const caption = element("div", "parameter-caption");
      label.replaceWith(row);
      label.htmlFor = input.id;
      label.id = "ink-label-" + input.id;
      const output = label.querySelector("output");
      if (output) output.hidden = true;
      const editor = document.createElement("input");
      editor.setAttribute("aria-labelledby", label.id);
      if (input.type === "color") editor.className = "ink-hex";
      function apply(value: number | string) {
        input.value = String(value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      caption.append(label);
      row.append(caption);
      if (input.type === "color") caption.append(input);
      else row.append(input);
      caption.append(editor);
      const refresh = input.type === "color" ? bindHexEntry(editor, () => input.value, apply)
        : bindNumberEntry(editor, { min: Number(input.min), max: Number(input.max), step: Number(input.step) },
            () => input.valueAsNumber, apply, true);
      input.addEventListener("input", refresh);
      syncValues.push(refresh);
    }
    byId("presets").addEventListener("click", () => syncValues.forEach(refresh => refresh()));
    updateGroups(scopeLanguage);
  }
  function unavailable() {
    tune.disabled = true;
    select(guide);
  }
  return { ready, unavailable, updateGroups };
}
