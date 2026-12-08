import { localLanguage, type Language } from "../language";
import "./studio-panel.css";

const controls = {
  exposure: { zh: "曝光补偿", en: "Exposure compensation", min: -3, max: 3, step: .05, unit: "EV" },
  bloom: { zh: "泛光强度", en: "Bloom intensity", min: 0, max: 1, step: .01, unit: "" },
  threshold: { zh: "泛光阈值", en: "Bloom threshold", min: 0, max: 5, step: .01, unit: "" },
  ao: { zh: "环境光遮蔽强度", en: "Ambient occlusion", min: 0, max: 1, step: .01, unit: "" },
  key: { zh: "展台主光强度", en: "Studio key light", min: 0, max: 3, step: .05, unit: "×" },
  fill: { zh: "展台补光强度", en: "Studio fill light", min: 0, max: 3, step: .05, unit: "×" },
  grid: { zh: "地面格纹不透明度", en: "Floor checker opacity", min: 0, max: 100, step: 1, unit: "%" },
} as const;

type Key = keyof typeof controls;
type Binding = { initial: number; apply(value: number): void };
export type StudioBindings = Partial<Record<Key, Binding>>;
const bindings = new WeakMap<HTMLCanvasElement, StudioBindings>();
const prefix = "studio.";
const keys = Object.keys(controls) as Key[];

// Register on the canvas so the asynchronous Unity viewer and the dedicated ink
// player can attach their inspector after they have accepted the current scene.
export function registerStudioControls(canvas: HTMLCanvasElement, values: StudioBindings) {
  bindings.set(canvas, values);
}

function valueFor(key: Key, raw: string | null, initial: number) {
  if (raw === null || !raw.trim() || !Number.isFinite(Number(raw))) return initial;
  const { min, max, step } = controls[key];
  const value = Math.min(max, Math.max(min, Number(raw)));
  return Number((min + Math.round((value - min) / step) * step).toFixed(3));
}

export function copyStudioQuery(target: URL) {
  const source = new URL(location.href);
  for (const key of keys) {
    const value = source.searchParams.get(prefix + key);
    if (value !== null) target.searchParams.set(prefix + key, value);
  }
}

function translated(lang: Language, tag: "span" | "summary" | "button", en: string, zh: string) {
  const node = document.createElement(tag);
  node.dataset.t = en + "|" + zh;
  node.textContent = lang === "zh" ? zh : en;
  return node;
}

export function mountStudioPanel(host: HTMLElement, canvas: HTMLCanvasElement | null, options: { embedded?: boolean } = {}) {
  host.replaceChildren();
  const available = canvas && bindings.get(canvas);
  if (!available || !Object.keys(available).length) return;
  const lang = localLanguage();
  const panel = document.createElement(options.embedded ? "div" : "details");
  panel.className = options.embedded ? "studio-adjustments studio-embedded" : "studio-adjustments";
  if (!options.embedded) panel.append(translated(lang, "summary", "Scene settings", "场景设置"));
  const body = document.createElement("div");
  body.className = "studio-control-body";
  panel.append(body);
  const fields = new Map<Key, { initial: number; read(): number; set(value: number): void }>();
  let previous: Map<Key, number> | undefined;
  const reset = translated(lang, "button", "Reset scene settings", "重置场景设置") as HTMLButtonElement;
  reset.type = "button";
  reset.className = "studio-reset";
  function updateReset() {
    const caption = previous ? "Undo reset|撤销重置" : "Reset scene settings|重置场景设置";
    reset.dataset.t = caption;
    reset.textContent = caption.split("|")[Number(document.documentElement.lang.startsWith("zh"))];
    reset.hidden = !previous && ![...fields.values()].some(field => field.read() !== field.initial);
  }
  const url = new URL(location.href);
  const fire = () => host.dispatchEvent(new CustomEvent("studiosettingschange", { bubbles: true }));
  for (const key of keys) {
    const binding = available[key];
    if (!binding) continue;
    const { en, zh, min, max, step, unit } = controls[key];
    const row = document.createElement("div");
    row.className = "studio-adjustment";
    const label = document.createElement("label");
    label.htmlFor = "studio-" + key;
    label.id = label.htmlFor + "-label";
    const title = translated(lang, "span", en, zh);
    label.append(title);
    if (unit) label.append(" (" + unit + ")");
    const slider = document.createElement("input");
    const number = document.createElement("input");
    slider.type = "range";
    slider.id = label.htmlFor;
    slider.dataset.studioKey = key;
    slider.dataset.initial = String(binding.initial);
    number.type = "number";
    number.className = "studio-number";
    number.setAttribute("aria-labelledby", label.id);
    for (const input of [slider, number]) Object.assign(input, { min, max, step });
    let value = valueFor(key, url.searchParams.get(prefix + key), binding.initial);
    function reflect() { slider.value = number.value = String(value); }
    function writeURL() {
      const current = new URL(location.href);
      if (value === binding!.initial) current.searchParams.delete(prefix + key);
      else current.searchParams.set(prefix + key, String(value));
      if (current.href !== location.href) history.replaceState(history.state, "", current);
    }
    function update(next: number) {
      if (value === next) return;
      previous = undefined;
      value = next;
      updateReset();
      slider.value = String(value);
      binding!.apply(value);
      fire();
    }
    reflect();
    if (value !== binding.initial) binding.apply(value);
    slider.addEventListener("input", () => { update(slider.valueAsNumber); reflect(); });
    slider.addEventListener("change", writeURL);
    number.addEventListener("input", () => {
      if (number.value && number.validity.valid) update(valueFor(key, number.value, binding.initial));
    });
    number.addEventListener("change", () => {
      update(valueFor(key, number.value, value));
      reflect();
      writeURL();
    });
    fields.set(key, {
      initial: binding.initial, read: () => value,
      set(next) { if (value !== next) { value = next; reflect(); binding.apply(value); } },
    });
    row.append(label, number, slider);
    body.append(row);
  }
  reset.onclick = () => {
    const restore = previous;
    previous = restore ? undefined : new Map([...fields].map(([key, field]) => [key, field.read()]));
    const current = new URL(location.href);
    for (const [key, field] of fields) {
      const next = restore?.get(key) ?? field.initial;
      field.set(next);
      if (next === field.initial) current.searchParams.delete(prefix + key);
      else current.searchParams.set(prefix + key, String(next));
    }
    if (location.href !== current.href) history.replaceState(history.state, "", current);
    updateReset();
    fire();
  };
  updateReset();
  body.append(reset);
  host.append(panel);
  if (keys.some(key => url.searchParams.has(prefix + key))) fire();
}

export function studioPromptSuffix(lang: Language) {
  const changed: string[] = [];
  for (const field of document.querySelectorAll<HTMLInputElement>("input[data-studio-key]")) {
    if (Number(field.value) === Number(field.dataset.initial)) continue;
    const spec = controls[field.dataset.studioKey as Key];
    changed.push(spec[lang] + " " + field.value + (spec.unit ? " " + spec.unit : ""));
  }
  if (!changed.length) return "";
  return lang === "zh" ? "\n\n预览场景设置：" + changed.join("，") + "。" : "\n\nPreview scene settings: " + changed.join(", ") + ".";
}
