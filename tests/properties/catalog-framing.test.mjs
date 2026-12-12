import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { createServer } from 'vite';

const vite = await createServer({
  root: 'website', configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
const { visibleSubjectBounds, visibleSubjectPoints, perspectiveSubjectDistance } = await vite.ssrLoadModule('/catalog/subject-framing.ts');
const { nativeSubjects } = await vite.ssrLoadModule('/urp/specimens.ts');
after(() => vite.close());

function projected(bounds, bearing, aspect, zoom = 1) {
  const camera = new T.PerspectiveCamera(42, aspect, .000001, 1e8);
  const center = bounds.getCenter(new T.Vector3());
  const distance = perspectiveSubjectDistance(bounds, bearing, aspect, camera.fov);
  camera.position.copy(center).addScaledVector(bearing.clone().normalize(), distance * zoom);
  camera.lookAt(center); camera.updateMatrixWorld();
  const screen = new T.Box2(), point = new T.Vector3();
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        point.set(x, y, z).project(camera);
        assert.ok(Number.isFinite(point.x + point.y + point.z));
        assert.ok(point.z < 1 && point.z > -1, 'corners remain in the clip volume');
        screen.expandByPoint(new T.Vector2(point.x, point.y));
      }
  return { camera, screen, distance };
}

test('wide rows, shallow pools and tall subjects fit portrait, embedded and fullscreen panes', () => {
  const sizes = [[8, .4, 1], [10, .6, 8], [.7, 8, .8], [2, 2, 2], [3, .6, 0]];
  const aspects = [.35, .6, 1, 16 / 9, 2.8];
  const bearings = [new T.Vector3(2.6, 1.7, 3.4), new T.Vector3(.14, .12, 1), new T.Vector3(0, 1, 0)];
  for (const units of [.01, 1, 100]) for (const size of sizes)
    for (const aspect of aspects) for (const bearing of bearings) {
      const center = new T.Vector3(13, -7, 29).multiplyScalar(units);
      const half = new T.Vector3(...size).multiplyScalar(units / 2);
      const bounds = new T.Box3(center.clone().sub(half), center.clone().add(half));
      const { screen } = projected(bounds, bearing, aspect);
      assert.ok(Math.max(Math.abs(screen.min.x), Math.abs(screen.max.x)) <= .861, JSON.stringify({units,size,aspect,bearing:bearing.toArray(),screen}));
      assert.ok(Math.max(Math.abs(screen.min.y), Math.abs(screen.max.y)) <= .821);
      assert.ok(Math.max(screen.max.x / .86, screen.max.y / .82,
        -screen.min.x / .86, -screen.min.y / .82) > .995, 'framing uses available space');
    }
});

test('background, hidden alternatives and unused particle slots cannot enlarge the subject', () => {
  const subject = new T.Group(), backdrop = new T.Mesh(new T.PlaneGeometry(320, 320), new T.MeshBasicMaterial());
  const visible = new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.MeshBasicMaterial());
  const hidden = new T.Group(); hidden.visible = false;
  hidden.add(new T.Mesh(new T.BoxGeometry(1e5, 1e5, 1e5), new T.MeshBasicMaterial()));
  const particles = new T.BufferGeometry();
  particles.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, .5, .5, .5, 0, 9999, 0], 3));
  particles.setDrawRange(0, 2);
  subject.add(visible, hidden, new T.Points(particles, new T.PointsMaterial()));
  const scene = new T.Scene(); scene.add(subject, backdrop);
  const sky = new T.Mesh(new T.PlaneGeometry(14, 6), new T.MeshBasicMaterial());
  sky.userData.previewFraming = false; subject.add(sky);
  const bounds = visibleSubjectBounds([subject]);
  assert.deepEqual(bounds.min.toArray(), [-1, -1, -1]);
  assert.deepEqual(bounds.max.toArray(), [1, 1, 1]);
  const instanced = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), 2);
  instanced.setMatrixAt(0, new T.Matrix4().makeTranslation(5, 0, 0));
  instanced.setMatrixAt(1, new T.Matrix4().makeTranslation(-4, 0, 0));
  const instances = visibleSubjectBounds([instanced]);
  assert.deepEqual(instances.min.toArray(), [-4.5, -.5, -.5]);
  assert.deepEqual(instances.max.toArray(), [5.5, .5, .5]);
});

test('every imported URP specimen layout fits both a narrow panel and a full screen', async () => {
  const layouts = JSON.parse(await readFile(new URL('../../website/urp/specimen-layouts.json', import.meta.url), 'utf8'));
  let count = 0;
  for (const key of Object.keys(layouts)) {
    const [kernel, value] = key.split(':');
    const root = new T.Group();
    if (!nativeSubjects(root, { kernel, variant: Number(value) })) continue;
    const bounds = visibleSubjectBounds([root]);
    assert.ok(!bounds.isEmpty(), key);
    for (const aspect of [.5, .95, 16 / 9, 2.8]) {
      const { screen } = projected(bounds, new T.Vector3(2.6, 1.7, 3.4), aspect);
      assert.ok(screen.min.x >= -.861 && screen.max.x <= .861, key);
      assert.ok(screen.min.y >= -.821 && screen.max.y <= .821, key);
    }
    count++;
  }
  assert.equal(count, Object.keys(layouts).length, 'all real native layouts are covered');
});

test('rotated multi-object rows fit their silhouettes with full shader displacement', () => {
  const root = new T.Group(); root.rotation.y = .6;
  for (const x of [-2, 0, 2]) {
    const mesh = new T.Mesh(new T.SphereGeometry(.45, 16, 12), new T.MeshBasicMaterial());
    mesh.position.x = x; root.add(mesh);
  }
  const samples = visibleSubjectPoints([root]), padding = new T.Vector3(.12, .15, .08);
  const bounds = visibleSubjectBounds([root]).expandByVector(padding);
  const bearing = new T.Vector3(2.6, 1.7, 3.4).normalize(), aspect = 16 / 9;
  const aggregate = perspectiveSubjectDistance(bounds, bearing, aspect, 42);
  const fitted = perspectiveSubjectDistance(bounds, bearing, aspect, 42, samples, padding);
  assert.ok(fitted < aggregate * .82, 'empty AABB corners no longer push the row into the distance');
  const camera = new T.PerspectiveCamera(42, aspect, .001, 100);
  const target = bounds.getCenter(new T.Vector3());
  camera.position.copy(target).addScaledVector(bearing, fitted);
  camera.lookAt(target); camera.updateMatrixWorld();
  let edge = 0;
  for (const sample of samples) for (const x of [-padding.x, padding.x])
    for (const y of [-padding.y, padding.y]) for (const z of [-padding.z, padding.z]) {
      const point = sample.clone().add(new T.Vector3(x, y, z)).project(camera);
      assert.ok(Math.abs(point.x) <= .860001 && Math.abs(point.y) <= .820001,
        'every displaced vertex remains in the safe frame');
      edge = Math.max(edge, Math.abs(point.x) / .86, Math.abs(point.y) / .82);
    }
  assert.ok(edge > .999, 'the actual visible envelope reaches the intended screen occupancy');
});

test('resize is reversible and preserves a user zoom, bearing and manual pan', () => {
  const bounds = new T.Box3(new T.Vector3(-4, -.2, -1), new T.Vector3(4, .2, 1));
  const direction = new T.Vector3(-.4, .8, 1).normalize(), pan = new T.Vector3(1, -.3, .2);
  const target = bounds.getCenter(new T.Vector3()).add(pan);
  const first = perspectiveSubjectDistance(bounds, direction, .6, 42);
  const position = target.clone().addScaledVector(direction, first * .72);
  const initial = position.clone();
  let previous = .6;
  for (const next of [1.8, .4, 2.8, .6]) {
    const reference = perspectiveSubjectDistance(bounds, direction, previous, 42);
    const zoom = position.distanceTo(target) / reference;
    const distance = perspectiveSubjectDistance(bounds, direction, next, 42);
    position.copy(target).addScaledVector(direction, distance * zoom);
    assert.ok(Math.abs(zoom - .72) < 1e-10);
    assert.ok(position.clone().sub(target).normalize().distanceTo(direction) < 1e-10);
    previous = next;
  }
  assert.ok(position.distanceTo(initial) < 1e-10);
  assert.deepEqual(target.toArray(), pan.toArray());
});
