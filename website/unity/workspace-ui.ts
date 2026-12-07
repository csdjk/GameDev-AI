import type { Edit } from "./viewer";
import { localLanguage } from "../language";

const zh = localLanguage() === "zh";
const glyphs = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  "chevron-left": '<path d="m14 6-6 6 6 6"/>',
  viewport:
    '<rect x="3" y="4" width="18" height="14" rx="2.4"/><path d="M9 21h6m-3-3v3"/>',
  sliders:
    '<path d="M4 7h6m4 0h6M4 17h11m4 0h1"/><circle cx="12" cy="7" r="2"/><circle cx="17" cy="17" r="2"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  reset: '<path d="M3 5v6h6"/><path d="M4 10a8 8 0 1 1 1 7"/>',
  compare:
    '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M12 4v16"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  collapse: '<path d="M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  external:
    '<path d="M14 3h7v7m0-7L10 14"/><path d="M10 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4"/>',
  scene: '<path d="m12 2 9 5v10l-9 5-9-5V7zm-9 5 9 5 9-5m-9 5v10"/>',
  shader: '<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-14-2 18"/>',
  compute:
    '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
};
type Icon = keyof typeof glyphs;
export function icon(name: Icon) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    focusable: "false",
    class: "u-icon",
  }))
    svg.setAttribute(key, value);
  svg.innerHTML = glyphs[name];
  return svg;
}
export function addIcons() {
  for (const node of document.querySelectorAll<HTMLElement>("[data-icon]")) {
    const key = node.dataset.icon as Icon;
    if (key in glyphs) node.prepend(icon(key));
  }
}
export function buttonLabel(id: string, label: string, glyph: Icon) {
  const button = document.getElementById(id) as HTMLButtonElement;
  const span = document.createElement("span");
  span.textContent = label;
  button.replaceChildren(icon(glyph), span);
  button.title = label;
  button.setAttribute("aria-label", label);
}
export function activateTab(key: string, focus = false) {
  for (const tab of document.querySelectorAll<HTMLButtonElement>(
    ".tab-strip [role=tab]",
  )) {
    const active = tab.id === "tab-" + key;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")!)!.hidden =
      !active;
    if (active && focus) tab.focus();
  }
  const body = document.querySelector(".inspector-body");
  if (body) body.scrollTop = 0;
}
export function bindTabs() {
  const rail = document.querySelector<HTMLElement>(".tab-strip")!;
  rail.classList.add("gd-tab-rail");
  const tabs = Array.from(
    rail.querySelectorAll<HTMLButtonElement>("[role=tab]"),
  );
  tabs.forEach((tab, index) => {
    tab.onclick = () => activateTab(tab.id.slice(4));
    tab.onkeydown = (event) => {
      const offset = {
        ArrowLeft: -1,
        ArrowRight: 1,
        Home: -index,
        End: tabs.length - 1 - index,
      }[event.key];
      if (offset == null) return;
      event.preventDefault();
      activateTab(
        tabs[(index + offset + tabs.length) % tabs.length].id.slice(4),
        true,
      );
    };
  });
}
const propertyNames: Record<string, [string, string]> = {
  brightness: ["Brightness", "亮度"],
  saturation: ["Saturation", "饱和度"],
  contrast: ["Contrast", "对比度"],
  edgesOnly: ["Edges only", "仅显示边缘"],
  edgeColor: ["Edge color", "边缘颜色"],
  backgroundColor: ["Background color", "背景颜色"],
  scanValue: ["Scan position", "扫描位置"],
  scanLineWidth: ["Scan band width", "扫描带宽度"],
  scanLightStrength: ["Scan intensity", "扫描强度"],
  scanLineColor: ["Scan color", "扫描颜色"],
  _Diffuse: ["Diffuse", "漫反射"],
  _Color: ["Color", "颜色"],
  _MainColor: ["Main color", "主色"],
  _TintColor: ["Tint", "染色"],
  _SpecColor: ["Specular", "高光颜色"],
  _EmissionColor: ["Emission", "自发光"],
  _BaseColor: ["Base color", "基础颜色"],
  _FresnelPower: ["Fresnel exponent", "菲涅尔指数"],
  _FresnelScale: ["Fresnel scale", "菲涅尔基值"],
  _OutlineColor: ["Outline color", "描边颜色"],
  _Gloss: ["Gloss", "光泽"],
  _Glossiness: ["Smoothness", "光滑度"],
  _Metallic: ["Metallic", "金属度"],
  _Roughness: ["Roughness", "粗糙度"],
  _Threshold: ["Threshold", "阈值"],
  _Cutoff: ["Alpha cutoff", "透明度阈值"],
};
function propertyLabel(key: string, label?: string) {
  const known = propertyNames[key];
  if (known) return known[zh ? 1 : 0];
  return (
    label ||
    key
      .replace(/^_/, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
  );
}
function control(field: Edit, labelText: string, update: (field: Edit) => void, refresh: Map<Edit, () => void>) {
  const label = document.createElement("label");
  label.className = "parameter";
  const caption = document.createElement("span");
  caption.className = "parameter-caption";
  const name = document.createElement("span"),
    value = document.createElement("span");
  name.textContent = labelText;
  value.className = "parameter-value";
  caption.append(name, value);
  const input = document.createElement("input");
  input.type = "range";
  input.min = String(field.min);
  input.max = String(field.max);
  input.step = String(field.step);
  input.value = String(field.value);
  input.setAttribute("aria-label", field.label);
  label.title = field.label;
  const render = () => {
    input.value = String(field.value);
    value.textContent = String(Number(field.value.toPrecision(4)));
    input.style.setProperty(
      "--fill",
      ((field.value - field.min) / (field.max - field.min)) * 100 + "%",
    );
  };
  refresh.set(field, render);
  render();
  input.oninput = () => {
    field.set(input.valueAsNumber);
    render();
    update(field);
  };
  label.append(caption, input);
  return label;
}
export function renderFields(
  host: HTMLElement,
  fields: Edit[],
  update: (field: Edit) => void,
) {
  const refresh = new Map<Edit, () => void>();
  host.replaceChildren();
  const groups = new Map<string, HTMLFieldSetElement>();
  for (const field of fields) {
    const channel = field.label.match(/^(.+)\.([rgba]|[xyzw])$/);
    if (channel) {
      const [, key, component] = channel;
      let group = groups.get(key);
      if (!group) {
        group = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = propertyLabel(key);
        legend.title = key;
        group.append(legend);
        groups.set(key, group);
        host.append(group);
      }
      group.append(control(field, component.toUpperCase(), update, refresh));
    } else {
      const [key, hint] = field.label.split(" · ");
      host.append(control(field, propertyLabel(key, hint), update, refresh));
    }
  }
  return (field: Edit) => refresh.get(field)?.();
}
