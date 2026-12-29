import { keys } from "../src/beats";

export const frameRate = 50;
const count = keys[keys.length - 1][0] + 1;
export const duration = count / frameRate;

function interpolate(index: number) {
  const upper = keys.findIndex(([n]) => n >= index);
  const b = keys[upper];
  const a = keys[Math.max(0, upper - 1)];
  const f = (index - a[0]) / Math.max(1, b[0] - a[0]);
  const lerp = (j: number) => a[j] + (b[j] - a[j]) * f;
  return {
    pose: Math.round(lerp(1) * 1e6) / 1e6,
    x: lerp(2),
    y: lerp(3),
    zoom: lerp(4),
  };
}
const frames = Array.from({ length: count }, (_, index) => interpolate(index));

// Quantize after accumulating elapsed time. On 60 Hz monitors some frames
// should persist for a second refresh without slowing the next cut.
export function timingAt(t: number) {
  const i = Math.floor(t * frameRate + 1e-8);
  return frames[((i % count) + count) % count];
}
