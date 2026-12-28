import { cardMediaURL } from "./card-media";
import filmMethods from "../content/film-methods.json";
import { applyCardOverride, savedCard } from "./card-overrides";
import type { urpGalleryIndex } from "../urp/catalog";
import {
  base,
  categories,
  entries,
  entryScore,
  lang,
  t,
  score,
  type Entry,
  type Text,
} from "./data";
import type { Item } from "../unity/index-types";
import { splitName, studyEnglishName, studyName } from "./study-names";
import { caseURL } from "./study-route";
import { effectNameAliases, techniqueScore } from "./effect-names";
import { effectTagIds, effectTagLabels, unityCategory, urpGroup } from "./effect-tags";

type UnityCardRow = Pick<Item, "id" | "kind" | "name" | "group" | "path"> & { shaderName?: string };
type UnityCardIndex = { groups: Record<string, string>; items: UnityCardRow[] };

export type Collection = "skills" | "unity" | "urp" | "community";
export type GalleryItem = {
  id: string;
  collection: Collection;
  kind: string;
  group: string;
  groupLabel: string;
  slug: string;
  title: Text;
  summary: Text;
  aliases: { zh: string[]; en: string[] };
  category: string;
  tags: string[];
  path: string;
  href: string;
  image: string;
  clip?: string;
  contribution?: { byline: string; terms: string };
  entry?: Entry;
  kernel?: string;
  terms?: string[];
};
export const collectionNames: Record<Collection, Text> = {
  community: { zh: "投稿", en: "Contributions" },
  skills: { zh: "精选 Skill", en: "Packaged skills" },
  unity: {
    zh: "Three.js · Unity 内置管线案例",
    en: "Three.js · Unity Built-in studies",
  },
  urp: { zh: "Three.js · URP 案例", en: "Three.js · URP studies" },
};
export const kindNames: Record<string, Text> = {
  skill: { zh: "独立 Skill", en: "Skill" },
  scene: { zh: "场景", en: "Scene" },
  shader: { zh: "着色器", en: "Shader" },
  compute: { zh: "计算程序", en: "Compute" },
  graph: { zh: "节点材质", en: "Shader graph" },
};
const topics: [RegExp, string, string][] = [
  [
    /FixIlsandEdges/i,
    "并排查看原始图集与扩边后的纹素，比较 UV 岛的轮廓。",
    "Compare the input atlas and its padded UV island borders side by side.",
  ],
  [
    /MarkIlsands|PaintTest/i,
    "查看三角形按 UV 展开后在图集内的覆盖区域。",
    "Inspect the triangle coverage rasterized in UV space.",
  ],
  [
    /cloth|massspring/i,
    "布面或弹簧在重力和约束作用下随时间改变形状。",
    "Watch the surface deform under gravity and spring constraints.",
  ],
  [
    /snowground/i,
    "在雪面上观察表面位移和积雪形状。",
    "Inspect displacement and the profile of the snow surface.",
  ],
  [
    /thinfilm|filminterference|pbrfilm/i,
    "转动视角，观察表面随角度变化的干涉色。",
    "Orbit the surface to see thin-film colors shift with the view angle.",
  ],
  [
    /anisotropy/i,
    "观察亮斑沿表面纹理方向拉伸的形状。",
    "Inspect highlights stretched along the surface tangent.",
  ],
  [
    /fresnel|shield/i,
    "从正面转到侧面，观察轮廓亮度和覆盖范围。",
    "Look from the front and side to inspect the rim response.",
  ],
  [
    /diss?olv|disolve/i,
    "观察遮罩跨过阈值时哪些区域消失，以及边缘如何着色。",
    "Inspect the cutout boundary as the mask crosses its threshold.",
  ],
  [
    /flowmap/i,
    "观察纹理细节如何沿局部流向移动。",
    "Trace texture details moving along a flow field.",
  ],
  [
    /parallax|interiormapping/i,
    "斜着观察表面，看视差怎样产生凹陷或空间深度。",
    "Look across the surface to inspect the depth illusion at oblique angles.",
  ],
  [
    /depthscan/i,
    "根据场景深度观察扫描带在物体表面推进。",
    "Follow a depth-driven scan as it travels across the scene.",
  ],
  [
    /outline|edgedetection|edge_ddxddy/i,
    "观察模型轮廓与边界线在遮挡和视角变化时的表现。",
    "Compare silhouettes and object boundaries as the view changes.",
  ],
  [
    /water|wave|rain|ripple/i,
    "观察液面、波纹与光照随时间发生的变化。",
    "Inspect the animated surface and its response to light.",
  ],
  [
    /bloom|volumelight/i,
    "比较亮部与周围暗部之间的光晕或光束。",
    "Compare light spreading from bright regions into darker areas.",
  ],
  [
    /blur|depthfiled/i,
    "观察不同深度或不同方向上的采样如何软化画面细节。",
    "Inspect the way successive samples soften image detail.",
  ],
  [
    /matcap/i,
    "转动模型，观察映射在曲面上的高光与明暗。",
    "Orbit the curved surface to inspect its captured light response.",
  ],
  [
    /paint|brush/i,
    "在演示表面试用笔刷，观察笔触的坐标和覆盖范围。",
    "Try the brush and inspect the footprint on the target surface.",
  ],
  [
    /grass|gpuinstance|frustum/i,
    "观察重复实例的分布，以及镜头移动后的可见范围。",
    "Inspect repeated instances and how visibility changes with the camera.",
  ],
  [
    /sss|subface|subsurface/i,
    "观察薄处和明暗交界处的透光色。",
    "Inspect transmitted light near thin surfaces and shadow boundaries.",
  ],
  [
    /refle|mirror|raytrac|cornell/i,
    "改变观察角度，比较直接照明、反射及遮挡。",
    "Change the viewpoint and compare illumination, reflection and occlusion.",
  ],
  [
    /mask|stencil/i,
    "比较遮罩区域内外的像素，观察交界处的裁切结果。",
    "Compare the pixels inside and outside the masking region.",
  ],
  [
    /normal|bump|tangent/i,
    "观察表面方向如何改变明暗、凹凸和轮廓。",
    "Inspect how surface orientation affects shading and relief.",
  ],
  [
    /particle|fire|energy|ghost/i,
    "播放或暂停效果，观察运动轨迹、叠加与消散。",
    "Play or pause to inspect motion, layering and fading.",
  ],
];
const groupNotes: Record<string, Text> = {
  lighting: {
    en: "Inspect the subject under varying view and lighting angles.",
    zh: "从不同方向观察主体的受光面、阴影和高光。",
  },
  material: {
    en: "Inspect the surface pattern, shading and highlights from multiple angles.",
    zh: "环绕观察表面的纹理、明暗过渡和高光。",
  },
  rendering: {
    en: "Inspect this stage of the rendering process in the working example.",
    zh: "在可运行的示例里观察这一渲染步骤的输出。",
  },
  "post-process": {
    en: "Inspect how the image changes after a screen-space pass.",
    zh: "观察屏幕处理对最终颜色和画面细节的影响。",
  },
  performance: {
    en: "Inspect the rendering workload demonstrated by this example.",
    zh: "观察这一渲染方法如何组织和绘制场景内容。",
  },
  vfx: {
    en: "Inspect the effect shape, edges and its interaction with the subject.",
    zh: "观察效果的形状、边缘和它与主体的关系。",
  },
  tool: {
    en: "Explore the rendering or editing operation on the preview subject.",
    zh: "在演示对象上查看工具的绘制或编辑结果。",
  },
  simulation: {
    en: "Play and pause to inspect the simulation over time.",
    zh: "播放或暂停模拟，查看连续时间内的变化。",
  },
};
function withDiscovery(item: Omit<GalleryItem, "tags">): GalleryItem {
  const tags = effectTagIds(item);
  const aliases = {
    en: [...new Set([...item.aliases.en, ...effectNameAliases(item.title.en), ...tags.map(id => effectTagLabels[id].en)])],
    zh: [...new Set([...item.aliases.zh, ...tags.map(id => effectTagLabels[id].zh)])],
  };
  return { ...item, aliases, tags };
}
function unityCard(item: UnityCardRow, groups: Record<string, string>): GalleryItem {
  const en = studyEnglishName(item.name, item.path),
    zh = studyName(item.name, item.group, item.path);
  const category = unityCategory(item);
  const film = item.group === "FilmInterference" ? filmMethods.find(method => method.id === item.id) : undefined;
  const topic = topics.find(([p]) => p.test(item.name + " " + item.group));
  const bitwise =
    item.path.endsWith("/ComputeShader/Particle.compute") ||
    item.name === "FirstComputeShader";
  const note = bitwise
    ? {
        zh: "逐像素计算横纵坐标的按位与，观察红黑图案如何重复。",
        en: "Inspect the repeating red pattern generated by the bitwise AND of the pixel coordinates.",
      }
    : topic
      ? { zh: topic[1], en: topic[2] }
      : groupNotes[category];
  const groupLabel = groups[item.group] ?? splitName(item.group);
  const names = [
    ...(film?.aliases ?? []),
    ...(film ? ["薄膜干涉", "虹彩", "镭射", "Thin-film interference", "iridescence", "holographic finish"] : []),
    ...(item.id === "c0a98ebe50e106b4b80c9f737e91af2d" ? ["粒子交互涟漪", "Particle-Driven Water Ripples", "水面波纹法线扰动", "Water Surface and Ripple Normals"] : []),
    item.name,
    splitName(item.group),
    groupLabel,
    "LearnUnityShader",
    item.shaderName ?? "",
  ].filter(Boolean);
  return withDiscovery({
    id: item.id,
    collection: "unity",
    kind: item.kind,
    group: item.group,
    groupLabel: t(splitName(item.group), groupLabel),
    slug: item.name,
    title: { en, zh },
    summary: film?.summary ?? note,
    aliases: { en: names, zh: names },
    category,
    path: item.path,
    href: caseURL("unity", item.id, lang),
    image: cardMediaURL("unity:" + item.id),
    clip: cardMediaURL("unity:" + item.id, "mp4"),
  });
}
function skillCard(entry: Entry): GalleryItem {
  const href = base + entry.slug + "/?lang=" + lang;
  return withDiscovery({
    ...entry,
    id: entry.slug,
    collection: "skills",
    kind: "skill",
    group: "",
    groupLabel: "",
    path: "",
    href,
    image: cardMediaURL("skills:" + entry.slug),
    clip: cardMediaURL("skills:" + entry.slug, "mp4"),
    entry,
  });
}
function curated(item: GalleryItem) {
  return applyCardOverride(item, savedCard(item.collection + ":" + item.id));
}
export const rawSkills = entries.map(skillCard);
export const skills = rawSkills.map(curated);
export async function loadUnityCards(raw = false, ids?: ReadonlySet<string>) {
  const response = await fetch(base + "unity-cards.json");
  if (!response.ok) throw new Error(String(response.status));
  const { items, groups }: UnityCardIndex = await response.json();
  const selected = ids ? items.filter(item => ids.has(item.id)) : items;
  const cards = selected.map(item => unityCard(item, groups));
  return raw ? cards : cards.map(curated);
}
const urpSearch: Record<string, string[]> = {
  ice: ["冰面", "结冰", "冰块", "冰裂", "frozen", "ice surface"],
  glint: ["亮片", "闪粉", "sparkles"],
  rain: ["雨滴", "下雨", "暴雨", "raindrops"],
  ripple: ["水波", "水滴", "雨滴", "涟漪", "raindrops"],
  wet: ["雨后", "湿地面", "积水", "puddles"],
  rim: ["轮廓光", "边缘发光", "菲涅尔"],
  parallax: ["凹凸", "立体墙面", "墙洞", "relief"],
  fur: ["毛茸茸", "毛发", "绒毛", "fluffy"],
  volume: ["体积云", "云雾", "volumetric clouds"],
  grass: ["草地", "草丛", "植被", "草地交互", "交互草地", "春野", "金秋", "林间"],
  outline: ["勾边", "描边", "轮廓线"],
  hbao: ["接触阴影", "环境光遮蔽", "ambient occlusion"],
  taa: ["抗锯齿", "画面闪烁", "anti-aliasing"],
  ssr: ["倒影", "屏幕空间反射", "reflections"],
  sspr: ["水面倒影", "平面反射"],
  oit: ["玻璃叠层", "透明排序", "半透明重叠"],
  stocking: ["织物", "丝袜", "尼龙", "布料"],
  diamond: ["钻石", "宝石", "珠宝", "jewel"],
  skin: ["骨骼动画", "蒙皮", "角色动画"],
  vat: ["顶点动画", "烘焙动画"],
  face: ["脸部阴影", "二次元脸"],
  sdf: ["距离场", "轮廓"],
};
const urpTopics: Record<string, string> = {
  A_Examples: "渲染通道入门",
  A_SceneTemp: "布光与展台模板",
  BakeTexture: "纹理烘焙",
  Blur: "模糊滤波",
  ChromaticDistortion: "色差",
  Cloth: "布料与织物",
  Cloud: "云层与体积云",
  ColorCalibrator: "色彩校准",
  ComputerShader: "并行计算",
  Decal: "贴花",
  DepthReconstructPosition: "深度与坐标重建",
  Diamond: "宝石",
  Effect: "特效材质",
  Fur: "毛发",
  "GPU-Animation": "GPU 蒙皮动画",
  GpuInstance: "实例化绘制",
  HBAO: "环境光遮蔽",
  HexGrid: "六边形网格",
  Ice: "冰层",
  Lightning: "闪电",
  LookDev: "材质检视",
  OIT: "半透明合成",
  Outline: "描边",
  PRTGI: "预计算光照",
  ParallaxMapping: "视差映射",
  PlanerReflection: "平面反射",
  PolarCoordinates: "极坐标",
  Rain: "雨与湿润表面",
  RainRipple: "雨滴涟漪",
  RenderDoc: "渲染调试",
  Rim: "边缘光",
  SDF: "有符号距离场",
  SSPR: "屏幕空间平面反射",
  SSR: "屏幕空间反射",
  Sky: "环境与天空",
  Specular: "镜面高光",
  TAA: "时间抗锯齿",
  Temp: "节点与测试材质",
  Test: "渲染测试",
  Tools: "制作工具",
  Trick: "渲染技巧",
  Utils: "渲染工具函数",
  VAT: "顶点动画纹理",
  VolumeLight: "体积光",
  shared: "通用着色器",
  bundled: "随附示例",
};
export async function loadUrpCards(raw = false, ids?: ReadonlySet<string>): Promise<GalleryItem[]> {
  const response = await fetch(base + "urp-index.json");
  if (!response.ok) throw new Error(String(response.status));
  const entries: ReturnType<typeof urpGalleryIndex> = await response.json();
  const selected = ids ? entries.filter(entry => ids.has(entry.id)) : entries;
  const cards = selected.map((entry) => {
    const path = entry.sourcePath;
    const group = urpGroup(path);
    const groupEnglish = group === "bundled" ? "Bundled examples"
      : group === "shared" ? "Shared shaders" : splitName(group);
    const groupLabel = t(groupEnglish, urpTopics[group] ?? splitName(group));
    const kind = path.endsWith(".shadergraph")
      ? "graph"
      : entry.kind.toLowerCase();
    return withDiscovery({
      id: entry.id,
      collection: "urp",
      kernel: entry.kernel,
      terms: entry.terms,
      kind,
      group,
      groupLabel,
      slug: entry.slug,
      title: entry.title,
      summary: entry.summary,
      aliases: {
        en: [...entry.aliases.en, group, "LearnURP", "URP"],
        zh: [
          ...entry.aliases.zh,
          ...(urpSearch[entry.kernel] ?? []),
          group,
          "通用渲染管线",
        ],
      },
      category: entry.category in categories ? entry.category : "rendering",
      path,
      href: caseURL("urp", entry.id, lang),
      image: cardMediaURL("urp:" + entry.id),
      clip: cardMediaURL("urp:" + entry.id, "mp4"),
    });
  });
  return raw ? cards : cards.map(curated);
}
export function galleryScore(item: GalleryItem, query: string) {
  if (item.contribution) {
    const { terms } = item.contribution;
    const words = query.normalize("NFKC").toLowerCase().trim().split(/\s+/);
    return words.every(word => terms.includes(word)) ? 90 : 0;
  }
  if (/[^/\\\s.]\.(?:unity|shader|shadergraph|compute|cginc|hlsl|cs)$/i.test(query)) {
    const file = query.trim().replace(/\\/g, "/").toLowerCase();
    const paths = [item.path, ...(item.entry?.sourcePaths ?? [])];
    return paths.some(path => ("/" + path.toLowerCase()).endsWith("/" + file)) ? 100 : 0;
  }
  const exact = techniqueScore(item.title.en, query);
  if (exact !== undefined) return Math.max(exact, techniqueScore(item.title.zh, query) ?? 0);
  const weight = score(item, query);
  return item.entry ? Math.max(weight, entryScore(item.entry, query)) : weight;
}
// Give the first screen a range of subjects. Source loading, visibility and
// popularity sorting still operate on the actual, curated inventory.
const showcase = [
  "parallax-foil",
  "c0a98ebe50e106b4b80c9f737e91af2d", // interactive water
  "be6e1db7f55e03c49970d1fff643f9c1", // brilliant cut
  "78a6f75efd6ad1946875c0a0e01c5de8", // iridescent Fresnel
  "color-curves",
  "vfx-portal",
  "39f7d96091b10e646a4cbcefae891adc", // fire flipbook
  "401f0a5809e790340a852c9f1388956e", // rain on stone
  "0ba013f2912e71e419e2c97d8022d1a6", // iridescent glaze
  "88d22ea66ff6f6744a03ea0ea3c07c19", // surface point cloud
  "ab82e2835bc186f479da67793983cc03", // radial dissolve
  "ink-slash",
];
const spotlight = [
  /ice2?$/i,
  /cloth$/i,
  /rainripple/i,
  /fur$/i,
  /water_interactionparticle$/i,
  /ssr$/i,
  /snowground$/i,
  /hbao$/i,
  /fastvolumelight$/i,
  /oit$/i,
  /prefabpainter$/i,
];
export function galleryOrder(items: GalleryItem[]) {
  const native = items.filter((i) => i.collection !== "skills");
  const scenes = native.filter((i) => i.kind === "scene"),
    selected = new Set<GalleryItem>();
  const candidates = native.filter(item => item.kind === "scene" || item.group === "FilmInterference");
  for (const re of spotlight) {
    const candidate = candidates.find((i) =>
      re.test(
        i.path
          .split("/")
          .pop()
          ?.replace(/\.(?:unity|shader)$/i, "") ?? i.slug,
      ),
    );
    if (candidate) selected.add(candidate);
  }
  const featured = [...selected],
    packaged = items.filter((i) => i.collection === "skills");
  const first: GalleryItem[] = [];
  for (let i = 0; i < Math.max(featured.length, packaged.length); i++) {
    if (packaged[i]) first.push(packaged[i]);
    if (featured[i]) first.push(featured[i]);
  }
  const ordered = [
    ...first,
    ...scenes.filter((i) => !selected.has(i)),
    ...native.filter((i) => i.kind !== "scene" && !selected.has(i)),
  ];
  const picks = new Set(showcase.flatMap(id => ordered.filter(item => item.collection !== "community" && item.id === id)));
  return [...picks, ...ordered.filter(item => !picks.has(item))];
}
