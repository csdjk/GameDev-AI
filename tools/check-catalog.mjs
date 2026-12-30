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
const galleryKeys = knownGalleryKeys(".");
const demos = new Set(["ink-slash", ...folders].filter(slug => galleryKeys.has("skills:" + slug)));
const topics = load("website/content/term-topics.json");
const categories = load("website/content/glossary-categories.json");
const termIds = new Set(terms.map(term => term.slug));
const unityExamples = load("website/content/unity-term-examples.json");
for (const [slug, examples] of Object.entries(unityExamples)) {
  assert.ok(termIds.has(slug), "Unknown Unity glossary term: " + slug);
  assert.equal(new Set(examples.map(example => example.id)).size, examples.length, "Repeated Unity term example: " + slug);
  for (const example of examples) assert.ok(galleryKeys.has("unity:" + example.id), "Missing Unity term example: " + slug + "/" + example.id);
}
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
  for (const key of ["use", "principle", "example", "tradeoffs"]) translated(explanations[term.slug][key], term.slug + "." + key);
  if (explanations[term.slug].comparison) translated(explanations[term.slug].comparison, term.slug + ".comparison");
  assert.ok(Object.hasOwn(topics, term.topic), term.slug + " has unknown topic");
  assert.ok(Object.hasOwn(categories, term.category), term.slug + " has unknown category");
  assert.ok(["foundation", "intermediate", "advanced"].includes(term.level), term.slug + " has invalid learning level");
  for (const area of term.areas ?? []) assert.ok(Object.hasOwn(categories, area), term.slug + " has unknown cross-discipline");
  const note = explanations[term.slug];
  assert.ok(note.steps?.length >= 2 && note.pitfalls?.length >= 1 && note.references?.length >= 1, term.slug + " has incomplete practical guidance");
  for (const text of [...note.steps, ...note.pitfalls]) translated(text, term.slug + " practice");
  for (const reference of note.references) {
    translated(reference.label, term.slug + " reference");
    assert.ok(["https:", "http:"].includes(new URL(reference.url).protocol), term.slug + " has unsafe reference URL");
  }
  if (term.definitionOnly === true) {
    assert.ok(!term.demos.length && !term.examples?.length && !term.lab && !unityExamples[term.slug]?.length, "Definition-only term must not imply an interactive example: " + term.slug);
  } else {
    assert.ok(term.definitionOnly === undefined || term.definitionOnly === false, "Invalid definition-only marker: " + term.slug);
    assert.ok(term.demos.length || term.examples?.length || term.lab, "Term with no example: " + term.slug);
  }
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
    assert.ok(["audio", "comparison", "jump", "surface-normal", "view-direction", "alpha-clip", "concept"].includes(term.lab), "Unknown lab: " + term.lab);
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
  if (entry.credit) {
    const { author, handle, role, work, url } = entry.credit;
    assert.ok(author?.trim() && handle?.trim(), slug + " missing author credit");
    translated(role, slug + " credit role");
    translated(work, slug + " original work");
    for (const lang of ["zh", "en"])
      assert.equal(new URL(url[lang]).protocol, "https:", slug + " unsafe credit URL");
  }
  assert.ok(entry.terms.length, "Skill with no terms: " + slug);
  for (const id of entry.terms) assert.ok(termIds.has(id), slug + " refers to missing term " + id);
  const fields = new Set(entry.controls.map(control => control.key));
  assert.equal(fields.size, entry.controls.length, slug + " has duplicate controls");
  for (const control of entry.controls) {
    translated(control.label, slug + "." + control.key);
    if (control.type === "range") assert.ok(control.min <= control.default && control.default <= control.max && control.step > 0, slug + " invalid range " + control.key);
    if (control.type === "select") assert.ok(control.options.some(option => option.value === control.default), slug + " missing default option");
  }
  const hasSkill = fs.existsSync(path.join(dir, "SKILL.md"));
  for (const lang of ["en", "zh"]) {
    const file = path.join(dir, "prompts", lang + ".md");
    assert.ok(hasSkill || fs.existsSync(file), slug + " needs a prompt or a Skill (" + lang + ")");
    if (!fs.existsSync(file)) continue;
    const template = read(file);
    assert.ok(template.trim(), slug + " has an empty prompt (" + lang + ")");
    const tokens = new Set(Array.from(template.matchAll(/\{\{([\w-]+)\}\}/g), match => match[1]));
    for (const key of tokens) assert.ok(fields.has(key), slug + " unknown prompt setting " + key);
    for (const key of fields) assert.ok(tokens.has(key), slug + " prompt omits setting " + key + " (" + lang + ")");
  }
}
const ink = path.join("skills", "ink-slash");
for (const lang of ["en", "zh"]) {
  const file = path.join(ink, "prompts", lang + ".md");
  assert.ok(fs.existsSync(file) || fs.existsSync(path.join(ink, "SKILL.md")), "Ink needs a prompt or a Skill (" + lang + ")");
  if (!fs.existsSync(file)) continue;
  const keys = [...read(file).matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]);
  assert.deepEqual(new Set(keys), new Set(["radius", "speed", "color", "dry", "count"]), "Ink prompt parameters");
}
for (const slug of demos) {
  assert.ok(fs.statSync(path.join("website/public/media", slug + ".jpg")).size > 0, slug + " missing poster");
  const video = path.join("website/public/media", slug + ".mp4");
  if (fs.existsSync(video)) assert.ok(fs.statSync(video).size > 0, slug + " has an empty preview clip");
}
// Retired standalone cards can still supply a surviving representative's
// download, so validate all source packages as strictly as public demos.
for (const slug of new Set(["ink-slash", ...folders])) {
  const dir = path.join("skills", slug);
  if (!fs.existsSync(path.join(dir, "SKILL.md"))) continue;
  const spec = read(path.join(dir, "SKILL.md"));
  assert.ok(spec.startsWith("---") && spec.split(/\r?\n/).includes("name: " + slug), slug + " Skill name does not match folder");
  assert.ok(fs.existsSync(path.join(dir, "LICENSE")), slug + " missing package license");
  if (!fs.existsSync(path.join(dir, "package.json"))) continue;
  const manifest = load(path.join(dir, "package.json"));
  assert.ok(manifest.scripts.dev && manifest.scripts.build, slug + " missing standalone commands");
}
console.log(`Validated prompts and available Skill packages for ${demos.size} standalone demos, preview media and ${terms.length} glossary entries.`);
