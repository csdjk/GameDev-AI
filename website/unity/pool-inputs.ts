import type { UnitySceneManifest, UnityTexture } from "../unity-assets/types";

// Reuse the exact exported inputs from LearnUnityShader/CartoonWater.
// Gamma Unity samples these scalar masks as encoded bytes, not linear colors.
export const foamNoiseId = "e182ac5d3b797044fb29f3fa2acc3708_2800000";
export const foamDistortionId = "c53bb6b8c40b02141be3fdec5cc582e9_2800000";
const foamTexture = (id: string, name: string): UnityTexture => ({
  id, name, source: "Assets/Scenes/ToonShading/CartoonWater/Textures/" + name + ".png",
  file: "textures/" + id + ".png", original: true, normal: false, sRGB: false,
  shape: "Tex2D", wrapU: "Repeat", wrapV: "Repeat", filter: "Bilinear", aniso: 1, width: 512, height: 512,
});
export function withPoolFoamTextures(archive: UnitySceneManifest): UnitySceneManifest {
  if (!/^Water_InteractionParticle2?$/.test(archive.name)) return archive;
  const inputs = [foamTexture(foamNoiseId, "PerlinNoise"), foamTexture(foamDistortionId, "WaterDistortion")];
  return { ...archive, textures: [...archive.textures, ...inputs.filter(t => !archive.textures.some(a => a.id === t.id))] };
}
