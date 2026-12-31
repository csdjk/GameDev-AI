import * as T from "three";
import { preset } from "./presets";
export const ease = (a: number, b: number, x: number) => T.MathUtils.smoothstep(x, a, b);
export const beats = [
  { at: 1.22, hold: 0.055, lead: 0.255, tail: 0.27, contact: 0.55, height: 1.12 },
  { at: 1.88, hold: 0.075, lead: 0.32, tail: 0.27, contact: 0.55, height: 1.18 },
  { at: 3.36, hold: 0.17, lead: 0.225, tail: 0.14, contact: 0.83, height: 1.2 },
] as const;
export const contact = 0.36;
export const duration = 5.2;
export const cloudStart = 0.44,
  cloudEnd = 1.02;
export function cloudProgress(t: number) {
  return ease(cloudStart, cloudEnd, t);
}
export function chamber(t: number) {
  return ease(2.3, 3.08, t) * (1 - ease(3.11, beats[2].at, t));
}
export function strokeProgress(i: number, age: number) {
  const b = beats[i];
  if (age >= 0) return b.contact + (1 - b.contact) * ease(0, b.tail, age);
  const u = T.MathUtils.clamp(1 + age / b.lead, 0, 1);
  return b.contact * (i === 2 ? u * u : u * (0.5 + 0.5 * u));
}
export function stride(reach: number) {
  return T.MathUtils.lerp(0.1, 1, ease(1, 1.99, reach));
}
// Transfer the hips over the supporting foot before changing the stance.
export function travel(t: number, out: T.Vector3, reach = 2.5) {
  const d = stride(reach);
  const circle = ease(0.22, 0.59, t) - ease(0.71, 1.1, t);
  const shift =
    0.16 * ease(0.32, 0.8, t) +
    0.68 * ease(0.88, 1.22, t) -
    0.285 * ease(1.32, 1.62, t) +
    0.305 * ease(1.61, 1.88, t) -
    0.74 * ease(2.04, 2.58, t) +
    0.69 * ease(3.06, 3.36, t) -
    0.69 * ease(3.87, 4.43, t) -
    0.12 * ease(4.47, 4.88, t);
  return out.set(
    -0.41 + shift * d - 0.035 * circle,
    0,
    -0.12 * circle -
      0.17 * ease(2.12, 2.6, t) +
      0.078 * ease(2.85, 3.36, t) +
      0.092 * ease(3.93, 4.75, t),
  );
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
  // Beats are authored in whole milliseconds. Subtracting holds as
  // fractional seconds puts a seek to a decimal timestamp just before the final hit.
  let ms = clock * 1000;
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    if (!hits[i]) continue;
    const start = b.at * 1000;
    if (ms < start) break;
    if (ms <= start + b.hold * 1000) return b.at;
    ms -= b.hold * 1000;
  }
  return ms / 1000;
}
export function eventTime(i: number, hits: Contacts) {
  let ms = beats[i].at * 1000;
  for (let j = 0; j < i; j++) if (hits[j]) ms += beats[j].hold * 1000;
  return ms / 1000;
}
// A flat sweep, a rising arc and a straight thrust. The vertical scale
// stays at the authored reach so the three strokes meet the same opponent.
export function path(i: number, u: number, out: T.Vector3) {
  const k = u - beats[i].contact;
  if (i === 0) {
    const a = 4.55 * k;
    return out.set(0.12 + 0.88 * Math.cos(a), 0.448 + 0.04 * Math.sin(a), 0.83 * Math.sin(a));
  }
  if (i === 1) {
    const a = 3.42 * k;
    return out.set(
      0.12 + 0.88 * Math.cos(a),
      0.472 + (0.58 + 0.2 * Math.sin(a)) * Math.sin(a),
      -0.13 * Math.sin(a) + 0.26 * (1 - Math.cos(a)),
    );
  }
  return out.set(0.32 + 0.82 * u, 0.48 - 0.025 * (1 - u) ** 2, 0.018 * (1 - u));
}

export function measureContacts(
  settings: BrushSettings,
  dir: T.Vector3,
  points: T.Vector3[],
  hits: (T.Vector3 | null)[],
) {
  const along = 2.8 * dir.x - 0.41,
    across = -2.8 * dir.z;
  const thickness = 0.35 + 0.13 * settings.radius * settings.width;
  for (let i = 0; i < beats.length; i++) {
    // Include the shaft. Extending a cut past the target still hits it.
    const sideReach = i === 0 ? 0.28 : i === 1 ? 0.16 : 0;
    const gap = Math.hypot(
      Math.max(0, along - settings.radius),
      Math.max(0, Math.abs(across) - sideReach),
    );
    hits[i] = along > 0 && gap <= thickness ? points[i].set(along, beats[i].height, across) : null;
  }
}
