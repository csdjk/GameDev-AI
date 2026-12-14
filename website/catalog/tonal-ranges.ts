import type { Control } from "./data";

// Per-effect finishing, separate from the studio's global exposure and LUT.
// Zero is an exact bypass, including on native framebuffer previews.
export const tonalRanges = [
  ["toneShadows", "Shadows", "暗部"],
  ["toneMidtones", "Midtones", "中间调"],
  ["toneHighlights", "Highlights", "高光"],
] as const;
export const toneControls: Control[] = tonalRanges.map(([key,en,zh]) => ({
  key, type:"range", label:{en,zh}, min:-1, max:1, step:.01, default:0,
}));
