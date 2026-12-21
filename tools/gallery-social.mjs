import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { applyGalleryExport, knownGalleryKeys, readCuration, writeCuration } from "./gallery-curation.mjs";
import { autumnId, meadowKey } from "../website/catalog/field-presets.ts";
import { categories, effectTagLabels } from "../website/catalog/effect-tags.ts";
import compositions from "../website/content/gallery-compositions.json" with { type: "json" };

const root = process.cwd();
const { hidden, cards } = readCuration(root);
const excluded = new Set([...Object.keys(compositions), "unity:" + autumnId]);
const editable = [...knownGalleryKeys(root)].filter(key => !excluded.has(key)).sort();
const keys = editable.filter(key => !hidden.includes(key));
if (!keys.length || keys.some(key => !/^(skills:[a-z0-9-]+|(?:urp|unity):[a-f0-9]{32})$/.test(key)))
  throw Error("Unexpected gallery key");

if (process.argv[2] === "schema" || process.argv[2] === "sync") {
  const schema = process.argv[2] === "schema"
    ? ["202612200001_gallery.sql", "202612200002_gallery_heat.sql", "202612210001_gallery_stats.sql",
       "202612210002_online_stats.sql", "202612210003_gallery_editor.sql", "202612210004_gallery_export.sql",
       "202612210005_gallery_sync.sql", "202612210006_gallery_dispatch.sql", "202612210007_gallery_singleton_updates.sql"]
      .map(name => readFileSync("supabase/migrations/" + name, "utf8")).join("\n") : "";
  mkdirSync("Temp", { recursive: true });
  const file = "Temp/gallery-" + process.argv[2] + ".sql";
  const catalog = Object.fromEntries(editable.map(key => [key, {
    hidden: hidden.includes(key), card: cards[key],
  }]));
  const json = value => JSON.stringify(value).replaceAll("'", "''");
  writeFileSync(file, schema + `
begin;
update gallery_private.curation set
  catalog = '${json(catalog)}', categories = '${json(Object.keys(categories))}',
  tags = '${json(Object.keys(effectTagLabels))}', protected_key = '${meadowKey}',
  revision = gen_random_uuid() where singleton;
update gallery_private.effects set listed = false where listed and not exists (
  select from gallery_private.curation where catalog ? effect
);
insert into gallery_private.effects(effect, listed)
select k, not coalesce((changes->k->>'hidden')::boolean, (v->>'hidden')::boolean)
from gallery_private.curation, lateral jsonb_each(catalog) as entry(k,v)
where not coalesce((changes->k->>'hidden')::boolean, (v->>'hidden')::boolean)
   or exists (select from gallery_private.effects where effect=k)
on conflict (effect) do update set listed = excluded.listed;
commit;
`);
  console.log(file, keys.length, "effects");
} else if (process.argv[2] === "pull" || process.argv[2] === "report") {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: apikey, GALLERY_SYNC_TOKEN: reader_token } = process.env;
  if (!url || !apikey || !reader_token) throw Error("Missing gallery export configuration");
  const report = process.argv[2] === "report";
  const endpoint = new URL("/rest/v1/rpc/" + (report ? "gallery_sync_report" : "gallery_export"), url);
  if (endpoint.protocol !== "https:") throw Error("Gallery export requires HTTPS");
  const outcome = process.env.GALLERY_SYNC_RESULT;
  const body = report ? { reader_token, run_id: process.env.GITHUB_RUN_ID, outcome,
    repository: outcome === "success" ? { hidden, cards } : null } : { reader_token };
  const response = await fetch(endpoint, {
    method: "POST", headers: { apikey, "Content-Type": "application/json" },
    body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    // Never include a request, catalog or arbitrary API message in the public log.
    const error = await response.json();
    const code = /^(PGRST\d+|[0-9A-Z]{5})$/.test(error.code) ? error.code : "unknown";
    const cause = /requires a where clause/i.test(error.message) ? " (missing WHERE)" : "";
    throw Error(`Gallery ${process.argv[2]} failed: HTTP ${response.status}, ${code}${cause}`);
  }
  if (report) process.exit(0);
  const patches = await response.json();
  const current = { hidden, cards };
  const next = applyGalleryExport(current, patches, new Set(editable));
  const count = Object.keys(patches).length;
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    writeCuration(root, next);
    console.log("Updated gallery from", count, "online overrides.");
  } else console.log("Gallery already in sync.", count, "online overrides.");
} else if (process.argv[2] === "snapshot") {
  const url = process.env.VITE_SUPABASE_URL;
  const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (url && apikey) {
    const response = await fetch(new URL("/rest/v1/rpc/gallery_ranking", url), {
      method: "POST", headers: { apikey, "Content-Type": "application/json" },
      body: "{}", signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("Gallery ranking request failed: " + response.status);
    const counts = await response.json();
    if (!counts || Array.isArray(counts) || typeof counts !== "object") throw Error("Invalid ranking");
    const ranking = {};
    for (const key of keys) {
      if (!Object.hasOwn(counts, key)) continue;
      const pair = counts[key];
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)
        || pair[0] < 0 || pair[0] > pair[1]) throw Error("Invalid ranking count");
      ranking[key] = pair;
    }
    writeFileSync("dist/gallery-ranking.json", JSON.stringify({ at: Date.now(), ranking }));
  }
} else throw Error("Expected schema, sync, pull, report or snapshot");
