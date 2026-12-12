import { base, readValues } from "./data";
import type { GalleryItem } from "./gallery-items";
import type { Locale } from "../language";
import { translate } from "../language";
import { makeEffectPrompt, skillPromptTemplate } from "./effect-prompt";
import { replayPrompt } from "../ui/reproduction";
import { mergePreviewDefaults, type PreviewDefaultPair } from "./preview-default-state";
import type { Archive } from "../unity/index-types";

type Registry = { version: 1; defaults: Record<string, PreviewDefaultPair[]> };
let registry: Promise<Registry> | undefined;
let archive: Promise<Archive> | undefined;
function json<T>(name: string): Promise<T> {
  return fetch(base + name, { cache: import.meta.env.DEV ? "no-store" : "default" }).then(response => {
    if (!response.ok) throw Error("Could not load " + name);
    return response.json() as Promise<T>;
  });
}
function loadDefaults() {
  return import.meta.env.DEV ? json<Registry>("preview-defaults.json") :
    registry ??= json<Registry>("preview-defaults.json").catch(error => { registry = undefined; throw error; });
}
function loadArchive() {
  return archive ??= json<Archive>("unity-index.json").catch(error => { archive = undefined; throw error; });
}

/** Copy the real replay instructions with published defaults, never mount a renderer. */
export async function cardPrompt(item: GalleryItem, lang: Locale) {
  const key = item.collection + ":" + item.id;
  const url = new URL(item.href, location.origin);
  url.searchParams.set("lang", lang);
  const defaults = await loadDefaults();
  if (defaults.version !== 1 || !defaults.defaults) throw Error("Invalid preview defaults");
  mergePreviewDefaults(url.searchParams, defaults.defaults[key] ?? []);
  if (item.collection === "unity") {
    const [data, { makeUnityDelivery }] = await Promise.all([loadArchive(), import("../unity/prompt-delivery")]);
    const source = [...data.scenes, ...data.programs].find(row => row.id === item.id);
    if (!source) throw Error("Missing Unity effect");
    const studies = new Map([...data.scenes, ...(data.dependencies?.scenes ?? [])].map(row => [row.id, row]));
    const programs = new Map([...data.programs, ...(data.dependencies?.programs ?? [])].map(row => [row.id, row]));
    const study = source.kind === "scene" ? source :
      source.kind === "shader" && source.group !== "FilmInterference" ? studies.get(source.scenes[0]) : undefined;
    const { body, state } = makeUnityDelivery(source, study, programs, lang, url, undefined, url.searchParams.get("output") ?? "", "", undefined, true);
    return replayPrompt(body, state, lang);
  }
  if (key === "skills:ink-slash") {
    const [{ makeInkPrompt }, { preset, presets, styles }, { inkBrushRanges }] = await Promise.all([
      import("../ink-prompt"), import("../../skills/ink-slash/src/presets"), import("../ink-slash/brush-ranges"),
    ]);
    const selected = (url.searchParams.get("preset") ?? "ink").replace(/Preset$/, "");
    const style = selected === "moon" || selected === "astral" ? selected : "ink";
    const settings = { ...preset(style), ...(selected === "dry" || selected === "red" ? presets[selected] : {}) };
    const ranges = inkBrushRanges(matchMedia("(pointer:coarse), (max-width:700px)").matches);
    const controls = { ...ranges, width: [0.45, 1.65, .01] as const };
    for (const k of Object.keys(controls) as (keyof typeof controls)[]) {
      const raw = url.searchParams.get(k);
      if (raw === null || !raw.trim() || !Number.isFinite(Number(raw))) continue;
      const [min,max,step] = controls[k];
      settings[k] = Number(Math.max(min, Math.min(max, min + Math.round((Number(raw)-min)/step)*step)).toFixed(7));
    }
    const color = url.searchParams.get("color");
    if (color && /^#[a-f0-9]{6}$/i.test(color)) settings.color = color;
    const tuning = { bloom: styles[style].bloom, exposure: styles[style].exposure, shake: 1 };
    const bounds = { bloom: [0,1.8], exposure: [.4,2], shake: [0,2] };
    for (const k of Object.keys(tuning) as (keyof typeof tuning)[]) {
      const raw = url.searchParams.get(k);
      if (raw !== null && raw.trim() && Number.isFinite(Number(raw))) tuning[k] = Math.min(bounds[k][1],Math.max(bounds[k][0],Number(raw)));
    }
    const extra = [
      translate("Width", "笔宽", lang) + " " + settings.width,
      translate("Bloom", "辉光", lang) + " " + tuning.bloom,
      translate("Exposure", "曝光", lang) + " " + tuning.exposure,
      translate("Shake", "震动", lang) + " " + tuning.shake,
    ];
    const body = makeInkPrompt(skillPromptTemplate(item.id, lang), lang, settings, true, extra);
    return replayPrompt(body, { key, url, defaultPreview: true, parameters: { ...settings, ...tuning },
      keys: [...Object.keys(settings), ...Object.keys(tuning)], sources: ["skills/ink-slash/src/index.ts", "website/demo.ts", "website/scene.ts"] }, lang);
  }
  const urp = item.collection === "urp" ? (await import("../urp/catalog")).urpEntries.find(row => row.id === item.id) : undefined;
  const entry = urp ?? item.entry;
  if (!entry) throw Error("Missing effect recipe");
  const values = readValues(entry, url.searchParams);
  let body = makeEffectPrompt(entry, values, lang);
  if (!body.trim()) throw Error("Missing effect prompt");
  const sources = urp
    ? ["website/urp/effects.ts", "website/urp/surfaces.ts", "website/urp/post.ts", "website/urp/special.ts", "website/urp/recipes.json"]
    : ["skills/" + entry.slug + "/src/index.ts"];
  sources.push("website/catalog/detail.ts", "website/catalog/studio.ts");
  if (urp && (await import("./preview-inputs")).usesUrpPreviewModel(urp)) {
    if (urp.kernel !== "probe") body += "\n\n" + translate("Show one material subject at a time; preserve its companion passes and selectable material presets.", "每次只展示一个材质主体，保留其配套渲染遍和可切换的材质预设。", lang);
    sources.push("website/urp/preview-model.ts", "website/catalog/surface-presets.ts", "website/catalog/preview-model.ts", "website/catalog/preview-model-policy.ts");
  }
  const parameters = urp ? { ...values, kernel: urp.kernel, variant: urp.variant } : values;
  return replayPrompt(body, { key, url, sources, parameters, keys: entry.controls.map(c=>c.key), defaultPreview: true }, lang);
}
