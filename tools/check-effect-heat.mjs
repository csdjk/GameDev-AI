import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createHeatApi } from "./effect-heat.mjs";

const root = mkdtempSync(join(tmpdir(), "gallery-heat-"));
const key = "skills:ink-slash", visitorId = randomUUID(), eventId = randomUUID();
const origin = "https://gallery.example";
const dbPath = join(root, "state", "heat.sqlite");
const services = [];
let time = Date.UTC(2026, 0, 1, 23, 59);
function json(file, value) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}
const curation = hidden => json("website/content/gallery-curation.json", { hidden });
async function serve() {
  const api = createHeatApi({ root, origins: [origin], base: "/GameDev-AI/", dbPath, now: () => time });
  const server = createServer((req, res) => api.handle(req, res, () => { res.writeHead(404); res.end(); }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/GameDev-AI/api/effect-heat";
  const stop = async () => {
    await new Promise(resolve => server.close(resolve));
    api.close();
  };
  services.push(stop);
  return {
    url, stats: async () => (await (await fetch(url)).json()).stats,
    copy: (payload, site = origin) => fetch(url + "/copy", { method: "POST",
      headers: { Origin: site, "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
  };
}
try {
  curation([]);
  json("website/public/unity-index.json", { scenes: [], programs: [] });
  json("website/urp/source-index.json", { items: [] });
  mkdirSync(join(root, "skills"));
  const a = await serve(), b = await serve();
  assert.deepEqual(await a.stats(), {});
  const payload = { key, visitorId, eventId };
  const preflight = await fetch(a.url + "/copy", { method: "OPTIONS", headers: { Origin: origin } });
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal(preflight.status, 204);
  assert.equal((await a.copy(payload, "https://elsewhere.example")).status, 403);
  assert.equal((await a.copy({ ...payload, key: "skills:unknown" })).status, 404);
  assert.equal((await a.copy({ key, visitorId: "invalid" })).status, 400);
  assert.equal((await a.copy({ key, visitorId, extra: "x".repeat(3000) })).status, 413);
  const results = await Promise.all(Array.from({ length: 16 }, async (_, i) => (await (i % 2 ? a : b).copy(payload)).json()));
  assert.equal(results.filter(result => result.counted).length, 1);
  for (const service of [a, b]) assert.deepEqual((await service.stats())[key], { week: 1, total: 1 });
  assert.deepEqual(await (await a.copy({ key, visitorId, eventId: randomUUID() })).json(),
    { counted: false, week: 1, total: 1 });
  assert.deepEqual(await (await b.copy({ key, visitorId: randomUUID() })).json(),
    { counted: true, week: 2, total: 2 });
  time += 2 * 60_000; // Immediately after midnight UTC.
  assert.equal((await (await a.copy(payload)).json()).counted, false);
  assert.deepEqual(await (await a.copy({ key, visitorId })).json(), { counted: true, week: 3, total: 3 });
  curation([key]);
  assert.equal((await b.copy({ key, visitorId: randomUUID() })).status, 404);
  assert.deepEqual(await a.stats(), {});
  curation([]);
  assert.deepEqual((await b.stats())[key], { week: 3, total: 3 });
  await Promise.all(services.splice(0).map(stop => stop()));
  const restarted = await serve();
  time = Date.UTC(2026, 0, 7, 23, 59);
  assert.deepEqual((await restarted.stats())[key], { week: 3, total: 3 });
  time += 60_000;
  assert.deepEqual((await restarted.stats())[key], { week: 1, total: 3 });
  time += 86_400_000;
  assert.deepEqual((await restarted.stats())[key], { week: 0, total: 3 });
  assert.deepEqual(await (await restarted.copy(payload)).json(), { counted: true, week: 1, total: 4 });
  // Permanent removals invalidate a running service immediately, even when
  // curation and the on-disk source package inventory have not changed.
  json("website/content/gallery-removals.json", { removed: [key] });
  assert.deepEqual(await restarted.stats(), {});
  assert.equal((await restarted.copy({ key, visitorId: randomUUID() })).status, 404);
  console.log("Effect heat: shared writes, concurrent retries, UTC rollover, 7-day window, restart, visibility, permanent removal and origin checks passed.");
} finally {
  await Promise.all(services.map(stop => stop()));
  rmSync(root, { recursive: true, force: true });
}
