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
const { createStudioEnvironment } = await vite.ssrLoadModule("/catalog/studio-environment.ts");
const ids = ["studio-soft", "studio-strip", "interior", "daylight", "overcast"];

class Canvas extends EventTarget {
  dataset = { unrelatedSetting: "keep" };
}
function fixture() {
  const scene = new T.Scene(), canvas = new Canvas(), requests = [], assets = [], events = [];
  const previous = {
    environment: new T.Texture(),
    background: new T.Color("#123456"),
    intensity: .37,
    rotation: new T.Euler(.2, -.7, .4, "ZXY"),
    state: { owner: "authored scene" },
  };
  scene.environment = previous.environment;
  scene.background = previous.background;
  scene.environmentIntensity = previous.intensity;
  scene.environmentRotation.copy(previous.rotation);
  scene.userData.studioEnvironment = previous.state;
  let invalidations = 0, defaultDisposals = 0, authoredDisposals = 0;
  const defaultTarget = new T.WebGLCubeRenderTarget(4);
  defaultTarget.addEventListener("dispose", () => defaultDisposals++);
  previous.environment.addEventListener("dispose", () => authoredDisposals++);
  canvas.addEventListener("studioenvironmentchange", event => events.push({ ...event.detail }));
  const loader = (id, signal) => new Promise((resolve, reject) => {
    requests.push({ id, signal, resolve, reject, settled: false });
  });
  const view = createStudioEnvironment(
    { domElement: canvas }, scene, defaultTarget, .65, () => invalidations++, loader,
  );
  const state = scene.userData.studioEnvironment;
  function asset(id) {
    const source = new T.Texture(), target = new T.WebGLCubeRenderTarget(4);
    const counts = { owner: 0, source: 0, target: 0 };
    source.name = id;
    source.addEventListener("dispose", () => counts.source++);
    target.addEventListener("dispose", () => counts.target++);
    const value = {
      id, source, target, counts,
      dispose() { counts.owner++; source.dispose(); target.dispose(); },
    };
    assets.push(value);
    return value;
  }
  function settle(request, succeeds = true) {
    assert.equal(request.settled, false, "the test delivers each network result once");
    request.settled = true;
    const value = succeeds ? asset(request.id) : undefined;
    if (succeeds) request.resolve(value);
    else request.reject(new Error("fixture download failed: " + request.id));
    return value;
  }
  async function choose(id) {
    const count = requests.length, promise = view.select(id);
    const created = requests.length > count ? settle(requests.at(-1)) : undefined;
    await promise;
    return created;
  }
  function allDisposedOnce() {
    for (const value of assets) {
      assert.deepEqual(value.counts, { owner: 1, source: 1, target: 1 },
        value.id + " must release the complete owned resource exactly once");
    }
    assert.equal(defaultDisposals, 1, "the procedural target has one owner");
    assert.equal(authoredDisposals, 0, "an existing scene texture is borrowed");
    assert.equal(canvas.dataset.unrelatedSetting, "keep");
  }
  return {
    scene, canvas, previous, view, state, requests, assets, events, defaultTarget,
    settle, choose, allDisposedOnce,
    invalidations: () => invalidations,
  };
}
function* permutations(values) {
  if (!values.length) { yield []; return; }
  for (let i = 0; i < values.length; i++)
    for (const rest of permutations(values.filter((_, index) => i !== index)))
      yield [values[i], ...rest];
}
function assertOriginalScene(f) {
  assert.equal(f.scene.environment, f.previous.environment);
  assert.equal(f.scene.background, f.previous.background);
  assert.equal(f.scene.environmentIntensity, f.previous.intensity);
  assert.deepEqual(f.scene.environmentRotation.toArray(), f.previous.rotation.toArray());
  assert.equal(f.scene.userData.studioEnvironment, f.previous.state);
}

test("every completion order and failure mask commits only the latest requested environment", async t => {
  let schedules = 0;
  for (const trace of [[ids[0], ids[1], ids[2]], [ids[0], ids[1], ids[0]]]) {
    for (const order of permutations([0, 1, 2])) {
      for (let failures = 0; failures < 8; failures++) {
        const f = fixture(), promises = trace.map(id => f.view.select(id));
        let latestResolved = false, latestAsset;
        try {
          assert.equal(f.requests.length, 3);
          assert(f.requests[0].signal.aborted && f.requests[1].signal.aborted);
          assert.equal(f.requests[2].signal.aborted, false);
          for (const index of order) {
            const succeeds = !(failures & (1 << index));
            const delivered = f.settle(f.requests[index], succeeds);
            await promises[index];
            if (index === 2) {
              latestResolved = true;
              latestAsset = delivered;
            }
            const expectedActive = latestResolved && latestAsset ? trace[2] : "default";
            const expectedStatus = !latestResolved ? "loading" : latestAsset ? "ready" : "error";
            assert.equal(f.canvas.dataset.environmentRequested, trace[2]);
            assert.equal(f.canvas.dataset.environmentActive, expectedActive);
            assert.equal(f.canvas.dataset.environmentState, expectedStatus);
            assert.equal(f.scene.environment, latestAsset?.target.texture ?? f.defaultTarget.texture,
              "late success or failure cannot replace the latest choice");
            if (delivered && index !== 2)
              assert.equal(delivered.counts.owner, 1, "late resources are discarded, even if their IDs match");
          }
          await Promise.all(promises);
          assert.equal(f.events.filter(event => event.status === "ready").length,
            latestAsset ? 1 : 0, "only the accepted request announces readiness");
          schedules++;
        } finally { f.view.dispose(); f.view.dispose(); f.allDisposedOnce(); }
      }
    }
  }
  t.diagnostic("Checked " + schedules + " completion/failure schedules, including repeated IDs.");
});

test("a failed selection keeps the usable environment and can retry without duplicate in-flight work", async () => {
  const f = fixture();
  try {
    const first = await f.choose(ids[0]);
    const selected = f.view.select(ids[1]), calls = f.requests.length;
    await f.view.select(ids[1]);
    assert.equal(f.requests.length, calls, "repeated clicks share an in-flight request");
    f.settle(f.requests.at(-1), false);
    await selected;
    assert.equal(f.canvas.dataset.environmentState, "error");
    assert.equal(f.canvas.dataset.environmentRequested, ids[1]);
    assert.equal(f.canvas.dataset.environmentActive, ids[0]);
    assert.equal(f.scene.environment, first.target.texture);
    assert.equal(f.state.texture, first.source);
    assert.equal(f.view.backdropUniforms.studioBackdropPanorama.value, null, "hidden sky does not bind lighting as a background");
    assert.equal(first.counts.owner, 0, "failure does not dispose the active image");

    const retry = f.view.retry(), count = f.requests.length;
    await f.view.retry();
    assert.equal(f.requests.length, count, "retry also deduplicates while loading");
    const second = f.settle(f.requests.at(-1));
    await retry;
    assert.equal(f.canvas.dataset.environmentState, "ready");
    assert.equal(f.scene.environment, second.target.texture);
    assert.equal(f.state.texture, second.source);

    const beforeCachedChoice = f.requests.length;
    await f.view.select(ids[0]);
    assert.equal(f.requests.length, beforeCachedChoice);
    assert.equal(f.scene.environment, first.target.texture, "the prior usable image remains reusable");
  } finally { f.view.dispose(); f.view.dispose(); f.allDisposedOnce(); }
});

test("returning to Default or disposing prevents late requests from reviving the scene", async () => {
  for (const terminate of ["default", "dispose"]) {
    for (const order of permutations([0, 1])) {
      const f = fixture();
      try {
        const first = await f.choose(ids[0]);
        const promises = [f.view.select(ids[1]), f.view.select(ids[2])];
        const requests = f.requests.slice(-2);
        if (terminate === "default") await f.view.select("default");
        else f.view.dispose();
        assert(requests.every(request => request.signal.aborted));
        const count = f.events.length, invalidations = f.invalidations();
        for (const index of order) {
          const late = f.settle(requests[index]);
          await promises[index];
          assert.equal(late.counts.owner, 1);
          assert.equal(f.events.length, count, "late results cannot emit ready/error after cancellation");
          assert.equal(f.invalidations(), invalidations, "late results cannot repaint a cancelled scene");
          if (terminate === "default") {
            assert.equal(f.scene.environment, f.defaultTarget.texture);
            assert.equal(f.state.enabled, false);
            assert.equal(f.state.texture, null);
            assert.equal(first.counts.owner, 0, "Default keeps the bounded reusable HDR cache");
          } else {
            assertOriginalScene(f);
            assert.equal(f.canvas.dataset.environmentState, undefined);
            assert.equal(first.counts.owner, 1);
          }
        }
      } finally { f.view.dispose(); f.view.dispose(); f.allDisposedOnce(); }
    }
  }
});

test("the HDR cache is bounded, reuses recent choices and releases every allocation exactly once", async t => {
  const f = fixture();
  try {
    const a = await f.choose(ids[0]), b = await f.choose(ids[1]);
    for (let i = 0; i < 20; i++) {
      await f.view.select(ids[i % 2]);
      await f.view.select("default");
    }
    assert.equal(f.requests.length, 2, "toggling two loaded HDRs and Default never allocates again");
    await f.view.select(ids[0]);
    const c = await f.choose(ids[2]);
    assert.equal(a.counts.owner, 0, "recently used A remains resident");
    assert.equal(b.counts.owner, 1, "least recently used B is released");
    assert.equal(c.counts.owner, 0);
    assert.equal(f.scene.environment, c.target.texture, "the active image is never the eviction victim");

    let seed = Number(process.env.PROPERTY_SEED ?? 20261210) >>> 0;
    if (!seed) seed = 1;
    const initialSeed = seed;
    for (let i = 0; i < 100; i++) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      const id = ["default", ...ids][(seed >>> 0) % 6];
      const live = f.assets.filter(asset => asset.counts.owner === 0);
      const resident = live.find(asset => asset.id === id);
      const calls = f.requests.length;
      await f.choose(id);
      assert.equal(f.requests.length - calls, id === "default" || resident ? 0 : 1,
        "one request is needed only for a non-resident environment");
      const survivors = f.assets.filter(asset => asset.counts.owner === 0);
      assert(survivors.length <= 2, "at most two loaded HDRs stay resident");
      assert(f.assets.every(asset => asset.counts.owner <= 1), "no resource is evicted twice");
      if (id !== "default") {
        const active = survivors.find(asset => asset.id === id);
        assert(active);
        assert.equal(f.scene.environment, active.target.texture);
      }
    }
    t.diagnostic("Random cache navigation seed: " + initialSeed);
  } finally { f.view.dispose(); f.view.dispose(); f.allDisposedOnce(); }
});

test("Default restores authored material probes and disposal restores the complete previous scene", async () => {
  const f = fixture(), authored = new T.Texture(), replacement = new T.Texture(), added = new T.Texture();
  let probeDisposals = 0, materialDisposals = 0;
  for (const texture of [authored, replacement, added]) texture.addEventListener("dispose", () => probeDisposals++);
  const standard = new T.MeshStandardMaterial({ envMap: authored });
  const physical = new T.MeshPhysicalMaterial({ envMap: authored, metalness: .7, roughness: .2 });
  const basic = new T.MeshBasicMaterial({ envMap: authored });
  const mesh = new T.Mesh(new T.BufferGeometry(), [standard, physical, basic]);
  const group = new T.Group();
  group.add(mesh, new T.Mesh(new T.BufferGeometry(), standard)); f.scene.add(group);
  for (const material of [standard, physical, basic]) material.addEventListener("dispose", () => materialDisposals++);
  try {
    await f.choose(ids[0]);
    assert.equal(standard.envMap, null);
    assert.equal(physical.envMap, null);
    assert.equal(basic.envMap, authored, "unrelated material types keep their own sampling");
    const version = standard.version;
    f.view.syncMaterials(); f.view.syncMaterials();
    assert.equal(standard.version, version, "unchanged materials are not recompiled each frame");

    const lateMaterial = new T.MeshStandardMaterial({ envMap: added });
    f.scene.add(new T.Mesh(new T.BufferGeometry(), lateMaterial));
    f.view.syncMaterials();
    assert.equal(lateMaterial.envMap, null, "models introduced after a switch also use the selected HDR");
    f.view.setIntensity(1.8); f.view.setRotation(73); f.view.setBackground(1);
    const rotation = f.scene.environmentRotation.toArray();
    await f.view.select("default");
    assert.equal(standard.envMap, authored);
    assert.equal(physical.envMap, authored);
    assert.equal(lateMaterial.envMap, added);
    assert.equal(f.scene.environment, f.defaultTarget.texture);
    assert.equal(f.state.enabled, false);
    assert.equal(f.state.texture, null);
    assert.equal(f.state.intensity, 1.8, "changing the preset preserves explicit intensity");
    assert.deepEqual(f.scene.environmentRotation.toArray(), rotation);
    assert.equal(f.view.backdropUniforms.studioBackdropEnvironment.value, true);

    await f.choose(ids[1]);
    standard.envMap = replacement;
    await f.view.select("default");
    assert.equal(standard.envMap, replacement, "restoration does not overwrite a newer authored probe");
    await f.choose(ids[0]);
    assert.equal(standard.envMap, null);
    f.view.dispose();
    assert.equal(standard.envMap, replacement, "the latest authored probe survives final disposal");
    assert.equal(physical.envMap, authored);
    assert.equal(lateMaterial.envMap, added);
    assert.equal(physical.metalness, .7); assert.equal(physical.roughness, .2);
    assert.equal(probeDisposals, 0); assert.equal(materialDisposals, 0);
    assertOriginalScene(f);
    const eventCount = f.events.length, calls = f.requests.length, invalidations = f.invalidations();
    await f.view.select(ids[4]); await f.view.retry();
    f.view.setIntensity(0); f.view.setRotation(180); f.view.setBackground(0); f.view.syncMaterials();
    assertOriginalScene(f);
    assert.equal(f.events.length, eventCount); assert.equal(f.requests.length, calls);
    assert.equal(f.invalidations(), invalidations, "disposed controls cannot write into the next scene");
  } finally { f.view.dispose(); f.view.dispose(); f.allDisposedOnce(); }
});

test("intensity zero, finite rotations and background visibility remain independent of loading and one another", async () => {
  const f = fixture();
  try {
    const promise = f.view.select(ids[0]);
    f.view.setIntensity(0); f.view.setRotation(137); f.view.setBackground(1);
    const asset = f.settle(f.requests.at(-1));
    await promise;
    assert.equal(f.scene.environment, asset.target.texture);
    assert.equal(f.state.intensity, 0, "zero must not be treated as an absent/default value");
    assert.equal(f.scene.environmentIntensity, 0);
    assert.equal(f.view.backdropUniforms.studioBackdropEnvironment.value, true);
    assert.equal(f.scene.background, f.previous.background, "the background toggle does not replace author-owned data");

    for (const value of [0, .125, 1, 3, -10, 1e9, NaN, Infinity, -Infinity, undefined, "2"]) {
      const rotation = [...f.state.rotation.elements];
      f.view.setIntensity(value);
      assert(Number.isFinite(f.state.intensity) && f.state.intensity >= 0 && f.state.intensity <= 3);
      assert(Number.isFinite(f.scene.environmentIntensity) && f.scene.environmentIntensity >= 0);
      assert.equal(f.scene.environment, asset.target.texture);
      assert.deepEqual(f.state.rotation.elements, rotation);
      assert.equal(f.view.backdropUniforms.studioBackdropEnvironment.value, true);
    }
    for (const value of [0, 90, 137, 270, 360, -.1, 1e9, NaN, Infinity, -Infinity]) {
      const strength = f.state.intensity, environmentStrength = f.scene.environmentIntensity;
      f.view.setRotation(value);
      const matrix = f.state.rotation;
      assert(matrix.elements.every(Number.isFinite));
      assert(Math.abs(matrix.determinant() - 1) < 1e-10, "rotation must not scale or reflect incoming directions");
      for (const direction of [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(.3, -.5, .7).normalize()]) {
        const roundTrip = direction.clone().applyEuler(f.scene.environmentRotation).applyMatrix3(matrix);
        assert(roundTrip.distanceTo(direction) < 1e-10, "custom shader rotation inverts the same environment orientation");
      }
      assert.deepEqual(f.view.backdropUniforms.studioBackdropRotation.value.elements, matrix.elements);
      assert.equal(f.state.intensity, strength); assert.equal(f.scene.environmentIntensity, environmentStrength);
    }
    const rotation = [...f.state.rotation.elements], strength = f.state.intensity;
    for (const visible of [0, 1, 0, 1]) {
      f.view.setBackground(visible);
      assert.equal(f.view.backdropUniforms.studioBackdropEnvironment.value, visible === 1);
      assert.equal(f.state.intensity, strength);
      assert.deepEqual(f.state.rotation.elements, rotation);
      assert.equal(f.scene.environment, asset.target.texture);
      assert.equal(f.scene.background, f.previous.background);
    }
    const requestCount = f.requests.length;
    for (const invalid of ["missing", "../../environment.hdr", "", null, undefined, 1, {}]) {
      await f.view.select(invalid);
      assert.equal(f.requests.length, requestCount, "invalid IDs cannot request arbitrary resources");
      assert.equal(f.scene.environment, f.defaultTarget.texture);
      assert.equal(f.canvas.dataset.environmentActive, "default");
    }
  } finally { f.view.dispose(); f.view.dispose(); f.allDisposedOnce(); }
});

test("the procedural default is also an environment for every standard and custom reflection", async () => {
  const scene = new T.Scene(), canvas = new Canvas();
  const source = new T.DataTexture(), target = new T.WebGLCubeRenderTarget(4);
  const probe = new T.Texture(), material = new T.MeshPhysicalMaterial({ envMap: probe });
  scene.add(new T.Mesh(new T.BufferGeometry(),material));
  let resolves;
  const view = createStudioEnvironment({ domElement:canvas }, scene, target, .78, () => {},
    () => new Promise(resolve => { resolves = resolve; }), () => {}, undefined, source);
  const state = scene.userData.studioEnvironment;
  const selected = new T.DataTexture(), selectedTarget = new T.WebGLCubeRenderTarget(4);
  try {
    assert.equal(state.enabled,true); assert.equal(state.texture,source);
    assert.equal(material.envMap,null);
    const loading = view.select("daylight");
    resolves({source:selected,target:selectedTarget,dispose(){}});
    await loading;
    view.setRotation(77); view.setIntensity(.6);
    const rotation = [...state.rotation.elements];
    for (const show of [0,1,0,1,0]) {
      view.setBackground(show);
      assert.equal(state.texture,selected); assert.equal(state.enabled,true);
      assert.equal(scene.environment,selectedTarget.texture);
      assert.equal(state.intensity,.6); assert.deepEqual(state.rotation.elements,rotation);
      assert.equal(material.envMap,null);
    }
    await view.select("default");
    assert.equal(state.enabled,true); assert.equal(state.texture,source);
    assert.equal(scene.environment,target.texture); assert.equal(material.envMap,null);
    assert.equal(state.intensity,.6); assert.deepEqual(state.rotation.elements,rotation);
  } finally {
    view.dispose(); assert.equal(material.envMap,probe);
    material.dispose(); probe.dispose(); source.dispose(); target.dispose(); selected.dispose(); selectedTarget.dispose();
  }
});
