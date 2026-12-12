import { localized, type Locale } from "../language";
import type { Text } from "../catalog/data";
import type { UrpEntry } from "./catalog";
import explanations from "./explanations.json";

type Topic = { what: Text; use: Text; principle: Text; tryIt: Text; controls?: string[] };
const topics: Readonly<Record<string, Topic>> = explanations;

/** A scene and its shader use the same lesson unless they expose different stages. */
export function urpExplanation(entry: Pick<UrpEntry, "kernel" | "variant" | "kind" | "controls">, lang: Locale) {
  const key = entry.kernel + ":" + entry.variant;
  const topic = topics[key + ":" + entry.kind] ?? topics[key];
  if (!topic) throw new Error("Missing URP explanation: " + key);
  const controls = (topic.controls ?? []).flatMap(key => {
    const field = entry.controls.find(control => control.key === key);
    return field ? [{ key, label: localized(field.label, lang) }] : [];
  });
  return {
    what: localized(topic.what, lang), use: localized(topic.use, lang), principle: localized(topic.principle, lang),
    tryIt: localized(topic.tryIt, lang), controls,
  };
}
