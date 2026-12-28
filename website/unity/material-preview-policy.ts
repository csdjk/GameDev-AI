import { unityCategory } from "../catalog/effect-tags";
import { usesUnityImageReference } from "./reference-input";
import type { Item } from "./index-types";

const geometryScene = "9457c91a0a778504481140a5f7f51081";
const comparisonKinds = ["GeometryShader1", "GeometryShader2", "GeometryShader3"];
export function usesAnimatedGeometryCharacter(item: Item) {
  return item.id === geometryScene ||
    (item.kind === "shader" && item.group === "GeometryShader" && comparisonKinds.includes(item.name));
}

// These renderers consume a screen, a volume proxy, or coordinated scene
// geometry. Their existing subject is part of the algorithm rather than a
// surface to which another mesh can be assigned.
const sceneInputs = new Set([
  "Board", "010_billboard", "ImageSquenceAnim", "007_imageSquenceAnimation",
  "FlipBook", "flipBook", "Mirror", "MirrorGroundStencil", "PerlinNoiseMirror",
  "GuiPaiQiGong", "ScreenCapture", "WaterBottle", "CartoonWater",
  "RayMarching", "halfSphere", "airflow", "vertexAnim", "vertexAndUvAnim",
  "SDF", "TextureSDF", "XRay", "OutLine_EdgeDetection", "OutLine_PostProcess", "OutLine_DepthShield",
]);
export function usesMaterialPreview(item: Item) {
  if (item.kind === "compute" || usesUnityImageReference(item)) return false;
  if (item.kind === "scene" && item.path.includes("/OutLine/PostProcess/")) return false;
  if (usesAnimatedGeometryCharacter(item) || item.name === "PlanarShadow") return true;
  if (item.kind === "shader" && (item.name === "DissolveEdgeColorBlendFromPoint" || item.name === "XRay")) return true;
  if (sceneInputs.has(item.name)) return false;
  if (/^(?:\d+_)?(?:BrightnessSaturationAndContrast|EdgeDetection|MotionBlur|GaussBlur|GaussianBlur)/i.test(item.name))
    return false;
  if (["GeometryShader", "OutLine", "SubsurfaceScattering", "Reflections"].includes(item.group)) return true;
  return unityCategory(item) === "material";
}
