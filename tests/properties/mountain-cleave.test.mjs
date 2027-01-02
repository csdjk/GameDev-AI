import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const { createPerformance, publicModels } = await vite.ssrLoadModule("/website/animation/index.ts");
const { bladePath } = await vite.ssrLoadModule("/website/Verification/mountain-cleave/edge.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
const point = (m, key) => m.root.getObjectByName(key).getWorldPosition(new T.Vector3());

async function load(t) {
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    assert.equal(url, "/models/Quinn.glb");
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  const clip = await createPerformance("quinn", "mountain-cleave");
  t.after(() => clip.dispose());
  return clip;
}

test("Mountain Cleave: mounted sword, raised knee and silk survive seeks and external placement", async (t) => {
  const m = await load(t);
  assert.deepEqual(
    publicModels.filter((row) => row.motions.some((d) => d.id === "mountain-cleave")).map((d) => d.id),
    ["quinn"],
  );
  const blade = m.root.getObjectByName("MountainJian");
  assert.equal(blade.parent.parent, m.root.getObjectByName("hand_r"));
  const silk = blade.children.find((o) => o.material.isMeshBasicMaterial);
  const grip = new T.Vector3(-0.17, 0, 0);
  function pose(time) {
    m.sample(time);
    assert.ok(
      grip.clone().applyMatrix4(blade.matrixWorld).distanceTo(blade.parent.getWorldPosition(new T.Vector3())) < 1e-6,
    );
    return {
      tip: new T.Vector3(1.45, 0, 0).applyMatrix4(blade.matrixWorld),
      knee: point(m, "calf_r"),
      silk: [...silk.geometry.attributes.position.array],
    };
  }
  const guard = pose(0),
    high = pose(2.3);
  assert.ok(high.knee.y > 1.1 && high.tip.y > 2.4);
  assert.deepEqual(guard, pose(m.duration));
  assert.deepEqual(high, pose(2.3));
  const parent = new T.Group();
  parent.rotation.y = 0.71;
  parent.scale.setScalar(0.81);
  parent.position.set(6, 1, -1);
  parent.add(m.root);
  const placed = pose(2.3);
  assert.ok(high.tip.clone().applyMatrix4(m.root.matrixWorld).distanceTo(placed.tip) < 1e-6);
  assert.deepEqual(placed.silk, high.silk);
  const second = await createPerformance("quinn", "mountain-cleave");
  const other = second.root.getObjectByName("MountainJian");
  assert.notEqual(other.children[0].geometry, blade.children[0].geometry);
  let count = 0;
  other.traverse((n) => {
    if (n.isMesh) n.geometry.addEventListener("dispose", () => count++);
  });
  second.dispose();
  assert.equal(count, 3);
  assert.deepEqual(placed, pose(2.3));
});

test("Mountain Cleave: three distinct cutting planes, locked lead foot and a ground-level finish", async (t) => {
  const m = await load(t);
  const { land, impactFrame, sample } = bladePath(m);
  const tip = (f) => sample(f, 1, new T.Vector3());
  // First path opens upward, second crosses, third passes overhead before dropping.
  assert.ok(tip(48).y - tip(38).y > 2.0);
  assert.ok(tip(70).x - tip(80).x > 2.5 && Math.abs(tip(70).y - tip(80).y) < 0.4);
  assert.ok(tip(159).y > 3.5 && tip(159).y - land.y > 3.5 && land.y >= 0 && land.y < 0.025);
  assert.ok(impactFrame > 166 && impactFrame < 172);
  assert.ok(tip(147).z < 0 && tip(166).z > 3.8);
  m.sample(126 / 60);
  const pivot = point(m, "ball_l");
  for (let n = 0; n <= 1152; n++) {
    const f = n / 4;
    m.sample(f / 60);
    const sword = m.root.getObjectByName("MountainJian");
    const p = new T.Vector3(1.45, 0, 0).applyMatrix4(sword.matrixWorld);
    assert.ok(m.bounds.containsPoint(p), "blade left frame at " + f);
    assert.ok(tip(f).distanceTo(p) < 0.012, "trail drift at " + f);
    if (f >= 75 && f <= 209) assert.ok(pivot.distanceTo(point(m, "ball_l")) < 1e-5);
  }
});
