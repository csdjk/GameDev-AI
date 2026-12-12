import { defaultPreviewAnimation } from "./preview-model-options";
import { savedPreviewQuery } from "./preview-default-state";
import type { PreviewModelController } from "./preview-model";
import { parameterText, parameterLanguage, parameterLocalizer } from "../ui/parameter-language";
import { translate, type Locale } from "../language";
import { parameterChoices, parameterLabel } from "../unity/inspector-labels";
import { bindNumberEntry } from "../ui/number-entry";
import type { ParameterHistory } from "../ui/parameter-history";

export function mountPreviewAnimationControls(
  host: HTMLElement, model: PreviewModelController, history: ParameterHistory, changed: () => void,
) {
  const rows: HTMLElement[] = [];
  const savedQuery = savedPreviewQuery();
  const authored = model.controls.map(field => field.value);
  const values = [...authored];
  const refreshers: (() => void)[] = [];
  const edits: ((value: number) => void)[] = [];
  const abort = new AbortController();
  const keys = ["preview.animation", "preview.speed"];
  model.controls.forEach((field, index) => {
    const row = document.createElement("div");
    const label = document.createElement("label");
    const id = index === 0 ? "preview-animation" : "preview-animation-speed";
    label.htmlFor = id;
    parameterText(label, parameterLabel(field.label, undefined, "en"), parameterLabel(field.label, undefined, "zh"));
    const options = parameterChoices(field.label, "en");
    const input = document.createElement(options ? "select" : "input");
    input.id = id;
    input.dataset.previewAnimation = field.label;
    const refresh = () => { input.value = String(field.value); };
    if (input instanceof HTMLSelectElement) {
      row.className = "control-row control-select";
      input.className = "parameter-select";
      const zh = parameterChoices(field.label, "zh");
      options!.forEach((text, value) => {
        const option = document.createElement("option");
        option.value = String(value);
        parameterText(option, text, zh?.[value] ?? text);
        input.add(option);
      });
    } else {
      row.className = "control-row parameter-slider-row";
      input.type = "range";
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
    }
    function legacyValue(raw: string): number | undefined {
      try {
        const entry: unknown = JSON.parse(raw);
        if (Array.isArray(entry) && entry.length === 3 && entry[1] === field.label &&
            typeof entry[2] === "number" && Number.isFinite(entry[2])) return entry[2];
      } catch { /* Keep unrelated or malformed material edits unchanged. */ }
      return undefined;
    }
    function writeQuery(clearPhase = false) {
      const url = new URL(location.href);
      if (clearPhase) url.searchParams.delete("preview.phase");
      if (field.value === authored[index] && !savedQuery.has(keys[index])) url.searchParams.delete(keys[index]);
      else url.searchParams.set(keys[index], String(field.value));
      url.searchParams.delete("p." + field.label);
      const keep = url.searchParams.getAll("edit").filter(raw => legacyValue(raw) === undefined);
      url.searchParams.delete("edit");
      for (const raw of keep) url.searchParams.append("edit", raw);
      window.history.replaceState(window.history.state, "", url);
    }
    function apply(value: number) {
      field.set(value);
      refresh();
      writeQuery(true);
      changed();
    }
    function edit(value: number) {
      const before = field.value;
      apply(value);
      history.record(row, before, field.value, apply);
    }
    edits.push(edit);
    const defaultValue = savedQuery.get(keys[index]);
    if (defaultValue?.trim() && Number.isFinite(Number(defaultValue))) {
      field.set(Number(defaultValue)); values[index] = field.value; field.set(authored[index]);
    }
    const query = new URL(location.href).searchParams;
    const oldValues = query.getAll("edit").map(legacyValue).filter((value): value is number => value !== undefined);
    const saved = query.get(keys[index]) ?? query.get("p." + field.label);
    // Current scene controls take precedence over old per-material animation edits.
    if (saved !== null) {
      if (saved.trim() && Number.isFinite(Number(saved))) field.set(Number(saved));
    } else if (oldValues.length) field.set(oldValues[oldValues.length - 1]);
    if (oldValues.length || query.has("p." + field.label)) writeQuery();
    input.addEventListener(options ? "change" : "input", () => edit(Number(input.value)), { signal: abort.signal });
    row.append(label, input);
    if (input instanceof HTMLInputElement) {
      const number = document.createElement("input");
      number.type = "number";
      number.className = "number-entry";
      number.ariaLabel = parameterLabel(field.label, undefined, parameterLanguage());
      parameterLocalizer(number, next => { number.ariaLabel = parameterLabel(field.label, undefined, next); });
      const sync = bindNumberEntry(number, input, field, () => field.value, edit, true);
      refreshers.push(sync);
      row.append(number);
    }
    refreshers.push(refresh);
    rows.push(row);
    host.append(row);
  });
  function refresh() {
    for (const row of rows) row.hidden = !model.animated;
    for (const run of refreshers) run();
  }
  refresh();
  return {
    refresh,
    hasChanges: () => model.controls.some((field, i) => field.value !== values[i]),
    reset() { history.batch(() => edits.forEach((edit, i) => edit(values[i]))); refresh(); },
    dispose() { abort.abort(); rows.forEach(row => row.remove()); },
  };
}


export function animationPromptSuffix(lang: Locale, model?: PreviewModelController) {
  if (!model?.animated) return "";
  const action = model.controls.find(field => field.label === "PreviewAnimation")?.value ?? defaultPreviewAnimation;
  const speed = model.controls.find(field => field.label === "AnimationSpeed")?.value ?? 1;
  const name = parameterChoices("PreviewAnimation", lang)?.[Math.round(action)] ?? model.state.animation;
  return lang === "zh"
    ? "\n\n角色动画：" + name + "；播放速度：" + speed + "×。"
    : "\n\n" + translate("Character animation", "角色动画", lang) + ": " + name + "; " + translate("Playback speed", "播放速度", lang) + ": " + speed + "×.";
}

// Keep URL snapshots usable without loading inspector UI or locale resources.
export { writePreviewAnimationSnapshot, restorePreviewAnimationSnapshot } from "./preview-animation-state.ts";
