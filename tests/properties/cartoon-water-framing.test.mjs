import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import * as T from "three";
import { createServer } from "vite";

const vite = await createServer({
  root: "website", configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
const { cartoonWaterFraming, cartoonWaterFramingPoints } = await vite.ssrLoadModule("/unity/cartoon-water-framing.ts");
const { loadUnityScene } = await vite.ssrLoadModule("/unity-assets/loader.ts");
const { studyFrame } = await vite.ssrLoadModule("/unity/study-stage.ts");
after(() => vite.close());

async function loadPond() {
  const previousDocument = globalThis.document, previousFetch = globalThis.fetch;
  globalThis.document = { baseURI: "https://pond-fixture.invalid/" };
  globalThis.fetch = async url => {
    assert.equal(url.origin, "https://pond-fixture.invalid");
    const file = new URL("../../website/public/unity-assets/" + url.pathname.slice(1), import.meta.url);
    return new Response(await readFile(file));
  };
  try {
    return await loadUnityScene("385c810c40395884fa21f908c835e300", {
      baseUrl: "/",
      selectManifest: archive => ({ ...archive, textures: [],
        environment: { ...archive.environment, skyTexture: "", reflection: "" } }),
      materialFactory: () => new T.MeshStandardMaterial({ side: T.DoubleSide }),
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

test("cartoon pond framing follows the real shoreline and the full bob envelope without changing the scene", async t => {
  const data = await loadPond();
  try {
    const meshes = [];
    data.scene.traverse(object => { if (object instanceof T.Mesh) meshes.push(object); });
    const shore = meshes.find(mesh => mesh.name === "Shoreline");
    const water = meshes.find(mesh => mesh.name === "water");
    assert(shore && water);
    const shoreBounds = new T.Box3().setFromObject(shore);
    const waterBounds = new T.Box3().setFromObject(water);
    const before = meshes.map(mesh => ({
      mesh, geometry: mesh.geometry, material: mesh.material, parent: mesh.parent,
      visible: mesh.visible, position: mesh.position.clone(), quaternion: mesh.quaternion.clone(),
      scale: mesh.scale.clone(), data: mesh.userData,
      positions: Array.from(mesh.geometry.attributes.position.array),
    }));
    const bounds = cartoonWaterFraming(data.scene);
    const points = cartoonWaterFramingPoints(data.scene);
    assert(points?.length && points.every(point => point.toArray().every(Number.isFinite)));
    assert(bounds && !bounds.isEmpty());
    assert([...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite));
    for (const snapshot of before) {
      const mesh = snapshot.mesh;
      assert.equal(mesh.geometry, snapshot.geometry);
      assert.equal(mesh.material, snapshot.material);
      assert.equal(mesh.parent, snapshot.parent);
      assert.equal(mesh.visible, snapshot.visible);
      assert.equal(mesh.userData, snapshot.data);
      assert(mesh.position.equals(snapshot.position));
      assert(mesh.quaternion.equals(snapshot.quaternion));
      assert(mesh.scale.equals(snapshot.scale));
      assert.deepEqual(Array.from(mesh.geometry.attributes.position.array), snapshot.positions);
    }
    // Independent horizontal ray intersections locate the visible waterline.
    // The hidden 20-unit water quad and 38-unit sand skirt must not dictate framing.
    const origin = waterBounds.getCenter(new T.Vector3());
    const ray = new T.Raycaster(), line = new T.Box3(), waterline = [];
    for (let angle = 0; angle < 360; angle += 2) {
      const radians = T.MathUtils.degToRad(angle);
      ray.set(origin, new T.Vector3(Math.cos(radians), 0, Math.sin(radians)));
      const hit = ray.intersectObject(shore, false)[0];
      assert(hit, "the real pond needs a closed shoreline at " + angle + " degrees");
      assert(bounds.containsPoint(hit.point), "the waterline must stay inside the framing envelope");
      line.expandByPoint(hit.point);
      waterline.push(hit.point.clone());
    }
    const span = bounds.getSize(new T.Vector3()), wet = line.getSize(new T.Vector3());
    for (const axis of ["x", "z"]) {
      assert(span[axis] > wet[axis] * 1.1 && span[axis] < wet[axis] * 1.3,
        "include a modest bank around the actual opening");
      assert(span[axis] < waterBounds.getSize(new T.Vector3())[axis] * .75,
        "do not fit the unused water quad");
      assert(span[axis] < shoreBounds.getSize(new T.Vector3())[axis] * .4,
        "do not fit the large sand background");
    }
    assert(bounds.min.y <= shoreBounds.min.y + 1e-6, "include the submerged pond floor");
    const visibleBounds = new T.Box3().setFromPoints(points);
    assert(visibleBounds.min.y > bounds.min.y + .5,
      "hidden floor corners must not reduce the visible pond's screen size");
    for (const aspect of [.6, 16 / 9, 1280 / 680]) {
      const frame = studyFrame(data.scene, { name: "CartoonWater", kind: "scene" }, data.camera, aspect);
      const screen = new T.Box2();
      for (const point of waterline) {
        const projected = point.clone().project(frame.camera);
        assert(Math.abs(projected.x) < .95 && Math.abs(projected.y) < .9,
          "the complete real shoreline fits at aspect " + aspect);
        assert(projected.z > -1 && projected.z < 1);
        screen.expandByPoint(new T.Vector2(projected.x, projected.y));
      }
      const occupied = screen.getSize(new T.Vector2()).multiplyScalar(.5);
      assert(Math.max(occupied.x, occupied.y) > .65,
        "the pond remains the visible subject at aspect " + aspect);
      assert(Math.abs(screen.getCenter(new T.Vector2()).y) < .12,
        "the actual pond stays vertically centered at aspect " + aspect);
    }

    const bobNodes = data.nodes.filter(node =>
      node.userData.unity.behaviours.some(b => b.enabled && b.type === "WaterBob"));
    assert.equal(bobNodes.length, 3, "the archive contains log, cube and sphere bobbing props");
    for (const phase of [-1, -.35, 0, .65, 1]) {
      for (const node of bobNodes) {
        const source = node.userData.unity;
        const bob = source.behaviours.find(b => b.enabled && b.type === "WaterBob");
        const height = Number(bob.properties.find(p => p.name === "height").value);
        node.position.y = source.position[1] + phase * height;
      }
      data.scene.updateMatrixWorld(true);
      for (const node of bobNodes)
        assert(bounds.containsBox(new T.Box3().setFromObject(node)), "cover every float's complete bob cycle");
      const next = cartoonWaterFraming(data.scene);
      const nextPoints = cartoonWaterFramingPoints(data.scene);
      assert.equal(nextPoints.length, points.length);
      assert(nextPoints.every((point, index) => point.distanceTo(points[index]) < 1e-9),
        "the visible envelope must also remain stable through the bob cycle");
      assert(next && next.min.distanceTo(bounds.min) < 1e-9 && next.max.distanceTo(bounds.max) < 1e-9,
        "resizing at a different animation phase must not change the envelope");
    }
    assert.equal(cartoonWaterFraming(new T.Scene()), undefined);
    assert.equal(cartoonWaterFramingPoints(new T.Scene()), undefined);
    t.diagnostic(JSON.stringify({ bounds: bounds.min.toArray().concat(bounds.max.toArray()), size: span.toArray() }));
  } finally { data.dispose(); }
});
