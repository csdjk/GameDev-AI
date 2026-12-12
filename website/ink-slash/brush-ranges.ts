export function inkBrushRanges(mobile: boolean) {
  return {
    radius: [1, 3.4, .01], speed: [.4, 2, .01],
    dry: [0, 1, .01], count: [0, mobile ? 150 : 240, 1],
  } as const;
}
