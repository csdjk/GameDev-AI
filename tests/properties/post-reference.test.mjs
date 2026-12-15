import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { usesUnityImageReference } from "../../website/unity/reference-input.ts";

const archive = JSON.parse(readFileSync(new URL("../../website/public/unity-index.json", import.meta.url)));
const items = [...archive.scenes, ...archive.programs];

test("Unity image filters use the reference in both their scene and standalone shader previews", () => {
  for (const name of ["BoxBlur", "GlitchArt", "RadialBlur", "GaussianBlur_qianmo"]) {
    const variants = items.filter(item => item.name === name);
    assert(variants.some(item => item.kind === "scene"), name + " scene is present");
    assert(variants.some(item => item.kind === "shader"), name + " shader is present");
    assert(variants.every(usesUnityImageReference), name + " uses the image in both routes");
  }
});

test("HDR, depth, temporal motion and refractive geometry retain real scene inputs", () => {
  // Some scene inputs now live only in the retained shaders' dependencies.
  const sceneDependent = [...items, ...archive.dependencies.scenes, ...archive.dependencies.programs].filter(item =>
    /^(Depth|CommandBuffer|ToneMapping|SubsurfaceScattering)$/.test(item.group) ||
    /^(Bloom|BloomMobile|MotionBlur|004_MotionBlur|OcclusionDissolve)$/.test(item.name));
  assert(sceneDependent.length > 20, "the guard exercises the archived scene-dependent studies");
  for (const item of sceneDependent)
    assert.equal(usesUnityImageReference(item), false, item.group + "/" + item.name);
});

test("New or unrelated programs do not opt in from a blur name or post-effect group alone", () => {
  for (const item of [
    { kind: "compute", group: "ScreenEffect", name: "BoxBlur" },
    { kind: "shader", group: "CommandBuffer", name: "BoxBlur" },
    { kind: "shader", group: "ScreenEffect", name: "FutureDepthBlur" },
    { kind: "scene", group: "ScreenEffect", name: "FutureEmissiveBloom" },
  ]) assert.equal(usesUnityImageReference(item), false);
});
