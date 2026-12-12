import { translate } from "../language";
import { savedPreviewQuery } from "../catalog/preview-default-state";
import entries from "../content/post-inputs.json";
import "./post-image-picker.css";

const base = import.meta.env.BASE_URL;
const defaultURL = base + "media/post-process-reference.webp";
const directory = base + "media/post-inputs/";
const library = [
  { id: "default", label: translate("Default reference", "默认参考图"), url: defaultURL, thumbnail: defaultURL },
  ...entries.map(entry => ({ id: entry.id, label: entry.label, url: directory + entry.file, thumbnail: directory + entry.thumbnail })),
];

export function postImageSelection(id: string | null) { return library.find(entry => entry.id === id); }
type Source = string | File;
export function mountPostImagePicker(canvas: HTMLCanvasElement,
  replace: (source: Source, id: string) => Promise<boolean>, initialId = "default") {
  const workspace = canvas.closest<HTMLElement>(".preview-workspace");
  const host = workspace?.querySelector<HTMLElement>(".preview-topbar > .preview-model-tools");
  if (!workspace || !host) return () => {};
  const events = new AbortController(), options = { signal: events.signal };
  const panel = document.createElement("div");
  panel.className = "post-image-picker";
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", translate("Preview images", "预览图片"));
  const strip = document.createElement("div");
  strip.className = "post-image-thumbnails";
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.hidden = true;
  const upload = document.createElement("button");
  upload.type = "button";
  upload.className = "post-image-upload";
  upload.title = translate("Import local image", "导入本地图片");
  upload.setAttribute("aria-label", upload.title);
  upload.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6M17 4v6m-3-3h6"/></svg>';
  const status = document.createElement("span");
  status.className = "post-image-status";
  status.setAttribute("role", "status");
  status.hidden = true;
  const buttons = new Map<string, HTMLButtonElement>();
  let current = initialId, generation = 0, disposed = false;
  let localFile: File | undefined, localURL: string | undefined;
  const local = document.createElement("button");
  local.type = "button";
  local.className = "post-image-thumb";
  local.dataset.imageId = "local";
  local.hidden = true;
  const localThumb = document.createElement("img");
  localThumb.alt = "";
  local.append(localThumb);
  function select(id: string) {
    current = id;
    for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(key === id));
  }
  function message(text = "") {
    status.textContent = text;
    status.hidden = !text;
  }
  async function choose(source: Source, id: string, newlyImported = false) {
    if (disposed) return;
    // A click on the current selection also supersedes any pending load.
    const ticket = ++generation;
    panel.setAttribute("aria-busy", "true");
    message(translate("Loading image…", "正在加载图片…"));
    try {
      const applied = await replace(source, id);
      if (disposed || ticket !== generation || !applied) return;
      if (newlyImported && source instanceof File) {
        if (localURL) URL.revokeObjectURL(localURL);
        localFile = source;
        localURL = URL.createObjectURL(source);
        localThumb.src = localURL;
        local.title = source.name;
        local.setAttribute("aria-label", translate("Local image", "本地图片") + ": " + source.name);
        local.hidden = false;
      }
      select(id);
      const url = new URL(location.href);
      if (id !== "local" && (id !== "default" || savedPreviewQuery().has("studio.referenceImage")))
        url.searchParams.set("studio.referenceImage", id);
      else url.searchParams.delete("studio.referenceImage");
      history.replaceState(history.state, "", url);
      message();
    } catch {
      if (!disposed && ticket === generation) message(translate("Cannot load image. Try another file.", "图片无法加载，请更换图片。"));
    } finally {
      if (!disposed && ticket === generation) panel.setAttribute("aria-busy", "false");
    }
  }
  for (const entry of library) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "post-image-thumb";
    button.dataset.imageId = entry.id;
    button.title = entry.label;
    button.setAttribute("aria-label", entry.label);
    const thumb = document.createElement("img");
    thumb.alt = "";
    thumb.src = entry.thumbnail;
    thumb.decoding = "async";
    button.append(thumb);
    button.addEventListener("click", () => void choose(entry.url, entry.id), options);
    buttons.set(entry.id, button);
    strip.append(button);
  }
  local.addEventListener("click", () => { if (localFile) void choose(localFile, "local"); }, options);
  buttons.set("local", local);
  strip.append(local);
  upload.addEventListener("click", () => file.click(), options);
  file.addEventListener("change", () => {
    const picked = file.files?.[0];
    file.value = "";
    if (picked) void choose(picked, "local", true);
  }, options);
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
  workspace.addEventListener("dragover", e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    workspace.dataset.imageDrop = "true";
  }, options);
  workspace.addEventListener("dragleave", e => {
    if (!workspace.contains(e.relatedTarget as Node | null)) delete workspace.dataset.imageDrop;
  }, options);
  workspace.addEventListener("drop", e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); e.stopPropagation();
    delete workspace.dataset.imageDrop;
    const picked = Array.from(e.dataTransfer?.files ?? []).find(f => f.type.startsWith("image/")) ?? e.dataTransfer?.files[0];
    if (picked) void choose(picked, "local", true);
  }, options);
  panel.append(strip, upload, file, status);
  host.append(panel);
  host.classList.add("post-image-host");
  host.hidden = false;
  select(current);
  return () => {
    disposed = true;
    ++generation;
    events.abort();
    if (localURL) URL.revokeObjectURL(localURL);
    delete workspace.dataset.imageDrop;
    panel.remove();
    host.classList.remove("post-image-host");
    if (!host.childElementCount) host.hidden = true;
  };
}
