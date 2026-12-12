import type { UrpKernel } from "./catalog";

// These passes sample only scene color. Depth, normals, motion/history and
// emissive-light studies keep their authored 3D subjects instead.
const imageKernels: ReadonlySet<UrpKernel> = new Set([
  "green", "tint", "gamma", "heavy", "chromatic", "blur",
]);

export function usesPostReferenceImage(kernel: UrpKernel): boolean {
  return imageKernels.has(kernel);
}
