import { packageEntries, type Entry, type Values } from "./data";
import type { UrpEntry } from "../urp/catalog";
import { clothSetup, previewModelOptions, type PreviewModelId } from "./preview-model-options";
import { localized, sourceLanguage, translate, translateDocument, type Locale } from "../language";
import { makeRecipePrompt, meadowSources, renderPromptTemplate } from "./effect-brief";

const prompts = import.meta.glob<string>("../../skills/*/prompts/*.md", {
  eager: true, query: "?raw", import: "default",
});
export function skillSourcePaths(slug: string) {
  const files = ["skills/" + slug + "/src/index.ts"];
  if (slug === "fog-of-war") {
    for (const file of ["visibility", "expedition", "survey", "scenery"]) files.push(`skills/fog-of-war/src/${file}.ts`);
  }
  if (slug === "lens-flare") files.push("website/catalog/photography-studies.ts","website/catalog/flare-harbor.ts","website/catalog/studio-optics.ts");
  if (slug === "vignette") files.push("website/catalog/post-studies.ts", "website/catalog/studio-post.ts");
  if (slug === "leaf-cyclone") files.push("skills/leaf-cyclone/src/wind-spirit.ts");
  if (slug === "prism-shockwave") {
    for (const file of ["fracture", "spall", "timing", "motes"]) files.push(`skills/prism-shockwave/src/${file}.ts`);
  }
  if (slug === "sdf-particle-collision") files.push("skills/sdf-particle-collision/src/physics.ts");
  if (slug === "panini-projection") files.push("skills/panini-projection/src/projection.ts");
  if (slug === "lens-flare" || slug === "vignette") files.push("website/rendering/subject-drag.ts");
  if (["rose-aegis","leaf-cyclone","molten-cleave","mesh-particles","sdf-particle-collision","panini-projection"].includes(slug))
    files.push("website/rendering/field-input.ts","website/rendering/subject-drag.ts");
  if (packageEntries.find(e => e.slug === slug)?.elemental) files.push("website/rendering/elemental.ts");
  if (slug === "tide-cut") {
    const units = Object.keys(import.meta.glob("../../skills/tide-cut/{src,examples}/*.ts"));
    for (const path of units.sort()) {
      if (!path.endsWith("/src/index.ts") && !path.endsWith("/examples/main.ts")) files.push(path.slice(6));
    }
  }
  if (slug === "crimson-cross") {
    for (const unit of ["sequence", "score", "choreography", "weapon", "sweeps", "embers", "rift", "particles", "dust", "floor", "art", "clip"])
      files.push("skills/crimson-cross/src/" + unit + ".ts");
    files.push("skills/crimson-cross/examples/shot.ts");
  }
  if (slug === "vfx-portal") files.push("skills/vfx-portal/src/vortex.ts");
  if (slug === "parallax-foil")
    for (const file of ["card.ts", "print.vert.glsl", "foil.frag.glsl", "surface.frag.glsl", "reverse.ts", "reverse.frag.glsl"])
      files.push("skills/parallax-foil/src/" + file);
  if (slug === "rainbow-black-hole")
    for (const file of ["layers", "glsl", "gpu", "wgsl"]) files.push("skills/" + slug + "/src/" + file + ".ts");
  return files;
}
/** Implementation files for the downloadable replay kit. */
export function previewSources(slug: string, urp?: UrpEntry) {
  const sources = urp
    ? ["website/urp/tuning.ts", "website/urp/effects.ts", "website/urp/surfaces.ts", "website/urp/post.ts", "website/urp/special.ts", "website/urp/recipes.json"]
    : skillSourcePaths(slug);
  const elemental = packageEntries.find(e => e.slug === slug)?.elemental;
  const character = (urp && ["outline","bands","sspr","ssr"].includes(urp.kernel)) || slug === "crimson-cross" || elemental?.model || elemental?.caster;
  if (character) sources.push("skills/instanced-grass/src/quinn-maps.ts", "website/catalog/meadow-models.ts");
  if (character || elemental) sources.push("skills/instanced-grass/src/quinn-npr.ts", "skills/instanced-grass/src/quinn-style.ts");
  if (slug === "crimson-cross") {
    for (const module of ["quinn-rig", "armor", "quinn", "sword-rig", "wardrobe"])
      sources.push("skills/instanced-grass/src/" + module + ".ts");
    sources.push("skills/perfect-parry/src/striker.ts",
      "website/public/models/Quinn.glb", "website/public/models/Quinn-SOURCE.md");
  }
  const parts = packageEntries.find(e => e.slug === slug)?.elemental?.parts ?? [];
  for (const part of parts) sources.push("skills/" + part + "/src/index.ts", "skills/" + part + "/entry.json");
  if (urp?.kernel === "aniso" && urp.variant === 0) sources.push("website/catalog/textile.ts");
  if (urp?.kernel === "pbr") sources.push("website/urp/pbr-preview.ts", "website/urp/sample-finish.ts");
  const pattern = urp && ["hex", "bands", "dither"].includes(urp.kernel);
  if (pattern) sources.push("website/urp/pattern-preview.ts", "website/rendering/node-pattern.ts");
  if (pattern || urp?.kernel === "pbr" || slug === "mesh-particles")
    sources.push("website/rendering/detail-route.ts", "website/rendering/node-stage.ts");
  if (slug === "mesh-particles") sources.push("website/rendering/node-particles.ts");
  if (urp?.kernel === "sspr" || urp?.kernel === "ssr")
    sources.push("website/urp/" + urp.kernel + ".ts", "website/urp/reflection-filter.ts", "website/urp/sspr-courtyard.ts");
  if (urp?.kernel === "sspr" || urp?.kernel === "ssr")
    sources.push("website/unity/pool-character.ts", "website/catalog/preview-model.ts", "website/public/models/Quinn.glb", "website/public/models/Quinn-SOURCE.md");
  if (urp?.kernel === "diamond") sources.push("website/catalog/brilliant-cut.ts", "website/urp/diamond.ts");
  if (urp?.kernel === "wet") sources.push("website/urp/wet-floor.ts", "website/urp/rain-street.ts", "website/water-impulses.ts");
  if (urp?.kernel === "ripple") sources.push("website/urp/water-input.ts", "website/water-impulses.ts");
  if (urp?.kernel === "parallax") sources.push("website/urp/brick-relief.ts");
  if (urp?.kernel === "crack" || urp?.kernel === "fire") sources.push("website/urp/trails.ts");
  if (urp?.kernel === "grass" || urp?.kernel === "tree" || slug === "instanced-grass")
    sources.push(...meadowSources);
  if (urp && ["fur","lightning","rain","skin","vat","volume","cloudshell"].includes(urp.kernel))
    sources.push("website/urp/geometry.ts");
  if (urp?.kernel === "fur") sources.push("website/urp/fur-drag.ts", "website/catalog/cloth-contacts.ts");
  sources.push("website/rendering/backend.ts", "website/rendering/stage.ts", "website/ui/preview-runtime.ts");
  sources.push("website/catalog/tonal-ranges.ts", "website/catalog/studio-post.ts", "website/catalog/detail.ts", "website/catalog/studio.ts", "website/catalog/studio-radiance.ts");
  return [...new Set(sources)];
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
