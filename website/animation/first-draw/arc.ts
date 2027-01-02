import { Vector3 } from "three";

export const length = 1.028;
export const radius = 9.25;
export function arcAt(s: number, out: Vector3) {
  const a = s / radius;
  return out.set(radius * Math.sin(a), radius * (1 - Math.cos(a)), 0);
}
