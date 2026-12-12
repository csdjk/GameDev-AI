import { runInNewContext } from "node:vm";
import { pageStartHead } from "../../tools/page-start.js";
import assert from "node:assert/strict";
import test from "node:test";
import { localeOptions, normalizeLocale, resolveLocale, sourceLanguage, htmlLanguage } from "../../website/locales/config.ts";
import { createTranslator, interpolate, translateMarkdown } from "../../website/locales/translation.ts";
import { property } from "./property.mjs";

const locales = localeOptions.map(option => option.id);
property("Every supported language survives normalized regional links and respects explicit preference", rng => ({
  primary: rng.pick(locales), saved: rng.pick(locales), browser: rng.pick(locales),
  upper: rng.bool(), underscore: rng.bool(), padding: rng.pick(["", " ", "\t"]),
}), ({ primary, saved, browser, upper, underscore, padding }) => {
  const variant = padding + (upper ? primary.toUpperCase() : primary).replaceAll("-", underscore ? "_" : "-") + padding;
  assert.equal(normalizeLocale(variant), primary);
  assert.equal(resolveLocale(variant, saved, [browser]), primary);
  assert.equal(resolveLocale("unsupported", saved, [browser]), saved);
  assert.equal(resolveLocale(null, "unsupported", ["xx-YY", browser]), browser);
  assert.equal(resolveLocale(null, null, ["xx-YY"]), "en");
  assert.equal(sourceLanguage(primary), primary === "zh" ? "zh" : "en");
  assert.equal(htmlLanguage(primary), primary === "zh" ? "zh-CN" : primary);
}, { examples: [
  { primary:"pt-BR", saved:"zh", browser:"ja", upper:true, underscore:true, padding:" " },
  { primary:"fi", saved:"en", browser:"sv", upper:true, underscore:false, padding:"" },
] });

test("Common browser regions and unsupported data resolve to a shipped language", () => {
  for (const [input, expected] of Object.entries({
    "zh-Hans-CN":"zh", "ja-JP":"ja", "ko-KR":"ko", "en-US":"en", "fr-CA":"fr",
    "de-AT":"de", "es-MX":"es", "pt":"pt-BR", "pt-PT":"pt-BR",
    "pl-PL":"pl", "ru-RU":"ru", "sv-SE":"sv", "fi-FI":"fi",
  })) assert.equal(normalizeLocale(input), expected);
  for (const input of [null, undefined, {}, 1, "", "unknown", "ar", "zhang", "__proto__"])
    assert.equal(normalizeLocale(input), undefined);
});

property("Translation reorders presentation without changing placeholder data", rng => ({
  name: rng.pick(["Quinn", "_BaseColor", "A$&B", "{count}", "日本語", "a.*[b]", "line\nbreak"]),
  count: rng.int(-10000, 10000),
  url: "https://example.test/?value=" + rng.int(0, 1000) + "&shader=_BaseMap",
}), ({ name, count, url }) => {
  const t = createTranslator({
    "Preview {name} / count {count} / source {url}": "Quelle {url} · {name} · Anzahl {count}",
  });
  const template = "Preview {name} / count {count} / source {url}";
  const values = { name, count, url };
  assert.equal(interpolate(t(template), values), "Quelle " + url + " · " + name + " · Anzahl " + count);
  assert.equal(t(interpolate(template, values)), "Quelle " + url + " · " + name + " · Anzahl " + count);
  assert.equal(interpolate("{missing} {{raw}} {name}", values), "{missing} {{raw}} " + name);
});

test("Untranslated identifiers and inherited object keys remain literal text", () => {
  const t = createTranslator({ "Surface normal": "法線", "Broken": "", "Ignored": null });
  for (const key of ["_BaseColor", "toString", "constructor", "__proto__", "Broken", "Ignored"])
    assert.equal(t(key), key);
  assert.equal(t("\tSurface normal\r\n"), "\t法線\r\n");
  assert.equal(interpolate("{constructor} {toString}", {}), "{constructor} {toString}");
});

test("Repeated placeholders require matching source values", () => {
  const t = createTranslator({ "Moved {name} to {name}.": "{name} wurde verschoben." });
  assert.equal(t("Moved Quinn to Quinn."), "Quinn wurde verschoben.");
  assert.equal(t("Moved Quinn to Sphere."), "Moved Quinn to Sphere.");
});

property("Markdown fences preserve code bytes across line endings, fence lengths and unclosed blocks", rng => ({
  newline: rng.pick(["\n", "\r\n", "\r"]),
  marker: rng.pick(["\u0060", "~"]),
  length: rng.int(4, 7),
  closed: rng.bool(),
  code: rng.pick([
    'Surface normal',
    '# Surface normal\nconst code = "{name}";\nconsole.log("$&");',
    '\u0060\u0060\u0060javascript\nconst backtick = "\u0060\u0060\u0060";\n~~~\nSurface normal',
    'float3 n = normalize(input.normalWS);\n// Surface normal',
  ]),
}), ({ newline, marker, length, closed, code }) => {
  const fence = marker.repeat(length);
  const content = code.replaceAll("\n", newline);
  const protectedBlock = fence + "csharp" + newline + content + newline + (closed ? fence + newline : "");
  const source = "# Surface normal" + newline + newline + protectedBlock + (closed ? newline + "- Surface normal" : "");
  const expected = "# 法線" + newline + newline + protectedBlock + (closed ? newline + "- 法線" : "");
  assert.equal(translateMarkdown(source, createTranslator({"Surface normal":"法線"})), expected);
}, { examples: [
  { newline:"\r\n", marker:"\u0060", length:4, closed:true, code:"\u0060\u0060\u0060\nSurface normal\n\u0060\u0060\u0060" },
  { newline:"\n", marker:"~", length:3, closed:false, code:"Surface normal" },
] });

property("The inline first-paint bootstrap and hydrated locale resolver agree", rng => ({
  query: rng.pick([...locales, "fr-CA", "PT_br", "unsupported", ""]),
  saved: rng.pick([...locales, "ja-JP", "invalid", ""]),
  browser: rng.shuffle(["ar", "de-AT", "ja-JP", "en-US"]),
  blocked: rng.bool(),
}), ({ query, saved, browser, blocked }) => {
  const element = { lang:"", dataset:{} }, writes = [];
  runInNewContext(pageStartHead().match(/<script>([\s\S]*?)<\/script>/)[1], {
    URLSearchParams, location:{search:"?lang=" + encodeURIComponent(query)}, navigator:{languages:browser},
    localStorage:{
      getItem(key) { if (blocked) throw Error("Storage disabled"); return key === "language" ? saved : null; },
      setItem(key,value) { if (blocked) throw Error("Storage disabled"); writes.push([key,value]); },
    },
    document:{documentElement:element}, matchMedia:() => ({matches:false}),
  });
  const expected = resolveLocale(query, blocked ? null : saved, browser);
  assert.equal(element.dataset.locale, expected);
  assert.equal(element.lang, htmlLanguage(expected));
  assert.deepEqual(writes, !blocked && normalizeLocale(query) ? [["language",expected]] : []);
});

property("Specific dynamic status templates take precedence independently of dictionary order", rng => ({
  order:rng.shuffle([0,1,2]), count:rng.int(0,48), kept:rng.int(0,48),
}), ({order,count,kept}) => {
  const entries = [
    ["{count} retained", "{count} 保持"],
    ["{count} sample variants · {kept} retained", "{count} 個のサンプルバリアント · {kept} 保持"],
    ["{count} / {total} sample variants · {kept} retained", "{count} / {total} 個のサンプルバリアント · {kept} 保持"],
  ];
  const t = createTranslator(Object.fromEntries(order.map(index => entries[index])));
  assert.equal(t(count + " / 48 sample variants · " + kept + " retained"),
    count + " / 48 個のサンプルバリアント · " + kept + " 保持");
  assert.equal(t(kept + " retained"), kept + " 保持");
});
