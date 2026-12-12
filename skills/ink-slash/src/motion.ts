import * as T from "three";
import { preset } from "./presets";
export const ease = (a: number, b: number, x: number) =>
  T.MathUtils.smoothstep(x, a, b);
export const beats = [
  { at: 0.25, hold: 0.035, lead: 0.14, tail: 0.13 },
  { at: 0.56, hold: 0.055, lead: 0.14, tail: 0.15 },
  { at: 2.04, hold: 0.12, lead: 0.105, tail: 0.07 },
] as const;
// Single strokes retain their original contact time.
export const contact = 0.36;
export function strokeProgress(i: number, age: number) {
  const b = beats[i],
    contact = i === 2 ? 0.83 : 0.55;
  if (age >= 0) return contact + (1 - contact) * ease(0, b.tail, age);
  const u = T.MathUtils.clamp(1 + age / b.lead, 0, 1);
  return contact * (i === 2 ? u * u : u * (0.5 + 0.5 * u));
}
export const duration = 3.75;
// Position relative to the stationary effect origin, with +X forward.
// Closed-form motion keeps trail samples and backwards scrubbing identical.
export function travel(t: number, out: T.Vector3) {
  const first = ease(0.09, 0.26, t),
    second = ease(0.4, 0.57, t);
  const lift = T.MathUtils.clamp((t - 0.69) / 0.72, 0, 1);
  const rise = 1 - (1 - lift) ** 3;
  const fall = ease(1.875, 2.035, t);
  const slide = ease(2.04, 2.21, t);
  const settle = ease(2.66, 3.15, t);
  const x =
    -0.41 -
    0.16 * (ease(0, 0.09, t) - first) +
    0.79 * first +
    0.28 * second -
    3.89 * rise +
    4.12 * fall +
    0.36 * slide -
    1.66 * settle;
  const y =
    (2.28 * (1 - (1 - lift) ** 2) - 0.16 * ease(1.39, 1.875, t)) * (1 - fall) +
    0.29 * Math.sin(Math.PI * settle);
  const z = -0.64 * rise + 0.64 * fall + 0.47 * Math.sin(Math.PI * settle);
  return out.set(x, y, z);
}
export function airTurn(t: number) {
  return Math.PI * 2 * (ease(0.7, 1.24, t) + ease(1.45, 1.91, t));
}
export type Strike = 0 | 1 | 2;
export { styles, preset, type Style } from "./presets";
export const presets = {
  ink: preset("ink"),
  moon: preset("moon"),
  astral: preset("astral"),
  dry: { ...preset("ink"), dry: 0.91, color: "#383733" },
  red: { ...preset("ink"), color: "#bd3020" },
};
export type BrushSettings = ReturnType<typeof preset>;
export type Settings = Omit<BrushSettings, "style" | "width"> &
  Partial<Pick<BrushSettings, "style" | "width">>;
export type Contacts = readonly (T.Vector3 | null)[];
// Wall time includes only confirmed hit holds. All geometry samples the same motion clock.
export function motionTime(clock: number, hits: Contacts) {
  let time = clock;
  for (let i = 0; i < 3; i++) {
    const b = beats[i];
    if (hits[i]) time -= T.MathUtils.clamp(time - b.at, 0, b.hold);
  }
  return time;
}
export function eventTime(i: number, hits: Contacts) {
  let t = beats[i].at;
  for (let j = 0; j < i; j++) if (hits[j]) t += beats[j].hold;
  return t;
}
export function path(i: number, u: number, out: T.Vector3) {
  const a = i === 2 ? (u - 0.83) * 2.85 : (u - 0.55) * 4.25,
    s = Math.sin(a),
    c = Math.cos(a);
  if (i === 0) return out.set(c, 0.33 + 0.11 * s, s);
  if (i === 1) {
    const rise = (u - 0.55) * 1.82;
    return out.set(
      1 + 0.76 * rise - 0.76 * rise * rise,
      0.39 + 0.69 * rise,
      -rise * 0.83,
    );
  }
  return out.set(c, 0.37 - 0.96 * s, 0.16 * s + 0.06 * c);
}
