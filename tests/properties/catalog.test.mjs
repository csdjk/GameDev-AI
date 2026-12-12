import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { techniqueScore } from "../../website/catalog/search-names.ts";
import { applyCuration, curationPath, galleryCuration, writeCuration } from "../../tools/gallery-curation.mjs";
import { createHeatApi } from "../../tools/effect-heat.mjs";
import { property } from "./property.mjs";

// bad5543: canonical queries must identify the technique in a title, including when the
// same acronym also occurs inside an unrelated title. The case/width/separators are input.
const spellings = {
  HBAO: ["地平线环境遮蔽", "Horizon-Based Ambient Occlusion"],
  SSAO: ["屏幕空间环境光遮蔽", "Screen-Space Ambient Occlusion"],
  SSR: ["屏幕空间反射", "Screen-Space Reflections"],
  SSPR: ["屏幕空间平面反射", "Screen-Space Planar Reflections"],
  LUT: ["三维 LUT", "三维查找表调色", "3D Color Lookup Table"],
  FXAA: ["快速近似抗锯齿", "Fast Approximate Anti-Aliasing"],
  MSAA: ["多重采样抗锯齿", "Multisample Antialiasing"],
  SMAA: ["亚像素形态抗锯齿", "Subpixel Morphological Antialiasing"],
  TAA: ["时域抗锯齿", "Temporal AA"],
  OIT: ["顺序无关透明度", "Order Independent Transparency"],
};
property("Chinese, full English and acronym queries select the same technique", rng => {
  const acronym = rng.pick(Object.keys(spellings));
  let query = rng.pick([acronym, ...spellings[acronym]]);
  query = (rng.bool() ? query.toUpperCase() : query.toLowerCase()).replace(/[\s-]/g, rng.pick(["", " ", "\u3000", "\u2011"]));
  if (rng.bool()) query = query.replace(/[a-zA-Z0-9]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0xfee0));
  return { acronym, query };
}, ({ acronym, query }) => {
  for (const key of Object.keys(spellings)) {
    assert.equal(techniqueScore("Studio " + key + " Preview", query), key === acronym ? 100 : 0);
    assert.equal(techniqueScore("prefix" + key + "suffix", query), 0);
  }
}, { examples: Object.entries(spellings).flatMap(([acronym, names]) => names.map(query => ({ acronym, query }))) });

const keys = ["skills:ink-slash", "skills:test-lab", "skills:rain-lab"];
const allowed = new Set(keys);
const freshState = () => ({ hidden: [], cards: {} });
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "gamedev-catalog-test-"));
  function json(path, data) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(data));
  }
  json(curationPath, { hidden: [] }); // Existing galleries may predate editable cards.
  json("website/public/unity-index.json", { scenes: [], programs: [] });
  json("website/urp/source-index.json", { items: [] });
  for (const key of keys.slice(1)) json("skills/" + key.split(":")[1] + "/entry.json", {});
  return root;
}

property("Hide, edit, reset and relist preserve exactly the intended public cards", rng =>
  Array.from({ length: rng.int(4, 24) }, () => {
    const key = rng.pick(keys), operation = rng.pick(["edit", "hide", "show", "reset"]);
    const n = rng.int(0, 40);
    return operation === "edit" ? { key, card: { title: { zh: "效果 " + n, en: "Effect " + n } } } :
      operation === "reset" ? { key, card: null } : { key, hidden: operation === "hide" };
  }), changes => {
    const root = fixture();
    try {
      const plugin = galleryCuration("/GameDev-AI/", root);
      const hidden = new Set(), cards = new Map();
      let state = freshState();
      for (const change of changes) {
        const prior = structuredClone(state);
        const updated = applyCuration(state, [change], allowed);
        assert.deepEqual(state, prior, "preparation must not mutate the current state");
        assert.deepEqual(applyCuration(updated, [change], allowed), updated, "retries must be idempotent");
        if ("hidden" in change) {
          if (change.hidden) hidden.add(change.key);
          else hidden.delete(change.key);
        } else if (change.card) cards.set(change.key, change.card);
        else cards.delete(change.key);
        assert.deepEqual(updated, { hidden: [...hidden].sort(), cards: Object.fromEntries(cards) });
        writeCuration(root, updated);
        const expected = Object.fromEntries([...cards].filter(([key]) => !hidden.has(key)));
        const publicState = JSON.parse(plugin.load(join(root, curationPath)));
        assert.deepEqual(publicState.cards, expected);
        state = updated;
      }
      const key = keys[0];
      const old = { title: { en: "Stale", zh: "旧版" } };
      const card = { title: { en: "Fresh", zh: "新版" } };
      const changed = applyCuration(state, [{ key, card }], allowed);
      const conflict = [{ key, expectedCard: old, card: null }];
      assert.throws(() => applyCuration(changed, conflict, allowed), /changed since/);
      assert.deepEqual(changed.cards[key], card);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, { runs: 18 });

const dayMs = 86_400_000;
const event = (key, visitor, id) => ({ key, visitor, id });
property("Copy retries, visitor deduplication and the rolling seven-day count agree with a ledger", rng => {
  const operations = [];
  const length = rng.int(12, 20);
  for (let i = 0; i < length; i++) {
    operations.push({ advance: rng.pick([0, 0, 1, 2, 6, 7]), ...event(rng.pick(keys), rng.int(0, 2), rng.int(0, 2)) });
    if (rng.bool()) operations.push({ ...operations.at(-1), advance: 0 });
  }
  return operations;
}, async operations => {
  const root = fixture();
  let day = 20000;
  const api = createHeatApi({ root, dbPath: join(root, "heat.sqlite"), origins: ["https://example.test"], now: () => day * dayMs });
  const server = createServer((req, res) => api.handle(req, res, () => { res.writeHead(404); res.end(); }));
  try {
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
    const url = "http://127.0.0.1:" + server.address().port + "/api/effect-heat";
    const ledger = [], acceptedEvents = [];
    function stats(key) {
      const counted = ledger.filter(row => row.key === key);
      return { week: counted.filter(row => day - row.day < 7).length, total: counted.length };
    }
    for (const op of operations) {
      day += op.advance;
      const sameVisitor = row => row.key === op.key && row.visitor === op.visitor;
      const retry = acceptedEvents.some(row => sameVisitor(row) && row.id === op.id && day - row.day < 7);
      const counted = !retry && !ledger.some(row => sameVisitor(row) && row.day === day);
      if (!retry) acceptedEvents.push({ ...op, day });
      if (counted) ledger.push({ ...op, day });
      const payload = { key: op.key, visitorId: "property-visitor-" + op.visitor, eventId: "property-copy-id-" + op.id };
      const response = await fetch(url + "/copy", { method: "POST", headers: {
        Origin: "https://example.test", "Content-Type": "application/json",
      }, body: JSON.stringify(payload) });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { counted, ...stats(op.key) });
      const totals = Object.fromEntries(keys.filter(key => stats(key).total).map(key => [key, stats(key)]));
      assert.deepEqual((await (await fetch(url)).json()).stats, totals);
    }
  } finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    api.close();
    rmSync(root, { recursive: true, force: true });
  }
}, { runs: 8 });
