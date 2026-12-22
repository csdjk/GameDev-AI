import { localized, translate, type Locale } from "../language";
import { previewModelOptions, localPreviewModelOption, type PreviewModelId } from "../catalog/preview-model-options";
import { parameterLanguage, parameterLocalizer } from "./parameter-language";
import { mountPreviewPicker } from "./preview-picker";
import "./preview-model-toolbar.css";

const icons: Record<PreviewModelId, string> = {
  knot: '<path d="M12 3C6 3 6 21 17 19S16 7 7 9s-2 14 4 9S19 3 12 3Z"/>',
  quinn: '<circle cx="12" cy="4.5" r="2"/><path d="M9 9h6m-6 0-4 5m10-5 4 5M9 9l1 6-2 6m7-12-1 6 2 6m-6-6h4"/>',
  sphere: '<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="3.6" ry="8.5"/><path d="M3.5 12h17"/>',
  cube: '<path d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4zM4 7.4l8 4.6 8-4.6M12 12v9.2"/>',
  capsule: '<path d="M7 7a5 5 0 0 1 10 0v10a5 5 0 0 1-10 0z"/><path d="M7 8c2 1.4 8 1.4 10 0M7 16c2-1.4 8-1.4 10 0" opacity=".55"/>',
  plane: '<path d="m3 16 6-9 12 1-6 9z"/><path d="m6 11.5 12 1M9 16.5l6-9" opacity=".55"/>',
  cylinder: '<ellipse cx="12" cy="5.5" rx="7" ry="3"/><path d="M5 5.5v13c0 4 14 4 14 0v-13M5 18.5c0-4 14-4 14 0" opacity=".8"/>',
  cloth: '<path d="M3 5c4-4 6 4 10 0s6 4 8 0l-2 14c-4 4-6-4-10 0s-6-4-6 0zM9 5c-2 5 2 10 0 14m5-14c2 5-2 10 0 14"/>',
  gem: '<path d="m3 9 4-5h10l4 5-9 12zM3 9h18M7 4l5 5 5-5M12 9v12"/>',
  vessel: '<ellipse cx="12" cy="6" rx="9" ry="3"/><path d="M3 6q1 10 7 11l-2 3h8l-2-3q6-1 7-11M8 9q0 5 3 8m5-8q0 5-3 8"/>',
  custom: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
};
type Binding = {
  choices: readonly (typeof previewModelOptions)[number][];
  read(): PreviewModelId;
  select(value: PreviewModelId): void;
  hasLocal?(): boolean;
  importFiles?(files: File[]): Promise<boolean>;
  missingLocal?: boolean;
};
const active = new WeakMap<HTMLElement, () => void>();

/** An outside view of the inspector's existing model field; it owns no model state. */
export function mountPreviewModelToolbar(host: HTMLElement, binding: Binding) {
  active.get(host)?.();
  const events = new AbortController();
  const buttons = new Map<PreviewModelId, HTMLButtonElement>();
  host.replaceChildren();
  host.hidden = false;
  const grid = document.createElement("div");
  grid.className = "preview-model-grid";
  grid.setAttribute("role", "radiogroup");
  host.append(grid);
  const updateToggle = mountPreviewPicker(host, grid, () => buttons.get(binding.read()), events.signal);
  const choices = [...binding.choices, ...(binding.importFiles ? [localPreviewModelOption] : [])];
  for (const option of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preview-model-button";
    button.dataset.previewModelId = option.id;
    button.setAttribute("role", "radio");
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">' + icons[option.id] + '</svg>';
    button.addEventListener("click", () => {
      binding.select(option.id);
    }, { signal: events.signal });
    buttons.set(option.id, button);
    grid.append(button);
  }
  let loading = false;
  const upload = document.createElement("button");
  upload.type = "button";
  upload.className = "preview-model-button preview-model-import";
  upload.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></svg>';
  const input = document.createElement("input");
  input.type = "file"; input.multiple = true; input.accept = ".glb,.gltf,.bin,.fbx,.obj"; input.hidden = true;
  const status = document.createElement("span");
  status.className = "preview-model-status"; status.setAttribute("role", "status");
  status.hidden = true;
  function note(message: string, error = false) {
    status.textContent = message; status.hidden = !message;
    status.dataset.error = String(error);
  }
  async function importFiles(files: File[]) {
    if (!files.length || !binding.importFiles || loading) return;
    loading = true; upload.disabled = true;
    const lang = parameterLanguage();
    note(translate("Loading local model…", "正在导入模型…", lang));
    try {
      if (await binding.importFiles(files)) {
        if (events.signal.aborted) return;
        reflect(); note(translate("Local model ready", "本地模型已导入", lang));
      }
    } catch (error) {
      if (!events.signal.aborted) note(translate("Import failed: ", "导入失败：", lang) + (error instanceof Error ? error.message : String(error)), true);
    } finally { loading = false; upload.disabled = false; input.value = ""; }
  }
  if (binding.importFiles) {
    grid.append(upload);
    host.append(input, status);
    upload.onclick = () => input.click();
    input.onchange = () => void importFiles(Array.from(input.files ?? []));
    host.addEventListener("dragover", event => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault(); event.stopPropagation();
      event.dataTransfer.dropEffect = "copy"; host.dataset.dragOver = "true";
    }, { signal: events.signal });
    host.addEventListener("dragleave", event => {
      if (!(event.relatedTarget instanceof Node) || !host.contains(event.relatedTarget)) delete host.dataset.dragOver;
    }, { signal: events.signal });
    host.addEventListener("drop", event => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault(); event.stopPropagation(); delete host.dataset.dragOver;
      void importFiles(Array.from(event.dataTransfer.files));
    }, { signal: events.signal });
    if (binding.missingLocal) note(translate("Local models require their replay kit.", "本地模型需随复现包传递。", parameterLanguage()), true);
  }
  function localize(lang: Locale) {
    grid.setAttribute("aria-label", translate("Model", "模型", lang));
    upload.title = translate("Import local model (GLB, GLTF, FBX, OBJ)", "导入本地模型（GLB、GLTF、FBX、OBJ）", lang);
    upload.setAttribute("aria-label", upload.title);
    for (const option of choices) {
      const button = buttons.get(option.id)!;
      const caption = localized(option, lang);
      button.title = caption;
      button.setAttribute("aria-label", caption);
    }
    updateToggle();
  }
  function reflect() {
    const selected = binding.read();
    host.dataset.previewModel = selected;
    updateToggle();
    for (const [id, button] of buttons) {
      button.hidden = id === "custom" && !binding.hasLocal?.();
      const checked = id === selected;
      button.setAttribute("aria-checked", String(checked));
      button.tabIndex = checked ? 0 : -1;
    }
    if (!loading && !status.hidden && status.dataset.error !== "true") note("");
  }
  host.addEventListener("keydown", event => {
    const button = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>(".preview-model-button") : null;
    if (!button || !host.contains(button) || event.altKey || event.ctrlKey || event.metaKey) return;
    const available = choices.filter(option => option.id !== "custom" || binding.hasLocal?.());
    const current = available.findIndex(option => option.id === button.dataset.previewModelId);
    if (current < 0) return;
    let index: number;
    switch (event.key) {
      case "ArrowRight": case "ArrowDown": index = (current + 1) % available.length; break;
      case "ArrowLeft": case "ArrowUp": index = (current + available.length - 1) % available.length; break;
      case "Home": index = 0; break;
      case "End": index = available.length - 1; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    const next = available[index].id;
    binding.select(next);
    buttons.get(next)!.focus({ preventScroll: true });
  }, { signal: events.signal });
  parameterLocalizer(host, localize);
  localize(parameterLanguage());
  reflect();
  function dispose() {
    if (active.get(host) !== dispose) return;
    active.delete(host);
    events.abort();
    parameterLocalizer(host, () => {});
    delete host.dataset.parameterLocalizer;
    delete host.dataset.previewModel;
    host.replaceChildren();
    host.hidden = true;
  }
  active.set(host, dispose);
  return { reflect, dispose };
}
