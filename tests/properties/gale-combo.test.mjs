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
const { measureStrikes, capsule, targetRadius } = await vite.ssrLoadModule(
  "/website/Verification/gale-combo/contacts.ts",
);
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
const point = (motion, name) => motion.root.getObjectByName(name).getWorldPosition(new T.Vector3());
const markers = ["pelvis", "head", "hand_l", "hand_r", "calf_r", "ball_l", "ball_r"];
function positions(motion, seconds) {
  motion.sample(seconds);
  return markers.map((name) => point(motion, name));
}
async function load(t) {
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    assert.equal(url, "/models/Quinn.glb");
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  const motion = await createPerformance("quinn", "gale-combo");
  t.after(() => motion.dispose());
  return motion;
}

test("Gale Rush is independently placeable, reversible and loops in the same guard", async (t) => {
  const motion = await load(t);
  assert.deepEqual(
    publicModels.filter((m) => m.motions.some((x) => x.id === "gale-combo")).map((m) => m.id),
    ["quinn"],
  );
  assert.equal(motion.keyTimes.at(-1), motion.duration);
  const guard = positions(motion, 0);
  const held = positions(motion, 1.95);
  assert.ok(held.at(-1).y - guard.at(-1).y > 1.9);
  assert.deepEqual(positions(motion, motion.duration), guard);
  assert.deepEqual(positions(motion, 1.95), held);
  const parent = new T.Group();
  parent.position.set(-4, 0.72, 5);
  parent.rotation.y = 0.88;
  parent.scale.setScalar(0.71);
  parent.add(motion.root);
  motion.root.position.set(1, 0, 2);
  motion.root.rotation.y = -0.27;
  const placed = positions(motion, 1.95);
  for (let i = 0; i < held.length; i++) {
    assert.ok(held[i].clone().applyMatrix4(motion.root.matrixWorld).distanceTo(placed[i]) < 1e-5);
  }
  const next = await createPerformance("quinn", "gale-combo");
  assert.deepEqual(positions(next, 0), guard);
  assert.deepEqual(positions(motion, 1.95), placed);
  const subject = next.root.children[0],
    scene = new T.Scene();
  scene.add(next.root);
  let disposed = false;
  subject.traverse((node) => {
    if (node.isSkinnedMesh && !node.userData.quinnOutline) {
      node.material.addEventListener("dispose", () => {
        disposed = true;
      });
    }
  });
  next.dispose();
  assert.equal(next.root.parent, null);
  assert.ok(disposed);
});

test("the front pivot holds through the double kick, which chambers before changing height", async (t) => {
  const motion = await load(t);
  motion.sample(34 / 60);
  const pivot = point(motion, "ball_l");
  let lowest = Infinity;
  for (let i = 34 * 2; i <= 169 * 2; i++) {
    motion.sample(i / 120);
    assert.ok(pivot.distanceTo(point(motion, "ball_l")) < 0.0001);
    if (i >= 91 * 2 && i <= 117 * 2) lowest = Math.min(lowest, point(motion, "ball_r").y);
  }
  const mid = positions(motion, 92 / 60).at(-1);
  const chamber = positions(motion, 103 / 60).at(-1);
  const high = positions(motion, 117 / 60).at(-1);
  assert.ok(high.y > mid.y + 0.5 && lowest > 1.15);
  assert.ok(chamber.z < Math.min(mid.z, high.z) - 0.65);
});

test("hits lie on the moving capsule, and a distant target produces no flashes", async (t) => {
  const motion = await load(t);
  const { hits } = measureStrikes(motion);
  assert.equal(hits.length, 4);
  const axis = new T.Line3(),
    nearest = new T.Vector3();
  for (const [i, hit] of hits.entries()) {
    assert.equal(hit.index, i);
    if (i) assert.ok(hit.frame > hits[i - 1].frame);
    capsule(hit.frame, hits, axis.start, axis.end);
    axis.closestPointToPoint(hit.position, true, nearest);
    assert.ok(Math.abs(nearest.distanceTo(hit.position) - targetRadius) < 0.0001);
    assert.ok(Math.abs(hit.direction.length() - 1) < 0.0001);
  }
  assert.ok(hits[3].position.y > hits[2].position.y + 0.55);
  assert.deepEqual(measureStrikes(motion, 3.2).hits, []);
});
