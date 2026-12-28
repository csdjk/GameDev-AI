import { bindInspectorTabs, showInspectorTab } from "../ui/inspector-tabs";
import { mountPreviewShell } from "../ui/preview-shell";
import { localLanguage, localized, translate, htmlLanguage, type Locale } from "../language";
import { mountParameterGroups } from "../ui/parameter-groups";
import { groupParameterRows } from "../ui/parameter-modules";
import { parameterLanguage, refreshParameterText } from "../ui/parameter-language";
import { bindNumberEntry } from "../ui/number-entry";
import { bindHexEntry } from "../ui/hex-entry";
import { showEffectActions } from "../ui/effect-actions";
import { detailTags, showDetailTags } from "../catalog/detail-tags";
import { savedCard } from "../catalog/card-overrides";
import { mountLearningReader } from "../ui/learning-note";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

export function mountInkWorkbench() {
  const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const settings = byId("ink-material-controls"), resources = byId("ink-guide");
  const tune = byId<HTMLButtonElement>("tune"), guide = byId<HTMLButtonElement>("ink-guide-tab");
  const title = byId("ink-title"), advanced = byId("advanced"), sceneSettings = byId("scene-settings");
  const scopeHost = byId("ink-parameter-categories");
  const effectScope = byId("ink-effect-parameters"), sceneScope = byId("ink-preview-parameters");
  const inspector = settings.parentElement!;
  const inspectorHead = inspector.querySelector<HTMLElement>(".inspector-heading-row")!;
  const footer = inspector.querySelector<HTMLElement>(".ink-inspector-footer")!;
  const guideHost = inspectorHead.querySelector<HTMLElement>(".learning-note-host")!;
  const viewport = document.querySelector<HTMLElement>("#stage .viewport")!;
  const tagList = document.querySelector<HTMLElement>(".ink-heading .detail-tags")!;
  const englishName = document.querySelector<HTMLElement>(".ink-heading .effect-english-name")!;
  const card = savedCard("skills:ink-slash");
  englishName.textContent = card?.title?.en ?? title.dataset.t!.split("|")[0];
  const surface = viewport.closest<HTMLElement>(".ink-preview-panel")!;
  byId("stage").classList.add("preview-workbench");
  const workspace = mountPreviewShell(surface, {
    lang: localLanguage(), inspector, delivery: footer, guide: guideHost,
    hud: [viewport.querySelector(".controls")!, viewport.querySelector(".view-actions")!, footer],
  });

  let guideLanguage: Locale | undefined;
  function localizeExplanation(lang: Locale) {
    if (card?.title) title.textContent = localized(card.title, lang);
    englishName.hidden = lang === "en" || englishName.textContent === title.textContent;
    viewport.querySelector("canvas")!.setAttribute("aria-label", title.textContent ?? "");
    document.title = title.textContent + " · GameDev-AI";
    if (guideLanguage === lang) return;
    guideLanguage = lang;
    mountLearningReader(guideHost, lang, {
      title: title.textContent ?? "", summary: card?.summary ? localized(card.summary, lang) : undefined, key: "ink-slash",
      kind: card?.category === "tool" ? "tool" : "effect",
      read: async () => (await import("../catalog/native-explanation")).nativeExplanation("ink-slash", lang),
    });
  }
  let scopeLanguage = localLanguage();
  function translateFields(lang: Locale) {
    for (const node of settings.querySelectorAll<HTMLElement>("#ink-effect-parameters [data-t], #advanced [data-t]")) {
      node.lang = htmlLanguage(lang);
      const [en, zh] = node.dataset.t!.split("|");
      node.textContent = translate(en, zh, lang);
    }
  }
  let groups = mountParameterGroups(scopeHost, effectScope, sceneScope, scopeLanguage, translateFields);
  function updateGroups(lang: Locale) {
    if (tagList.lang !== lang) {
      tagList.lang = lang;
      showEffectActions(footer.querySelector(".effect-actions")!, "skills", "ink-slash", lang);
      resources.querySelector("details")!.hidden = byId("ink-copy").hidden;
      const share = byId("ink-share");
      share.title = translate("Copy preview link", "复制预览链接", lang);
      share.setAttribute("aria-label", share.title);
      showDetailTags(tagList, detailTags({ collection: "skills", kind: "skill", slug: "ink-slash", category: "vfx", path: "", group: "" }, card), lang);
    }
    const previous = groups.active;
    if (lang !== scopeLanguage) {
      scopeLanguage = lang;
      refreshParameterText(parameterLanguage(lang), sceneSettings);
      groups = mountParameterGroups(scopeHost, effectScope, sceneScope, lang, translateFields);
    }
    groups.update(true, Boolean(advanced?.childElementCount || sceneSettings.childElementCount), previous);
    translateFields(parameterLanguage(lang));
  }
  const tabs = [tune, guide];
  let selected = tune;
  function select(tab: HTMLButtonElement, focus = false) {
    selected = tab;
    showInspectorTab(tabs, tab, focus);
    tune.setAttribute("aria-expanded", String(!settings.hidden));
    if (tab === guide) resources.dispatchEvent(new Event("panelopen"));
  }
  bindInspectorTabs(tabs, select);
  select(selected);
  new MutationObserver(() => {
    if (document.body.classList.contains("clean")) workspace.close(false);
    else select(selected);
    workspace.refresh();
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  function ready() {
    const syncValues: (() => void)[] = [];
    for (const input of settings.querySelectorAll<HTMLInputElement>("#fields input[id], #advanced input[id]")) {
      const label = input.closest("label")!;
      const isColor = input.type === "color";
      const row = element("div", "ink-parameter " + (isColor ? "ink-color-row" : "parameter-slider-row"));
      label.replaceWith(row);
      label.htmlFor = input.id;
      label.id = "ink-label-" + input.id;
      const output = label.querySelector("output");
      if (output) output.hidden = true;
      const editor = document.createElement("input");
      editor.setAttribute("aria-labelledby", label.id);
      if (isColor) editor.className = "ink-hex";
      function apply(value: number | string) {
        input.value = String(value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (isColor) {
        const colors = element("span", "ink-color-entry");
        colors.append(input, editor);
        row.append(label, colors);
      } else {
        row.append(label, input, editor);
      }
      const refresh = isColor ? bindHexEntry(editor, () => input.value, apply)
        : bindNumberEntry(editor, input, { min: Number(input.min), max: Number(input.max), step: Number(input.step) },
            () => input.valueAsNumber, apply, true);
      input.addEventListener("input", refresh);
      syncValues.push(refresh);
    }
    groupParameterRows(byId("fields"), { prefix: "ink-effect", kind: "effect" });
    groupParameterRows(advanced, { prefix: "ink-preview", kind: "scene" });
    settings.addEventListener("inkparameterschange", () => syncValues.forEach(refresh => refresh()));
    updateGroups(scopeLanguage);
  }
  function unavailable() {
    tune.disabled = true;
    select(guide);
    workspace.open(false);
  }
  return { ready, unavailable, updateGroups, localizeExplanation };
}
