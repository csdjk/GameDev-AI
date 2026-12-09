import { listed, redirectUnlisted } from "../catalog/visibility";
import { effectSkillPackages } from "../catalog/effect-delivery";
import { cardCoverURL, savedCard } from "../catalog/card-overrides";
import { recordEffectCopy } from "../catalog/heat";
import { observeMoreCards } from "../ui/more-cards";
import { makeStudyPrompt } from "./effect-brief";
import { materialLabel as materialName, outputLabel } from "./inspector-labels";
import { galleryReturnURL } from "../catalog/study-route";
import { showFilmNavigation } from "../catalog/film-navigation";
import { showDetailTags } from "../catalog/detail-tags";
import { unityCategory } from "../catalog/effect-tags";
import { studyName, studyEnglishName } from "../catalog/study-names";
import { bindBrowseBack } from "../catalog/navigation";
import { siteHeader, galleryManagerURL, localGalleryEditor } from "../ui/navigation";
import { mountParameterGroups } from "../ui/parameter-groups";
import "./style.css";
import {
  activateTab,
  addIcons,
  bindTabs,
  buttonLabel,
  renderFields,
} from "./workspace-ui";
import { mountStudioPanel, studioPromptSuffix } from "../catalog/studio-panel";
import { localLanguage } from "../language";
import { copyText } from "../clipboard";
import { clearCopyFeedback, showCopyFeedback } from "../ui/feedback";
import type { Archive, Item, Program, Study } from "./index-types";
import type { Edit, View } from "./viewer";

const lang = localLanguage(),
  zh = lang === "zh";
const t = (en: string, cn: string) => (zh ? cn : en);
const el = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E;
const link = (text: string, href: string) =>
  Object.assign(document.createElement("a"), { textContent: text, href });
const option = (label: string, value: string) => new Option(label, value);
const base = import.meta.env.BASE_URL,
  assets = base + "unity-assets/";
document.documentElement.lang = zh ? "zh-CN" : "en";
el("site-header").outerHTML = siteHeader("effects", lang);
const labels: Record<string, string> = {
  "asset-credits": t("Model & texture credits", "模型与贴图署名"),
  "shader-credits": t("Shader credits & licenses", "着色器署名与许可"),
  "viewport-title": t("Live preview", "实时预览"),
  "inspector-title": t("Inspector", "检查器"),
  "tab-parameters": t("Parameters", "参数"),
  "tab-prompt": t("Prompt", "提示词"),
  "tab-source": t("Source", "资料"),
  "source-label": t("Unity asset path", "Unity 资源路径"),
  "group-filter-label": t("Topic", "专题"),
  "kind-filter-label": t("Type", "类型"),
  "results-label": t("Study index", "实验目录"),
  "clear-filters": t("Clear filters", "清除筛选"),
  "gallery-title": t("Unity shader studies", "Unity 着色器实验"),
  intro: t(
    "Open a study to explore its original scene and compare it with a frame rendered by Unity.",
    "打开实验，可环绕观察原场景，并与 Unity 渲染的参考帧并排对照。",
  ),
  back: t("Effect library", "效果馆"),
  reset: t("Reset camera", "复位镜头"),
  pause: t("Pause", "暂停"),
  compare: t("Compare", "对照 Unity"),
  copy: t("Copy implementation prompt", "复制复现提示词"),
  "prompt-label": t("Implementation prompt", "复现提示词"),
  "assets-label": t("Source files and dependencies", "源文件与依赖"),
  "manage-entry": t("Manage this effect", "管理此效果"),
  "source-link": t("Open original source", "查看原始源码"),
};
for (const [id, value] of Object.entries(labels)) el(id).textContent = value;
addIcons();
bindTabs();
buttonLabel("reset", labels.reset, "reset");
const parameterGroups = mountParameterGroups(
  el("parameter-categories"), el("effect-parameters"), el("preview-scene-parameters"), lang,
);
let parameterCase: string | undefined;
const narrowWorkspace = matchMedia("(max-width: 840px)");
function arrangeInspector() {
  const body = document.querySelector<HTMLElement>(".inspector-body")!;
  const actions = document.querySelector<HTMLElement>(".inspector-footer")!;
  const focus = document.activeElement;
  if (narrowWorkspace.matches) body.before(actions);
  else body.after(actions);
  if (focus instanceof HTMLElement && actions.contains(focus))
    focus.focus({ preventScroll: true });
  buttonLabel(
    "compare",
    narrowWorkspace.matches ? t("Compare", "对照") : labels.compare,
    "compare",
  );
  el("compare").title = t("Compare with Unity", "对照 Unity");
  el("compare").setAttribute("aria-label", el("compare").title);
}
arrangeInspector();
narrowWorkspace.addEventListener("change", arrangeInspector);
const stagePanel = el("viewer");
const expand = el<HTMLButtonElement>("expand");
function updateExpand() {
  const active = document.fullscreenElement === stagePanel;
  const label = active
    ? t("Exit fullscreen", "退出全屏")
    : t("Fullscreen preview", "全屏预览");
  buttonLabel("expand", label, active ? "collapse" : "expand");
  expand.setAttribute("aria-pressed", String(active));
}
if (
  document.fullscreenEnabled &&
  typeof stagePanel.requestFullscreen === "function"
) {
  expand.hidden = false;
  updateExpand();
  expand.onclick = async () => {
    try {
      if (document.fullscreenElement === stagePanel)
        await document.exitFullscreen();
      else await stagePanel.requestFullscreen();
    } catch {
      el("state").textContent = t(
        "Fullscreen is unavailable in this window.",
        "当前窗口无法打开全屏。",
      );
    }
  };
  document.addEventListener("fullscreenchange", updateExpand);
}
el("language").onclick = () => {
  const url = new URL(location.href);
  url.searchParams.set("lang", zh ? "en" : "zh");
  history.replaceState(history.state, "", url);
  location.reload();
};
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
const title = (x: Item) => savedCard("unity:" + x.id)?.title?.[lang] ??
  (zh ? studyName(x.name, x.group, x.path) : studyEnglishName(x.name, x.path));
function cover(id: string) {
  const image = savedCard("unity:" + id)?.image;
  return (image && cardCoverURL(image)) || (base + "effect-covers/unity/" + id + ".webp");
}
const kindLabel = (type: string) =>
  type === "scene"
    ? t("Scene", "场景")
    : type === "shader"
      ? "ShaderLab"
      : "Compute";
const browseURL = () => {
  const url = new URL(location.href);
  for (const name of ["case", "scene", "ref", "t"])
    url.searchParams.delete(name);
  return url;
};
function detailURL(id: string, scene?: string) {
  const url = browseURL();
  url.pathname = base + "effects/";
  url.searchParams.set("collection", "unity");
  url.searchParams.set("case", id);
  if (scene) url.searchParams.set("scene", scene);
  return url.href;
}
function detailLink(text: string, id: string, scene?: string) {
  return link(text, detailURL(id, scene));
}
const studyBatchSize = 36;
let archive: Archive,
  rows: Item[],
  byId: Map<string, Item>,
  programs: Map<string, Program>,
  references = new Map<string, string>();
let playFrames = new Map<string, { id: string; notes: string[] }>();
let view: View | undefined,
  ticket = 0,
  paused = false,
  compare = false,
  current: Item | undefined,
  limit = studyBatchSize;
function source(path: string) {
  const sub = archive.modules?.find((s) => path.startsWith(s.path + "/"));
  const file = sub ? path.slice(sub.path.length + 1) : path;
  return (
    (sub?.url ?? archive.source) +
    "/blob/" +
    (sub?.revision ?? archive.revision) +
    "/" +
    file.split("/").map(encodeURIComponent).join("/")
  );
}
function groupName(g: string) {
  return zh ? (archive.groups[g] ?? g) : g.replace(/([a-z])([A-Z])/g, "$1 $2");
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
            title(r),
            r.name,
            r.path,
            r.group,
            archive.groups[r.group],
            r.kind === "scene"
              ? r.programs.map((x) => programs.get(x)?.name ?? "").join(" ")
              : r.shaderName,
          ].join(" "),
        ).includes(query)),
  );
  el("count").textContent = t(matches.length + " matches", matches.length + " 项");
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
  if (batch > 0) moreButton.textContent = t(`Show ${batch} more`, `再显示 ${batch} 项`);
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
function related(label: string, items: Item[], sceneContext?: string) {
  items = items.filter(item => listed("unity",item.id));
  if (!items.length) return;
  const h = document.createElement("h2");
  h.textContent = label;
  const wrap = document.createElement("div");
  wrap.className = "links";
  for (const other of items)
    wrap.append(detailLink(title(other), other.id, sceneContext));
  el("relations").append(h, wrap);
}
function content(item: Item, study?: Study) {
  const src = el<HTMLAnchorElement>("source-link");
  src.href = source(item.path);
  const downloads = effectSkillPackages("unity", item.id).map((slug) => {
    const filename = slug + ".zip";
    const name = t("Download Skill", "下载 Skill");
    const anchor = link(name + " · " + slug + " ↓", base + filename);
    anchor.download = filename;
    anchor.className = "source-action";
    return anchor;
  });
  el("merged-packages").replaceChildren(...downloads);
  const manage = el<HTMLAnchorElement>("manage-entry");
  manage.hidden = !localGalleryEditor;
  if (localGalleryEditor) manage.href = galleryManagerURL(lang, "unity:" + item.id);
  const files = el("files");
  files.replaceChildren();
  const deps = study
    ? [...study.models, ...study.textures, ...study.materials, ...study.scripts]
    : [];
  const ul = document.createElement("ul");
  for (const path of [
    ...new Set([
      item.path,
      ...(view?.manifest?.dependencies ?? deps.map((d) => d.path)),
    ]),
  ]) {
    const li = document.createElement("li");
    li.append(link(path, source(path)));
    ul.append(li);
  }
  files.append(ul);
  writePrompt(item, study);
}
let currentPrompt: (() => void) | undefined;
let viewingSource = false;
function writePrompt(item: Item, study?: Study, resetFeedback = true) {
  if (resetFeedback) {
    clearCopyFeedback(el("copy"));
    if (!el("copy").hasAttribute("aria-label")) buttonLabel("copy", labels.copy, "copy");
    el("copy-status").textContent = "";
  }
  const output = document.querySelector<HTMLSelectElement>("#render-output")?.value ?? "";
  el("prompt").textContent = makeStudyPrompt(item, study, programs, lang, view, output) + studioPromptSuffix(lang);
}
function syncCompare() {
  stagePanel.classList.toggle("is-comparing", compare);
  el("ref-frame").hidden = !compare;
  el("compare").setAttribute("aria-pressed", String(compare));
}
async function detail(item: Item, seq: number) {
  const preferredScope = parameterCase === item.id ? parameterGroups.active : "effect";
  const refocusContext = el("context-picker").contains(document.activeElement);
  parameterCase = item.id;
  parameterGroups.update(false, false);
  const query = new URL(location.href).searchParams;
  const filmMethod = item.kind === "shader" && item.group === "FilmInterference";
  let study: Study | undefined;
  if (item.kind === "scene") study = item;
  else {
    const preferred = query.get("scene");
    const id =
      preferred === "standalone" || (!preferred && (item.kind === "compute" || (filmMethod && !query.has("ref"))))
        ? ""
        : preferred && item.scenes.includes(preferred)
          ? preferred
          : item.scenes[0];
    const match = byId.get(id);
    if (match?.kind === "scene") study = match;
  }
  document.title = title(item) + " · GameDev-AI";
  el("source-path").textContent = item.path;
  el("case-title").textContent = title(item);
  const card = savedCard("unity:" + item.id);
  const description = el("case-summary");
  description.textContent = card?.summary?.[lang] ?? "";
  description.hidden = !description.textContent;
  const english = card?.title?.en ?? studyEnglishName(item.name, item.path);
  el("case-english-name").textContent = english;
  el("case-english-name").hidden = !zh || english === title(item);
  showFilmNavigation(el("case-tags"), "unity", item.id, lang);
  showDetailTags(el("case-tags"), {
    collection: "unity", kind: item.kind, slug: item.name, group: item.group,
    path: item.path, category: unityCategory(item),
  }, lang, card);
  el("group-name").textContent =
    groupName(item.group) + " / " + kindLabel(item.kind);
  const back = el<HTMLAnchorElement>("back");
  back.href = String(galleryReturnURL());
  bindBrowseBack(back, base, lang);
  for (const key of ["reset", "pause"])
    el<HTMLButtonElement>(key).disabled = true;
  currentPrompt = undefined;
  activateTab("parameters", false, true);
  buttonLabel("pause", labels.pause, "pause");
  el("parameter-message").textContent = t(
    "Loading parameters…",
    "正在读取参数…",
  );
  el<HTMLDetailsElement>("diagnostics").open = false;
  el<HTMLDetailsElement>("assets").open = false;
  el("pause").setAttribute("aria-pressed", "false");
  el("context-picker").replaceChildren();
  el("diagnostics").hidden = true;
  el("issues").replaceChildren();
  el("scene-settings").replaceChildren();
  el("render-settings").replaceChildren();
  el("scene-properties").replaceChildren();
  el("properties").replaceChildren();
  el("relations").replaceChildren();
  const poster = new Image();
  poster.className = "unity-stage-poster";
  poster.alt = "";
  poster.fetchPriority = "high";
  poster.src = cover(item.id);
  el("stage").replaceChildren(poster);
  for (const key of ["ready", "failed", "notes", "behaviors"])
    delete el("stage").dataset[key];
  el("compare").hidden = true;
  compare = false;
  syncCompare();
  paused = false;
  currentPrompt = () => writePrompt(item, study, false);
  el("pause").hidden = false;
  el("ref-label").textContent = "Unity";
  el("live-label").textContent = item.kind !== "scene" && !new URL(location.href).searchParams.has("scene") ? t("Three.js · Effect gallery studio","Three.js · 效果馆展台") : study
    ? "Three.js · " + study.name
    : t("Three.js · Standalone preview", "Three.js · 独立预览");
  el("state").textContent = t("Loading scene assets…", "正在载入场景资源…");
  const requestedPhase = query.get("ref");
  const sourceView = !!study && references.has(study.id) && (requestedPhase === "edit" || requestedPhase === "play");
  viewingSource = sourceView;
  const phase = (requestedPhase === "play" || requestedPhase === "compare-play") && study && playFrames.has(study.id) ? "play" : "edit";
  if (sourceView && (!query.has("t") || requestedPhase !== phase)) {
    const url = new URL(location.href);
    url.searchParams.set("ref", phase);
    url.searchParams.set("t", phase === "play" ? String(8 / 30) : "0");
    history.replaceState(history.state, "", url);
  }
  const refSelect = el<HTMLSelectElement>("ref-mode");
  const sync = el<HTMLButtonElement>("match-frame");
  sync.textContent = t("Reset to reference frame", "重置为参考帧");
  sync.onclick = () => {
    const u = new URL(location.href);
    if (!viewingSource) previousTime = { id: u.searchParams.get("case"), value: u.searchParams.get("t") };
    const play = refSelect.value === "play";
    u.searchParams.set("t", play ? String(8 / 30) : "0");
    u.searchParams.set("ref", play ? "play" : "edit");
    history.replaceState(history.state, "", u);
    route();
  };
  refSelect.hidden = true;
  refSelect.replaceChildren();
  const refImage = el<HTMLImageElement>("reference");
  refImage.removeAttribute("src");
  refImage.alt = t("Unity reference render", "Unity 参考渲染");
  function showReference(url: string) {
    refImage.src = assets + url;
    el("compare").hidden = false;
    const runtime = study && playFrames.get(study.id);
    if (runtime) {
      refSelect.hidden = false;
      refSelect.ariaLabel = t("Unity reference phase", "Unity 对照阶段");
      refSelect.replaceChildren(
        option(t("Scene opened", "打开场景"), "edit"),
        option(t("Play · frame 8", "运行第 8 帧"), "play"),
      );
      refSelect.value = phase;
      if (refSelect.value === "play") {
        refImage.src = base + "unity-play/frames/" + runtime.id + ".jpg";
        el("ref-label").textContent = t("Unity · Play, frame 8", "Unity · 运行第 8 帧");
      }
      refSelect.onchange = () => {
        const play = refSelect.value === "play";
        refImage.src = play ? base + "unity-play/frames/" + runtime.id + ".jpg" : assets + url;
        el("ref-label").textContent = play ? t("Unity · Play, frame 8", "Unity · 运行第 8 帧") : t("Unity · Scene opened", "Unity · 打开场景");
        if (!viewingSource) {
          const address = new URL(location.href);
          address.searchParams.set("ref", play ? "compare-play" : "compare");
          history.replaceState(history.state, "", address);
        }
      };
    }
  }
  const ref = study && references.get(study.id);
  if (ref) {
    showReference(ref);
    compare = sourceView || requestedPhase === "compare" || requestedPhase === "compare-play";
    syncCompare();
  }
  if (item.kind !== "scene" && item.scenes.length) {
    const section = el("context-picker"),
      label = document.createElement("label"),
      picker = document.createElement("select");
    label.textContent = t("Preview context ", "预览场景 ");
    picker.add(option(filmMethod ? t("Single material", "独立材质") : t("Effect gallery studio", "效果馆展台"), "studio"));
    if (!filmMethod) picker.add(option(t("Standalone program", "独立程序"), "standalone"));
    for (const id of item.scenes) {
      const linked = byId.get(id);
      if (linked && (filmMethod || listed("unity",linked.id))) {
        const choice = option(filmMethod ? t("Original Unity scene", "Unity 原始场景") : zh ? title(linked) : linked.path, id);
        choice.title = linked.path;
        picker.add(choice);
      }
    }
    for (const choice of picker.options) if (!choice.title) choice.title = choice.text;
    picker.value = filmMethod ? study?.id ?? "studio" : query.get("scene") ?? "studio";
    picker.onchange = () => {
      history.pushState({ ...history.state, nestedCase: true }, "", detailURL(item.id, picker.value === "studio" ? undefined : picker.value));
      route();
    };
    label.append(picker);
    section.append(label);
  }
  content(item, study);
  if (item.kind === "scene")
    related(
      t("Scene programs", "场景使用的着色器"),
      item.programs.flatMap((id) => programs.get(id) ?? []),
      item.id,
    );
  else
    related(
      t("Scenes using this program", "使用此程序的场景"),
      item.scenes.flatMap((id) => byId.get(id) ?? []),
    );
  try {
    const { startView } = await import("./viewer");
    if (seq !== ticket) return;
    const mount = document.createElement("div");
    mount.style.cssText = "width:100%;height:100%";
    el("stage").append(mount);
    const opened = await startView(mount, item, study, programs, assets, sourceView);
    if (seq !== ticket) {
      opened.dispose();
      return;
    }
    view = opened;
    mountStudioPanel(el("scene-settings"), mount.querySelector("canvas"), { embedded: true });
    opened.onOrbitPause(() => showPaused(true));
    el("stage").dataset.ready = "true";
    el("stage").dataset.notes = JSON.stringify(view.notes);
    el("stage").dataset.behaviors = JSON.stringify(view.behaviors);
    if (new URL(location.href).searchParams.has("t")) {
      paused = true;
      buttonLabel("pause", t("Resume", "继续"), "play");
      el("pause").setAttribute("aria-pressed", "true");
    }
    if (view.reference?.file) {
      showReference(view.reference.file);
      el("ref-label").textContent =
        view.reference.mode === "authored"
          ? t("Unity · Authored camera, editor frame", "Unity · 原相机编辑器帧")
          : t("Unity · Bounds-framed camera", "Unity · 自动取景参考帧");
    }
    if (sourceView) {
      compare = true;
      syncCompare();
      el("live-label").textContent = t("Three.js · Unity scene", "Three.js · Unity 原场景");
      if (phase === "play" && !refSelect.hidden)
        el("ref-label").textContent = t("Unity · Play, frame 8", "Unity · 运行第 8 帧");
    }
    const hints = [
      ...view.notes,
      ...(view.reference?.warnings ?? []),
      ...(study
        ? (playFrames
            .get(study.id)
            ?.notes.map(
              (n) => t("Unity Play log · ", "Unity 运行日志 · ") + n,
            ) ?? [])
        : []),
    ];
    el("state").textContent = opened.interactionHint ? opened.interactionHint[lang] : t(
      "Drag to orbit · Scroll or pinch to zoom",
      "拖动环绕 · 滚轮或双指缩放",
    );
    el("pause").hidden = !opened.playable;
    if (!opened.playable && !opened.interactionHint) el("state").textContent = t("Static study · ", "静态演示 · ") + el("state").textContent;
    if (view.manifest?.withheld?.length) {
      el("state").textContent +=
        " · " +
        t(
          "Some original assets are available in the local edition.",
          "部分原资源在本地完整版中显示。",
        );
    }
    if (hints.length) {
      el("diagnostics").hidden = false;
      el("diagnostics-label").textContent =
        t("Render notes", "还原说明") + " (" + hints.length + ")";
      for (const h of hints) {
        const li = document.createElement("li");
        li.textContent = h;
        el("issues").append(li);
      }
    }

    for (const key of ["reset", "pause"])
      el<HTMLButtonElement>(key).disabled = false;
    if (opened.outputs?.length && opened.setOutput) {
      const wrap = el("render-settings"),
        label = document.createElement("label"),
        picker = document.createElement("select");
      label.textContent = t("Render output ", "渲染输出 ");
      picker.add(option(t("Scene camera", "场景相机"), ""));
      for (const name of opened.outputs) {
        const choice = option(outputLabel(name, lang), name);
        choice.title = name;
        picker.add(choice);
      }
      picker.id = "render-output";
      picker.onchange = () => {
        opened.setOutput?.(picker.value || null);
        writePrompt(item, study);
      };
      label.append(picker);
      wrap.append(label);
    }
    // In an authored scene used to preview a shader, controls for the other
    // materials belong to that context. Match exported IDs, not material captions.
    const sceneMaterials = new Set(opened.manifest?.materials
      .filter(material => item.kind === "shader" && material.shaderGuid !== item.id)
      .map(material => material.name + " · " + material.id.slice(0, 6)));
    const allFields = [...opened.parameters].filter(([, values]) => values.length);
    const refreshFields: Array<(field: Edit) => void> = [];
    for (const sceneGroup of [false, true]) {
      const fields = allFields.filter(([name]) => sceneMaterials.has(name) === sceneGroup);
      if (!fields.length) continue;
      const wrap = el(sceneGroup ? "scene-properties" : "properties"),
        picker = document.createElement("select"),
        controls = document.createElement("div");
      const caption = sceneGroup ? t("Scene material", "场景材质") : t("Material", "材质");
      picker.ariaLabel = caption;
      controls.className = "controls";
      const names = fields.map(([name]) => materialName(name, lang));
      const occurrences = new Map<string, number>();
      fields.forEach(([raw], index) => {
        const name = names[index];
        const n = (occurrences.get(name) ?? 0) + 1;
        occurrences.set(name, n);
        const choice = option(names.indexOf(name) === names.lastIndexOf(name) ? name : name + " " + n, raw);
        choice.title = raw;
        picker.add(choice);
      });
      const materialLabel = document.createElement("label");
      materialLabel.textContent = caption;
      picker.id = sceneGroup ? "scene-material-select" : "material-select";
      materialLabel.htmlFor = picker.id;
      let refreshField: (field: Edit) => void;
      const draw = () => {
        picker.title = picker.value;
        refreshField = renderFields(controls, opened.parameters.get(picker.value) ?? [], (field) => {
          if (opened.manualEdit(field)) showPaused(true);
          if (!el("pane-prompt").hidden) currentPrompt?.();
        });
      };
      refreshFields.push(field => refreshField(field));
      picker.onchange = draw;
      if (fields.length > 1) wrap.append(materialLabel, picker);
      else if (sceneGroup) {
        const title = document.createElement("h3");
        title.textContent = t("Scene material · ", "场景材质 · ") + names[0];
        wrap.append(title);
      }
      wrap.append(controls);
      draw();
    }
    opened.onParameterChange(field => {
      for (const refresh of refreshFields) refresh(field);
      if (!el("pane-prompt").hidden) currentPrompt?.();
    });
    const hasEffect = el("properties").childElementCount > 0;
    const hasScene = ["scene-settings", "context-picker", "render-settings", "scene-properties"]
      .some(id => el(id).childElementCount > 0);
    parameterGroups.update(hasEffect, hasScene, preferredScope);
    if (refocusContext && parameterGroups.active === "scene")
      el("context-picker").querySelector("select")?.focus({ preventScroll: true });
    el("parameter-message").textContent = hasEffect || hasScene ? ""
      : t("This study has no adjustable parameters.", "这个实验没有可调参数。");
    content(item, study);
  } catch (err) {
    if (seq === ticket) {
      parameterGroups.update(false, el("context-picker").childElementCount > 0);
      console.error(err);
      el("stage").dataset.failed = "true";
      el("parameter-message").textContent = t(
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
      if (ref) {
        compare = true;
        syncCompare();
      }
    }
  }
}
function route() {
  const seq = ++ticket;
  view?.dispose();
  view = undefined;
  const requested = new URLSearchParams(location.search).get("case");
  if (redirectUnlisted("unity", requested)) return;
  const q = new URLSearchParams(location.search), id = q.get("case");
  current = id ? byId.get(id) : undefined;
  el("error").textContent =
    id && !current ? t("Unknown case ID.", "找不到这个案例。") : "";
  el("library").hidden = !!current;
  el("detail").hidden = !current;
  if (current) {
    moreButton.hidden = true;
    moreCards.refresh();
    if (previousTime?.id !== id) previousTime = undefined;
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
const refreshVisiblePrompt = () => { if (!el("pane-prompt").hidden) currentPrompt?.(); };
el("scene-settings").addEventListener("studiosettingschange", refreshVisiblePrompt);
document.querySelector(".tab-strip")!.addEventListener("tabchange", refreshVisiblePrompt);
el("reset").onclick = () => view?.reset();
let previousTime: { id: string | null; value: string | null } | undefined;
el("compare").onclick = () => {
  const url = new URL(location.href);
  compare = !compare;
  if (compare) url.searchParams.set("ref", el<HTMLSelectElement>("ref-mode").value === "play" ? "compare-play" : "compare");
  else url.searchParams.delete("ref");
  if (!compare && viewingSource) {
    const saved = previousTime?.id === url.searchParams.get("case") ? previousTime?.value : null;
    if (saved == null) url.searchParams.delete("t");
    else url.searchParams.set("t", saved);
    previousTime = undefined;
    history.replaceState(history.state, "", url);
    route();
    return;
  }
  history.replaceState(history.state, "", url);
  syncCompare();
};
el("copy").onclick = async () => {
  const item = current;
  if (!item || !currentPrompt) return;
  currentPrompt();
  const text = el("prompt").textContent;
  if (!text?.trim()) return;
  const copied = await copyText(text);
  if (copied) recordEffectCopy("unity:" + item.id);
  if (current !== item) return;
  showCopyFeedback(el("copy"), copied, el("copy-status"));
  if (!copied) {
    activateTab("prompt", true);
    const range = document.createRange();
    range.selectNodeContents(el("prompt"));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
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
  moreCards.dispose();
  view?.dispose();
  view = undefined;
});
window.addEventListener("pageshow", event => {
  if (!event.persisted || !view) return;
  const canvas = el("stage").querySelector("canvas");
  if (canvas?.getContext("webgl2")?.isContextLost()) route();
});
async function init() {
  const [i, refs, plays] = await Promise.all([
    fetch(base + "unity-index.json").then((r) => {
      if (!r.ok) throw Error(String(r.status));
      return r.json();
    }),
    fetch(assets + "index.json")
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
    fetch(base + "unity-play/index.json")
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ]);
  playFrames = new Map(
    plays.map((p: { id: string; notes: string[] }) => [p.id, p]),
  );
  archive = i;
  el<HTMLAnchorElement>("archive-source").href = archive.source;
  references = new Map(
    refs
      .filter((x: { reference?: string }) => x.reference)
      .map((x: { id: string; reference: string }) => [x.id, x.reference]),
  );
  rows = [...archive.scenes, ...archive.programs];
  byId = new Map(rows.map((x) => [x.id, x]));
  rows = rows.filter(item => listed("unity", item.id));
  programs = new Map(archive.programs.map((x) => [x.id, x]));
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
