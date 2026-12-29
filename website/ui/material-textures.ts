import type { Material, Mesh, Object3D, ShaderMaterial, Texture } from "three";
import { parameterLanguage } from "./parameter-language";
import { createTextureParameterGroup, renderTextureSlots, type TextureSlotPreview } from "./texture-slots";
import { mapLink, uniformLink, type TextureBinding, type TextureLink, type TextureReplacements } from "./texture-replacements";
import { textureImage } from "./texture-image";
import { translate, type Locale } from "../language";

type Caption = [en: string, zh: string];
const names: Record<string, Caption> = {
  map: ["Base color", "基础颜色"], normalMap: ["Normal map", "法线贴图"],
  alphaMap: ["Opacity mask", "透明度遮罩"], detailNormal: ["Detail normal", "细节法线"],
  uField: ["Flow map", "流向贴图"], uNoise: ["Dissolve noise", "溶解噪声"],
  uMap: ["Surface texture", "表面纹理"], poses: ["Baked positions", "烘焙位置"],
  rotations: ["Baked rotations", "烘焙旋转"], noiseField: ["Volume noise", "体积噪声"],
  dataMap: ["Data texture", "数据贴图"], fireMap: ["Flame / mist", "火焰与烟雾"],
  distMap: ["Distortion", "扭曲贴图"], rampMap: ["Color ramp", "渐变色带"],
  stars: ["Star field", "星空贴图"], noiseMap: ["Noise", "噪声贴图"],
  brush: ["Brush grain", "笔刷颗粒"], stamp: ["Ink stamp", "墨迹印章"],
  tDiffuse: ["Planar reflection", "平面反射"],
  wetHeightMap: ["Water height mask", "积水高度图"],
  wetRippleMap: ["Ripple and flow atlas (RGBA)", "波纹与流动序列图 (RGBA)"],
  wetAdvancedMap: ["Advanced raindrop data (RGBA)", "高级雨滴数据图 (RGBA)"],
  aoMap: ["Occlusion map", "环境遮蔽贴图"],
};
const dataNames: Record<string, Caption> = {
  ice: ["Ice cracks", "冰裂纹"], face: ["Face shadow mask", "面部阴影遮罩"],
  glint: ["Glint normal", "闪烁法线"], sdf: ["Distance field", "距离场"],
  volume: ["Volume atlas", "体积图集"],
};
function slotLabel(key: string, subject: string, lang: Locale) {
  let caption = names[key];
  if (key === "dataMap") caption = dataNames[subject] ?? caption;
  if (subject === "matcap-lookdev" && (key === "uMap" || key === "map")) caption = ["MatCap", "材质捕捉（MatCap）"];
  if (subject === "mesh-painter" && key === "map") caption = ["Paint layer", "绘制图层"];
  if (subject === "ink-slash" && key === "map") caption = ["Ink blot", "墨斑"];
  return caption ? translate(caption[0], caption[1], lang) : key;
}
function isTexture(value: unknown): value is Texture {
  return Boolean((value as Texture | null)?.isTexture);
}
function materialBindings(roots: readonly Object3D[], subject: string) {
  const materials = new Set<Material>();
  for (const root of roots) root.traverse(obj => {
    const material = (obj as Mesh).material;
    if (Array.isArray(material)) material.forEach(m => materials.add(m));
    else if (material) materials.add(material);
  });
  const groups = new Map<string, TextureBinding>();
  function add(key: string, link: TextureLink) {
    if (link.read().userData.quinnMap) return;
    // Use the same grouping in every locale; one edit reaches each shared sampler.
    const id = link.read().uuid + "/" + slotLabel(key, subject, "en");
    const existing = groups.get(id);
    if (existing) { existing.links.push(link); return; }
    const index = [...groups.values()].filter(group => group.key === key).length;
    groups.set(id, { material: subject, key, index, links: [link] });
  }
  for (const material of materials) {
    const properties = material as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(properties)) {
      if (isTexture(value)) add(key, mapLink(material, key));
    }
    const shader = material as ShaderMaterial;
    if (!shader.isShaderMaterial) continue;
    for (const [key, uniform] of Object.entries(shader.uniforms)) {
      if (key !== "studioEnvironmentMap" && isTexture(uniform.value) && (shader.fragmentShader.includes(key) || shader.vertexShader.includes(key)))
        add(key, uniformLink(shader, key));
    }
  }
  return [...groups.values()];
}
function describe(key: string, texture: Texture, label: string, lang: Locale): TextureSlotPreview {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  const image = textureImage(texture);
  const asset = texture.image instanceof HTMLImageElement ? texture.image.currentSrc || texture.image.src : "";
  const file = /^https?:/i.test(asset) ? new URL(asset).pathname.split("/").pop() : "";
  const source = texture.isRenderTargetTexture ? t("Render target", "渲染目标")
    : asset ? t("Embedded image", "内嵌图像") : t("Generated texture", "程序生成");
  const size = [image.width, image.height, image.depth].filter(n => n && n > 0).join(" × ");
  const space = texture.colorSpace === "srgb" ? "sRGB" : texture.colorSpace === "srgb-linear" ? "Linear sRGB" : "";
  return { key, label, name: texture.name || file || source, meta: [size, space].filter(Boolean).join(" · "),
    preview: image.preview, href: image.href };
}

/** Inspect the effect's materials, leaving lighting and the host's post-processing buffers out. */
export function mountMaterialTextures(panel: HTMLElement, roots: readonly Object3D[], subject: string, replacements?: TextureReplacements) {
  const bindings = materialBindings(roots, subject);
  if (!bindings.length) return;
  const group = createTextureParameterGroup(panel.id || subject, bindings.length);
  const host = document.createElement("div");
  host.dataset.materialTextures = "";
  group.body.append(host);
  panel.prepend(group.element);
  let previous = "";
  function refresh() {
    const lang = parameterLanguage();
    const entries = bindings.flatMap(binding => {
      const actions = replacements?.controls(binding, lang);
      const texture = binding.links[0].read();
      if (!isTexture(texture)) return [];
      const key = binding.key;
      return [{ key, label: slotLabel(key, subject, lang), texture, actions }];
    });
    const signature = lang + entries.map(({key, texture}) => key + texture.uuid + "/" + texture.version).join("|");
    if (signature === previous) return;
    previous = signature;
    group.element.hidden = entries.length === 0;
    group.setCount(entries.length);
    renderTextureSlots(host, entries.map(({ key, label, texture, actions }) => ({ ...describe(key, texture, label, lang), ...actions })), lang);
  }
  refresh();
  const unsubscribe = replacements?.subscribe(refresh);
  const languageChange = new MutationObserver(refresh);
  languageChange.observe(panel, {attributes: true, attributeFilter: ["lang"]});
  return { refresh, dispose() { unsubscribe?.(); languageChange.disconnect(); group.element.remove(); } };
}
