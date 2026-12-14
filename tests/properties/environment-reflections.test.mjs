import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test, { after } from "node:test";
import * as T from "three";
import { createServer } from "vite";

const vite = await createServer({
  root: "website", configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
after(() => vite.close());
const { studioReflectionSource } = await vite.ssrLoadModule("/unity/studio-reflections.ts");
const { bindStudioEnvironment } = await vite.ssrLoadModule("/catalog/environment-sampling.ts");
const { prepareByteEnvironments } = await vite.ssrLoadModule("/unity/byte-environment.ts");

test("byte environments share each panorama, retain shader inputs and release only owned targets", () => {
  const scene = new T.Scene(), source = new T.Texture(), local = new T.Texture();
  source.mapping = local.mapping = T.EquirectangularReflectionMapping;
  scene.environment = scene.background = source;
  const a = new T.MeshStandardMaterial({envMap: source});
  const b = new T.MeshPhysicalMaterial({envMap: local});
  const mesh = new T.Mesh(new T.BoxGeometry(), [a, b]);
  scene.add(mesh);
  const outer = new T.WebGLRenderTarget(1, 1), targets = new Set();
  let current = outer, disposed = 0;
  const renderer = {
    coordinateSystem: T.WebGLCoordinateSystem, xr: {enabled: true},
    getRenderTarget: () => current, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget(target) { current = target; },
    render() {
      assert.equal(current.texture.type, T.UnsignedByteType);
      if (targets.has(current)) return;
      targets.add(current);
      current.addEventListener("dispose", () => disposed++);
    },
  };
  const release = prepareByteEnvironments(renderer, scene);
  assert.equal(targets.size, 2);
  assert.equal(current, outer);
  assert.equal(renderer.xr.enabled, true);
  assert.equal(scene.userData.unityPanorama, source);
  assert.equal(scene.environment, a.envMap);
  assert.equal(scene.background, a.envMap);
  assert.notEqual(a.envMap, b.envMap);
  b.envMap = source; // A later edit must survive cleanup.
  release();
  assert.equal(disposed, 2);
  assert.equal(scene.environment, source);
  assert.equal(scene.background, source);
  assert.equal(a.envMap, source);
  assert.equal(b.envMap, source);
  assert.equal(scene.userData.unityPanorama, undefined);
  for (const resource of [outer, mesh.geometry, a, b, local, source]) resource.dispose();
});

test("the shipped cube samplers separate environment reflections from interior and sky content", async t => {
  const folder = new URL("../../website/unity/shaders/programs/", import.meta.url);
  let adapted = 0, interiors = 0, skies = 0;
  for (const file of await readdir(folder)) {
    if (!file.endsWith(".unityshader")) continue;
    const bundle = JSON.parse(await readFile(new URL(file, folder), "utf8"));
    for (const program of bundle.programs) {
      const source = program.fragment;
      const result = studioReflectionSource(source);
      if (result !== source) {
        adapted++;
        assert.match(result, /studioEnvironmentRotation/);
        assert.match(result, /: atlasCube\(source,/,
          "default reflections retain the original texture sampler");
        assert.equal(studioReflectionSource(result), result,
          "repeated preparation must not duplicate uniforms or sampling helpers");
      }
      if (/atlasCube(?:Lod)?\(_Cube,/.test(source)) {
        interiors++;
        assert.equal(result, source, "interior cubemaps are room content, not scene reflection");
      }
      if (/atlasCube(?:Lod)?\(_Tex,/.test(source)) {
        skies++;
        assert.equal(result, source, "sky texture lessons keep their explicit input texture");
      }
    }
  }
  assert(adapted >= 20 && interiors > 0 && skies > 0, "exercise the actual archived programs");
  t.diagnostic(`Adapted ${adapted} reflection passes; preserved ${interiors} interior and ${skies} sky passes.`);
});

test("environment changes preserve authored slots, callbacks and external texture ownership", () => {
  const authored = new T.Texture(), external = new T.DataTexture();
  const material = new T.ShaderMaterial({ uniforms: { _Cubemap: { value: authored } } });
  const scene = new T.Scene();
  let priorCalls = 0, externalDisposals = 0;
  external.addEventListener("dispose", () => externalDisposals++);
  material.onBeforeRender = () => priorCalls++;
  bindStudioEnvironment(material);
  const render = () => material.onBeforeRender(null, scene, null, null, null, null);
  render();
  assert.equal(material.uniforms.studioEnvironmentEnabled.value, false);
  assert.equal(material.uniforms.studioEnvironmentIntensity.value, 1);
  assert.deepEqual(material.uniforms.studioEnvironmentRotation.value.elements, new T.Matrix3().elements);

  // Include zero intensity, repeated selection and a return to the authored map.
  for (const [enabled, intensity, angle] of [
    [true, 1, .37], [true, 0, -.9], [false, 2.5, Math.PI], [true, .6, .2], [false, 1, 0],
  ]) {
    const rotation = new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationY(angle)).transpose();
    scene.userData.studioEnvironment = { texture: enabled ? external : null, enabled, intensity, rotation };
    render();
    assert.equal(material.uniforms._Cubemap.value, authored, "selection never overwrites an authored texture");
    assert.equal(material.uniforms.studioEnvironmentMap.value, enabled ? external : null);
    assert.equal(material.uniforms.studioEnvironmentEnabled.value, enabled);
    assert.equal(material.uniforms.studioEnvironmentIntensity.value, intensity);
    assert.deepEqual(material.uniforms.studioEnvironmentRotation.value.elements, rotation.elements);
  }
  delete scene.userData.studioEnvironment;
  render();
  assert.equal(material.uniforms.studioEnvironmentMap.value, null);
  assert.equal(material.uniforms.studioEnvironmentIntensity.value, 1);
  assert.deepEqual(material.uniforms.studioEnvironmentRotation.value.elements, new T.Matrix3().elements);
  assert.equal(priorCalls, 7, "existing frame/grab-pass callbacks still execute once per draw");
  material.dispose();
  assert.equal(externalDisposals, 0, "a material cannot dispose a panorama owned by the studio cache");
  authored.dispose();
  external.dispose();
});
