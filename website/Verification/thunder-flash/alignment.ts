// Each pair is [studio frame, observed frame in the local edit]. The edit
// cuts from the launch to another view of the same stroke at 61 → 62.
// prettier-ignore
export const anchors = [
  [0, 0], [17, 7], [28, 95], [36, 159], [43, 207], [51, 321],
  [56, 379], [57, 380], [61, 385], [62, 454], [64, 459], [66, 462],
  [69, 465], [72, 469], [84, 494], [92, 513], [96, 526], [109, 560],
  [122, 602], [143, 644],
] as const;

export const fps = 30;
export const referenceCount = 654;
export const count = anchors[anchors.length - 1][0] + 1;

// Choose an existing picture, never interpolate the artwork between shots.
export function referenceAt(frame: number) {
  const i = anchors.findIndex(([studio]) => studio >= frame);
  if (i < 0 || frame < 0 || !Number.isInteger(frame)) throw new RangeError("Invalid studio frame " + frame);
  const [to, end] = anchors[i];
  if (frame === to) return end;
  const [from, start] = anchors[i - 1];
  return start + Math.round(((frame - from) * (end - start)) / (to - from));
}
