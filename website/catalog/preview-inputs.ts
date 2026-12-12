import type { UrpEntry, UrpKernel } from "../urp/catalog";

// Keep these predicates free of Three.js so we can request the right inputs
// while the renderer itself is still loading.
// These factories consume ordinary surface position/normal/UV inputs. Their
// companion passes and material presets remain intact when the input changes.
const modelKernels = new Set<UrpKernel>([
  "stocking", "diamond", "glint", "hex", "ice", "parallax", "polar",
  "flow", "aniso", "bands", "graph", "dither", "fur", "outline",
  "pbr", "cubeblur", "lookdev", "probe",
]);

export function usesUrpPreviewModel(item: Pick<UrpEntry, "kernel">) {
  // Depth-projected decals, analytic OIT planes, water, VAT and volumetric
  // proxies have dedicated input contracts and are not ordinary mesh materials.
  return modelKernels.has(item.kernel);
}

const nativeImageStudies = new Set([
  "vignette", "film-grain", "lens-distortion", "image-sharpening",
  "white-balance", "channel-mixer", "lift-gamma-gain", "color-curves", "color-grading-lut",
]);

/** Only image-space studies use the LDR reference; HDR/depth/temporal studies keep their scenes. */
export function usesNativePostReferenceImage(slug: string) {
  return nativeImageStudies.has(slug);
}
