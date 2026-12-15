import { materialLabel, outputLabel, parameterChoices, settingNameValue } from "./inspector-labels";
import { formatEffectBrief, meadowStage } from "../catalog/effect-brief";
import { translate, localized, type Locale } from "../language";
import type { Item, Program, Study } from "./index-types";
import type { View, Edit } from "./viewer";
import { describeStudy } from "./effect-recipes";
import { usesAnimatedGeometryCharacter, usesMaterialPreview } from "./material-preview-policy";
import { clothSetup, previewModelOptions, localPreviewModelOption } from "../catalog/preview-model-options";
import { defaultUnityPreviewModel } from "../catalog/preview-model-policy";
import { coverDissolveCopy, coverDissolveControls, coverDissolveSceneKey } from "./cover-dissolve-description";
import facts from "./prompt-passes.json";
import compositions from "../content/gallery-compositions.json";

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
  lang: Locale,
  view?: Pick<View, "manifest" | "parameters" | "activeMaterials" | "previewModel">,
  output = "",
) {
  const t = (en: string, cn: string) => translate(en, cn, lang);
  const materialPreview = usesMaterialPreview(item);
  const primitiveComparison = usesAnimatedGeometryCharacter(item);
  const modelId = view?.previewModel?.model ?? defaultUnityPreviewModel(item);
  const modelName = localized([...previewModelOptions, localPreviewModelOption].find(option => option.id === modelId) ?? { en: "Quinn", zh: "Quinn" }, lang);
  // Describe the actual 2D camera preview, rather than its unused scene
  // geometry and the separately retained occlusion shader.
  if (item.kind + "/" + item.group + "/" + item.name === coverDissolveSceneKey) {
    const fields = [...(view?.parameters.values() ?? [])].flat();
    const settings = coverDissolveControls.flatMap(key => {
      const field = fields.find(field => field.label === key);
      return field ? [settingNameValue(key, round(field.read?.() ?? field.value), lang)] : [];
    });
    return formatEffectBrief(lang, {
      goal: t("Soft circular screen transition", "柔边圆形画面转场") + " — " + localized(coverDissolveCopy.what, lang),
      stage: localized(coverDissolveCopy.stage, lang),
      method: [localized(coverDissolveCopy.principle, lang), localized(coverDissolveCopy.playback, lang)],
      parameters: settings.length ? settings : t(
        "Expose size (window radius) and edgeBlurLength (feather width), both in normalized screen-height units.",
        "开放 size（窗口半径）与 edgeBlurLength（边缘过渡宽度），均以屏幕高度归一化后的单位表示。",
      ),
      checks: localized(coverDissolveCopy.checks, lang),
    });
  }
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
  if (item.kind === "shader" && (item.name === "energyBallCenter" || item.name === "energyBallBack" ||
      (item.group === "Shader2D" && item.name === "fire"))) {
    // Standalone orb and flame presets differ from the raw ShaderLab defaults.
    const fields = view?.parameters.get(item.name) ?? [];
    const active = fields.filter(field => !field.hidden).map(field =>
      settingNameValue(field.label.split(" · ")[0], round(field.read?.() ?? field.value), lang, field.hint));
    const defaults = item.name === "fire"
      ? "_Color=(1,0.07747,0,1), _scale=0.602, _speed=10, _len=2"
      : item.name === "energyBallBack"
        ? "_Color=(0.14,0.62,1), _Area=0.27, _Speed=1"
        : "_Color=(0.07,0.21,0.57), _Color1=(0.52,0.97,1), _Area=0.449, _Speed=1.21, _GlowRange=0.334, _GlowColor=(0.649,1.126,1.721), _Strength=5";
    return formatEffectBrief(lang, {
      goal: descriptor.goal,
      stage: item.name === "fire" ? t(
        "Stand a double-sided 1.55 × 1.7 sprite above a dark reflective floor. Start facing it from 3.4° above horizontal. Keep the sprite fixed during orbit.",
        "在深色反射地面上竖放一张 1.55 × 1.7 的双面精灵。初始镜头从正面俯视 3.4°，手动环绕时面片保持固定。")
        : t("Center a sphere of radius 0.85 in a dark studio with a softly reflecting floor.",
          "在深色展台中央摆放半径 0.85 的球体，地面保留柔和倒影。"),
      method: [descriptor.method, t("Support orbit, zoom, pause, resume and reset.", "支持环绕、缩放、暂停、继续和重置。")],
      parameters: active.length ? active : defaults,
      checks: descriptor.checks,
    });
  }
  const methods: string[] = [descriptor.method],
    checks: string[] = [descriptor.checks],
    settings: string[] = [];
  const manifest = view?.manifest;
  const groups = [...(view?.parameters ?? [])];
  if (study && manifest && item.kind === "scene" && !materialPreview) {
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
        if (featureNames[need]) methods.push(t(...featureNames[need]));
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
  if (!view && item.name === "cloth") {
    settings.push(t("Weave density 1, fiber roughness 0.63, fabric sheen 1, texture tiling 1.",
      "织纹密度 1，纤维粗糙度 0.63，绒面光泽 1，纹理平铺倍数 1。"));
  }
  if (materialPreview && modelId === "quinn") {
    // Preview animation belongs to the shared input, not to an individual material slot.
    const fields: Edit[] = [...(view?.previewModel?.controls ?? []), ...groups.flatMap(([, fields]) => fields)];
    for (const key of ["PreviewAnimation", "AnimationSpeed"]) {
      const field = fields.find(field => field.label === key);
      if (!field) continue;
      const value = round(field.read?.() ?? field.value);
      const option = Number.isInteger(value) ? parameterChoices(key, lang)?.[value] : undefined;
      settings.push(settingNameValue(key, value, lang) + (option ? " · " + option : ""));
    }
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
    stage: materialPreview ? [
      modelId === "quinn" ? t(
        "Use Quinn.glb if available or a redistributable rigged humanoid. Include Running, Walking, Dance and Idle skeletal clips. Present it in a charcoal studio with soft lighting and a low-contrast checker floor.",
        "优先使用 Quinn.glb，缺少时选用可分发的带骨骼人形，提供 Running、Walking、Dance、Idle 四种骨骼动作。在深灰展台中配置柔光和低对比度棋盘格地面。",
      ) : modelId === "cloth" ? localized(clothSetup, lang) : t("Use the selected preview surface: ", "使用当前选择的预览模型：") + modelName + ".",
      primitiveComparison && item.kind === "scene" ? t(
        "Place three views side by side: surface points, triangle edges and displaced faces. Feed all three from the same surface and animated pose. Points and lines must remain open primitives with no filled or depth-only shell.",
        "从左到右并排展示表面采样点、三角形边线和逐面位移，三种视图共用相同表面与动画姿态。点和线保持通透，不添加实体或仅写深度的衬底。",
      ) : !Object.hasOwn(compositions, "unity:" + item.id) ? t(
        "Show only one material subject at a time. Apply the active material and its companion passes to the selected model; preserve the parameter values and allow switching material presets.",
        "每次只展示一个材质主体，将当前材质及配套渲染遍应用到所选模型，保留参数值并支持预设切换。",
      ) : t(
        "Apply the current material and every companion pass to the selected model; preserve the parameter values and any material-preset comparisons.",
        "将当前材质及其所有配套渲染遍应用到所选模型，保留参数值与材质预设对照。",
      ),
      t(
        "Offer the humanoid, sphere, cube, capsule, plane, cylinder, draped cloth, faceted crystal and local mesh as preview inputs. Switching inputs preserves material settings and refits the camera. Keep the camera fixed during animation; support pause, orbit, zoom and reset.",
        "预览模型提供人形角色、球体、立方体、胶囊体、平面、圆柱体、褶皱布料、切面晶体与本地网格。切换模型时保留材质参数并重新取景；动作播放期间镜头固定，支持暂停、环绕、缩放与复位。",
      ),
    ].join(" ") : item.kind === "scene" && (item.name === "Grass" || item.name === "Owerdraw")
      ? localized(meadowStage, lang) : undefined,
    method: distinct(methods),
    parameters: distinct(settings),
    checks: distinct(checks),
  });
}
