import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Vector3, Group, Mesh } from "three";
import {
  acquireGraphiteFinish, applyStagePlacement, createStageLights, stagePlacement, reflectionSize,
} from "../../website/rendering/stage.ts";
import { resolveLayout } from "../../website/rendering/layout.ts";
import { detailRoute } from "../../website/rendering/detail-route.ts";
import { releaseAll, acquireForPage, enableRendererCache, releaseRendererCache } from "../../website/rendering/resources.ts";
import * as THREE from "three";
import { createDemo } from "../../skills/mesh-particles/src/index.ts";
import { nodeParticles } from "../../website/rendering/node-particles.ts";
import { selectRoute } from "../../website/rendering/backend.ts";

test("a retired preview releases late loaders without losing subsequent disposals", async t => {
  const controller = new AbortController();
  const calls = [];
  const pending = acquireForPage(controller.signal, Promise.resolve({ dispose: () => calls.push("late") }));
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  const errors = t.mock.method(console, "error", () => {});
  const clean = releaseAll([() => { throw new Error("broken material"); }, () => calls.push("target")]);
  assert.equal(clean, false);
  assert.equal(errors.mock.callCount(), 1);
  assert.deepEqual(calls, ["late", "target"]);
});

test("mesh particles share their node buffers and preserve pending updates on hidden layers", () => {
  for (const layers of [undefined, nodeParticles]) {
    const scene = new THREE.Scene();
    const geometry = new THREE.BoxGeometry();
    geometry.computeBoundingBox();
    const model = {geometry, bounds:geometry.boundingBox, version:1, animated:false,
      update(){return false}, dispose(){geometry.dispose()}};
    const demo = createDemo({THREE,scene,previewModel:model},layers);
    const [, particles, lines] = scene.children[0].children;
    const birth = particles.geometry.getAttribute(layers ? "aBirth" : "position");
    const trail = lines.geometry.getAttribute("aBirth");
    assert.equal(birth===trail, !!layers);
    demo.set({count:400,trails:false,lifetime:4,spread:2});
    assert.ok(demo.layout.motion.containsBox(demo.layout.framing));
    assert.equal(demo.layout.supportY,0);
    const start = birth.version;
    for(let i=0;i<90;++i)demo.update(i/30,1/30);
    assert.equal(birth.version,start);
    model.version++;
    demo.update(3,.01);
    assert.deepEqual(birth.updateRanges,[{start:0,count:8000*3}]);
    model.animated=true;
    demo.set({count:8000,trails:true});
    demo.update(3.1,.1);
    assert.equal(trail.updateRanges[0].count,(layers?8000:1200)*3);
    demo.dispose();
    assert.equal(scene.children.length,0);
  }
});

test("switching studios reuses the floor texture only within the owning renderer", () => {
  const renderer = {}, other = {};
  enableRendererCache(renderer);
  const first = acquireGraphiteFinish(renderer);
  let disposed = 0;
  first.resource.addEventListener("dispose", () => disposed++);
  first.release();
  const next = acquireGraphiteFinish(renderer);
  const standalone = acquireGraphiteFinish(other);
  assert.equal(next.resource, first.resource);
  assert.notEqual(standalone.resource, next.resource);
  assert.deepEqual(standalone.resource.image.data, next.resource.image.data);
  let released = 0;
  standalone.resource.addEventListener("dispose", () => released++);
  standalone.release();
  next.release();
  assert.equal(released, 1);
  assert.equal(disposed, 0);
  releaseRendererCache(renderer);
  assert.equal(disposed, 1);
});

test("studio floor follows the entire trajectory independently of the camera frame", () => {
  const framing = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
  for (const scale of [0.25, 1, 2]) {
    const motion = framing
      .clone()
      .expandByScalar(14.5 * Math.max(1, scale) - 1);
    const layout = resolveLayout({
      kind: "floating",
      motion,
      framing,
      clearance: 0.07,
    });
    assert.equal(layout.groundY, motion.min.y - 0.07);
    assert.ok(layout.framing.equals(framing));
    assert.ok(layout.groundY < framing.min.y);
  }
  for (const kind of ["grounded", "surface"]) {
    assert.equal(resolveLayout({ kind, motion: framing }).groundY, -1);
  }
  for (const kind of ["fullscreen", "independent"])
    assert.equal(resolveLayout({ kind }).standard, false);
  assert.throws(
    () => resolveLayout({ kind: "grounded", motion: new Box3() }),
    RangeError,
  );
  assert.throws(
    () => resolveLayout({ kind: "floating", motion: framing, clearance: -1 }),
    RangeError,
  );
});
test("framing a moving subject respects its world plane, even after changing units", () => {
  const options = { slug: "test", hdr: true };
  const { key } = createStageLights(options);
  const root = new Group(), floor = new Mesh();
  root.add(key, key.target, floor);
  for (const framed of [true, false, true]) {
    const bounds = new Box3(new Vector3(8, 5, -24), new Vector3(12, 11, -4));
    const floating = resolveLayout({ kind: "floating", motion: bounds, clearance: 1.5 });
    const placement = stagePlacement(bounds, framed, floating.groundY, options);
    applyStagePlacement(root, key, floor, placement);
    const world = floor.getWorldPosition(new Vector3());
    assert.ok(Math.abs(world.y - (3.5 - .002)) < 1e-10);
    assert.equal(root.scale.x, framed ? 10 : 1);
    assert.equal(root.position.z, framed ? -14 : 0);
    assert.equal(key.shadow.camera.far, framed ? 320 : 32);
    assert.equal(stagePlacement(bounds, true, undefined, options).floorY, 5 - .18);
  }
  assert.deepEqual(reflectionSize(3840, 2160), [1024, 576]);
  assert.deepEqual(reflectionSize(960, 540), [720, 405]);
  floor.geometry.dispose();
  floor.material.dispose();
});

test("automatic selection cannot opt an untested effect or a mobile device into TSL", () => {
  for (const gpu of [true, false]) {
    assert.equal(selectRoute([], false, gpu), "A");
    assert.equal(selectRoute(["B", "C"], true, gpu), "A");
    assert.equal(selectRoute(["B"], false, gpu), "B");
    assert.equal(selectRoute(["C"], false, gpu), gpu ? "C" : "A");
    assert.equal(selectRoute(["B", "C"], false, gpu), gpu ? "C" : "B");
  }
});

test("only compatible detail links opt in to an actual node backend", () => {
  for (const key of ["urp:370fb8acb23259f4caa5be1688c09c93", "skills:mesh-particles",
    "urp:eb3abc17cec24d04f89f46b1732968cf", "urp:311d4afec92843c40b741fde59fb965d",
    "urp:609e5b049b26f504782c421a77a64493"]) {
    const query = new URLSearchParams("studio.model=quinn&strength=1&studio.post.ao=0");
    assert.equal(detailRoute(key, query, false, true), "A");
    query.set("pipeline","C");
    assert.equal(detailRoute(key, query, false, true), "C");
    assert.equal(detailRoute(key, query, true, true), "A");
    assert.equal(detailRoute(key, query, false, false), "A");
    query.set("pipeline","B");
    assert.equal(detailRoute(key, query, false, false), "B");
    query.set("studio.environmentRotation", "56");
    assert.equal(detailRoute(key, query, false, true),
      key === "urp:370fb8acb23259f4caa5be1688c09c93" ? "B" : "A");
    query.delete("studio.environmentRotation");
    for (const setting of ["environment", "lights", "post.motionBlur", "aa", "quality"]) {
      query.set("studio."+setting, "1");
      assert.equal(detailRoute(key, query, false, true), "A");
      query.delete("studio."+setting);
    }
    assert.equal(detailRoute("skills:rainbow-black-hole", query, false, true), "A");
  }
});
