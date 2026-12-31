import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
const { createFighter } = await vite.ssrLoadModule("/skills/water-strike/src/fighter.ts");
const { bladeSamples, makeStream, sweeps } = await vite.ssrLoadModule("/skills/water-strike/src/currents.ts");
const { createCrest } = await vite.ssrLoadModule("/skills/water-strike/src/crest.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));

async function fighter(t) {
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
  const rig = createFighter(scene);
  t.after(() => rig.dispose());
  return { scene, rig };
}

test("Quinn reverses the sweep, springs into the overhead cut and returns to guard", async (t) => {
  const { scene, rig } = await fighter(t);
  const mesh = scene.getObjectByName("SKM_Quinn_Simple_LOD2");
  const joint = name => scene.getObjectByName(name).getWorldPosition(new T.Vector3());
  const blade = (x, y = 0) => new T.Vector3(x, y, 0).applyMatrix4(rig.sword.matrixWorld);
  const poses = [], headings = [];
  const snapshot = () => [...mesh.skeleton.bones, rig.sword].flatMap(b => b.matrixWorld.toArray());
  const vertex = new T.Vector3();
  for (let f = 0; f <= 125; f++) {
    rig.pose(f);
    poses.push(snapshot());
    const tip = blade(4.12, .264);
    const direction = tip.clone().sub(blade(0));
    headings.push(Math.atan2(direction.x, direction.z));
    assert.ok(tip.y > 0, "blade through floor at " + f);
    assert.ok(blade(-.43).distanceTo(joint("middle_02_r")) < .065, "lost grip at " + f);
    mesh.skeleton.update();
    let lowest = Infinity;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
      lowest = Math.min(lowest, vertex.y);
    }
    assert.ok(lowest > -.003, "floor penetration at " + f);
    if (f < 80 || f > 83) assert.ok(lowest < .01, "unintended lift at " + f);
    if (f === 82) assert.ok(lowest > .05 && tip.y > joint("head").y + .7);
  }
  // Integrate signed angular travel across the wrap at ±π.
  function turn(start, end) {
    let angle = 0;
    for (let i = start; i < end; i++) {
      const d = headings[i + 1] - headings[i];
      angle += Math.atan2(Math.sin(d), Math.cos(d));
    }
    return angle;
  }
  assert.ok(turn(38, 43) > 1.5 * Math.PI && turn(51, 56) < -1.5 * Math.PI);
  assert.ok(poses[125].every((n, i) => Math.abs(n - poses[0][i]) < 1e-6), "loop seam");
  for (const f of [82, 39, 105, 52, 0]) {
    rig.pose(f);
    assert.deepEqual(snapshot(), poses[f], "seek to " + f);
  }
});

test("all three waves widen, move, drain and rebuild exactly after a backwards seek", async (t) => {
  const { rig } = await fighter(t);
  const track = bladeSamples(rig);
  for (const [i, peak] of [43, 56, 88].entries()) {
    const settings = { waveWidth: 1, dragonScale: 1 };
    const { mesh, draw } = makeStream(track, i, settings);
    t.after(() => { mesh.geometry.dispose(); mesh.material.dispose(); });
    const pos = mesh.geometry.attributes.position;
    const mid = mesh.geometry.parameters.widthSegments / 2;
    const point = k => new T.Vector3().fromBufferAttribute(pos, k);
    const width = () => point(mid).distanceTo(point(pos.count - 1 - mid));
    for (let f = 0; f < 126; f += .5) {
      draw(f);
      if (mesh.visible) assert.ok(pos.array.every(Number.isFinite), "invalid wave " + i + " at " + f);
    }
    draw(peak);
    assert.ok(mesh.visible);
    const vertices = pos.array.slice(), span = width();
    settings.waveWidth = 1.35;
    draw(peak);
    assert.ok(width() > span * 1.2);
    settings.waveWidth = 1;
    draw(peak + 2);
    assert.ok(mesh.visible && pos.array.some((v, k) => Math.abs(v - vertices[k]) > .1));
    draw(125);
    assert.equal(mesh.visible, false);
    draw(peak);
    assert.ok(mesh.visible);
    assert.deepEqual(pos.array, vertices);
    draw(0);
    assert.equal(mesh.visible, false);
  }
});

test("the dragon's deformed silhouette and moving parts survive seeks and release their resources", (t) => {
  const crest = createCrest(), meshes = [];
  new T.Scene().add(crest.root);
  crest.root.traverse(node => { if (node.isMesh) meshes.push(node); });
  const live = new Set(meshes.flatMap(m => [m.geometry, m.material].flat()));
  for (const resource of live) resource.addEventListener("dispose", () => live.delete(resource));
  t.after(() => {
    crest.dispose();
    assert.equal(crest.root.parent, null);
    assert.equal(live.size, 0, "undisposed crest geometry or material");
  });

  const camera = new T.PerspectiveCamera(38, 16 / 9, .05, 180);
  camera.position.set(3, 2, 6);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const point = new T.Vector3();
  function pose(frame) {
    crest.update((frame - sweeps[2].start) / 30);
    crest.root.updateMatrixWorld(true);
    return meshes.map(mesh => {
      const local = new Float32Array(mesh.geometry.attributes.position.count * 3);
      const projected = new Float32Array(local.length);
      for (let i = 0; i < local.length; i += 3) {
        mesh.getVertexPosition(i / 3, point).toArray(local, i);
        point.applyMatrix4(mesh.matrixWorld).project(camera).toArray(projected, i);
      }
      assert.ok(projected.every(Number.isFinite), "invalid crest projection at " + frame);
      return { local, projected, transform: mesh.matrixWorld.toArray() };
    });
  }
  const samples = Array.from({ length: 19 }, (_, i) => pose(83 + i));
  for (const key of ["local", "transform"]) {
    assert.ok(samples.some(parts => parts.some((part, i) =>
      part[key].some((v, j) => Math.abs(v - samples[0][i][key][j]) > 1e-6))), "static " + key);
  }
  for (const f of [86, 99, 83, 95, 101, 86]) assert.deepEqual(pose(f), samples[f - 83], "seek to " + f);
});
