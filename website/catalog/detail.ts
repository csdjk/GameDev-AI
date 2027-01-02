import { fireControls, fireGroup } from "../../skills/instanced-grass/src/field-controls";
import { cardMediaURL } from "./card-media";
import { bladeShots } from "./blade-shots";
import { isWaterForm, waterForms } from "../../skills/water-strike/src/forms";
import { localSource, sourcePath } from "./local-sources";
import { createTextureReplacements } from "../ui/texture-replacements";
import { mountReproduction, replayPrompt, restoreTextures, restoreLocalModel } from "../ui/reproduction";
import { posterURL, resourceHint, preloadPostImage } from "./preview-load";
import { usesNativePostReferenceImage, usesUrpPreviewModel } from "./preview-inputs";
import { defaultUrpPreviewModel } from "./preview-model-policy";
import { localized, translate, sourceLanguage, type Locale } from "../language";
import { bindInspectorTabs, showInspectorTab } from "../ui/inspector-tabs";
import { offerManualCopy, selectForCopy } from "../clipboard";
import { mountPreviewShell } from "../ui/preview-shell";
import { observeQuinnStyle } from "../../skills/instanced-grass/src/quinn-style";
import { setIconAction } from "../ui/action-icons";
import { markPreviewReady } from "../ui/preview-ready";
import { mountImageComparison } from "../ui/image-comparison";
import type { mountMaterialTextures } from "../ui/material-textures";
import {
  base,
  referenceURL,
  terms,
  lang,
  t,
  esc,
  readValues,
  copyText,
} from "./data";
import { makeEffectPrompt, previewSources, skillSourcePaths, surfacePrompt } from "./effect-prompt";
import { mountLearningReader } from "../ui/learning-note";
import { relatedTermStrip } from "./related-terms";
import { showMethodNavigation } from "./film-navigation";
import { detailTags, showDetailTags } from "./detail-tags";
import { categories, urpGroup } from "./effect-tags";
import { detailRoute, supportsNodeSetting } from "../rendering/detail-route";
import { acquireNodeRuntime, acquirePreviewRuntime, releaseIdlePreviewRuntime } from "../ui/preview-runtime";
import { hasEffectPrompt } from "./effect-delivery";
import { recordEffectCopy } from "./heat";
import { showEffectActions } from "../ui/effect-actions";
import { galleryManagerURL, localGalleryEditor } from "../ui/navigation";
import { effectHeading, savedCard } from "./card-overrides";
import { completePreviewSnapshot, preparePreviewDefaults, savedPreviewQuery, mountPreviewDefaultsAdmin } from "./preview-defaults";
import { showCopyFeedback } from "../ui/feedback";
import type { Entry, Values, Control } from "./data";
import type * as Three from "three";
import { tapHintFor } from "../urp/tap-hints";
import { toneControls } from "./tonal-ranges";
import type { UrpEntry } from "../urp/catalog";
import { usesPostReferenceImage } from "../urp/post-input";
import { galleryReturnURL } from "./study-route";
import { mountStudioPanel, studioPromptSuffix, registerPreviewModelControl } from "./studio-panel";
import { groupParameterRows } from "../ui/parameter-modules";
import { mountPreviewAnimationControls, animationPromptSuffix, writePreviewAnimationSnapshot, restorePreviewAnimationSnapshot } from "./preview-animation-controls";
import type { PreviewModelController } from "./preview-model";
import { mountSurfacePresets } from "./surface-presets";
import { mountParameterGroups } from "../ui/parameter-groups";
import { parameterLanguage } from "../ui/parameter-language";
import { bindNumberEntry } from "../ui/number-entry";
import { bindHexEntry } from "../ui/hex-entry";
import { createParameterHistory, mountParameterActions } from "../ui/parameter-history";
import type { WebGLContext as Context, PreviewEffect as Demo } from "../rendering/effect";
import { acquireForPage, releaseAll } from "../rendering/resources";
import { presentationKind, resolveLayout } from "../rendering/layout";
type Module = { createDemo: (ctx: Context) => Demo | Promise<Demo> };
const modules = import.meta.glob<Module>("../../skills/*/src/index.ts");
const attackTracks = import.meta.glob<string>("../../skills/*/assets/{attack,target}.wav", { query: "?url", import: "default" });
const pid = (key: string) => "control-" + key;
function controlMarkup(c: Control, values: Values) {
  const lang = parameterLanguage();
  const key = esc(c.key),
    label = esc(localized(c.label, lang)),
    value = esc(values[c.key]),
    id = esc(pid(c.key));
  if (c.type === "range")
    return `<div class="control-row parameter-slider-row"><label for="${id}" title="${key}">${label}</label><input data-key="${key}" id="${id}" type="range" min="${c.min ?? 0}" max="${c.max ?? 1}" step="${c.step ?? 0.01}" value="${value}"><input class="number-entry" type="number" id="${id}-value" aria-label="${label} ${esc(translate("value", "数值", lang))}"></div>`;
  if (c.type === "select")
    return `<div class="control-row control-select"><label for="${id}" title="${key}">${label}</label><select class="parameter-select" data-key="${key}" id="${id}">${(c.options || []).map((o) => `<option title="${esc(o.value)}" value="${esc(o.value)}" ${String(o.value) === String(values[c.key]) ? "selected" : ""}>${esc(localized(o.label, lang))}</option>`).join("")}</select></div>`;
  if (c.type === "toggle")
    return `<div class="control-row compact"><label for="${id}" title="${key}">${label}</label><input id="${id}" type="checkbox" class="switch" data-key="${key}" ${values[c.key] ? "checked" : ""}></div>`;
  return `<div class="control-row compact"><label for="${id}" title="${key}">${label}</label><span class="catalog-color-entry"><input id="${id}" data-key="${key}" type="color" value="${value}"><input type="text" class="catalog-hex" id="${id}-value" aria-label="${label} HEX" autocomplete="off" spellcheck="false" maxlength="7"></span></div>`;
}
export async function renderDetail(
  entry: Entry,
  render: (markup: string) => void,
) {
  const urp = "sourcePath" in entry && "kernel" in entry ? entry as UrpEntry : undefined;
  const crimson = !urp && entry.slug === "crimson-cross";
  const tide = !urp && entry.slug === "tide-cut";
  const blade = urp ? undefined : bladeShots.get(entry.slug);
  const waterStrike = !urp && entry.slug === "water-strike";
  const strike = blade?.strike;
  // Switching off the effects leaves playback and the studio's tone controls available.
  const strikeControls = strike ? entry.controls.filter(c => c.type === "range" && c.key !== "playRate").map(c => c.key) : [];
  const hitControls = entry.slug === "rising-flame" ? ["hitstop", "impact"] : [];
  const bladeShot = !!blade;
  entry = { ...entry, controls: [...entry.controls, ...toneControls] };
  const foil = entry.slug === "parallax-foil" ? await import("../parallax-foil/main") : undefined;
  const printView = foil?.readPrintLink(entry.controls);
  let tonalRanges: import("three").Vector3 | undefined;
  const defaultsKey = urp ? "urp:" + urp.id : "skills:" + entry.slug;
  // Resolve explicit share settings first. A WebGL-only option in the link
  // takes priority. A gallery default must not cancel an opt-in B/C request.
  const route = detailRoute(defaultsKey, new URLSearchParams(location.search), matchMedia("(pointer:coarse)").matches, !!navigator.gpu);
  const nodeSetting = (name: string) => supportsNodeSetting(defaultsKey, name);
  await preparePreviewDefaults(defaultsKey, route === "A" ? undefined : nodeSetting);
  const savedQuery = savedPreviewQuery();
  const imageReference = urp ? usesPostReferenceImage(urp.kernel) : usesNativePostReferenceImage(entry.slug);
  if (imageReference) preloadPostImage();
  const nativeSubject = !urp && (entry.slug === "mesh-particles" || entry.elemental?.model);
  if (urp ? usesUrpPreviewModel(urp) && (defaultUrpPreviewModel(urp)==="quinn" || new URLSearchParams(location.search).get("studio.model")==="quinn") : nativeSubject || crimson || strike) {
    resourceHint(base + "models/Quinn.glb", "fetch", "preload");
    void import("three/addons/loaders/GLTFLoader.js").catch(() => {});
  }
  const importer: (() => Promise<Module>) | undefined = urp
    ? async () => {
        const { createUrpEffect } = await import("../urp/effects");
        return { createDemo: (ctx) => createUrpEffect(ctx, urp) };
      }
    : modules["../../skills/" + entry.slug + "/src/index.ts"];
  const modulesReady = importer && Promise.all([
    import("three"),
    import("three/addons/controls/OrbitControls.js"),
    import("./studio"),
    importer(),
    import("../ui/material-textures"),
    import("./post-reference-image"),
    import("./subject-framing"),
  ]);
  const collection = urp ? "urp" : "skills";
  const effectId = urp?.id ?? entry.slug;
  const card = savedCard(collection + ":" + effectId);
  if (card) entry = { ...entry, title: card.title ?? entry.title, summary: card.summary ?? entry.summary };
  const tags = detailTags({
    collection: urp ? "urp" : "skills",
    kind: urp?.kind === "shadergraph" ? "graph" : urp?.kind ?? "skill",
    group: urp ? urpGroup(urp.sourcePath) : "", path: urp?.sourcePath ?? "",
    slug: entry.slug, category: entry.category in categories ? entry.category : "rendering", kernel: urp?.kernel,
  }, card);
  const heading = effectHeading(localized(entry.title, lang), tags, lang);
  document.title = heading + " · GameDev-AI";
  const defaults = readValues(entry, savedQuery);
  let values = readValues(entry);
  const interactive = !urp && (Boolean(entry.interaction) || entry.category === "game-feel" || entry.category === "tool");
  const hasMouse = matchMedia("(any-pointer: fine)").matches;
  const panHint = hasMouse ? t(" · Middle drag to pan · Hold RMB to look + WASD to fly", " · 中键平移 · 按住右键环视，WASD 移动") : "";
  const orbitHint = hasMouse
    ? t("Left drag to orbit", "左键拖动环绕") + panHint + t(" · Scroll to zoom", " · 滚轮缩放")
    : t("Drag to orbit · Pinch to zoom", "单指环绕 · 双指缩放");
  const tapCopy = urp ? tapHintFor(urp.kernel, urp.variant) : undefined;
  const rift = urp?.kernel === "crack";
  const tapReplay = !!entry.elemental || rift;
  const tapHint = tapReplay ? t("Tap to replay", "轻点重播") : tapCopy ? localized(tapCopy, lang) : undefined;
  const sceneHint = tapHint ? tapHint + " · " + orbitHint : orbitHint;
  const actionLabel =
    entry.interaction ? t("Interact", "交互") : entry.category === "tool" ? t("Paint", "绘制") : t("Play", "试玩");
  const related = terms.filter(
    (term) =>
      entry.terms.includes(term.slug) || term.demos.includes(entry.slug) ||
      term.examples?.includes(urp ? "urp:" + urp.id : "skills:" + entry.slug),
  );
  const mediaKey = urp ? "urp:" + urp.id : "skills:" + entry.slug;
  const preview = posterURL(mediaKey);
  // These lesson controls change what the viewer demonstrates or how it is framed.
  const previewKeys = ({
    "coyote-time": ["delayMs"], "flow-map": ["view"], "matcap-lookdev": ["showMap"],
    "mesh-painter": ["turn"], "noise-dissolve": ["view"],
  } as Record<string, string[]>)[entry.slug] ?? [];
  const effectControls = entry.controls.filter(c => !previewKeys.includes(c.key));
  const previewControls = entry.controls.filter(c => previewKeys.includes(c.key));
  const hasPrompt = hasEffectPrompt(collection, effectId, lang);
  const hasModule = Boolean(modules[`../../skills/${entry.slug}/src/index.ts`]);
  const original = urp ? localSource("urp", urp.sourcePath)
    : hasModule ? localSource("skills", entry.slug) : "";
  const modulesForReading = hasModule && !urp ? skillSourcePaths(entry.slug).slice(1) : [];
  const clip = cardMediaURL(mediaKey, "mp4");
  const references = urp ? [] : entry.sourcePaths?.filter(path => referenceURL(entry, path)) ?? [];
  const credit = entry.credit;
  const creditLink = credit ? `href="${esc(credit.url[sourceLanguage(lang)])}" target="_blank" rel="noopener noreferrer"` : "";
  const hasFiles = Boolean(original || credit || clip || references.length);
  const resourceTab = hasFiles ? t("Resources", "资料") : t("Prompt", "提示词");
  render(`<header class="detail-head effect-heading effect-heading-compact">
      <a class="back effect-back" href="${esc(galleryReturnURL())}" title="${t("Effect library", "效果馆")}">← ${t("Effect library", "效果馆")}</a>
      <div class="effect-heading-main"><div class="effect-heading-names"><h1>${esc(heading)}</h1>
        ${lang !== "en" && entry.title.en !== localized(entry.title, lang) ? `<span class="effect-english-name" lang="en">${esc(entry.title.en)}</span>` : ""}
        ${credit ? `<a class="effect-credit" ${creditLink} title="${esc(credit.work[sourceLanguage(lang)])} · ${esc(credit.author)} (${esc(credit.handle)})">${esc(localized(credit.role, lang))} · <strong>${esc(credit.author)} ↗</strong></a>` : ""}</div>
        <nav id="detail-tags" class="detail-tags"></nav></div>
      <div id="detail-methods" class="effect-heading-methods"></div>
      </header>
    <section class="workbench" aria-label="${t("Interactive preview", "交互预览")}"><div class="preview-main"><div id="preview-stage" class="preview-stage">
      <img id="poster" class="stage-poster" fetchpriority="high" decoding="async" ${preview ? `src="${esc(preview)}"` : "hidden"} alt="">
      <canvas id="demo-canvas" aria-describedby="stage-hint" aria-label="${esc(localized(entry.title, lang))}"></canvas><div id="demo-layer"></div>
      <span id="preview-message" class="preview-message" role="status">${t("Loading preview…", "正在加载预览…")}</span>
    </div><div class="stage-bar">${interactive ? `<div class="view-modes" role="group" aria-label="${t("Preview mode", "预览模式")}"><button type="button" id="mode-interact" aria-pressed="true">${actionLabel}</button><button type="button" id="mode-orbit" aria-pressed="false">${t("Orbit", "环绕")}</button></div>` : ""}
      <div class="player-actions"><button id="pause" type="button">${t("Pause", "暂停")}</button><button id="focus-subject" type="button" disabled>${t("Focus subject", "聚焦主体")}</button><button id="reset" type="button">${t("Reset", "重置")}</button><button id="expand-stage" type="button" aria-haspopup="dialog" aria-controls="expanded-preview">${t("Expand", "放大预览")}</button></div>
      <span id="stage-hint" hidden>${interactive ? t("Interactive demo", "互动演示") : sceneHint}</span></div></div>
    <aside class="settings gd-rim preview-inspector" aria-label="${t("Preview settings and resources", "预览设置与资源")}">
      <div class="inspector-heading-row"><div class="inspector-tabs gd-tab-rail" ${hasFiles || hasPrompt ? "" : "hidden"} role="tablist" aria-label="${t("Inspector", "检查器")}">
        <button type="button" id="tab-parameters" role="tab" aria-selected="true" aria-controls="panel-parameters" tabindex="0">${t("Parameters", "参数")}</button>
        <button type="button" id="tab-resources" role="tab" aria-selected="false" aria-controls="panel-resources" tabindex="-1">${resourceTab}</button></div>
        <span id="detail-explanation" class="learning-note-host"></span></div>
      <section class="inspector-pane inspector-scroll" id="panel-parameters" role="tabpanel" aria-labelledby="tab-parameters">
        <div id="parameter-categories"></div>
        <div id="effect-parameters"><div id="controls" class="entry-controls">${effectControls.map((c) => controlMarkup(c, values)).join("")}</div>
          ${entry.slug === "noise-dissolve" ? `<p id="view-hint" class="prompt-note" hidden>${t("Choose Material in Preview scene to adjust the dissolve and its edge.", "在「预览场景」中将视图切回「材质」，即可调整溶解进度和边带。")}</p>` : ""}
          <div id="metrics" class="metrics" aria-live="off" hidden></div></div>
        <div id="scene-parameters"><div id="preview-controls" class="entry-controls">${previewControls.map((c) => controlMarkup(c, values)).join("")}</div><div id="scene-settings"></div></div>
      </section>
      <section class="inspector-pane inspector-scroll" id="panel-resources" role="tabpanel" aria-labelledby="tab-resources" hidden>
        <details id="prompt-details" ${hasPrompt ? "" : "hidden"}><summary>${t("Read the prompt", "查看完整提示词")}</summary><pre id="prompt-text"></pre></details>
        <div class="resource-files">
          ${credit ? `<a class="original-work" ${creditLink}>${esc(credit.work[sourceLanguage(lang)])}<span class="resource-origin">${esc(credit.author)} (${esc(credit.handle)}) ↗</span></a>` : ""}
          ${credit?.license ? `<a href="${esc(sourcePath("skills/" + entry.slug + "/LICENSE.txt"))}">${t("License", "许可")}<span class="resource-origin">${esc(credit.author)} · ${esc(credit.license)} ↗</span></a>` : ""}
          ${original ? `<a href="${esc(original)}">${t("View source", "查看源码")}<span class="resource-origin">GameDev-AI ↗</span></a>` : ""}
          ${modulesForReading.map(path => `<a href="${esc(sourcePath(path + ".txt"))}">${esc(path.split("/").pop()!)}<span class="resource-origin">${path.endsWith("/wgsl.ts") ? "WGSL" : /\/(glsl|vortex)\.ts$/.test(path) ? "GLSL" : "TypeScript"} ↗</span></a>`).join("")}
          ${entry.sourceNote ? `<p class="prompt-note">${esc(localized(entry.sourceNote, lang))}</p>` : ""}
          ${clip ? `<a class="clip-link" href="${esc(clip)}">${t("Watch preview clip", "观看演示短片")} ↗</a>` : ""}
          ${references.length ? `<details class="sources"><summary>${t("Bundled references", "随附参考文件")}</summary><ul>${references.map((path) => `<li><a href="${esc(referenceURL(entry, path))}">${esc(path)} ↗</a></li>`).join("")}</ul></details>` : ""}
          ${localGalleryEditor ? `<a href="${esc(galleryManagerURL(lang, collection + ":" + effectId))}">${t("Manage this effect", "管理此效果")}</a>` : ""}</div></section>
      <div class="inspector-foot"><div class="effect-toolbar"><div class="effect-actions"><button id="copy-prompt" type="button" class="solid">${t("Copy prompt", "复制提示词")}</button></div>
      <button class="share preview-share" id="share" type="button" aria-label="${t("Copy preview link", "复制预览链接")}" title="${t("Copy preview link", "复制预览链接")}"></button></div>
      <span id="copy-status" class="gd-copy-announcement" role="status"></span>
      <input hidden readonly id="manual-url" aria-label="${t("Preview URL", "预览地址")}"></div></aside></section>
    <dialog id="expanded-preview" aria-label="${esc(localized(entry.title, lang))}"></dialog>
    ${relatedTermStrip(related, lang)}`);
  const $ = <E extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<E>(selector)!;
  const removeReader = mountLearningReader($("#detail-explanation"), lang, {
    title: localized(entry.title, lang), summary: card?.summary ? localized(card.summary, lang) : undefined, key: effectId, kind: (card?.category ?? entry.category) === "tool" ? "tool" : "effect",
    read: async () => urp ? (await import("../urp/explanation")).urpExplanation(urp, lang)
      : (await import("./native-explanation")).nativeExplanation(entry.slug, lang),
  });
  showEffectActions($(".effect-actions"), collection, effectId, lang);
  showMethodNavigation($("#detail-methods"), collection, effectId, lang);
  showDetailTags($("#detail-tags"), tags, lang);
  function localizeParameters(language = parameterLanguage(lang)) {
    for (const c of entry.controls) {
      const input = document.getElementById(pid(c.key)) as HTMLInputElement | HTMLSelectElement;
      const label = input.labels?.[0];
      if (label) {
        label.textContent = localized(c.label, language);
        label.dataset.parameterZh = c.label.zh;
        label.dataset.parameterEn = c.label.en;
      }
      const editor = document.getElementById(pid(c.key) + "-value");
      if (editor) editor.ariaLabel = localized(c.label, language) + (c.type === "color" ? " HEX" : " " + translate("value", "数值", language));
      if (input instanceof HTMLSelectElement)
        c.options?.forEach((option, i) => { input.options[i].text = localized(option.label, language); });
    }
    const hint = document.getElementById("view-hint");
    if (hint) hint.textContent = translate("Choose Material in Preview scene to adjust the dissolve and its edge.",
      "在「预览场景」中将视图切回「材质」，即可调整溶解进度和边带。", language);
  }
  const groups = mountParameterGroups($("#parameter-categories"), $("#effect-parameters"), $("#scene-parameters"), lang, localizeParameters);
  localizeParameters();
  if (urp?.kernel === "grass" || urp?.kernel === "tree") {
    for (const [key] of fireControls) {
      const row = document.getElementById(pid(key))?.closest<HTMLElement>(".control-row");
      if (row) row.dataset.parameterGroup = fireGroup(key);
    }
    for (const key of ["strength", "speed", "glow"]) {
      const row = document.getElementById(pid(key))?.closest<HTMLElement>(".control-row");
      if (row) row.dataset.parameterGroup = key === "glow" ? "sunshine" : "wind";
    }
  }
  if (urp?.kernel === "ice") {
    const depthRow = document.getElementById(pid("strength"))?.closest<HTMLElement>(".control-row");
    if (depthRow) depthRow.dataset.parameterGroup = "appearance";
  }
  if (bladeShot) {
    const keys = strike ? ["form", strike.toggle, "target", ...hitControls, ...strikeControls, "playRate", "shot"]
      : ["trailWidth", "waveReach", "shardHeight", "radiance", "playRate", "shot"];
    for (const key of keys) {
      const row = document.getElementById(pid(key))?.closest<HTMLElement>(".control-row");
      if (row) row.dataset.parameterGroup = key === "playRate" || key === "shot" ? "animation" : "core";
    }
  }
  if (entry.slug === "vfx-dimensional-rend") {
    for (const key of ["bladeReach", "bladeWidth"]) {
      const row = document.getElementById(pid(key))?.closest<HTMLElement>(".control-row");
      if (row) row.dataset.parameterGroup = "core";
    }
  }
  if (entry.slug === "rainbow-black-hole") {
    const byGroup = {
      core: ["backend", "quality", "size", "tiltDeg", "coreScale"],
      animation: ["loop", "speed", "jetIntensity", "ribbonIntensity", "flareIntensity", "finaleIntensity"],
      lens: ["warpStrength", "warpRadius", "chromaticStrength"],
      appearance: ["gold", "magenta", "cyan", "lime", "violet", "orange"],
    };
    for (const [group, keys] of Object.entries(byGroup)) for (const key of keys) {
      const row = document.getElementById(pid(key))?.closest<HTMLElement>(".control-row");
      if (row) row.dataset.parameterGroup = group;
    }
  }
  if (foil) for (const key of ["foil", "sparkle", "outline", "bloom"])
    document.getElementById(pid(key))!.closest<HTMLElement>(".control-row")!.dataset.parameterGroup = "lighting";
  groupParameterRows($("#controls"), { prefix: "effect", kind: "effect" });
  groupParameterRows($("#preview-controls"), { prefix: "preview", kind: "scene" });
  let textures: ReturnType<typeof mountMaterialTextures>;
  let surfacePreset: ReturnType<typeof mountSurfacePresets> | undefined;
  const refreshGroups = () => groups.update(effectControls.length > 0 || Boolean(textures), previewControls.length > 0 || Boolean($("#scene-settings").childElementCount));
  refreshGroups();
  const parameterEdits = createParameterHistory($("#panel-parameters"));
  const maps = createTextureReplacements(() => parameterEdits, () => {
    $("#panel-parameters").dispatchEvent(new Event("parameterreplay", { bubbles: true }));
    kit.refresh();
    updatePrompt();
  });
  const refreshFields = new Map<string, () => void>();
  for (const c of entry.controls) {
    if (c.type !== "range" && c.type !== "color") continue;
    const input = $<HTMLInputElement>("#" + pid(c.key));
    const editor = $<HTMLInputElement>("#" + pid(c.key) + "-value");
    function apply(value: number | string) {
      if (input.disabled) return;
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const refresh = c.type === "color"
      ? bindHexEntry(editor, () => input.value, apply)
      : bindNumberEntry(editor, input, { min: c.min ?? 0, max: c.max ?? 1, step: c.step ?? .01 },
          () => Number(values[c.key]), apply, true);
    refreshFields.set(c.key, refresh);
    refresh();
  }
  const tabs = [...document.querySelectorAll<HTMLButtonElement>(".inspector-tabs [role=tab]")];
  function selectTab(active: HTMLButtonElement, focus = false) {
    showInspectorTab(tabs, active, focus);
    if (promptDetails.open && active.id === "tab-resources") writePrompt(true);
  }
  bindInspectorTabs(tabs, selectTab);
  const stage = $("#preview-stage"),
    poster = $("#poster"),
    message = $("#preview-message");
  let canvas = $<HTMLCanvasElement>("#demo-canvas");
  const panel = $(".preview-main");
  if (tide) panel.classList.add("tide-cut-preview");
  const previewWorkspace = mountPreviewShell(panel, {
    lang, inspector: $(".preview-inspector"), delivery: $(".inspector-foot"), guide: $("#detail-explanation"),
    hud: [$(".stage-bar"), $(".inspector-foot")],
  });
  const expand = $<HTMLButtonElement>("#expand-stage");
  const dialog = $<HTMLDialogElement>("#expanded-preview");
  const placeholder = document.createElement("div");
  setIconAction(expand, "expand", t("Expand preview", "放大预览"));
  function restorePanel() {
    if (dialog.open || !dialog.contains(panel)) return;
    placeholder.replaceWith(panel);
    setIconAction(expand, "expand", t("Expand preview", "放大预览"));
    expand.setAttribute("aria-expanded", "false");
    expand.focus({ preventScroll: true });
  }
  expand.setAttribute("aria-expanded", "false");
  expand.addEventListener("click", () => {
    if (dialog.open) {
      dialog.close();
      restorePanel();
      return;
    }
    // Keep the article in place and move the same live canvas into the top layer.
    restorePanel();
    placeholder.style.height = panel.offsetHeight + "px";
    panel.before(placeholder);
    dialog.append(panel);
    setIconAction(expand, "collapse", t("Collapse preview", "收起预览"));
    expand.setAttribute("aria-expanded", "true");
    dialog.showModal();
    expand.focus({ preventScroll: true });
  });
  dialog.addEventListener("close", restorePanel);
  dialog.addEventListener("cancel", event => {
    if (previewWorkspace.isOpen) { event.preventDefault(); previewWorkspace.close(true); }
  });
  const overlay = $<HTMLDivElement>("#demo-layer"),
    pause = $<HTMLButtonElement>("#pause"),
    metrics = $("#metrics");
  pause.hidden = entry.slug === "mesh-painter";
  const promptDetails = $<HTMLDetailsElement>("#prompt-details");
  const promptBody = $("#prompt-text"),
    initialURL = new URL(location.href);
  const capture = initialURL.searchParams.get("capture") === "1";
  document.body.classList.toggle("capture", capture);
  let time = Math.max(
    0,
    Math.min(86400, Number(initialURL.searchParams.get("time")) || 0),
  );
  const dissolve = entry.slug === "noise-dissolve";
  if (entry.elemental && !initialURL.searchParams.has("time")) time = entry.elemental.peak;
  const movingStudy = ["fog-of-war", "lens-flare", "mesh-particles", "sdf-particle-collision", "panini-projection"].includes(entry.slug);
  const stillFrame = (entry.slug === "rainbow-black-hole" || movingStudy || tapReplay || bladeShot) && !capture &&
    !initialURL.searchParams.has("paused") && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (stillFrame && entry.slug === "rainbow-black-hole" && !initialURL.searchParams.has("time")) time = 3.5;
  const poseTime = () => waterStrike && isWaterForm(values.form) ? waterForms[values.form].peak / 30 : blade!.peak;
  if (blade && (stillFrame || (waterStrike && initialURL.searchParams.get("paused") === "1")) && !initialURL.searchParams.has("time")) time = poseTime();
  const stillPrint = !!foil && !capture && !initialURL.searchParams.has("paused") && foil.prefersStill();
  let paused = stillFrame || stillPrint || initialURL.searchParams.get("paused") === "1" ||
    (dissolve && initialURL.searchParams.has("threshold") && !initialURL.searchParams.has("paused"));
  if (rift && paused && !initialURL.searchParams.has("time")) time = 1.8 / (Number(values.speed) || 1);
  let sweepStart = time, sweepPhase = 0;
  function resumeSweep() {
    sweepStart = time;
    sweepPhase = Math.asin(Math.min(1, Math.max(-1,(Number(values.threshold)-.5)*2)));
  }
  if (dissolve) resumeSweep();
  let userOrbit = initialURL.searchParams.has("orbit");
  let modelRotation: ReturnType<typeof import("../ui/model-rotation").mountModelRotation> | undefined;
  const staticShowcase = !interactive && !dissolve && (urp
    ? !entry.controls.some(control=>control.key==="speed")
    : ["fresnel-rim","matcap-lookdev","triplanar-mapping"].includes(entry.slug));
  let roam: Awaited<ReturnType<typeof import("../../skills/instanced-grass/src/roam").mountRoam>> | undefined;
  let instance: Demo | undefined, camera: Three.PerspectiveCamera | undefined;
  let comparison: ReturnType<typeof mountImageComparison> | undefined;
  let focus: Three.Vector3 | undefined, trackedCenter: Three.Vector3 | undefined;
  let inspecting =
    !interactive || initialURL.searchParams.get("mode") === "orbit";
  let resetCamera = () => {},
    rememberCamera: () => () => void = () => () => {},
    dispose: (reuse?: boolean) => void = () => {};
  const focusButton = $<HTMLButtonElement>("#focus-subject");
  setIconAction(focusButton, "focus", t("Focus subject", "聚焦主体"));
  const reset = $<HTMLButtonElement>("#reset");
  setIconAction(reset, "reset", t("Reset preview", "重置预览"));
  let promptDirty = true;
  function replayURL() {
    const url = new URL(sync(true, false));
    if (route !== "A") completePreviewSnapshot(defaultsKey, url.searchParams);
    writePreviewAnimationSnapshot(url.searchParams, instance?.previewModel);
    return url;
  }
  function delivery() {
    const url = replayURL();
    const sources = previewSources(entry.slug, urp);
    if (credit) sources.push(`skills/${entry.slug}/LICENSE`, `skills/${entry.slug}/SKILL.md`);
    let body = makeEffectPrompt(entry, values, lang) + studioPromptSuffix(lang) + animationPromptSuffix(lang, instance?.previewModel);
    if (urp && instance?.previewModel && urp.kernel !== "probe") {
      body += surfacePrompt(instance.previewModel.model, lang);
      sources.push("website/urp/preview-model.ts", "website/catalog/surface-presets.ts");
    }
    const parameters = urp ? { ...values, kernel: urp.kernel, variant: urp.variant } : { ...values };
    if (instance?.previewModel) sources.push("website/catalog/preview-model.ts", "website/catalog/preview-model-policy.ts", "website/catalog/local-preview-model.ts");
    const keys = entry.controls.map(c => c.key);
    if (tide) keys.push("preview.stage", "preview.aspect");
    if (instance?.interactionState) keys.push("preview.interaction");
    if (comparison?.write) keys.push("compare", "compareAt");
    return { body, sources, state: { key: collection + ":" + effectId, url, maps, parameters, keys, model: instance?.previewModel, verticalFov: camera?.fov } };
  }
  const kit = mountReproduction($("#panel-resources"), $("#copy-prompt"), lang, delivery);
  kit.refresh();
  function writePrompt(force = false) {
    if (!hasPrompt || (!force && !promptDirty)) return;
    const { body, state } = delivery();
    promptBody.textContent = replayPrompt(body, state, lang);
    promptDirty = false;
  }
  function updatePrompt() {
    promptDirty = true;
    if (promptDetails.open && !$("#panel-resources").hidden) writePrompt();
  }
  promptDetails.addEventListener("toggle", () => { if (promptDetails.open) writePrompt(true); });
  $("#scene-settings").addEventListener("studiosettingschange", () => { kit.refresh(); updatePrompt(); });
  function updateViewControls() {
    if (!dissolve && !strike) return;
    const locked = strike ? !values[strike.toggle] : values.view !== "material";
    if (entry.slug === "thunder-flash" || waterStrike) {
      const name = entry.controls.find(c => c.key === "form")?.options?.find(o => o.value === values.form)?.label;
      const other = name && values.form !== (waterStrike ? "flux" : "first");
      const title = other ? { zh: (waterStrike ? "水之呼吸·" : "雷之呼吸·") + name.zh,
        en: (waterStrike ? "Water Breathing · " : "Thunder Breathing · ") + name.en } : entry.title;
      const label = other ? localized(title, lang) : heading;
      $(".effect-heading-names h1").textContent = label;
      const subtitle = document.querySelector(".effect-english-name");
      if (subtitle) subtitle.textContent = title.en;
      document.title = label + " · GameDev-AI";
      canvas.setAttribute("aria-label", label);
      $("#expanded-preview").setAttribute("aria-label", label);
      if (!waterStrike) {
        const style = $<HTMLSelectElement>("#control-style");
        style.value = other ? "refined" : String(values.style);
        style.disabled = !!other || locked;
      }
    }
    for (const key of strike ? strikeControls : ["threshold", "edge", "edgeColor"]) {
      const disabled = locked || (waterStrike && key === "dragonScale" && values.form !== "flux");
      $<HTMLInputElement>("#" + pid(key)).disabled = disabled;
      $<HTMLInputElement>("#" + pid(key) + "-value").disabled = disabled;
    }
    for (const key of hitControls) {
      $<HTMLInputElement>("#" + pid(key)).disabled = !values.target || (key === "impact" && locked);
    }
    if (dissolve) $("#view-hint").hidden = !locked;
  }
  let attackSound: ReturnType<typeof import("../ui/attack-sound").mountAttackSound> | undefined;
  let waterAudio: typeof import("../../skills/water-strike/src/sound") | undefined;
  function updatePause() {
    if (paused) attackSound?.stop();
    setIconAction(pause, paused ? "play" : "pause", paused ? t("Resume", "继续") : t("Pause", "暂停"));
    pause.setAttribute("aria-pressed", String(paused));
  }
  writePrompt();
  updatePause();
  updateViewControls();
  function sync(pushCamera = false, persist = true) {
    const url = new URL(location.href);
    for (const control of entry.controls) {
      if ((!savedQuery.has(control.key) && String(control.default) === String(values[control.key])) ||
          (dissolve && control.key === "threshold" && !paused && !pushCamera))
        url.searchParams.delete(control.key);
      else url.searchParams.set(control.key, String(values[control.key]));
    }
    const precisePose = !!instance?.interactionState || entry.slug === "rose-shafts" || !!strike;
    if (paused) {
      url.searchParams.set("paused", "1");
      url.searchParams.set("time", time.toFixed(precisePose ? 6 : 3));
    } else {
      if (pushCamera && dissolve && url.searchParams.has("threshold"))
        url.searchParams.set("paused", "0");
      else url.searchParams.delete("paused");
      url.searchParams.delete("time");
    }
    if (precisePose) {
      const contact = paused && instance?.interactionState?.snapshot();
      if (contact) url.searchParams.set("preview.interaction", contact);
      else url.searchParams.delete("preview.interaction");
    }
    if (interactive) {
      if (inspecting) url.searchParams.set("mode", "orbit");
      else if (savedQuery.has("mode")) url.searchParams.set("mode", "interact");
      else url.searchParams.delete("mode");
    }
    if (pushCamera) {
      url.searchParams.set("lang", lang);
      comparison?.write?.(url.searchParams);
      if (modelRotation) {
        const yaw = modelRotation.snapshot();
        if (yaw) url.searchParams.set("angle", yaw);
        else url.searchParams.delete("angle");
      }
      if (camera && focus) {
        // Keep fine windows and thin visibility contours on the same pixels in paused links.
        const precision = paused && (movingStudy || precisePose) ? 7 : 3;
        const encode = (v: Three.Vector3) => v.toArray().map(n => n.toFixed(precision)).join(",");
        url.searchParams.set("orbit", encode(camera.position));
        url.searchParams.set("focus", encode(focus));
        if (tide) {
          url.searchParams.set("preview.stage", "studio");
          url.searchParams.set("preview.aspect", String(camera.aspect));
        }
        // A moving subject can be elsewhere when a live replay is opened.
        // Save the pan relative to that subject as well as the absolute camera.
        if (interactive && trackedCenter && focus.distanceToSquared(trackedCenter) > 1e-8) {
          url.searchParams.set("pan", encode(focus.clone().sub(trackedCenter)));
        } else url.searchParams.delete("pan");
      }
    }
    if (persist) history.replaceState(history.state, "", url);
    return url.href;
  }
  function applySettings() {
    const {toneShadows,toneMidtones,toneHighlights,...effect} = values;
    tonalRanges?.set(Number(toneShadows), Number(toneMidtones), Number(toneHighlights));
    instance?.set(effect);
    if (waterAudio && isWaterForm(values.form)) attackSound?.select(waterAudio.waterTrack(values.form));
  }
  function setForm() {
    for (const c of entry.controls) {
      const input = document.getElementById(pid(c.key)) as HTMLInputElement;
      if (c.type === "toggle") input.checked = Boolean(values[c.key]);
      else input.value = String(values[c.key]);
      refreshFields.get(c.key)?.();
    }
    applySettings();
    textures?.refresh();
    updateViewControls();
    updatePrompt();
  }
  function hasChanges(controls: Control[]) {
    return controls.some(c => defaults[c.key] !== values[c.key] && !(dissolve && c.key === "threshold" && !paused));
  }
  const playStateKey = Symbol("dissolve playback");
  function applyValue(key: string, value: Values[string]) {
    values[key] = value;
    if (waterStrike && key === "form") time = paused ? poseTime() : 0;
    setForm();
    sync();
  }
  function setValue(key: string, next: Values[string]) {
    const before = values[key];
    if (next === before) return;
    values[key] = next;
    if (waterStrike && key === "form") time = paused ? poseTime() : 0;
    parameterEdits.record(key, before, next, value => applyValue(key, value));
  }
  function resetControls(controls: Control[]) {
    for (const c of controls) setValue(c.key, defaults[c.key]);
    if (dissolve && !paused) resumeSweep();
    setForm();
    sync();
    $("#panel-parameters").dispatchEvent(new Event("parameterreplay", { bubbles: true }));
  }
  const removeActions = mountParameterActions($("#parameter-categories"), parameterEdits, {
    reset() { surfacePreset?.reset(); maps.reset(); resetControls(effectControls); }, canReset: () => Boolean(surfacePreset?.canReset()) || maps.canReset() || hasChanges(effectControls),
    showReset: () => groups.active === "effect" && (effectControls.length > 0 || !!textures || !!surfacePreset),
    scene: previewControls.length ? { reset: () => resetControls(previewControls), canReset: () => hasChanges(previewControls) } : undefined,
  });
  let removeDefaultsAdmin = () => {};
  const pageEvents = new AbortController();
  let pageDisposed = false;
  function disposePage(reuse = false) {
    if (pageDisposed) return;
    pageDisposed = true;
    pageEvents.abort();
    dispose(reuse);
    removeReader();
    removeDefaultsAdmin(); kit.dispose(); maps.dispose(); removeActions(); parameterEdits.dispose();
    groups.dispose();
    previewWorkspace.dispose();
    delete document.documentElement.dataset.previewReady;
  }
  window.addEventListener("pagehide", event => {
    if (!event.persisted) disposePage();
  }, { signal: pageEvents.signal });
  $("#panel-parameters").addEventListener("change", event => {
    if ((event.target as HTMLElement).dataset.key) sync();
  });
  $("#panel-parameters").addEventListener("input", (event) => {
    const input = event.target as HTMLInputElement,
      key = input.dataset.key;
    if (!key) return;
    const next = input.type === "checkbox" ? input.checked : input.type === "range" ? Number(input.value) : input.value;
    parameterEdits.batch(() => {
      if (dissolve && key === "threshold" && !paused) {
        parameterEdits.record(playStateKey, false, true, value => {
          paused = value;
          if (!paused) resumeSweep();
          updatePause();
          sync();
        });
      }
      setValue(key, next);
    });
    refreshFields.get(key)?.();
    if (key === strike?.toggle || key === "form" || (hitControls.length && key === "target")) updateViewControls();
    if (dissolve && key === "view") {
      updateViewControls();
      if (values.view === "material" && !paused) resumeSweep();
    }
    if (dissolve && key === "threshold") {
      paused = true;
      updatePause();
    }
    applySettings();
    textures?.refresh();
    updatePrompt();
  });
  pause.addEventListener("click", () => {
    paused = !paused;
    if (!paused) {
      attackSound?.onPlay();
      if (instance?.timeline && time >= instance.timeline.duration) time = 0;
      if (dissolve) resumeSweep();
      userOrbit = false;
    }
    updatePause();
    sync();
  });
  function resetPreview() {
    const viewKeys = ["orbit", "focus", "pan", "preview.phase"];
    if (tide) viewKeys.push("preview.stage", "preview.aspect");
    if (modelRotation) viewKeys.push("angle");
    const previous = { values: { ...values }, time, paused, userOrbit, sweepStart, sweepPhase,
      previewPhase: instance?.previewModel?.state.phase };
    const previousURL = new URL(location.href);
    const restoreCamera = rememberCamera();
    const restoreInteraction = instance?.resetInteraction?.();
    const restoreTraveler = roam?.snapshot();
    roam?.reset();
    instance?.previewModel?.reset();
    const restore = () => {
      values = { ...previous.values };
      ({ paused, time, userOrbit, sweepStart, sweepPhase } = previous);
      if (instance?.previewModel && previous.previewPhase !== undefined) {
        instance.previewModel.update(instance.timeline?.modelTime?.(time) ?? time);
        instance.previewModel.restorePhase(previous.previewPhase);
      }
      setForm();
      restoreInteraction?.();
      restoreTraveler?.();
      restoreCamera();
      updatePause();
      const url = new URL(sync());
      for (const key of viewKeys) {
        const value = previousURL.searchParams.get(key);
        if (value !== null) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      history.replaceState(history.state, "", url);
    };
    values = { ...defaults };
    paused = (movingStudy && stillFrame) || (!!foil && foil.prefersStill()) || (bladeShot && matchMedia("(prefers-reduced-motion: reduce)").matches);
    time = blade && paused ? poseTime() : 0;
    userOrbit = false;
    if (dissolve) resumeSweep();
    setForm();
    resetCamera();
    updatePause();
    const url = new URL(sync());
    for (const key of viewKeys) url.searchParams.delete(key);
    history.replaceState(history.state, "", url);
    parameterEdits.action(restore, resetPreview);
  }
  reset.addEventListener("click", () => parameterEdits.batch(() => {
    if (urp?.kernel === "wet") surfacePreset?.reset();
    resetPreview();
  }));
  $("#copy-prompt").addEventListener("click", async () => {
    writePrompt(true);
    if (!promptBody.textContent?.trim()) return;
    const ok = await copyText(promptBody.textContent);
    if (ok) recordEffectCopy(collection + ":" + effectId);
    $("#manual-url").hidden = true;
    showCopyFeedback($("#copy-prompt"), ok, $("#copy-status"));
    if (!ok) {
      selectTab($<HTMLButtonElement>("#tab-resources"));
      $<HTMLDetailsElement>("#prompt-details").open = true;
      selectForCopy(promptBody);
    }
  });
  const beforeLanguageChange = (event: Event) => {
    if (!stage.isConnected) return;
    const next = (event as CustomEvent<{ locale: Locale; url: URL }>).detail;
    const snapshot = new URL(sync(true));
    writePreviewAnimationSnapshot(snapshot.searchParams, instance?.previewModel);
    next.url.search = snapshot.search;
    next.url.hash = snapshot.hash;
  };
  document.addEventListener("beforelanguagechange", beforeLanguageChange, { signal: pageEvents.signal });
  $("#share").addEventListener("click", async () => {
    const url = new URL(sync(true));
    writePreviewAnimationSnapshot(url.searchParams, instance?.previewModel);
    history.replaceState(history.state, "", url);
    const ok = await copyText(url.href);
    showCopyFeedback($("#share"), ok, $("#copy-status"));
    offerManualCopy($<HTMLInputElement>("#manual-url"), url.href, ok);
  });
  function fallback() {
    stage.dataset.ready = "false";
    canvas.hidden = true;
    overlay.hidden = true;
    poster.hidden = false;
    message.hidden = false;
    message.textContent = t("Interactive preview unavailable.", "当前设备无法启动交互预览。");
    const action = document.createElement("a");
    if (urp) {
      action.href = location.href;
      action.textContent = t("Retry preview", "重试预览");
      action.onclick = event => { event.preventDefault(); location.reload(); };
    } else if (clip || original) {
      action.href = clip || original;
      action.textContent = clip ? t("Watch clip", "观看演示短片") : t("View source", "查看源码");
    }
    if (action.hasAttribute("href")) message.append(" ", action);
    pause.hidden = true;
    focusButton.hidden = true;
    rememberCamera = () => () => {};
    resetCamera = () => {};
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      ".view-modes button",
    ))
      button.disabled = true;
    markPreviewReady();
  }
  let usingNodes = false;
  function recoverBaseline() {
    if (pageDisposed || !usingNodes) return;
    usingNodes = false;
    const url = replayURL();
    url.searchParams.delete("pipeline");
    console.warn("Restoring baseline after node renderer failure");
    location.replace(url);
  }
  try {
    if (!modulesReady) throw Error("Demo module unavailable");
    const [THREE, orbitModule, { createStudio, createStudioCamera, configureStudioOrbit, focusStudioOrbit, includeOrbitAngle, mountOrbitFly, mountModelRotation }, demo, { mountMaterialTextures }, referenceImages, { visibleSubjectBounds, visibleSubjectPoints, perspectiveSubjectDistance }] = await modulesReady;
    const requested = initialURL.searchParams.get("pipeline");
    const candidate = route === "A" ? undefined : await import("../rendering/node-stage")
      .then(async nodes => ({ nodes, modern: await acquireNodeRuntime(route, recoverBaseline) }))
      .catch(error => { console.warn("Requested renderer unavailable", error); return undefined; });
    const { nodes, modern } = candidate ?? {};
    usingNodes = !!modern;
    if (pageDisposed) { modern?.dispose(); return { dispose: disposePage, release: releaseIdlePreviewRuntime }; }
    const runtime = modern ?? acquirePreviewRuntime({
      ...(capture ? { canvas } : { reuse: true }),
      stencil: urp?.kernel === "outline" && urp.variant === 1,
      antialias: false,
      alpha: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: capture,
    });
    const renderer = runtime.renderer;
    if (renderer.domElement !== canvas) {
      const next = renderer.domElement;
      for (const attr of Array.from(canvas.attributes)) next.setAttribute(attr.name, attr.value);
      canvas.replaceWith(next);
      canvas = next;
    }
    canvas.dataset.rendererRoute = modern ? route : "A";
    if (!modern && (requested === "B" || requested === "C")) canvas.dataset.rendererFallback = requested;
    dispose = () => runtime.dispose(false);
    renderer.setClearColor(0x222426, 1);

    const scene = new THREE.Scene();
    if (imageReference) referenceImages.preparePostReferenceImage(scene);
    let referenceInput: { dispose(): void } | undefined;
    camera = createStudioCamera();
    const cam = camera;
    const occlusionStudy = urp?.kernel === "hbao";
    if (urp?.kernel === "grass" || urp?.kernel === "tree" || entry.slug === "instanced-grass")
      scene.userData.meadowLight = new THREE.Vector2(1, 1);
    const baseline = renderer instanceof THREE.WebGLRenderer
      ? createStudio(renderer, scene, cam, occlusionStudy ? "hbao" : entry.slug,
          true, entry.slug === "thin-film", undefined, urp?.kernel) : undefined;
    const selectedStudio = baseline ?? (modern && nodes && nodes.createNodeStudio(
      modern.renderer, scene, cam, entry.slug, nodeSetting("studio.environmentRotation"),
    ));
    if (!selectedStudio) throw Error("Missing preview studio");
    const studio = selectedStudio;
    const historyEvents = new AbortController();
    const eventOptions = { signal: historyEvents.signal };
    let redraw = true, staticFrame = false;
    const refreshPlayback = () => {
      const stillMaterial = !!urp && !!instance?.previewModel && !instance.previewModel.animated &&
        !entry.controls.some(control => control.key === "speed");
      staticFrame = !!(instance?.staticPreview || stillMaterial) && !studio.hasTemporalEffects();
      pause.hidden = staticFrame || entry.slug === "mesh-painter";
      requestDraw();
    };
    const requestDraw = () => { redraw = true; };
    const stopStyle = observeQuinnStyle((_textured, available) => {
      if (available) { studio.resetHistory(); requestDraw(); }
    });
    historyEvents.signal.addEventListener("abort", stopStyle, { once: true });
    canvas.addEventListener("webglcontextrestored", () => {
      studio.resetHistory();
      requestDraw();
    }, { signal: runtime.signal });
    // A paused stage still responds to form edits, tools, keyboard input and camera damping.
    for (const type of ["input", "change", "studiosettingschange", "studiolightchange", "click", "keydown", "pointerdown", "pointerup"])
      document.addEventListener(type, requestDraw, { capture: true, signal: historyEvents.signal });
    stage.addEventListener("pointermove", event => { if (event.buttons) requestDraw(); }, eventOptions);
    canvas.addEventListener("previewimagechange", () => {
      studio.resetHistory(); requestDraw(); kit.refresh(); updatePrompt();
    }, eventOptions);
    $("#panel-parameters").addEventListener("input", studio.resetHistory, eventOptions);
    $("#panel-parameters").addEventListener("studiosettingschange", studio.resetHistory, eventOptions);
    stage.addEventListener("pointerdown", event => { if (event.target === canvas) studio.resetHistory(); }, eventOptions);
    stage.addEventListener("pointermove", event => { if (event.buttons && event.target === canvas) studio.resetHistory(); }, eventOptions);
    $("#panel-parameters").addEventListener("parameterreplay", () => { studio.resetHistory(); requestDraw(); }, eventOptions);
    let animationUI: ReturnType<typeof mountPreviewAnimationControls> | undefined;
    let removeModelControl: (() => void) | undefined;
    let pendingModel: PreviewModelController | undefined;
    dispose = () => {
      historyEvents.abort();
      studio.dispose();
      runtime.dispose(false);
    };
    const orbit = new orbitModule.OrbitControls(cam, canvas);
    baseline?.setLightOrbit(orbit);
    configureStudioOrbit(orbit, crimson ? 0.84 : entry.category === "game-feel" ? .8 : 1.4, 18);
    orbit.enableDamping = !capture;
    orbit.addEventListener("change", requestDraw);
    orbit.autoRotateSpeed = .85;
    let mousePan = false;
    const fixedView = () => !inspecting && !!instance?.interactionView;
    const flight = mountOrbitFly(canvas, orbit, () => !roam && !imageReference && !fixedView(), () => {
      userOrbit = true;
    }, requestDraw);
    historyEvents.signal.addEventListener("abort", flight.dispose);
    // Play and paint modes own the primary pointer. Keep middle-button pan.
    canvas.addEventListener("pointerdown", event => {
      mousePan = !fixedView() && event.pointerType === "mouse" && event.button === 1;
      if (!inspecting) orbit.enabled = mousePan;
    }, { capture: true, signal: historyEvents.signal });
    // Some platforms dispatch the context menu after the secondary button is
    // released, when orbit input has already yielded to the interactive demo.
    if (interactive) canvas.addEventListener("contextmenu", event => event.preventDefault(), eventOptions);
    orbit.addEventListener("end", () => {
      mousePan = false;
      if (!inspecting && orbit.domElement === canvas) orbit.enabled = false;
    });
    function startInspection() {
      userOrbit = true;
      orbit.autoRotate = false;
      if (!mousePan && !paused && !instance?.previewModel && (staticShowcase || (dissolve && values.view !== "material"))) {
        paused = true;
        updatePause();
        sync();
      }
    }
    orbit.addEventListener("start", startInspection);
    focus = orbit.target;
    const homeTarget = new THREE.Vector3(0, occlusionStudy ? -.18 : interactive ? -.04 : 0, 0);
    const homeOffset = new THREE.Vector3();
    const shift = new THREE.Vector3();
    const target = new THREE.Vector3();
    const axisY = new THREE.Vector3(0, 1, 0);
    let renderWidth = 0,
      renderHeight = 0;
    let fit = 1;
    const subjectRoots: Three.Object3D[] = [];
    const subjectBounds = new THREE.Box3(), subjectPadding = new THREE.Vector3();
    let subjectPoints: Three.Vector3[] = [];
    let subjectAspect = 1;
    // These scenes demonstrate a moving play area or an authored lens/proxy.
    // Their deliberate viewing envelope is independent of visible geometry.
    const spatialFraming = !crimson && !imageReference && entry.category !== "game-feel" &&
      !["panini-projection", "vfx-portal", "sdf-particle-collision"].includes(entry.slug);
    let modelVersion = -1, modelAspect = 1;
    const modelBounds = new THREE.Box3();
    // A cut stone has empty corners above and below the girdle. Fit the
    // real outline instead of pushing the camera back for an invisible box.
    let cutPoints: Three.Vector3[] | undefined;
    function modelDistance(bounds: Three.Box3, bearing: Three.Vector3, aspect: number) {
      if (cutPoints) return perspectiveSubjectDistance(bounds, bearing, aspect, cam.fov, cutPoints);
      const direction = bearing.clone().normalize();
      const right = new THREE.Vector3().crossVectors(axisY, direction).normalize();
      if (right.lengthSq() < .00001) right.set(1, 0, 0);
      const up = new THREE.Vector3().crossVectors(direction, right);
      const center = bounds.getCenter(new THREE.Vector3()), corner = new THREE.Vector3();
      const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      let distance = .1;
      for (const x of [bounds.min.x, bounds.max.x])
        for (const y of [bounds.min.y, bounds.max.y])
          for (const z of [bounds.min.z, bounds.max.z]) {
            corner.set(x, y, z).sub(center);
            distance = Math.max(distance, corner.dot(direction) + Math.max(
              Math.abs(corner.dot(up)) / (tan * .86),
              Math.abs(corner.dot(right)) / (tan * Math.max(.05, aspect) * .9),
            ));
          }
      return distance;
    }
    function fitClipping(distance: number, near: number) {
      cam.near = near;
      cam.far = Math.max(100, distance * 25);
      const layout = instance?.layout;
      if (layout && "motion" in layout) {
        const envelope = layout.motion.getBoundingSphere(new THREE.Sphere());
        const gap = layout.motion.distanceToPoint(cam.position);
        if (gap > 0) cam.near = Math.min(near, Math.max(.001, gap * .5));
        cam.far = Math.max(cam.far, cam.position.distanceTo(envelope.center) + envelope.radius * 1.01);
      }
      cam.updateProjectionMatrix();
    }
    function frameModels(reset = false) {
      const model = instance?.previewModel;
      if (!model) return;
      const layout = instance?.layout && resolveLayout(instance.layout);
      if (layout && !layout.standard) return;
      const next = layout?.framing ?? instance!.previewBounds?.() ?? model.bounds;
      if (next.isEmpty()) return;
      const initial = modelBounds.isEmpty() || reset;
      const damping = orbit.enableDamping;
      orbit.enableDamping = false;
      orbit.update();
      const bearing = initial
        ? (instance?.homeOffset?.clone() ?? new THREE.Vector3(.14, model.model === "cloth" ? .92 : .12, 1))
        : cam.position.clone().sub(orbit.target);
      const oldDistance = initial ? 1 : modelDistance(modelBounds, bearing, modelAspect);
      const zoom = initial ? 1 : bearing.length() / Math.max(.0001, oldDistance);
      const pan = initial ? new THREE.Vector3() : orbit.target.clone().sub(modelBounds.getCenter(new THREE.Vector3()));
      if (modelVersion !== model.version) {
        const points = () => visibleSubjectPoints(subjectRoots);
        cutPoints = model.state.model === "gem" ? (modelRotation ? modelRotation.measure(points) : points()) : undefined;
      }
      homeTarget.copy(next.getCenter(new THREE.Vector3()));
      orbit.target.copy(homeTarget).add(pan);
      const distance = modelDistance(next, bearing, cam.aspect);
      cam.position.copy(orbit.target).addScaledVector(bearing.normalize(), distance * zoom);
      orbit.minDistance = Math.max(.02, distance * .08);
      orbit.maxDistance = distance * 12;
      fitClipping(distance, Math.max(.005, next.getSize(new THREE.Vector3()).length() * .002));
      orbit.update();
      orbit.enableDamping = damping;
      modelBounds.copy(next); modelAspect = cam.aspect; modelVersion = model.version;
      trackedCenter = undefined;
      studio.attachSubject(undefined, layout?.studioBounds, layout ? layout.groundY : instance!.groundY ?? 0);
      studio.resetHistory();
      requestDraw();
    }
    function readSubjectBounds() {
      const layout = instance?.layout && resolveLayout(instance.layout);
      if (layout && !layout.standard) return new THREE.Box3();
      const next = layout?.framing.clone() ?? instance?.previewBounds?.().clone() ?? visibleSubjectBounds(subjectRoots);
      if (next.isEmpty()) return next;
      subjectPoints = layout || instance?.previewBounds ? [] : visibleSubjectPoints(subjectRoots);
      // GPU displacement is absent from CPU vertex positions. Include its motion
      // envelope instead of measuring one quiet frame and clipping the next.
      if (urp?.kernel === "rain") {
        const rain = new THREE.Box3(new THREE.Vector3(-1.4, -.87, -.9), new THREE.Vector3(1.42, .94, .9));
        next.union(rain);
        for (const x of [rain.min.x, rain.max.x])
          for (const y of [rain.min.y, rain.max.y])
            for (const z of [rain.min.z, rain.max.z]) subjectPoints.push(new THREE.Vector3(x, y, z));
      }
      const padding = urp?.kernel === "vat" || urp?.kernel === "skin" ? [.5, .8, .65]
        : urp?.kernel === "cloudshell" ? [.25, .25, .25]
        : urp?.kernel === "lightning" ? [.12, .25, .12]
        : undefined;
      subjectPadding.fromArray(padding ?? [0, 0, 0]);
      next.expandByVector(subjectPadding);
      return next;
    }
    function frameSubjects(reset = false, refreshBounds = false) {
      if (!instance || instance.previewModel || !spatialFraming) return false;
      const meadow = scene.userData.meadowView;
      if (meadow) {
        if (reset || subjectBounds.isEmpty()) {
          homeTarget.copy(meadow.target);
          subjectBounds.setFromCenterAndSize(homeTarget, new THREE.Vector3(1,1,1));
          orbit.target.copy(homeTarget);
          cam.position.copy(meadow.eye);
          cam.fov = 53;
          cam.near = .045;
          cam.far = 280;
          orbit.minDistance = 1.1;
          orbit.maxDistance = 32;
          cam.updateProjectionMatrix();
          orbit.update();
          trackedCenter = undefined;
        }
        return true;
      }
      const initial = subjectBounds.isEmpty() || reset;
      const next = initial || refreshBounds ? readSubjectBounds() : subjectBounds;
      if (next.isEmpty()) return false;
      const damping = orbit.enableDamping;
      orbit.enableDamping = false;
      orbit.update();
      const view = initial || !inspecting ? instance.interactionView?.(cam.aspect) : undefined;
      let distance: number;
      if (view) {
        homeTarget.copy(view.target);
        orbit.target.copy(homeTarget);
        cam.position.copy(view.eye);
        cam.fov = view.fov;
        distance = view.eye.distanceTo(view.target);
      } else {
        const bearing = initial ? homeOffset.clone() : cam.position.clone().sub(orbit.target);
        const zoom = initial ? 1 : bearing.length() / Math.max(.0001,
          perspectiveSubjectDistance(subjectBounds, bearing, subjectAspect, cam.fov, subjectPoints, subjectPadding));
        const pan = initial ? new THREE.Vector3() : orbit.target.clone().sub(homeTarget);
        homeTarget.copy(next.getCenter(new THREE.Vector3()));
        orbit.target.copy(homeTarget).add(pan);
        distance = perspectiveSubjectDistance(next, bearing, cam.aspect, cam.fov, subjectPoints, subjectPadding);
        cam.position.copy(orbit.target).addScaledVector(bearing.normalize(), distance * zoom);
      }
      orbit.minDistance = Math.max(.01, distance * .08);
      orbit.maxDistance = distance * 12;
      // Preserve depth precision on metre-scale surfaces, including a board
      // seen from far away when the full map must fit a portrait screen.
      const near = (instance.interactionView || urp?.kernel === "sspr" || urp?.kernel === "ssr") ? .065 : .001;
      fitClipping(distance, Math.max(near, next.getSize(new THREE.Vector3()).length() * .001));
      orbit.update();
      orbit.enableDamping = damping;
      subjectBounds.copy(next); subjectAspect = cam.aspect;
      trackedCenter = undefined;
      studio.resetHistory();
      requestDraw();
      return true;
    }
    // Preserve the inspection angle as the pane changes shape. Wide subjects
    // need additional distance when the horizontal field of view narrows.
    function resize() {
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.clientHeight);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      if (
        w === renderWidth &&
        h === renderHeight &&
        renderer.getPixelRatio() === pixelRatio
      )
        return;
      requestDraw();
      renderWidth = w;
      renderHeight = h;
      renderer.setDrawingBufferSize(w, h, pixelRatio);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      studio.resize(w, h, pixelRatio);
      if (instance?.previewModel) { frameModels(); return; }
      if (frameSubjects()) return;
      // Panini keeps its horizontal FOV on portrait screens. Pulling its
      // camera back would move the reference spheres away from the edges.
      const referenceAspect = crimson || entry.slug === "panini-projection" ? 0 : entry.category === "game-feel" ? 1.52 : 0.95;
      const nextFit = Math.max(1, referenceAspect / cam.aspect);
      if (fit !== nextFit && cam.position.distanceToSquared(orbit.target) > 0) {
        cam.position
          .sub(orbit.target)
          .multiplyScalar(nextFit / fit)
          .add(orbit.target);
        orbit.update();
      }
      fit = nextFit;
    }
    function moveFocus(next: Three.Vector3) {
      shift.subVectors(next, orbit.target);
      cam.position.add(shift);
      orbit.target.copy(next);
    }
    function subjectCenter() {
      if (instance?.previewModel) return (instance.previewBounds?.() ?? instance.previewModel.bounds).getCenter(target);
      if (!subjectBounds.isEmpty() || !instance?.orbitAnchor || occlusionStudy) return target.copy(homeTarget);
      instance.orbitAnchor.getWorldPosition(target);
      target.y = Math.max(studio.floorY + .16, target.y);
      return target;
    }
    function followSubject() {
      if (instance?.previewModel) return;
      if (!inspecting || !instance?.orbitAnchor || occlusionStudy) return;
      const center = subjectCenter();
      if (!trackedCenter) {
        trackedCenter = center.clone();
        moveFocus(center);
        return;
      }
      // Apply only the subject's displacement so a manual pan survives the next frame.
      shift.subVectors(center, trackedCenter);
      orbit.target.add(shift);
      cam.position.add(shift);
      trackedCenter.copy(center);
    }
    const modelHint = hasMouse
      ? t("Drag left or right to turn the model", "按住左键左右拖动旋转模型") + panHint + t(" · Scroll to zoom", " · 滚轮缩放")
      : orbitHint;
    function updateModelHint() {
      if (!modelRotation) return;
      const dragCloth = hasMouse && urp?.kernel === "fur" && instance?.previewModel?.model === "cloth";
      $("#stage-hint").textContent = dragCloth
        ? t("Drag the fabric to lift it · Drag the background to turn", "拖动绒布提起，松手落下 · 拖动空白处旋转") + panHint + t(" · Scroll to zoom", " · 滚轮缩放")
        : tapHint ? tapHint + " · " + modelHint : modelHint;
    }
    function setMode(next: boolean) {
      if (interactive && !next && instance?.orbitAnchor) moveFocus(homeTarget);
      inspecting = !interactive || next;
      trackedCenter = undefined;
      if (orbit.domElement === canvas) orbit.enabled = inspecting && !imageReference;
      orbit.enableDamping = inspecting && !capture;
      followSubject();
      canvas.dataset.orbit = String(orbit.enabled);
      stage.dataset.mode = imageReference ? "image" : inspecting ? "orbit" : "interact";
      if (!interactive) {
        updateModelHint();
        return;
      }
      overlay.classList.add("input-layer");
      overlay.inert = inspecting;
      instance?.setInputEnabled?.(!inspecting);
      $("#mode-orbit").setAttribute("aria-pressed", String(inspecting));
      $("#mode-interact").setAttribute("aria-pressed", String(!inspecting));
      $("#stage-hint").textContent = inspecting
        ? modelRotation ? modelHint : orbitHint
        : entry.interaction ? localized(entry.interaction, lang) + (fixedView() ? "" : panHint)
        : entry.category === "tool"
          ? t("Drag to paint", "拖动绘制") + panHint
          : t("Tap or press Space to jump", "轻触或按空格跳跃") + panHint;
      orbit.update();
    }
    function setHome() {
      orbit.autoRotate = false;
      if (instance?.previewModel) { instance.update(time, 0); frameModels(true); return; }
      // Drain residual drag inertia before restoring the saved framing.
      orbit.enableDamping = false;
      orbit.update();
      if (instance?.homeOffset) homeOffset.copy(instance.homeOffset);
      else if (occlusionStudy) homeOffset.set(2.17, 1.46, 2.87);
      else if (entry.category === "game-feel") homeOffset.set(0.85, 1.08, 4.98);
      else if (entry.category === "tool") homeOffset.set(0.72, 1.1, 3.65);
      else homeOffset.set(2.6, 1.7, 3.4);
      if (frameSubjects(true)) {
        orbit.enableDamping = inspecting && !capture;
        return;
      }
      orbit.target.copy(homeTarget);
      cam.position.copy(homeOffset).multiplyScalar(fit).add(homeTarget);
      trackedCenter = undefined;
      followSubject();
      orbit.update();
      orbit.enableDamping = inspecting && !capture;
    }
    rememberCamera = () => {
      const mode = inspecting, target = orbit.target.clone(), position = cam.position.clone();
      const angle = modelRotation?.snapshot();
      return () => {
        modelRotation?.restore(angle ?? null);
        setMode(mode);
        orbit.autoRotate = false;
        orbit.enableDamping = false;
        orbit.update();
        orbit.target.copy(target);
        cam.position.copy(position);
        orbit.update();
        orbit.enableDamping = inspecting && !capture;
      };
    };
    resetCamera = () => {
      modelRotation?.restore(savedQuery.get("angle"));
      setMode(!interactive || savedQuery.get("mode") === "orbit");
      setHome();
      restoreOrbit(savedQuery);
    };
    let alive = true;
    dispose = (reuse = false) => {
      if (!alive) return;
      alive = false;
      runtime.stop();
      const clean = releaseAll([
        () => orbit.removeEventListener("change", requestDraw),
        () => orbit.dispose(), () => kit.dispose(), () => maps.dispose(),
        () => textures?.dispose(), () => animationUI?.dispose(),
        () => removeModelControl?.(), () => pendingModel?.dispose(),
        () => roam?.dispose(), () => instance?.dispose(),
        () => referenceInput?.dispose(), () => historyEvents.abort(), () => studio.dispose(),
      ]);
      runtime.dispose(reuse && clean);
    };
    resize();
    setHome();
    const studioObjects = new Set(scene.children);
    if (nativeSubject)
      pendingModel = await acquireForPage(pageEvents.signal, (await import("./preview-model")).createPreviewModel());
    pageEvents.signal.throwIfAborted();
    if (renderer instanceof THREE.WebGLRenderer && baseline) {
      instance = await acquireForPage(pageEvents.signal, demo.createDemo({
        THREE,
        renderer,
        scene,
        camera: cam,
        orbit,
        canvas,
        container: overlay,
        lang: sourceLanguage(lang),
        localize: t,
        cameraManagedByHost: true,
        requestDraw,
        setPostEffect: baseline.setPostEffect,
        previewModel: pendingModel,
      }));
      pendingModel = undefined;
      if (imageReference && !urp) referenceInput = await acquireForPage(pageEvents.signal, referenceImages.createPostReferenceImage(renderer, scene));
    } else if (nodes && urp?.kernel === "pbr") {
      const { createPbrPreview } = await import("../urp/pbr-preview");
      pageEvents.signal.throwIfAborted();
      instance = await acquireForPage(pageEvents.signal, createPbrPreview(scene, urp, nodes.createNodePbr));
    } else if (nodes && urp) {
      const [{ createPatternPreview }, { nodePattern }] = await Promise.all([
        import("../urp/pattern-preview"), import("../rendering/node-pattern"),
      ]);
      pageEvents.signal.throwIfAborted();
      instance = await acquireForPage(pageEvents.signal, createPatternPreview(scene, urp, nodePattern));
    } else if (nodes && pendingModel && entry.slug === "mesh-particles") {
      const [{ createDemo }, { nodeParticles }] = await Promise.all([
        import("../../skills/mesh-particles/src/index"), import("../rendering/node-particles"),
      ]);
      pageEvents.signal.throwIfAborted();
      instance = { ...createDemo({ THREE, scene, camera: cam, canvas, orbit, requestDraw, lang: sourceLanguage(lang), previewModel: pendingModel }, nodeParticles),
        previewModel: pendingModel };
      pendingModel = undefined;
    } else throw Error("Unsupported node preview");
    if (imageReference) {
      focusButton.hidden = true;
      $("#stage-hint").textContent = t("Adjust the parameters to compare the image", "调整参数，观察画面变化");
    }
    if (instance.homeOffset && !instance.previewModel) setHome();
    tonalRanges = studio.tonalRanges;
    applySettings();
    const interaction = initialURL.searchParams.get("preview.interaction");
    if (paused && interaction) instance.interactionState?.restore(interaction);
    instance.update(time, 0);
    subjectRoots.push(...scene.children.filter(object => !studioObjects.has(object)));
    if (!instance.previewModel) setHome();
    if (scene.userData.meadowView) {
      const { explore } = await import("./meadow");
      if (!alive) return;
      roam = await explore(scene.userData.meadowView, orbit, canvas, requestDraw, next => {
        parameterEdits.batch(() => {
          for (const [key, value] of Object.entries(next)) setValue(key, value);
        });
        setForm();
        sync();
        kit.refresh();
      });
      if (!alive) { roam.dispose(); return; }
      $("#stage-hint").textContent = localized(roam.interactionHint, lang);
    }
    if (instance.previewModel) {
      const model = instance.previewModel;
      await restoreLocalModel(collection + ":" + effectId, model);
      if (!alive) return;
      scene.userData.previewModel = model.state;
      const changed = () => {
        instance!.update(time, 0);
        updateModelHint();
        frameModels();
        refreshPlayback();
        animationUI?.refresh();
        updatePrompt();
        requestDraw();
      };
      animationUI = mountPreviewAnimationControls($("#preview-controls"), model, parameterEdits, changed);
      removeModelControl = registerPreviewModelControl(canvas, {
        initial: model.defaultModel, controller: model, apply(id) { model.setModel(id); changed(); },
      });
      instance.update(time, 0);
      frameModels(true);
    }
    groupParameterRows($("#preview-controls"), { prefix: "preview", kind: "scene" });
    mountStudioPanel($("#scene-settings"), canvas, { embedded: true, history: parameterEdits,
      extraSettings: {
        canReset: () => hasChanges(previewControls) || Boolean(animationUI?.hasChanges()),
        reset: () => { resetControls(previewControls); animationUI?.reset(); },
      },
    });
    restorePreviewAnimationSnapshot(initialURL.searchParams, instance.previewModel, instance.timeline?.modelTime?.(time) ?? time);
    instance.update(time, 0);
    refreshGroups();
    updatePrompt();
    const subjects = scene.children.filter(object => !studioObjects.has(object));
    // Weather and the black hole's shared brush noise are simulation inputs.
    // Character maps are owned and released by the selected companion.
    textures = bladeShot || imageReference || roam || foil || entry.slug === "rainbow-black-hole" ? undefined : mountMaterialTextures($("#effect-parameters"), subjects, urp?.kernel ?? entry.slug, maps);
    if (instance.surfacePresets) surfacePreset = mountSurfacePresets($("#effect-parameters"), instance.surfacePresets, parameterEdits, () => {
      instance!.update(time, 0); frameModels(); requestDraw(); updatePrompt(); kit.refresh();
    });
    parameterEdits.refresh();
    if (imageReference) maps.bindReference(canvas);
    if (textures || imageReference) {
      await restoreTextures(collection + ":" + effectId, maps);
      if (!alive) return;
      parameterEdits.refresh();
      refreshGroups();
      if (textures && entry.slug === "mesh-painter") {
        // Painting and clearing both update the canvas texture outside the inspector.
        stage.addEventListener("pointerup", textures.refresh, eventOptions);
        stage.addEventListener("click", textures.refresh, eventOptions);
        stage.addEventListener("pointercancel", textures.refresh, eventOptions);
      }
    }
    if (bladeShot) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)");
      reduced.addEventListener("change", () => {
        if (reduced.matches) {
          paused = true;
          updatePause();
          sync();
          requestDraw();
        }
      }, eventOptions);
      window.addEventListener("keydown", e => {
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
        const step = e.code === "ArrowLeft" || e.code === "ArrowRight";
        const field = e.target instanceof Element ? e.target.closest("input,textarea,select,button,a,summary,[contenteditable]") : null;
        // A toggle may retain focus while inspecting a pose. Preserve native arrow keys for sliders.
        const stepControl = strike && step && (field === pause || field === attackSound?.button ||
          field?.id === pid(strike.toggle) || field?.id === pid("shot") || field?.id === pid("target") ||
          hitControls.some(key => field?.id === pid(key)));
        if (field && !stepControl) return;
        const duration = instance?.timeline?.duration;
        if (!duration) return;
        if (e.code === "Space") {
          e.preventDefault();
          if (!e.repeat) pause.click();
          return;
        }
        if (crimson && e.code === "KeyV" && !e.repeat) {
          setValue("shot", values.shot === "wide" ? "follow" : "wide");
          setForm();
        } else if (e.code === "Home") {
          time = 0;
          setHome();
        } else if (step) {
          paused = true;
          const fps = strike ? 30 : 60;
          const length = Math.round(duration * fps);
          time = (Math.round(time * fps) + length + (e.code === "ArrowLeft" ? -1 : 1)) % length / fps;
        } else return;
        e.preventDefault();
        if (strike) studio.resetHistory();
        updatePause();
        sync(e.code === "Home");
        requestDraw();
      }, eventOptions);
    }
    if (instance.timeline || rift) {
      const replay = document.createElement("button");
      replay.type = "button";
      setIconAction(replay, "replay", t("Replay", "重播"));
      const restart = () => {
        attackSound?.onPlay();
        if (rift || entry.elemental) instance?.resetInteraction?.();
        if (rift && values.speed === 0) {
          setValue("speed", 1);
          setForm();
        }
        time = 0;
        paused = false;
        studio.resetHistory();
        updatePause();
        sync();
        requestDraw();
      };
      replay.onclick = restart;
      if (tapReplay || bladeShot) {
        let start: PointerEvent | undefined;
        canvas.addEventListener("pointerdown", e => { start = !e.defaultPrevented && e.isPrimary && e.button === 0 ? e : undefined; }, eventOptions);
        canvas.addEventListener("pointermove", e => {
          if (start?.pointerId === e.pointerId && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) >= 5)
            start = undefined;
        }, eventOptions);
        canvas.addEventListener("pointercancel", () => { start = undefined; }, eventOptions);
        canvas.addEventListener("pointerup", e => {
          if (start?.pointerId === e.pointerId && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 5) {
            if (bladeShot) pause.click();
            else restart();
          }
          start = undefined;
        }, eventOptions);
      }
      pause.after(replay);
      if (strike?.sound && !capture) {
        const loadTrack = attackTracks[`../../skills/${entry.slug}/assets/attack.wav`];
        if (!loadTrack) throw Error("Missing attack track for " + entry.slug);
        const loadTarget = attackTracks[`../../skills/${entry.slug}/assets/target.wav`];
        const [{ mountAttackSound }, url, targetUrl, forms] = await Promise.all([
          import("../ui/attack-sound"), loadTrack(), loadTarget?.(),
          waterStrike ? import("../../skills/water-strike/src/sound") : undefined,
        ]);
        pageEvents.signal.throwIfAborted();
        waterAudio = forms;
        attackSound = mountAttackSound(canvas, t, forms && isWaterForm(values.form) ? forms.waterTrack(values.form) : url, targetUrl);
        replay.after(attackSound.button);
        runtime.defer(attackSound.dispose);
      }
    }
    // A subject's internal lens pass is part of the subject, not a screen filter lesson.
    if ((baseline?.hasPostEffect() && entry.slug !== "rainbow-black-hole" && !bladeShot) || (!urp && (entry.category === "post-process" || entry.slug === "msaa"))) {
      comparison = mountImageComparison(stage, $(".player-actions"), split => {
        baseline?.setComparison(split);
        requestDraw();
      }, { imageReference, shareSplit: entry.slug === "lens-flare" || entry.slug === "vignette" });
      historyEvents.signal.addEventListener("abort", comparison.dispose, { once: true });
    }
    if (instance.staticPreview || (urp && instance.previewModel)) {
      $("#scene-settings").addEventListener("studiosettingschange", refreshPlayback, eventOptions);
      refreshPlayback();
    }
    let layout = instance.layout, studioBounds = instance.studioBounds, ground = instance.groundY;
    function attachLayout() {
      const kind = presentationKind(urp?.kernel ?? entry.slug, {
        layout, fullscreen: imageReference, independent: !!scene.userData.meadowView,
      });
      canvas.dataset.effectLayout = kind;
      const placement = layout && resolveLayout(layout);
      baseline?.useStandardStage(kind !== "fullscreen" && (placement?.standard ?? true));
      if (placement && !placement.standard) return;
      // A fixed contact plane can still have an explicit stage footprint when
      // the visible geometry is generated entirely in the vertex shader.
      studio.attachSubject(undefined, placement?.studioBounds ?? studioBounds, placement ? placement.groundY : ground);
    }
    attachLayout();
    // These native demos put the subject first. The MatCap swatch is an
    // independent camera-facing reference and must not rotate with it.
    const nativeModel = !urp && ["mesh-particles", "mesh-painter", "matcap-lookdev",
      "fresnel-rim", "triplanar-mapping", "noise-dissolve", "flow-map"].includes(entry.slug);
    const rotationTarget = nativeModel ? subjectRoots[0] : instance.rotationTarget;
    if (rotationTarget && !roam && !imageReference) {
      modelRotation = mountModelRotation(canvas, orbit, rotationTarget, {
        enabled: () => inspecting, start: startInspection,
        invalidate() { studio.resetHistory(); requestDraw(); },
      });
      historyEvents.signal.addEventListener("abort", modelRotation.dispose);
      modelRotation.restore(initialURL.searchParams.get("angle"));
      if (interactive && hasMouse) $("#mode-orbit").textContent = t("Rotate", "旋转");
    }
    setMode(inspecting);
    function savedVector(query: URLSearchParams, key: string) {
      const parts = query.get(key)?.split(",");
      if (parts?.length !== 3 || parts.some(p => !p.trim())) return;
      const xyz = parts.map(Number);
      return xyz.every(Number.isFinite) ? new THREE.Vector3().fromArray(xyz) : undefined;
    }
    function restoreOrbit(query: URLSearchParams) {
    if (fixedView()) return;
    const rawOrbit = savedVector(query, "orbit"), rawFocus = savedVector(query, "focus");
    if (rawOrbit) {
      shift.subVectors(rawOrbit, rawFocus ?? orbit.target);
      if (shift.lengthSq() > .0001 && Number.isFinite(shift.lengthSq())) {
        if (rawFocus) {
          if (interactive && trackedCenter) {
            const pan = savedVector(query, "pan");
            if (pan) orbit.target.copy(trackedCenter).add(pan);
          } else if (tide && query.get("preview.stage") !== "studio") {
            // Lake links stored orbit as a zoom around the origin, with a
            // reference radius of six. Rebase that view on the framed cut.
            const bearing = cam.position.clone().sub(homeTarget);
            shift.multiplyScalar(bearing.length() / 6);
            const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), bearing.normalize());
            shift.applyQuaternion(turn);
            orbit.target.copy(homeTarget).add(rawFocus.applyQuaternion(turn));
          } else {
            orbit.target.copy(rawFocus);
            if (tide) {
              // Preserve the saved zoom relative to the full arc, just as
              // frameSubjects does when resizing an already open preview.
              const aspect = Number(query.get("preview.aspect"));
              if (Number.isFinite(aspect) && aspect > 0 && aspect !== cam.aspect) {
                const fitAt = (a: number) => perspectiveSubjectDistance(subjectBounds, shift, a, cam.fov);
                shift.multiplyScalar(fitAt(cam.aspect) / fitAt(aspect));
              }
            }
          }
        }
        // The spread hem spans 81% of the saved 16:9 shot. Keep a margin
        // for wind on narrower canvases without overriding a shared close-up.
        if (urp?.kernel === "fur" && instance?.previewModel?.model === "cloth" &&
            query.get("orbit") === savedQuery.get("orbit") && query.get("focus") === savedQuery.get("focus")) {
          // The front hem is about two thirds of the way to the focus point.
          const widthScale = Math.max(1, 1.6 / cam.aspect);
          shift.multiplyScalar(1 + (widthScale - 1) * 2 / 3);
        }
        shift.clampLength(orbit.minDistance, orbit.maxDistance);
        includeOrbitAngle(orbit, shift);
        cam.position.copy(orbit.target).add(shift);
        orbit.update();
      }
    }
    }
    restoreOrbit(initialURL.searchParams);
    if (foil) foil.mountPrintTools({
      instance, orbit, canvas, stage, signal: historyEvents.signal, printView, capture, t,
      changed() { studio.resetHistory(); requestDraw(); sync(true); updatePrompt(); },
      motion(still) { paused = still; updatePause(); sync(); requestDraw(); },
    });
    kit.refresh();
    updatePrompt();
    focusButton.disabled = false;
    focusButton.addEventListener("click", () => {
      const center = roam?.center ?? subjectCenter();
      focusStudioOrbit(orbit, center);
      trackedCenter?.copy(center);
      studio.resetHistory();
      if (new URL(location.href).searchParams.has("orbit")) sync(true);
    }, eventOptions);
    const captureOffset = cam.position.clone().sub(orbit.target);
    if (interactive) {
      $("#mode-orbit").addEventListener("click", () => {
        setMode(true);
        sync();
      });
      $("#mode-interact").addEventListener("click", () => {
        setMode(false);
        if (fixedView()) setHome();
        sync();
      });
    }
    runtime.observeSize(stage, () => {
      resize();
      updatePrompt();
    });
    const renderStudio = (draw?: () => void) => {
      if (draw && baseline) baseline.render(draw);
      else studio.render();
    };
    let lastMetrics = 0;
    const monitor = runtime.performance({ scene, camera: cam, focus: orbit.target, invalidate: requestDraw,
      geometry: !imageReference && entry.category !== "game-feel" && entry.category !== "tool", buffers: baseline?.diagnosticBuffers });
    function draw(dt: number, now: number, skipIdle = false, flew = false) {
      modelRotation?.update();
      const cycle = dissolve && values.view === "material" && !paused && !capture;
      if (cycle) {
        const threshold = Math.round(100*(.5+.5*Math.sin(sweepPhase+(time-sweepStart)*.85)))/100;
        if (threshold !== values.threshold) {
          values.threshold = threshold;
          instance!.set({ ...values });
          $<HTMLInputElement>("#control-threshold").value = String(threshold);
          refreshFields.get("threshold")?.();
          updatePrompt();
        }
      }
      if (orbit.enabled && !flew) {
        const wasTurning = orbit.autoRotate;
        orbit.autoRotate = !instance?.previewModel && !userOrbit && !capture && !paused && dt > 0 &&
          (staticShowcase || (dissolve && values.view !== "material"));
        const damping = orbit.enableDamping;
        // Settle automatic rotation on pause so a divider drag cannot move the camera.
        if (wasTurning && paused) orbit.enableDamping = false;
        orbit.update(dt);
        orbit.enableDamping = damping;
      }
      if (skipIdle && (paused || staticFrame) && !redraw && !studio.needsSamples()) return;
      redraw = false;
      monitor.render(() => {
        roam?.update(dt, paused);
        instance!.update(time, dt);
        // Animated demos can replace their motion bounds when the user changes scale.
        if (instance!.layout !== layout || instance!.studioBounds !== studioBounds || instance!.groundY !== ground) {
          const oldLayout = layout;
          layout = instance!.layout;
          studioBounds = instance!.studioBounds;
          ground = instance!.groundY;
          attachLayout();
          if (oldLayout !== layout && (!layout || "motion" in layout)) {
            if (instance!.previewModel) frameModels();
            else frameSubjects(false, true);
          }
          studio.resetHistory();
        }
        if (instance!.previewModel && instance!.previewModel.version !== modelVersion) frameModels();
        followSubject();
        scene.userData.studioTime = time;
        scene.userData.studioPaused = paused || staticFrame;
        if (instance!.renderShot) instance!.renderShot(cam, orbit.target, renderStudio);
        else renderStudio();
      });
      if (instance!.metrics && (paused || capture || now - lastMetrics > 240)) {
        const value = instance!.metrics!();
        // Standalone demos keep their bilingual API; the site localizes visible readouts.
        metrics.textContent = translate(value, undefined, lang);
        metrics.hidden = !value;
        lastMetrics = now;
      }
      if (stage.dataset.ready !== "true") {
        stage.dataset.ready = "true";
        // The poster stays above the canvas until the first real frame is rendered.
        // CSS then removes it from view, including when motion is disabled.
        message.hidden = true;
        markPreviewReady(defaultsKey);
      }
    }
    function frame(now: number, elapsed: number) {
      if (!alive) return;
      try {
        const dt = Math.min(0.06, elapsed);
        const flew = flight.update(dt);
        const running = !paused && !staticFrame;
        if (running) {
          const timeline = instance?.timeline;
          // Seekable attacks follow real elapsed time with their audio.
          // Keep the bounded simulation step for physics and the orbit camera.
          time = timeline ? timeline.advance(time, strike ? elapsed : dt) : time + dt;
          if (timeline && time >= timeline.duration) {
            paused = true;
            updatePause();
            sync();
            requestDraw();
          }
        }
        attackSound?.sync(time, !paused && running, Number(values.playRate), values.target !== false);
        draw(running ? dt : 0, now, true, flew);
      } catch (error) {
        console.error(error);
        if (usingNodes) recoverBaseline();
        dispose();
        fallback();
      }
    }
    // Keep the lease alive while Three restores the same context and uniforms.
    // Preserve the existing non-interactive preview if the browser cannot recover.
    let recoveryTimer: number | undefined;
    canvas.addEventListener("webglcontextlost", () => {
      recoveryTimer = window.setTimeout(() => {
        dispose();
        fallback();
      }, 8000);
    }, { signal: runtime.signal });
    const cancelRecovery = () => window.clearTimeout(recoveryTimer);
    canvas.addEventListener("webglcontextrestored", cancelRecovery, { signal: runtime.signal });
    runtime.defer(cancelRecovery);
    if (capture) {
      Object.assign(window, {
        __atlasCapture: async (
          seconds: number,
          params?: Values,
          orbitOffsetRadians?: number,
        ) => {
          if (params) {
            values = { ...values, ...params };
            setForm();
          }
          const dt = Math.max(0, seconds - time);
          if (strike && seconds !== time) studio.resetHistory();
          time = seconds;
          resize();
          if (
            entry.category === "material" &&
            typeof orbitOffsetRadians === "number" &&
            Number.isFinite(orbitOffsetRadians)
          ) {
            cam.position
              .copy(captureOffset)
              .applyAxisAngle(axisY, orbitOffsetRadians)
              .add(orbit.target);
            orbit.update();
          }
          draw(dt, performance.now());
        },
      });
    }
    await baseline?.settleEnvironment();
    if (pageDisposed || historyEvents.signal.aborted) return { dispose: disposePage, release: releaseIdlePreviewRuntime };
    draw(0, performance.now());
    removeDefaultsAdmin = mountPreviewDefaultsAdmin($(".preview-inspector"), defaultsKey, lang,
      () => delivery().state.url, entry.controls.map(c => c.key), () => maps.files().length > 0 || Boolean(instance?.previewModel?.localModelFile) || canvas.dataset.previewImageId === "local");
    if (!capture) runtime.startFrames(frame);
  } catch (error) {
    if (pageDisposed && error === pageEvents.signal.reason) return;
    console.error(error);
    if (pageDisposed) return;
    if (usingNodes) recoverBaseline();
    dispose();
    fallback();
  }
  return { dispose: disposePage, release: releaseIdlePreviewRuntime };
}
