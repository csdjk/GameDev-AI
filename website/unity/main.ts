import { preloadPostImage } from "../catalog/preview-load";
import { usesUnityImageReference } from "./reference-input";
import { localSource } from "../catalog/local-sources";
import { createTextureReplacements, type TextureReplacements } from "../ui/texture-replacements";
import { mountReproduction, replayPrompt, restoreTextures, restoreLocalModel } from "../ui/reproduction";
import { posterURL } from "../catalog/preview-load";
import { cardMediaURL } from "../catalog/card-media";
import { mountPreviewShell } from "../ui/preview-shell";
import { registerPreviewAdapter, type PreviewAdapter } from "../ui/preview-adapter";
import { markPreviewReady } from "../ui/preview-ready";
import { observeMoreCards } from "../ui/more-cards";
import { autumnId, grassTitle } from "../catalog/field-presets";
import { listed, redirectUnlisted, visibleKey } from "../catalog/visibility";
import { bloomStandardId, bloomMobileId } from "../catalog/bloom";
import { mountSurfacePresets } from "../catalog/surface-presets";
import { showEffectActions } from "../ui/effect-actions";
import { makeUnityDelivery } from "./prompt-delivery";
import { mountLearningReader } from "../ui/learning-note";
import { materialLabel as materialName, outputLabel } from "./inspector-labels";
import { clearLegacyUnityView, galleryReturnURL } from "../catalog/study-route";
import { showMethodNavigation } from "../catalog/film-navigation";
import { detailTags, showDetailTags } from "../catalog/detail-tags";
import { unityCategory } from "../catalog/effect-tags";
import { studyName, studyEnglishName } from "../catalog/study-names";
import { relatedTermStrip, relatedEffectTerms } from "../catalog/related-terms";
import { bindBrowseBack } from "../catalog/navigation";
import { siteHeader, galleryManagerURL, localGalleryEditor } from "../ui/navigation";
import { cardCoverURL, effectHeading, savedCard } from "../catalog/card-overrides";
import { preparePreviewDefaults, savedPreviewQuery, mountPreviewDefaultsAdmin } from "../catalog/preview-defaults";
import { createParameterHistory, mountParameterActions } from "../ui/parameter-history";
import { mountParameterGroups } from "../ui/parameter-groups";
import { groupParameterRows } from "../ui/parameter-modules";
import "./style.css";
import {
  activateTab,
  addIcons,
  bindTabs,
  buttonLabel,
  renderMaterialFields,
} from "./workspace-ui";
import { mountStudioPanel, studioPromptSuffix } from "../catalog/studio-panel";
import { mountPreviewAnimationControls, restorePreviewAnimationSnapshot } from "../catalog/preview-animation-controls";
import { localLanguage, localized, translate, message, htmlLanguage, type Locale } from "../language";
import { parameterLanguage, parameterText } from "../ui/parameter-language";
import { createTextureParameterGroup, renderTextureSlots } from "../ui/texture-slots";
import { copyText, offerManualCopy, selectForCopy } from "../clipboard";
import { recordEffectCopy } from "../catalog/heat";
import { clearCopyFeedback, showCopyFeedback } from "../ui/feedback";
import { clearPreviewSettings, previewLink, restoreChoice } from "./preview-link";
import type { Archive, Item, Program, Study } from "./index-types";
import type { Edit, View } from "./viewer";

const lang = localLanguage();
const t = (en: string, cn: string) => translate(en, cn, lang);
const el = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E;
const link = (text: string, href: string) =>
  Object.assign(document.createElement("a"), { textContent: text, href });
const option = (label: string, value: string) => new Option(label, value);
const base = import.meta.env.BASE_URL,
  assets = base + "unity-assets/";
document.documentElement.lang = htmlLanguage(lang);
el("site-header").outerHTML = siteHeader("effects", lang);
const labels: Record<string, string> = {
  "asset-credits": t("Model & texture credits", "模型与贴图署名"),
  "shader-credits": t("Shader credits & licenses", "着色器署名与许可"),
  "viewport-title": t("Live preview", "实时预览"),
  "inspector-title": t("Inspector", "检查器"),
  "tab-parameters": t("Parameters", "参数"),
  "tab-prompt": t("Prompt", "提示词"),
  "tab-source": t("Source", "资料"),
  "source-label": t("Source path", "资源路径"),
  "group-filter-label": t("Topic", "专题"),
  "kind-filter-label": t("Type", "类型"),
  "results-label": t("Study index", "实验目录"),
  "clear-filters": t("Clear filters", "清除筛选"),
  "gallery-title": t("Unity shader studies", "Unity 着色器实验"),
  intro: t(
    "Open a study to explore the effect and adjust its parameters.",
    "打开实验可观察效果并调节参数。",
  ),
  back: t("Effect library", "效果馆"),
  "focus-subject": t("Focus subject", "聚焦主体"),
  reset: t("Reset camera", "复位镜头"),
  pause: t("Pause", "暂停"),
  copy: t("Copy prompt", "复制提示词"),
  "prompt-label": t("Implementation prompt", "复现提示词"),
  "assets-label": t("Dependencies", "依赖文件"),
  "manage-entry": t("Manage this effect", "管理此效果"),
  "source-link": t("View bundled source", "查看随附源码"),
};
for (const [id, value] of Object.entries(labels)) el(id).textContent = value;
addIcons();
bindTabs();
buttonLabel("focus-subject", labels["focus-subject"], "focus");
buttonLabel("reset", labels.reset, "reset");
const shareButton = el<HTMLButtonElement>("share");
const manualURL = el<HTMLInputElement>("manual-url");
const shareLabel = t("Copy preview link", "复制预览链接");
shareButton.title = shareLabel;
shareButton.setAttribute("aria-label", shareLabel);
manualURL.setAttribute("aria-label", t("Preview link", "预览链接"));
let disposeParameterHistory = () => {};
let releaseUnityRuntime = () => {};
let shared: ReturnType<typeof previewLink> | undefined;
function currentURL() {
  const url = new URL(location.href);
  return shared?.write(url) ?? url;
}
shareButton.onclick = async () => {
  const seq = ticket;
  const url = currentURL().href;
  const ok = await copyText(url);
  if (seq !== ticket) return;
  showCopyFeedback(shareButton, ok, el("copy-status"));
  offerManualCopy(manualURL, url, ok);
};
const parameterOption = (en: string, cn: string, value: string) => {
  const node = option("", value);
  parameterText(node, en, cn);
  return node;
};
const parameterCaption = (en: string, cn: string) => {
  const node = document.createElement("span");
  parameterText(node, en, cn);
  return node;
};
let localizeMaterials: Array<() => void> = [];
const parameterGroups = mountParameterGroups(
  el("parameter-categories"), el("effect-parameters"), el("preview-scene-parameters"), lang,
  () => { for (const refresh of localizeMaterials) refresh(); },
);
let parameterCase: string | undefined;
const stagePanel = el("viewer");
const liveFrame = el("live-frame");
const deliveryLayer = document.querySelector<HTMLElement>(".inspector-footer")!;
const previewWorkspace = mountPreviewShell(liveFrame, {
  lang, inspector: document.querySelector<HTMLElement>(".preview-inspector")!,
  delivery: deliveryLayer, guide: el("case-explanation"),
  hud: [liveFrame.querySelector<HTMLElement>(".viewer-bar")!, liveFrame.querySelector("figcaption")!, deliveryLayer],
});
const expand = el<HTMLButtonElement>("expand");
const fullscreenLabel = t("Fullscreen preview", "全屏预览");
const nativeFullscreen = document.fullscreenEnabled && typeof stagePanel.requestFullscreen === "function";
const canExpandInWindow = () => current?.kind === "scene" &&
  ["_BlurryRefraction", "Particle", "Ghost", "WaterBottle"].includes(current.name);
const previewAnchor = document.createElement("div");
let expandedPreview: HTMLDialogElement | undefined;
let fullscreenScroll: number | undefined;
let expandLabel = fullscreenLabel;
function updateExpand() {
  const active = document.fullscreenElement === stagePanel || !!expandedPreview?.open;
  const label = active
    ? t("Exit fullscreen", "退出全屏")
    : expandLabel;
  buttonLabel("expand", label, active ? "collapse" : "expand");
  expand.setAttribute("aria-pressed", String(active));
}
function restorePreview() {
  const dialog = expandedPreview;
  if (!dialog) return;
  expandedPreview = undefined;
  dialog.close();
  previewAnchor.replaceWith(liveFrame);
  dialog.remove();
  updateExpand();
  expand.focus({ preventScroll: true });
}
function expandInWindow() {
  // Some embedded browsers expose the API but reject the fullscreen
  // request. Use the gallery's modal surface without restarting the scene.
  if (expandedPreview) return;
  const dialog = document.createElement("dialog");
  dialog.id = "expanded-preview";
  dialog.setAttribute("aria-labelledby", "viewport-title");
  previewAnchor.style.height = liveFrame.offsetHeight + "px";
  liveFrame.replaceWith(previewAnchor);
  dialog.append(liveFrame);
  stagePanel.append(dialog);
  expandedPreview = dialog;
  dialog.addEventListener("close", () => {
    if (expandedPreview === dialog) restorePreview();
  }, { once: true });
  dialog.showModal();
  updateExpand();
  expand.focus({ preventScroll: true });
}
expand.onclick = async () => {
  const seq = ticket;
  if (expandedPreview) return restorePreview();
  if (!nativeFullscreen) return expandInWindow();
  const exiting = document.fullscreenElement === stagePanel;
  if (!exiting && canExpandInWindow()) fullscreenScroll = window.scrollY;
  try {
    if (exiting) await document.exitFullscreen();
    else await stagePanel.requestFullscreen();
  } catch {
    if (seq !== ticket) return;
    if (!exiting) fullscreenScroll = undefined;
    if (!exiting && canExpandInWindow()) return expandInWindow();
    el("state").textContent = t(
      "Fullscreen is unavailable in this window.",
      "当前窗口无法打开全屏。",
    );
  }
};
document.addEventListener("fullscreenchange", () => {
  updateExpand();
  if (!document.fullscreenElement && fullscreenScroll !== undefined) {
    window.scrollTo({ top: fullscreenScroll, behavior: "instant" });
    fullscreenScroll = undefined;
  }
});
document.addEventListener("beforelanguagechange", event => {
  // The shared header applies the new locale after preserving this live preview.
  shared?.write(event.detail.url);
});
const search = el<HTMLInputElement>("search"),
  group = el<HTMLSelectElement>("group"),
  kind = el<HTMLSelectElement>("kind");
search.placeholder = t(
  "Search a filename, shader or category",
  "搜索文件名、着色器或分类",
);
search.ariaLabel = search.placeholder;
group.ariaLabel = t("Topic", "专题");
kind.ariaLabel = t("Entry type", "类型");
const title = (x: Item) => {
  const saved = savedCard("unity:" + x.id)?.title ?? (x.id === autumnId ? grassTitle : undefined);
  return saved ? localized(saved, lang) : t(studyEnglishName(x.name, x.path), studyName(x.name, x.group, x.path));
};
function cover(id: string) {
  const image = savedCard("unity:" + id)?.image;
  return (image && cardCoverURL(image)) || cardMediaURL("unity:" + id);
}
const kindLabel = (type: string) =>
  type === "scene"
    ? t("Scene", "场景")
    : type === "shader"
      ? "ShaderLab"
      : "Compute";
const browseURL = () => {
  const url = new URL(location.href);
  clearPreviewSettings(url.searchParams);
  for (const name of ["case", "scene", "ref", "t"])
    url.searchParams.delete(name);
  return url;
};
function detailURL(id: string) {
  const url = browseURL();
  url.pathname = base + "effects/";
  url.searchParams.set("collection", "unity");
  url.searchParams.set("case", id);
  return url.href;
}
function detailLink(text: string, id: string) {
  return link(text, detailURL(id));
}
const studyBatchSize = 36;
let archive: Archive,
  rows: Item[],
  byId: Map<string, Item>,
  sourceStudies: Map<string, Study>,
  programs: Map<string, Program>;
let view: View | undefined,
  ticket = 0,
  paused = false,
  current: Item | undefined,
  limit = studyBatchSize;
function source(path: string) {
  return localSource("unity", path);
}
function groupName(g: string) {
  return t(g.replace(/([a-z])([A-Z])/g, "$1 $2"), archive.groups[g] ?? g);
}
function words(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
const results = el("results");
const moreButton = document.createElement("button");
moreButton.id = "more";
moreButton.type = "button";
moreButton.hidden = true;
moreButton.onclick = event => expandResults(event.detail === 0);
const moreCards = observeMoreCards(moreButton, () => expandResults());
let matches: Item[] = [];

function list() {
  const query = words(search.value);
  const k = kind.value;
  matches = rows.filter(
    (r) =>
      (k === "all" || r.kind === k) &&
      (!group.value || r.group === group.value) &&
      (!query ||
        words(
          [
            r.name,
            title(r),
            groupName(r.group),
            r.path,
            r.group,
            archive.groups[r.group],
            r.kind === "scene"
              ? r.programs.map((x) => programs.get(x)?.name ?? "").join(" ")
              : r.shaderName,
          ].join(" "),
        ).includes(query)),
  );
  el("count").textContent = message("{count} matches", { count: matches.length }, "{count} 项", lang);
  el("clear-filters").hidden =
    !search.value && !group.value && kind.value === "scene";
  results.replaceChildren(moreButton);
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "empty-results";
    empty.textContent = t(
      "No studies match. Try another term or clear the filters.",
      "没有匹配的实验，换个关键词或清除筛选即可重新浏览。",
    );
    moreButton.before(empty);
  }
  appendResults(0);
}

function appendResults(start: number) {
  const cards = document.createDocumentFragment();
  for (let i = start; i < Math.min(limit, matches.length); i++) {
    const row = matches[i];
    const a = detailLink("", row.id);
    a.className = "card";
    const thumb = document.createElement("picture");
    const img = new Image();
    img.loading = i < 4 ? "eager" : "lazy";
    img.decoding = "async";
    img.src = cover(row.id);
    img.alt = "";
    thumb.append(img);
    const meta = document.createElement("span");
    meta.className = "meta";
    const b = document.createElement("b"),
      small = document.createElement("small");
    b.textContent = title(row);
    small.textContent = groupName(row.group) + " · " + kindLabel(row.kind);
    meta.append(b, small);
    a.append(thumb, meta);
    cards.append(a);
  }
  moreButton.before(cards);
  const batch = Math.min(studyBatchSize, matches.length - limit);
  moreButton.hidden = batch <= 0;
  if (batch > 0) moreButton.textContent = message("Show {count} more", { count: batch }, "再显示 {count} 项", lang);
  moreCards.refresh();
}
function expandResults(keyboard = false) {
  if (moreButton.hidden || el("library").hidden || limit >= matches.length) return;
  const firstAdded = limit;
  limit = Math.min(limit + studyBatchSize, matches.length);
  appendResults(firstAdded);
  if (keyboard) results.querySelectorAll<HTMLAnchorElement>(".card")[firstAdded]?.focus();
}
function filters() {
  const u = browseURL();
  for (const [k, v] of [
    ["q", search.value],
    ["group", group.value],
    ["kind", kind.value],
  ]) {
    if (v && (k !== "kind" || v !== "scene")) u.searchParams.set(k, v);
    else u.searchParams.delete(k);
  }
  history.replaceState(history.state, "", u);
  limit = studyBatchSize;
  list();
}
el("finder").onsubmit = (e) => e.preventDefault();
el("clear-filters").onclick = () => {
  search.value = "";
  group.value = "";
  kind.value = "scene";
  filters();
  search.focus();
};
search.oninput = filters;
group.onchange = filters;
kind.onchange = filters;
function related(label: string, items: Item[]) {
  items = items.filter(item => listed("unity",item.id));
  if (!items.length) return;
  const h = document.createElement("h2");
  h.textContent = label;
  const wrap = document.createElement("div");
  wrap.className = "links";
  for (const other of items)
    wrap.append(detailLink(title(other), other.id));
  el("relations").append(h, wrap);
}
function content(item: Item, study?: Study) {
  const src = el<HTMLAnchorElement>("source-link");
  const sourceURL = source(item.path);
  src.hidden = !sourceURL;
  if (sourceURL) {
    src.href = sourceURL;
    buttonLabel("source-link", item.kind === "scene" ? t("View scene file", "查看场景文件") : labels["source-link"], "external");
  } else src.removeAttribute("href");
  el("source-path").hidden = el("source-label").hidden = !sourceURL;
  const manage = el<HTMLAnchorElement>("manage-entry");
  if (localGalleryEditor) {
    manage.href = galleryManagerURL(lang, "unity:" + item.id);
    manage.hidden = false;
  }
  const files = el("files");
  files.replaceChildren();
  const deps = study
    ? [...study.models, ...study.textures, ...study.materials, ...study.scripts]
    : [];
  const ul = document.createElement("ul");
  for (const path of new Set(view?.manifest?.dependencies ?? deps.map(d => d.path))) {
    const href = source(path);
    if (!href || path === item.path) continue;
    const li = document.createElement("li");
    li.append(link(path, href));
    ul.append(li);
  }
  el("assets").hidden = !ul.childElementCount;
  files.append(ul);
  const sourceTab = el("tab-source");
  const hideSource = !sourceURL && !ul.childElementCount
    && !el("relations").childElementCount && el("diagnostics").hidden;
  if (sourceTab.hidden !== hideSource) {
    sourceTab.hidden = hideSource;
    const selected = document.querySelector<HTMLButtonElement>(".tab-strip [aria-selected=true]:not([hidden])");
    activateTab(selected?.id.slice(4) ?? "parameters");
  }
  writePrompt(item, study);
}
let currentPrompt: (() => void) | undefined;
let replacements: TextureReplacements | undefined;
let kit: ReturnType<typeof mountReproduction> | undefined;
function delivery(item: Item, study?: Study) {
  const output = document.querySelector<HTMLSelectElement>("#render-output")?.value ?? "";
  if (item.id === bloomStandardId && view?.surfacePresets) {
    const { current, options } = view.surfacePresets;
    const inactive = options.find(mode => mode !== current)!;
    const parameters = new Map(view.parameters);
    parameters.delete(inactive.group!);
    const selected = current.id === "mobile" ? programs.get(bloomMobileId)! : item;
    return makeUnityDelivery(selected, selected === item ? study : undefined, programs, lang, currentURL(),
      { ...view, parameters }, output, studioPromptSuffix(lang), replacements);
  }
  return makeUnityDelivery(item, study, programs, lang, currentURL(), view, output, studioPromptSuffix(lang), replacements);
}
function writePrompt(item: Item, study?: Study, resetFeedback = true) {
  if (resetFeedback) {
    clearCopyFeedback(el("copy"));
    if (!el("copy").hasAttribute("aria-label")) buttonLabel("copy", labels.copy, "copy");
    el("copy-status").textContent = "";
  }
  const { body, state } = delivery(item, study);
  el("prompt").textContent = replayPrompt(body, state, lang);
}
async function detail(item: Item, seq: number) {
  const preferredScope = parameterCase === item.id ? parameterGroups.active : "effect";
  parameterCase = item.id;
  localizeMaterials = [];
  parameterGroups.update(false, false);
  if (!await preparePreviewDefaults("unity:" + item.id) || seq !== ticket) return;
  const address = new URL(location.href);
  const query = address.searchParams;
  if (usesUnityImageReference(item)) preloadPostImage();
  const filmMethod = item.kind === "shader" && item.group === "FilmInterference";
  if (clearLegacyUnityView(query)) history.replaceState(history.state, "", address);
  let study: Study | undefined;
  if (item.kind === "scene") study = item;
  else if (!filmMethod && item.kind === "shader") {
    const match = sourceStudies.get(item.scenes[0]);
    if (match?.kind === "scene") study = match;
  }
  const card = savedCard("unity:" + item.id);
  const tags = detailTags({
    collection: "unity", kind: item.kind, slug: item.name, group: item.group,
    path: item.path, category: unityCategory(item),
  }, card);
  const heading = effectHeading(title(item), tags, lang);
  document.title = heading + " · GameDev-AI";
  showEffectActions(el("delivery-actions"), "unity", item.id, lang);
  el("tab-prompt").hidden = el("copy").hidden;
  el("source-path").textContent = item.path;
  el("case-title").textContent = heading;
  el("case-related-terms").innerHTML = relatedTermStrip(relatedEffectTerms("unity", item.id), lang);
  mountLearningReader(el("case-explanation"), lang, {
    title: title(item), summary: card?.summary ? localized(card.summary, lang) : undefined, key: item.id, kind: (card?.category ?? unityCategory(item)) === "tool" ? "tool" : "effect",
    read: async () => (await import("./explanation")).unityExplanation(item, lang),
  });
  const english = card?.title?.en ?? (item.id === autumnId ? grassTitle.en : studyEnglishName(item.name, item.path));
  el("case-english-name").textContent = english;
  el("case-english-name").hidden = lang === "en" || english === title(item);
  showMethodNavigation(el("case-methods"), "unity", item.id, lang);
  showDetailTags(el("case-tags"), tags, lang);
  el("group-name").textContent =
    groupName(item.group) + " / " + kindLabel(item.kind);
  const back = el<HTMLAnchorElement>("back");
  back.href = String(galleryReturnURL());
  bindBrowseBack(back, base, lang);
  for (const key of ["focus-subject", "reset", "pause"])
    el<HTMLButtonElement>(key).disabled = true;
  currentPrompt = undefined;
  activateTab("parameters", false, true);
  const glassDemo = item.kind === "scene" && item.name === "_BlurryRefraction";
  el("tools").classList.toggle("glass-demo", glassDemo);
  buttonLabel("reset", glassDemo ? t("Reset", "重置") : labels.reset, "reset");
  expandLabel = glassDemo ? t("Expand preview", "放大预览") : fullscreenLabel;
  expand.hidden = !nativeFullscreen && !canExpandInWindow();
  updateExpand();
  buttonLabel("pause", labels.pause, "pause");
  parameterText(el("parameter-message"),
    "Loading parameters…",
    "正在读取参数…",
  );
  el<HTMLDetailsElement>("diagnostics").open = false;
  el<HTMLDetailsElement>("assets").open = false;
  el("pause").setAttribute("aria-pressed", "false");
  el("diagnostics").hidden = true;
  el("issues").replaceChildren();
  el("scene-settings").replaceChildren();
  el("scene-textures").replaceChildren();
  el("render-settings").replaceChildren();
  el("scene-properties").replaceChildren();
  el("properties").replaceChildren();
  el("relations").replaceChildren();
  const poster = new Image();
  poster.className = "unity-stage-poster";
  poster.alt = "";
  poster.fetchPriority = "high";
  poster.decoding = "async";
  const full = posterURL("unity:" + item.id);
  if (full) poster.src = full;
  else poster.hidden = true;
  poster.onerror = () => { poster.hidden = true; };
  el("stage").replaceChildren(poster);
  for (const key of ["ready", "failed", "notes", "behaviors"])
    delete el("stage").dataset[key];
  paused = false;
  currentPrompt = () => writePrompt(item, study, false);
  kit = mountReproduction(el("pane-prompt"), el("copy"), lang, () => delivery(item, study));
  kit.refresh();
  el("pause").hidden = false;
  el("live-label").textContent = item.kind === "scene" ? "Three.js · " + item.name
    : t("Three.js · Effect gallery studio", "Three.js · 效果馆展台");
  el("navigation-hint").textContent = "";
  el("state").textContent = t("Loading scene assets…", "正在载入场景资源…");
  if (item.kind === "scene")
    related(
      t("Scene programs", "场景使用的着色器"),
      item.programs.flatMap((id) => programs.get(id) ?? []),
    );
  else if (!filmMethod)
    related(
      t("Scenes using this program", "使用此程序的场景"),
      item.scenes.flatMap((id) => byId.get(id) ?? []),
    );
  content(item, study);
  try {
    const { startView, unityTexturePreviews, releaseIdlePreviewRuntime } = await import("./viewer");
    releaseUnityRuntime = releaseIdlePreviewRuntime;
    if (seq !== ticket) return;
    const mount = document.createElement("div");
    mount.style.cssText = "width:100%;height:100%";
    el("stage").append(mount);
    const edits = createParameterHistory(el("pane-parameters"));
    let removeActions = () => {};
    let animationControls: ReturnType<typeof mountPreviewAnimationControls> | undefined;
    const sceneEvents = new AbortController();
    disposeParameterHistory = () => { removeActions(); animationControls?.dispose(); sceneEvents.abort(); edits.dispose(); };
    const opened = await startView(mount, item, study, programs, assets, edits);
    if (seq !== ticket) {
      opened.dispose();
      return;
    }
    view = opened;
    const maps = replacements = createTextureReplacements(() => edits, () => {
      for (const refresh of localizeMaterials) refresh();
      el("pane-parameters").dispatchEvent(new Event("parameterreplay", { bubbles: true }));
      el("scene-settings").dispatchEvent(new Event("studiosettingschange", { bubbles: true }));
      kit?.refresh();
      currentPrompt?.();
    });
    // Snapshot authored values before a shared URL applies its overrides.
    const linkState = previewLink(opened, query);
    const defaults = linkState.defaults;
    shared = linkState;
    shareButton.disabled = false;
    opened.onOrbitPause(() => showPaused(true));
    if (opened.dropCloth) {
      const drop = document.createElement("button");
      drop.type = "button";
      drop.id = "drop-cloth";
      el("pause").after(drop);
      buttonLabel(drop.id, t("Drop cloth again", "重新落布"), "replay");
      drop.onclick = () => {
        opened.dropCloth?.();
        opened.pause(false);
        showPaused(false);
        refreshVisiblePrompt();
      };
      sceneEvents.signal.addEventListener("abort", () => drop.remove(), { once: true });
    }

    el("stage").dataset.notes = JSON.stringify(view.notes);
    el("stage").dataset.behaviors = JSON.stringify(view.behaviors);
    const stillStudy = item.kind === "scene" &&
      ["_BlurryRefraction", "Particle", "MotionBlur", "EnergyBall", "FlipBook", "Ghost", "WaterBottle"].includes(item.name) &&
      query.get("capture") !== "1" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (query.has("t")) showPaused(true);
    else if (stillStudy && opened.playable) {
      opened.pause(true);
      showPaused(true);
    }
    const hints = view.notes;
    function showNavigationHint() {
      const movement = opened.walkerNavigation && opened.interactionHint
        ? localized(opened.interactionHint, lang)
        : opened.referenceImage
        ? (opened.interactionHint ? localized(opened.interactionHint, lang) : undefined) ?? t("Adjust parameters to compare the effect", "调整参数，观察画面变化")
        : opened.flatOutput()
        ? t("Drag to pan the image · Scroll or pinch to zoom", "拖动平移图像 · 滚轮或双指缩放")
        : ((opened.interactionHint ? localized(opened.interactionHint, lang) : undefined) ?? t("Drag to orbit", "拖动环绕")) +
          t(" · Middle drag to pan · Hold RMB to look + WASD to fly · Scroll or pinch to zoom", " · 中键平移 · 按住右键环视，WASD 移动 · 滚轮或双指缩放");
      const prefix = !opened.playable && !opened.interactionHint ? t("Static study · ", "静态演示 · ") : "";
      const note = !opened.referenceImage && !opened.modelCreditURL && opened.manifest?.withheld?.length
        ? t(" · Some original assets are available in the local edition.", " · 部分原资源在本地完整版中显示。") : "";
      el("navigation-hint").textContent = prefix + movement + note;
    }
    el("state").textContent = "";
    el<HTMLAnchorElement>("asset-credits").href = opened.modelCreditURL ?? import.meta.env.BASE_URL + "unity-assets/CREDITS.md";
    showNavigationHint();
    el("pause").hidden = !opened.playable;
    el("focus-subject").hidden = !!opened.referenceImage;
    if (hints.length) {
      el("diagnostics").hidden = false;
      el("diagnostics-label").textContent =
        t("Render notes", "还原说明") + " (" + hints.length + ")";
      for (const h of hints) {
        const li = document.createElement("li");
        li.textContent = translate(h, undefined, lang);
        el("issues").append(li);
      }
    }

    for (const key of ["focus-subject", "reset", "pause"])
      el<HTMLButtonElement>(key).disabled = false;
    let canResetOutput = () => false, resetOutput = () => {};
    if (opened.outputs?.length && opened.setOutput) {
      const wrap = el("render-settings"),
        label = document.createElement("label"),
        picker = document.createElement("select");
      label.append(parameterCaption("Render output ", "渲染输出 "));
      picker.add(parameterOption("Scene camera", "场景相机", ""));
      for (const name of opened.outputs) {
        const choice = parameterOption(outputLabel(name, "en"), outputLabel(name, "zh"), name);
        choice.title = name;
        picker.add(choice);
      }
      picker.id = "render-output";
      let output = "";
      function writeOutput(value: string) {
        picker.value = output = value;
        opened.setOutput?.(value || null);
        showNavigationHint();
        writePrompt(item, study);
      }
      function chooseOutput(value: string) {
        const before = output;
        writeOutput(value);
        edits.record(picker, before, value, writeOutput);
      }
      picker.onchange = () => chooseOutput(picker.value);
      const savedOutput = savedPreviewQuery().get("output") ?? "";
      const defaultOutput = [...picker.options].some(option => option.value === savedOutput) ? savedOutput : "";
      canResetOutput = () => output !== defaultOutput;
      resetOutput = () => chooseOutput(defaultOutput);
      restoreChoice(picker, query.get("output"));
      if (picker.value) {
        writeOutput(picker.value);
      }
      label.append(picker);
      wrap.append(label);
    }
    // In an authored scene used to preview a shader, controls for the other
    // materials belong to that context. Match exported IDs, not material captions.
    const sceneMaterials = new Set(opened.manifest?.materials
      .filter(material => item.kind === "shader" && material.shaderGuid !== item.id)
      .map(material => material.name + " · " + material.id.slice(0, 6)));
    const materialNames = new Set([...opened.parameters.keys(), ...opened.textureGroups.keys()]);
    const allFields = [...materialNames].map(name => [name, opened.parameters.get(name) ?? []] as const)
      .filter(([name, values]) => values.length || opened.textureGroups.has(name));
    const refreshFields = new Map<Edit, () => void>();
    const pauseKey = Symbol("animation paused by a material edit");
    const overrideKeys = new Map<Edit, symbol>();
    function notify(field: Edit) {
      refreshFields.get(field)?.();
      if (!el("pane-prompt").hidden) currentPrompt?.();
    }
    function commitField(field: Edit, before: number, active = field.value !== defaults.get(field)) {
      const priorOverride = linkState.has(field);
      const beforePause = opened.pausedTime() !== null;
      const key = overrideKeys.get(field) ?? Symbol();
      overrideKeys.set(field, key);
      const applyOverride = (enabled: boolean) => {
        linkState.edited(field, enabled);
        if (enabled) { if (opened.manualEdit(field) && opened.playable) showPaused(true); }
        else {
          if (field.value === defaults.get(field)) field.restoreVariants?.();
          if (linkState.isSaved(field)) opened.manualEdit(field);
          else opened.clearEdit(field);
        }
      };
      const write = (value: number) => {
        field.set(value);
        applyOverride(linkState.has(field));
        notify(field);
      };
      applyOverride(active);
      edits.batch(() => {
        if (opened.playable) edits.record(pauseKey, beforePause, opened.pausedTime() !== null, paused => {
          opened.pause(paused);
          showPaused(paused);
        });
        edits.record(key, priorOverride, active, applyOverride);
        edits.record(field, before, field.value, write);
      });
      if (!el("pane-prompt").hidden) currentPrompt?.();
    }
    function scopeFields(scene: boolean) {
      return allFields.filter(([name]) => sceneMaterials.has(name) === scene).flatMap(([, fields]) => fields);
    }
    function resetFields(scene: boolean) {
      for (const field of scopeFields(scene)) {
        if (!linkState.has(field)) continue;
        const before = field.value;
        field.set(defaults.get(field)!);
        commitField(field, before, false);
        notify(field);
      }
    }
    for (const sceneGroup of [false, true]) {
      const fields = allFields.filter(([name]) => sceneMaterials.has(name) === sceneGroup);
      if (!fields.length) continue;
      const wrap = el(sceneGroup ? "scene-properties" : "properties");
      function namesFor(language: Locale) {
        const names = fields.map(([raw]) => materialName(raw.replace(/ · [a-f\d]{6}$/i, ""), language));
        const count = new Map<string, number>();
        return names.map(name => {
          if (names.indexOf(name) === names.lastIndexOf(name)) return name;
          const n = (count.get(name) ?? 0) + 1;
          count.set(name, n);
          return name + " " + n;
        });
      }
      const english = namesFor("en"), chinese = namesFor("zh");
      const captions = new Map(fields.map(([raw], i) => [raw, { en: english[i], zh: chinese[i] }]));
      if (item.id === bloomStandardId) {
        for (const option of opened.surfacePresets!.options)
          captions.set(option.group!, { en:option.en + " Bloom", zh:option.zh });
      }
      const editable = fields.filter(([, values]) => values.length);
      if (editable.length) {
        const controls = document.createElement("div");
        controls.className = "controls";
        controls.id = sceneGroup ? "scene-material-controls" : "material-controls";
        renderMaterialFields(controls, editable, captions, commitField, refreshFields);
        wrap.append(controls);
      }
      // Insert all previews together so material order is preserved, even before editor tools.
      const multipleTextures = fields.filter(([raw]) => opened.textureGroups.get(raw)?.length).length > 1;
      const previews = document.createDocumentFragment();
      let textureCount = 0;
      for (const [raw] of fields) {
        const slots = opened.textureGroups.get(raw);
        if (!slots?.length) continue;
        textureCount += slots.length;
        const textureHost = document.createElement("div");
        textureHost.dataset.material = raw;
        const refreshTextures = () => {
          const language = parameterLanguage();
          const name = captions.get(raw)!;
          renderTextureSlots(textureHost, unityTexturePreviews(slots, language, maps, sceneGroup), language,
            multipleTextures ? translate(name.en, name.zh, language) : undefined);
        };
        localizeMaterials.push(refreshTextures);
        refreshTextures();
        previews.append(textureHost);
      }
      const texturePanel = sceneGroup ? el("scene-textures") : wrap;
      if (textureCount) {
        const group = createTextureParameterGroup(sceneGroup ? "scene-material" : "effect-material", textureCount);
        group.body.append(previews);
        if (!sceneGroup && item.id === "c0a98ebe50e106b4b80c9f737e91af2d") group.element.open = false;
        texturePanel.prepend(group.element);
      }
    }
    const surfacePreset = opened.surfacePresets && mountSurfacePresets(el("properties"), opened.surfacePresets, edits, () => {
      if (item.id === bloomStandardId) history.replaceState(history.state, "", currentURL());
      if (filmMethod) for (const refresh of localizeMaterials) refresh();
      el("pane-parameters").dispatchEvent(new Event("parameterreplay", { bubbles: true }));
      kit?.refresh(); currentPrompt?.();
    }, item.id === bloomStandardId);
    if (opened.referenceImage) {
      maps.bindReference(mount.querySelector("canvas")!);
      mount.addEventListener("previewimagechange", refreshVisiblePrompt, { signal: sceneEvents.signal });
    }
    await restoreTextures("unity:" + item.id, maps);
    await restoreLocalModel("unity:" + item.id, opened.previewModel);
    if (seq !== ticket) return;
    opened.onParameterChange(notify,commitField);
    if (opened.previewModel) {
      const changed = () => {
        el("render-settings").dispatchEvent(new Event("studiosettingschange", { bubbles: true }));
        currentPrompt?.();
      };
      animationControls = mountPreviewAnimationControls(el("render-settings"), opened.previewModel, edits, changed);
      const outlineRows = el("properties").querySelectorAll<HTMLElement>('[data-parameter-group="characterOutline"]');
      const refreshCharacter = () => {
        animationControls?.refresh();
        for (const row of outlineRows) row.hidden = !opened.previewModel?.animated;
      };
      refreshCharacter();
      el("scene-settings").addEventListener("studiosettingschange", refreshCharacter, { signal: sceneEvents.signal });
    }
    groupParameterRows(el("render-settings"), { prefix: "preview", kind: "scene" });
    const sceneSettings = {
      canReset: () => maps.canReset(true) || canResetOutput() || Boolean(animationControls?.hasChanges()) || scopeFields(true).some(field => linkState.has(field)),
      reset() { maps.reset(true); if (canResetOutput()) resetOutput(); resetFields(true); animationControls?.reset(); },
    };
    mountStudioPanel(el("scene-settings"), mount.querySelector("canvas"), {
      embedded: true, history: edits, extraSettings: sceneSettings,
    });
    // Model and action restoration can reframe the subject; saved camera wins last.
    restorePreviewAnimationSnapshot(query, opened.previewModel, Number(query.get("t")) || 0);
    opened.restoreCamera(query.get("camera"));
    removeActions = mountParameterActions(el("parameter-categories"), edits, {
      canReset: () => Boolean(surfacePreset?.canReset()) || maps.canReset() || edits.canResetTools() || scopeFields(false).some(field => linkState.has(field)),
      reset() {
        surfacePreset?.reset(); maps.reset(); resetFields(false); edits.resetTools();
        if (item.id === bloomStandardId) {
          history.replaceState(history.state, "", currentURL());
          kit?.refresh(); currentPrompt?.();
        }
      },
      showReset: () => parameterGroups.active === "effect",
      scene: sceneSettings,
    });
    const hasEffect = el("properties").childElementCount > 0 || edits.hasTools;
    const hasScene = ["scene-textures", "render-settings", "scene-properties", "scene-settings"]
      .some(id => el(id).childElementCount > 0);
    parameterGroups.update(hasEffect, hasScene, preferredScope);
    parameterText(el("parameter-message"), hasEffect || hasScene ? "" : "This study has no adjustable parameters.",
      hasEffect || hasScene ? "" : "这个实验没有可调参数。");
    content(item, study);
    kit?.refresh();
    await opened.finishInitialFrame();
    if (seq !== ticket) return;
    el("stage").dataset.ready = "true";
    markPreviewReady(visibleKey("unity:" + item.id));
    if (item.id === autumnId) return;
    const removeDefaultsAdmin = mountPreviewDefaultsAdmin(document.querySelector<HTMLElement>(".preview-inspector")!,
      "unity:" + item.id, lang, currentURL, [], () => maps.files().length > 0 || Boolean(opened.previewModel?.localModelFile) || mount.querySelector("canvas")?.dataset.previewImageId === "local");
    const previousDispose = disposeParameterHistory;
    disposeParameterHistory = () => { removeDefaultsAdmin(); previousDispose(); };
  } catch (err) {
    if (seq === ticket) {
      parameterGroups.update(false, false);
      console.error(err);
      shareButton.disabled = false;
      el("stage").dataset.failed = "true";
      el("navigation-hint").textContent = "";
      parameterText(el("parameter-message"),
        "Parameters require the interactive preview.",
        "预览加载成功后可调节参数。",
      );
      el("state").textContent = t("The interactive preview could not load. ", "实时预览未能载入。");
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = t("Retry preview", "重试预览");
      retry.onclick = route;
      el("state").append(retry);
      el("pause").hidden = true;
      markPreviewReady();
    }
  }
}
function resetViewSession() {
  fullscreenScroll = undefined;
  restorePreview();
  previewWorkspace.reset();
  el("live-frame").querySelector(".bloom-algorithms")?.remove();
  delete document.documentElement.dataset.previewReady;
  const seq = ++ticket;
  kit?.dispose();
  kit = undefined;
  replacements?.dispose();
  replacements = undefined;
  disposeParameterHistory();
  disposeParameterHistory = () => {};
  shared = undefined;
  shareButton.disabled = true;
  clearCopyFeedback(shareButton);
  manualURL.hidden = true;
  view?.dispose();
  view = undefined;
  return seq;
}
function route() {
  const seq = resetViewSession();
  const requested = new URLSearchParams(location.search).get("case");
  if (redirectUnlisted("unity", requested)) return;
  const q = new URLSearchParams(location.search), id = q.get("case");
  current = id === autumnId ? sourceStudies.get(id) : id ? byId.get(id) : undefined;
  el("error").textContent =
    id && !current ? t("Unknown case ID.", "找不到这个案例。") : "";
  el("library").hidden = !!current;
  el("detail").hidden = !current;
  if (current) {
    moreButton.hidden = true;
    moreCards.refresh();
    void detail(current, seq);
    return;
  }
  document.title = labels["gallery-title"] + " · GameDev-AI";
  search.value = q.get("q") ?? "";
  group.value = q.get("group") ?? "";
  kind.value = q.get("kind") ?? "scene";
  if (!kind.value) kind.value = "scene";
  list();
}
function showPaused(value: boolean) {
  paused = value;
  el("pause").setAttribute("aria-pressed", String(paused));
  buttonLabel(
    "pause",
    paused ? t("Resume", "继续") : labels.pause,
    paused ? "play" : "pause",
  );
}
el("pause").onclick = () => {
  showPaused(!paused);
  view?.pause(paused);
  currentPrompt?.();
};
const refreshVisiblePrompt = () => { kit?.refresh(); if (!el("pane-prompt").hidden) currentPrompt?.(); };
el("scene-settings").addEventListener("studiosettingschange", refreshVisiblePrompt);
document.querySelector(".tab-strip")!.addEventListener("tabchange", refreshVisiblePrompt);
el("focus-subject").onclick = () => view?.focusSubject();
el("reset").onclick = () => {
  view?.reset();
  view?.restoreCamera(savedPreviewQuery().get("camera"));
  view?.modelRotation?.restore(savedPreviewQuery().get("angle"));
  if (view?.previewModel || view?.interactionState || current?.name === "_BlurryRefraction") {
    const url = new URL(location.href);
    url.searchParams.delete("preview.phase");
    url.searchParams.delete("preview.interaction");
    if (view?.modelRotation) url.searchParams.delete("angle");
    if (url.searchParams.has("t")) url.searchParams.set("t", "0");
    history.replaceState(history.state, "", url);
  }
};
el("copy").onclick = async () => {
  const item = current;
  if (!item || !currentPrompt) return;
  manualURL.hidden = true;
  currentPrompt();
  const text = el("prompt").textContent;
  if (!text?.trim()) return;
  const copied = await copyText(text);
  const galleryKey = visibleKey("unity:" + item.id);
  if (copied && galleryKey) recordEffectCopy(galleryKey);
  if (current !== item) return;
  showCopyFeedback(el("copy"), copied, el("copy-status"));
  if (!copied) {
    activateTab("prompt", true);
    selectForCopy(el("prompt"));
  }
};
document.addEventListener("click", (e) => {
  if (
    e.defaultPrevented ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey ||
    e.button !== 0
  )
    return;
  const a = (e.target as Element).closest("a");
  if (!a || a.target) return;
  const u = new URL(a.href);
  if (
    !u.hash &&
    u.origin === location.origin &&
    u.pathname === location.pathname &&
    u.searchParams.has("case") && u.searchParams.get("collection") !== "urp"
  ) {
    e.preventDefault();
    if (u.searchParams.get("lang") !== new URL(location.href).searchParams.get("lang")) {
      history.replaceState(history.state, "", u);
      location.reload();
      return;
    }
    history.pushState({ ...history.state, nestedCase: true }, "", u);
    route();
    window.scrollTo(0, 0);
  }
});
window.addEventListener("popstate", () => route());
window.addEventListener("pagehide", event => {
  if (event.persisted) return;
  ++ticket;
  moreCards.dispose();
  kit?.dispose();
  kit = undefined;
  replacements?.dispose();
  replacements = undefined;
  disposeParameterHistory();
  view?.dispose();
  view = undefined;
});
window.addEventListener("pageshow", event => {
  if (!event.persisted || !view) return;
  if (view.isContextLost()) route();
});
async function init() {
  const response = await fetch(base + "unity-index.json");
  if (!response.ok) throw Error(String(response.status));
  archive = await response.json();
  const archiveSource = el<HTMLAnchorElement>("archive-source");
  archiveSource.href = base + "unity-assets/CREDITS.md";
  rows = [...archive.scenes, ...archive.programs];
  byId = new Map(rows.map((x) => [x.id, x]));
  rows = rows.filter(item => listed("unity", item.id));
  sourceStudies = new Map([...archive.scenes, ...(archive.dependencies?.scenes ?? [])].map(x => [x.id, x]));
  programs = new Map([...archive.programs, ...(archive.dependencies?.programs ?? [])].map(x => [x.id, x]));
  group.add(option(t("All topics", "全部专题"), ""));
  for (const g of [...new Set(rows.map((r) => r.group))].sort())
    group.add(option(groupName(g), g));
  for (const [key, text] of [
    ["scene", t("Scenes", "场景")],
    ["shader", "ShaderLab"],
    ["compute", "Compute"],
    ["all", t("All entries", "全部类型")],
  ])
    kind.add(option(text, key));
  route();
  // The gallery can retain this document with no live scene. The next
  // compatible Unity route uses the same shell and renderer lease.
  if (window.parent !== window && window.name === "gamedev-detail-preview") {
    const adapter: PreviewAdapter = {
      release: () => releaseUnityRuntime(),
      park() {
        if (!view || document.documentElement.dataset.previewReady !== "true") return false;
        resetViewSession();
        current = undefined;
        currentPrompt = undefined;
        el("stage").replaceChildren();
        el("detail").hidden = true;
        return true;
      },
      canOpen(href: string) {
        const url = new URL(href, location.href);
        return url.origin === location.origin && url.pathname === location.pathname &&
          url.searchParams.get("collection") !== "urp" &&
          !!url.searchParams.get("case") &&
          url.searchParams.get("lang") === new URL(location.href).searchParams.get("lang");
      },
      open(href: string) {
        if (!adapter.canOpen(href)) return false;
        const url = new URL(href, location.href);
        history.replaceState(history.state, "", url);
        route();
        return true;
      },
    };
    registerPreviewAdapter(adapter);
  }
}
void init().catch((e) => {
  console.error(e);
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = t("Reload", "重新加载");
  retry.onclick = () => location.reload();
  el("error").textContent = t("The library could not load. ", "案例数据未能载入。");
  el("error").append(retry);
});
