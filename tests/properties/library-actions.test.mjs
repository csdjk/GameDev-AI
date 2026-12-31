import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
const { skillMotions } = await vite.ssrLoadModule("/website/animation/actions.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));

// Exercise the actual factory, skeleton and weapon. Only the GLB transport is replaced.
function offline(t) {
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    assert.equal(url, "/models/Quinn.glb");
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  t.mock.method(globalThis, "fetch", () => assert.fail("an isolated motion requested another asset"));
}

function lowestVertex(skin) {
  const v = new T.Vector3();
  let y = Infinity;
  skin.skeleton.update();
  for (let i = 0; i < skin.geometry.attributes.position.count; ++i) {
    skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld);
    y = Math.min(y, v.y);
  }
  return y;
}

function matrices(root) {
  const result = [];
  root.traverse(o => {
    if (o.isBone || o.isMesh) result.push(...o.matrixWorld.elements);
  });
  return result;
}

test("Quinn skill motions mount without a scene, seek independently and release owned resources", async t => {
  offline(t);
  const required = new Set([
    "water-strike", "crimson-cross", "tidal-lance", "perfect-parry", "basalt-tide",
    "ink-slash", "ink-slash-hero", "ink-slash-defender",
  ]);
  for (const motion of skillMotions) {
    required.delete(motion.id);
    const action = await motion.create();
    const { root, duration, floor } = action;
    const stage = new T.Scene();
    stage.add(root);
    const skins = [], owned = new Set();
    root.traverse(o => {
      assert.ok(!o.isLight && !o.isCamera && !o.isPoints && !o.isSprite && !o.isInstancedMesh, motion.id);
      if (!o.isMesh) return;
      for (const material of [o.material].flat()) {
        assert.ok(!material.transparent, motion.id + " included a transparent effect");
        owned.add(material);
      }
      if (!o.isSkinnedMesh) owned.add(o.geometry);
      else if (!o.userData.quinnOutline) {
        skins.push(o);
        o.skeleton.computeBoneTexture();
        owned.add(o.skeleton.boneTexture);
      }
    });
    assert.equal(skins.length, motion.id === "ink-slash" ? 2 : 1, motion.id);
    for (const resource of owned) resource.addEventListener("dispose", () => owned.delete(resource));
    const poses = [];
    for (let k = 0; k <= 16; ++k) {
      action.sample(duration * k / 16);
      const pose = matrices(root);
      assert.ok(pose.every(Number.isFinite), motion.id);
      poses.push(pose);
      for (const skin of skins) {
        const clearance = lowestVertex(skin) - floor;
        assert.ok(clearance > -.005, motion.id + " penetrated the floor");
        // Jumping attacks and the victim's recoil intentionally leave the ground.
        if (!k || k === 16) assert.ok(clearance < .012, motion.id + " lost ground contact");
      }
    }
    assert.ok(poses.some(p => p.some((v, i) => Math.abs(v - poses[0][i]) > .1)), motion.id + " is static");
    for (const k of [7, 13, 4, 10, 0]) {
      action.sample(duration * k / 16);
      assert.deepEqual(matrices(root), poses[k], motion.id + " retained seek history");
    }
    action.dispose();
    assert.equal(stage.children.length, 0);
    assert.equal(owned.size, 0, motion.id + " leaked actor or weapon resources");
  }
  assert.deepEqual([...required], []);
});

test("individual ink poses agree with the duel through hit stops, knockback and recovery", async t => {
  offline(t);
  const [duel, hero, defender] = await Promise.all(["ink-slash", "ink-slash-hero", "ink-slash-defender"].map(async id => {
    const action = await skillMotions.find(m => m.id === id).create();
    t.after(action.dispose);
    return action;
  }));
  for (const time of [1.24, 2.1, 3.55, 3.72, 4.83, 0]) {
    for (const actor of [duel, hero, defender]) actor.sample(time);
    assert.deepEqual(matrices(duel.root), [...matrices(hero.root), ...matrices(defender.root)]);
  }
});

test("mounting a motion in a moving scene preserves the local pose, feet and weapon", async t => {
  offline(t);
  for (const motion of skillMotions) {
    const action = await motion.create();
    t.after(action.dispose);
    const stage = new T.Group();
    const { root } = action;
    stage.add(root);
    const at = action.duration * .39;
    action.sample(at);
    const pose = matrices(root);
    stage.position.set(-4, 1, 3);
    stage.rotation.y = -.59;
    root.position.set(3, 0, -2);
    root.rotation.y = .92;
    root.scale.setScalar(.73);
    stage.updateMatrix();
    root.updateMatrix();
    const placement = new T.Matrix4().multiplyMatrices(stage.matrix, root.matrix);
    action.sample(at + .2);
    action.sample(at);
    const moved = matrices(root), expected = new T.Matrix4();
    for (let i = 0; i < pose.length; i += 16) {
      expected.fromArray(pose, i).premultiply(placement);
      assert.ok(expected.elements.every((x, c) => Math.abs(x - moved[i + c]) < 1e-6), motion.id);
    }
  }
});

test("blade sweeps fit their staging bounds even between the regular framing samples", async t => {
  offline(t);
  // Extremal positions of the equipped meshes, in 1/720 second ticks.
  for (const [id, ticks] of [
    ["water-strike", [1022, 1872, 990, 1891, 1926, 919]],
    ["crimson-cross", [674, 2922, 953, 985, 1436, 699]],
  ]) {
    const action = await skillMotions.find(m => m.id === id).create();
    t.after(action.dispose);
    const box = new T.Box3();
    for (const tick of ticks) {
      action.sample(tick / 720);
      box.expandByObject(action.root, true);
      assert.ok(action.bounds.containsBox(box), id + " clipped at " + tick / 720);
    }
  }
});

test("the flash cleave holds the sword and the hand together over the authored impact", async t => {
  offline(t);
  const action = await skillMotions.find(m => m.id === "perfect-parry").create();
  t.after(action.dispose);
  const sample = time => {
    action.sample(time);
    const sword = action.root.getObjectByName("Flash Cleave Sword");
    const hilt = sword.getWorldPosition(new T.Vector3());
    const hand = action.root.getObjectByName("middle_01_r").getWorldPosition(new T.Vector3());
    assert.ok(hilt.distanceTo(hand) < .1, "sword detached from palm");
    return sword.matrixWorld.toArray();
  };
  const hit = sample(.42);
  assert.deepEqual(hit, sample(.48));
  assert.notDeepEqual(hit, sample(.4));
  assert.notDeepEqual(hit, sample(.56));
});
