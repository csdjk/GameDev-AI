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
  // The kit needs its scene assets even when WebGL is unavailable.
  const scene = view?.manifest?.id ?? study?.id ?? (item.kind === "shader" ? item.scenes[0] : undefined);
  const ids = item.kind === "scene" ? item.programs : [item.id, ...(study?.programs ?? [])];
  const sources = ["website/unity/viewer.ts", "website/unity/shaders.ts", "website/unity/behaviors.ts",
    ...ids.filter(id => shaderInputs.has(id)).map(id => "website/unity/shaders/programs/" + id + ".unityshader")];
  if (item.kind === "scene") {
    const modules: Record<string,string[]> = {
      _BlurryRefraction: ["glass-subject","behaviors/multipass","behaviors/frosted-glass","behaviors/renderer"],
      Particle: ["behaviors/compute","behaviors/particle-flow","shaders-buffer"],
      MotionBlur: ["motion-drone","behaviors/screen","behaviors/drone-motion","behaviors/renderer"],
      EnergyBall: ["effect-samples","program-vfx","plasma","plasma-corona","study-stage","shaders-passes"],
      FlipBook: ["effect-samples","field-journal","journal-fold","journal-print","journal-turn","study-stage","shaders-passes"],
      Ghost: ["effect-samples","motion-study","spirit-fox","fox-shape","study-stage","shaders-passes"],
      WaterBottle: ["effect-samples","motion-study","elixir","study-stage","shaders-passes"],
    };
    if (item.name === "Ghost" || item.name === "WaterBottle") sources.push("website/rendering/field-input.ts");
    if (modules[item.name]) sources.push("website/rendering/subject-drag.ts",
      ...modules[item.name].map(path => "website/unity/" + path + ".ts"));
  }
  if (item.name === "cloth") sources.push("website/unity/program-stage.ts", "website/catalog/textile.ts");
  if (item.name === "Cloth") sources.push("website/unity/motion.ts", "website/unity/cloth-drape.ts",
    "website/catalog/cloth-contacts.ts", "website/catalog/textile.ts", "website/unity/effect-samples.ts");
  if (item.group === "FilmInterference" && item.name === "SimpleColorRamp")
    sources.push("website/unity/program-stage.ts", "website/unity/thin-film-preview.ts", "website/unity/glaze-finishes.ts", "website/catalog/lotus-bowl.ts");
  if (item.name === "DissolveEdgeColorBlendFromPoint")
    sources.push("website/unity/material-studies.ts", "website/unity/dissolve-surface.ts", "website/unity/geometry-presentation.ts");
  if (item.kind === "shader" && (item.name === "energyBallCenter" || item.name === "energyBallBack" ||
      (item.group === "Shader2D" && item.name === "fire"))) {
    sources.push("website/unity/program-stage.ts", "website/unity/program-vfx.ts");
    if (item.name === "fire") sources.push("website/unity/study-stage.ts");
    if (item.name === "energyBallCenter") sources.push("website/unity/shaders-passes.ts");
  }
  if (item.name === "DepthScan") sources.push("website/unity/scan-city.ts", "website/unity/post-playback.ts",
    ...(item.kind === "scene" ? ["website/unity/behaviors/screen.ts", "website/unity/behaviors/city-scan.ts"] : ["website/unity/program-image.ts"]));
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
    sources.push("website/unity/pool-waves.ts", "website/unity/pool-sun.ts", "website/unity/pool-optics.ts",
      "website/unity/pool-interaction.ts", "website/unity/pool-layers.ts", "website/unity/pool-bed.ts");
    body += "\n\n" + t(
      "Build three tiled entry steps with blue edges, two striped diving rings, a yellow toy submarine and two smooth pebbles. Keep the center clear. Use separate switches and size controls. Project the same refracted rays at half and full depth, blend by receiver depth and give the brightest lines a fine core. Cast shadows along the refracted sun and add contact shading at the floor. Place sparse drifting particles behind the water surface. Check that changing a ring's size changes its shadow and that switching it off removes both.",
      "池边放三级蓝边瓷砖台阶，池底摆放红蓝条纹潜水圈、黄色潜艇玩具和深浅两块卵石，中间留空。物体分别开关、调大小。同一束折射光分别投到半深处和池底，按受光点深度混合，最亮的光纹带细亮芯。物体沿折射后的阳光投影，贴地处补接触阴影。水中有少量缓慢漂移的微粒。放大潜水圈时投影应跟着变大，关掉潜水圈后投影也应消失。");
    body += "\n\n" + t(
      "Give each water layer a switch and independent controls. Scroll the original normal map in opposite directions over gentle mesh swells. Use a separate, slowly warped noise gradient to refract sunlight. Control caustic size, density, speed, contrast and softness independently of the surface ripples. Feed touch waves to both. Accumulate projected area ratios on the basin and shadow them under the props. Refract the view ray separately to the walls, floor or floating props and reject occluded samples. Add in-scattering, light shafts, GGX glints, wet edges, a meniscus, wakes, ballistic droplets and rising bubbles. Provide isolated buffer views. Turning off view refraction must leave the moving caustics on straight grout lines.",
      "各层独立开关和调参。网格轻微起伏，原始法线贴图双向滚动形成细波。另用缓慢扭曲的噪声梯度折射阳光，独立调整焦散的大小、密度、流速、明暗和柔和度。触碰产生的水波同时影响水面和焦散。以投射面积比累计池底、池壁与水下物体上的焦散，处理物体遮挡。单独计算视线折射与池壁、池底和漂浮物的交点，剔除被遮挡的取色。合成散射、光束、GGX 高光、湿润带、弯月面、尾流、抛物线水滴及上浮气泡。能查看各层中间结果。关闭视线折射后，笔直的砖缝上仍能看到流动的焦散。");
    body += "\n\n" + t(
      "Propagate taps and new stroke segments on a fixed-step GPU height field. Alternate two half-float textures, reflect waves at the walls and use the height gradient for surface normals. Keep a delayed wave response for contact foam.",
      "用两张半精度纹理交替更新水面高度。按固定时间步传播点按和新增划线产生的波纹，让波纹在池壁反射。用高度差计算水面法线，让接触泡沫稍晚回落。");
  }
  if (pool) body += "\n\n" + t(
    "Reproduce the tiled pool and buoyant props, pointer strokes and decaying wave packets. Perturb the normals before refraction, bend below-horizon reflection rays into the visible hemisphere, apply absorption only to transmitted light and blend in linear space with water F0 = 0.0204. Check overlapping ripples for black arcs.",
    "还原瓷砖水池和漂浮物，支持点按与连续划水、涟漪叠加和衰减。先扰动法线再折射，将低于水面的反射方向平滑修正到可见半球。仅透射光受水深吸收，以水面 F0 = 0.0204 在线性空间混合。检查波峰重叠时无黑弧。");
  if (pool) body += "\n\n" + t(
    "Generate two seamless 512×512 linear data textures with repeat wrapping and bilinear filtering. Store Perlin noise in R of one and two independent distortion channels in RG of the other. Remap RG to [−1, 1] and warp the scrolling noise UVs. Smoothstep the noise around the normalized contact distance times the cutoff. Keep the foam local and advect it with the same interaction waves.",
    "生成两张 512×512 无缝线性数据贴图，使用重复寻址和双线性过滤。第一张的 R 通道存柏林噪声，第二张的 RG 通道存两组独立扰动。将 RG 映射到 [−1, 1]，扭曲滚动的噪声 UV。以归一化交界距离乘阈值为中心，对噪声做 smoothstep 得到泡沫。限制接触范围，并用交互水波推动泡沫。");
  if (pool) body += "\n\n" + t(
    "Render a mirrored camera above-plane scene into a reusable linear reflection target with oblique clipping. Default to half-resolution and 30 Hz, reuse shadows, disturb projected reflection UVs with the final wave normal, and sample roughness from mip levels. Blend with environment reflection at the viewport edge. On the far deck, place a GPU-skinned humanoid playing Idle (Quinn if available) and a few geometric props.",
    "以镜像摄像机与斜切近裁剪面将水面以上场景渲染到可复用的线性反射纹理。默认半分辨率、30 Hz，复用阴影，按最终水波法线扰动投影 UV，使用 Mip 层级计算反射粗糙度，边缘回退环境反射。在对岸放置播放待机动作的 GPU 蒙皮人形角色（有 Quinn 时优先使用）和少量几何道具。");
  const parameters = view && Object.fromEntries(Array.from(view.parameters, ([material, fields]) =>
    [material, fields.map(field => ({ label: field.label, value: field.value }))]));
  if (item.path.endsWith("/SnowGround/SnowGround.unity")) {
    sources.push("website/unity/effect-samples.ts", "website/unity/behaviors/snow.ts",
      "website/unity/behaviors/snow-surface.ts", "website/unity/behaviors/snow-walker.ts",
      "website/unity/behaviors/snow-walker.css", "website/unity/behaviors/snow-powder.ts",
      "skills/instanced-grass/src/mouse-look.ts",
      "website/unity/behaviors/winter-grove.ts", "website/catalog/meadow-models.ts",
      "skills/instanced-grass/src/companions.ts", "skills/instanced-grass/src/quinn-rig.ts", "skills/instanced-grass/src/armor.ts",
      "skills/instanced-grass/src/quinn.ts", "website/public/models/Quinn.glb", "website/public/models/Quinn-SOURCE.md");
  } else if (item.kind === "scene" && item.name === "_BlurryRefraction") {
    sources.push("website/catalog/meadow-models.ts", "skills/instanced-grass/src/companions.ts", "skills/instanced-grass/src/quinn-rig.ts",
      "skills/instanced-grass/src/armor.ts", "skills/instanced-grass/src/quinn.ts",
      "website/public/models/Quinn.glb", "website/public/models/Quinn-SOURCE.md");
  } else if (view?.modelCreditURL && !view.previewModel) {
    sources.push("website/unity/study-character.ts", "website/catalog/preview-model.ts", "website/public/models/Quinn.glb");
    body += "\n\n" + t("Use Quinn.glb if available, otherwise a redistributable rigged humanoid. Fit its idle pose to the actor placement and preserve layers, materials and companion render passes.", "人形角色优先使用 Quinn.glb。缺少模型时使用可分发的带骨骼人形，按场景调整站姿位置与尺寸，保留渲染层、材质和配套渲染遍。");
  }
  if (view?.previewModel) sources.push("website/catalog/preview-model.ts", "website/catalog/preview-model-policy.ts", "website/catalog/local-preview-model.ts", "website/unity/geometry-character.ts", "website/catalog/surface-presets.ts");
  const characterStudy = (item.group === "ToonShading" && item.name !== "CartoonWater") || item.group === "OutLine" ||
    item.name === "PlanarShadow" || item.name === "Dissolve" || item.name === "DissolveEdgeColorBlendFromPoint";
  if (view?.previewModel || characterStudy) sources.push("website/unity/quinn-surface.ts");
  if (pool || view?.modelCreditURL || view?.previewModel || characterStudy || item.name === "SnowGround" ||
      item.name === "ShieldOutline" || item.name === "_BlurryRefraction") {
    sources.push("skills/instanced-grass/src/quinn-npr.ts", "skills/instanced-grass/src/quinn-style.ts", "skills/instanced-grass/src/quinn-maps.ts",
      "website/catalog/meadow-models.ts", "website/public/models/Quinn.glb", "website/public/models/Quinn-SOURCE.md");
  }
  const keys = view?.writeComparison ? ["compare", "compareAt"] : undefined;
  return { body, sources: [...new Set(sources)], state: { key: "unity:" + item.id, url, scene, parameters, maps: replacements, defaultPreview, model: view?.previewModel, keys } };
}
const shaderInputs = new Set(Object.keys(import.meta.glob("./shaders/programs/*.unityshader", { query: "?raw" }))
  .map(path => path.split("/").pop()!.split(".")[0]));
