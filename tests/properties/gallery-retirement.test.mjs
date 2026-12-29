import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { retiredPage, retiredURL } from "../../tools/gallery-retirement.mjs";
import { property } from "./property.mjs";

property("Retired preview redirects preserve shared state without reviving old effect parameters", rng => ({
  lang: rng.pick(["zh", "en"]),
  q: rng.pick(["water", "材质 & 光", "</script><script>bad()</script>", "a+b # c"]),
  tags: Array.from({ length: rng.int(1, 4) }, () => rng.pick(["material", "水", "a&b"])),
  contrast: String(rng.int(1, 20) / 10),
  fallback: rng.bool(),
}), ({ lang, q, tags, contrast, fallback }) => {
  const source = new URL("https://example.test/GameDev-AI/noise-dissolve/");
  const common = { lang, q, category: "material", skill: "1", kind: "shader",
    group: "Examples/Water", shown: "72", sort: "updated", dir: "asc", "studio.contrast": contrast };
  for (const [key, value] of Object.entries(common)) source.searchParams.set(key, value);
  for (const tag of tags) source.searchParams.append("tag", tag);
  for (const key of ["lesson", "paused", "time", "strength", "case", "collection"]) {
    source.searchParams.set(key, "old-effect");
  }
  source.hash = "catalog";
  const target = "/GameDev-AI/" + (fallback ? "?unlisted=1" : "effects/?collection=unity&case=" + "a".repeat(32));
  const result = retiredURL(target, source.href);
  const url = new URL(result, source);
  const expected = new URL(target, source);
  assert.equal(url.origin, source.origin);
  assert.equal(url.pathname, expected.pathname);
  for (const [key, value] of expected.searchParams) assert.equal(url.searchParams.get(key), value);
  for (const [key, value] of Object.entries(common)) assert.equal(url.searchParams.get(key), value);
  assert.deepEqual(url.searchParams.getAll("tag"), tags);
  assert.equal(url.hash, source.hash);
  for (const key of ["lesson", "paused", "time", "strength"]) assert.equal(url.searchParams.has(key), false);
  if (fallback) {
    assert.equal(url.searchParams.has("case"), false);
    assert.equal(url.searchParams.has("collection"), false);
  }
  const html = retiredPage(target, source.origin);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<noscript><meta http-equiv="refresh"/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  let navigated;
  runInNewContext(scripts[0][1], { URL, location: { href: source.href, replace: value => { navigated = value; } } });
  assert.equal(navigated, result, "production HTML and dev redirects must preserve the same state");
});
