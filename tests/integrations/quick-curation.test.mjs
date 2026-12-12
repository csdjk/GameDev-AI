import assert from "node:assert/strict";
import { test } from "node:test";
import { createQuickCurationClient, QuickCurationError } from "../../website/admin/quick-curation.ts";

const endpoint = "/GameDev-AI/__admin/curation";
const first = "skills:first", second = "skills:second", other = "skills:other";
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json" },
});
const errorReason = (reason, status) => error =>
  error instanceof QuickCurationError && error.reason === reason &&
  (status === undefined || error.status === status);
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

function ledger() {
  let version = 1;
  const state = { hidden: [], cards: { [other]: { title: { en: "Other", zh: "Other" } } } };
  const requests = [];
  const snapshot = () => ({ ...state, hidden: [...state.hidden], revision: "revision-" + version });
  async function fetch(url, init) {
    assert.equal(url, endpoint);
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "same-origin");
    assert.ok(init.signal instanceof AbortSignal);
    requests.push({ method: init.method ?? "GET", payload: init.body && JSON.parse(init.body) });
    if (!init.method) return json(snapshot());
    assert.equal(init.method, "POST");
    assert.equal(init.headers["Content-Type"], "application/json");
    const payload = JSON.parse(init.body);
    assert.deepEqual(Object.keys(payload).sort(), ["changes", "revision"]);
    assert.equal(payload.revision, snapshot().revision);
    assert.equal(payload.changes.length, 1);
    const change = payload.changes[0];
    assert.deepEqual(Object.keys(change).sort(), ["hidden", "key"]);
    const hidden = new Set(state.hidden);
    change.hidden ? hidden.add(change.key) : hidden.delete(change.key);
    state.hidden = [...hidden].sort();
    version++;
    return json(snapshot());
  }
  return { state, requests, snapshot, fetch };
}

test("single-card writes preserve all unrelated metadata and can restore the card", async t => {
  const server = ledger(), notices = [];
  t.mock.method(globalThis, "fetch", server.fetch);
  const originalCards = structuredClone(server.state.cards);
  const client = createQuickCurationClient(endpoint, state => notices.push(state));
  assert.deepEqual(await client.setHidden(first, true), { hidden: [first], revision: "revision-2" });
  assert.deepEqual(await client.setHidden(first, false), { hidden: [], revision: "revision-3" });
  assert.deepEqual(server.state.cards, originalCards);
  assert.deepEqual(server.requests.map(item => item.method), ["GET", "POST", "GET", "POST"]);
  assert.deepEqual(server.requests[1].payload.changes, [{ key: first, hidden: true }]);
  assert.deepEqual(server.requests[3].payload.changes, [{ key: first, hidden: false }]);
  assert.equal(notices.length, 4);
});

test("refresh and multiple card operations share one serial queue", async t => {
  const server = ledger();
  let release, active = 0, maximum = 0;
  const gate = new Promise(resolve => { release = resolve; });
  t.mock.method(globalThis, "fetch", async (...args) => {
    active++;
    maximum = Math.max(maximum, active);
    if (!server.requests.length) await gate;
    try { return await server.fetch(...args); }
    finally { active--; }
  });
  const client = createQuickCurationClient(endpoint);
  const a = client.setHidden(first, true), refresh = client.refresh(), b = client.setHidden(second, true);
  await nextTurn();
  assert.equal(active, 1);
  release();
  const results = await Promise.all([a, refresh, b]);
  assert.equal(maximum, 1);
  assert.deepEqual(results[1].hidden, [first]);
  assert.deepEqual(results[2].hidden, [first, second]);
  assert.deepEqual(server.requests.map(item => item.method), ["GET", "POST", "GET", "GET", "POST"]);
  assert.equal(server.requests.at(-1).payload.revision, "revision-2");
});

test("a 409 retries the same minimal intent using the returned revision and retains concurrent changes", async t => {
  const requests = [], notices = [];
  const cards = { [other]: { image: "https://example.test/card.png" } };
  let posts = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (!init.method) return json({ hidden: [], cards, revision: "r1" });
    requests.push(JSON.parse(init.body));
    if (++posts === 1) return json({ hidden: [other], cards, revision: "r2" }, 409);
    return json({ hidden: [other, first], cards, revision: "r3" });
  });
  const result = await createQuickCurationClient(endpoint, s => notices.push(s)).setHidden(first, true);
  assert.deepEqual(result, { hidden: [other, first], revision: "r3" });
  assert.deepEqual(requests, [
    { revision: "r1", changes: [{ key: first, hidden: true }] },
    { revision: "r2", changes: [{ key: first, hidden: true }] },
  ]);
  assert.deepEqual(notices.map(s => s.revision), ["r1", "r2", "r3"]);
});

test("repeated conflicts stop after three POST attempts", async t => {
  let posts = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (!init.method) return json({ hidden: [], revision: "r0" });
    const payload = JSON.parse(init.body);
    assert.equal(payload.revision, "r" + posts);
    posts++;
    return json({ hidden: [other], revision: "r" + posts }, 409);
  });
  await assert.rejects(createQuickCurationClient(endpoint).setHidden(first, true), errorReason("conflict", 409));
  assert.equal(posts, 3);
});

test("a failed save does not strand queued work; the next intent refreshes and succeeds", async t => {
  const server = ledger();
  let fail = true;
  t.mock.method(globalThis, "fetch", async (...args) => {
    if (args[1].method === "POST" && fail) {
      fail = false;
      return json({ error: "Could not save" }, 500);
    }
    return server.fetch(...args);
  });
  const client = createQuickCurationClient(endpoint);
  const a = client.setHidden(first, true), b = client.setHidden(second, true);
  await assert.rejects(a, errorReason("unavailable", 500));
  assert.deepEqual((await b).hidden, [second]);
  assert.deepEqual((await client.setHidden(second, false)).hidden, []);
  assert.deepEqual(server.state.hidden, []);
});

test("HTTP failures retain distinct reasons without publishing an error body as a snapshot", async t => {
  for (const [status, reason] of [[401, "forbidden"], [403, "forbidden"], [423, "locked"], [500, "unavailable"], [404, "unavailable"], [400, "invalid"], [415, "invalid"]]) {
    const notices = [];
    const mock = t.mock.method(globalThis, "fetch", async () => json({ error: "Failure" }, status));
    await assert.rejects(createQuickCurationClient(endpoint, s => notices.push(s)).refresh(), errorReason(reason, status));
    assert.deepEqual(notices, []);
    mock.mock.restore();
  }
});

test("non-JSON and malformed snapshots are rejected before observer notification", async t => {
  const malformed = [
    null, [], {}, { hidden: [], revision: "" }, { hidden: [], revision: " " },
    { hidden: [], revision: " r1" }, { hidden: "skills:first", revision: "r1" },
    { hidden: [null], revision: "r1" }, { hidden: [42], revision: "r1" },
    { hidden: [""], revision: "r1" }, { hidden: ["invalid-key"], revision: "r1" },
    { hidden: [first, first], revision: "r1" }, { hidden: [], revision: 4 },
  ];
  for (const value of malformed) {
    const notices = [];
    const mock = t.mock.method(globalThis, "fetch", async () => json(value));
    await assert.rejects(createQuickCurationClient(endpoint, s => notices.push(s)).refresh(), errorReason("invalid", 200));
    assert.deepEqual(notices, []);
    mock.mock.restore();
  }
  const notices = [];
  t.mock.method(globalThis, "fetch", async () => new Response("<html>not JSON</html>"));
  await assert.rejects(createQuickCurationClient(endpoint, s => notices.push(s)).refresh(), errorReason("invalid", 200));
  assert.deepEqual(notices, []);
});

test("a 200 response that did not apply the target state cannot report success", async t => {
  const notices = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => json({
    hidden: [], revision: init.method ? "r2" : "r1",
  }));
  await assert.rejects(createQuickCurationClient(endpoint, s => notices.push(s)).setHidden(first, true), errorReason("invalid", 200));
  assert.deepEqual(notices, [{ hidden: [], revision: "r1" }]);
});

test("malformed conflict responses do not trigger a write retry", async t => {
  let posts = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (!init.method) return json({ hidden: [], revision: "r1" });
    posts++;
    return json({ revision: "r2" }, 409);
  });
  await assert.rejects(createQuickCurationClient(endpoint).setHidden(first, true), errorReason("invalid", 409));
  assert.equal(posts, 1);
});

test("already satisfied intents do not write, including a concurrent writer satisfying the intent", async t => {
  let posts = 0, satisfied = false;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    if (!init.method) return json({ hidden: satisfied ? [first] : [], revision: "r1" });
    posts++;
    satisfied = true;
    return json({ hidden: [first], revision: "r2" }, 409);
  });
  const client = createQuickCurationClient(endpoint);
  assert.deepEqual((await client.setHidden(first, true)).hidden, [first]);
  assert.deepEqual((await client.setHidden(first, true)).hidden, [first]);
  assert.equal(posts, 1);
});

test("observer mutations cannot change the request revision or returned state", async t => {
  const server = ledger();
  t.mock.method(globalThis, "fetch", server.fetch);
  const client = createQuickCurationClient(endpoint, snapshot => {
    snapshot.hidden.push("skills:observer");
    snapshot.revision = "changed";
  });
  assert.deepEqual(await client.setHidden(first, true), { hidden: [first], revision: "revision-2" });
  assert.equal(server.requests[1].payload.revision, "revision-1");
  assert.deepEqual(server.state.hidden, [first]);
});

test("network errors are recoverable unavailable failures", async t => {
  const server = ledger();
  let offline = true;
  t.mock.method(globalThis, "fetch", async (...args) => {
    if (offline) { offline = false; throw new TypeError("Failed to fetch"); }
    return server.fetch(...args);
  });
  const client = createQuickCurationClient(endpoint);
  await assert.rejects(client.refresh(), errorReason("unavailable"));
  assert.deepEqual(await client.refresh(), { hidden: [], revision: "revision-1" });
});

test("request timeout aborts the fetch at ten seconds", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    signal = init.signal;
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }));
  });
  const pending = createQuickCurationClient(endpoint).refresh();
  const rejected = assert.rejects(pending, errorReason("unavailable"));
  await Promise.resolve();
  assert.ok(signal);
  t.mock.timers.tick(9_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  await rejected;
  assert.equal(signal.aborted, true);
});

test("invalid visibility intents never reach the network", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("Unexpected request"); });
  const client = createQuickCurationClient(endpoint);
  for (const [key, hidden] of [["invalid-key", true], [first, "yes"]])
    await assert.rejects(client.setHidden(key, hidden), errorReason("invalid"));
  assert.equal(fetch.mock.callCount(), 0);
});
