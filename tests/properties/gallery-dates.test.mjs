import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { galleryDates } from "../../tools/gallery-dates.mjs";

test("gallery chronology follows per-case history, including uncommitted imports and linked presets", t => {
  const root = mkdtempSync(join(tmpdir(), "gallery-dates-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const save = (file, value) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(value) + "\n");
  };
  const git = (...args) => execFileSync("git", args, { cwd: root });
  const first = 1700000000;
  function commit(offset) {
    git("add", ".");
    const date = new Date((first + offset) * 1000).toISOString();
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com",
      "-c", "commit.gpgsign=false", "commit", "-m", "fixture"], {
      cwd: root, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    });
  }

  git("init", "-q");
  git("config", "core.autocrlf", "false");
  const media = "website/content/preview-media.json";
  const registry = { "skills:one": {}, "urp:two": {}, "urp:other": {}, "unity:three": {} };
  save(media, registry);
  save("website/content/gallery-compositions.json", { "urp:two": ["skills:one"] });
  save("docs/rendering/dependencies.json", { rows: [
    { key: "unity:three", programs: ["shader"], refs: [] },
  ] });
  save("skills/one/entry.json", { title: "Entry" });
  save("skills/one/src/index.ts", "initial");
  const urp = "website/urp/source-index.json";
  save(urp, { items: [{ id: "two", variant: 0 }, { id: "other" }] });
  save("website/public/unity-index.json", { scenes: [{ id: "three" }], programs: [] });
  commit(0);
  const initial = galleryDates(root);
  for (const row of Object.values(initial)) assert.deepEqual(row, { imported: first, updated: first });
  save("website/content/gallery-dates.json", initial);
  commit(10);

  save("skills/one/entry.json", { title: "Renamed" });
  save("website/content/preview-defaults.json", { defaults: { "skills:one": [["studio.grid", "17"]] } });
  save(media, { ...registry, "skills:one": { card: "new cover" } });
  commit(20);
  utimesSync(join(root, "skills/one/src/index.ts"), first + 25, first + 25);
  assert.deepEqual(galleryDates(root), initial);

  save(urp, { items: [{ id: "two", variant: 1 }, { id: "other" }] });
  commit(30);
  save("website/unity/shaders/programs/shader.unityshader", "new shader");
  commit(40);
  save(media, { ...registry, "skills:four": {} });
  save("skills/four/entry.json", {});
  const latest = galleryDates(root);
  assert.deepEqual(latest["skills:one"], { imported: first, updated: first + 30 });
  assert.deepEqual(latest["urp:two"], latest["skills:one"]);
  assert.deepEqual(latest["urp:other"], initial["urp:other"]);
  assert.deepEqual(latest["unity:three"], { imported: first, updated: first + 40 });
  assert.ok(latest["skills:four"].imported > first + 40);
  assert.deepEqual(galleryDates(root), latest);

  const portable = join(root, "portable");
  save("portable/" + media, { ...registry, "skills:four": {} });
  save("portable/website/content/gallery-dates.json", latest);
  assert.deepEqual(galleryDates(portable), latest);
});
