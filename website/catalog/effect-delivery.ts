import { sourceLanguage, type Locale } from "../language";
import type { Collection } from "./gallery-items";
import { visibleKey } from "./visibility";
import { packageEntries } from "./data";

// Only index filenames. The gallery doesn't need the contents of the packages or prompts.
const skillSpecs = new Set(Object.keys(import.meta.glob("../../skills/*/SKILL.md", { query: "?raw" })));
const promptFiles = new Set(Object.keys(import.meta.glob("../../skills/*/prompts/{en,zh}.md", { query: "?raw" })));

const slugs = packageEntries.map(entry => entry.slug);
const packagesByEffect = new Map<string, string[]>();
for (const slug of new Set(slugs)) {
  if (!skillSpecs.has(`../../skills/${slug}/SKILL.md`)) continue;
  const own = "skills:" + slug;
  // The listed representative can distribute the merged Skill package.
  for (const key of new Set([own, visibleKey(own)])) {
    if (!key) continue;
    const packages = packagesByEffect.get(key) ?? [];
    packages.push(slug);
    packagesByEffect.set(key, packages);
  }
}

export function effectSkillPackages(collection: Collection, id: string): readonly string[] {
  return packagesByEffect.get(collection + ":" + id) ?? [];
}

export function hasEffectPrompt(collection: Collection, id: string, lang: Locale): boolean {
  if (collection === "community") return false;
  // Both imported catalogs build their bilingual prompts from the study or recipe at runtime.
  return collection !== "skills" || promptFiles.has(`../../skills/${id}/prompts/${sourceLanguage(lang)}.md`);
}
