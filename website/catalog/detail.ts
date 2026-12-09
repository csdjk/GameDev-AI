import {
  base,
  repo,
  sourceRepo,
  terms,
  lang,
  t,
  esc,
  imageURL,
  cardClipURL,
  readValues,
  copyText,
} from "./data";
import { makeRecipePrompt, renderPromptTemplate } from "./effect-brief";
import { showFilmNavigation } from "./film-navigation";
import { showDetailTags } from "./detail-tags";
import { categories, urpGroup } from "./effect-tags";
import { effectSkillPackages } from "./effect-delivery";
import { cardCoverURL, savedCard } from "./card-overrides";
import { recordEffectCopy } from "./heat";
import { galleryManagerURL, localGalleryEditor } from "../ui/navigation";
import { showCopyFeedback } from "../ui/feedback";
import type { Entry, Values, Control } from "./data";
import type * as Three from "three";
import { tapHintFor } from "../urp/tap-hints";
import type { UrpEntry } from "../urp/catalog";
import { galleryReturnURL } from "./study-route";
import { mountStudioPanel, studioPromptSuffix } from "./studio-panel";
import type { StudioPostEffect } from "./studio-post";
import { mountParameterGroups } from "../ui/parameter-groups";
import { bindNumberEntry } from "../ui/number-entry";
import { bindHexEntry } from "../ui/hex-entry";
type Context = {
  THREE: typeof Three;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  renderer: Three.WebGLRenderer;
  canvas: HTMLCanvasElement;
  container: HTMLDivElement;
  cameraManagedByHost: boolean;
  setPostEffect(effect?: StudioPostEffect): void;
  lang: "zh" | "en";
};
type Demo = {
  set: (params: Values) => void;
  update: (time: number, delta?: number) => void;
  dispose: () => void;
  metrics?: () => string;
  setInputEnabled?: (enabled: boolean) => void;
  orbitAnchor?: Three.Object3D;
  resetInteraction?: () => () => void;
};
type Module = { createDemo: (ctx: Context) => Demo | Promise<Demo> };
const modules = import.meta.glob<Module>("../../skills/*/src/index.ts");
const prompts = import.meta.glob<string>("../../skills/*/prompts/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
});
function makePrompt(entry: Entry, values: Values) {
  if (entry.method && entry.checks) {
    return makeRecipePrompt({ ...entry, method: entry.method, checks: entry.checks }, values, lang);
  }
  const defaults = Object.fromEntries(entry.controls.map(control => [control.key, control.default]));
  const template = prompts[`../../skills/${entry.slug}/prompts/${lang}.md`] || "";
  return renderPromptTemplate(template, { ...defaults, ...values });
}
const pid = (key: string) => "control-" + key;
function controlMarkup(c: Control, values: Values) {
  const key = esc(c.key),
    label = esc(c.label[lang]),
    value = esc(values[c.key]),
    id = esc(pid(c.key));
  if (c.type === "range")
    return `<div class="control-row"><div class="control-label"><label for="${id}" title="${key}">${label}</label><input class="number-entry" type="number" id="${id}-value" aria-label="${label} ${t("value", "数值")}"></div><input data-key="${key}" id="${id}" type="range" min="${c.min ?? 0}" max="${c.max ?? 1}" step="${c.step ?? 0.01}" value="${value}"></div>`;
  if (c.type === "select")
    return `<div class="control-row"><label for="${id}" title="${key}">${label}</label><select data-key="${key}" id="${id}">${(c.options || []).map((o) => `<option title="${esc(o.value)}" value="${esc(o.value)}" ${String(o.value) === String(values[c.key]) ? "selected" : ""}>${esc(o.label[lang])}</option>`).join("")}</select></div>`;
  if (c.type === "toggle")
    return `<div class="control-row compact"><label for="${id}" title="${key}">${label}</label><input id="${id}" type="checkbox" class="switch" data-key="${key}" ${values[c.key] ? "checked" : ""}></div>`;
  return `<div class="control-row compact"><label for="${id}" title="${key}">${label}</label><span class="catalog-color-entry"><input id="${id}" data-key="${key}" type="color" value="${value}"><input type="text" class="catalog-hex" id="${id}-value" aria-label="${label} HEX" autocomplete="off" spellcheck="false" maxlength="7"></span></div>`;
}
export async function renderDetail(
  entry: Entry,
  render: (markup: string) => void,
) {
  // Older shares can request the former procedural ramp and its saved settings.
  const legacyFilmRamp = entry.slug === "thin-film" && new URLSearchParams(location.search).get("model") === "ramp";
  if (legacyFilmRamp) {
    entry = { ...entry,
      title: { zh: "程序虹彩色带", en: "Procedural Iridescence Ramp" },
      summary: { zh: "转动样球，用视角和厚度扰动改变色带取样位置。", en: "Orbit the sample and vary the thickness field to shift a procedural color ramp." },
      controls: entry.controls.filter(control => control.key !== "ior"),
      method: { zh: "以掠射角和局部厚度为坐标，采样三个通道相位错开的余弦色带。", en: "Use grazing angle and local thickness to sample three phase-shifted cosine ramps." },
      checks: { zh: "拖动镜头和改变厚度应移动色带。将厚度变化设为零可消除流痕。", en: "Orbit or vary thickness to shift the colors. Zero variation removes the streaks." },
    };
  }
  const urp = "sourcePath" in entry && "kernel" in entry ? entry as UrpEntry : undefined;
  const collection = urp ? "urp" : "skills";
  const effectId = urp?.id ?? entry.slug;
  const card = legacyFilmRamp ? undefined : savedCard(collection + ":" + effectId);
  if (card) entry = { ...entry, title: card.title ?? entry.title, summary: card.summary ?? entry.summary };
  document.title = entry.title[lang] + " · GameDev-AI";
  let values = readValues(entry);
  const interactive = !urp && (entry.category === "game-feel" || entry.category === "tool");
  const orbitHint = t(
    "Drag to orbit · Scroll or pinch to zoom",
    "拖动旋转 · 滚轮或双指缩放",
  );
  const tapHint = urp ? tapHintFor(urp.kernel, urp.variant)?.[lang]
    : entry.slug === "instanced-grass" ? t("Move over or tap the grass to part it", "移过或点按草地拨开草叶") : undefined;
  const sceneHint = tapHint ? tapHint + t(" · Drag to orbit", " · 拖动环绕") : orbitHint;
  const actionLabel =
    entry.category === "tool" ? t("Paint", "绘制") : t("Play", "试玩");
  const related = terms.filter(
    (term) =>
      entry.terms.includes(term.slug) || term.demos.includes(entry.slug) ||
      term.examples?.includes(urp ? "urp:" + urp.id : "skills:" + entry.slug),
  );
  const preview = (card?.image && cardCoverURL(card.image)) || (urp ? base + "effect-covers/urp/" + urp.id + ".webp" : imageURL(entry.slug));
  // These lesson controls change what the viewer demonstrates or how it is framed.
  const previewKeys = ({
    "coyote-time": ["delayMs"], "flow-map": ["view"], "matcap-lookdev": ["showMap"],
    "mesh-painter": ["turn"], "noise-dissolve": ["view"],
  } as Record<string, string[]>)[entry.slug] ?? [];
  const effectControls = entry.controls.filter(c => !previewKeys.includes(c.key));
  const previewControls = entry.controls.filter(c => previewKeys.includes(c.key));
  const backURL = galleryReturnURL();
  const original = urp
    ? "https://github.com/csdjk/LearnURP/blob/" + (await import("../urp/catalog")).urpRevision + "/" + urp.sourcePath.split("/").map(encodeURIComponent).join("/")
    : repo + "/tree/main/skills/" + entry.slug;
  render(`<a class="back" href="${esc(backURL)}">← ${t("Effect library", "效果馆")}</a>
    <section class="detail-head"><div class="detail-title"><h1>${esc(entry.title[lang])}</h1></div>
      ${lang === "zh" && entry.title.en !== entry.title.zh ? `<div class="effect-english-name" lang="en">${esc(entry.title.en)}</div>` : ""}
      <nav id="detail-tags" class="detail-tags"></nav><p>${esc(entry.summary[lang])}</p></section>
    <section class="workbench" aria-label="${t("Interactive preview", "交互预览")}"><div class="preview-main"><div id="preview-stage" class="preview-stage">
      <img id="poster" class="stage-poster" src="${esc(preview)}" alt="${esc(entry.title[lang])}">
      <canvas id="demo-canvas" aria-label="${esc(entry.title[lang])}"></canvas><div id="demo-layer"></div>
      <span id="preview-message" class="preview-message" role="status">${t("Loading preview…", "正在加载预览…")}</span>
    </div><div class="stage-bar">${interactive ? `<div class="view-modes" role="group" aria-label="${t("Preview mode", "预览模式")}"><button type="button" id="mode-interact" aria-pressed="true">${actionLabel}</button><button type="button" id="mode-orbit" aria-pressed="false">${t("Orbit", "环绕")}</button></div>` : ""}
      <div class="player-actions"><button id="pause" type="button">${t("Pause", "暂停")}</button><button id="reset" type="button">${t("Reset", "重置")}</button><button id="expand-stage" type="button" aria-haspopup="dialog" aria-controls="expanded-preview">${t("Expand", "放大预览")}</button></div>
      <span id="stage-hint">${interactive ? t("Interactive demo", "互动演示") : sceneHint}</span></div></div>
    <aside class="settings gd-rim" aria-label="${t("Preview settings and resources", "预览设置与资源")}">
      <div class="inspector-tabs gd-tab-rail" role="tablist" aria-label="${t("Inspector", "检查器")}">
        <button type="button" id="tab-parameters" role="tab" aria-selected="true" aria-controls="panel-parameters" tabindex="0">${t("Parameters", "参数")}</button>
        <button type="button" id="tab-resources" role="tab" aria-selected="false" aria-controls="panel-resources" tabindex="-1">${t("Prompt & files", "提示词与文件")}</button></div>
      <section class="inspector-pane" id="panel-parameters" role="tabpanel" aria-labelledby="tab-parameters">
        <div id="parameter-categories"></div>
        <div id="effect-parameters"><div id="controls" class="entry-controls">${effectControls.map((c) => controlMarkup(c, values)).join("")}</div>
          ${entry.slug === "noise-dissolve" ? `<p id="view-hint" class="prompt-note" hidden>${t("Choose Material in Preview scene to adjust the dissolve and its edge.", "在「预览场景」中将视图切回「材质」，即可调整溶解进度和边带。")}</p>` : ""}
          <div id="metrics" class="metrics" aria-live="off" hidden></div></div>
        <div id="scene-parameters"><div id="preview-controls" class="entry-controls">${previewControls.map((c) => controlMarkup(c, values)).join("")}</div><div id="scene-settings"></div></div>
      </section>
      <section class="inspector-pane" id="panel-resources" role="tabpanel" aria-labelledby="tab-resources" hidden>
        <p class="prompt-note">${t("The prompt includes your current preview settings.", "提示词会包含当前预览参数。")}</p>
        <details id="prompt-details"><summary>${t("Read the prompt", "查看完整提示词")}</summary><pre id="prompt-text"></pre></details>
        <div class="resource-files">${urp ? `${effectSkillPackages("urp", urp.id).map(slug =>
          `<a class="package-download" href="${base}${esc(slug)}.zip" download>${t("Download Skill", "下载 Skill")} · ${esc(slug)} ↓</a>`).join("")}<a href="${original}">${t("Source file", "效果源码")} ↗</a>` : `<a class="package-download" href="${base}${entry.slug}.zip" download>${t("Download skill ZIP", "下载 Skill 压缩包")} <span aria-hidden="true">↓</span></a>
        <a href="${original}">${t("Skill source", "Skill 源码")} <span aria-hidden="true">↗</span></a>
        <a class="clip-link" href="${cardClipURL(entry.slug)}">${t("Watch preview clip", "观看演示短片")} <span aria-hidden="true">↗</span></a>`}${localGalleryEditor ? `<a href="${esc(galleryManagerURL(lang, collection + ":" + effectId))}">${t("Manage this effect", "管理此效果")}</a>` : ""}</div></section>
      <div class="inspector-foot"><button id="copy-prompt" type="button" class="solid">${t("Copy prompt", "复制提示词")}</button>
      <button class="share" id="share" type="button">${t("Copy preview link", "复制预览链接")}</button>
      <span id="copy-status" class="gd-copy-announcement" role="status"></span>
      <input hidden readonly id="manual-url" aria-label="${t("Preview URL", "预览地址")}"></div></aside></section>
    <dialog id="expanded-preview" aria-label="${esc(entry.title[lang])}"></dialog>
    ${related.length ? `<section class="term-links"><h2>${t("Related terms", "关联术语")}</h2><div>${related.map((term) => `<a href="${base}terms/${term.slug}/">${esc(term.title[lang])} <span aria-hidden="true">↗</span></a>`).join("")}</div></section>` : ""}
    ${!urp && entry.sourcePaths?.length ? `<details class="sources"><summary>${t("Unity reference files", "Unity 原工程参考")}</summary><ul>${entry.sourcePaths.map((path) => `<li><a href="${sourceRepo}${path.split("/").map(encodeURIComponent).join("/")}">${esc(path)} ↗</a></li>`).join("")}</ul></details>` : ""}`);
  const $ = <E extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<E>(selector)!;
  if (!urp) showFilmNavigation($("#detail-tags"), "skills", entry.slug, lang);
  showDetailTags($("#detail-tags"), {
    collection: urp ? "urp" : "skills",
    kind: urp?.kind === "shadergraph" ? "graph" : urp?.kind ?? "skill",
    group: urp ? urpGroup(urp.sourcePath) : "", path: urp?.sourcePath ?? "",
    slug: entry.slug, category: entry.category in categories ? entry.category : "rendering", kernel: urp?.kernel,
  }, lang, card);
  const groups = mountParameterGroups($("#parameter-categories"), $("#effect-parameters"), $("#scene-parameters"), lang);
  const refreshGroups = () => groups.update(effectControls.length > 0, previewControls.length > 0 || Boolean($("#scene-settings").childElementCount));
  refreshGroups();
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
      : bindNumberEntry(editor, { min: c.min ?? 0, max: c.max ?? 1, step: c.step ?? .01 },
          () => Number(values[c.key]), apply, true);
    refreshFields.set(c.key, refresh);
    refresh();
  }
  const compactInspector = window.matchMedia("(max-width: 780px)");
  const actions = $(".inspector-foot");
  function positionActions() {
    // Keep reading and keyboard order aligned with the compact layout.
    const focused = document.activeElement;
    const restoreFocus = focused instanceof HTMLElement && actions.contains(focused);
    if (compactInspector.matches) $("#panel-parameters").before(actions);
    else $("#panel-resources").after(actions);
    if (restoreFocus) focused.focus({ preventScroll: true });
  }
  positionActions();
  compactInspector.addEventListener("change", positionActions);
  const tabs = [...document.querySelectorAll<HTMLButtonElement>(".inspector-tabs [role=tab]")];
  function selectTab(active: HTMLButtonElement) {
    for (const tab of tabs) {
      const selected = tab === active;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")!)!.hidden = !selected;
    }
    if (promptDetails.open && active.id === "tab-resources") writePrompt();
  }
  for (const tab of tabs) {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      let target: HTMLButtonElement;
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowRight": target = tabs[1 - tabs.indexOf(tab)]; break;
        case "Home": target = tabs[0]; break;
        case "End": target = tabs[tabs.length - 1]; break;
        default: return;
      }
      event.preventDefault();
      selectTab(target);
      target.focus();
    });
  }
  const stage = $("#preview-stage"),
    poster = $("#poster"),
    message = $("#preview-message"),
    canvas = $<HTMLCanvasElement>("#demo-canvas");
  const panel = $(".preview-main");
  const expand = $<HTMLButtonElement>("#expand-stage");
  const dialog = $<HTMLDialogElement>("#expanded-preview");
  const placeholder = document.createElement("div");
  function restorePanel() {
    if (dialog.open || !dialog.contains(panel)) return;
    placeholder.replaceWith(panel);
    expand.textContent = t("Expand", "放大预览");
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
    expand.textContent = t("Collapse", "收起预览");
    expand.setAttribute("aria-expanded", "true");
    dialog.showModal();
    expand.focus({ preventScroll: true });
  });
  dialog.addEventListener("close", restorePanel);
  const overlay = $<HTMLDivElement>("#demo-layer"),
    pause = $<HTMLButtonElement>("#pause"),
    metrics = $("#metrics");
  pause.hidden = entry.slug === "mesh-painter";
  const promptDetails = $<HTMLDetailsElement>("#prompt-details");
  const promptBody = $("#prompt-text"),
    initialURL = new URL(location.href);
  const capture = initialURL.searchParams.get("capture") === "1";
  if (capture) document.body.classList.add("capture");
  let time = Math.max(
    0,
    Math.min(86400, Number(initialURL.searchParams.get("time")) || 0),
  );
  const dissolve = entry.slug === "noise-dissolve";
  let paused = initialURL.searchParams.get("paused") === "1" ||
    (dissolve && initialURL.searchParams.has("threshold") && !initialURL.searchParams.has("paused"));
  let sweepStart = time, sweepPhase = 0;
  function resumeSweep() {
    sweepStart = time;
    sweepPhase = Math.asin(Math.min(1, Math.max(-1,(Number(values.threshold)-.5)*2)));
  }
  if (dissolve) resumeSweep();
  let userOrbit = initialURL.searchParams.has("orbit");
  const staticShowcase = !interactive && !dissolve && (urp
    ? !entry.controls.some(control=>control.key==="speed")
    : ["fresnel-rim","matcap-lookdev","thin-film","triplanar-mapping"].includes(entry.slug));
  let instance: Demo | undefined, camera: Three.PerspectiveCamera | undefined;
  let focus: Three.Vector3 | undefined;
  let inspecting =
    !interactive || initialURL.searchParams.get("mode") === "orbit";
  let resetCamera = () => {},
    rememberCamera: () => () => void = () => () => {},
    dispose = () => {};
  const reset = $<HTMLButtonElement>("#reset");
  let undoReset: (() => void) | undefined;
  function updateReset() {
    reset.textContent = undoReset ? t("Undo", "撤销") : t("Reset", "重置");
    reset.title = undoReset ? t("Undo preview reset", "撤销预览重置") : t("Reset preview", "重置预览");
    reset.setAttribute("aria-label", reset.title);
  }
  function clearUndo() {
    if (undoReset) { undoReset = undefined; updateReset(); }
  }
  updateReset();
  let promptDirty = true;
  function writePrompt() {
    if (!promptDirty) return;
    promptBody.textContent = makePrompt(entry, values) + studioPromptSuffix(lang);
    promptDirty = false;
  }
  function updatePrompt() {
    promptDirty = true;
    if (promptDetails.open && !$("#panel-resources").hidden) writePrompt();
  }
  promptDetails.addEventListener("toggle", () => { if (promptDetails.open) writePrompt(); });
  $("#scene-settings").addEventListener("studiosettingschange", updatePrompt);
  function updateViewControls() {
    if (!dissolve) return;
    const locked = values.view !== "material";
    for (const key of ["threshold", "edge", "edgeColor"]) {
      $<HTMLInputElement>("#" + pid(key)).disabled = locked;
      $<HTMLInputElement>("#" + pid(key) + "-value").disabled = locked;
    }
    $("#view-hint").hidden = !locked;
  }
  function updatePause() {
    pause.textContent = paused ? t("Resume", "继续") : t("Pause", "暂停");
    pause.setAttribute("aria-pressed", String(paused));
  }
  writePrompt();
  updatePause();
  updateViewControls();
  function sync(pushCamera = false) {
    const url = new URL(location.href);
    for (const control of entry.controls) {
      if (String(control.default) === String(values[control.key]) ||
          (dissolve && control.key === "threshold" && !paused && !pushCamera))
        url.searchParams.delete(control.key);
      else url.searchParams.set(control.key, String(values[control.key]));
    }
    if (paused) {
      url.searchParams.set("paused", "1");
      url.searchParams.set("time", time.toFixed(3));
    } else {
      if (pushCamera && dissolve && url.searchParams.has("threshold"))
        url.searchParams.set("paused", "0");
      else url.searchParams.delete("paused");
      url.searchParams.delete("time");
    }
    if (interactive) {
      if (inspecting) url.searchParams.set("mode", "orbit");
      else url.searchParams.delete("mode");
    }
    if (pushCamera && instance?.orbitAnchor && focus && inspecting)
      url.searchParams.set(
        "focus",
        focus
          .toArray()
          .map((v) => v.toFixed(3))
          .join(","),
      );
    else if (!instance?.orbitAnchor || !inspecting)
      url.searchParams.delete("focus");
    if (pushCamera) url.searchParams.set("lang", lang);
    if (pushCamera && camera)
      url.searchParams.set(
        "orbit",
        camera.position
          .toArray()
          .map((v) => v.toFixed(3))
          .join(","),
      );
    history.replaceState(history.state, "", url);
    return url.href;
  }
  function setForm() {
    for (const c of entry.controls) {
      const input = document.getElementById(pid(c.key)) as HTMLInputElement;
      if (c.type === "toggle") input.checked = Boolean(values[c.key]);
      else input.value = String(values[c.key]);
      refreshFields.get(c.key)?.();
    }
    instance?.set({ ...values });
    updateViewControls();
    updatePrompt();
  }
  $("#panel-parameters").addEventListener("change", event => {
    if ((event.target as HTMLElement).dataset.key) sync();
  });
  $("#panel-parameters").addEventListener("input", (event) => {
    const input = event.target as HTMLInputElement,
      key = input.dataset.key;
    if (!key) return;
    clearUndo();
    values[key] =
      input.type === "checkbox"
        ? input.checked
        : input.type === "range"
          ? Number(input.value)
          : input.value;
    refreshFields.get(key)?.();
    if (dissolve && key === "view") {
      updateViewControls();
      if (values.view === "material" && !paused) resumeSweep();
    }
    if (dissolve && key === "threshold") {
      paused = true;
      updatePause();
    }
    instance?.set({ ...values });
    updatePrompt();
  });
  pause.addEventListener("click", () => {
    clearUndo();
    paused = !paused;
    if (!paused) {
      if (dissolve) resumeSweep();
      userOrbit = false;
    }
    updatePause();
    sync();
  });
  reset.addEventListener("click", () => {
    if (undoReset) {
      undoReset();
      clearUndo();
      return;
    }
    const previous = { values: { ...values }, time, paused, userOrbit, sweepStart, sweepPhase };
    const previousURL = new URL(location.href);
    const restoreCamera = rememberCamera();
    const restoreInteraction = instance?.resetInteraction?.();
    undoReset = () => {
      values = previous.values;
      ({ paused, time, userOrbit, sweepStart, sweepPhase } = previous);
      setForm();
      restoreInteraction?.();
      restoreCamera();
      updatePause();
      const url = new URL(sync());
      for (const key of ["orbit", "focus"]) {
        const value = previousURL.searchParams.get(key);
        if (value !== null) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      history.replaceState(history.state, "", url);
    };
    updateReset();
    values = Object.fromEntries(entry.controls.map((c) => [c.key, c.default]));
    paused = false;
    time = 0;
    userOrbit = false;
    if (dissolve) resumeSweep();
    setForm();
    resetCamera();
    updatePause();
    const url = new URL(sync());
    url.searchParams.delete("orbit");
    url.searchParams.delete("focus");
    history.replaceState(history.state, "", url);
  });
  $("#copy-prompt").addEventListener("click", async () => {
    writePrompt();
    const text = promptBody.textContent;
    if (!text?.trim()) return;
    const ok = await copyText(text);
    if (ok) recordEffectCopy(collection + ":" + effectId);
    $("#manual-url").hidden = true;
    showCopyFeedback($("#copy-prompt"), ok, $("#copy-status"));
    if (!ok) {
      selectTab($<HTMLButtonElement>("#tab-resources"));
      $<HTMLDetailsElement>("#prompt-details").open = true;
      const range = document.createRange();
      range.selectNodeContents(promptBody);
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  });
  $("#share").addEventListener("click", async () => {
    const url = sync(true),
      ok = await copyText(url);
    showCopyFeedback($("#share"), ok, $("#copy-status"));
    const input = $<HTMLInputElement>("#manual-url");
    input.hidden = ok;
    if (!ok) {
      input.value = url;
      input.focus();
      input.select();
    }
  });
  function fallback() {
    stage.dataset.ready = "false";
    canvas.hidden = true;
    overlay.hidden = true;
    poster.hidden = false;
    message.hidden = false;
    message.textContent = urp
      ? t("Interactive preview unavailable. Explore the effect parameters and copy its prompt.", "当前设备无法启动交互预览，仍可调整参数并复制提示词。")
      : t(
      "Interactive preview unavailable.",
      "当前设备无法启动交互预览。",
    );
    const action = document.createElement("a");
    if (urp) {
      action.href = location.href;
      action.textContent = t("Retry preview", "重试预览");
      action.onclick = event => { event.preventDefault(); location.reload(); };
    } else {
      action.href = cardClipURL(entry.slug);
      action.textContent = t("Watch clip", "观看演示短片");
    }
    message.append(" ", action);
    pause.hidden = true;
    clearUndo();
    rememberCamera = () => () => {};
    resetCamera = () => {};
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      ".view-modes button",
    ))
      button.disabled = true;
  }
  try {
    const importer: (() => Promise<Module>) | undefined = urp
      ? async () => {
          const { createUrpEffect } = await import("../urp/effects");
          return { createDemo: (ctx) => createUrpEffect(ctx, urp) };
        }
      : modules["../../skills/" + entry.slug + "/src/index.ts"];
    if (!importer) throw Error("Demo module unavailable");
    const [THREE, orbitModule, { createStudio, createStudioCamera, configureStudioOrbit }, demo] = await Promise.all([
      import("three"),
      import("three/addons/controls/OrbitControls.js"),
      import("./studio"),
      importer(),
    ]);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      stencil: urp?.kernel === "outline" && urp.variant === 1,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: capture,
    });
    dispose = () => renderer.dispose();
    renderer.setClearColor(0x222426, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    camera = createStudioCamera();
    const cam = camera;
    const studio = createStudio(renderer, scene, cam, entry.slug);
    mountStudioPanel($("#scene-settings"), canvas, { embedded: true });
    refreshGroups();
    updatePrompt();
    dispose = () => {
      studio.dispose();
      renderer.dispose();
    };
    const orbit = new orbitModule.OrbitControls(cam, canvas);
    configureStudioOrbit(orbit, entry.category === "game-feel" ? .8 : 1.4, 18);
    orbit.enableDamping = !capture;
    orbit.autoRotateSpeed = .85;
    orbit.addEventListener("start", () => {
      clearUndo();
      userOrbit = true;
      orbit.autoRotate = false;
      if (!paused && (staticShowcase || (dissolve && values.view !== "material"))) {
        paused = true;
        updatePause();
        sync();
      }
    });
    focus = orbit.target;
    const homeTarget = new THREE.Vector3(0, interactive ? -0.04 : 0, 0);
    const homeOffset = new THREE.Vector3();
    const shift = new THREE.Vector3();
    const target = new THREE.Vector3();
    const axisY = new THREE.Vector3(0, 1, 0);
    let renderWidth = 0,
      renderHeight = 0;
    let fit = 1;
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
      renderWidth = w;
      renderHeight = h;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      studio.resize(w, h, pixelRatio);
      const referenceAspect = entry.category === "game-feel" ? 1.52 : 0.95;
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
    function followSubject() {
      if (!inspecting || !instance?.orbitAnchor) return;
      instance.orbitAnchor.getWorldPosition(target);
      target.y = Math.max(studio.floorY + 0.16, target.y);
      moveFocus(target);
    }
    function setMode(next: boolean) {
      if (interactive && !next && instance?.orbitAnchor) moveFocus(homeTarget);
      inspecting = !interactive || next;
      orbit.enabled = inspecting;
      canvas.dataset.orbit = String(inspecting);
      stage.dataset.mode = inspecting ? "orbit" : "interact";
      if (!interactive) return;
      overlay.classList.add("input-layer");
      overlay.inert = inspecting;
      instance?.setInputEnabled?.(!inspecting);
      $("#mode-orbit").setAttribute("aria-pressed", String(inspecting));
      $("#mode-interact").setAttribute("aria-pressed", String(!inspecting));
      $("#stage-hint").textContent = inspecting
        ? orbitHint
        : entry.category === "tool"
          ? t("Drag to paint with the selected color and radius", "拖动陶罐，用当前颜色和半径绘制")
          : t("Tap or press Space to jump", "轻触或按空格跳跃");
      followSubject();
      orbit.update();
    }
    function setHome() {
      orbit.autoRotate = false;
      // Drain residual drag inertia before restoring the saved framing.
      orbit.enableDamping = false;
      orbit.update();
      if (entry.category === "game-feel") homeOffset.set(0.85, 1.08, 4.98);
      else if (entry.category === "tool") homeOffset.set(0.72, 1.1, 3.65);
      else homeOffset.set(2.6, 1.7, 3.4);
      orbit.target.copy(homeTarget);
      cam.position.copy(homeOffset).multiplyScalar(fit).add(homeTarget);
      orbit.update();
      orbit.enableDamping = !capture;
    }
    rememberCamera = () => {
      const mode = inspecting, target = orbit.target.clone(), position = cam.position.clone();
      return () => {
        setMode(mode);
        orbit.autoRotate = false;
        orbit.enableDamping = false;
        orbit.update();
        orbit.target.copy(target);
        cam.position.copy(position);
        orbit.update();
        orbit.enableDamping = !capture;
      };
    };
    resetCamera = () => {
      setMode(!interactive);
      setHome();
    };
    const observer = new ResizeObserver(resize);
    let alive = true,
      raf = 0;
    dispose = () => {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      orbit.dispose();
      instance?.dispose();
      studio.dispose();
      renderer.dispose();
    };
    resize();
    setHome();
    instance = await demo.createDemo({
      THREE,
      renderer,
      scene,
      camera: cam,
      canvas,
      container: overlay,
      lang,
      cameraManagedByHost: true,
      setPostEffect: studio.setPostEffect,
    });
    instance.set(legacyFilmRamp ? { ...values, model: "ramp" } : { ...values });
    instance.update(time, 0);
    studio.attachSubject();
    setMode(inspecting);
    const rawOrbit = initialURL.searchParams
      .get("orbit")
      ?.split(",")
      .map(Number);
    const rawFocus = initialURL.searchParams
      .get("focus")
      ?.split(",")
      .map(Number);
    if (rawOrbit?.length === 3 && rawOrbit.every(Number.isFinite)) {
      target.copy(orbit.target);
      if (
        inspecting &&
        instance.orbitAnchor &&
        rawFocus?.length === 3 &&
        rawFocus.every(Number.isFinite)
      ) {
        target.fromArray(rawFocus);
      }
      shift.fromArray(rawOrbit).sub(target);
      if (shift.lengthSq() > 0.0001 && Number.isFinite(shift.lengthSq())) {
        shift.clampLength(orbit.minDistance, orbit.maxDistance);
        cam.position.copy(orbit.target).add(shift);
        orbit.update();
      }
    }
    const captureOffset = cam.position.clone().sub(orbit.target);
    if (interactive) {
      $("#mode-orbit").addEventListener("click", () => {
        clearUndo();
        setMode(true);
        sync();
      });
      $("#mode-interact").addEventListener("click", () => {
        clearUndo();
        setMode(false);
        sync();
      });
    }
    observer.observe(stage);
    let previous = performance.now(),
      lastMetrics = 0;
    function draw(dt: number, now: number) {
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
      if (orbit.enabled) {
        orbit.autoRotate = !userOrbit && !capture && !paused && dt > 0 &&
          (staticShowcase || (dissolve && values.view !== "material"));
        if (!paused) orbit.update(dt);
      }
      instance!.update(time, dt);
      followSubject();
      studio.render();
      if (instance!.metrics && (capture || now - lastMetrics > 240)) {
        const value = instance!.metrics!();
        metrics.textContent = value;
        metrics.hidden = !value;
        lastMetrics = now;
      }
      if (stage.dataset.ready !== "true") {
        stage.dataset.ready = "true";
        // The poster stays above the canvas until the first real frame is rendered.
        // CSS then removes it from view, including when motion is disabled.
        message.hidden = true;
      }
    }
    function frame(now: number) {
      if (!alive) return;
      try {
        const dt = Math.max(0, Math.min(0.06, (now - previous) / 1000));
        previous = now;
        if (!document.hidden) {
          if (!paused) time += dt;
          draw(paused ? 0 : dt, now);
        }
        raf = requestAnimationFrame(frame);
      } catch (error) {
        console.error(error);
        dispose();
        fallback();
      }
    }
    canvas.addEventListener(
      "webglcontextlost",
      (event) => {
        event.preventDefault();
        dispose();
        fallback();
      },
      { once: true },
    );
    window.addEventListener(
      "pagehide",
      (event) => {
        if (!event.persisted) dispose();
      },
      { once: true },
    );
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
    draw(0, previous);
    if (!capture) raf = requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    dispose();
    fallback();
  }
}
