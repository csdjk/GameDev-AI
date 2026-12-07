import { makeRecipePrompt, renderPromptTemplate } from "./effect-brief";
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
const prompts = import.meta.glob<string>("../../skills/*/prompts/*.md", {
  eager: true,
  query: "?raw",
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
  ...Object.values(files).filter((e) => e.slug !== ink.slug),
  ink,
].sort((a, b) => pos(a.slug) - pos(b.slug) || a.slug.localeCompare(b.slug));
export const terms = Object.values(glossary).flat() || [];
export const categories: Record<string, Text> = {
  material: { en: "Materials", zh: "材质" },
  lighting: { en: "Lighting", zh: "光照" },
  "post-process": { en: "Post effects", zh: "后处理" },
  simulation: { en: "Simulation", zh: "模拟" },
  rendering: { en: "Rendering", zh: "渲染技术" },
  vfx: { en: "VFX", zh: "特效" },
  "game-feel": { en: "Game feel", zh: "游戏手感" },
  performance: { en: "Performance", zh: "性能" },
  tool: { en: "Tools", zh: "开发工具" },
};
export const categoryName = (category: string, language: Language) =>
  categories[category]?.[language] || category;
export const imageURL = (slug: string) => base + "effect-covers/skills/" + slug + ".webp";
export const cardClipURL = (slug: string) => base + "effect-covers/skills/" + slug + ".mp4";
export const getPrompt = (slug: string, language: Language) =>
  prompts["../../skills/" + slug + "/prompts/" + language + ".md"] || "";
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
export function score(item: Pick<Term, "slug" | "title" | "aliases" | "summary">, query: string) {
  const needle = normalized(query);
  if (!needle) return 1;
  const names = [
    item.slug,
    item.title.zh,
    item.title.en,
    ...item.aliases.zh,
    ...item.aliases.en,
  ].map(normalized);
  if (names.includes(needle)) return 100;
  const body = normalized(
    [names.join(" "), item.summary.en, item.summary.zh].join(" "),
  );
  if (body.includes(needle)) return 90;
  // A visitor can embed a known visual description in a much longer request.
  // Keep Latin word boundaries so "ink" never matches "blinking".
  const contained = names.some((name) =>
    /[\u3400-\u9fff]/.test(name)
      ? name.length >= 2 && needle.includes(name)
      : name.length >= 3 && (" " + needle + " ").includes(" " + name + " "),
  );
  if (contained) return 78;
  const words = new Set(
    (needle.match(/[a-z0-9]+/g) || []).filter(
      (word) => !queryStopwords.has(word),
    ),
  );
  if (words.size > 1) {
    const available = new Set(body.match(/[a-z0-9]+/g));
    const matched = [...words].filter((word) => available.has(word)).length;
    if (matched >= 2 && matched / words.size >= 0.5)
      return 44 + Math.round((30 * matched) / words.size);
  }
  // Character pairs also match natural Chinese queries when phrases are separated by particles.
  const chinese = needle
    .replace(
      /我想要?|想让|希望|身上|身边|逐渐|怎么|如何|能不能|帮我|一个|出现|一圈|以后|之后|还想|一下/g,
      " ",
    )
    .replace(/[让的了]/g, " ");
  const pairs = new Set<string>();
  for (const part of chinese.match(/[\u3400-\u9fff]{2,}/g) || [])
    for (let i = 1; i < part.length; i++) pairs.add(part.slice(i - 1, i + 1));
  const hits = [...pairs].filter((pair) => body.includes(pair)).length;
  if (hits >= 2 && hits >= pairs.size * 0.4)
    return 24 + Math.round((35 * hits) / pairs.size);
  return 0;
}
export function termScore(term: Term, query: string) {
  return score(term, query);
}
export function entryScore(entry: Entry, query: string) {
  const own = score(entry, query);
  if (!query.trim()) return own;
  const linked = terms.filter(
    (term) =>
      entry.terms.includes(term.slug) || term.demos.includes(entry.slug),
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
export function makePrompt(entry: Entry, values: Values) {
  if (entry.method && entry.checks) {
    return makeRecipePrompt({ ...entry, method: entry.method, checks: entry.checks }, values, lang);
  }
  const defaults = Object.fromEntries(entry.controls.map(control => [control.key, control.default]));
  return renderPromptTemplate(getPrompt(entry.slug, lang), { ...defaults, ...values });
}
export { copyText } from "../clipboard";
