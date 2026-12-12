import assert from "node:assert/strict";
import test, { after } from "node:test";
import * as T from "three";
import { createServer } from "vite";

const vite = await createServer({
  root: "website", configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
after(() => vite.close());
const { createTextureReplacements, mapLink } = await vite.ssrLoadModule("/ui/texture-replacements.ts");
const { drawnTextureGroups } = await vite.ssrLoadModule("/unity/material-textures.ts");

// Real uncompressed 2 × 1 RGB TGA, decoded without a DOM or an asset server.
const image = new File([Uint8Array.of(
  0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0, 24, 32,
  0, 0, 255, 0, 255, 0,
)], "颜色.TGA");

function fixture() {
  const original = new T.Texture({ width: 8, height: 4 });
  original.colorSpace = T.SRGBColorSpace;
  original.flipY = false;
  original.wrapS = T.RepeatWrapping;
  original.wrapT = T.MirroredRepeatWrapping;
  original.repeat.set(2, 4);
  original.rotation = .3;
  original.updateMatrix();
  function pass() {
    const shader = new T.ShaderMaterial({ uniforms: {
      _Map: { value: original }, _Map_TexelSize: { value: [1 / 8, 1 / 4, 8, 4] },
    } });
    shader.userData.unity = { id: "aabbccdd", name: "Water", shaderPath: "shader" };
    return shader;
  }
  const a = pass(), b = pass();
  const programs = new Map([["shader", { properties: [{ type: "2D", key: "_Map" }] }]]);
  const slots = drawnTextureGroups(new Set([a, b]), undefined, programs).get("Water · aabbcc");
  const material = new T.MeshStandardMaterial({ map: original });
  const scene = { material: "Water · aabbcc", key: "_Map", index: 0, links: [mapLink(material, "map")] };
  assert.equal(slots.length, 1);
  return { a, b, original, binding: slots[0], scene, material };
}

test("local images follow all passes without overwriting cached textures or the scene tab", async () => {
  const { a, b, original, binding, scene, material } = fixture();
  const steps = [];
  const history = { record(key, before, after, apply) { steps.push({ before, after, apply }); } };
  const manager = createTextureReplacements(() => history, () => {});
  await manager.controls(binding, "zh").replace(image);
  const replacement = a.uniforms._Map.value;
  assert.equal(replacement, b.uniforms._Map.value);
  assert.notEqual(replacement, original);
  assert.equal(material.map, original);
  assert.deepEqual([...replacement.image.data], [255, 0, 0, 255, 0, 255, 0, 255]);
  for (const key of ["wrapS", "wrapT", "repeat", "matrix", "rotation", "flipY", "colorSpace"])
    assert.deepEqual(replacement[key], original[key], key);
  assert.deepEqual(b.uniforms._Map_TexelSize.value, [.5, 1, 2, 1]);
  let disposed = 0;
  replacement.addEventListener("dispose", () => disposed++);
  const [step] = steps;
  step.apply(step.before);
  assert.equal(disposed, 1);
  assert.equal(a.uniforms._Map.value, original);
  assert.deepEqual(a.uniforms._Map_TexelSize.value, [1 / 8, 1 / 4, 8, 4]);
  step.apply(step.after);
  assert.notEqual(a.uniforms._Map.value, original);
  const [saved] = manager.files();
  assert.equal(saved.file, image);
  assert.equal(saved.flipY, false);
  assert.equal(saved.colorSpace, "srgb");
  await manager.controls(scene, "zh", true).replace(image);
  manager.reset();
  assert.equal(manager.canReset(), false);
  assert.equal(manager.canReset(true), true);
  assert.notEqual(material.map, original);
  manager.dispose();
  assert.equal(material.map, original);

  const fresh = fixture();
  const replay = createTextureReplacements(() => undefined, () => {});
  replay.controls(fresh.binding, "en");
  await replay.restore(saved.id, saved.file);
  assert.equal(fresh.a.uniforms._Map.value.name, image.name);
  assert.equal(fresh.a.uniforms._Map.value, fresh.b.uniforms._Map.value);
  replay.dispose();
  assert.equal(fresh.a.uniforms._Map.value, fresh.original);
});

test("invalid files and late reads cannot damage the current sampler", async () => {
  const { binding, material, scene, a, original } = fixture();
  const manager = createTextureReplacements(() => undefined, () => {});
  const { replace } = manager.controls(binding, "en");
  const pending = replace(image);
  manager.reset();
  await pending;
  assert.equal(a.uniforms._Map.value, original);
  await replace(image);
  const current = a.uniforms._Map.value;
  await assert.rejects(replace(new File(["oops"], "bad.tga")), /Could not read/);
  assert.equal(a.uniforms._Map.value, current);
  const target = new T.WebGLRenderTarget(4, 4);
  material.map = target.texture;
  assert.equal(manager.controls(scene, "en", true).replace, undefined);
  target.dispose();
  manager.dispose();
});
