import { siteHeader } from "../ui/navigation";
import "./style.css";
import {
  activateTab,
  addIcons,
  bindTabs,
  buttonLabel,
  icon,
  renderFields,
} from "./workspace-ui";
import { localLanguage } from "../language";
import { copyText } from "../clipboard";
import { clearCopyFeedback, showCopyFeedback } from "../ui/feedback";
import type { Archive, Item, Program, Study } from "./index-types";
import type { View } from "./viewer";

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
el("site-header").outerHTML = siteHeader("unity", lang);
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
  back: t("All studies", "全部实验"),
  reset: t("Reset camera", "复位镜头"),
  pause: t("Pause", "暂停"),
  compare: t("Compare", "对照 Unity"),
  copy: t("Copy implementation prompt", "复制复现提示词"),
  "prompt-label": t("Implementation prompt", "复现提示词"),
  "assets-label": t("Source files and dependencies", "源文件与依赖"),
  "source-link": t("Open original source", "查看原始源码"),
};
for (const [id, value] of Object.entries(labels)) el(id).textContent = value;
addIcons();
bindTabs();
buttonLabel("reset", labels.reset, "reset");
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
  location.assign(url);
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
const title = (x: Item) =>
  x.name
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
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
  url.searchParams.set("case", id);
  if (scene) url.searchParams.set("scene", scene);
  return url.href;
}
function detailLink(text: string, id: string, scene?: string) {
  return link(text, detailURL(id, scene));
}
let archive: Archive,
  rows: Item[],
  byId: Map<string, Item>,
  programs: Map<string, Program>,
  references = new Map<string, string>();
let previewThumbs = new Set<string>();
let playFrames = new Map<string, { id: string; notes: string[] }>();
let view: View | undefined,
  ticket = 0,
  paused = false,
  compare = false,
  current: Item | undefined,
  limit = 36;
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
function list() {
  const query = words(search.value);
  const k = kind.value;
  const items = rows.filter(
    (r) =>
      (k === "all" || r.kind === k) &&
      (!group.value || r.group === group.value) &&
      (!query ||
        words(
          [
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
  el("count").textContent = t(items.length + " matches", items.length + " 项");
  el("clear-filters").hidden =
    !search.value && !group.value && kind.value === "scene";
  const results = el("results");
  results.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty-results";
    empty.textContent = t(
      "No studies match. Try another term or clear the filters.",
      "没有匹配的实验，换个关键词或清除筛选即可重新浏览。",
    );
    results.append(empty);
  }
  for (const row of items.slice(0, limit)) {
    const a = detailLink("", row.id);
    a.className = "card";
    const thumb = document.createElement("picture");
    const previewId =
      references.has(row.id) || previewThumbs.has(row.id)
        ? row.id
        : row.kind !== "scene"
          ? row.scenes.find((id) => references.has(id) || previewThumbs.has(id))
          : undefined;
    if (previewId) {
      const ref = references.get(previewId);
      const img = new Image();
      img.loading = results.childElementCount < 4 ? "eager" : "lazy";
      img.decoding = "async";
      img.src = ref
        ? assets + ref
        : base + "unity-thumbs/" + previewId + ".jpg";
      if (previewId !== row.id)
        thumb.title = t("Preview from a linked scene", "关联场景预览");
      img.alt = "";
      thumb.append(img);
    } else {
      const code = document.createElement("code");
      code.textContent =
        row.kind === "scene"
          ? ".unity"
          : row.kind === "shader"
            ? ".shader"
            : ".compute";
      thumb.className = "source-tile";
      thumb.append(icon(row.kind), code);
    }
    const meta = document.createElement("span");
    meta.className = "meta";
    const b = document.createElement("b"),
      small = document.createElement("small");
    b.textContent = title(row);
    small.textContent = groupName(row.group) + " · " + kindLabel(row.kind);
    meta.append(b, small);
    a.append(thumb, meta);
    results.append(a);
  }
  if (items.length > limit) {
    const b = document.createElement("button");
    b.id = "more";
    const batchSize = Math.min(36, items.length - limit);
    b.textContent = t(`Show ${batchSize} more`, `再显示 ${batchSize} 项`);
    b.onclick = (event) => {
      const firstAdded = limit;
      limit += batchSize;
      list();
      if (event.detail === 0) results.querySelectorAll<HTMLAnchorElement>(".card")[firstAdded]?.focus();
    };
    results.append(b);
  }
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
  history.replaceState({}, "", u);
  limit = 36;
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
function writePrompt(item: Item, study?: Study) {
  clearCopyFeedback(el("copy"));
  buttonLabel("copy", labels.copy, "copy");
  el("copy-status").textContent = "";
  const lines = [
    t(
      "Recreate this LearnUnityShader study in Three.js and WebGL2.",
      "用 Three.js 和 WebGL2 复现这个 LearnUnityShader 实验。",
    ),
    source(item.path),
  ];
  if (study)
    lines.push(
      t(
        "Rebuild the scene hierarchy, camera projection, transforms, lights, original mesh submeshes, texture transforms and sampling in ",
        "按此原场景还原层级、相机投影、变换、灯光、子网格和贴图采样参数：",
      ) + source(study.path),
    );
  const selected =
    item.kind === "scene"
      ? item.programs.flatMap((id) => programs.get(id) ?? [])
      : [item];
  if (
    item.group === "ShaderToy" ||
    selected.some((p) => p.group === "ShaderToy")
  )
    lines.push(
      t(
        "Keep the original author credits and license terms: ",
        "保留原作者署名及相应许可：",
      ) + new URL(base + "unity-shader-notices.md", location.origin).href,
    );
  for (const p of selected) {
    lines.push(p.shaderName + " — " + source(p.path));
    if (p.kernels.length) lines.push("Kernels: " + p.kernels.join(", "));
    if (p.properties.length)
      lines.push(p.properties.map((v) => v.key + "=" + v.default).join(", "));
  }
  if (study?.scripts.length)
    lines.push(...study.scripts.map((s) => source(s.path)));
  if (view?.manifest)
    for (const m of view.manifest.materials) {
      const props = [...m.floats, ...m.colors, ...m.vectors].map(
        (v) => v.name + "=" + JSON.stringify(v.value),
      );
      const samples = m.textures
        .filter((x) => x.id)
        .map(
          (x) =>
            x.name +
            "=" +
            (x.source || x.id) +
            " × " +
            x.scale.join(",") +
            " + " +
            x.offset.join(","),
        );
      lines.push(
        m.name + " [" + m.shader + "] " + [...props, ...samples].join(", "),
      );
    }
  if (view)
    for (const [name, fields] of view.parameters) {
      if (fields.length)
        lines.push(
          name +
            " → " +
            fields
              .map(
                (f) =>
                  f.label.split(" · ")[0] +
                  "=" +
                  Number(f.value.toPrecision(6)),
              )
              .join(", "),
        );
    }
  lines.push(
    t(
      "Provide runnable code. Compare the initial frame at the authored camera, then verify movement, material response and interactions separately.",
      "交付可运行代码，先在原镜头对照初始帧，再逐项验证动画、材质响应和交互。",
    ),
  );
  el("prompt").textContent = lines.join("\n\n");
}
function syncCompare() {
  stagePanel.classList.toggle("is-comparing", compare);
  el("ref-frame").hidden = !compare;
  el("compare").setAttribute("aria-pressed", String(compare));
}
async function detail(item: Item, seq: number) {
  let study: Study | undefined;
  if (item.kind === "scene") study = item;
  else {
    const preferred = new URL(location.href).searchParams.get("scene");
    const id =
      preferred === "standalone"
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
  el("group-name").textContent =
    groupName(item.group) + " / " + kindLabel(item.kind);
  el<HTMLAnchorElement>("back").href = browseURL().href;
  for (const key of ["reset", "pause"])
    el<HTMLButtonElement>(key).disabled = true;
  activateTab("parameters");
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
  el("properties").replaceChildren();
  el("relations").replaceChildren();
  el("stage").replaceChildren();
  for (const key of ["ready", "failed", "notes", "behaviors"])
    delete el("stage").dataset[key];
  el("compare").hidden = true;
  compare = false;
  syncCompare();
  paused = false;
  el("ref-label").textContent = "Unity";
  el("live-label").textContent = study
    ? "Three.js · " + study.name
    : t("Three.js · Standalone preview", "Three.js · 独立预览");
  el("state").textContent = t("Loading scene assets…", "正在载入场景资源…");
  const refSelect = el<HTMLSelectElement>("ref-mode");
  const sync = el<HTMLButtonElement>("match-frame");
  sync.textContent = t("Replay at reference time", "按参考时刻重播");
  sync.onclick = () => {
    const u = new URL(location.href);
    const play = refSelect.value === "play";
    u.searchParams.set("t", play ? String(8 / 30) : "0");
    u.searchParams.set("ref", play ? "play" : "edit");
    history.replaceState({}, "", u);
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
      refSelect.onchange = () => {
        const play = refSelect.value === "play";
        refImage.src = play
          ? base + "unity-play/frames/" + runtime.id + ".jpg"
          : assets + url;
        el("ref-label").textContent = play
          ? "Unity · Play"
          : view?.reference?.mode === "framed"
            ? t("Unity · Framed", "Unity · 自动取景")
            : t("Unity · Authored camera", "Unity · 原相机");
      };
    }
  }
  const ref = study && references.get(study.id);
  if (ref) showReference(ref);
  if (item.kind !== "scene" && item.scenes.length) {
    const section = el("context-picker"),
      label = document.createElement("label"),
      picker = document.createElement("select");
    label.textContent = t("Preview context ", "预览场景 ");
    picker.add(option(t("Standalone program", "独立程序"), "standalone"));
    for (const id of item.scenes) {
      const linked = byId.get(id);
      if (linked) picker.add(option(linked.path, id));
    }
    for (const choice of picker.options) choice.title = choice.text;
    picker.value = study?.id ?? "standalone";
    picker.onchange = () => {
      history.pushState({}, "", detailURL(item.id, picker.value));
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
    const opened = await startView(mount, item, study, programs, assets);
    if (seq !== ticket) {
      opened.dispose();
      return;
    }
    view = opened;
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
    const phase = new URL(location.href).searchParams.get("ref");
    if (phase === "play" || phase === "edit") {
      compare = true;
      syncCompare();
      if (phase === "play" && !refSelect.hidden) {
        refSelect.value = "play";
        refSelect.dispatchEvent(new Event("change"));
      }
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
    el("state").textContent = t(
      "Drag to orbit · Scroll or pinch to zoom",
      "拖动环绕 · 滚轮或双指缩放",
    );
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
      const wrap = el("properties"),
        label = document.createElement("label"),
        picker = document.createElement("select");
      label.textContent = t("Render output ", "渲染输出 ");
      picker.add(option(t("Scene camera", "场景相机"), ""));
      for (const name of opened.outputs) picker.add(option(name, name));
      picker.onchange = () => opened.setOutput?.(picker.value || null);
      label.append(picker);
      wrap.append(label);
    }
    const fields = [...view.parameters].filter(([, values]) => values.length);
    if (fields.length) {
      const wrap = el("properties"),
        picker = document.createElement("select"),
        controls = document.createElement("div");
      picker.ariaLabel = t("Material", "材质");
      controls.className = "controls";
      for (const [name] of fields) picker.add(option(name, name));
      const materialLabel = document.createElement("label");
      materialLabel.textContent = t("Material", "材质");
      picker.id = "material-select";
      materialLabel.htmlFor = picker.id;
      const draw = () =>
        renderFields(controls, opened.parameters.get(picker.value) ?? [], () =>
          writePrompt(item, study),
        );
      picker.onchange = draw;
      wrap.append(materialLabel, picker, controls);
      draw();
    }
    el("parameter-message").textContent = el("properties").childElementCount
      ? ""
      : t(
          "This study has no editable material parameters.",
          "这个实验没有可调的材质参数。",
        );
    content(item, study);
  } catch (err) {
    if (seq === ticket) {
      el("stage").dataset.failed = "true";
      el("parameter-message").textContent = t(
        "Parameters require the interactive preview.",
        "预览加载成功后可调节参数。",
      );
      el("state").textContent =
        t("Interactive preview could not load. ", "实时预览未能载入。") +
        String(err);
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
  const q = new URL(location.href).searchParams,
    id = q.get("case");
  current = id ? byId.get(id) : undefined;
  el("error").textContent =
    id && !current ? t("Unknown case ID.", "找不到这个案例。") : "";
  el("library").hidden = !!current;
  el("detail").hidden = !current;
  if (current) {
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
el("pause").onclick = () => {
  paused = !paused;
  view?.pause(paused);
  el("pause").setAttribute("aria-pressed", String(paused));
  buttonLabel(
    "pause",
    paused ? t("Resume", "继续") : labels.pause,
    paused ? "play" : "pause",
  );
};
el("reset").onclick = () => view?.reset();
el("compare").onclick = () => {
  compare = !compare;
  syncCompare();
};
el("copy").onclick = async () => {
  const copied = await copyText(el("prompt").textContent ?? "");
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
    u.pathname === location.pathname
  ) {
    e.preventDefault();
    history.pushState({}, "", u);
    route();
    window.scrollTo(0, 0);
  }
});
window.addEventListener("popstate", () => route());
window.addEventListener("pagehide", () => {
  view?.dispose();
  view = undefined;
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted && archive) route();
});
async function init() {
  const [i, refs, plays, thumbs] = await Promise.all([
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
    fetch(base + "unity-thumbs/index.json")
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ]);
  previewThumbs = new Set(thumbs);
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
  el("error").textContent = String(e);
});
