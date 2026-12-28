// Invariant assertions fail on regression. Counterexample probes are observations: a repair is a valid result.
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer as httpServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createServer as viteServer } from "vite";
import {
  applyCuration,
  curationPath,
  galleryCuration,
  knownGalleryKeys,
  readCuration,
  readRemovals,
  writeCuration,
} from "../../tools/gallery-curation.mjs";
import { createHeatApi } from "../../tools/effect-heat.mjs";

const keys = ["skills:ink-slash", "skills:example"];
const allowed = new Set(keys);
const cards = [
  null,
  ...["A", "B", "C"].map((s) => ({ title: { zh: s, en: s } })),
];
const none = Symbol("keep");
function transitions(key) {
  const result = [];
  for (const hidden of [none, false, true]) {
    for (const card of [none, ...cards]) {
      if (hidden === none && card === none) continue;
      for (const expected of card === none ? [none] : [none, ...cards]) {
        result.push({
          key,
          ...(hidden === none ? {} : { hidden }),
          ...(card === none ? {} : { card }),
          ...(expected === none ? {} : { expectedCard: expected }),
        });
      }
    }
  }
  return result;
}
function canonical(bits, values) {
  return {
    hidden: keys.filter((_, i) => bits & (1 << i)).sort(),
    cards: Object.fromEntries(
      keys.flatMap((k, i) => (values[i] ? [[k, values[i]]] : [])),
    ),
  };
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function checkCuration(dir) {
  const edits = keys.map(transitions),
    unguarded = edits.map((ls) => ls.filter((x) => !("expectedCard" in x)));
  let states = 0,
    guarded = 0,
    pairs = 0,
    accepted = 0;
  for (let bits = 0; bits < 4; bits++)
    for (const a of cards)
      for (const b of cards) {
        const before = canonical(bits, [a, b]),
          original = structuredClone(before);
        writeCuration(dir, before);
        const projected = JSON.parse(
          galleryCuration("/", dir).load(join(dir, curationPath)),
        );
        assert.deepEqual(
          projected.cards,
          Object.fromEntries(
            Object.entries(before.cards).filter(
              ([k]) => !before.hidden.includes(k),
            ),
          ),
        );
        states++;
        for (let index = 0; index < 2; index++)
          for (const edit of edits[index]) {
            guarded++;
            const old = [a, b][index];
            if (
              "expectedCard" in edit &&
              !equal(old, edit.expectedCard) &&
              !equal(old, edit.card)
            ) {
              assert.throws(
                () => applyCuration(before, [edit], allowed),
                /Card changed/,
              );
            } else {
              accepted++;
              const next = applyCuration(before, [edit], allowed);
              const nextBits =
                edit.hidden === undefined
                  ? bits
                  : edit.hidden
                    ? bits | (1 << index)
                    : bits & ~(1 << index);
              const nextCards = [a, b];
              if ("card" in edit) nextCards[index] = edit.card;
              assert.deepEqual(next, canonical(nextBits, nextCards));
              assert.deepEqual(applyCuration(next, [edit], allowed), next);
            }
          }
        for (const x of unguarded[0])
          for (const y of unguarded[1]) {
            assert.deepEqual(
              applyCuration(before, [x, y], allowed),
              applyCuration(before, [y, x], allowed),
            );
            pairs++;
          }
        assert.deepEqual(before, original);
      }
  console.log("Curation bounded enumeration", {
    states,
    guarded,
    accepted,
    rejected: guarded - accepted,
    pairs,
  });
}
function jsonFixture(root, path, value) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}
async function listen(handler) {
  const server = httpServer(handler);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    url: "http://127.0.0.1:" + server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
async function checkOperationalBoundaries(root) {
  let day = 20000;
  writeCuration(root, { hidden: [], cards: {} });
  const heat = createHeatApi({
    root,
    dbPath: join(root, "heat.sqlite"),
    dev: true,
    now: () => day * 86400000,
  });
  let curation;
  galleryCuration("/", root).configureServer({
    middlewares: {
      use(fn) {
        curation = fn;
      },
    },
  });
  const server = await listen((req, res) =>
    heat.handle(req, res, () =>
      curation(req, res, () => {
        res.writeHead(404);
        res.end();
      }),
    ),
  );
  const post = (path, payload) =>
    fetch(server.url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: server.url },
      body: JSON.stringify(payload),
    });
  try {
    const copy = async (visitor, event) => {
      const response = await post("/api/effect-heat/copy", {
        key: keys[0],
        visitorId: "visitor-identifier-" + visitor,
        eventId: "event-identifier-" + event,
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const first = await copy("one", "one");
    const repeat = await copy("one", "one");
    assert.deepEqual(
      [first, repeat],
      [
        { counted: true, week: 1, total: 1 },
        { counted: false, week: 1, total: 1 },
      ],
    );
    day += 7;
    assert.deepEqual(await copy("two", "two"), {
      counted: true,
      week: 1,
      total: 2,
    });
    day -= 7;
    const rewind = await copy("one", "one");
    console.log(
      "Clock reversal (20000, 20007, 20000):",
      rewind.counted ? "witness reproduced" : "no longer reproduced; review",
      rewind,
    );

    const url = "/__admin/curation";
    const initial = await (await fetch(server.url + url)).json();
    const change = {
      revision: initial.revision,
      changes: [{ key: keys[0], hidden: true }],
    };
    const lock = join(root, "Temp/gallery-curation.lock");
    mkdirSync(dirname(lock), { recursive: true });
    writeFileSync(lock, "0"); // Exact persistent state of an interrupted writer; no live process is killed.
    const responses = [];
    for (let i = 0; i < 3; i++)
      responses.push((await post(url, change)).status);
    const stalled =
      responses.every((code) => code === 423) &&
      !readCuration(root).hidden.length;
    console.log(
      "Interrupted editor:",
      stalled ? "witness reproduced" : "no longer reproduced; review",
      responses,
    );
    rmSync(lock, { force: true });
    if (stalled) {
      assert.equal((await post(url, change)).status, 200);
      assert.deepEqual(readCuration(root).hidden, [keys[0]]);
    }
  } finally {
    await server.close();
    heat.close();
  }
}
async function checkLocalEditorGate(root) {
  let handler;
  // Missing curation data makes accepted GETs stop before repository lookup.
  // Accepted POSTs stop at Content-Type validation before body parsing or writing.
  galleryCuration("/", join(root, "no-curation-file")).configureServer({
    middlewares: {
      use(fn) {
        handler = fn;
      },
    },
  });
  let checked = 0,
    accepted = 0;
  const remoteCases = [
    ["127.0.0.1", true],
    ["::1", true],
    ["::ffff:127.0.0.1", true],
    ["127.0.0.2", false],
    ["192.0.2.1", false],
  ];
  const hostCases = [
    ["localhost", true],
    ["LOCALHOST:5173", true],
    ["127.0.0.1:5173", true],
    ["[::1]:5173", true],
    ["localhost.", false],
    ["example.com", false],
    ["localhost:bad", false],
    [undefined, false],
  ];
  for (const [remoteAddress, localPeer] of remoteCases)
    for (const [host, localHost] of hostCases) {
      for (const encrypted of [false, true])
        for (const method of ["GET", "POST", "PATCH"]) {
          const sameOrigin = (encrypted ? "https://" : "http://") + host;
          for (const origin of [
            undefined,
            "",
            sameOrigin,
            "http://example.com",
          ]) {
            for (const site of [
              undefined,
              "same-origin",
              "same-site",
              "cross-site",
            ]) {
              for (const forward of [
                undefined,
                "forwarded",
                "x-forwarded-for",
                "x-forwarded-host",
              ]) {
                const headers = {};
                if (host !== undefined) headers.host = host;
                if (origin !== undefined) headers.origin = origin;
                if (site !== undefined) headers["sec-fetch-site"] = site;
                if (forward) headers[forward] = "";
                const allowed =
                  localPeer &&
                  localHost &&
                  !forward &&
                  site !== "cross-site" &&
                  (method === "POST"
                    ? origin === sameOrigin
                    : !origin || origin === sameOrigin);
                let status;
                await handler(
                  {
                    url: "/__admin/curation",
                    method,
                    headers,
                    socket: { remoteAddress, encrypted },
                  },
                  {
                    writeHead(code) {
                      status = code;
                    },
                    end() {},
                  },
                  () => {
                    status = "next";
                  },
                );
                const expected = allowed
                  ? { GET: 500, POST: 415, PATCH: 405 }[method]
                  : 403;
                assert.equal(
                  status,
                  expected,
                  JSON.stringify({
                    remoteAddress,
                    host,
                    encrypted,
                    method,
                    origin,
                    site,
                    forward,
                  }),
                );
                checked++;
                if (allowed) accepted++;
              }
            }
          }
        }
    }
  console.log("Local editor gate bounded matrix", {
    checked,
    accepted,
    rejected: checked - accepted,
  });
}
async function within(promise, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Timeout while replaying " + label)),
          12000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function checkMidnight(client, root) {
  const dayEnd = Date.UTC(2026, 11, 9, 0, 0, 0);
  let ms = dayEnd - 100,
    posts = 0;
  let firstCommitted, deliver, consumed, thirdRead;
  const commit = new Promise((resolve) => {
    firstCommitted = resolve;
  });
  const gate = new Promise((resolve) => {
    deliver = resolve;
  });
  const read = new Promise((resolve) => {
    consumed = resolve;
  });
  const third = new Promise((resolve) => {
    thirdRead = resolve;
  });
  const nativeFetch = globalThis.fetch,
    NativeDate = Date;
  const config = new Map(
    ["Date", "fetch", "localStorage"].map((k) => [
      k,
      Object.getOwnPropertyDescriptor(globalThis, k),
    ]),
  );
  const values = new Map([
    ["gamedev-ai:effect-heat:visitor", "00000000000000000000000000000001"],
  ]);
  const key = keys[0];
  writeCuration(root, { hidden: [], cards: {} });
  const heat = createHeatApi({
    root,
    dbPath: join(root, "midnight.sqlite"),
    dev: true,
    now: () => ms,
  });
  const server = await listen((req, res) =>
    heat.handle(req, res, () => {
      res.writeHead(404);
      res.end();
    }),
  );
  const stats = async () =>
    (await (await nativeFetch(server.url + "/api/effect-heat")).json()).stats[
      key
    ];
  try {
    globalThis.Date = class extends NativeDate {
      constructor(...args) {
        super(...(args.length ? args : [ms]));
      }
    };
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k) => values.get(k) ?? null,
        setItem: (k, v) => values.set(k, v),
      },
    });
    globalThis.fetch = async (path, options) => {
      const sequence = ++posts;
      // Absolute HTTP and Origin are normally resolved by the browser. The real server commits before we release the acknowledgement.
      const res = await nativeFetch(new URL(path, server.url), {
        ...options,
        headers: { ...options.headers, Origin: server.url },
      });
      assert.equal(res.status, 200);
      if (sequence === 1) {
        firstCommitted();
        await gate;
      }
      return {
        ok: res.ok,
        async json() {
          const value = await res.json();
          if (sequence === 1) consumed();
          if (sequence === 2) thirdRead();
          return value;
        },
      };
    };
    client.recordEffectCopy(key);
    await within(commit, "first heat commit");
    ms = dayEnd + 100;
    client.recordEffectCopy(key);
    await new Promise((resolve) => setImmediate(resolve));
    deliver();
    await within(read, "first acknowledgement");
    await new Promise((resolve) => setImmediate(resolve));
    if (posts >= 2) await within(third, "second UTC day acknowledgement");
    const afterTwo = await stats();
    const missing = afterTwo.week === 1 && afterTwo.total === 1;
    console.log(
      "Monotone UTC midnight:",
      missing ? "witness reproduced" : "no longer reproduced; review",
      afterTwo,
    );
    if (missing) {
      client.recordEffectCopy(key);
      await within(third, "third notification");
      await new Promise((resolve) => setImmediate(resolve));
      const afterThird = await stats();
      assert.deepEqual(afterThird, { week: 2, total: 2 });
      console.log("Third notification after acknowledgement", afterThird);
    }
  } finally {
    deliver();
    for (const [k, d] of config) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
    await server.close();
    heat.close();
  }
}

async function checkPublicSnapshot(root) {
  // SSR exercises the same transformed catalog modules. Its language initializer needs the URL.
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", {
    value: new URL("http://localhost/?lang=en"),
    configurable: true,
  });
  const vite = await viteServer({
    root: "website",
    configFile: false,
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    await checkMidnight(await vite.ssrLoadModule("/catalog/heat.ts"), root);
    const { termScore, terms, entries, packageEntries } = await vite.ssrLoadModule("/catalog/data.ts");
    const { listed, visibleKey } = await vite.ssrLoadModule("/catalog/visibility.ts");
    const merged = JSON.parse(readFileSync("website/content/gallery-compositions.json", "utf8"));
    const known = knownGalleryKeys("."),
      state = readCuration("."),
      removed = new Set(readRemovals(".")),
      hidden = new Set([...state.hidden, ...removed]);
    const aliases = JSON.parse(
      readFileSync("website/content/gallery-duplicates.json", "utf8"),
    );
    let publicItems = 0,
      redirects = 0,
      retired = 0;
    for (const k of state.hidden)
      assert.ok(known.has(k), k + " is an unknown hidden key");
    for (const k of removed)
      assert.ok(!known.has(k), k + " is permanently removed but still editable");
    for (const [from, to] of Object.entries(aliases)) {
      assert.ok((known.has(from) || removed.has(from)) && known.has(to), from + " → " + to);
      assert.ok(!hidden.has(to) && !(to in aliases), from + " must directly reach a live representative");
    }
    assert.ok(entries.every(entry => !removed.has("skills:" + entry.slug)),
      "A shared source package must not revive its removed card");
    assert.ok(entries.every(entry => packageEntries.some(source => source.slug === entry.slug)),
      "Every active Skill requires source package metadata");
    for (const k of new Set([...known, ...removed])) {
      const result = visibleKey(k);
      if (Object.hasOwn(merged, k)) {
        assert.ok(known.has(k) && !hidden.has(k) && !listed(...k.split(":")));
        assert.ok(merged[k].length && merged[k].every(target => known.has(target) && !Object.hasOwn(merged, target)));
        assert.equal(result, merged[k].find(target => !hidden.has(target)));
        redirects++;
      } else if (!hidden.has(k)) {
        assert.ok(listed(...k.split(":")));
        assert.equal(result, k);
        publicItems++;
      } else if (result) {
        assert.notEqual(result, k, "A removed or unlisted URL must not resolve to itself");
        assert.ok(known.has(result) && !hidden.has(result));
        assert.equal(visibleKey(result), result);
        redirects++;
      } else retired++;
    }
    console.log("Current catalog exhaustive reachability", {
      keys: known.size,
      removed: removed.size,
      publicItems,
      redirects,
      retired,
    });
    for (const [query, slug] of [
      ["ink", "attack-combo"],
      ["ink", "mass-spring-system"],
      ["rain", "film-grain"],
    ]) {
      const term = terms.find((t) => t.slug === slug);
      if (!term) {
        console.log("Whole-word case no longer in the catalog; review", slug);
        continue;
      }
      const allText = [
        term.slug,
        term.title.en,
        term.title.zh,
        term.summary.en,
        term.summary.zh,
        ...term.aliases.en,
        ...term.aliases.zh,
      ].join(" ");
      const weight = termScore(term, query);
      const embeddedOnly = !new RegExp("\\b" + query + "\\b", "i").test(
        allText,
      );
      console.log(
        "Whole-word search:",
        embeddedOnly && weight > 0
          ? "witness reproduced"
          : "no longer reproduced; review",
        { query, term: slug, weight },
      );
    }
  } finally {
    try {
      await vite.close();
    } finally {
      if (previous) Object.defineProperty(globalThis, "location", previous);
      else delete globalThis.location;
    }
  }
}
const root = mkdtempSync(join(tmpdir(), "gamedev-catalog-invariants-"));
try {
  jsonFixture(root, curationPath, { hidden: [], cards: {} });
  jsonFixture(root, "website/public/unity-index.json", {
    scenes: [],
    programs: [],
  });
  jsonFixture(root, "website/urp/source-index.json", { items: [] });
  jsonFixture(root, "skills/example/entry.json", {});
  checkCuration(root);
  await checkOperationalBoundaries(root);
  await checkLocalEditorGate(root);
  await checkPublicSnapshot(root);
} finally {
  rmSync(root, { recursive: true, force: true });
}
