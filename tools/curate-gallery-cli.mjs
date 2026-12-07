import {
  applyCuration,
  knownGalleryKeys,
  readCuration,
  writeCuration,
} from "./gallery-curation.mjs";

const text = process.env.GALLERY_CHANGES?.trim();
if (!text)
  throw new Error("Select at least one change in the gallery manager.");
const operations = text
  .split(/[\s,]+/u)
  .filter(Boolean)
  .map((line) => {
    if (!/^[-+](?:skills:[a-z0-9-]+|(?:unity|urp):[a-f0-9]{32})$/.test(line))
      throw new Error(
        "Invalid gallery operation. Copy the selection from the manager.",
      );
    return { key: line.slice(1), hidden: line[0] === "-" };
  });
const root = process.cwd();
const current = readCuration(root);
const next = applyCuration(current, operations, knownGalleryKeys(root));
const before = new Set(current.hidden),
  after = new Set(next.hidden);
console.log(
  `Hide ${next.hidden.filter((k) => !before.has(k)).length}, restore ${current.hidden.filter((k) => !after.has(k)).length}. ${after.size} hidden after applying this selection.`,
);
if (process.env.GALLERY_PREVIEW !== "true") writeCuration(root, next);
