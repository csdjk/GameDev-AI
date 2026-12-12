import { localized, type Locale } from "../language";
import type { Item } from "./index-types";
import { describeStudy } from "./effect-recipes";
import { studyExercise } from "./study-practice";
import { studyVariant } from "./study-variants";
import { characterExplanation } from "./character-explanation";
import { performanceExplanation } from "./performance-explanation";
import { maskExplanation } from "./mask-explanation";

export function unityExplanation(item: Item, lang: Locale) {
  const specific = characterExplanation(item, lang) ?? performanceExplanation(item, lang) ?? maskExplanation(item, lang);
  const notes = describeStudy(item, lang);
  if (!notes) throw new Error("Missing Unity explanation for " + item.path);
  const variant = studyVariant(item);
  const exercise = studyExercise(item, lang);
  return {
    what: specific?.what ?? (variant?.what ? localized(variant.what, lang) : undefined) ?? notes.what,
    use: specific?.use ?? (variant?.use ? localized(variant.use, lang) : undefined) ?? notes.use,
    tryIt: exercise.tryIt ?? notes.tryIt,
    controls: exercise.controls,
    comparison: exercise.comparison,
    principle: specific?.principle ?? (variant?.principle ? localized(variant.principle, lang) : undefined) ?? notes.method,
  };
}
