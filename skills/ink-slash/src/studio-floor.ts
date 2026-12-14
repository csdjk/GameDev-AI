/** The gallery and the standalone ink renderer use the same display units.
 * Each viewer owns its uniforms so edits never leak into a second preview. */
export function createStudioFloorSettings() {
  const grid = 20; // percent
  const brightness = 1; // multiplier
  const checkerOpacity = { value: grid / 100 };
  const stageBrightness = { value: brightness };
  return {
    uniforms: { checkerOpacity, stageBrightness },
    controls: {
      grid: { initial: grid, apply(percent: number) { checkerOpacity.value = percent / 100; } },
      stageBrightness: { initial: brightness, apply(value: number) { stageBrightness.value = value; } },
    },
  };
}
