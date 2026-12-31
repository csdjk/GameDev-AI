import filmMethods from "../content/film-methods.json" with { type: "json" };
import type { Text } from "./data";

export const categories: Record<string, Text> = {
  material: { en: "Materials", zh: "材质" },
  lighting: { en: "Lighting", zh: "光照" },
  "post-process": { en: "Post effects", zh: "后处理" },
  simulation: { en: "Simulation", zh: "模拟" },
  rendering: { en: "Rendering", zh: "渲染技术" },
  vfx: { en: "VFX", zh: "特效" },
  "game-feel": { en: "Game feel", zh: "游戏手感" },
  performance: { en: "Performance", zh: "性能" },
  tool: { en: "Tools", zh: "开发工具" },
};

export type EffectTagSource = {
  collection: string;
  kind: string;
  group: string;
  category: string;
  slug: string;
  path: string;
  kernel?: string;
};

const groupCategories: Record<string, string[]> = {
  simulation: ["AnimationSimulation"],
  lighting: ["Lighting", "Shadows", "Reflections", "RayTracing", "SubsurfaceScattering"],
  "post-process": ["CommandBuffer", "ScreenEffect", "ToneMapping"],
  performance: ["GPUInstance", "ShaderOptimization"],
  tool: ["TexturePainter", "PrefabPainter", "RenderDoc", "ShaderGUI", "LcL-Tools-Unity"],
  vfx: ["Water", "ShaderToy", "OutLine", "Shader2D", "Mask", "Stencil", "GeometryShader"],
  rendering: ["Depth", "Graphics", "ComputeShader", "Projection", "Test", "TessellShader", "ddxddy", "TextureSamplerState"],
};
export function unityCategory(item: { name: string; group: string }): string {
  if (item.group === "AnimationSimulation" && item.name === "cloth") return "material";
  if (/dissolve|energy|wave|ghost|flowmap|distortion|particle|fire|spacewarps/i.test(item.name)) return "vfx";
  return Object.entries(groupCategories).find(([, groups]) => groups.includes(item.group))?.[0] ?? "material";
}
export function urpGroup(path: string): string {
  if (/^Assets\/(CommonRaw|Plugins)\//.test(path)) return "bundled";
  return path.match(/^Assets\/(?:Scenes|Shaders|Scripts)\/([^/]+)\//)?.[1] ?? "shared";
}

const label = (zh: string, en: string): Text => ({ zh, en });
const topics = {
  "ambient-occlusion": label("环境遮蔽", "Ambient occlusion"),
  "screen-space": label("屏幕空间", "Screen space"),
  reflections: label("反射", "Reflections"),
  refraction: label("折射", "Refraction"),
  transparency: label("透明合成", "Transparency"),
  depth: label("深度", "Depth"),
  stencil: label("模板测试", "Stencil testing"),
  blur: label("模糊", "Blur"),
  "depth-of-field": label("景深", "Depth of field"),
  "motion-blur": label("运动模糊", "Motion blur"),
  "color-grading": label("颜色分级", "Color grading"),
  "chromatic-aberration": label("镜头色差", "Chromatic aberration"),
  outline: label("描边", "Outlines"),
  color: label("色彩", "Color"),
  shadows: label("阴影", "Shadows"),
  volumetrics: label("体积渲染", "Volumetrics"),
  "global-illumination": label("全局光照", "Global illumination"),
  "light-probes": label("光照探针", "Light probes"),
  "ray-tracing": label("光线追踪", "Ray tracing"),
  "ray-marching": label("光线步进", "Ray marching"),
  pbr: label("物理着色", "Physically based shading"),
  highlights: label("高光", "Specular highlights"),
  anisotropy: label("各向异性", "Anisotropy"),
  fresnel: label("菲涅尔", "Fresnel"),
  "thin-film": label("薄膜干涉", "Thin-film interference"),
  iridescence: label("虹彩", "Iridescence"),
  "subsurface-scattering": label("次表面散射", "Subsurface scattering"),
  matcap: label("材质捕捉", "MatCap"),
  normals: label("法线", "Normals"),
  water: label("水体", "Water"),
  ripples: label("涟漪", "Ripples"),
  "particle-system": label("粒子", "Particles"),
  terrain: label("地表", "Terrain"),
  weather: label("天气", "Weather"),
  clouds: label("云层", "Clouds"),
  vegetation: label("植被", "Vegetation"),
  fur: label("毛发", "Hair & fur"),
  character: label("角色", "Characters"),
  cloth: label("布料", "Cloth"),
  animation: label("动画", "Animation"),
  deformation: label("形变", "Deformation"),
  toon: label("风格化着色", "Stylized shading"),
  "shell-rendering": label("多层壳体", "Shell rendering"),
  tessellation: label("曲面细分", "Tessellation"),
  "gpu-instancing": label("实例化", "Instancing"),
  geometry: label("几何", "Geometry"),
  "geometry-shader": label("几何着色器", "Geometry shader"),
  mapping: label("纹理映射", "Texture mapping"),
  parallax: label("视差", "Parallax"),
  sampling: label("纹理采样", "Texture sampling"),
  "flow-map": label("流向图", "Flow maps"),
  masking: label("遮罩", "Masking"),
  noise: label("噪声", "Noise"),
  dissolve: label("溶解", "Dissolve"),
  distortion: label("扭曲", "Distortion"),
  "distance-field": label("距离场", "Distance fields"),
  procedural: label("程序化生成", "Procedural generation"),
  painting: label("笔刷绘制", "Painting"),
  baking: label("烘焙", "Baking"),
  compute: label("GPU 计算", "GPU compute"),
  "command-buffer": label("命令缓冲", "Command buffers"),
  projection: label("投影", "Projection"),
  "anti-aliasing": label("抗锯齿", "Anti-aliasing"),
  exposure: label("曝光", "Exposure"),
  lens: label("镜头", "Lens"),
  sharpening: label("锐化", "Sharpening"),
  grain: label("胶片颗粒", "Film grain"),
  "2d": label("二维", "2D"),
  bloom: label("泛光", "Bloom"),
  "depth-peeling": label("深度剥离", "Depth peeling"),
  "point-lights": label("点光源", "Point lights"),
  debugging: label("渲染调试", "Render debugging"),
  "look-dev": label("材质检视", "Look development"),
  "shader-graph": label("节点材质", "Shader Graph"),
  shader: label("着色器", "Shader"),
  "compute-shader": label("计算着色器", "Compute Shader"),
  "built-in": label("来源：Unity 内置", "Source: Unity Built-in"),
  threejs: label("Three.js", "Three.js"),
  urp: label("来源：Unity URP", "Source: Unity URP"),
  interaction: label("交互", "Interaction"),
  fundamentals: label("着色基础", "Shading fundamentals"),
  sprites: label("精灵图", "Sprites"),
  fire: label("火焰", "Fire"),
  dithering: label("抖动量化", "Dithering"),
  "rim-light": label("边缘光", "Rim lighting"),
  springs: label("弹簧系统", "Spring systems"),
  "tone-mapping": label("色调映射", "Tone mapping"),
  "edge-detection": label("边缘检测", "Edge detection"),
  energy: label("能量特效", "Energy effects"),
  movement: label("角色移动", "Character movement"),
};
export const effectTagLabels: Readonly<Record<string, Text>> = {
  ...categories,
  ...topics,
};

type Topic = keyof typeof topics;
type Tag = Topic | "material" | "lighting" | "post-process" | "simulation" |
  "rendering" | "vfx" | "game-feel" | "performance" | "tool";
type TagsBySource = Readonly<Record<string, readonly Tag[]>>;

// Each URP kernel has a documented recipe. Use it even for generically named source files.
const urpKernels: TagsBySource = {
  aniso: ["anisotropy", "highlights"],
  bake: ["baking", "mapping"],
  bands: ["toon"],
  blur: ["blur", "screen-space"],
  calibrator: ["color", "look-dev"],
  chromatic: ["chromatic-aberration", "distortion", "color", "screen-space"],
  cloudshell: ["clouds", "shell-rendering"],
  coords: ["depth", "screen-space"],
  crack: ["distance-field", "distortion"],
  cubeblur: ["reflections", "blur"],
  decal: ["projection", "screen-space", "depth", "post-process"],
  depth: ["depth", "screen-space"],
  diamond: ["refraction", "fresnel"],
  dispatch: ["compute"],
  dither: ["dithering", "screen-space"],
  face: ["character", "shadows", "distance-field", "toon"],
  fire: ["fire", "noise"],
  flow: ["distortion", "animation", "mapping"],
  fur: ["fur", "shell-rendering"],
  gamma: ["color"],
  glint: ["highlights"],
  gradient: ["color"],
  graph: ["shader-graph", "mapping"],
  grass: ["vegetation", "gpu-instancing", "deformation", "interaction"],
  green: ["color", "screen-space"],
  hbao: ["ambient-occlusion", "screen-space", "depth", "post-process"],
  heavy: ["post-process", "color"],
  height: ["baking", "terrain"],
  hex: ["procedural", "geometry"],
  ice: ["reflections", "parallax"],
  lightning: ["procedural", "energy"],
  lookdev: ["look-dev", "material"],
  oit: ["transparency"],
  outline: ["outline", "geometry"],
  paintcan: ["shader-graph", "animation", "mapping"],
  parallax: ["parallax", "mapping"],
  pbr: ["pbr", "highlights"],
  planar: ["reflections", "projection"],
  polar: ["mapping"],
  probe: ["global-illumination", "light-probes"],
  rain: ["weather", "animation"],
  rim: ["rim-light", "screen-space", "depth", "post-process"],
  ripple: ["water", "ripples"],
  sdf: ["distance-field"],
  shafts: ["volumetrics", "screen-space", "post-process"],
  skin: ["animation", "deformation"],
  sspr: ["reflections", "screen-space", "depth", "post-process"],
  ssr: ["reflections", "screen-space", "depth", "post-process"],
  stocking: ["cloth", "character", "fresnel"],
  taa: ["anti-aliasing", "screen-space"],
  tint: ["color", "screen-space"],
  tree: ["vegetation", "gpu-instancing", "deformation"],
  vat: ["animation", "baking"],
  volume: ["clouds", "volumetrics", "ray-marching"],
  wet: ["weather", "ripples", "water"],
  workshop: ["look-dev"],
  worley: ["noise", "procedural"],
};

// Variants with a different subject from the main recipe use their original filenames.
const urpVariants: Record<string, TagsBySource> = {
  cloudshell: { "ToonCloud.shader": ["clouds", "toon"] },
  flow: {
    "RenderDoc.unity": ["cloth", "dissolve", "fire"],
    "FireCloth.shader": ["cloth", "dissolve", "fire"],
  },
  fur: { "SimpleFurInstance.shader": ["fur", "shell-rendering", "gpu-instancing"] },
  oit: {
    "OIT.unity": ["transparency", "depth-peeling", "depth"],
    "OIT_DepthPeelingBlit.shader": ["transparency", "depth-peeling", "depth"],
    "OIT_DepthPeelingObject.shader": ["transparency", "depth-peeling", "depth"],
  },
  probe: {
    "PRTGI.unity": ["global-illumination", "look-dev"],
    "SceneLitTest.shader": ["global-illumination", "look-dev"],
  },
  ripple: { "TillingCircle.shader": ["masking", "procedural"] },
  ssr: { "OnlyDepthNormal.shader": ["normals", "depth", "screen-space", "debugging"] },
  sspr: { "ScreenSpacePlanarReflection.compute": ["reflections", "screen-space", "depth", "compute"] },
};

// Unity folders name the subject of a study; filenames distinguish its individual techniques.
const unityGroups: TagsBySource = {
  AnimationSimulation: ["deformation"],
  Anisotropy: ["anisotropy", "highlights"],
  Character: ["character"],
  CommandBuffer: ["command-buffer"],
  ComputeShader: ["compute"],
  ddxddy: ["screen-space"],
  Depth: ["depth"],
  FilmInterference: ["iridescence"],
  GeometryShader: ["geometry", "geometry-shader"],
  GPUInstance: ["gpu-instancing"],
  Graphics: ["geometry"],
  IntertorMapping: ["parallax", "mapping"],
  Mask: ["masking"],
  Matcap: ["matcap"],
  Models: ["character"],
  Noise: ["noise", "procedural"],
  OutLine: ["outline"],
  ParallaxMapping: ["parallax", "mapping"],
  PBR: ["pbr"],
  PrefabPainter: ["painting"],
  Projection: ["projection"],
  RayTracing: ["ray-tracing"],
  Reflections: ["reflections"],
  RenderDoc: ["debugging"],
  ScreenEffect: ["screen-space"],
  SDF: ["distance-field"],
  Shader2D: ["2d"],
  ShaderGUI: ["material"],
  ShaderOptimization: ["debugging"],
  ShaderToy: ["procedural"],
  Shadows: ["shadows"],
  Stencil: ["stencil"],
  SubsurfaceScattering: ["subsurface-scattering"],
  TessellShader: ["tessellation"],
  TexturePainter: ["painting", "mapping"],
  TextureSamplerState: ["sampling"],
  ToneMapping: ["tone-mapping", "color"],
  ToonShading: ["toon"],
  TriplanarMapping: ["mapping"],
  ViewSampleTexture: ["mapping", "sampling"],
  Water: ["water"],
};

const unityNames: ReadonlyArray<readonly [RegExp, readonly Tag[]]> = [
  [/water[_-]interaction|waterring|clickwave|waterwave/i, ["water", "ripples"]],
  [/particle|particl$/i, ["particle-system"]],
  [/cartoonwater|river|waterbottle|^sea$/i, ["water"]],
  [/stylizedwater|cartoonwater|pencilsketch|toon/i, ["toon"]],
  [/snowground/i, ["terrain", "deformation"]],
  [/cloth/i, ["cloth"]],
  [/massspring/i, ["springs"]],
  [/grass/i, ["vegetation"]],
  [/hair/i, ["fur"]],
  [/toon(body|face|hair)|yuanshen/i, ["character"]],
  [/pbr/i, ["pbr"]],
  [/matcap/i, ["matcap"]],
  [/anisotrop/i, ["anisotropy", "highlights"]],
  [/fresnel/i, ["fresnel"]],
  [/reflect|mirror/i, ["reflections"]],
  [/refract|glass/i, ["refraction"]],
  [/depthfiled|depthoffield/i, ["depth-of-field", "depth", "post-process"]],
  [/motionblur/i, ["motion-blur", "post-process"]],
  [/brightnesssaturationandcontrast|ui-oldphoto/i, ["color-grading", "color"]],
  [/blur|depthfiled/i, ["blur"]],
  [/edgedetection|edge_ddxddy/i, ["edge-detection"]],
  [/outline/i, ["outline"]],
  [/(?:_SSS$|^ScreenSpaceSSS|^FastSSS|subface)/i, ["subsurface-scattering"]],
  [/screenspace|postprocess/i, ["screen-space"]],
  [/^(ScreenSpaceSSS|OutLine_PostProcess|OutLine_EdgeDetection|GaussianBlur_qianmo)$/i, ["post-process", "screen-space"]],
  [/bake|lightmap/i, ["baking"]],
  [/lightprobe|shadesh/i, ["light-probes"]],
  [/fastvolumelight/i, ["volumetrics"]],
  [/shadow/i, ["shadows"]],
  [/pointlight/i, ["point-lights"]],
  [/diffuse|specular|forwardrendering|learnShader1/i, ["lighting"]],
  [/rampTexture$/i, ["color", "sampling"]],
  [/rampTextureMask/i, ["highlights", "normals"]],
  [/ghost/i, ["transparency", "animation"]],
  [/bloom/i, ["bloom"]],
  [/frameTest/i, ["debugging"]],
  [/specular/i, ["highlights"]],
  [/color(space|gradation)|brightness|hsv|^color$|vertexcolor|purecolor/i, ["color"]],
  [/shield|energy|guipaiqigong/i, ["energy"]],
  [/diss?olv|disolve/i, ["dissolve", "masking"]],
  [/mask|alphatest/i, ["masking"]],
  [/alphablend|unlitblend/i, ["transparency"]],
  [/distortion|spacewarps|glitch/i, ["distortion"]],
  [/^fire$/i, ["fire"]],
  [/flowmap/i, ["flow-map", "mapping"]],
  [/squenceanim/i, ["sprites", "animation"]],
  [/^flipbook$/i, ["deformation", "animation"]],
  [/billboard|^board$/i, ["sprites"]],
  [/rotateuv|uvanim|scrolling|uvshader/i, ["mapping", "animation"]],
  [/uvscaleshader/i, ["mapping", "distortion"]],
  [/rotatevertex|rotation(vertex)?$|vertexanim/i, ["deformation", "animation"]],
  [/bumped|normal|tangent/i, ["normals"]],
  [/dithering/i, ["dithering"]],
  [/interleavedgradientnoise|perlinnoise|^rand$/i, ["noise"]],
  [/raymarch/i, ["ray-marching"]],
  [/depth/i, ["depth"]],
  [/stencil/i, ["stencil"]],
  [/sdf/i, ["distance-field"]],
  [/shadergui|lclgui/i, ["material"]],
  [/drawcall|owerdraw|^lod$|frustumculling/i, ["performance"]],
  [/screen(captrue|capture)/i, ["screen-space"]],
  [/paint|brush/i, ["painting"]],
  [/ilsand|mipmap/i, ["sampling"]],
];

const skills: TagsBySource = {
  "fxaa": ["anti-aliasing", "screen-space"],
  "msaa": ["anti-aliasing", "rendering"],
  "smaa": ["anti-aliasing", "screen-space"],
  "vignette": ["lens", "screen-space"],
  "film-grain": ["grain", "noise"],
  "lens-distortion": ["lens", "distortion"],
  "panini-projection": ["lens", "screen-space", "rendering"],
  "white-balance": ["color-grading", "color", "screen-space"],
  "lift-gamma-gain": ["color-grading", "color", "screen-space"],
  "color-curves": ["color-grading", "color", "screen-space"],
  "color-grading-lut": ["color-grading", "color", "sampling"],
  "auto-exposure": ["exposure", "lighting", "screen-space"],
  "lens-flare": ["lens", "lighting", "screen-space"],
  "image-sharpening": ["sharpening", "screen-space"],
  "coyote-time": ["movement", "character"],
  "flow-map": ["flow-map", "mapping"],
  "fresnel-rim": ["fresnel", "lighting"],
  "ink-slash": ["animation", "particle-system", "game-feel"],
  "parallax-foil": ["parallax", "iridescence", "reflections", "animation"],
  "instanced-grass": ["vegetation", "gpu-instancing"],
  "matcap-lookdev": ["matcap", "look-dev"],
  "mesh-painter": ["painting", "mapping"],
  "frost-shatter": ["refraction", "animation", "particle-system"],
  "rift-strike": ["energy", "distortion", "particle-system"],
  "rose-aegis": ["geometry", "procedural", "game-feel"],
  "basalt-tide": ["fire", "noise", "particle-system"],
  "molten-cleave": ["geometry", "animation", "deformation"],
  "rose-shafts": ["volumetrics", "ray-marching", "procedural"],
  "tidal-lance": ["water", "refraction", "particle-system"],
  "prism-shockwave": ["energy", "particle-system", "noise", "gpu-instancing"],
  "lava-flow": ["fire", "noise", "deformation"],
  "crimson-cross": ["animation", "game-feel", "particle-system"],
  "tide-cut": ["animation", "game-feel", "particle-system"],
  "water-strike": ["animation", "water", "particle-system", "game-feel"],
  "thunder-flash": ["animation", "energy", "particle-system", "game-feel"],
  "rising-flame": ["animation", "fire", "distance-field", "particle-system", "game-feel"],
  "perfect-parry": ["game-feel", "animation", "particle-system"],
  "leaf-cyclone": ["particle-system", "animation", "deformation"],
  "astral-seal": ["energy", "procedural", "animation"],
  "mirror-fracture": ["reflections", "refraction", "deformation"],
  "ember-brand": ["fire", "dissolve", "noise"],
  "meteor-fall": ["fire", "particle-system", "deformation"],
  "vfx-black-hole": ["distortion", "procedural", "particle-system"],
  "vfx-colorful-big-explosion": ["particle-system", "iridescence", "animation"],
  "vfx-dark-lightning": ["energy", "noise", "particle-system"],
  "vfx-dark-pillar-burst": ["energy", "deformation", "procedural"],
  "vfx-dimensional-rend": ["reflections", "refraction", "deformation"],
  "vfx-portal": ["particle-system", "distortion", "dissolve"],
  "rainbow-black-hole": ["energy", "particle-system", "distortion", "gpu-instancing"],
  "mesh-particles": ["particle-system", "animation", "deformation"],
  "sdf-particle-collision": ["particle-system", "distance-field", "simulation"],
  "software-rasterizer": ["fundamentals", "depth", "debugging"],
  "fog-of-war": ["masking", "terrain", "interaction"],
  "shader-variant-stripping": ["shader", "performance", "debugging", "interaction"],
  "noise-dissolve": ["dissolve", "masking", "noise"],
  "thin-film": ["thin-film", "iridescence"],
  "triplanar-mapping": ["mapping"],
};
function unityTopics(item: EffectTagSource): string[] {
  if (item.group === "FilmInterference") {
    const film = filmMethods.find(method => method.name === item.slug);
    if (film) return film.tags;
  }
  // This standalone compute file outputs bitwise pixel coordinates despite its source name.
  if (item.path.endsWith("/ComputeShader/Particle.compute")) return ["compute"];
  const tags = [...(unityGroups[item.group] ?? [])];
  for (const [pattern, matches] of unityNames) {
    if (pattern.test(item.slug)) tags.push(...matches);
  }
  if (item.group === "Test") tags.push("debugging");
  if (item.group === "ScreenEffect" && item.slug !== "OcclusionDissolve") tags.push("post-process");
  if (item.group === "LearnShader" && item.path.includes("/LearnShader3/")) tags.push("post-process", "screen-space");
  if (item.path.includes("/OutLine/PostProcess/")) tags.push("post-process", "screen-space");
  if (item.path.endsWith("/UvAnimation/wave.shader")) tags.push("animation", "deformation");
  if (item.path.includes("/GuiPaiQiGong/")) tags.push("energy");
  if (item.path.includes("/Test/DrawcallTest/")) tags.push("performance");
  if (item.group === "LcL-Tools-Unity" && !tags.length) tags.push("debugging");
  if (!tags.length) tags.push("fundamentals");
  return tags;
}

// Keep source and engine metadata searchable without listing them as effect tags.
export function isDisplayTag(id: string) {
  return id !== "built-in" && id !== "urp" && id !== "threejs";
}

export function effectTagIds(item: EffectTagSource): string[] {
  const kernel = item.kernel ?? "";
  const file = item.path.split("/").pop() ?? "";
  const tags = item.collection === "urp" ? [...(urpVariants[kernel]?.[file] ?? urpKernels[kernel] ?? [])]
    : item.collection === "unity" ? unityTopics(item)
    : [...(skills[item.slug] ?? [])];
  if (item.collection === "urp" && (kernel === "ripple" || kernel === "wet")) tags.push("interaction");
  if (item.collection === "unity" && (
    /\/Water\/Water_InteractionParticle2?\/|\/ScreenEffect\/WaterWave\//i.test(item.path) ||
    (item.kind === "scene" && ["PrefabPainter", "TexturePainter"].includes(item.group))
  )) tags.push("interaction");
  if (item.collection === "skills" && ["coyote-time", "mesh-painter"].includes(item.slug)) tags.push("interaction");
  if (item.kind === "graph") tags.push("shader-graph");
  if (item.kind === "shader") tags.push("shader");
  if (item.kind === "compute") tags.push("compute-shader", "compute");
  tags.push("threejs");
  if (item.collection === "unity") tags.push("built-in");
  if (item.collection === "urp") tags.push("urp");
  return [...new Set([item.category, ...tags])];
}
