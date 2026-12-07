export type Language = "en" | "zh";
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
  vfx: { en: "VFX", zh: "特效" },
  "game-feel": { en: "Game feel", zh: "游戏手感" },
  performance: { en: "Performance", zh: "性能" },
  tool: { en: "Tools", zh: "开发工具" },
};
export const categoryName = (category: string, language: Language) =>
  categories[category]?.[language] || category;
export const imageURL = (slug: string) =>
  base + (slug === "ink-slash" ? "ink.jpg" : "media/" + slug + ".jpg");
export const getPrompt = (slug: string, language: Language) =>
  prompts["../../skills/" + slug + "/prompts/" + language + ".md"] || "";
export function localLanguage(): Language {
  const query = new URLSearchParams(location.search).get("lang");
  if (query === "zh" || query === "en") {
    try {
      localStorage.setItem("language", query);
    } catch {
      /* Storage can be disabled in private sessions. */
    }
    return query;
  }
  try {
    if (localStorage.getItem("language"))
      return localStorage.getItem("language")!.startsWith("zh") ? "zh" : "en";
  } catch {
    /* Private browsing. */
  }
  return navigator.language.startsWith("zh") ? "zh" : "en";
}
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
    .replace(/[\s_–—-]+/g, " ")
    .trim();
function normalized(value: string) {
  return searchText(value)
    .replace(/发亮|泛光亮起/g, "发光")
    .replace(/怪兽|怪物/g, "敌人");
}
function score(item: Entry | Term, query: string) {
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
  const words = needle
    .split(" ")
    .filter(
      (w) =>
        w &&
        !["a", "an", "the", "my", "to", "i", "want", "how", "do"].includes(w),
    );
  if (words.length > 1 && words.every((word) => body.includes(word))) return 75;
  // Character pairs also match natural Chinese queries when phrases are separated by particles.
  const chinese = needle
    .replace(/我想要?|想让|希望|身上|逐渐|怎么|如何|能不能|帮我|一个/g, " ")
    .replace(/[让的了]/g, " ");
  const pairs = new Set<string>();
  for (const part of chinese.match(/[\u3400-\u9fff]{2,}/g) || [])
    for (let i = 1; i < part.length; i++) pairs.add(part.slice(i - 1, i + 1));
  const hits = [...pairs].filter((pair) => body.includes(pair)).length;
  if (hits >= 2 && hits >= pairs.size * 0.43)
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
  return getPrompt(entry.slug, lang).replace(
    /\{\{\s*([\w-]+)\s*\}\}/g,
    (_, key: string) => String(values[key] ?? ""),
  );
}
export async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      /* Try selection fallback. */
    }
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.style.cssText = "position:fixed;left:-10000px;top:0";
  document.body.append(field);
  field.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    /* Display manual fallback at caller. */
  }
  field.remove();
  return ok;
}
