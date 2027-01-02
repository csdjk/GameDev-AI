import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const { waterForms } = await vite.ssrLoadModule("/skills/water-strike/src/forms.ts");
const { createDemo } = await vite.ssrLoadModule("/skills/water-strike/src/index.ts");
const { publicModels, createPerformance } = await vite.ssrLoadModule("/website/animation/index.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
const entry = JSON.parse(await readFile("skills/water-strike/entry.json", "utf8"));
const forms = entry.controls.find(c => c.key === "form");

test("the replay manifest names each technique's driver and sound in the source package", async () => {
  const { previewSources } = await vite.ssrLoadModule("/website/catalog/effect-prompt.ts");
  const sources = previewSources(entry.slug);
  for (const { value } of forms.options) {
    const clip = value === "flux" ? "attack" : value;
    assert.ok(sources.includes(`skills/water-strike/assets/${clip}.wav`));
    if (value !== "flux") assert.ok(sources.includes(`website/animation/registrations/quinn/water-${value}.ts`));
  }
});

function offline(t) {
  // Exercise geometry, lifetime and timing here. Rasterization of the foam
  // brushes is checked in the studio browser renders.
  const brush = { scale() {}, save() {}, restore() {}, translate() {}, rotate() {}, stroke() {}, fill() {} };
  globalThis.document = { createElement: () => ({ getContext: () => brush }) };
  globalThis.Path2D = class {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.Path2D;
  });
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    assert.equal(url, "/models/Quinn.glb");
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  t.mock.method(globalThis, "fetch", () => assert.fail("a water form requested a private asset"));
}
const bones = root =>
  ["pelvis", "head", "hand_r", "hand_l", "ball_l", "ball_r"].flatMap(name =>
    root.getObjectByName(name).matrixWorld.toArray(),
  );

test("every water form has a matching isolated Quinn motion, sound and seekable stage", async t => {
  offline(t);
  const scene = new T.Scene();
  const stage = await createDemo({ scene });
  const actor = scene.getObjectByName("SKM_Quinn_Simple_LOD2");
  const motions = publicModels.find(model => model.id === "quinn").motions;
  assert.equal(forms.default, "flux");
  assert.equal(forms.options.length, 14);
  assert.deepEqual(forms.options.map(o => o.value).sort(), Object.keys(waterForms).sort());
  const signatures = new Set();
  const resources = new Set();
  const trackResources = () =>
    scene.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      for (const item of [o.geometry, ...[o.material].flat()]) {
        if (resources.has(item)) continue;
        resources.add(item);
        item.addEventListener("dispose", () => resources.delete(item));
      }
    });
  trackResources();
  for (const { value: form } of forms.options) {
    const flux = form === "flux";
    const id = flux ? "water-strike" : "water-" + form;
    const motion = motions.find(m => m.id === id);
    assert.equal(motion.source, entry.slug);
    if (!flux) assert.equal(motion.sourceForm, form);
    const take = await createPerformance("quinn", id);
    const wav = await readFile("skills/water-strike/assets/" + (flux ? "attack" : form) + ".wav");
    assert.equal(wav.toString("utf8", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(24), 48000);
    assert.equal(wav.length, 44 + 48000 * 4 * take.duration);
    assert.equal(take.duration, stage.timeline.duration);
    stage.set({ form, water: true });
    const peak = waterForms[form].peak;
    const expected = [];
    for (const frame of [0, peak - 3, peak, peak + 5, 116, 125]) {
      take.sample(frame / 30);
      stage.update(frame / 30);
      scene.updateMatrixWorld(true);
      const pose = bones(scene);
      assert.ok(pose.every(Number.isFinite), form);
      assert.deepEqual(pose, bones(take.root), id + " stage and motion library differ");
      expected.push(pose);
    }
    signatures.add(expected[2].map(v => v.toFixed(3)).join(" "));
    trackResources();
    stage.set({ water: false });
    stage.update(peak / 30);
    scene.updateMatrixWorld(true);
    assert.deepEqual(bones(scene), expected[2], form + " changed pose when hidden");
    assert.equal(scene.getObjectByName("SKM_Quinn_Simple_LOD2"), actor);
    if (!flux) {
      assert.equal(scene.getObjectByName("Water · " + form).visible, false);
      assert.equal(scene.getObjectByName("Water contact").visible, false);
    }
    take.dispose();
  }
  assert.equal(signatures.size, 14);
  stage.set({ form: "flux", water: true });
  stage.update(3);
  assert.equal(scene.getObjectByName("Water contact"), undefined);
  stage.dispose();
  assert.equal(resources.size, 0, "switched forms retained GPU resources");
  assert.equal(scene.children.length, 0);
});
