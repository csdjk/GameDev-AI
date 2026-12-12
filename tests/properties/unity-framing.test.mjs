import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as T from 'three';
import { createServer } from 'vite';

const vite = await createServer({
  root: 'website', configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
const { studyFrame } = await vite.ssrLoadModule('/unity/study-stage.ts');
after(() => vite.close());
const item = { kind: 'scene', group: 'Sample', name: 'Viewport regression' };

function projected(mesh, camera) {
  const bounds = new T.Box2(), point = new T.Vector3(), xy = new T.Vector2();
  const positions = mesh.geometry.getAttribute('position');
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(camera);
    assert.ok(point.toArray().every(Number.isFinite));
    assert.ok(point.z >= -1 && point.z <= 1, 'subject must be inside the depth range');
    bounds.expandByPoint(xy.set(point.x, point.y));
  }
  return bounds;
}
function dispose(scene) {
  scene.traverse(object => {
    object.geometry?.dispose();
    for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) material.dispose();
  });
}

test('resizing a scene never frames the studio floor or sky as part of its subject', () => {
  for (const pool of [false, true]) {
    const scene = new T.Scene();
    const subject = new T.Mesh(new T.BoxGeometry(15, 1.6, 15), new T.MeshBasicMaterial());
    scene.add(subject);
    if (pool) scene.userData.waterShowcase = true;
    const initial = studyFrame(scene, item, undefined, .6);
    const wide = studyFrame(scene, item, undefined, 16 / 9);
    const floor = new T.Mesh(new T.PlaneGeometry(320, 320), new T.MeshBasicMaterial());
    floor.rotation.x = -Math.PI / 2; floor.scale.setScalar(7.5); floor.position.y = -1;
    const sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial());
    sky.position.z = -1000;
    scene.userData.studioBackdrop = [floor, sky];
    scene.add(floor, sky);
    const resized = studyFrame(scene, item, undefined, 16 / 9);
    assert.deepEqual(resized.objects, [subject]);
    assert.ok(resized.bounds.equals(initial.bounds));
    assert.ok(resized.distance < initial.distance * .7, 'a wide viewport must move in from the narrow opening');
    assert.ok(Math.abs(resized.distance - wide.distance) < 1e-8, 'studio geometry must not change the wide opening');
    assert.ok(resized.target.distanceTo(wide.target) < 1e-8);
    const size = projected(subject, resized.camera).getSize(new T.Vector2()).multiplyScalar(.5);
    assert.ok(Math.max(size.x, size.y) >= .55, 'studio geometry must not make the subject shrink');
    const back = studyFrame(scene, item, undefined, .6);
    assert.ok(Math.abs(back.distance - initial.distance) < 1e-8, 'resize cycles must not accumulate a larger floor bound');
    assert.ok(back.target.distanceTo(initial.target) < 1e-8);
    dispose(scene);
  }
});

test('complete authored subjects remain complete when the viewport changes aspect', () => {
  for (const orthographic of [false, true]) {
    const scene = new T.Scene();
    const source = orthographic ? new T.OrthographicCamera(-4, 4, 2.25, -2.25, .1, 100)
      : new T.PerspectiveCamera(50, 16 / 9, .1, 100);
    source.position.set(0, 0, 5); source.updateMatrixWorld();
    const subject = new T.Mesh(new T.PlaneGeometry(6, 3), new T.MeshBasicMaterial());
    scene.add(subject);
    const projection = source.projectionMatrix.clone();
    for (const aspect of [.45, .6, 1, 16 / 9, 2.4, 3]) {
      const frame = studyFrame(scene, item, source, aspect);
      const bounds = projected(subject, frame.camera), size = bounds.getSize(new T.Vector2()).multiplyScalar(.5);
      assert.ok(bounds.min.x >= -1.02 && bounds.min.y >= -1.02 && bounds.max.x <= 1.02 && bounds.max.y <= 1.02,
        'viewport introduced clipping: ' + JSON.stringify({ orthographic, aspect, min: bounds.min.toArray(), max: bounds.max.toArray() }));
      assert.ok(Math.max(size.x, size.y) >= .55, 'the viewport should show a useful subject size');
      assert.ok(source.projectionMatrix.equals(projection), 'framing must not mutate the authored camera');
      if (!orthographic) assert.equal(frame.camera.fov, source.getEffectiveFOV());
    }
    dispose(scene);
  }
});

test('wide and shallow samples use projected size instead of a longest-axis distance floor', () => {
  for (const scale of [.01, .1, 1, 100]) for (const aspect of [.6, 1, 16 / 9, 3]) {
    const scene = new T.Scene();
    const subject = new T.Mesh(new T.BoxGeometry(10 * scale, .2 * scale, .2 * scale), new T.MeshBasicMaterial());
    scene.add(subject);
    const frame = studyFrame(scene, item, undefined, aspect);
    const screen = projected(subject, frame.camera);
    const widthReach = Math.max(Math.abs(screen.min.x), Math.abs(screen.max.x));
    const heightReach = Math.max(Math.abs(screen.min.y), Math.abs(screen.max.y));
    assert.ok(widthReach <= .801 && heightReach <= .781, 'keep framing margins');
    assert.ok(Math.max(widthReach / .8, heightReach / .78) > .98, 'the limiting projected edge should reach its margin at every unit scale');
    dispose(scene);
  }
});
