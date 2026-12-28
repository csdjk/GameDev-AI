import type { Edit } from "./material-inputs";
import { isLayerSwitch } from "./pool-layers";
import { translate, type Locale } from "../language";
import { parameterLocalizer } from "../ui/parameter-language";
import { bindNumberEntry } from "../ui/number-entry";
import { parameterChoices, parameterValue } from "./inspector-labels";

let nextId = 0;

export function scalarControl(field: Edit, labelText: string, spokenLabel: string, update: (field: Edit, previous: number) => void, refresh: Map<Edit, () => void>, lang: Locale, labels?: (locale: Locale) => readonly [string, string], compactVector = false) {
  const row = document.createElement("div");
  row.className = "parameter";
  row.title = field.label;
  const name = document.createElement("label");
  name.textContent = labelText;
  name.title = spokenLabel;
  const key = field.label.split(" · ")[0];
  const choices = parameterChoices(key, lang);
  const isMode = choices && field.min === 0 && field.step === 1 && field.max === choices.length - 1;
  let render: () => void;
  function apply(next: number) {
    if (field.input) {
      field.input(next);
      render();
      return;
    }
    const previous = field.value;
    field.set(next);
    render();
    update(field, previous);
  }
  if (isMode) {
    row.classList.add("parameter-choice");
    const toggle = key === "_SWITCH" || key === "_ZWriteMode" || key === "Planar reflection" || isLayerSwitch(key);
    const choice = toggle ? document.createElement("input") : document.createElement("select");
    if (choice instanceof HTMLInputElement) {
      choice.type = "checkbox";
      choice.setAttribute("role", "switch");
      choice.onchange = () => apply(Number(choice.checked));
      render = () => { choice.checked = Boolean(field.value); };
    } else {
      choice.className = "parameter-select";
      choices.forEach((caption, index) => choice.add(new Option(caption, String(index))));
      choice.onchange = () => apply(Number(choice.value));
      render = () => { choice.value = String(field.value); };
    }
    choice.dataset.parameter = key;
    choice.setAttribute("aria-label", spokenLabel);
    name.htmlFor = choice.id = "parameter-choice-" + ++nextId;
    row.append(name, choice);
  } else {
    row.classList.add("parameter-slider-row");
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(field.min);
    slider.max = String(field.max);
    slider.step = String(field.step);
    slider.dataset.parameter = key;
    slider.setAttribute("aria-label", spokenLabel);
    name.htmlFor = slider.id = "parameter-slider-" + ++nextId;
    const number = document.createElement("input");
    number.dataset.numberFor = key;
    number.setAttribute("aria-label", spokenLabel + " " + translate("value", "数值", lang));
    const syncNumber = bindNumberEntry(number, slider, field, () => field.value, apply, field.integer ?? field.step === 1);
    render = () => {
      slider.value = String(field.value);
      slider.setAttribute("aria-valuetext", parameterValue(key, field.value, lang));
      syncNumber();
    };
    slider.oninput = () => apply(slider.valueAsNumber);
    if (compactVector) {
      row.classList.remove("parameter-slider-row");
      row.classList.add("parameter-vector-axis");
      row.dataset.axis = key.slice(-1).toLowerCase();
      // Keep the exact same value binding and history, without rendering
      // a separate slider for every component of a vector.
      number.dataset.parameter = key;
      number.id = "parameter-vector-" + ++nextId;
      name.htmlFor = number.id;
      row.append(name, number);
    } else row.append(name, slider, number);
  }
  parameterLocalizer(row, next => {
    lang = next;
    const [caption, spoken] = labels?.(next) ?? [translate(labelText, undefined, next), translate(spokenLabel, undefined, next)];
    name.textContent = caption;
    name.title = spoken;
    const control = row.querySelector<HTMLInputElement | HTMLSelectElement>("[data-parameter]");
    control?.setAttribute("aria-label", spoken);
    if (control instanceof HTMLSelectElement) {
      const captions = parameterChoices(key, next);
      captions?.forEach((text, i) => { if (control.options[i]) control.options[i].text = text; });
    } else if (control?.type === "range") control.setAttribute("aria-valuetext", parameterValue(key, field.value, next));
    row.querySelector<HTMLInputElement>("[data-number-for]")?.setAttribute("aria-label", spoken + " " + translate("value", "数值", next));
  });
  refresh.set(field, render);
  render();
  return row;
}
