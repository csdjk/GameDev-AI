import { LinearToSRGB, SRGBToLinear } from "three/src/math/ColorManagement.js";
import type { Language } from "../language";
import { bindHexEntry } from "../ui/hex-entry";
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

export function colorControl(key: string, name: string, channels: Map<string, Edit>, lang: Language,
  update: (field: Edit) => void, refresh: Map<Edit, () => void>) {
  const zh = lang === "zh";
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
  hex.title = zh ? "十六进制颜色" : "Hex color";
  tools.append(picker, hex);
  group.append(caption, tools);

  const syncInputs: (() => void)[] = [];
  function apply(value: string) {
    const before = bytes();
    const changed: Edit[] = [];
    rgb.forEach((field, i) => {
      const byte = parseInt(value.slice(1 + 2 * i, 3 + 2 * i), 16);
      // Avoid rounding unedited channels to eight bits.
      if (before[i] === byte) return;
      const encoded = byte / 255;
      field.set(floor + (peak - floor) * (field.linearColor ? SRGBToLinear(encoded) : encoded));
      changed.push(field);
    });
    for (const field of changed) update(field);
    render();
  }
  picker.oninput = () => apply(picker.value);
  const syncHex = bindHexEntry(hex, () => picker.value, apply);

  const alpha = channels.get("a");
  if (alpha && !alpha.hidden) {
    const row = document.createElement("label");
    row.className = "color-alpha";
    const alphaName = zh ? "不透明度" : "Opacity";
    row.append(alphaName);
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(alpha.min);
    slider.max = String(alpha.max);
    slider.step = "any";
    slider.ariaLabel = name + " · " + alphaName;
    slider.dataset.parameter = alpha.label;
    const percent = document.createElement("output");
    const sync = () => {
      slider.value = String(alpha.value);
      percent.value = Number((100 * alpha.value).toFixed(1)) + "%";
      slider.setAttribute("aria-valuetext", percent.value);
    };
    slider.oninput = () => { alpha.set(slider.valueAsNumber); sync(); update(alpha); };
    syncInputs.push(sync);
    row.append(slider, percent);
    group.append(row);
  }

  const extended = document.createElement("details");
  extended.className = "color-channels";
  const summary = document.createElement("summary");
  summary.textContent = zh ? "RGB 原始值" : "Raw RGB values";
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
      field.set(input.valueAsNumber);
      render();
      update(field);
    };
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
    extended.hidden = floor === 0 && peak === 1;
    for (const sync of syncInputs) sync();
  }
  for (const field of channels.values()) refresh.set(field, render);
  render();
  return group;
}
