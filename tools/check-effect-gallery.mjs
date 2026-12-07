import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const json = (file) => JSON.parse(readFileSync(file, "utf8"));
const publicDir = "website/public";
const unity = json(publicDir + "/unity-index.json");
const urp = json("website/urp/source-index.json");
const recipes = json("website/urp/recipes.json");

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
