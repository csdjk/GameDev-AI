import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { knownGalleryKeys } from "./gallery-curation.mjs";

const read = (file) => fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
const load = (file) => JSON.parse(read(file));
const terms = load("website/content/terms.json");
const folders = fs.readdirSync("skills", { withFileTypes: true })
  .filter(item => item.isDirectory() && fs.existsSync(path.join("skills", item.name, "entry.json")))
  .map(item => item.name).sort();
const demos = new Set(["ink-slash", ...folders]);
const topics = load("website/content/term-topics.json");
const galleryKeys = knownGalleryKeys(".");
const termIds = new Set(terms.map(term => term.slug));
const explanations = load("website/content/term-explanations.json");
assert.deepEqual(new Set(Object.keys(explanations)), termIds, "Glossary explanations must match the glossary slugs");
assert.equal(termIds.size, terms.length, "Duplicate glossary slug");
const identifier = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function translated(field, description) {
  for (const language of ["zh", "en"]) {
    assert.ok(typeof field?.[language] === "string" && field[language].trim(), description + " (" + language + ")");
  }
}

for (const term of terms) {
  assert.match(term.slug, identifier);
  for (const key of ["title", "summary", "tryIt"]) translated(term[key], term.slug + "." + key);
  for (const key of ["use", "principle"]) translated(explanations[term.slug][key], term.slug + "." + key);
  if (explanations[term.slug].comparison) translated(explanations[term.slug].comparison, term.slug + ".comparison");
  assert.ok(Object.hasOwn(topics, term.topic), term.slug + " has unknown topic");
  assert.ok(term.demos.length || term.examples?.length || term.lab, "Term with no example: " + term.slug);
  for (const key of term.examples ?? []) assert.ok(galleryKeys.has(key), term.slug + " has unknown gallery example " + key);
  for (const [key, note] of Object.entries(term.exampleNotes ?? {})) {
    assert.ok(term.examples?.includes(key), term.slug + " has a note for an unselected example " + key);
    translated(note, term.slug + ".exampleNotes." + key);
  }
  for (const key of term.related ?? []) assert.ok(termIds.has(key) && key !== term.slug, term.slug + " has invalid related term " + key);
  for (const language of ["zh", "en"]) {
    assert.ok(term.aliases[language].length && term.aliases[language].every(alias => typeof alias === "string" && alias.trim()), term.slug + " missing search aliases");
  }
  if (term.lab) {
    assert.ok(["audio", "comparison", "jump", "surface-normal", "view-direction", "alpha-clip"].includes(term.lab), "Unknown lab: " + term.lab);
    assert.ok(fs.statSync(path.join("website/public/term-covers", term.slug + ".webp")).size > 0, term.slug + " missing lab preview");
  }
  for (const slug of term.demos) assert.ok(demos.has(slug), "Unknown example: " + slug);
}

for (const slug of folders) {
  const dir = path.join("skills", slug);
  const entry = load(path.join(dir, "entry.json"));
  assert.equal(entry.slug, slug);
  assert.match(slug, identifier);
  translated(entry.title, slug + " title");
  translated(entry.summary, slug + " summary");
  assert.ok(entry.terms.length, "Skill with no terms: " + slug);
  for (const id of entry.terms) assert.ok(termIds.has(id), slug + " refers to missing term " + id);
  const fields = new Set(entry.controls.map(control => control.key));
  assert.equal(fields.size, entry.controls.length, slug + " has duplicate controls");
  for (const control of entry.controls) {
    translated(control.label, slug + "." + control.key);
    if (control.type === "range") assert.ok(control.min <= control.default && control.default <= control.max && control.step > 0, slug + " invalid range " + control.key);
    if (control.type === "select") assert.ok(control.options.some(option => option.value === control.default), slug + " missing default option");
  }
  for (const rel of ["SKILL.md", "LICENSE", "src/index.ts", "examples/index.html"]) assert.ok(fs.existsSync(path.join(dir, rel)), slug + " missing " + rel);
  const spec = read(path.join(dir, "SKILL.md"));
  assert.ok(spec.startsWith("---") && spec.split(/\r?\n/).includes("name: " + slug), slug + " Skill name does not match folder");
  for (const lang of ["en", "zh"]) {
    const template = read(path.join(dir, "prompts", lang + ".md"));
    const tokens = new Set(Array.from(template.matchAll(/\{\{([\w-]+)\}\}/g), match => match[1]));
    for (const key of tokens) assert.ok(fields.has(key), slug + " unknown prompt setting " + key);
    for (const key of fields) assert.ok(tokens.has(key), slug + " prompt omits setting " + key + " (" + lang + ")");
  }
}
const ink = path.join("skills", "ink-slash");
for (const lang of ["en", "zh"]) {
  const keys = [...read(path.join(ink, "prompts", lang + ".md")).matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]);
  assert.deepEqual(new Set(keys), new Set(["radius", "speed", "color", "dry", "count"]), "Ink prompt parameters");
}
for (const slug of demos) {
  for (const ext of ["jpg", "mp4"]) assert.ok(fs.statSync(path.join("website/public/media", slug + "." + ext)).size > 0, slug + " missing media");
  const manifest = load(path.join("skills", slug, "package.json"));
  assert.ok(manifest.scripts.dev && manifest.scripts.build, slug + " missing standalone commands");
}
console.log(`Validated ${demos.size} skill packages, bilingual prompts, poster/clip pairs and ${terms.length} glossary entries.`);
