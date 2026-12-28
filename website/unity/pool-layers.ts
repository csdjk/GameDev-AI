import type { Edit } from "./material-inputs";

// Keep switch state separate from slider values so a take can be replayed exactly.
export const poolViews = [
  ["Composite", "完整合成"], ["Lit tiles", "水下受光"], ["Caustic light", "焦散光强"],
  ["Wave height", "波面高度"], ["Surface normal", "水面法线"], ["Optical path", "水下光程"],
  ["Transmission", "透射率"], ["Refraction", "折射取色"], ["Scattering", "散射与光束"],
  ["Reflection", "倒影"], ["Fresnel mask", "菲涅尔权重"], ["Sun glints", "光源高光"],
  ["Foam mask", "泡沫遮罩"],
] as const;

const switches = {
  pTint: ["Water tint", "固有色"],
  pAbsorb: ["Water attenuation", "光线吸收"],
  pBend: ["View refraction", "视线折射"],
  pScatter: ["In-scattering", "水体散射"],
  pFocus: ["Dynamic caustics", "动态焦散"],
  pLighting: ["Submerged lighting", "水下受光"],
  pShadow: ["Submerged shadows", "水下阴影"],
  pRays: ["Sun shafts", "水下光束"],
  pMirror: ["Surface reflection", "水面反射"],
  pFresnel: ["Fresnel weighting", "菲涅尔"],
  pGlint: ["Sun glints", "水面高光"],
  pSwell: ["Wind waves", "自然波浪"],
  pFine: ["Fine ripples", "细碎波纹"],
  pTouch: ["Touch waves", "交互水波"],
  pMesh: ["Wave displacement", "网格起伏"],
  pRim: ["Meniscus", "弯月面"],
  pWet: ["Wet edges", "湿润水线"],
  pFoam: ["Foam layer", "接触泡沫"],
  pWake: ["Stroke wake", "划水尾流"],
  pSpray: ["Splash droplets", "飞溅水花"],
  pAir: ["Rising bubbles", "上浮气泡"],
  pSteps: ["Pool steps", "浅水台阶", "waterBed"],
  pCoral: ["Coral diving ring", "珊瑚红潜水圈", "waterBed"],
  pAzure: ["Blue diving ring", "蓝色潜水圈", "waterBed"],
  pToy: ["Toy submarine", "潜艇玩具", "waterBed"],
  pStone: ["Large pebble", "浅色卵石", "waterBed"],
  pRock: ["Small pebble", "深色卵石", "waterBed"],
  pCast: ["Bed shadows", "水底物体投影", "waterBed"],
  pContactShade: ["Contact shading", "接触阴影", "waterBed"],
  pDust: ["Suspended particles", "悬浮微粒", "waterParticles"],
  pFilament: ["Caustic highlights", "焦散亮芯", "waterCaustics"],
} as const;

type Setting = readonly [string, string, string, number, number, number, number?];
const settings = {
  pView: ["Layer view", "分层查看", "waterLayers", 0, 0, poolViews.length - 1, 1],
  pAngle: ["Sun azimuth", "光源方位角", "waterLight", 132, -180, 180, 1],
  pAltitude: ["Sun elevation", "光源仰角", "waterLight", 57, 18, 89, 1],
  pPower: ["Underwater exposure", "水下光照强度", "waterLight", .56, 0, 2],
  pShade: ["Shadow density", "投影浓度", "waterLight", .45, 0, 1],
  pShaft: ["Shaft brightness", "光束亮度", "waterLight", .095, 0, 2],
  pNoiseScale: ["Ripple size", "噪声波纹大小", "waterNoise", 1, .35, 3],
  pFocusScale: ["Caustic size", "光纹大小", "waterCaustics", 1.52, .8, 4],
  pFocusDensity: ["Caustic density", "光纹密度", "waterCaustics", .43, 0, 1],
  pFocusSpeed: ["Caustic speed", "光纹流速", "waterCaustics", .58, 0, 3],
  pFocusGain: ["Caustic contrast", "焦散明暗对比", "waterCaustics", .94, 0, 2],
  pFocusBlur: ["Caustic softness", "焦散柔和度", "waterCaustics", .91, 0, 3],
  pFlow: ["Caustic turbulence", "光纹扭动幅度", "waterCaustics", .64, 0, 1.5],
  pCore: ["Highlight gain", "亮芯强度", "waterCaustics", .83, 0, 1.5],
  pStairHeight: ["Step height", "台阶总高度", "waterBed", 1.14, .36, 1.27],
  pStairWidth: ["Step width", "台阶宽度", "waterBed", 4.8, 2, 7],
  pCoralSize: ["Coral ring size", "红圈大小", "waterBed", 1.08, .45, 1.4],
  pAzureSize: ["Blue ring size", "蓝圈大小", "waterBed", .84, .45, 1.28],
  pToySize: ["Submarine size", "潜艇大小", "waterBed", 1.16, .55, 1.32],
  pToyAngle: ["Submarine heading", "潜艇朝向", "waterBed", 16, -180, 180, 1],
  pStoneSize: ["Large pebble size", "浅色卵石大小", "waterBed", 1, .45, 1.3],
  pRockSize: ["Small pebble size", "深色卵石大小", "waterBed", 1, .4, 1.22],
  pCastGain: ["Bed shadow strength", "物体投影强度", "waterBed", .42, 0, 1],
  pContactGain: ["Contact shadow strength", "接触阴影强度", "waterBed", .43, 0, 1],
  pDustCount: ["Particle count", "微粒数量", "waterParticles", 230, 10, 850, 1],
  pDustSpeed: ["Particle drift", "漂移速度", "waterParticles", .42, 0, 2],
  pDustSize: ["Particle size", "微粒大小", "waterParticles", 1.15, .45, 3],
  pDustLight: ["Particle brightness", "微粒亮度", "waterParticles", .4, 0, 1],
  pColor: ["Tint strength", "固有色强度", "waterDepth", 1.06, 0, 1.6],
  pIndex: ["Refractive index", "水的折射率", "waterDepth", 1.333, 1, 1.6, .001],
  pHaze: ["Turbidity", "散射浑浊度", "waterDepth", .08, 0, 1],
  pReflect: ["Mirror gain", "整体反射强度", "waterSpecular", 1.02, 0, 1.5],
  pSpecular: ["Glint brightness", "高光强度", "waterSpecular", .73, 0, 3],
  pGloss: ["Glint roughness", "高光粗糙度", "waterSpecular", .17, .05, .55],
  pSize: ["Wave length", "自然波长", "waterMotion", .97, .55, 2],
  pSpeed: ["Wind speed", "自然波速", "waterMotion", .62, 0, 3],
  pAmp: ["Wind amplitude", "自然波幅", "waterMotion", 1.12, 0, 2],
  pLift: ["Mesh wave height", "网格起伏幅度", "waterMotion", .85, 0, 1.8],
  pLip: ["Capillary radius", "弯月面宽度", "waterContact", .055, .01, .16, .005],
  pWetWidth: ["Wet band height", "湿润带高度", "waterContact", .085, .01, .23, .005],
  pWakeGain: ["Wake strength", "尾流强度", "waterContact", .56, 0, 1.5],
  pSplash: ["Droplet speed", "水花初速度", "waterContact", 1, .25, 2],
  pBubble: ["Bubble size", "气泡大小", "waterContact", 1, .2, 2.5],
} as const satisfies Record<string, Setting>;

type Key = keyof typeof switches | keyof typeof settings;
export type LayerValues = Record<Key, { value: number }>;
export const layerLabels: Record<string, string> = {};
export const layerGroups = new Map<string, string>();
const toggleLabels = new Set<string>();
for (const [en, zh, group] of Object.values(switches)) {
  layerLabels[en] = zh;
  layerGroups.set(en, group ?? "waterLayers");
  toggleLabels.add(en);
}
for (const [en, zh, group] of Object.values(settings)) {
  layerLabels[en] = zh;
  layerGroups.set(en, group);
}
export const isLayerSwitch = (key: string) => toggleLabels.has(key);

export function poolLayers() {
  const uniforms = {} as LayerValues;
  const controls: Edit[] = [];
  function add(key: Key, label: string, value: number, min: number, max: number, step = .01) {
    const u = uniforms[key] = { value };
    controls.push({ label, value, min, max, step, integer: step === 1, read: () => u.value,
      set(next) {
        if (Number.isFinite(next)) this.value = u.value = Math.min(max, Math.max(min, step === 1 ? Math.round(next) : next));
      } });
  }
  for (const [key, [name,, group]] of Object.entries(switches)) if (group) add(key as Key, name, 1, 0, 1, 1);
  for (const [key, spec] of Object.entries(settings)) {
    const [name, , , value, min, max, step]: Setting = spec;
    add(key as Key, name, value, min, max, step);
  }
  for (const [key, [name,, group]] of Object.entries(switches)) if (!group) add(key as Key, name, 1, 0, 1, 1);
  return { uniforms, controls };
}

export const layerGLSL = "uniform highp float " + [...Object.keys(switches), ...Object.keys(settings)].join(", ") + ";";
