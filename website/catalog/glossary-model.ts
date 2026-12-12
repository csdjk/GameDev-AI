import type { Term } from "./data";
export const glossaryLevels = {
  foundation: { en: "Foundation", zh: "基础" },
  intermediate: { en: "Applied", zh: "进阶" },
  advanced: { en: "Advanced", zh: "深入" },
} as const;
export type GlossaryLevel = keyof typeof glossaryLevels;
export type GlossaryState = { query: string; category: string; topic: string; level: string; path: string; demo: boolean; shown: number };
export const glossaryBatch = 24;
const legacyCategories: Record<string, string> = {
  material: "visuals", rendering: "rendering", animation: "animation",
  interaction: "game-feel", systems: "performance", tools: "engineering", audio: "audio",
};
export function termCategory(term: Pick<Term, "category" | "topic">): string {
  return term.category ?? legacyCategories[term.topic] ?? "engineering";
}
export function matchesCategory(term: Pick<Term, "category" | "topic" | "areas">, category: string): boolean {
  return !category || termCategory(term) === category || Boolean(term.areas?.includes(category));
}
export function readGlossaryState(
  query: URLSearchParams, categories: readonly string[], topics: readonly string[], paths: readonly string[],
): GlossaryState {
  const allowed = (key: string, values: readonly string[]) => values.includes(query.get(key) ?? "") ? query.get(key)! : "";
  const requested = Number(query.get("shown"));
  return {
    query: query.get("q") ?? "", category: allowed("category", categories), topic: allowed("topic", topics),
    level: allowed("level", Object.keys(glossaryLevels)), path: allowed("path", paths),
    demo: query.get("lab") === "1",
    shown: Number.isFinite(requested) && requested > 0
      ? Math.min(3000, Math.max(glossaryBatch, Math.ceil(requested / glossaryBatch) * glossaryBatch)) : glossaryBatch,
  };
}
export function writeGlossaryState(url: URL, state: GlossaryState): URL {
  const next = new URL(url);
  const values = { q: state.query.trim(), category: state.category, topic: state.topic, level: state.level,
    path: state.path, lab: state.demo ? "1" : "", shown: state.shown > glossaryBatch ? String(state.shown) : "" };
  for (const [key, value] of Object.entries(values)) {
    if (value) next.searchParams.set(key, value);
    else next.searchParams.delete(key);
  }
  return next;
}
