import { ShaderMaterial, Texture, type Material } from "three";
import { translate, type Locale } from "../language";
import type { UnityMaterial, UnityTexture } from "../unity-assets/types";
import { mapLink, uniformLink, type TextureBinding, type TextureLink, type TextureReplacements } from "../ui/texture-replacements";
import { textureImage } from "../ui/texture-image";
import type { TextureSlotPreview } from "../ui/texture-slots";
import type { MaterialInputs } from "./material-inputs";
import type { Program } from "./index-types";
import { parameterLabel } from "./inspector-labels";

export interface UnityTextureBinding extends TextureBinding {
  hint?: string;
  source?: string;
  texture?: Texture;
  unbound?: boolean;
}

function editableInput(material: Material, key: string, link: TextureLink): TextureLink {
  const layer = material.userData.paintLayer;
  if (layer?.key !== key) return link;
  return {
    read: layer.read,
    write(texture, original) {
      link.write(texture, original);
      layer.write(texture);
    },
  };
}

export function drawnTextureGroups(drawn: Set<Material>, standalone: MaterialInputs | undefined, programs: Map<string, Program>, assets?: ReadonlyMap<string, Texture>) {
  const groups = new Map<string, UnityTextureBinding[]>();
  const bindings: MaterialInputs[] = [];
  if (standalone) bindings.push(standalone);
  else for (const material of drawn) {
    const descriptor: UnityMaterial | undefined = material.userData.unity;
    if (descriptor?.id) bindings.push({
      name: descriptor.name + " · " + descriptor.id.slice(0, 6),
      program: programs.get(descriptor.shaderPath), material,
    });
  }
  for (const { name, material, program } of bindings) {
    const source: Partial<UnityMaterial> | undefined = material.userData.unity;
    const inputs: Omit<UnityTextureBinding, "material" | "index">[] = [];
    if (material instanceof ShaderMaterial) {
      const declared = program?.properties.filter(p => /^(2D|3D|Cube|2DArray|CubeArray|Any)$/i.test(p.type)) ?? [];
      for (const property of declared) {
        const assigned = source?.textures?.find(slot => slot.name === property.key);
        const value = material.uniforms[property.key]?.value;
        inputs.push({ key: property.key, links: value instanceof Texture ? [editableInput(material, property.key, uniformLink(material, property.key))] : [], hint: property.label, kind: property.type,
          source: assigned?.source, texture: value instanceof Texture ? value : assigned && assets?.get(assigned.id),
          unbound: !(value instanceof Texture) && !!assigned?.id });
      }
      for (const slot of source?.textures ?? []) {
        if (declared.some(p => p.key === slot.name)) continue;
        const value = material.uniforms[slot.name]?.value;
        if (value instanceof Texture && slot.id) inputs.push({ key: slot.name, source: slot.source, texture: value, links: [editableInput(material, slot.name, uniformLink(material, slot.name))] });
      }
    } else {
      // Standard/Lit shaders bind Three map properties instead of ShaderLab uniforms.
      // The loader records the chosen source slot on the texture clone before binding it.
      for (const [property, value] of Object.entries(material)) {
        if (!(value instanceof Texture)) continue;
        const slot = source?.textures?.find(s => s.name === value.userData.unitySlot);
        if (slot) inputs.push({ key: slot.name, texture: value, source: slot.source, links: [editableInput(material, property, mapLink(material, property))] });
      }
    }
    if (!inputs.length) continue;
    const group = groups.get(name) ?? [];
    for (const input of inputs) {
      const same = group.find(other => other.key === input.key && other.source === input.source &&
        other.texture?.source === input.texture?.source);
      if (same) same.links.push(...input.links);
      else group.push({ ...input, material: name, index: group.filter(other => other.key === input.key).length });
    }
    groups.set(name, group);
  }
  return groups;
}

const defaults: Record<string, [string, string]> = {
  white: ["白色", "white"], black: ["黑色", "black"], gray: ["灰色", "gray"], grey: ["灰色", "gray"],
  bump: ["平面法线", "flat normal"], normal: ["平面法线", "flat normal"], probe: ["环境渐变", "environment gradient"],
  volume: ["体积纹理", "volume"], _skybox: ["天空盒", "skybox"],
};

export function unityTexturePreviews(slots: readonly UnityTextureBinding[], lang: Locale, replacements?: TextureReplacements, scene = false): TextureSlotPreview[] {
  const t = (en: string, zh: string) => translate(en, zh, lang);
  return slots.map(slot => {
    const actions = replacements?.controls(slot, lang, scene);
    const { key, hint, kind, source, unbound } = slot;
    const texture = slot.links[0]?.read() ?? slot.texture;
    const asset: UnityTexture | undefined = texture?.userData.unity;
    const authored: UnityTexture | undefined = slot.texture?.userData.unity;
    const image = texture ? textureImage(texture) : {};
    const file = (asset?.source || source || "").split("/").pop();
    const fallback = texture?.userData.unityFallback as string | undefined;
    const target = texture?.isRenderTargetTexture;
    const name = target ? texture.name || file || t("Render texture", "运行时渲染纹理")
      : fallback ? (t("Default", "默认值") + " · ") + (defaults[fallback] ? t(defaults[fallback][1], defaults[fallback][0]) : fallback)
      : texture ? (asset && file) || texture.name || t("Generated preview texture", "预览生成纹理")
      : file || t("Unassigned", "未绑定");
    const meta: string[] = [];
    if (target) meta.push("RenderTexture");
    else if (authored?.normal) meta.push(t("Normal", "法线"));
    else if (authored?.shape === "cube" || kind?.toLowerCase() === "cube") meta.push("Cubemap");
    else if (kind && kind.toUpperCase() !== "2D") meta.push(kind);
    if (fallback && file) meta.push((t("Source", "源贴图") + " · ") + file);
    if (unbound) meta.push(t("Not bound by this pass", "当前通道未绑定"));
    if (image.width && image.height) meta.push([image.width, image.height, image.depth].filter(Number).join(" × "));
    if (texture?.userData.localTexture) {
      // Gamma shaders read sRGB bytes directly. Keep this distinction visible
      // instead of presenting NoColorSpace as a loss of the authored color mode.
      const space = texture.colorSpace === "srgb" ? "sRGB" : texture.colorSpace === "srgb-linear" ? "Linear sRGB"
        : authored?.sRGB && !authored.normal ? t("sRGB · sampled directly", "sRGB · 直接采样") : t("Linear data", "线性数据");
      meta.push(space);
    }
    if (asset && !target) meta.push(asset.sRGB ? t("sRGB import", "sRGB 导入") : t("Linear import", "线性导入"));
    return { ...actions, key, label: parameterLabel(key, hint, lang), name, meta: meta.join(" · "),
      preview: image.preview, href: image.href };
  });
}
