import assert from "node:assert/strict";
import test from "node:test";
import { applyGalleryExport } from "../../tools/gallery-curation.mjs";
import { meadowKey } from "../../website/catalog/field-presets.ts";

const key = "skills:ink-slash";
const other = "skills:noise-dissolve";
const allowed = new Set([key, other, meadowKey]);
const card = { title: { zh: "水墨", en: "Ink" } };
const initial = { hidden: [key], cards: { [other]: card } };

test("published card edits, resets and visibility are independent and idempotent", () => {
  const edits = { [key]: { card }, [other]: { hidden: true } };
  const next = applyGalleryExport(initial, edits, allowed);
  assert.deepEqual(next, { hidden: [key, other], cards: { [key]: card, [other]: card } });
  assert.deepEqual(applyGalleryExport(next, edits, allowed), next);
  assert.deepEqual(applyGalleryExport(next, {}, allowed), next);
  const restored = applyGalleryExport(next, { [key]: { hidden: false }, [other]: { card: null } }, allowed);
  assert.deepEqual(restored, { hidden: [other], cards: { [key]: card } });
  assert.deepEqual(initial, { hidden: [key], cards: { [other]: card } });
});

test("invalid exports cannot partially replace the repository catalog", () => {
  for (const invalid of [null, [], { "skills:unknown": { hidden: false } }, { [meadowKey]: { hidden: true } },
    ...[{}, { card: {} }, { card: { image: "javascript:bad" } }, { hidden: 1 }, { key, hidden: false },
      { card: null, expectedCard: card }].map(patch => ({ [key]: { hidden: false }, [other]: patch }))]) {
    assert.throws(() => applyGalleryExport(initial, invalid, allowed));
    assert.deepEqual(initial, { hidden: [key], cards: { [other]: card } });
  }
});
