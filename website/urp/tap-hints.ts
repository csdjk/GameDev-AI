import type { Text } from "../catalog/data";

// Each hint describes a picking behavior implemented by createUrpEffect.
const hints: Record<string, Text> = {
  ripple: { en: "Tap the surface to send out ripples", zh: "点按表面产生涟漪" },
  wet: { en: "Tap the wet surface to drop water", zh: "点按湿地滴下水滴" },
  grass: { en: "Tap the grass to part the blades", zh: "点按草地拨开草叶" },
  rain: { en: "Tap inside the rain field to move the shelter", zh: "点按雨区移动挡雨棚" },
  lightning: { en: "Tap to aim the lightning", zh: "点按改变闪电落点" },
  polar: { en: "Tap the pattern to move its polar origin", zh: "点按图案移动极坐标原点" },
  chromatic: { en: "Tap to set the optical center", zh: "点按设置镜头光心" },
  decal: { en: "Tap a surface to place the decal", zh: "点按物体或地面放置贴花" },
  shafts: { en: "Tap to move the light source", zh: "点按移动光束源" },
};
export function tapHintFor(kernel: string, variant: number): Text | undefined {
  if (kernel === "ripple" && variant === 1)
    return { en: "Tap the pattern to align a circle center here", zh: "点按图案，将圆心对齐到此处" };
  return hints[kernel];
}
