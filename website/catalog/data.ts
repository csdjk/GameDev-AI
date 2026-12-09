import { effectEnglishName, techniqueScore } from "./effect-names";
import { categories } from "./effect-tags";
import { localLanguage, type Language } from "../language";
export type { Language } from "../language";
export type Text = Record<Language, string>;
type Aliases = Record<Language, string[]>;
export type Values = Record<string, string | number | boolean>;
export type Control = {
  key: string;
  type: "range" | "color" | "toggle" | "select";
  label: Text;
  default: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: Text }[];
};
export type Entry = {
  slug: string;
  category: string;
  title: Text;
  summary: Text;
  aliases: Aliases;
  terms: string[];
  controls: Control[];
  sourcePaths: string[];
  method?: Text;
  checks?: Text;
};
export type Term = {
  slug: string;
  title: Text;
  summary: Text;
  aliases: Aliases;
  tryIt: Text;
  demos: string[];
  topic: string;
  examples?: string[];
  related?: string[];
  exampleNotes?: Record<string, Text>;
  lab?: "audio" | "jump" | "comparison" | "surface-normal" | "view-direction" | "alpha-clip";
};
export const base = import.meta.env.BASE_URL;
export const repo = "https://github.com/csdjk/GameDev-AI";
export const sourceRepo =
  "https://github.com/csdjk/LearnUnityShader/blob/ee6f596035a68b5bb50ee94b53856f7a160e6100/";
export const ink: Entry = {
  slug: "ink-slash",
  category: "vfx",
  title: { en: "Ink Slash", zh: "水墨挥斩" },
  summary: {
    en: "Strike with an ink brush arc and scatter droplets on impact.",
    zh: "挥出带飞白的水墨弧线，观察出招与命中瞬间的墨点。",
  },
  aliases: {
    en: ["sword", "impact", "brush", "hit stop", "ink trail"],
    zh: ["刀光", "水墨", "挥刀", "拖尾", "打击感", "顿帧"],
  },
  terms: [],
  controls: [],
  sourcePaths: [],
};
const files = import.meta.glob<Entry>("../../skills/*/entry.json", {
  eager: true,
  import: "default",
});
const glossary = import.meta.glob<Term[]>("../content/terms.json", {
  eager: true,
  import: "default",
});
const order = [
  "noise-dissolve",
  "fresnel-rim",
  "matcap-lookdev",
  "ink-slash",
  "flow-map",
  "triplanar-mapping",
  "thin-film",
];
const pos = (slug: string) =>
  order.includes(slug) ? order.indexOf(slug) : order.length;
export const entries: Entry[] = [
  ...Object.values(files).filter((e) => e.slug !== ink.slug).map((entry) => ({
    ...entry,
    title: { ...entry.title, en: effectEnglishName("skills", entry.title.en) },
    aliases: { ...entry.aliases, en: [...entry.aliases.en, entry.title.en] },
  })),
  ink,
].sort((a, b) => pos(a.slug) - pos(b.slug) || a.slug.localeCompare(b.slug));
export const terms = Object.values(glossary).flat() || [];
export { categories };
export const categoryName = (category: string, language: Language) =>
  categories[category]?.[language] || category;
export const imageURL = (slug: string) => base + "effect-covers/skills/" + slug + ".webp";
const previewClips = new Set(Object.keys(import.meta.glob("../public/effect-covers/{skills,urp}/*.mp4", { query: "?url" })));
export function cardClipURL(slug: string, collection: "skills" | "urp" = "skills") {
  const path = `effect-covers/${collection}/${slug}.mp4`;
  return previewClips.has("../public/" + path) ? base + path : "";
}
export { localLanguage } from "../language";
export const lang = localLanguage();
export const t = (en: string, zh: string) => (lang === "zh" ? zh : en);
export const esc = (s: unknown): string =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const searchText = (s: string) =>
  s
    .toLocaleLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
function normalized(value: string) {
  return searchText(value)
    .replace(/发亮|泛光亮起/g, "发光")
    .replace(/怪兽|怪物/g, "敌人")
    .replace(/\b(?:enemies|monsters?)\b/g, "enemy")
    .replace(/\b(?:3d )?models?\b/g, "mesh")
    .replace(/\bglowing\b/g, "glow");
}
const queryStopwords = new Set(
  "a an the at in of on to i my how do can want make when with them it is after around into like from 3d".split(
    " ",
  ),
);
type SearchItem = Pick<Term, "slug" | "title" | "aliases" | "summary">;
const searchIndex = new WeakMap<SearchItem, ReturnType<typeof indexItem>>();
function indexItem(item: SearchItem) {
  const names = [item.slug, item.title.zh, item.title.en, ...item.aliases.zh, ...item.aliases.en].map(normalized);
  const body = normalized([names.join(" "), item.summary.en, item.summary.zh].join(" "));
  return { names, body, words: new Set(body.match(/[a-z0-9]+/g)) };
}
function parseQuery(query: string) {
  const needle = normalized(query);
  const words = [...new Set((needle.match(/[a-z0-9]+/g) || []).filter(word => !queryStopwords.has(word)))];
  const chinese = needle.replace(/我想要?|想让|希望|身上|身边|逐渐|怎么|如何|能不能|帮我|一个|出现|一圈|以后|之后|还想|一下/g, " ").replace(/[让的了]/g, " ");
  const pairs = new Set<string>();
  for (const part of chinese.match(/[\u3400-\u9fff]{2,}/g) || [])
    for (let i = 1; i < part.length; i++) pairs.add(part.slice(i - 1, i + 1));
  return { needle, words, pairs, padded: " " + needle + " " };
}
// A keystroke scores hundreds of entries with the same query.
let lastQuery = "", parsed = parseQuery("");
export function score(item: SearchItem, query: string) {
  if (query !== lastQuery) {
    lastQuery = query;
    parsed = parseQuery(query);
  }
  const { needle, words, pairs, padded } = parsed;
  if (!needle) return 1;
  let index = searchIndex.get(item);
  if (!index) {
    index = indexItem(item);
    searchIndex.set(item, index);
  }
  const { names, body } = index;
  if (names.includes(needle)) return 100;
  if (body.includes(needle)) return 90;
  // Whole Latin words prevent "ink" from matching "blinking".
  if (names.some(name => /[\u3400-\u9fff]/.test(name)
    ? name.length >= 2 && needle.includes(name)
    : name.length >= 3 && padded.includes(" " + name + " "))) return 78;
  if (words.length > 1) {
    const matched = words.filter(word => index.words.has(word)).length;
    if (matched >= 2 && matched / words.length >= 0.5)
      return 44 + Math.round((30 * matched) / words.length);
  }
  let hits = 0;
  for (const pair of pairs) if (body.includes(pair)) hits++;
  if (hits >= 2 && hits >= pairs.size * 0.4)
    return 24 + Math.round((35 * hits) / pairs.size);
  return 0;
}
export function termScore(term: Term, query: string) {
  const technique = techniqueScore(term.title.en, query);
  if (technique === undefined) return score(term, query);
  if (technique) return technique;
  const aliases = [...term.aliases.en, ...term.aliases.zh];
  return aliases.some(alias => techniqueScore(alias, query) === 100) ? 100 : 0;
}
export function entryScore(entry: Entry, query: string) {
  const own = score(entry, query);
  if (!query.trim()) return own;
  const linked = terms.filter(
    (term) =>
      entry.terms.includes(term.slug) || term.demos.includes(entry.slug) || term.examples?.includes("skills:" + entry.slug),
  );
  return Math.max(
    own,
    ...linked.map((term) => Math.max(0, score(term, query) - 5)),
  );
}
export function ranked<T>(items: T[], rate: (item: T) => number) {
  return items
    .map((item) => ({ item, weight: rate(item) }))
    .filter((x) => x.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map((x) => x.item);
}
export function readValues(entry: Entry): Values {
  const url = new URLSearchParams(location.search);
  return Object.fromEntries(
    entry.controls.map((c) => {
      const raw = url.get(c.key);
      if (raw === null) return [c.key, c.default];
      if (c.type === "toggle")
        return [
          c.key,
          raw === "1" || raw === "true"
            ? true
            : raw === "0" || raw === "false"
              ? false
              : c.default,
        ];
      if (c.type === "range") {
        const value = raw.trim() ? Number(raw) : NaN;
        if (!Number.isFinite(value)) return [c.key, c.default];
        const low = c.min ?? 0,
          high = c.max ?? 1,
          step = c.step ?? 0.01;
        return [
          c.key,
          Number(
            Math.min(
              high,
              Math.max(low, low + Math.round((value - low) / step) * step),
            ).toFixed(7),
          ),
        ];
      }
      if (c.type === "color")
        return [c.key, /^#[\da-f]{6}$/i.test(raw) ? raw : c.default];
      return [c.key, c.options?.some((o) => o.value === raw) ? raw : c.default];
    }),
  );
}
export { copyText } from "../clipboard";
