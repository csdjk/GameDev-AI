import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { knownGalleryKeys, readCuration } from "./gallery-curation.mjs";
import { autumnId } from "../website/catalog/field-presets.ts";
import compositions from "../website/content/gallery-compositions.json" with { type: "json" };

const root = process.cwd();
const excluded = new Set([...readCuration(root).hidden, ...Object.keys(compositions), "unity:" + autumnId]);
const keys = [...knownGalleryKeys(root)].filter(key => !excluded.has(key)).sort();
if (!keys.length || keys.some(key => !/^(skills:[a-z0-9-]+|(?:urp|unity):[a-f0-9]{32})$/.test(key)))
  throw Error("Unexpected gallery key");

if (process.argv[2] === "schema" || process.argv[2] === "sync") {
  const schema = process.argv[2] === "schema"
    ? ["202612200001_gallery.sql", "202612200002_gallery_heat.sql", "202612210001_gallery_stats.sql", "202612210002_online_stats.sql"]
      .map(name => readFileSync("supabase/migrations/" + name, "utf8")).join("\n") : "";
  mkdirSync("Temp", { recursive: true });
  const file = "Temp/gallery-" + process.argv[2] + ".sql";
  writeFileSync(file, schema + `
begin;
update gallery_private.effects set listed = false where listed;
insert into gallery_private.effects(effect) values
${keys.map(key => "('" + key + "')").join(",\n")}
on conflict (effect) do update set listed = true;
commit;
`);
  console.log(file, keys.length, "effects");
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
} else throw Error("Expected schema, sync or snapshot");
