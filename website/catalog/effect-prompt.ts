import type { Entry, Values } from "./data";
import type { UrpEntry } from "../urp/catalog";
import { clothSetup, previewModelOptions, type PreviewModelId } from "./preview-model-options";
import { localized, sourceLanguage, translate, translateDocument, type Locale } from "../language";
import { makeRecipePrompt, meadowSources, renderPromptTemplate } from "./effect-brief";

const prompts = import.meta.glob<string>("../../skills/*/prompts/*.md", {
  eager: true, query: "?raw", import: "default",
});
export function skillSourcePaths(slug: string) {
  const files = ["skills/" + slug + "/src/index.ts"];
  if (slug === "vfx-portal") files.push("skills/vfx-portal/src/vortex.ts");
  if (slug === "rainbow-black-hole")
    for (const file of ["layers", "glsl", "gpu", "wgsl"]) files.push("skills/" + slug + "/src/" + file + ".ts");
  return files;
}
/** Implementation files for the downloadable replay kit. */
export function previewSources(slug: string, urp?: UrpEntry) {
  const sources = urp
    ? ["website/urp/tuning.ts", "website/urp/effects.ts", "website/urp/surfaces.ts", "website/urp/post.ts", "website/urp/special.ts", "website/urp/recipes.json"]
    : skillSourcePaths(slug);
  if (urp?.kernel === "aniso" && urp.variant === 0) sources.push("website/catalog/textile.ts");
  if (urp?.kernel === "diamond") sources.push("website/catalog/brilliant-cut.ts", "website/urp/diamond.ts");
  if (urp?.kernel === "wet") sources.push("website/urp/wet-floor.ts", "website/water-impulses.ts");
  if (urp?.kernel === "ripple") sources.push("website/urp/water-input.ts", "website/water-impulses.ts");
  if (urp?.kernel === "parallax") sources.push("website/urp/brick-relief.ts");
  if (urp?.kernel === "crack" || urp?.kernel === "fire") sources.push("website/urp/trails.ts");
  if (urp?.kernel === "grass" || urp?.kernel === "tree" || slug === "instanced-grass")
    sources.push(...meadowSources);
  if (urp && ["fur","lightning","rain","skin","vat","volume","cloudshell"].includes(urp.kernel))
    sources.push("website/urp/geometry.ts");
  sources.push("website/catalog/tonal-ranges.ts", "website/catalog/studio-post.ts", "website/catalog/detail.ts", "website/catalog/studio.ts", "website/catalog/studio-radiance.ts");
  return sources;
}
export function surfacePrompt(model: PreviewModelId, lang: Locale) {
  const option = previewModelOptions.find(item => item.id === model);
  const subject = model === "cloth" ? localized(clothSetup, lang)
    : option ? translate("Preview surface", "预览模型", lang) + " · " + localized(option, lang) : "";
  return "\n\n" + subject + " " + translate(
    "Show one material subject at a time and preserve its companion passes and selectable material presets.",
    "每次只展示一个材质主体，保留其配套渲染遍和可切换的材质预设。", lang);
}
export function skillPromptTemplate(slug: string, lang: Locale) {
  const direct = prompts[`../../skills/${slug}/prompts/${lang}.md`];
  const source = direct || prompts[`../../skills/${slug}/prompts/${sourceLanguage(lang)}.md`]
    || prompts[`../../skills/${slug}/prompts/en.md`] || prompts[`../../skills/${slug}/prompts/zh.md`] || "";
  return direct ? source : translateDocument(source, lang);
}
export function makeEffectPrompt(entry: Entry, values: Values, lang: Locale) {
  if (entry.method && entry.checks) return makeRecipePrompt({ ...entry, method: entry.method, checks: entry.checks }, values, lang);
  const defaults = Object.fromEntries(entry.controls.map(control => [control.key, control.default]));
  return renderPromptTemplate(skillPromptTemplate(entry.slug, lang), { ...defaults, ...values });
}
