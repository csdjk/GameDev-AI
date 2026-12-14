// Shared defaults for the two native inspectors. Density changes only the
// surplus near blades; coarse coverage must survive low quality settings.
// Extra ridge stands come after the original meadow prefix, before the
// close thickets. Increasing the count never replaces an existing tree.
export const meadowCount = 136;
export const ridgeCount = 64;
export const maxTrees = 320 + ridgeCount;
const treeControls = [
  ["treeScale", "Tree scale", "树木大小", 1, .65, 1.45, .05],
  ["canopyFill", "Crown fullness", "树冠饱满度", 1, .65, 1.35, .05],
  ["leafHue", "Leaf hue (°)", "树叶色相 (°)", 0, -180, 180, 1],
  ["treeSway", "Branch sway", "枝叶摆幅", 1, 0, 2, .05],
] as const;
export const fireControls = [
  ["fireSpread", "Spread rate", "蔓延速度", 1, 0, 2, .05],
  ["fireDuration", "Burn time (s)", "燃烧时间 (秒)", 3, 1, 7, .25],
  ["fireTreeTime", "Tree burn time (s)", "树木燃烧时间 (秒)", 9, 4, 20, .5],
  ["fireWind", "Wind influence", "风向影响", 1, 0, 1.5, .05],
  ["fireHeight", "Flame height", "火焰高度", 1, .4, 1.8, .05],
  ["fireLight", "Firelight", "火光亮度", 1, .2, 2, .05],
  ["fireHue", "Flame hue (°)", "火焰色相 (°)", 18, 0, 360, 1],
  ["fireSparks", "Embers", "火星数量", 1, 0, 2, .1],
  ["fireSmoke", "Smoke density", "烟雾浓度", 1, 0, 2, .1],
  ["cutStubble", "Stubble height", "残茬高度", .18, .05, .6, .01],
  ["cutDebris", "Flying clippings", "碎草数量", 1, 0, 2, .1],
  ["cutRegrow", "Regrowth time (s)", "再生时间 (秒)", 12, 3, 45, 1],
  ["swordFlame", "Blade flame (0: cut only)", "剑焰强度（0 仅割草）", 1, 0, 2, .05],
  ["swordTrail", "Arc duration (s)", "剑光拖尾 (秒)", .16, 0, .4, .01],
  ["swordGlow", "Arc glow", "剑光辉光", 1, 0, 2, .05],
] as const;

export function fireGroup(name: string) {
  const control = fireControls.find(([key,en,zh]) => name===key || name===en || name===zh);
  if (!control) return;
  return control[0].startsWith("fire") ? "wildfire" : control[0].startsWith("cut") ? "harvest" : "arc";
}

export const fieldControls = [
  ["grassHeight", "Blade height", "草叶高度", 1, .45, 1.65, .05],
  ["grassWidth", "Blade width", "草叶宽度", 1, .55, 2, .05],
  ["grassDensity", "Near density", "近景密度", 1, .45, 1, .05],
  ["grassCurl", "Natural lean", "草叶弯曲", 1, 0, 2, .05],
  ["windAngle", "Wind rotation (°)", "风向偏转 (°)", 0, -180, 180, 1],
  ["gustScale", "Gust wavelength", "风浪尺度", 1, .4, 3, .05],
  ["flutter", "Tip flutter", "叶尖颤动", 1, 0, 2, .05],
  ["glow", "Translucency", "逆光透亮度", 1, 0, 2.5, .05],
  ["grassDry", "Dry grass mix", "枯黄比例", 0, -.6, .8, .02],
  ["pushRadius", "Contact radius", "拨草半径", 1, .5, 1.8, .05],
  ["pushForce", "Bend on contact", "压草力度", 1, 0, 1.4, .05],
  ["recovery", "Recovery time", "回弹时间", 1, .4, 2, .05],
  ["grassRange", "Distant coverage", "远景草丛范围", 1, .6, 1.2, .05],
  ["seasonMix", "Autumn foliage", "秋色比例", 0, 0, 1, .01],
  ["rootHue", "Root hue (°)", "草根色相 (°)", 0, -180, 180, 1],
  ["tipHue", "Tip hue (°)", "草尖色相 (°)", 0, -180, 180, 1],
  ["grassContrast", "Color variation", "区域色差", 1, 0, 2, .05],
  ["sunPower", "Direct irradiance", "阳光强度", 1, 0, 2.5, .05],
  ["skyPower", "Sky fill", "天光强度", 1, 0, 2.5, .05],
  ["sunWarmth", "Sun warmth", "阳光冷暖", 0, -1, 1, .01],
  ["sunHeading", "Sun azimuth offset (°)", "太阳方位偏转 (°)", 0, -180, 180, 1],
  ["sunTilt", "Sun elevation offset (°)", "太阳高度偏转 (°)", 0, -7, 68, 1],
  ["grassAO", "Root occlusion", "根部环境遮蔽", 1, 0, 2, .05],
  ["bladeSpecular", "Blade sheen", "草叶高光", .3, 0, 2, .05],
  ["cloudShade", "Cloud shadow contrast", "云影对比", 1, 0, 1.35, .05],
  ["canopyShade", "Canopy shade", "树荫强度", 1, 0, 1.5, .05],
  ["mist", "Distance haze", "远雾浓度", 1, .25, 3, .05],
  ["treeCount", "Tree count", "树木数量", meadowCount + ridgeCount, 0, maxTrees, 1],
  ...treeControls,
  ["flowerCount", "Flowers per patch", "每片花朵数", 28, 0, 28, 1],
  ["showBall", "Interaction sphere", "交互球", 0, 0, 1, 1],
  ["strength", "Wind bend", "风力弯曲", .7, 0, 1, .01],
  ["speed", "Wind speed", "风浪速度", 1, 0, 2, .05],
  ...fireControls,
] as const;
export type FieldKey = typeof fieldControls[number][0];

export type FieldValues = Record<FieldKey, number>;
const spring = Object.fromEntries(fieldControls.map(([k,,,v]) => [k,v])) as FieldValues;
export const climates = {
  spring,
  gold: {...spring, seasonMix:1, flowerCount:0, showBall:1, sunWarmth:.24, sunTilt:-2, glow:1.15,
    windAngle:18, grassCurl:1.1, bladeSpecular:.45},
  grove: {...spring, treeCount:256 + ridgeCount, flowerCount:10, skyPower:.85, sunPower:.9, sunWarmth:-.22,
    grassDry:-.12, grassHeight:.85, canopyShade:1.15, sunTilt:14, mist:1.55, gustScale:1.35},
};
export type Climate = keyof typeof climates;
export function readClimate(raw: unknown): FieldValues {
  const result = {...spring};
  for (const [k,,,,lo,hi,step] of fieldControls) {
    const v = (raw as FieldValues | null)?.[k];
    // Presets saved before tree and fire controls have no such keys.
    if (v === undefined && (fireControls.some(([key]) => key === k) || treeControls.some(([key]) => key === k))) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi ||
        Math.abs((v-lo)/step - Math.round((v-lo)/step)) > .0001) throw Error("Invalid meadow preset: " + k);
    result[k] = v;
  }
  return result;
}
