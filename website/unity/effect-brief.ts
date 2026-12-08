import { materialLabel, outputLabel, settingNameValue } from "./inspector-labels";
import { formatEffectBrief } from "../catalog/effect-brief";
import type { Language } from "../language";
import type { Item, Program, Study } from "./index-types";
import type { View } from "./viewer";
import { describeStudy } from "./effect-recipes";
import facts from "./prompt-passes.json";

const passInfo: Record<string, { passes: string[]; needs: string[] }> = facts;
const featureNames: Record<string, [string, string]> = {
  "cpu-tessellation": [
    "Subdivide input geometry before drawing.",
    "绘制前为输入网格生成细分拓扑。",
  ],
  "mesh-topology": [
    "Build the additional points, lines or triangles in a geometry buffer.",
    "将额外生成的点、线或三角形写入几何缓冲。",
  ],
  "grab-pass": [
    "Capture the preceding color pass and sample that texture in screen UV.",
    "捕获上一通道的颜色，以屏幕 UV 采样。",
  ],
  "structured-buffer": [
    "Represent indexed buffer data as typed arrays or floating-point data textures in WebGL2.",
    "在 WebGL2 中用类型化数组或浮点数据纹理存储索引缓冲数据。",
  ],
  stencil: [
    "Request a stencil-enabled target and preserve stencil values across the listed passes.",
    "使用带模板附件的目标，在下列通道之间保留模板值。",
  ],
  "shadow-map": [
    "Produce the light's shadow map before shading receiving surfaces.",
    "先生成灯光阴影图，再对接收表面着色。",
  ],
  "camera-texture": [
    "Expose camera depth and color as textures at a matching resolution.",
    "在匹配分辨率下把相机深度及颜色作为纹理输入。",
  ],
};
const distinct = (items: string[]) => [...new Set(items.filter(Boolean))];
const cleanName = (value: string) =>
  value
    .split(/[\\/]/)
    .pop()!
    .replace(/\s*·\s*[\da-f]{6,}\b/gi, "")
    .replace(/\b[\da-f]{32}(?:_-?\d+)?\b/gi, "")
    .replace(/\.(mat|shader|fbx|asset|png|jpg|exr|tga|cs)$/i, "")
    .trim();
const round = (value: number) => Number(value.toPrecision(6));

export function makeStudyPrompt(
  item: Item,
  study: Study | undefined,
  programs: ReadonlyMap<string, Program>,
  lang: Language,
  view?: Pick<View, "manifest" | "parameters" | "activeMaterials">,
  output = "",
) {
  const zh = lang === "zh";
  const t = (en: string, cn: string) => (zh ? cn : en);
  const selected: Program[] =
    item.kind === "scene"
      ? item.programs
          .flatMap((id) => programs.get(id) ?? [])
          .sort(
            (a, b) =>
              Number(b.group === item.group) - Number(a.group === item.group),
          )
      : [item];
  const descriptor = describeStudy(item, lang);
  if (!descriptor) throw new Error("Missing effect description: " + item.name);
  const methods: string[] = [descriptor.method],
    checks: string[] = [descriptor.checks],
    settings: string[] = [];
  const manifest = view?.manifest;
  const groups = [...(view?.parameters ?? [])];
  if (study && manifest && item.kind === "scene") {
    const objects = distinct(
      manifest.nodes
        .filter(
          (n) =>
            n.active &&
            ((n.enabled && n.mesh) || n.image?.enabled || n.particles),
        )
        .map((n) => cleanName(n.name)),
    ).filter(
      (name) => !/^(?:skybox|skydome|camera|directional light)$/i.test(name),
    );
    if (objects.length)
      methods.push(
        t(
          "Build representative geometry for ",
          "用可程序生成的几何体搭出这些可见主体：",
        ) +
          objects.slice(0, 16).join(", ") +
          ".",
      );
    for (const node of manifest.nodes.filter((node) => node.active)) {
      for (const behavior of node.behaviours.filter(
        (behavior) => behavior.enabled,
      )) {
        const inputs = behavior.properties.filter(
          ({ name, value }) =>
            !name.startsWith("m_") &&
            (typeof value === "number" ||
              typeof value === "boolean" ||
              (Array.isArray(value) &&
                value.length > 0 &&
                value.length <= 4 &&
                value.every((v) => typeof v === "number"))),
        );
        if (inputs.length)
          settings.push(
            cleanName(node.name) +
              " · " +
              cleanName(behavior.type) +
              " — " +
              inputs
                .map(({ name, value }) => settingNameValue(name, JSON.stringify(value), lang))
                .join(", "),
          );
      }
    }
  }
  for (const p of selected) {
    const description = describeStudy(p, lang);
    if (
      item.kind === "scene" &&
      description &&
      p.group === item.group &&
      description.method !== descriptor.method
    )
      methods.push(cleanName(p.name) + " — " + description.method);
    const info = passInfo[p.id];
    if (info) {
      for (const need of info.needs)
        if (featureNames[need]) methods.push(featureNames[need][zh ? 1 : 0]);
      if (info.passes.length > 1 || info.passes.some((s) => s.includes("="))) {
        methods.push(
          cleanName(p.name) +
            " · " +
            t("draw passes in order", "按序绘制各通道") +
            " — " +
            info.passes.join(" → "),
        );
      }
    }
    if (p.kernels.length)
      methods.push(
        t("Processing stages", "计算阶段") + " — " + p.kernels.join(" → "),
      );
    const instances = manifest?.materials.filter((material) =>
      material.shaderGuid === p.id && (!view?.activeMaterials || view.activeMaterials.has(material.id))
    ) ?? [];
    const describeParams = (mat?: (typeof instances)[number]) => {
      const liveKey = mat ? mat.name + " · " + mat.id.slice(0, 6) : p.name;
      const fields = view?.parameters.get(liveKey) ?? view?.parameters.get(p.name) ?? [];
      if (p.group === "FilmInterference" && fields.length) {
        // The studio exposes the active shader uniforms plus its own ramp controls.
        // Archived ShaderLab property sheets also contain values unused by the pass.
        const live = fields.filter(field => !field.hidden).map(field =>
          settingNameValue(field.label.split(" · ")[0], round(field.value), lang, field.hint));
        settings.push(materialLabel(cleanName(mat?.name || p.name), lang) + " — " + live.join(", "));
        return;
      }
      const properties = p.group === "FilmInterference" && (p.name === "LaserMatcap" || p.name === "SimpleFilmInterference")
        ? p.properties.filter(property => !["_FilmDepth", "_IOR", "_Amount"].includes(property.key))
        : p.properties;
      const values = properties.map((property) => {
        const live = fields.filter((field) => {
          const key = field.label.split(" · ")[0];
          return key === property.key || key.startsWith(property.key + ".");
        });
        if (live.length)
          return live
            .map(
              (field) => settingNameValue(field.label.split(" · ")[0], round(field.value), lang, property.label),
            )
            .join(", ");
        if (mat) {
          const value = [...mat.floats, ...mat.colors, ...mat.vectors].find(
            (field) => field.name === property.key,
          );
          if (value) return settingNameValue(property.key, JSON.stringify(value.value), lang, property.label);
          const texture = mat.textures.find(
            (slot) => slot.name === property.key && slot.id,
          );
          if (texture) {
            const role = texture.normal
              ? t("tangent normal", "切线法线")
              : texture.sRGB
                ? t("sRGB color", "sRGB 色彩")
                : t("linear data", "线性数据");
            const label = cleanName(
              texture.source ||
                manifest?.textures.find((tex) => tex.id === texture.id)?.name ||
                property.label,
            );
            return (
              settingNameValue(property.key, role, lang, property.label) +
              (label ? " (" + label + ")" : "") +
              ", UV × " +
              texture.scale.join(",") +
              " + " +
              texture.offset.join(",")
            );
          }
        }
        return settingNameValue(property.key, property.default, lang, property.label);
      });
      if (values.length)
        settings.push(
          materialLabel(cleanName(mat?.name || p.name), lang) + " — " + values.join("; "),
        );
    };
    if (instances.length) instances.forEach(describeParams);
    else if (!view?.activeMaterials || item.kind !== "scene" ||
      !manifest?.materials.some((mat) => mat.shaderGuid === p.id)) describeParams();
  }
  // Runtime effects can expose their own controls in addition to material uniforms.
  for (const [name, fields] of groups) {
    const belongs = selected.some(
      (p) =>
        name === p.name ||
        manifest?.materials.some(
          (m) =>
            m.shaderGuid === p.id && name === m.name + " · " + m.id.slice(0, 6),
        ),
    );
    if (!belongs && fields.length)
      settings.push(
        materialLabel(cleanName(name), lang) +
          " — " +
          fields
            .map((f) => settingNameValue(f.label.split(" · ")[0], round(f.value), lang))
            .join("; "),
      );
  }
  if (output)
    settings.push(t("Preview output", "预览输出") + " = " + outputLabel(cleanName(output), lang));
  if (!settings.length)
    settings.push(
      t(
        "Use a fixed input and the procedure above; expose pause and reset for time-based effects.",
        "使用固定输入及以上计算方式；时间驱动效果提供暂停和复位。",
      ),
    );
  return formatEffectBrief(lang, {
    goal: cleanName(item.name) + " — " + descriptor.goal,
    method: distinct(methods),
    parameters: distinct(settings),
    checks: distinct(checks),
  });
}
