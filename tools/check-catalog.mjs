import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const read = (file) => fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
const load = (file) => JSON.parse(read(file));
const terms = load("website/content/terms.json");
const folders = fs.readdirSync("skills", { withFileTypes: true })
  .filter(item => item.isDirectory() && fs.existsSync(path.join("skills", item.name, "entry.json")))
  .map(item => item.name).sort();
const demos = new Set(["ink-slash", ...folders]);
const termIds = new Set(terms.map(term => term.slug));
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
  assert.ok(term.demos.length, "Term with no example: " + term.slug);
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
console.log(`Validated ${folders.length} catalog packages, ${terms.length} glossary entries, and their bilingual prompt parameters.`);
