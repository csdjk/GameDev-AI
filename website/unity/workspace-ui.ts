import type { Edit } from "./viewer";
import { localLanguage } from "../language";
import { channelLabel, parameterLabel, parameterValue } from "./inspector-labels";

const lang = localLanguage();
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
const paneScroll = new Map<string, number>();
export function activateTab(key: string, focus = false, resetScroll = false) {
  const rail = document.querySelector<HTMLElement>(".tab-strip")!;
  const body = document.querySelector<HTMLElement>(".inspector-body")!;
  const old = rail.querySelector<HTMLElement>('[aria-selected="true"]')?.id;
  if (resetScroll) paneScroll.clear();
  else if (old !== "tab-" + key && old) paneScroll.set(old, body.scrollTop);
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
  if (resetScroll || old !== "tab-" + key) body.scrollTop = paneScroll.get("tab-" + key) ?? 0;
  if (old !== "tab-" + key) rail.dispatchEvent(new Event("tabchange"));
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
function control(field: Edit, labelText: string, spokenLabel: string, update: (field: Edit) => void, refresh: Map<Edit, () => void>) {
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
  const key = field.label.split(" · ")[0];
  input.dataset.parameter = key;
  input.setAttribute("aria-label", spokenLabel);
  label.title = field.label;
  const render = () => {
    input.value = String(field.value);
    value.textContent = parameterValue(key, field.value, lang);
    input.setAttribute("aria-valuetext", value.textContent);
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
        legend.textContent = parameterLabel(key, field.hint, lang);
        legend.title = key;
        group.append(legend);
        groups.set(key, group);
        host.append(group);
      }
      const channelName = channelLabel(component, lang);
      const name = parameterLabel(key, field.hint, lang);
      group.append(control(field, channelName, name + " · " + channelName, update, refresh));
    } else {
      const [key, hint] = field.label.split(" · ");
      const name = parameterLabel(key, hint, lang);
      host.append(control(field, name, name, update, refresh));
    }
  }
  return (field: Edit) => refresh.get(field)?.();
}
