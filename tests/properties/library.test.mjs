import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { after, test } from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const { listModels, publicModels, resolveModel, createPerformance } = await vite.ssrLoadModule("/website/animation/index.ts");
const { unityMeshes } = await vite.ssrLoadModule("/website/animation/unity-meshes.ts");
const { registerMotions } = await vite.ssrLoadModule("/website/animation/registry.ts");
const { nativeMotions } = await vite.ssrLoadModule("/website/animation/native.ts");
const { previewModelOptions } = await vite.ssrLoadModule("/website/catalog/preview-model-options.ts");
const root = new URL("../../website/public/", import.meta.url);
const thumbs = JSON.parse(await readFile(new URL("../../website/library/thumbs.json", import.meta.url), "utf8"));
const registrations = await readdir(new URL("../../website/animation/registrations/", import.meta.url), { recursive: true });
const motionEntries = registrations.map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".ts"));

test("the public library covers built-ins and omits local-only characters", async () => {
  const models = await listModels();
  const ids = models.map(item => item.id);
  assert.deepEqual(models, publicModels);
  assert.equal(new Set(ids).size, ids.length);
  for (const option of previewModelOptions) assert.ok(ids.includes(option.id), option.id);
  // Atlas offsets stay stable for old assets, including parts no longer listed.
  assert.deepEqual(thumbs.slice().sort(), [
    ...models.filter(m => m.group !== "mesh"), ...unityMeshes,
  ].map(m => m.id).sort());
  assert.ok(!ids.includes("custom") && !ids.includes("yae"));
  for (const model of models) {
    assert.equal(new Set(model.motions.map(m => m.id)).size, model.motions.length);
    for (const file of motionEntries.filter(file => file.startsWith(model.id + "/"))) {
      assert.ok(model.motions.some(m => model.id + "/" + m.id + ".ts" === file), "unlisted " + file);
    }
  }
  await assert.rejects(createPerformance("yae"), /unavailable/);
  await assert.rejects(createPerformance("sphere", "idle"), /Unknown motion/);
  await assert.rejects(createPerformance("robot", "water-strike"), /Unknown motion/);
});

test("breathing techniques keep their family in the gallery, motion picker and both prompts", async () => {
  const cases = [
    ["quinn", "water-strike", "水之呼吸", "Water Breathing"],
    ["tide-blade", "tide-cut", "水之呼吸", "Water Breathing"],
    ["quinn", "thunder-flash", "雷之呼吸", "Thunder Breathing"],
    ["quinn", "rising-flame", "炎之呼吸", "Flame Breathing"],
  ];
  for (const [model, id, zh, en] of cases) {
    const motion = publicModels.find(m => m.id === model).motions.find(m => m.id === id);
    const dir = new URL(`../../skills/${id}/`, import.meta.url);
    const { title } = JSON.parse(await readFile(new URL("entry.json", dir), "utf8"));
    for (const [lang, family] of Object.entries({ zh, en })) {
      assert.ok(title[lang].startsWith(family), id);
      assert.equal(motion[lang], title[lang], id);
      const prompt = await readFile(new URL(`prompts/${lang}.md`, dir), "utf8");
      assert.ok(prompt.includes(title[lang]), id);
    }
  }
});

test("only reusable Unity models are listed, while scene-only IDs still resolve", async () => {
  const catalog = await listModels();
  const general = catalog.filter(m => m.group === "mesh" && !m.motions.length);
  assert.deepEqual(general.map(m => m.id), [
    "mesh-bunny", "mesh-dragon", "mesh-teapot", "mesh-jacket",
    "mesh-cloth", "mesh-knot", "mesh-material-ball", "mesh-diamond",
  ]);
  for (const id of ["mesh-trillion", "mesh-cornell-floor", "mesh-beam-column-2", "mesh-cube"]) {
    assert.ok(!catalog.some(m => m.id === id));
    assert.equal(resolveModel(id, catalog)?.id, id);
  }
  assert.equal(resolveModel("yae", catalog), undefined);
  assert.equal(resolveModel("mesh-unknown", catalog), undefined);
});

test("new motion entries stay lazy and belong only to their target model", async () => {
  let calls = 0;
  const extra = {
    zh: "驻足", en: "Hold",
    async create() { calls++; return { root: new T.Group(), duration: 1, sample() {}, dispose() {} }; },
  };
  const extend = (model, id, entry = extra) => registerMotions(publicModels, {
    [`./registrations/${model}/${id}.ts`]: entry,
  });
  const extended = extend("robot", "test-hold");
  assert.equal(calls, 0);
  assert.deepEqual(extended.filter(m => m.motions.some(a => a.id === "test-hold")).map(m => m.id), ["robot"]);
  assert.ok(!publicModels.some(m => m.motions.some(a => a.id === "test-hold")));
  const action = await extended.find(m => m.id === "robot").motions.at(-1).create();
  assert.equal(calls, 1);
  action.dispose();
  assert.throws(() => extend("quinn", "water-strike"), /Duplicate motion/);
  assert.throws(() => extend("robot", "idle"), /Duplicate motion/);
  assert.throws(() => extend("quinn", "none"), /Invalid motion path/);
  assert.throws(() => extend("absent", "jump"), /Unknown model/);
  assert.throws(() => extend("quinn", "test-hold", { ...extra, en: "" }), /Invalid motion descriptor/);
});

function pose(take, t) {
  take.sample(t);
  const values = [];
  take.root.traverse(node => {
    values.push(...node.matrixWorld.elements);
    if (node.morphTargetInfluences) values.push(...node.morphTargetInfluences);
  });
  assert.ok(values.every(Number.isFinite));
  return values;
}

test("every public GLB clip is independently playable, including the exact last sample", async t => {
  const names = { quinn: "Quinn", robot: "RobotExpressive" };
  const load = async (loader, path) => {
    const bytes = await readFile(new URL(path, root));
    return loader.parseAsync(new Uint8Array(bytes).buffer, "");
  };
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    return load(this, url.slice(1));
  });
  for (const [model, file] of Object.entries(names)) {
    const source = await load(new GLTFLoader(), "models/" + file + ".glb");
    const entry = publicModels.find(m => m.id === model);
    const namesInFile = nativeMotions(model).map(m => m.id);
    const clips = entry.motions.filter(m => namesInFile.includes(m.id));
    assert.deepEqual(clips.map(m => m.id).sort(), source.animations.map(c => c.name.toLowerCase()).sort());
    const still = await createPerformance(model);
    assert.equal(still.duration, 0);
    const rest = pose(still, 0);
    for (const motion of clips) {
      const take = await createPerformance(model, motion.id);
      const clip = source.animations.find(c => c.name.toLowerCase() === motion.id);
      assert.equal(take.duration, clip.duration);
      const start = pose(take, 0);
      const middle = pose(take, take.duration * .41);
      const end = pose(take, take.duration);
      assert.notDeepEqual(start, middle, motion.id);
      assert.deepEqual(pose(take, take.duration * .41), middle, motion.id + " reversed");
      assert.deepEqual(pose(take, take.duration), end);
      assert.deepEqual(pose(still, 0), rest);
      take.dispose();
    }
    still.dispose();
  }
});

test("public mesh files are represented once and static subjects release geometry", async t => {
  const meshes = new Set(await readdir(new URL("unity-assets/meshes/", root)));
  t.mock.method(globalThis, "fetch", async url => {
    const file = url.split("/").at(-1);
    assert.ok(meshes.delete(file), "duplicate or missing mesh " + file);
    return new Response(await readFile(new URL(url.slice(1), root)));
  });
  t.mock.method(T.TextureLoader.prototype, "loadAsync", async url => {
    assert.ok((await readFile(new URL(url.slice(1), root))).length > 0);
    return new T.Texture();
  });
  const ids = [...publicModels.filter(m => m.group === "shape"), ...unityMeshes].map(m => m.id);
  for (const id of ids) {
    const item = resolveModel(id);
    assert.equal(item?.id, id);
    // Mesh files provide no clips of their own. Only explicitly registered
    // object motion should appear, never a fabricated Idle placeholder.
    assert.deepEqual(item.motions.map(m => item.id + "/" + m.id + ".ts").sort(),
      motionEntries.filter(file => file.startsWith(item.id + "/")).sort());
    const take = await createPerformance(item.id);
    assert.equal(take.duration, 0);
    const box = new T.Box3().setFromObject(take.root);
    assert.ok(!box.isEmpty() && Number.isFinite(box.max.lengthSq()), item.id);
    let released = 0;
    take.root.geometry.addEventListener("dispose", () => released++);
    take.dispose();
    assert.equal(released, 1, item.id);
  }
  assert.equal(meshes.size, 0);
});

test("the tidal blade animates below the placement node and can be scrubbed", async t => {
  const take = await createPerformance("tide-blade", "tide-cut");
  t.after(take.dispose);
  const group = new T.Group();
  group.add(take.root);
  take.root.position.set(2, 0, -5);
  take.root.rotation.y = .48;
  const before = pose(take, .19);
  const active = pose(take, 1.53);
  assert.notDeepEqual(before, active);
  assert.deepEqual(pose(take, .19), before);
  assert.deepEqual(take.root.position.toArray(), [2, 0, -5]);
  assert.equal(take.root.rotation.y, .48);
});

test("a partial replay only offers meshes for which it includes the necessary files", async () => {
  const available = [
    "unity-assets/meshes/3d7b56041659f3b4aa9e285d2df107ee_-2432090755550338912.bin",
    "unity-assets/meshes/sprite_a009072bced57054d88fe7cf25245ffd_21300000.bin",
  ];
  const replay = await createServer({
    configFile: false, logLevel: "error", appType: "custom",
    define: { "import.meta.env.GAMEDEV_REPLAY_FILES": JSON.stringify(available) },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const partial = await replay.ssrLoadModule("/website/animation/index.ts");
    assert.deepEqual(partial.publicModels.filter(m => m.group === "mesh").map(m => m.id), ["mesh-bunny"]);
    assert.equal(partial.resolveModel("mesh-trillion"), undefined);
    assert.equal(partial.resolveModel("mesh-window"), undefined);
  } finally {
    await replay.close();
  }
});
