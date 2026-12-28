import { layerLabels } from "./pool-layers.ts";

export const waterAppearanceLabels: Record<string, string> = {
  ...layerLabels,
  "Surface ripple strength": "基础细波强度",
  "Water absorption": "水色吸收",
  "Planar reflection": "实时平面反射",
  "Reflection intensity": "反射强度",
  "Reflection distortion": "反射波纹扰动",
  "Reflection roughness": "反射粗糙度",
  "Reflection resolution": "反射分辨率比例",
  "Reflection update rate": "反射刷新率 (Hz)",
  "Reflection clip bias": "反射裁剪偏移",
  "Foam color": "泡沫颜色",
  "Contact foam width": "接触泡沫宽度",
  "Contact foam strength": "接触泡沫强度",
  "Foam edge hardness": "泡沫边缘硬度",
  "Foam noise scale": "泡沫噪声尺度",
  "Foam noise cutoff": "泡沫噪声阈值",
  "Foam distortion strength": "泡沫纹理扰动强度",
  "Foam distortion scale": "泡沫扰动纹理尺度",
  "Foam scroll X": "泡沫流动方向 X",
  "Foam scroll Y": "泡沫流动方向 Y",
  "Foam edge falloff": "泡沫边缘衰减",
  "Foam flow speed": "泡沫流动速度",
  "Foam wave influence": "波纹影响强度",
  "Foam wave displacement": "波纹推动距离",
  "Foam recovery time": "泡沫恢复时间",
};

// Keep persisted defaults and shared links from earlier foam implementations usable.
export function waterAppearanceKey(key: string) {
  if (key === "Foam breakup" || key === "泡沫破碎程度") return "Foam noise cutoff";
  if (key === "Foam contour warp" || key === "泡沫轮廓扭曲") return "Foam distortion strength";
  return Object.keys(waterAppearanceLabels).find(id => waterAppearanceLabels[id] === key) ?? key;
}
