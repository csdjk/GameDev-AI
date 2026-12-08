import type { Edit } from "./material-inputs";
import type { Language } from "../language";
import { bindNumberEntry } from "../ui/number-entry";
import { parameterChoices, parameterValue } from "./inspector-labels";

let nextId = 0;

export function scalarControl(field: Edit, labelText: string, spokenLabel: string, update: (field: Edit) => void, refresh: Map<Edit, () => void>, lang: Language) {
  const row = document.createElement("div");
  row.className = "parameter";
  row.title = field.label;
  const name = document.createElement("label");
  name.textContent = labelText;
  const key = field.label.split(" · ")[0];
  const choices = parameterChoices(key, lang);
  const isMode = choices && field.min === 0 && field.step === 1 && field.max === choices.length - 1;
  let render: () => void;
  function apply(next: number) {
    field.set(next);
    render();
    update(field);
  }
  if (isMode) {
    row.classList.add("parameter-choice");
    const toggle = key === "_SWITCH" || key === "_ZWriteMode";
    const choice = toggle ? document.createElement("input") : document.createElement("select");
    if (choice instanceof HTMLInputElement) {
      choice.type = "checkbox";
      choice.setAttribute("role", "switch");
      choice.onchange = () => apply(Number(choice.checked));
      render = () => { choice.checked = Boolean(field.value); };
    } else {
      choices.forEach((caption, index) => choice.add(new Option(caption, String(index))));
      choice.onchange = () => apply(Number(choice.value));
      render = () => { choice.value = String(field.value); };
    }
    choice.dataset.parameter = key;
    choice.setAttribute("aria-label", spokenLabel);
    name.append(choice);
    row.append(name);
  } else {
    const caption = document.createElement("div");
    caption.className = "parameter-caption";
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
    number.setAttribute("aria-label", spokenLabel + (lang === "zh" ? " 数值" : " value"));
    const syncNumber = bindNumberEntry(number, field, () => field.value, apply, field.integer ?? field.step === 1);
    render = () => {
      slider.value = String(field.value);
      slider.setAttribute("aria-valuetext", parameterValue(key, field.value, lang));
      slider.style.setProperty("--fill", (100 * (field.value - field.min) / (field.max - field.min)) + "%");
      syncNumber();
    };
    slider.oninput = () => apply(slider.valueAsNumber);
    caption.append(name, number);
    row.append(caption, slider);
  }
  refresh.set(field, render);
  render();
  return row;
}
