import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { seededRandom } from "../../website/seeded-random.ts";
import { knownGalleryKeys, readRemovals } from "../../tools/gallery-curation.mjs";

const json = async (path) =>
  JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));

// Refuse to certify a different program merely because a few outputs agree.
const body = seededRandom.toString().replace(/\s/g, "");
const shape =
  /^functionseededRandom\(seed\)\{return\(\)=>\{seed=\(Math\.imul\(seed,(\d+)\)\+(\d+)\)>>>(\d+);returnseed\/(\d+);\};\}$/;
const m = shape.exec(body);
assert.ok(m, "N1: review the source-to-recurrence correspondence");
const [a, b, shift, M] = m.slice(1).map(BigInt);
assert.equal(M, 1n << 32n);
assert.equal(shift, 0n);
assert.ok(b <= 0xffffffffn && a <= 0xffffffffn);
function square([p, q]) {
  return [(p * p) % M, (p * q + q) % M];
}
let power = [a, b];
for (let k = 1; k <= 32; k++) {
  power = square(power);
  if (k === 31) assert.deepEqual(power, [1n, M / 2n]);
}
assert.deepEqual(power, [1n, 0n]);
console.log(
  "N1: exact affine certificate mod 2^32: F^(2^31)(s)=s+2^31; F^(2^32)(s)=s, for every uint32 seed.",
);
console.log("N2: a uint32 divided by 2^32 is exact in binary64, in [0,1).");

// Verify the full directed graph, including unlisted cards and retired identities.
// Pruned indexes omit retired cards; the removal registry preserves their old URLs.
const unity = await json("website/public/unity-index.json");
const urp = await json("website/urp/source-index.json");
const skills = [];
for (const entry of await readdir("skills", { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const files = await readdir("skills/" + entry.name);
  if (files.includes("entry.json")) {
    const manifest = await json("skills/" + entry.name + "/entry.json");
    assert.equal(entry.name, manifest.slug);
    skills.push(manifest.slug);
  }
}
if (!skills.includes("ink-slash")) skills.push("ink-slash");
const keys = [
  ...skills.map((x) => "skills:" + x),
  ...unity.scenes.concat(unity.programs).map((x) => "unity:" + x.id),
  ...urp.items.map((x) => "urp:" + x.id),
];
const indexed = new Set(keys);
assert.equal(keys.length, indexed.size);
const removed = new Set(readRemovals("."));
const known = knownGalleryKeys(".");
assert.deepEqual(known, new Set(keys.filter((key) => !removed.has(key))),
  "Current gallery keys must match the indexes after permanent retirement");
const all = new Set([...known, ...removed]);
const aliases = await json("website/content/gallery-duplicates.json");
const unlisted = new Set(
  (await json("website/content/gallery-curation.json")).hidden,
);
const hidden = new Set([...unlisted, ...removed]);
for (const h of unlisted) assert.ok(known.has(h), "unknown unlisted card " + h);
for (const key of removed) assert.ok(!known.has(key), "retired card is still current " + key);
for (const [source, target] of Object.entries(aliases)) {
  assert.ok(all.has(source) && all.has(target), "unknown alias identity " + source + " → " + target);
  assert.ok(known.has(target) && !hidden.has(target),
    "alias target must be a current visible card " + source + " → " + target);
  // Acyclicity and a one-hop bound are independently checked.
  const visited = new Set([source]);
  let at = target;
  while (Object.hasOwn(aliases, at)) {
    assert.ok(!visited.has(at), "alias cycle " + at);
    visited.add(at);
    at = aliases[at];
  }
  assert.equal(visited.size, 1, "nested alias " + source);
}
const terms = await json("website/content/terms.json");
const termGuides = await json("website/content/term-explanations.json");
const slugs = new Set(terms.map((term) => term.slug));
assert.equal(slugs.size, terms.length);
for (const term of terms) {
  for (const related of term.related ?? [])
    assert.ok(slugs.has(related), "unknown related term " + related);
  const refs = [
    ...term.demos.map((x) => "skills:" + x),
    ...(term.examples ?? []),
  ];
  assert.ok(refs.every((k) => known.has(k)), "unknown or retired term example " + term.slug);
  assert.ok(
    term.lab ||
      (term.definitionOnly === true && termGuides[term.slug]?.example?.en && termGuides[term.slug]?.example?.zh &&
        termGuides[term.slug]?.steps?.length >= 2 && termGuides[term.slug]?.references?.length > 0) ||
      refs.some(
        (k) => !hidden.has(k) || (aliases[k] && !hidden.has(aliases[k])),
      ),
    term.slug,
  );
}
const retired = Object.entries(aliases).filter(
  ([from, to]) => hidden.has(from) && hidden.has(to),
);
console.log(
  "K1/K2: exhaustive catalog and retirement graph:",
  all.size,
  "keys,",
  all.size - hidden.size,
  "visible,",
  Object.keys(aliases).length,
  "one-hop aliases,",
  terms.length,
  "distinct documented terms.",
);
console.log(
  "K3: retired aliases whose designated replacement is also hidden:",
  JSON.stringify(retired),
);
