import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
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
const { fieldMotions } = await vite.ssrLoadModule("/website/animation/field.ts");
const moves = fieldMotions("quinn");
const quinn = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
const eclipse = await readFile(new URL("../../skills/instanced-grass/assets/eclipse.glb", import.meta.url));

// Parse both real public assets. Only transport and browser bitmap decoding
// are replaced. The sword's embedded texture must be closed with its rig.
function offline(t) {
  const open = new Set();
  const globals = ["self", "ImageBitmap", "createImageBitmap"].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => {
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    assert.equal(open.size, 0, "leaked enamel bitmap");
  });
  globalThis.self = globalThis;
  globalThis.ImageBitmap = class {
    close() { assert.ok(open.delete(this), "double close"); }
  };
  globalThis.createImageBitmap = async blob => {
    assert.ok(blob.size > 0);
    const bitmap = new ImageBitmap();
    open.add(bitmap);
    return bitmap;
  };
  t.mock.method(globalThis, "fetch", async url => {
    const blob = resolveObjectURL(url);
    assert.ok(blob, "unexpected network request: " + url);
    return new Response(blob);
  });
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    const body = url === "/models/Quinn.glb" ? quinn : url.endsWith("/assets/eclipse.glb") ? eclipse : undefined;
    assert.ok(body, "unexpected model: " + url);
    return this.parseAsync(new Uint8Array(body).buffer, "");
  });
}

function sample(take, time) {
  const { root } = take;
  take.sample(time);
  root.updateMatrixWorld(true);
  const skin = root.getObjectByName("SKM_Quinn_Simple_LOD2");
  const blade = root.getObjectByName("Sunshard");
  const hand = root.getObjectByName("hand_r").getWorldPosition(new T.Vector3());
  assert.ok(hand.distanceTo(blade.getWorldPosition(new T.Vector3())) < .1, "weapon left the hand");
  const pose = [...skin.skeleton.bones, blade].flatMap(node => node.matrixWorld.toArray());
  const silk = root.getObjectByName("Cloud silk").geometry.attributes.position.array.slice();
  assert.ok(pose.every(Number.isFinite) && silk.every(Number.isFinite));
  return { pose, silk };
}

test("field moves replay Quinn, the grip and the simulated silk on out-of-order seeks", async t => {
  offline(t);
  const stage = new T.Scene();
  const travel = {};
  for (const move of moves) {
    const take = await move.create();
    const { root, duration } = take;
    stage.add(root);
    const resources = new Set();
    root.traverse(node => {
      if (!node.isMesh) return;
      resources.add(node.geometry);
      for (const material of [node.material].flat()) resources.add(material);
    });
    const skin = root.getObjectByName("SKM_Quinn_Simple_LOD2");
    skin.skeleton.computeBoneTexture();
    resources.add(skin.skeleton.boneTexture);
    const sword = root.getObjectByName("Sunshard");
    resources.add(sword.material.uniforms.enamel.value);
    for (const item of resources) item.addEventListener("dispose", () => resources.delete(item));
    const frames = [];
    const last = new T.Vector3();
    travel[move.id] = 0;
    for (let i = 0; i <= 48; i++) {
      frames.push(sample(take, i * duration / 48));
      const tip = new T.Vector3(0, 1.16, 0).applyMatrix4(sword.matrixWorld);
      if (i) travel[move.id] += last.distanceTo(tip);
      last.copy(tip);
    }
    for (const i of [15, 34, 8, 0, 28, 48]) {
      assert.deepEqual(sample(take, i * duration / 48), frames[i], move.id + " at " + i);
    }
    take.dispose();
    assert.equal(stage.children.length, 0);
    assert.equal(resources.size, 0, move.id + " leaked resources");
  }
  assert.ok(travel["sword-idle"] > 0 && travel["sword-idle"] < .1);
  for (const id of ["sword-slash", "sword-sweep", "sword-cleave"]) {
    assert.ok(travel[id] > 5 && travel["sword-combo"] > 2 * travel[id], id);
  }
});

test("field jump clears the floor and switching moves does not share simulation state", async t => {
  offline(t);
  const load = id => moves.find(move => move.id === id).create();
  const jump = await load("sword-jump");
  const skin = jump.root.getObjectByName("SKM_Quinn_Simple_LOD2");
  function clearance(seconds) {
    sample(jump, seconds);
    skin.skeleton.update();
    return new T.Box3().setFromObject(skin, true).min.y - jump.floor;
  }
  try {
    assert.ok(Math.abs(clearance(0)) < .02);
    assert.ok(clearance(.45) > .8);
    const apex = sample(jump, .45);
    const other = await load("sword-combo");
    sample(other, .88);
    other.dispose();
    assert.deepEqual(sample(jump, .45), apex);
    assert.ok(Math.abs(clearance(jump.duration)) < .02);
    assert.deepEqual(sample(jump, .45), apex);
  } finally {
    jump.dispose();
  }
});

test("moving a field motion carries both the sword and its simulated silk", async t => {
  offline(t);
  const take = await moves.find(m => m.id === "sword-combo").create();
  try {
    const { root } = take;
    const stage = new T.Group();
    stage.add(root);
    const original = sample(take, .68);
    stage.position.set(3, 2, -4);
    stage.rotation.y = .9;
    root.position.set(1, -.2, .6);
    root.rotation.y = -.73;
    root.scale.setScalar(.85);
    stage.updateMatrix();
    root.updateMatrix();
    const placement = new T.Matrix4().multiplyMatrices(stage.matrix, root.matrix);
    sample(take, 1.53);
    const moved = sample(take, .68);
    assert.deepEqual(moved.silk, original.silk);
    for (let i = 0; i < original.pose.length; i += 16) {
      const expected = new T.Matrix4().fromArray(original.pose, i).premultiply(placement);
      assert.ok(expected.elements.every((value, j) => Math.abs(value - moved.pose[i+j]) < 1e-6));
    }
  } finally {
    take.dispose();
  }
});
