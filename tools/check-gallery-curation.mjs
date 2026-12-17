// Exercise the same middleware, publication CLI and JSON projection used by the site.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { curationPath, galleryCuration, knownGalleryKeys, readCuration, removalsPath } from "./gallery-curation.mjs";
import { meadowKey, springId } from "../website/catalog/field-presets.ts";

const root = mkdtempSync(join(tmpdir(), "gallery-curation-"));
const cli = fileURLToPath(new URL("./curate-gallery-cli.mjs", import.meta.url));
const key = "skills:ink-slash";
const removedKey = "unity:" + "d".repeat(32);
const file = join(root, curationPath);
const base = "/GameDev-AI/";
const plugin = galleryCuration(base, root);
const server = createServer();
try {
  function fixture(path, data) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(data));
  }
  fixture(curationPath, { hidden: [] }); // A gallery created before card editing.
  fixture("website/public/unity-index.json", { scenes: [], programs: [{ id: removedKey.slice(6) }] });
  fixture(removalsPath, { removed: [removedKey] });
  fixture("website/urp/source-index.json", { items: [{ id: springId }] });
  mkdirSync(join(root, "skills"));
  plugin.configureServer({ middlewares: { use: handler => server.on("request", handler) } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const admin = origin + base + "__admin/curation", catalogue = origin + base + "gallery-curation.json";
  const get = async url => (await fetch(url)).json();
  const save = (revision, changes, url = admin) => fetch(url, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ revision, changes }),
  });
  const initial = await get(admin);
  assert.deepEqual(initial.cards, {});
  assert.deepEqual(initial.baselineCards, {});
  assert.ok(knownGalleryKeys(root).has(meadowKey));
  assert.equal((await save(initial.revision, [{ key, hidden: true }, { key: meadowKey, hidden: true }])).status, 400);
  assert.deepEqual((await get(catalogue)).hidden, [], "A protected card rejects the entire batch");
  assert.ok(!knownGalleryKeys(root).has(removedKey), "A dependency must not revive a deleted card");
  assert.equal((await save(initial.revision, [{ key: removedKey, hidden: false }])).status, 400);
  assert.equal((await save(initial.revision, [{ key: removedKey, card: { category: "vfx" } }])).status, 400);
  const card = { title: { zh: "水墨", en: "Ink" }, category: "vfx", tags: ["animation"], image: "effect-covers/skills/ink-slash.webp" };
  const firstSave = await save(initial.revision, [{ key, card }]);
  assert.equal(firstSave.status, 200);
  const updated = await firstSave.json();
  assert.deepEqual((await get(catalogue)).cards[key], card);
  assert.notEqual(initial.revision, updated.revision);
  assert.equal((await save(initial.revision, [{ key, card: null }])).status, 409);
  for (const bad of [{ category: "unknown" }, { tags: ["unknown"] }, { title: { en: "Only English" } }, { image: "file:///etc/hosts" }])
    assert.equal((await save(updated.revision, [{ key, card: bad }])).status, 400);
  assert.deepEqual(readCuration(root).cards[key], card);
  assert.equal((await save(updated.revision, [{ key, hidden: true }], catalogue)).status, 405);
  assert.equal((await fetch(admin, { headers: { "X-Forwarded-For": "192.0.2.1" } })).status, 403);
  assert.equal((await save(updated.revision, [{ key, hidden: true }])).status, 200);
  assert.deepEqual((await get(catalogue)).cards, {});
  assert.deepEqual((await get(admin)).cards[key], card);
  assert.deepEqual(JSON.parse(plugin.load(file)), { hidden: [key], cards: {} });
  let emitted;
  plugin.generateBundle.call({ emitFile: asset => { emitted = asset; } });
  assert.deepEqual(JSON.parse(emitted.source), { hidden: [key], cards: {} });
  assert.deepEqual(readCuration(root).cards[key], card);

  function publish(changes, preview = false) {
    execFileSync(process.execPath, [cli], { cwd: root, stdio: "pipe", env: { ...process.env,
      GALLERY_CHANGES: typeof changes === "string" ? changes : JSON.stringify(changes),
      GALLERY_PREVIEW: String(preview) } });
  }
  const snapshot = readFileSync(file, "utf8");
  assert.throws(() => publish("-" + meadowKey), /must remain listed/);
  assert.throws(() => publish("+" + removedKey), "Publishing cannot restore a deleted entry");
  publish("+" + key, true);
  assert.equal(readFileSync(file, "utf8"), snapshot);
  publish("+" + key);
  assert.deepEqual(await get(catalogue), { hidden: [], cards: { [key]: card } });
  assert.throws(() => publish([{ key, expectedCard: null, card: { image: "https://images.example/ink.png" } }]));
  assert.deepEqual(readCuration(root).cards[key], card);
  const reset = [{ key, expectedCard: card, card: null }];
  publish(reset);
  publish(reset); // Retrying the same target is safe.
  assert.deepEqual(await get(catalogue), { hidden: [], cards: {} });
  console.log("Gallery curation: local editing, guest visibility, revisions, build filtering and publication passed.");
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  rmSync(root, { recursive: true, force: true });
}
