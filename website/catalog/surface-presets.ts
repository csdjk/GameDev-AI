import { parameterText } from "../ui/parameter-language";
import { savedPreviewQuery } from "./preview-default-state";
import type { ParameterHistory } from "../ui/parameter-history";
import type { UnityMaterial } from "../unity-assets/types";
import "./surface-presets.css";

export const surfacePresetKey = "studio.surfacePreset";
export type SurfacePresetOption = { id: string; en: string; zh: string; group?: string; thumbnail?: string };
export type SurfacePresetController = ReturnType<typeof createSurfacePresets>;

export function materialDescriptorKey(source?: UnityMaterial): string | undefined {
  if (!source) return;
  const sort = <T extends { name: string }>(entries: T[] = []) =>
    [...entries].sort((a, b) => a.name.localeCompare(b.name));
  return JSON.stringify([source.shaderGuid, source.shaderPath, source.shader, source.queue,
    [...(source.keywords ?? [])].sort(), sort(source.floats), sort(source.colors),
    sort(source.vectors), sort(source.textures)]);
}

/** One visible surface; IDs remain stable across languages, shares and reload. */
export function createSurfacePresets(options: SurfacePresetOption[], apply: (index: number) => void, restore = true) {
  if (!options.length) throw Error("Surface presets require a surface");
  const initial = options[0].id;
  let value = initial;
  function select(id: string) {
    const index = options.findIndex(option => option.id === id);
    if (index < 0 || id === value) return false;
    value = id; apply(index); return true;
  }
  function selectRequested() {
    if (typeof location !== "undefined") select(new URL(location.href).searchParams.get(surfacePresetKey) ?? initial);
  }
  if (restore) selectRequested();
  return { options, initial, get value() { return value; }, select, selectRequested,
    get current() { return options.find(option => option.id === value)!; } };
}

/** Material inputs are ordinary parameter rows; this switches only the authored preset. */
export function mountSurfacePresets(host: HTMLElement, controller: SurfacePresetController, history: ParameterHistory | undefined, change: () => void, algorithm = false) {
  const row = document.createElement("div");
  row.className = "surface-preset-row";
  const label = document.createElement("label");
  label.htmlFor = "surface-preset";
  if (algorithm) {
    row.hidden = true;
    parameterText(label, "Bloom algorithm", "泛光算法");
  } else parameterText(label, "Material preset", "材质预设");
  const select = document.createElement("select");
  select.id = label.htmlFor; select.dataset.surfacePreset = ""; select.className = "parameter-select";
  for (const option of controller.options) {
    const node = document.createElement("option");
    node.value = option.id; parameterText(node, option.en, option.zh); select.add(node);
  }
  const saved = savedPreviewQuery().get(surfacePresetKey);
  const initial = saved && controller.options.some(option => option.id === saved) ? saved : controller.initial;
  const buttons: HTMLButtonElement[] = [];
  if (controller.options.every(option => option.thumbnail)) {
    const strip = document.createElement("div");
    strip.className = "surface-preset-strip";
    if (algorithm) strip.classList.add("bloom-algorithms");
    strip.dataset.previewPresets = "";
    strip.setAttribute("role", "group");
    label.id = "surface-preset-label";
    strip.setAttribute("aria-labelledby", label.id);
    for (const option of controller.options) {
      const button = document.createElement("button");
      button.type = "button";
      button.value = option.id;
      const image = document.createElement("img");
      image.alt = "";
      image.src = option.thumbnail!;
      const caption = document.createElement("span");
      parameterText(caption, option.en, option.zh);
      button.append(image, caption);
      button.onclick = () => edit(option.id);
      buttons.push(button);
      strip.append(button);
    }
    host.closest(".preview-workspace")!.querySelector(".preview-utilities")!.before(strip);
  }
  function reflect() {
    select.value = controller.value;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.value === controller.value));
    const groups = new Set(controller.options.map(option => option.group).filter(Boolean));
    const current = controller.current.group;
    if (groups.size > 1 && current) {
      for (const field of host.querySelectorAll<HTMLElement>("[data-material]")) {
        if (groups.has(field.dataset.material!)) field.hidden = field.dataset.material !== current;
      }
      for (const body of host.querySelectorAll<HTMLElement>(".parameter-module-body")) {
        const rows = [...body.querySelectorAll<HTMLElement>(":scope > [data-material]")];
        if (!rows.length) continue;
        const section = body.closest<HTMLElement>(".parameter-module");
        if (section) section.hidden = [...body.children].every(child => (child as HTMLElement).hidden || child.classList.contains("material-caption"));
      }
    }
  }
  function apply(id: string) {
    if (controller.value !== id && !controller.select(id)) return;
    reflect();
    const url = new URL(location.href);
    if (id === controller.initial && !saved) url.searchParams.delete(surfacePresetKey);
    else url.searchParams.set(surfacePresetKey, id);
    window.history.replaceState(window.history.state, "", url);
    change();
  }
  function edit(id: string) {
    const before = controller.value;
    if (before === id) return;
    apply(id); history?.record(row, before, controller.value, apply);
  }
  select.onchange = () => edit(select.value);
  row.append(label, select); host.prepend(row); reflect();
  return { reflect, reset: () => edit(initial), canReset: () => controller.value !== initial };
}
