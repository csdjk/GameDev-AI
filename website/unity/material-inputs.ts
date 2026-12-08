import * as T from "three";
import type { Program } from "./index-types";
import { filmRampFields } from "./thin-film-preview";
import type { UnityMaterial, UnitySceneManifest } from "../unity-assets/types";

export interface Edit {
  label: string;
  hint?: string;
  linearColor?: boolean;
  hidden?: boolean;
  integer?: boolean;
  value: number;
  min: number;
  max: number;
  step: number;
  set(value: number): void;
  read?(): number;
}
function editFields(
  program: Program | undefined,
  material: T.Material,
): Edit[] {
  if (!(material instanceof T.ShaderMaterial) || !program) return [];
  if (material.userData.studioBrush) return material.userData.studioBrush;
  if (material.userData.previewPass)
    return [
      {
        label: "Forward / LitTest1",
        value: 0,
        min: 0,
        max: 1,
        step: 1,
        set(next) {
          material.userData.previewPass(next);
          this.value = next;
        },
      },
    ];
  return program.properties.flatMap((p) => {
    const uniform = material.uniforms[p.key];
    if (material.userData.stencilLesson && p.key === "_MaskID" && uniform)
      return [
        {
          label: "_MaskID",
          value: 1,
          min: 0,
          max: 3,
          step: 1,
          set(next: number) {
            uniform.value = material.stencilRef = next;
            this.value = next;
          },
        },
      ];
    const modes: Record<string, number> = {
      _TYPE: 3,
      _ColorSpace: 2,
      _SWITCH: 1,
      _SrcBlend: 10,
      _DstBlend: 10,
      _CullMode: 2,
      _ZTestMode: 8,
      _ZWriteMode: 1,
      _StencilComp: 8,
      _Stencil: 255,
      _StencilReadMask: 255,
      _StencilWriteMask: 255,
    };
    const mode = material.userData.studioProperty ? modes[p.key] : undefined;
    if (
      material.userData.studioProperty &&
      mode === undefined &&
      !/^FastVolumeLight$/.test(program.name)
    )
      return [];
    if (mode !== undefined && uniform)
      return [
        {
          label:
            p.key === "_ColorSpace"
              ? "_ColorSpace · 0 / Gamma / Linear"
              : p.key,
          min: 0,
          max: mode,
          step: 1,
          value: Number(uniform.value),
          set(next: number) {
            uniform.value = next;
            material.userData.studioProperty(p.key, next);
            this.value = next;
          },
        },
      ];
    if (uniform && /^(Color|Vector)$/i.test(p.type)) {
      const value = uniform.value;
      const parts =
        Array.isArray(value) || ArrayBuffer.isView(value)
          ? Array.from(value as ArrayLike<number>)
          : value?.toArray?.();
      if (!parts || parts.length < 2 || parts.length > 4) return [];
      return (parts as number[]).map((v, axis) => {
        const isColor = p.type.toLowerCase() === "color",
          component = (isColor ? "rgba" : "xyzw")[axis];
        const min = isColor ? Math.min(0, v) : Math.min(-1, -2 * Math.abs(v));
        const max = Math.max(1, Math.abs(v) * (isColor ? 1 : 2));
        return {
          label: p.key + "." + component,
          hint: p.label,
          linearColor: isColor && value?.isColor === true,
          // Coat colors and the two water tints contribute RGB only. The laser
          // opacity, where supported, has a separate Fresnel alpha control.
          hidden: component === "a" && (program.group === "FilmInterference" ||
            (program.id === "0ecf53bc3ace8d843a1be8af31c67dc4" && (p.key === "_ShallowColor" || p.key === "_DeepColor"))),
          integer: false,
          min,
          max,
          step: (max - min) / 200,
          value: v,
          read() {
            const current = uniform.value;
            return (
              current.getComponent?.(axis) ??
              current[component] ??
              current[axis]
            );
          },
          set(next: number) {
            const current = uniform.value;
            if (Array.isArray(current) || current instanceof Float32Array)
              current[axis] = next;
            else if (current?.setComponent) current.setComponent(axis, next);
            else if (current?.isColor) current[component] = next;
            this.value = next;
          },
        };
      });
    }
    if (
      !uniform ||
      typeof uniform.value !== "number" ||
      !/^(?:Range|Float|Int)/i.test(p.type)
    )
      return [];
    const limits = p.type.match(/Range\(\s*([-+.\d]+)\s*,\s*([-+.\d]+)\s*\)/i);
    const value = uniform.value;
    const min = limits ? Number(limits[1]) : Math.min(0, -2 * Math.abs(value));
    const max = limits ? Number(limits[2]) : Math.max(1, 2 * Math.abs(value));
    if (!Number.isFinite(min + max + value) || max <= min) return [];
    return [
      {
        label: p.key + (p.label && p.label !== p.key ? " · " + p.label : ""),
        min,
        max,
        integer: p.type === "Int",
        step: p.type === "Int" ? 1 : (max - min) / 200,
        value,
        read: () => uniform.value,
        set(next: number) {
          uniform.value = next;
          this.value = next;
        },
      },
    ];
  });
}

export interface MaterialInputs {
  name: string;
  program: Program | undefined;
  material: T.Material;
}

function combineFields(fields: Edit[]): Edit {
  const first = fields[0];
  if (fields.length === 1) return first;
  // Sprite instances and baked variants can use independent uniforms for one material asset.
  return {
    ...first,
    read() {
      const value = first.read?.();
      if (value === undefined) return NaN;
      return fields.every(
        (field) => Math.abs((field.read?.() ?? value) - value) < 1e-6,
      )
        ? value
        : NaN;
    },
    set(next) {
      for (const field of fields) field.set(next);
      this.value = next;
    },
  };
}

// In the mesh-ring variant the auxiliary camera clears to transparent and sees
// no producers. Its base-water ring texture cannot contribute to the visible
// surface; the moving particle geometry supplies its own bump controls.
function hasEmptyRingMask(source?: UnityMaterial, manifest?: UnitySceneManifest) {
  const texture = source?.textures.find(slot => slot.name === "_RingTex")?.id;
  if (!texture || !manifest) return false;
  const cameras = manifest.nodes.filter(n => n.active && n.camera?.enabled && n.camera.target === texture);
  return cameras.length > 0 && cameras.every(({ camera }) =>
    camera!.clear === "SolidColor" && camera!.background[3] === 0 &&
    !manifest.nodes.some(n => n.active && n.enabled && (camera!.mask & (1 << n.layer)) &&
      (n.mesh || n.particles || n.sprite || n.terrain)));
}

export function bindDrawnInputs(
  renderer: T.WebGLRenderer,
  drawn: Set<T.Material>,
  programs: Map<string, Program>,
  candidates: MaterialInputs[],
  standalone: MaterialInputs | undefined,
  parameters: Map<string, Edit[]>,
  manifest?: UnitySceneManifest,
) {
  const activeMaterials = new Set<string>();
  const activeUniforms = new Set<T.IUniform>();
  let shaderTime = false;
  for (const mat of drawn) {
    const source = mat.userData.unity as UnityMaterial | undefined;
    if (source?.id) activeMaterials.add(source.id);
    if (!(mat instanceof T.ShaderMaterial)) continue;
    // Three caches the linked GPU program per material. Only uniforms in its
    // active map influence this pass; exporter defaults also include unused properties.
    const props = renderer.properties.get(mat) as {
      currentProgram?: { getUniforms(): { map: Record<string, unknown> } };
    };
    const linked = props.currentProgram?.getUniforms().map;
    const declared: string[] | undefined = mat.userData.unityShader?.uniformNames;
    for (const [key, uniform] of Object.entries(mat.uniforms)) {
      if (linked ? !(key in linked) : declared && !declared.includes(key)) continue;
      if (key === "_RingPower" && !mat.userData.waterContacts && hasEmptyRingMask(source, manifest)) continue;
      activeUniforms.add(uniform);
      if (["_Time", "_SinTime", "_CosTime"].includes(key)) shaderTime = true;
    }
    if (source?.id && !standalone)
      candidates.push({
        name: source.name + " · " + source.id.slice(0, 6),
        program: programs.get(source.shaderPath),
        material: mat,
      });
  }

  const seen = new Set<T.Material>();
  const groups = new Map<string, Map<string, Edit[]>>();
  for (const binding of standalone ? [standalone] : candidates) {
    const { name, program, material } = binding;
    if (!(material instanceof T.ShaderMaterial) || seen.has(material)) continue;
    seen.add(material);
    // An additive or lightmapped pass may draw a clone sharing the owner's inputs.
    if (
      !drawn.has(material) &&
      !Object.values(material.uniforms).some((u) => activeUniforms.has(u))
    )
      continue;
    if (material.userData.unity?.id)
      activeMaterials.add(material.userData.unity.id);
    let fields = editFields(program, material);
    const custom = material.userData;
    if (
      custom.unityShader &&
      !custom.studioProperty &&
      !custom.studioBrush &&
      !custom.previewPass &&
      !custom.stencilLesson
    ) {
      fields = fields.filter((field) => {
        const key = field.label.split(/[. ]/, 1)[0];
        return (
          activeUniforms.has(material.uniforms[key]) || key === "_SamplerState"
        );
      });
    }
    if (standalone && program?.group === "FilmInterference" && program.name === "SimpleColorRamp")
      fields.unshift(...filmRampFields(material));
    if (!fields.length) continue;
    const group = groups.get(name) ?? new Map<string, Edit[]>();
    groups.set(name, group);
    for (const field of fields) {
      const instances = group.get(field.label);
      if (instances) instances.push(field);
      else group.set(field.label, [field]);
    }
  }
  for (const [name, group] of groups)
    parameters.set(name, [...group.values()].map(combineFields));
  return { activeMaterials, shaderTime };
}
