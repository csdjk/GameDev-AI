import { LinearToSRGB, SRGBToLinear } from "three/src/math/ColorManagement.js";
import { translate, type Locale } from "../language";
import { parameterLocalizer } from "../ui/parameter-language";
import { parameterLabel } from "./inspector-labels";
import { bindHexEntry } from "../ui/hex-entry";
import { bindNumberEntry } from "../ui/number-entry";
import type { Edit } from "./material-inputs";
import "./color-control.css";

let nextPickerId = 0;

export function colorControls(fields: Edit[]) {
  const groups = new Map<string, Map<string, Edit>>();
  for (const field of fields) {
    const channel = /^(.+)\.([rgba])$/.exec(field.label);
    if (!channel) continue;
    const [, key, component] = channel;
    const group = groups.get(key) ?? new Map<string, Edit>();
    group.set(component, field);
    groups.set(key, group);
  }
  for (const [key, group] of groups)
    if (!["r", "g", "b"].every(c => group.has(c))) groups.delete(key);
  return groups;
}

export function colorControl(key: string, name: string, channels: Map<string, Edit>, lang: Locale,
  update: (field: Edit, previous: number) => void, refresh: Map<Edit, () => void>) {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  const rgb = ["r", "g", "b"].map(channel => channels.get(channel)!);
  // The HTML picker works in sRGB. Keep signed and HDR channel ranges intact
  // when picking a hue, and expose their original units for exact editing.
  let floor = Math.min(0, ...rgb.map(f => Math.min(f.min, f.value)));
  let peak = Math.max(1, ...rgb.map(f => Math.max(f.max, f.value)));
  const bytes = () => rgb.map(f => {
    const unit = (f.value - floor) / (peak - floor);
    return Math.round(255 * (f.linearColor ? LinearToSRGB(unit) : unit));
  });
  const group = document.createElement("div");
  group.className = "unity-color-field";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", name);
  const caption = document.createElement("label");
  caption.className = "color-caption";
  caption.textContent = name;
  caption.title = key;
  const tools = document.createElement("div");
  tools.className = "color-entry";
  const picker = document.createElement("input");
  picker.type = "color";
  picker.id = "unity-color-" + ++nextPickerId;
  picker.dataset.parameter = key;
  picker.ariaLabel = name;
  caption.htmlFor = picker.id;
  const hex = document.createElement("input");
  hex.className = "color-hex";
  hex.ariaLabel = name + " HEX";
  hex.title = t("Hex color", "十六进制颜色");
  tools.append(picker, hex);
  group.append(caption, tools);

  const syncInputs: (() => void)[] = [];
  function apply(value: string) {
    const before = bytes();
    const changed = new Map<Edit, number>();
    rgb.forEach((field, i) => {
      const byte = parseInt(value.slice(1 + 2 * i, 3 + 2 * i), 16);
      // Avoid rounding unedited channels to eight bits.
      if (before[i] === byte) return;
      const encoded = byte / 255;
      changed.set(field, field.value);
      field.set(floor + (peak - floor) * (field.linearColor ? SRGBToLinear(encoded) : encoded));
    });
    for (const [field, previous] of changed) update(field, previous);
    render();
  }
  picker.oninput = () => apply(picker.value);
  const syncHex = bindHexEntry(hex, () => picker.value, apply, () => {
    // An sRGB hex string cannot restore fractional, signed or HDR material channels exactly.
    const original = rgb.map(field => field.value);
    return () => {
      const changed = new Map(rgb.filter((field, i) => field.value !== original[i]).map(field => [field, field.value]));
      rgb.forEach((field, i) => { if (field.value !== original[i]) field.set(original[i]); });
      for (const [field, previous] of changed) update(field, previous);
      render();
    };
  });

  const alpha = channels.get("a");
  if (alpha && !alpha.hidden) {
    const row = document.createElement("div");
    row.className = "color-alpha parameter-slider-row";
    const alphaName = t("Opacity", "不透明度");
    const label = document.createElement("label");
    label.textContent = alphaName + " (%)";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(alpha.min);
    slider.max = String(alpha.max);
    slider.step = "any";
    slider.ariaLabel = name + " · " + alphaName;
    slider.dataset.parameter = alpha.label;
    label.htmlFor = slider.id = picker.id + "-alpha";
    const percent = document.createElement("input");
    percent.ariaLabel = slider.ariaLabel + " (%)";
    percent.dataset.numberFor = alpha.label;
    const setAlpha = (next: number) => {
      const previous = alpha.value;
      alpha.set(next);
      sync();
      update(alpha, previous);
    };
    const syncNumber = bindNumberEntry(percent, slider, { min: alpha.min * 100, max: alpha.max * 100, step: alpha.step * 100 },
      () => alpha.value * 100, next => setAlpha(next / 100), false);
    const sync = () => {
      slider.value = String(alpha.value);
      slider.setAttribute("aria-valuetext", Number((100 * alpha.value).toFixed(1)) + "%");
      syncNumber();
    };
    slider.oninput = () => setAlpha(slider.valueAsNumber);
    syncInputs.push(sync);
    row.append(label, slider, percent);
    group.append(row);
  }

  const extended = document.createElement("details");
  extended.className = "color-channels";
  const summary = document.createElement("summary");
  summary.textContent = t("Raw RGB values", "RGB 原始值");
  extended.append(summary);
  const numbers = document.createElement("div");
  rgb.forEach((field, i) => {
    const label = document.createElement("label");
    const channel = "RGB"[i];
    label.append(channel);
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.ariaLabel = name + " · " + channel;
    input.dataset.parameter = field.label;
    const sync = () => { if (document.activeElement !== input) input.value = String(Number(field.value.toPrecision(7))); };
    input.oninput = () => {
      if (!Number.isFinite(input.valueAsNumber)) return;
      const previous = field.value;
      field.set(input.valueAsNumber);
      render();
      update(field, previous);
    };
    input.onkeydown = event => { if (event.key === "Enter") input.blur(); };
    input.onblur = sync;
    syncInputs.push(sync);
    label.append(input);
    numbers.append(label);
  });
  extended.append(numbers);
  group.append(extended);
  function render() {
    floor = Math.min(floor, ...rgb.map(f => f.value));
    peak = Math.max(peak, ...rgb.map(f => f.value));
    const value = "#" + bytes().map(b => b.toString(16).padStart(2, "0")).join("");
    picker.value = value;
    syncHex();
    group.style.setProperty("--picker-color", value);
    // Exact linear/fractional channels remain useful for ordinary colors too.
    // Keep them discoverable in a collapsed section instead of hiding them.
    extended.hidden = false;
    for (const sync of syncInputs) sync();
  }
  parameterLocalizer(group, next => {
    lang = next;
    const localizedName = parameterLabel(key, rgb[0].hint, next);
    group.setAttribute("aria-label", localizedName);
    caption.textContent = localizedName;
    picker.ariaLabel = localizedName;
    hex.ariaLabel = localizedName + " HEX";
    hex.title = translate("Hex color", "十六进制颜色", next);
    summary.textContent = translate("Raw RGB values", "RGB 原始值", next);
    const opacity = translate("Opacity", "不透明度", next);
    const alphaLabel = group.querySelector<HTMLElement>(".color-alpha > label");
    if (alphaLabel) alphaLabel.textContent = opacity + " (%)";
    const alphaSlider = group.querySelector<HTMLInputElement>(".color-alpha input[type=range]");
    if (alphaSlider) alphaSlider.ariaLabel = localizedName + " · " + opacity;
    const alphaNumber = group.querySelector<HTMLInputElement>(".color-alpha input[type=number]");
    if (alphaNumber) alphaNumber.ariaLabel = localizedName + " · " + opacity + " (%)";
    numbers.querySelectorAll<HTMLInputElement>("input").forEach((input, i) => {
      input.ariaLabel = localizedName + " · " + "RGB"[i];
    });
  });
  for (const field of channels.values()) refresh.set(field, render);
  render();
  return group;
}
