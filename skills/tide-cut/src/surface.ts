// The near shore is slightly raked towards the viewer. Use a single signed
// height for the sword wakes, the breaking wave and the free ballistic spray.
const originZ = 5.8,
  drop = 2.39;
export const slope = 0.105;

export const aboveLake = (y: number, z: number) =>
  y + drop + slope * (z - originZ);
export const lakePlane = `(world.y+${drop}+${slope}*(world.z-${originZ}))`;

// Positive, descending root of height + speed * t - gravity / 2 * t².
// A negative discriminant means the entire arc lies under the water.
export function landing(
  y: number,
  z: number,
  vy: number,
  vz: number,
  gravity: number,
) {
  const speed = vy + slope * vz;
  const discriminant = speed * speed + 2 * gravity * aboveLake(y, z);
  return discriminant < 0 ? -1 : (speed + Math.sqrt(discriminant)) / gravity;
}
