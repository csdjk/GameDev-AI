import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "vite";
import { readRemovals } from "./gallery-curation.mjs";

const read = path => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
  logLevel: "error",
});

function check(id, lang, copy) {
  const fields = ["what", "use", "tryIt", "principle"];
  for (const key of fields) {
    const value = copy[key];
    const at = id + " / " + lang + " / " + key;
    assert.equal(typeof value, "string", at);
    assert(value.trim(), at);
    assert.match(value, lang === "zh" ? /[\u3400-\u9fff]/u : /[a-z]/i, at);
    assert.doesNotMatch(value, /\b(?:undefined|null)\b|\[object Object\]|\{\{|\b[A-Fa-f0-9]{32}\b/, at);
  }
  assert.equal(new Set(fields.map(key => copy[key])).size, fields.length, id + " repeats a section");
}

try {
  const { nativeExplanation } = await server.ssrLoadModule("/website/catalog/native-explanation.ts");
  const { unityExplanation } = await server.ssrLoadModule("/website/unity/explanation.ts");
  const { urpExplanation } = await server.ssrLoadModule("/website/urp/explanation.ts");
  const { urpEntries } = await server.ssrLoadModule("/website/urp/catalog.ts");
  const skills = ["ink-slash", ...readdirSync("skills").filter(id => existsSync("skills/" + id + "/entry.json"))];
  const archive = read("website/public/unity-index.json");
  const unity = [...archive.scenes, ...archive.programs];
  const terms = read("website/content/terms.json");
  const termNotes = read("website/content/term-explanations.json");
  const native = read("website/content/native-explanations.json");
  assert.deepEqual(Object.keys(native).sort(), skills.sort());
  assert.deepEqual(Object.keys(termNotes).sort(), terms.map(term => term.slug).sort());
  const films = read("website/content/film-methods.json");
  // Keep historical regression pairs mandatory unless that exact card was explicitly retired.
  const removed = new Set(readRemovals(process.cwd()));
  const unityById = new Map(unity.map(item => [item.id, item]));
  const distinctPairs = [
    ["47b77be85c963c040adaac72d55e19e8", "ebbe265c5cd300342a5636b59441e971"],
    ["6e5cfae7d8c71d545ad9a752c9d33339", "f9e720bffa7142e49a2ee04de9a1d565"],
    ["d9111ef3a1d776b4fb066ec88bdf10d7", "ae80de4534d85794f9709e5bdc1d4245"],
    ["6fd8739583b9a96418081d124a28b4ef", "576c4d9017d03164ab79bf2beefc10aa"],
  ];
  for (const lang of ["zh", "en"]) {
    for (const id of Object.keys(native)) check(id, lang, nativeExplanation(id, lang));
    for (const item of unity) check(item.path, lang, unityExplanation(item, lang));
    for (const entry of urpEntries) check(entry.sourcePath, lang, urpExplanation(entry, lang));
    for (const term of terms) {
      const article = termNotes[term.slug];
      check(term.slug, lang, { what: term.summary[lang], use: article.use[lang], tryIt: term.tryIt[lang], principle: article.principle[lang] });
    }
    for (const [first, second] of distinctPairs) {
      if (removed.has("unity:" + first) || removed.has("unity:" + second)) continue;
      assert(unityById.has(first) && unityById.has(second), first + " / " + second);
      assert.notEqual(unityExplanation(unityById.get(first), lang).principle,
        unityExplanation(unityById.get(second), lang).principle, first + " / " + second + " / " + lang);
    }
    const methods = films.map(film => unityExplanation(unity.find(item => item.id === film.id), lang).principle);
    assert.equal(new Set(methods).size, films.length, lang + " thin-film variants need distinct explanations");
  }
  console.log(`Both languages verified for ${skills.length} native packages, ${unity.length} Unity effects, ${urpEntries.length} URP effects and ${terms.length} glossary terms.`);
} finally {
  await server.close();
}
