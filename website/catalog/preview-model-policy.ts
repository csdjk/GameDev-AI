import type { BuiltinPreviewModelId } from "./preview-model-options";
import type { Item } from "../unity/index-types";
import type { UrpEntry, UrpKernel } from "../urp/catalog";

// Only material-surface previews use these defaults. Scene effects keep their
// authored geometry and interactions. Match technical inputs, not translations.
export function defaultUnityPreviewModel(item: Pick<Item, "name" | "group">): BuiltinPreviewModelId {
  const { name, group } = item;
  if (name === "DissolveEdgeColorBlendFromPoint") return "quinn";
  if (group === "SubsurfaceScattering" || name === "PBR_SSS" || name === "SimpleMatcap") return "vessel";
  if (/^(?:GeometryShader[123]?|Geometry_hair|Geometry_particl)$/i.test(name)) return "quinn";
  if (group === "OutLine" && /_Shield$/i.test(name)) return "quinn";
  if (/Shield/i.test(name)) return "sphere";
  if (group === "OutLine") return "quinn";
  if (/Anisotrop/i.test(name)) return "cloth";
  if (/Cloth|Silk|Velvet|Fabric/i.test(name)) return "cloth";
  if (/uvAnimation|Scrolling|uvShader/i.test(name)) return "cylinder";
  if (/InteriorMapping/i.test(name)) return "plane";
  if (/Triplanar/i.test(name)) return "cube";
  if (group === "FilmInterference" && name === "SimpleColorRamp") return "vessel";
  if (/SimpleWindow|ColorRamp/i.test(name)) return "plane";
  if (/Dither/i.test(name)) return "sphere";
  if (/Glass|Reflection|Refraction|Fresnel|Matcap|FilmInterference|PBR|Specular|SkyCubemap/i.test(name)) return "sphere";
  if (group === "GeometryShader" || group === "OutLine" || group === "ToonShading") return "quinn";
  return "sphere";
}

const urpDefaults: Partial<Record<UrpKernel, BuiltinPreviewModelId>> = {
  stocking: "capsule", diamond: "gem", ice: "cube", glint: "sphere",
  hex: "plane", parallax: "plane", polar: "plane", flow: "plane",
  aniso: "cloth", bands: "sphere", graph: "sphere", dither: "plane",
  fur: "capsule", outline: "quinn", pbr: "sphere", cubeblur: "sphere",
  lookdev: "sphere", probe: "sphere",
};

export function defaultUrpPreviewModel(item: Pick<UrpEntry, "kernel" | "variant">): BuiltinPreviewModelId {
  if (item.kernel === "flow" && item.variant === 1) return "cloth";
  if (item.kernel === "aniso" && item.variant === 1) return "cylinder";
  return urpDefaults[item.kernel] ?? "sphere";
}
