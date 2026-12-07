import * as T from "three";

type Uniforms = Record<string, T.IUniform>;
const blends: Record<string, T.BlendingDstFactor> = {
  zero: T.ZeroFactor,
  one: T.OneFactor,
  dstcolor: T.DstColorFactor,
  srccolor: T.SrcColorFactor,
  oneminusdstcolor: T.OneMinusDstColorFactor,
  srcalpha: T.SrcAlphaFactor,
  oneminussrccolor: T.OneMinusSrcColorFactor,
  dstalpha: T.DstAlphaFactor,
  oneminusdstalpha: T.OneMinusDstAlphaFactor,
  oneminussrcalpha: T.OneMinusSrcAlphaFactor,
};
const numericBlends = [
  "zero",
  "one",
  "dstcolor",
  "srccolor",
  "oneminusdstcolor",
  "srcalpha",
  "oneminussrccolor",
  "dstalpha",
  "oneminusdstalpha",
  "srcalphasaturate",
  "oneminussrcalpha",
];
const comparisons = [
  "off",
  "never",
  "less",
  "equal",
  "lequal",
  "greater",
  "notequal",
  "gequal",
  "always",
];
const depth: Record<string, T.DepthModes> = {
  never: T.NeverDepth,
  less: T.LessDepth,
  equal: T.EqualDepth,
  lequal: T.LessEqualDepth,
  greater: T.GreaterDepth,
  notequal: T.NotEqualDepth,
  gequal: T.GreaterEqualDepth,
  always: T.AlwaysDepth,
};
const stencil: Record<string, T.StencilFunc> = {
  never: T.NeverStencilFunc,
  less: T.LessStencilFunc,
  equal: T.EqualStencilFunc,
  lequal: T.LessEqualStencilFunc,
  greater: T.GreaterStencilFunc,
  notequal: T.NotEqualStencilFunc,
  gequal: T.GreaterEqualStencilFunc,
  always: T.AlwaysStencilFunc,
};
const operations: Record<string, T.StencilOp> = {
  keep: T.KeepStencilOp,
  zero: T.ZeroStencilOp,
  replace: T.ReplaceStencilOp,
  incrsat: T.IncrementStencilOp,
  decrsat: T.DecrementStencilOp,
  invert: T.InvertStencilOp,
  incrwrap: T.IncrementWrapStencilOp,
  decrwrap: T.DecrementWrapStencilOp,
};
export function applyUnityState(
  mat: T.RawShaderMaterial,
  state: Record<string, string>,
  u: Uniforms,
  queue: number,
) {
  const resolve = (text: string | undefined, enumNames: string[] = []) => {
    const field = text?.match(/^\[(\w+)\]$/)?.[1];
    const value = field ? u[field]?.value : text;
    return enumNames[Number(value)] ?? String(value ?? "").toLowerCase();
  };
  const cull = resolve(state.Cull, ["off", "front", "back"]);
  mat.side =
    cull === "off" ? T.DoubleSide : cull === "front" ? T.BackSide : T.FrontSide;
  const ztest = resolve(state.ZTest, comparisons);
  mat.depthTest = ztest !== "off";
  mat.depthFunc = depth[ztest] ?? T.LessEqualDepth;
  mat.depthWrite = resolve(state.ZWrite, ["off", "on"]) !== "off";
  mat.colorWrite = resolve(state.ColorMask) !== "0";
  const blend = (state.Blend ?? "off")
    .split(/\s+/)
    .map((s) => resolve(s, numericBlends));
  mat.transparent =
    queue >= 3000 ||
    (blend[0] !== "off" && !(blend[0] === "one" && blend[1] === "zero"));
  mat.blending = T.NoBlending;
  if (blend[0] !== "off" && blend.length >= 2) {
    mat.blending = T.CustomBlending;
    mat.blendSrc =
      blend[0] === "srcalphasaturate"
        ? T.SrcAlphaSaturateFactor
        : (blends[blend[0]] ?? T.OneFactor);
    mat.blendDst = blends[blend[1]] ?? T.ZeroFactor;
    mat.blendSrcAlpha = blends[blend[2]] ?? null;
    mat.blendDstAlpha = blends[blend[3]] ?? null;
    const op = resolve(state.BlendOp);
    mat.blendEquation =
      op === "sub"
        ? T.SubtractEquation
        : op === "revsub"
          ? T.ReverseSubtractEquation
          : op === "min"
            ? T.MinEquation
            : op === "max"
              ? T.MaxEquation
              : T.AddEquation;
  }
  if (Object.keys(state).some((key) => key.startsWith("stencil"))) {
    mat.stencilWrite = true;
    mat.stencilRef = Number(resolve(state.stencilref)) || 0;
    mat.stencilFuncMask = state.stencilreadmask
      ? Number(resolve(state.stencilreadmask))
      : 255;
    mat.stencilWriteMask = state.stencilwritemask
      ? Number(resolve(state.stencilwritemask))
      : 255;
    mat.stencilFunc =
      stencil[resolve(state.stencilcomp, comparisons)] ?? T.AlwaysStencilFunc;
    const table = Object.keys(operations);
    mat.stencilFail =
      operations[resolve(state.stencilfail, table)] ?? T.KeepStencilOp;
    mat.stencilZFail =
      operations[resolve(state.stencilzfail, table)] ?? T.KeepStencilOp;
    mat.stencilZPass =
      operations[resolve(state.stencilpass, table)] ?? T.KeepStencilOp;
  }
}
