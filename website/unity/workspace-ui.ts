import { fireGroup } from "../../skills/instanced-grass/src/field-controls";
import { bindInspectorTabs, showInspectorTab } from "../ui/inspector-tabs";
import { icon, isActionIcon, setIconAction, type ActionIcon } from "../ui/action-icons";
export { icon } from "../ui/action-icons";
import { scalarControl } from "./scalar-control";
import { layerGroups } from "./pool-layers";
import type { Edit } from "./viewer";
import { colorControl, colorControls } from "./color-control";
import { parameterLanguage, parameterLocalizer, parameterText } from "../ui/parameter-language";
import { channelLabel, parameterLabel } from "./inspector-labels";
import { createInlineVectorRow, createParameterModule, groupParameterRows } from "../ui/parameter-modules";
import type { ParameterHistory } from "../ui/parameter-history-core";

export function addIcons() {
  for (const node of document.querySelectorAll<HTMLElement>("[data-icon]")) {
    const key = node.dataset.icon;
    if (isActionIcon(key)) node.prepend(icon(key));
  }
}
export function buttonLabel(id: string, label: string, glyph: ActionIcon) {
  const button = document.getElementById(id) as HTMLButtonElement;
  if (button.parentElement?.id === "tools") {
    setIconAction(button, glyph, label);
    return;
  }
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
  const allTabs = [...rail.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const tabs = allTabs.filter(tab => !tab.hidden);
  rail.hidden = tabs.length < 2;
  rail.style.setProperty("--gd-tab-count", String(tabs.length));
  rail.style.setProperty("--gd-tab-index", String(Math.max(0, tabs.findIndex(tab => tab.id === "tab-" + key))));
  const old = rail.querySelector<HTMLElement>('[aria-selected="true"]')?.id;
  if (resetScroll) paneScroll.clear();
  else if (old !== "tab-" + key && old) paneScroll.set(old, body.scrollTop);
  showInspectorTab(allTabs, allTabs.find(tab => tab.id === "tab-" + key), focus);
  if (resetScroll || old !== "tab-" + key) body.scrollTop = paneScroll.get("tab-" + key) ?? 0;
  if (old !== "tab-" + key) rail.dispatchEvent(new Event("tabchange"));
}
export function bindTabs() {
  const rail = document.querySelector<HTMLElement>(".tab-strip")!;
  rail.classList.add("gd-tab-rail");
  const tabs = [...rail.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  bindInspectorTabs(tabs, (tab, focus) => activateTab(tab.id.slice(4), focus));
}
function appendFields(
  host: DocumentFragment,
  fields: Edit[],
  update: (field: Edit, previous: number) => void,
  refresh: Map<Edit, () => void>,
) {
  const lang = parameterLanguage();
  const groups = new Map<string, HTMLElement>();
  const colors = colorControls(fields);
  for (const field of fields) {
    const channel = field.label.match(/^(.+)\.([rgba]|[xyzw])$/);
    if (channel) {
      const [, key, component] = channel;
      const color = colors.get(key);
      if (color?.has(component)) {
        if (component === "r")
          host.append(colorControl(key, parameterLabel(key, field.hint, lang), color, lang, update, refresh));
        continue;
      }
      const vector = /^[xyzw]$/.test(component);
      let group = groups.get(key);
      if (!group) {
        if (vector) {
          const inline = createInlineVectorRow(parameterLabel(key, field.hint, lang));
          inline.element.title = key;
          parameterLocalizer(inline.element, next => inline.setCaption(parameterLabel(key, field.hint, next)));
          group = inline.values;
          host.append(inline.element);
        } else {
          group = document.createElement("fieldset");
          const legend = document.createElement("legend");
          legend.textContent = parameterLabel(key, field.hint, lang);
          parameterLocalizer(legend, next => { legend.textContent = parameterLabel(key, field.hint, next); });
          legend.title = key;
          group.append(legend);
          host.append(group);
        }
        groups.set(key, group);
      }
      const channelName = channelLabel(component, lang);
      const name = parameterLabel(key, field.hint, lang);
      group.append(scalarControl(field, channelName, name + " · " + channelName, update, refresh, lang, next => {
        const channel = channelLabel(component, next);
        return [channel, parameterLabel(key, field.hint, next) + " · " + channel];
      }, vector));
    } else {
      const [key, hint] = field.label.split(" · ");
      const name = parameterLabel(key, hint, lang);
      host.append(scalarControl(field, name, name, update, refresh, lang, next => {
        const caption = parameterLabel(key, hint, next);
        return [caption, caption];
      }));
    }
  }
}

// A pool's surface, depth and wave controls span several shader passes.
function waterGroup(key: string, surface: boolean, ring: boolean, pool: boolean) {
  if (layerGroups.has(key)) return layerGroups.get(key);
  if (pool && /^(基础细波强度|Surface ripple strength|_Wave[XY]Speed)$/.test(key)) return "waterNoise";
  if (key === "基础细波强度" || key === "Surface ripple strength") return "waterSurface";
  if (key === "水色吸收" || key === "Water absorption") return "waterDepth";
  if (key === "Planar reflection" || /^Reflection /.test(key)) return "waterReflection";
  if (/^(Contact foam |Foam )/.test(key)) return "waterFoam";
  if (surface && /^_(DeepColor|ShallowColor|DepthMaxDistance)$/.test(key)) return "waterDepth";
  if ((surface || ring) && /^_(FresnelPower|Distortion)$/.test(key)) return "waterSurface";
  if ((surface || ring) && /^_Wave[XY]?Speed$/.test(key)) return "waterMotion";
  if (key === "_RingPower" || (ring && /^_(Ring|BumpPower|BumpScale)/.test(key))) return "waterRipples";
}

export function renderMaterialFields(
  host: HTMLElement,
  materials: ReadonlyArray<readonly [string, Edit[]]>,
  captions: Map<string, { en: string; zh: string }>,
  update: (field: Edit, previous: number) => void,
  refresh: Map<Edit, () => void>,
) {
  // Assemble channels locally. Different materials can use identical color/vector keys.
  const pool = materials.some(([, fields]) => fields.some(field => field.label === "Ripple size"));
  for (const [raw, fields] of materials) {
    const fragment = document.createDocumentFragment();
    appendFields(fragment, fields, update, refresh);
    const surface = !!fragment.querySelector('[data-parameter="_ShallowColor"]');
    const ring = !!fragment.querySelector('[data-parameter="_RingRange"]');
    for (const row of fragment.children as HTMLCollectionOf<HTMLElement>) {
      row.dataset.material = raw;
      const key = row.querySelector<HTMLElement>("[data-parameter]")?.dataset.parameter ?? "";
      const group = raw === "Tonal range" || raw === "明暗层次" ? "tone"
        : raw === "Playback" || raw === "播放" ? "animation"
        : raw === "Point cloud" ? "core"
        : raw === "DissolveEdgeColorBlendFromPoint" && (key === "_OutlineWidth" || key === "_OutlineColor") ? "characterOutline"
        : raw === "Meadow" || raw === "草海"
          ? fireGroup(key) ?? (/Wind|Gust|flutter|Contact|Recovery|Bend on|风|颤动|拨草|压草|回弹/.test(key) ? "wind" : "field")
          : waterGroup(key, surface, ring, pool);
      if (group) row.dataset.parameterGroup = group;
    }
    host.append(fragment);
  }
  groupParameterRows(host, { kind: "effect" });
  // Use one flat list per function. Mark material boundaries wherever ownership matters.
  if (materials.length < 2) return;
  let headingId = 0;
  for (const body of host.querySelectorAll<HTMLElement>(".parameter-module-body")) {
    const rows = [...body.querySelectorAll<HTMLElement>(":scope > [data-material]")];
    const keys = rows.map(row => row.querySelector<HTMLElement>("[data-parameter]")?.dataset.parameter);
    if (rows.every(row => ["tone","field","wind","arc","wildfire","harvest","characterOutline"].includes(row.dataset.parameterGroup ?? ""))) continue;
    if (rows.every(row => row.dataset.parameterGroup?.startsWith("water")) && new Set(keys).size === rows.length) continue;
    let previous: string | undefined;
    for (const row of rows) {
      const raw = row.dataset.material!;
      if (raw !== previous) {
        const title = document.createElement("h4");
        title.id = host.id + "-caption-" + ++headingId;
        title.className = "material-caption";
        title.dataset.material = raw;
        title.title = raw;
        const name = captions.get(raw)!;
        parameterText(title, name.en, name.zh);
        row.before(title);
        previous = raw;
      }
      for (const input of row.querySelectorAll("input,select"))
        input.setAttribute("aria-describedby", host.id + "-caption-" + headingId);
    }
  }
}

// Use the same scrollable inspector as material controls. An in-flow sibling of
// the absolute viewport would be painted behind the canvas.
export function mountEditingTools(
  host: HTMLElement, bar: HTMLElement, caption: { en: string; zh: string }, history?: ParameterHistory,
) {
  const properties = host.closest(".preview-workspace")?.querySelector("#properties");
  if (!properties) {
    (host.closest(".viewport") ?? host).after(bar);
    history?.watch(bar);
    return bar;
  }
  const group = createParameterModule("editor-tools", caption);
  group.body.append(bar);
  properties.append(group.element);
  return group.element;
}
