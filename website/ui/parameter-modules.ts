import { translate } from "../language";
import { parameterLanguage, parameterLocalizer, parameterText } from "./parameter-language";

type Caption = { en: string; zh: string };
type ModuleOptions = { open?: boolean; count?: number };

/** A functional group keeps its original controls and listeners intact. */
export function createParameterModule(key: string, caption: Caption, options: ModuleOptions = {}) {
  const element = document.createElement("details");
  element.className = "parameter-module";
  element.dataset.parameterModule = key;
  element.open = options.open ?? true;
  const summary = document.createElement("summary");
  const title = document.createElement("span");
  title.className = "parameter-module-title";
  parameterText(title, caption.en, caption.zh);
  const count = document.createElement("span");
  count.className = "parameter-module-count";
  let total = options.count;
  const localizeCount = (lang: Parameters<typeof translate>[2]) => {
    if (count.hidden !== (total === undefined)) count.hidden = total === undefined;
    count.textContent = total === undefined ? "" : String(total);
    count.setAttribute("aria-label", translate("Parameters", "参数", lang) + ": " + (total ?? 0));
  };
  parameterLocalizer(count, localizeCount);
  function setCount(value: number) {
    total = value;
    localizeCount(parameterLanguage());
  }
  localizeCount(parameterLanguage());
  summary.append(title, count);
  const body = document.createElement("div");
  body.className = "parameter-module-body";
  element.append(summary, body);
  return { element, body, setCount };
}

/** A vector is one property row, not a title followed by separate axis rows. */
export function createInlineVectorRow(caption: string) {
  const element = document.createElement("div");
  element.className = "parameter-vector-row";
  element.setAttribute("role", "group");
  const title = document.createElement("span");
  title.className = "parameter-vector-title";
  const values = document.createElement("div");
  values.className = "parameter-vector-values";
  function setCaption(text: string, full = text) {
    title.textContent = text;
    title.title = full;
    element.setAttribute("aria-label", full);
  }
  setCaption(caption);
  element.append(title, values);
  return { element, title, values, setCaption };
}

const captions: Record<string, Caption> = {
  waterSurface: { en: "Water surface", zh: "水面质感" },
  waterDepth: { en: "Color & depth", zh: "水色与深度" },
  waterRipples: { en: "Interactive ripples", zh: "交互涟漪" },
  waterMotion: { en: "Wave motion", zh: "波浪运动" },
  waterReflection: { en: "Planar reflection", zh: "平面反射" },
  waterFoam: { en: "Contact foam", zh: "接触泡沫" },
  core: { en: "Core settings", zh: "核心参数" },
  appearance: { en: "Surface & color", zh: "表面与颜色" },
  lighting: { en: "Lighting & reflection", zh: "光照与反射" },
  detail: { en: "Texture & detail", zh: "纹理与细节" },
  shape: { en: "Shape & distortion", zh: "形态与变形" },
  animation: { en: "Animation & motion", zh: "动画与运动" },
  compositing: { en: "Transparency & blending", zh: "透明与混合" },
  scene: { en: "View & display", zh: "视图与显示" },
};
const order = Object.keys(captions);
const rootCleanups = new WeakMap<HTMLElement, () => void>();
const rootStates = new WeakMap<HTMLElement, Map<string, boolean>>();
const fieldSelector = 'input:not([type="hidden"]):not([type="file"]),select,textarea';

function classify(row: HTMLElement, kind: "effect" | "scene") {
  const explicit = row.dataset.parameterGroup;
  if (explicit && captions[explicit]) return explicit;
  const field = row.matches(fieldSelector) ? row : row.querySelector<HTMLElement>(fieldSelector);
  const label = row.querySelector<HTMLElement>("label");
  const name = [field?.dataset.key, field?.dataset.parameter, field?.dataset.previewAnimation,
    field?.id, label?.dataset.parameterEn, label?.title].filter(Boolean).join(" ")
    .replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  if (/animation|playback|speed|velocity|duration|time|scroll|flow|pulse|frequency|beat|wiggle/.test(name)) return "animation";
  if (/view|display|camera|background|wireframe|debug/.test(name)) return "scene";
  if (/emission|emissive|glow|bloom|light|reflect|fresnel|specular|refraction/.test(name)) return "lighting";
  if (/opacity|alpha|cutoff|blend|transparent|transparency|fade/.test(name)) return "compositing";
  if (/normal|texture|noise|detail|tiling|uv|crack|bump|tex scale/.test(name)) return "detail";
  if (/color|colour|tint|albedo|metal|rough|smooth|saturat|contrast|hue/.test(name)) return "appearance";
  if (/distort|displace|wave|bend|twist|radius|width|length|height|shape/.test(name)) return "shape";
  return kind === "scene" ? "scene" : "core";
}

export function groupParameterRows(host: HTMLElement, options: {
  prefix?: string; kind?: "effect" | "scene"; rows?: HTMLElement[];
} = {}) {
  rootCleanups.get(host)?.();
  const states = rootStates.get(host) ?? new Map<string, boolean>();
  rootStates.set(host, states);
  // Rebuilding a material's form must never leave nested old groups behind.
  for (const module of host.querySelectorAll<HTMLDetailsElement>(":scope > .parameter-module")) {
    const body = module.querySelector<HTMLElement>(":scope > .parameter-module-body");
    if (body) module.replaceWith(...body.children);
    else module.remove();
  }
  const rows = (options.rows ?? [...host.children].filter((node): node is HTMLElement => node instanceof HTMLElement))
    .filter(row => row.matches(fieldSelector) || row.querySelector(fieldSelector));
  if (!rows.length) return { refresh() {}, dispose() {} };
  const buckets = new Map<string, HTMLElement[]>();
  for (const row of rows) {
    const key = rows.length < 4 && options.kind !== "scene" && !row.dataset.material
      ? "core" : classify(row, options.kind ?? "effect");
    const bucket = buckets.get(key) ?? [];
    bucket.push(row);
    buckets.set(key, bucket);
  }
  const sections: { key: string; rows: HTMLElement[]; module: ReturnType<typeof createParameterModule> }[] = [];
  for (const key of order) {
    const members = buckets.get(key);
    if (!members) continue;
    const id = (options.prefix ?? host.id ?? "parameters") + "-" + key;
    const module = createParameterModule(id, captions[key], {
      open: states.get(id) ?? (buckets.size === 1 || options.kind !== "scene" || ["core", "appearance", "animation", "scene"].includes(key)),
      count: members.length,
    });
    module.body.append(...members);
    module.element.addEventListener("toggle", () => states.set(id, module.element.open));
    host.append(module.element);
    sections.push({ key, rows: members, module });
  }
  const refresh = () => {
    for (const { rows: members, module } of sections) {
      const count = members.filter(row => !row.hidden).length;
      if (module.element.hidden !== (count === 0)) module.element.hidden = count === 0;
      module.setCount(count);
    }
  };
  const observer = new MutationObserver(refresh);
  observer.observe(host, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  const dispose = () => observer.disconnect();
  rootCleanups.set(host, dispose);
  refresh();
  return { refresh, dispose };
}
