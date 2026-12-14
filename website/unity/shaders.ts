import * as T from "three";
import index from "./shaders/index.json";
import type { UnityMaterial } from "../unity-assets/types";
import { attachGrab } from "./shaders-grab";
import { sampleTexture } from "./sample-texture";
import { prepareReflectionStudy } from "./reflection-study";
import { applyUnityState } from "./shaders-state";
import { initialUnityBuffers } from "./shaders-buffer";
export { bindUnityBuffer } from "./shaders-buffer";
import { attachUnityFrame } from "./shaders-frame";
import { installStudioReflections } from "./studio-reflections";

interface PassInfo {
  index: number;
  name: string;
  mode: string;
  reason?: string;
  adapter?: string;
  sourceIssue?: string;
  buffers?: Record<string, number>;
  action?: string;
  texture?: string;
}
export interface ShaderInfo {
  credit?: {
    title: string;
    author: string;
    url: string;
    terms: string;
    notice: string;
  };
  name: string;
  source: string;
  primary: number | null;
  passes: PassInfo[];
  needs: string[];
  grabTexture?: string;
}
interface Program {
  index: number;
  state: Record<string, string>;
  vertex: string;
  fragment: string;
  keywords?: string[];
}
interface Bundle {
  defaults: { name: string; type: string; value: number[]; texture: string }[];
  programs: Program[];
}
// The linker reports a whole vec4 as active even when every pass reads only its RGB.
const channelMasks = new WeakMap<Bundle, Record<string, number>>();
const displayMasks = new WeakMap<Bundle, Record<string, number>>();
function displayedChannels(pass: Program) {
  // For direct RGB presentation, the fourth component of a plain, unblended
  // output is discarded. Keep complex expressions, coverage, and blends intact.
  if (!/^(off|one (one|zero))$/i.test(pass.state.Blend ?? "off") ||
      !/^off$/i.test(pass.state.AlphaToMask ?? "off")) return pass.fragment;
  return pass.fragment
    .replace(/\b(u_xlat\w*)\s*=\s*([^;{}]+);\s*SV_Target0\s*=\s*\1\s*;\s*return\s*;/g,
      "SV_Target0 = $2; return;")
    .replace(/\bSV_Target0\s*=\s*(\w+(?:\.[xyzwrgba]{4})?)(?:\s*\*\s*(\w+(?:\.[xyzwrgba]{4})?))?\s*;/g,
      (_, left: string, right?: string) => {
        const rgb = (operand: string) => operand.includes(".") ? operand.slice(0, -1) : operand + ".xyz";
        return "SV_Target0.xyz = " + rgb(left) + (right ? " * " + rgb(right) : "") + ";";
      });
}
function usedChannels(bundle: Bundle, display = false) {
  const cache = display ? displayMasks : channelMasks;
  const cached = cache.get(bundle);
  if (cached) return cached;
  const masks: Record<string, number> = Object.create(null);
  for (const property of bundle.defaults)
    if (/^(Color|Vector)$/i.test(property.type) && /^[_a-z]\w*$/i.test(property.name)) masks[property.name] = 0;
  const names = Object.keys(masks);
  if (names.length) {
    const references = new RegExp("\\b(" + names.join("|") + ")\\b(?:\\s*\\.\\s*([xyzwrgba]{1,4})\\b)?", "g");
    for (const pass of bundle.programs) {
      const source = (pass.vertex + "\n" + (display ? displayedChannels(pass) : pass.fragment))
        .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")
        .replace(/\b(?:UNITY_UNIFORM|uniform)\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+\w+(?:\s*\[[^\]]*\])?\s*;/g, "");
      for (const [, name, swizzle] of source.matchAll(references)) {
        if (!swizzle) masks[name] = 15; // Includes vector reads, indexing, helper calls and copies.
        else for (const channel of swizzle) masks[name] |= 1 << ("xyzwrgba".indexOf(channel) % 4);
      }
    }
  }
  cache.set(bundle, masks);
  return masks;
}
type Descriptor = Partial<UnityMaterial>;
const catalogue: Record<string, ShaderInfo> = index;
const byName = new Map<string, string>(),
  byPath = new Map<string, string>();
for (const [id, item] of Object.entries(catalogue)) {
  byPath.set(item.source, id);
  if (!byName.has(item.name)) byName.set(item.name, id);
}
const resolve = (key: string) =>
  catalogue[key]
    ? key
    : (byPath.get(key.replaceAll("\\", "/")) ?? byName.get(key));
export function lookupUnityShader(key: string): ShaderInfo | undefined {
  return catalogue[resolve(key) ?? ""];
}
// A lazy raw import gives Vite one content-hashed chunk per program.
// Eager URL imports also fetched every URL wrapper on the development server.
const files = import.meta.glob<string>("./shaders/programs/*.unityshader", {
  query: "?raw",
  import: "default",
});
const bundles = new Map<string, Promise<Bundle>>();
function loadBundle(id: string) {
  let promise = bundles.get(id);
  if (!promise) {
    const read = files["./shaders/programs/" + id + ".unityshader"];
    promise = read
      ? read().then(source => JSON.parse(source) as Bundle)
      : Promise.reject(new Error("Could not load shader " + id));
    bundles.set(id, promise);
    promise.catch(() => bundles.delete(id));
  }
  return promise;
}

const neutral = new Map<string, T.Texture>();
function fallback(name: string, preset: string, kind: string): T.Texture {
  const role =
    kind === "sampler3D"
      ? "volume"
      : name === "_CameraDepthTexture"
        ? "black"
        : name === "_LightTexture0"
          ? "attenuation"
          : /unity_SpecCube/.test(name)
            ? "probe"
            : preset.toLowerCase() || "white";
  const cached = neutral.get(role);
  if (cached) return cached;
  let texture: T.Texture;
  if (role === "volume") {
    const volume = new T.Data3DTexture(
      new Uint8Array([255, 255, 255, 255]),
      1,
      1,
      1,
    );
    volume.format = T.RGBAFormat;
    volume.needsUpdate = true;
    texture = volume;
  } else {
    const size = role === "attenuation" || role === "probe" ? 64 : 1;
    const data = new Uint8Array(size * 4);
    for (let i = 0; i < size; i++) {
      const t = i / (size - 1 || 1);
      const value =
        role === "attenuation"
          ? Math.round((255 * (1 - t) * (1 - t)) / (1 + 8 * t))
          : role === "gray" || role === "grey" || role === "_skybox"
            ? 128
            : role === "black"
              ? 0
              : 255;
      const pixel =
        role === "bump" || role === "normal"
          ? [128, 128, 255, 255]
          : role === "probe"
            ? [32 + 67 * t, 36 + 76 * t, 43 + 91 * t, 255]
            : [value, value, value, 255];
      data.set(pixel, i * 4);
    }
    texture = new T.DataTexture(
      data,
      role === "probe" ? 1 : size,
      role === "probe" ? size : 1,
      T.RGBAFormat,
    );
    texture.magFilter = T.LinearFilter;
    texture.minFilter = T.LinearFilter;
    texture.needsUpdate = true;
  }
  texture.userData.unityFallback = role;
  neutral.set(role, texture);
  return texture;
}
function initialUniform(type: string, n: number) {
  const width = Number(type.match(/(?:vec|mat)(\d)/)?.[1] ?? 1);
  const size = (type.startsWith("mat") ? width * width : width) * n;
  if (size === 1) return 0;
  const value = new Float32Array(size);
  if (type.startsWith("mat"))
    for (let i = 0; i < width; i++) value[i * (width + 1)] = 1;
  return value;
}
function put(
  u: Record<string, T.IUniform>,
  name: string,
  value: number | number[],
) {
  if (!u[name]) return;
  if (Array.isArray(value)) {
    const prev = u[name].value;
    u[name].value =
      typeof prev === "number"
        ? (value[0] ?? 0)
        : new Float32Array(value.slice(0, prev?.length ?? value.length));
  } else u[name].value = value;
}
function shaderID(d: Descriptor) {
  return [d.shaderGuid, d.shaderPath, d.shader]
    .filter((v): v is string => !!v)
    .map(resolve)
    .find(Boolean);
}

// Start only the primary bundles the factory will use. Material construction
// still runs in source order and consumes the same cached request.
export function prepareShaderBundles(materials: readonly UnityMaterial[]) {
  for (const source of materials) {
    const id = shaderID(source);
    if (!id || bundles.has(id)) continue;
    const info = catalogue[id];
    const pass = info.passes.find(p => p.index === info.primary);
    if (pass && !pass.reason && !pass.action && pass.adapter !== "shadow-receiver")
      void loadBundle(id);
  }
}

export async function createUnityShaderMaterial(
  d: Descriptor,
  textures: Map<string, T.Texture> = new Map(),
  passIndex?: number,
): Promise<T.ShaderMaterial | null> {
  const id = shaderID(d);
  if (!id) return null;
  const info = catalogue[id];
  const step = passIndex ?? info.primary;
  if (step === null) return null;
  const pass = info.passes.find((p) => p.index === step);
  if (!pass || pass.reason || pass.action) return null;
  if (pass.adapter === "shadow-receiver") {
    const lib = T.ShaderLib.shadow,
      tint = d.colors?.find((v) => v.name === "_Color")?.value ?? [1, 1, 1, 1];
    const uniforms = T.UniformsUtils.clone(lib.uniforms);
    uniforms._Color = { value: new T.Vector4().fromArray(tint) };
    const fragment = lib.fragmentShader
      .replace("uniform vec3 color;", "uniform vec4 _Color;")
      .replace(
        "vec4( color, opacity * ( 1.0 - getShadowMask() ) )",
        "_Color * getShadowMask()",
      )
      .replace("#include <colorspace_fragment>", "");
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader: lib.vertexShader,
      fragmentShader: fragment,
      lights: true,
      toneMapped: false,
    });
    material.name = d.name ?? info.name;
    material.userData.unityShader = { id, passIndex: step, needs: info.needs };
    return material;
  }
  const bundle = await loadBundle(id),
    options = bundle.programs.filter((p) => p.index === step);
  const active = new Set(d.keywords ?? []);
  let program = options[0],
    score = 0;
  for (const option of options)
    for (const variant of option.keywords ?? []) {
      const keys = variant.split(" ").filter(Boolean);
      if (keys.length > score && keys.every((key) => active.has(key))) {
        program = option;
        score = keys.length;
      }
    }
  if (!program) return null;
  const u: Record<string, T.IUniform> = {};
  const kinds = new Map<string, string>();
  const text = program.vertex + "\n" + program.fragment;
  for (const m of text.matchAll(
    /(?:\buniform|\bUNITY_UNIFORM)\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)(?:\[(\d+)\])?\s*;/g,
  )) {
    const [, type, name, n] = m;
    if (
      [
        "modelViewMatrix",
        "projectionMatrix",
        "modelMatrix",
        "normalMatrix",
        "viewMatrix",
      ].includes(name)
    )
      continue;
    u[name] = { value: initialUniform(type, Number(n ?? 1)) };
    kinds.set(name, type);
  }
  if (info.source.endsWith("/ShaderToy/fog.shader")) {
    put(u, "hlslcc_mtx3x3m3", [
      0.33338, -0.87887, 0.15162, 0,
      0.56034, 0.32651, 0.69596, 0,
      -0.71817, -0.15323, 0.61339, 0,
    ].map(value => value * 1.93));
  }
  // Render-state properties can be optimized out of the GLSL and still govern the pass.
  for (const item of bundle.defaults) {
    if (item.type === "Texture") continue;
    if (!u[item.name])
      u[item.name] = {
        value:
          item.value.length > 1
            ? new Float32Array(item.value)
            : (item.value[0] ?? 0),
      };
    put(u, item.name, item.value);
  }
  for (const prop of [
    ...(d.floats ?? []),
    ...(d.colors ?? []),
    ...(d.vectors ?? []),
  ]) {
    if (!u[prop.name]) u[prop.name] = { value: prop.value };
    put(u, prop.name, prop.value);
  }
  const owned = new Set<T.Texture>();
  for (const [name, type] of kinds) {
    if (!type.includes("sampler") || type === "usampler2D") continue;
    const slot = d.textures?.find((s) => s.name === name);
    const supplied = slot ? textures.get(slot.id) : undefined;
    let texture =
      supplied ??
      fallback(
        name,
        bundle.defaults.find((p) => p.name === name)?.texture ??
          // This undeclared global sampler uses Unity's gray default until Start
          // binds the snow camera's render texture. It is absent from Properties.
          (name === "_MaskTex" && info.source.endsWith("/SnowGround2/Shader/SnowGround.shader") ? "gray" : ""),
        type,
      );
    if (!supplied && slot?.id && name === "_MaskTex" && info.name === "lcl/Character/SimpleCharacter") {
      // An assigned but unavailable packed mask must not enable HDR emission everywhere.
      texture = sampleTexture(name, info.source);
      owned.add(texture);
    }
    // The original Gamma project samples sRGB byte values directly. Keep the loader's
    // texture untouched so conventional Three materials can use their linear workflow.
    if (
      supplied?.colorSpace === T.SRGBColorSpace ||
      (info.name === "lcl/TextureSamplerState" && name === "_MainTex")
    ) {
      texture = texture.clone();
      texture.colorSpace = T.NoColorSpace;
      texture.needsUpdate = true;
      owned.add(texture);
    }
    u[name].value = texture;
    const image = texture.image as { width?: number; height?: number } | null;
    const w = image?.width || 1,
      h = image?.height || 1;
    put(u, name + "_TexelSize", [1 / w, 1 / h, w, h]);
    put(u, name + "_ST", [
      ...(slot?.scale ?? [1, 1]),
      ...(slot?.offset ?? [0, 0]),
    ]);
  }
  for (const [name] of kinds) {
    if (name.endsWith("_ST") && u[name].value.every((n: number) => n === 0))
      put(u, name, [1, 1, 0, 0]);
  }
  put(u, "unity_WorldTransformParams", [0, 0, 0, 1]);
  put(u, "unity_LightmapST", [1, 1, 0, 0]);
  put(u, "unity_OcclusionMaskSelector", [1, 0, 0, 0]);
  put(u, "unity_SpecCube0_HDR", [1, 1, 0, 0]);
  put(u, "unity_SpecCube1_HDR", [1, 1, 0, 0]);
  // Custom reflection probes use the same Unity DecodeHDR multiplier.
  // The studio supplies linear radiance rather than RGBM-encoded alpha.
  put(u, "_CustomReflectTex_HDR", [1, 1, 0, 0]);
  put(u, "unity_MaxOutputValue", 65504);
  put(u, "unity_OneOverOutputBoost", 1);
  const mat = new T.RawShaderMaterial({
    name: d.name ?? info.name,
    glslVersion: T.GLSL3,
    uniforms: u,
    vertexShader: program.vertex,
    fragmentShader: program.fragment,
    toneMapped: false,
  });
  mat.defaultAttributeValues = {
    ...mat.defaultAttributeValues,
    color: [1, 1, 1],
    normal: [0, 1, 0],
    tangent: [1, 0, 0, 1],
    uv: [0, 0],
    uv1: [0, 0],
    uv2: [0, 0],
    uv3: [0, 0],
  } as typeof mat.defaultAttributeValues;
  // Unity's Gamma shaders write display RGB. Only the studio's linear color
  // attachments need decoding; depth/mask captures and direct output retain the
  // original bytes. Wrap main so early returns and live shader variants agree.
  u.unityDecodeDisplayRGB = { value: false };
  mat.onBeforeCompile = (shader) => {
    const physical = info.name === "lcl/LcLStandardPBR" || info.name === "lcl/PBR/PBR_Custom";
    // A zero normal or antiparallel light and view has no defined GGX half vector.
    // Smith visibility also vanishes when neither direction sees the surface.
    const fragment = physical ? shader.fragmentShader
      .replace(/inversesqrt\((u_xlat[\w.]*)\)/g, "inversesqrt(max($1, 1e-8))")
      .replace(/0\.5 \/ (u_xlat[\w.]*);/g, "($1 > 1e-8 ? 0.5 / $1 : 0.);")
      .replace(/float\(1\.0\) \/ float\((u_xlat[\w.]*)\);/g, "($1 > 1e-8 ? 1. / $1 : 0.);")
      : shader.fragmentShader;
    const output = fragment.match(/\bout\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+(SV_Target0)\s*;/i)?.[1];
    if (!output) return;
    const grab = info.grabTexture;
    // A legacy Gamma GrabPass samples display-referred RGB. The shared studio
    // stores linear radiance, so restore the shader's input domain before mixing.
    const sampled = grab ? fragment.replaceAll("texture(" + grab + ",", "unitySampleGrab(" + grab + ",") : fragment;
    const grabHelper = grab ? `
      highp vec4 unitySampleGrab(highp sampler2D source, highp vec2 uv) {
        highp vec4 s = texture(source, uv);
        if (unityDecodeDisplayRGB) {
          highp vec3 c = min(unityFiniteColor(s.rgb), vec3(65504.));
          s.rgb = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055,
                      greaterThan(c, vec3(.0031308)));
        }
        return s;
      }` : "";
    const header = `uniform bool unityDecodeDisplayRGB;
      highp vec3 unityFiniteColor(highp vec3 value) {
        value = mix(value, vec3(0.), isinf(value));
        return mix(vec3(0.), value, greaterThanEqual(value, vec3(0.)));
      }
    ` + grabHelper;
    shader.fragmentShader = sampled.replace(/void\s+main\s*\(\s*\)/, header + "\nvoid unitySurface()") + `
      void main() {
        unitySurface();
        if (unityDecodeDisplayRGB) {
          // PBR values above reference white include direct specular radiance.
          // Decode the display range and carry that excess into the HDR target.
          highp vec3 raw = unityFiniteColor(${output}.rgb);
          ${mat.userData.poolRefractionComposite
            ? `${output}.rgb = min(raw, vec3(65504.));`
            : `highp vec3 c = min(raw, vec3(${physical ? "1." : "107.1"}));
          ${output}.rgb = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)),
                              greaterThan(c, vec3(0.04045)));
          ${physical ? `${output}.rgb += clamp(raw - 1., vec3(0.), vec3(65503.));` : ""}`}
          ${output}.a = ${output}.a >= 0. ? min(${output}.a, 1.) : 0.;
        }
      }`;
  };
  applyUnityState(mat, program.state, u, d.queue ?? 2000);
  mat.userData.unityShader = {
    id,
    passIndex: step,
    uniformNames: [...kinds.keys()],
    channelMasks: usedChannels(bundle),
    displayMasks: usedChannels(bundle, true),
    needs: info.needs,
    adapter: pass.adapter,
    lightmap: options.some((o) =>
      o.keywords?.some((k) => k.split(" ").includes("LIGHTMAP_ON")),
    ),
  };
  if (pass.buffers) initialUnityBuffers(mat, pass.buffers);
  if (info.name.endsWith("/ConvertColorSpace") || info.name.endsWith("/FastVolumeLight") || info.name.toLowerCase().endsWith("/shadergui_built-in")) {
    mat.userData.studioProperty = (key: string, value: number) => {
      const keyword = key === "_ColorSpace" ? ["_COLORSPACE_NONE", "_COLORSPACE_GAMMA", "_COLORSPACE_LINEAR"][Math.round(value)]
        : key === "_TYPE" ? ["_TYPE_SPHERE","_TYPE_BOX","_TYPE_CYLINDER","_TYPE_CONE"][Math.round(value)]
        : key === "_SWITCH" ? (value >= .5 ? "_SWITCH_ON" : "") : undefined;
      if (keyword !== undefined) {
        const selected = options.find((candidate) => candidate.keywords?.includes(keyword));
        if (selected && mat.fragmentShader !== selected.fragment) {
          mat.fragmentShader = selected.fragment;
          mat.needsUpdate = true;
        }
      } else applyUnityState(mat, program.state, u, d.queue ?? 2000);
    };
  }
  if (info.name === "lcl/Reflections/ReflectionLocalCubemap" || info.name === "lcl/Reflections/ReflectionUnity")
    await prepareReflectionStudy(mat, d, textures);
  attachUnityFrame(mat, pass.mode, textures);
  if (info.grabTexture) attachGrab(mat, info.grabTexture);
  if (info.name === "lcl/TextureSamplerState" && u._MainTex) {
    const update = mat.onBeforeRender,
      map = u._MainTex.value as T.Texture;
    const old = [map.wrapS, map.wrapT, map.magFilter, map.minFilter] as const;
    let selected = -1, selectedMap: T.Texture | undefined;
    mat.onBeforeRender = function (...args) {
      update.apply(this, args);
      const mode = Math.round(u._SamplerState.value);
      const map = u._MainTex.value as T.Texture;
      if (mode === selected && map === selectedMap) return;
      selected = mode;
      selectedMap = map;
      map.wrapS =
        mode === 0
          ? old[0]
          : mode <= 2
            ? T.RepeatWrapping
            : mode === 5 || mode === 6
              ? T.MirroredRepeatWrapping
              : T.ClampToEdgeWrapping;
      map.wrapT =
        mode === 0 ? old[1] : mode === 9 ? T.RepeatWrapping : map.wrapS;
      map.magFilter =
        mode === 0
          ? old[2]
          : mode % 2 === 1 && mode !== 9
            ? T.NearestFilter
            : T.LinearFilter;
      map.minFilter = mode === 0 ? old[3] : map.magFilter;
      map.needsUpdate = true;
    };
  }
  installStudioReflections(mat);
  mat.addEventListener("dispose", () => owned.forEach((t) => t.dispose()));
  return mat;
}
export { installUnityPasses } from "./shaders-passes";
