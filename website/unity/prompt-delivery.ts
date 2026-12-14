import { foamDistortionId, foamNoiseId } from "./pool-inputs";
import { makeStudyPrompt } from "./effect-brief";
import { meadowSources } from "../catalog/effect-brief";
import { translate, type Locale } from "../language";
import type { Item, Program, Study } from "./index-types";
import type { View } from "./viewer";
import type { TextureReplacements } from "../ui/texture-replacements";

export function makeUnityDelivery(item: Item, study: Study | undefined, programs: ReadonlyMap<string, Program>,
    lang: Locale, url: URL, view?: View, output = "", suffix = "", replacements?: TextureReplacements, defaultPreview = false) {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  // A copied prompt still needs the source scene if WebGL is unavailable.
  const scene = view?.manifest?.id ?? study?.id ?? (item.kind === "shader" ? item.scenes[0] : undefined);
  const ids = item.kind === "scene" ? item.programs : [item.id, ...(study?.programs ?? [])];
  const sources = ["website/unity/viewer.ts", "website/unity/shaders.ts", "website/unity/behaviors.ts",
    ...ids.filter(id => shaderInputs.has(id)).map(id => "website/unity/shaders/programs/" + id + ".unityshader")];
  if (scene) sources.push("website/public/unity-assets/scenes/" + scene + ".json");
  if (item.kind === "scene" && (item.name === "Grass" || item.name === "Owerdraw"))
    sources.push("website/unity/behaviors/source-runtime.ts", ...meadowSources);
  const pool = ids.includes("0ecf53bc3ace8d843a1be8af31c67dc4");
  if (pool) sources.push("website/unity/pool-showcase.ts", "website/unity/pool-water.ts",
    "website/unity/behaviors/water-contact.ts", "website/water-impulses.ts", "website/ui/water-stroke.ts",
    "website/unity/pool-reflection.ts", "website/unity/pool-character.ts", "website/public/models/Quinn.glb",
    "website/unity/pool-inputs.ts", ...[foamNoiseId, foamDistortionId].map(id => "website/public/unity-assets/textures/" + id + ".png"));
  let body = makeStudyPrompt(item, study, programs, lang, view, output) + suffix;
  if (item.name === "Water_InteractionParticle") {
    sources.push("website/unity/pool-waves.ts");
    body += "\n\n" + t(
      "Propagate taps and new stroke segments on a fixed-step GPU height field. Alternate two half-float textures, reflect waves at the walls and use the height gradient for surface normals. Keep a delayed wave response for contact foam.",
      "用两张半精度纹理交替更新水面高度。按固定时间步传播点按和新增划线产生的波纹，让波纹在池壁反射。用高度差计算水面法线，让接触泡沫稍晚回落。");
  }
  if (pool) body += "\n\n" + t(
    "Reproduce the tiled pool and buoyant props, pointer strokes and decaying wave packets. Perturb the normals before refraction, bend below-horizon reflection rays into the visible hemisphere, apply absorption only to transmitted light and blend in linear space with water F0 = 0.0204. Check overlapping ripples for black arcs.",
    "还原瓷砖水池和漂浮物，支持点按与连续划水、涟漪叠加和衰减。先扰动法线再折射，将低于水面的反射方向平滑修正到可见半球。仅透射光受水深吸收，以水面 F0 = 0.0204 在线性空间混合。检查波峰重叠时无黑弧。");
  if (pool) body += "\n\n" + t(
    "Use LearnUnityShader CartoonWater's original PerlinNoise and WaterDistortion textures: scroll and distort the noise UV, normalize contact distance, multiply by the noise cutoff, then smoothstep the sampled noise. Keep the foam local and advect it with the same interaction waves.",
    "复用 LearnUnityShader CartoonWater 原始 PerlinNoise 和 WaterDistortion 贴图：滚动并扭曲噪声 UV，将归一化交界距离乘以噪声阈值，再用 smoothstep 计算泡沫。限制接触范围，并用交互水波推动泡沫。");
  if (pool) body += "\n\n" + t(
    "Render a mirrored camera above-plane scene into a reusable linear reflection target with oblique clipping. Default to half-resolution and 30 Hz, reuse shadows, disturb projected reflection UVs with the final wave normal, and sample roughness from mip levels. Blend with environment reflection at the viewport edge. Place the bundled GPU-skinned Quinn in Idle on the far deck with a few geometric props.",
    "以镜像摄像机与斜切近裁剪面将水面以上场景渲染到可复用的线性反射纹理。默认半分辨率、30 Hz，复用阴影，按最终水波法线扰动投影 UV，使用 Mip 层级计算反射粗糙度，边缘回退环境反射。岸边摆放内置 GPU 蒙皮的 Quinn（Idle）及少量几何道具。");
  const parameters = view && Object.fromEntries(Array.from(view.parameters, ([material, fields]) =>
    [material, fields.map(field => ({ label: field.label, value: field.value }))]));
  if (view?.modelCreditURL && !view.previewModel) {
    sources.push("website/unity/study-character.ts", "website/catalog/preview-model.ts", "website/public/models/Quinn.glb");
    body += "\n\n" + t("Use the bundled Quinn.glb for all humanoid scene inputs; fit its idle pose to the original actor placement, preserve layers, materials and companion render passes.", "所有人形场景输入使用附带的 Quinn.glb，将默认站姿适配原角色的位置与尺寸，保留渲染层、材质和配套渲染遍。");
  }
  if (view?.previewModel) sources.push("website/catalog/preview-model.ts", "website/catalog/preview-model-policy.ts", "website/catalog/local-preview-model.ts", "website/unity/geometry-character.ts", "website/catalog/surface-presets.ts");
  return { body, state: { key: "unity:" + item.id, url, scene, sources, parameters, maps: replacements, defaultPreview, model: view?.previewModel } };
}
const shaderInputs = new Set(Object.keys(import.meta.glob("./shaders/programs/*.unityshader", { query: "?raw" }))
  .map(path => path.split("/").pop()!.split(".")[0]));
