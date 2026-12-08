import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

import { effectEnglishName, effectNameAliases, techniqueScore } from "../website/catalog/effect-names.ts";
import { effectTagIds, effectTagLabels, unityCategory, urpGroup } from "../website/catalog/effect-tags.ts";
import { knownGalleryKeys, readCuration } from "./gallery-curation.mjs";

const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const publicDir = "website/public";
const unity = json(publicDir + "/unity-index.json");
const urp = json("website/urp/source-index.json");
const recipes = json("website/urp/recipes.json");

const filmMethods = json("website/content/film-methods.json");
const filmPrograms = unity.programs.filter(row => row.group === "FilmInterference");
assert.deepEqual(
  filmMethods.map(method => [method.id, method.name]).sort(),
  filmPrograms.map(row => [row.id, row.name]).sort(),
  "Each iridescence method must link to its own Unity shader",
);
for (const lang of ["zh", "en"]) {
  const names = filmMethods.map(method => method.title[lang]);
  assert.ok(names.every(name => name?.trim()) && new Set(names).size === names.length,
    "Iridescence methods need distinct " + lang + " titles");
}

function verifyEnglishName(collection, name, path = "") {
  const title = effectEnglishName(collection, name, path);
  assert.match(title, /[a-z]/i, path || name);
  assert.doesNotMatch(title, /[\p{Script=Han}_]|\.(?:unity|shader|shadergraph|compute)$/iu, path || name);
  return title;
}

function verifyTags(item) {
  const tags = effectTagIds(item);
  assert.equal(tags[0], item.category, item.path || item.slug);
  assert.ok(tags.length >= 2, "Missing technique tags: " + (item.path || item.slug));
  assert.equal(new Set(tags).size, tags.length, "Duplicate tag: " + item.slug);
  for (const tag of tags) {
    assert.match(tag, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(effectTagLabels[tag]?.en.trim() && effectTagLabels[tag]?.zh.trim(), tag);
  }
  return tags;
}

assert.match(urp.revision, /^[a-f0-9]{40}$/);
const sourceRows = readFileSync("tools/urp/assets.tsv", "utf8")
  .trim()
  .split(/\r?\n/)
  .map((line) => line.split("\t"));
assert.equal(
  sourceRows.length,
  urp.items.length,
  "LearnURP inventory differs from the source table",
);
const bySource = new Map(urp.items.map((item) => [item.sourcePath, item]));
assert.equal(bySource.size, urp.items.length, "Repeated source path");
for (const [file, kernel, variant, en, zh] of sourceRows) {
  const item = bySource.get(file);
  assert(
    item && item.kernel === kernel && item.variant === Number(variant),
    file,
  );
  assert.deepEqual(item.title, { en, zh }, file);
}
for (const [collection, entries] of Object.entries({
  unity: [...unity.scenes, ...unity.programs],
  urp: urp.items,
})) {
  const dir = publicDir + "/effect-covers/" + collection;
  const ids = new Set(entries.map((row) => row.id));
  assert.equal(ids.size, entries.length, collection + " duplicate GUID");
  assert.deepEqual(
    new Set(readdirSync(dir)),
    new Set([...ids].map((id) => id + ".webp")),
    collection + " cover inventory",
  );
  for (const row of entries) {
    const title = verifyEnglishName(collection, row.name ?? row.title.en, row.path ?? row.sourcePath);
    if (row.kernel === "hbao") {
      assert.match(title, /Horizon-Based Ambient Occlusion \(HBAO\)/i);
      assert.ok(effectNameAliases(title).includes("HBAO"));
      assert.equal(techniqueScore(title, "horizon based ambient occlusion"), 100);
    }
    if (row.sourcePath?.endsWith("/SSR/SSR.unity"))
      assert.ok(effectNameAliases(title).includes("SSR"));
    if (row.sourcePath?.endsWith("/OnlyDepthNormal.shader")) {
      assert.equal(techniqueScore(title, "SSR"), 0);
      assert.equal(techniqueScore(title, "屏幕空间反射"), 0);
    }
    if (row.name === "MassSpringSystem")
      assert.equal(techniqueScore(title, "SSPR"), 0);
    const tags = verifyTags(collection === "unity"
      ? { ...row, collection, slug: row.name, category: unityCategory(row) }
      : {
        collection, kind: row.sourcePath.endsWith(".shadergraph") ? "graph" : row.kind,
        slug: row.id, group: urpGroup(row.sourcePath), path: row.sourcePath,
        category: recipes[row.kernel].category, kernel: row.kernel,
      });
    if (row.kernel === "hbao")
      assert.ok(["lighting", "ambient-occlusion", "screen-space", "post-process"].every(tag => tags.includes(tag)));
    if (["ssr", "sspr", "shafts"].includes(row.kernel) && row.kind === "scene")
      assert.ok(tags.includes("post-process") && tags.includes("lighting"));
    if (row.sourcePath?.endsWith("/OnlyDepthNormal.shader"))
      assert.ok(tags.includes("normals") && !tags.includes("reflections") && !tags.includes("post-process"));
    if (row.name === "MassSpringSystem")
      assert.ok(tags.includes("springs") && !tags.includes("subsurface-scattering"));
    if (row.name === "Water_InteractionParticle")
      assert.ok(tags.includes("water") && tags.includes("ripples"));
    assert.match(row.id, /^[a-f0-9]{32}$/);
    const cover = readFileSync(dir + "/" + row.id + ".webp");
    assert(
      cover.length > 150 &&
        cover.toString("ascii", 0, 4) === "RIFF" &&
        cover.toString("ascii", 8, 12) === "WEBP",
      row.id,
    );
    if (collection === "urp") {
      const recipe = recipes[row.kernel];
      assert(recipe && Number.isInteger(row.variant), row.sourcePath);
      assert.match(
        row.sourcePath,
        /^Assets\/.+\.(?:unity|shader|compute|shadergraph)$/i,
      );
      for (const locale of ["zh", "en"]) {
        for (const field of [row.title, recipe.summary, recipe.method])
          assert(field[locale]?.trim(), row.sourcePath);
      }
    }
  }
  console.log(
    collection + ": " + ids.size + " routed effects with WebP covers",
  );
}

const keys = knownGalleryKeys(process.cwd());
const skillMedia = [];
for (const key of keys) {
  if (!key.startsWith("skills:")) continue;
  const slug = key.slice("skills:".length);
  const { category, title } = slug === "ink-slash"
    ? { category: "vfx", title: { en: "Ink Slash" } }
    : json("skills/" + slug + "/entry.json");
  verifyEnglishName("skills", title.en);
  const tags = verifyTags({ collection: "skills", kind: "skill", category, slug, group: "", path: "" });
  if (slug === "ink-slash") assert.ok(tags.includes("vfx") && tags.includes("game-feel"));
  for (const extension of ["webp", "mp4"]) {
    const filename = slug + "." + extension;
    const media = readFileSync(publicDir + "/effect-covers/skills/" + filename);
    const signature = extension === "webp" ? "WEBP" : "ftyp";
    const offset = extension === "webp" ? 8 : 4;
    assert.equal(
      media.toString("ascii", offset, offset + 4),
      signature,
      filename,
    );
    skillMedia.push(filename);
  }
}
assert.deepEqual(
  new Set(readdirSync(publicDir + "/effect-covers/skills")),
  new Set(skillMedia),
);
const equivalents = json("website/content/gallery-duplicates.json");
for (const [source, keep] of Object.entries(equivalents)) {
  assert.ok(keys.has(source) && keys.has(keep), "Unknown duplicate or representative: " + source);
  assert.ok(source !== keep && !(keep in equivalents), "Duplicate redirects must lead directly to a representative: " + source);
}
const curation = readCuration(process.cwd());
for (const key of curation.hidden)
  assert.ok(keys.has(key), "Unknown unlisted gallery entry: " + key);
assert.deepEqual(json(publicDir + "/gallery-profile.json"), {
  unity: "public",
  ink: "public",
});
console.log(
  keys.size +
    " entries, " +
    curation.hidden.length +
    " unlisted, " +
    skillMedia.length +
    " packaged skill media files",
);

const revision = createHash("sha256");
for (const id of [...unity.scenes, ...unity.programs]
  .map((row) => row.id)
  .sort()) {
  revision
    .update(id)
    .update(readFileSync(publicDir + "/effect-covers/unity/" + id + ".webp"));
}
assert.equal(
  json(publicDir + "/effect-covers/revision.json").unity,
  revision.digest("hex"),
  "Unity cover revision",
);
