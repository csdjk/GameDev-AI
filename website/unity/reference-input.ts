import type { Item } from "./index-types";

// Only effects whose input is an ordinary color image belong here. A name like
// "blur" also appears in glass, motion and depth studies that need their scene.
const screenEffects = new Set([
  "GlitchArt", "BoxBlur", "GaussianBlur", "gaussBlur", "CoverDissolve",
  "Mask", "Mask1", "MaskEffect", "MaskEffect1", "MaskEffect2", "MaskEffect3",
  "RadialBlur", "waterWave", "clickWave", "waterWave_L", "Zoom",
]);
const imageLessons = new Set([
  "BrightnessSaturationAndContrast", "001_BrightnessSaturationAndContrast",
  "EdgeDetection", "002_EdgeDetection", "002_EdgeDetectionAdd",
  "GaussBlur", "003_GaussianBlur",
]);

export function usesUnityImageReference(item: Pick<Item, "kind" | "group" | "name">): boolean {
  if (item.kind !== "scene" && item.kind !== "shader") return false;
  if (item.group === "ScreenEffect") return screenEffects.has(item.name);
  if (item.group === "LearnShader") return imageLessons.has(item.name);
  return item.group === "OtherShader" && item.name === "GaussianBlur_qianmo";
}
