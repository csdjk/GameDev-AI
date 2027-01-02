import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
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
const { createRisingFlame } = await vite.ssrLoadModule("/skills/rising-flame/src/performer.ts");
const { targetCenter, radius, barrel, firstContact, strikeFrame, makeImpact } =
  await vite.ssrLoadModule("/skills/rising-flame/src/impact.ts");

test("the actual sword tip enters the capsule between two clear frames", async (t) => {
  const bytes = await readFile(
    new URL("../../website/public/models/Quinn.glb", import.meta.url),
  );
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    assert.equal(url, "/models/Quinn.glb");
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  const fighter = await createRisingFlame();
  t.after(fighter.dispose);
  const hit = firstContact(fighter);
  assert.ok(hit && Math.abs(hit.frame - 42.25) < 0.01);

  // Read the rendered mesh, independent of the analytic edge used by the solver.
  const mesh = fighter.blade.getObjectByName("Nichirin");
  const vertices = mesh.geometry.attributes.position;
  const tip = new T.Vector3();
  for (let i = 0; i < vertices.count; i++) {
    if (vertices.getX(i) > tip.x) tip.fromBufferAttribute(vertices, i);
  }
  function at(frame) {
    fighter.sample(frame / 30);
    return tip.clone().applyMatrix4(mesh.matrixWorld);
  }
  const half = new T.Vector3(0, barrel / 2, 0);
  const axis = new T.Line3(targetCenter.clone().sub(half), targetCenter.clone().add(half));
  const gap = (p) => p.distanceTo(axis.closestPointToPoint(p, true, new T.Vector3())) - radius;
  assert.ok(gap(at(42)) > 0 && gap(at(43)) > 0);
  assert.ok(at(hit.frame).distanceTo(hit.point) < 1e-6);
  assert.ok(Math.abs(gap(hit.point)) < 1e-6);
  const before = at(hit.frame - 0.001),
    after = at(hit.frame + 0.001);
  assert.ok(gap(before) > 0 && gap(after) < 0);
  assert.ok(after.sub(before).normalize().dot(hit.direction) > 0.9999);
  const closer = targetCenter.clone().add(new T.Vector3(0.05, 0, 0));
  assert.ok(firstContact(fighter, closer).frame < hit.frame);
  const outside = targetCenter.clone().add(new T.Vector3(-1.15, 0, 0));
  assert.equal(firstContact(fighter, outside), undefined);
});

test("50 ms of hit stop is reversible and costs no time on subsequent loops", () => {
  const hit = 42.25;
  const keys = [0, 41, hit, 43, hit + 1.5, 44, 61, 82, 99, 120, 164.99];
  const pose = (f) => strikeFrame(f, hit, true);
  const frames = keys.map(pose);
  assert.deepEqual(frames.slice(0, 8), [0, 41, hit, hit, hit, 42.5, 59.5, 80.5]);
  assert.ok(frames[8] > 97.5 && frames[8] < 99);
  assert.deepEqual(frames.slice(-2), [120, 164.99]);
  assert.deepEqual(
    keys.map((f) => strikeFrame(f, hit, false)),
    keys,
  );
  assert.deepEqual(keys.toReversed().map(pose).reverse(), frames);
  assert.deepEqual(keys.map(pose), frames);
});

test("the impact uses the capture camera and restores the studio pass and target", () => {
  const hit = { point: targetCenter, direction: new T.Vector3(-0.33, 0.92, 0.21).normalize() };
  const color = new T.Texture();
  color.type = T.HalfFloatType;
  const camera = new T.PerspectiveCamera(42, 16 / 9, 0.1, 30);
  camera.position.set(1, 2, 5);
  camera.lookAt(-1, 1, 0);
  camera.updateMatrixWorld();
  const vp = new T.Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
  const original = new T.WebGLRenderTarget();
  let active = original,
    post,
    shader,
    buffer;
  const renderer = {
    getRenderTarget: () => active,
    setRenderTarget: (target) => {
      active = target;
    },
    render: (quad) => {
      shader = quad.material;
      buffer = active;
    },
  };
  const effect = makeImpact(
    {
      renderer,
      setPostEffect: (pass) => {
        post = pass;
      },
    },
    hit,
  );
  const render = () => post(color, null, 1280, 720, vp);
  for (const [age, strength] of [
    [-1, 1],
    [0, 1],
    [0.75, 0],
    [5.6, 1],
  ]) {
    effect.draw(age, strength);
    assert.equal(render(), color);
  }
  assert.equal(shader, undefined);
  effect.draw(0.75, 1);
  const result = render();
  assert.equal(result, buffer.texture);
  assert.equal(result.type, color.type);
  assert.equal(active, original);
  const p = hit.point.clone().project(camera);
  const d = hit.point.clone().add(hit.direction).project(camera).sub(p);
  const uv = new T.Vector2((p.x + 1) / 2, (p.y + 1) / 2);
  const axis = new T.Vector2(d.x * 1280, d.y * 720).normalize();
  assert.ok(uv.distanceTo(shader.uniforms.point.value) < 1e-6);
  assert.ok(axis.distanceTo(shader.uniforms.axis.value) < 1e-6);
  assert.equal(post(color, null, 1280, 720), color);
  assert.equal(post(color, null, 1280, 720, new T.Matrix4().makeScale(3, 3, 3)), color);
  renderer.render = () => {
    throw new Error("render aborted");
  };
  assert.throws(render, /render aborted/);
  assert.equal(active, original);
  let disposed = 0;
  for (const obj of [buffer, shader]) obj.addEventListener("dispose", () => disposed++);
  effect.dispose();
  assert.equal(disposed, 2);
  assert.equal(post, undefined);
  original.dispose();
  color.dispose();
});
