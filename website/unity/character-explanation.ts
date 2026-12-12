import { localized, type Language, type Locale } from "../language";
import type { LearningCopy } from "../ui/learning-note";
import type { Item } from "./index-types";
import descriptions from "./character-explanations.json";

const notes: Record<string, Record<Language, Required<Pick<LearningCopy, "what" | "use" | "principle">>>> = descriptions;

export function characterExplanation(item: Item, lang: Locale) {
  // Two different scattering demonstrations share the same Unity scene name.
  const copy = notes[item.kind + ":" + item.path] ?? notes[item.group + "/" + item.name];
  return copy ? localized(copy, lang) : undefined;
}
