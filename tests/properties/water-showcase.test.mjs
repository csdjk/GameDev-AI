import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, test } from 'node:test';
import * as T from 'three';
import { createServer } from 'vite';

const vite = await createServer({
  root: 'website', configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
const { createWaterShowcase } = await vite.ssrLoadModule('/unity/pool-showcase.ts');
const { createPoolWaves, poolWaveField } = await vite.ssrLoadModule('/unity/pool-waves.ts');
const { installPoolStudy } = await vite.ssrLoadModule('/unity/pool-interaction.ts');
const { loadUnityScene } = await vite.ssrLoadModule('/unity-assets/loader.ts');
const { studyFrame } = await vite.ssrLoadModule('/unity/study-stage.ts');
after(() => vite.close());

test('pool wave passes preserve the caller target, consume each stroke once and sleep after settling', () => {
  const outer = new T.WebGLRenderTarget(1, 1);
  const targets = new Set(), disposed = new Set();
  let output = outer, steps = 0, inputs = 0, draws = 0;
  const renderer = {
    autoClear: true, xr: { enabled: true },
    getRenderTarget: () => output, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget(target) { output = target; },
    render(mesh) {
      const u = mesh.material.uniforms;
      assert.notEqual(output, outer);
      assert.notEqual(output.texture, u.field.value, 'must not sample the current attachment');
      if (!targets.has(output)) {
        targets.add(output);
        output.addEventListener('dispose', event => disposed.add(event.target));
      }
      if (u.advance.value) steps++;
      inputs += u.count.value;
      draws++;
    },
  };
  const waves = createPoolWaves(renderer, { value: .22 });
  try {
    waves.update(1, false);
    assert.equal(draws, 0);
    for (let i = 0; i < 19; i++) waves.add(.2 + i / 100, .4, .7);
    waves.update(1, true);
    assert.equal(inputs, 19);
    assert.equal(steps, 0);
    const frozen = draws;
    waves.update(1, true);
    assert.equal(draws, frozen);
    for (let i = 1; i <= 30; i++) waves.update(1 + i / 30, false);
    assert.ok(Math.abs(steps - 90) <= 1);
    assert.equal(inputs, 19);
    assert.equal(targets.size, 2);
    assert.equal(output, outer);
    assert.ok(renderer.autoClear && renderer.xr.enabled);
    const running = draws;
    waves.update(3.1, false);
    waves.update(4, false);
    assert.equal(draws, running);
    assert.equal(waves.uniforms.poolWaveMap.value, null);
    waves.add(.5, .5, 1);
    waves.reset();
    waves.update(4, true);
    assert.equal(inputs, 19);
  } finally {
    waves.dispose();
    outer.dispose();
  }
  assert.equal(disposed.size, 2);
});

const pools = [
  ['Water_InteractionParticle', 'c0a98ebe50e106b4b80c9f737e91af2d'],
  ['Water_InteractionParticle2', 'bff6d3012e734504aaed5ab8fa0ab0e3'],
];

// Keep the real hierarchy, imported transforms and binary meshes. Texture decoding
// and particle playback are outside this geometry/lifetime regression's scope.
async function loadPool(id) {
  const previousDocument = globalThis.document, previousFetch = globalThis.fetch;
  globalThis.document = { baseURI: 'https://pool-fixture.invalid/' };
  globalThis.fetch = async url => {
    assert.equal(url.origin, 'https://pool-fixture.invalid');
    const file = new URL('../../website/public/unity-assets/' + url.pathname.slice(1), import.meta.url);
    return new Response(await readFile(file));
  };
  try {
    return await loadUnityScene(id, {
      baseUrl: '/', editModeScripts: new Set(),
      selectManifest: archive => ({ ...archive, textures: [],
        environment: { ...archive.environment, skyTexture: '', reflection: '' } }),
      materialFactory: () => new T.MeshStandardMaterial(),
    });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

function meshNamed(scene, name) {
  let found;
  scene.traverse(object => { if (object instanceof T.Mesh && object.name === name) found = object; });
  assert.ok(found, 'real archive should contain ' + name);
  return found;
}

test('interactive study keeps UV hits, restores the basin and releases the light target even after a failed pass', async () => {
  const data = await loadPool(pools[0][1]);
  const surface = meshNamed(data.scene, 'water');
  const showcase = createWaterShowcase(data);
  const floor = meshNamed(data.scene, 'Pool tiled floor').material;
  const original = surface.geometry, before = floor.onBeforeCompile;
  const previous = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches:false });
  const material = new T.RawShaderMaterial();
  const hit = () => new T.Raycaster(new T.Vector3(3,2,-2), new T.Vector3(0,-1,0))
    .intersectObject(surface,false)[0].uv;
  const uv = hit();
  let study;
  try {
    for (let i=0; i<2; i++) {
      study = installPoolStudy(data.scene, surface, material, poolWaveField);
      assert.ok(hit().distanceTo(uv) < 1e-6);
      const enclosing = {}, oldColor = new T.Color(.2,.3,.4);
      let bound = enclosing, color = oldColor.clone(), alpha = .75, released = 0, sheetsReleased = 0;
      const renderer = { autoClear:true, xr:{enabled:true},
        getRenderTarget:()=>bound, getActiveCubeFace:()=>0, getActiveMipmapLevel:()=>0,
        getClearColor:c=>c.copy(color), getClearAlpha:()=>alpha,
        setClearColor(c,a){color.set(c);alpha=a;}, clear(){},
        setRenderTarget(t){bound=t;},
        render(sheet){
          assert.notEqual(bound,enclosing);
          assert.notEqual(sheet.geometry,surface.geometry);
          sheet.geometry.addEventListener('dispose',()=>sheetsReleased++);
          bound.addEventListener('dispose',()=>released++);
          throw Error('test projection failure');
        },
      };
      assert.throws(()=>study.prepare(renderer,1),/test projection failure/);
      assert.equal(bound,enclosing);
      assert.ok(renderer.autoClear && renderer.xr.enabled && color.equals(oldColor) && alpha===.75);
      study.dispose(); study = undefined;
      assert.equal(surface.geometry,original);
      assert.equal(floor.onBeforeCompile,before);
      assert.equal(released,1);
      assert.equal(sheetsReleased,1);
      assert.equal(data.scene.getObjectByName('Pool bubbles'),undefined);
      assert.equal(data.scene.getObjectByName('Pool splash'),undefined);
      assert.equal(data.scene.getObjectByName('Submerged pool props'),undefined);
      assert.equal(data.scene.getObjectByName('Pool suspended particles'),undefined);
      assert.deepEqual(Object.keys(material.uniforms),[]);
    }
  } finally {
    study?.dispose(); showcase.dispose(); material.dispose(); data.dispose();
    if (previous === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = previous;
  }
});

test('pool props stay submerged, keep their size while hidden and invalidate only the affected shadow passes', async () => {
  const data = await loadPool(pools[0][1]);
  const showcase = createWaterShowcase(data);
  const previous = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches:false });
  const water = new T.RawShaderMaterial();
  const targets = new Set(), disposed = new Set();
  let active, study, draws = 0;
  const renderer = {
    autoClear:true, xr:{enabled:false}, getClearColor:c=>c, getClearAlpha:()=>1,
    setClearColor(){},clear(){},getRenderTarget:()=>active,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
    setRenderTarget(t){active=t;},
    render(object){
      if (!targets.has(active)) {
        targets.add(active);
        active.addEventListener('dispose',event=>disposed.add(event.target));
      }
      if (object.isScene) {
        assert.ok(object.overrideMaterial);
        draws++;
      }
    },
  };
  try {
    study = installPoolStudy(data.scene,meshNamed(data.scene,'water'),water,poolWaveField);
    const edit = label => study.controls.find(control=>control.label===label);
    const ring = meshNamed(data.scene,'Coral ring'), toy = meshNamed(data.scene,'Diving submarine');
    const {waterY,depth} = data.scene.userData.waterShowcase;
    study.prepare(renderer,0);
    study.prepare(renderer,.5);
    assert.equal(draws,2);
    edit('Coral ring size').set(1.32);
    edit('Toy submarine').set(0);
    study.prepare(renderer,.5);
    assert.equal(draws,4);
    assert.equal(toy.visible,false);
    assert.equal(ring.scale.x,1.32);
    edit('Coral diving ring').set(0);
    edit('Toy submarine').set(1);
    edit('Submarine size').set(edit('Submarine size').max);
    study.prepare(renderer,.5);
    assert.equal(ring.visible,false);
    assert.equal(toy.visible,true);
    toy.updateWorldMatrix(true,false);
    const bounds = new T.Box3().setFromObject(toy);
    assert.ok(bounds.max.y < waterY && Math.abs(bounds.min.y-(waterY-depth)) < 1e-5);
    edit('Coral diving ring').set(1);
    study.prepare(renderer,1);
    assert.equal(ring.scale.x,1.32);
    assert.equal(draws,8);
    edit('Sun azimuth').set(-30);
    study.prepare(renderer,2);
    assert.equal(draws,9);
    assert.equal(toy.parent.overrideMaterial,null);
  } finally {
    study?.dispose(); showcase.dispose(); water.dispose(); data.dispose();
    if (previous === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = previous;
  }
  assert.equal(targets.size,3);
  assert.equal(disposed.size,targets.size);
});

function sourceGround(data) {
  const index = data.manifest.nodes.findIndex(node => node.name === 'ground' && !node.mesh && node.parent < 0);
  assert.ok(index >= 0);
  return data.nodes[index];
}

function resources(scene) {
  const found = new Set();
  scene.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    found.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      found.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) found.add(value);
    }
  });
  return found;
}

function snapshot(mesh) {
  mesh.updateWorldMatrix(true, false);
  return {
    mesh, parent: mesh.parent, geometry: mesh.geometry, material: mesh.material,
    position: mesh.position.clone(), quaternion: mesh.quaternion.clone(), scale: mesh.scale.clone(),
    world: mesh.matrixWorld.clone(),
    positions: Array.from(mesh.geometry.attributes.position.array),
    uv: Array.from(mesh.geometry.attributes.uv.array),
  };
}

function samePlacement(before) {
  const { mesh } = before;
  mesh.updateWorldMatrix(true, false);
  assert.equal(mesh.parent, before.parent);
  assert.ok(mesh.position.equals(before.position));
  assert.ok(mesh.quaternion.equals(before.quaternion));
  assert.ok(mesh.scale.equals(before.scale));
  assert.ok(mesh.matrixWorld.equals(before.world));
}

for (const [name, id] of pools) {
  test('water showcase: ' + name + ' has closed corners, sides and bottom instead of an exposed ramp', async () => {
    const data = await loadPool(id);
    let showcase;
    try {
      const water = meshNamed(data.scene, 'water'), waterBox = new T.Box3().setFromObject(water);
      const ground = sourceGround(data);
      const originalMeshes = new Set();
      ground.traverse(object => { if (object instanceof T.Mesh) originalMeshes.add(object); });
      showcase = createWaterShowcase(data);
      assert.ok(showcase);
      assert.equal(ground.visible, false);
      data.scene.traverseVisible(object => assert.ok(!originalMeshes.has(object), 'old floor/ramp must not remain visible'));
      const body = [];
      data.scene.traverseVisible(object => {
        if (object instanceof T.Mesh && object.userData.waterPoolOccluder) body.push(object);
      });
      assert.ok(body.length > 0, 'new body must participate in water picking occlusion');
      const bounds = new T.Box3();
      for (const mesh of body) bounds.expandByObject(mesh);
      const center = waterBox.getCenter(new T.Vector3()), ray = new T.Raycaster();
      const hit = (position, direction) => {
        ray.set(position, direction);
        return ray.intersectObjects(body, false)[0];
      };
      assert.ok(bounds.min.y < showcase.waterY);
      assert.ok(showcase.waterY - bounds.min.y < 2.5, 'the old ramp extended over four units below the water');
      for (const x of [(bounds.min.x + waterBox.min.x) / 2, (bounds.max.x + waterBox.max.x) / 2])
        for (const z of [(bounds.min.z + waterBox.min.z) / 2, (bounds.max.z + waterBox.max.z) / 2]) {
          const corner = hit(new T.Vector3(x, showcase.waterY + 3, z), new T.Vector3(0, -1, 0));
          assert.ok(corner && corner.point.y > showcase.waterY, 'every outer corner needs continuous coping');
        }
      const opening = hit(new T.Vector3(center.x, showcase.waterY + 3, center.z), new T.Vector3(0, -1, 0));
      assert.ok(opening && opening.point.y < showcase.waterY - .3, 'coping must leave a real open basin');
      for (const x of [waterBox.min.x + .05, center.x, waterBox.max.x - .05])
        for (const z of [waterBox.min.z + .05, center.z, waterBox.max.z - .05]) {
          const underside = hit(new T.Vector3(x, bounds.min.y - 1, z), new T.Vector3(0, 1, 0));
          assert.ok(underside && underside.point.y < opening.point.y, 'the floor needs a closed solid underside');
        }
      // Sweep both pairs of sides from below the liner to the waterline. This catches
      // low-view cracks at the foundation join and the old missing corner quadrants.
      for (const axis of ['x', 'z']) {
        const along = axis === 'x' ? 'z' : 'x';
        for (const side of [-1, 1]) for (let row = 0; row <= 12; row++) for (const t of [0, .25, .5, .75, 1]) {
          const point = center.clone();
          point[axis] = side < 0 ? bounds.min[axis] - 1 : bounds.max[axis] + 1;
          point[along] = T.MathUtils.lerp(waterBox.min[along] - .2, waterBox.max[along] + .2, t);
          point.y = T.MathUtils.lerp(bounds.min.y + .05, showcase.waterY - .01, row / 12);
          const direction = new T.Vector3(); direction[axis] = -side;
          assert.ok(hit(point, direction), 'open side at ' + point.toArray());
        }
      }
    } finally { showcase?.dispose(); data.dispose(); }
  });

  test('water showcase: ' + name + ' preserves water coordinates and restores shared resources exactly once', async () => {
    const data = await loadPool(id);
    let showcase;
    try {
      const water = snapshot(meshNamed(data.scene, 'water'));
      const props = ['Sphere', 'Cube'].map(name => snapshot(meshNamed(data.scene, name)));
      const ground = sourceGround(data), originalVisible = name.endsWith('2') ? false : ground.visible;
      ground.visible = originalVisible;
      if (name.endsWith('2')) data.scene.userData.waterShowcase = null;
      const hadMetadata = Object.hasOwn(data.scene.userData, 'waterShowcase');
      const originalMetadata = data.scene.userData.waterShowcase;
      const before = resources(data.scene);
      showcase = createWaterShowcase(data);
      assert.ok(showcase);
      assert.equal(water.mesh.geometry, water.geometry);
      assert.deepEqual(Array.from(water.mesh.geometry.attributes.position.array), water.positions);
      assert.deepEqual(Array.from(water.mesh.geometry.attributes.uv.array), water.uv);
      samePlacement(water);
      for (const prop of props) samePlacement(prop);
      assert.equal(createWaterShowcase(data), undefined, 'mounting twice must not lose the first owner');
      const after = resources(data.scene), created = [...after].filter(resource => !before.has(resource));
      assert.ok(created.some(resource => resource.isBufferGeometry));
      assert.ok(created.some(resource => resource.isMaterial));
      assert.ok(created.some(resource => resource.isTexture));
      const disposed = new Map();
      for (const resource of new Set([...before, ...created])) {
        disposed.set(resource, 0);
        resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1));
      }
      showcase.dispose();
      showcase.dispose();
      assert.equal(ground.visible, originalVisible);
      assert.equal(Object.hasOwn(data.scene.userData, 'waterShowcase'), hadMetadata);
      assert.equal(data.scene.userData.waterShowcase, originalMetadata);
      for (const item of [water, ...props]) {
        assert.equal(item.mesh.geometry, item.geometry);
        assert.equal(item.mesh.material, item.material);
        samePlacement(item);
      }
      for (const resource of created) assert.equal(disposed.get(resource), 1, 'showcase resource must be released once');
      for (const resource of before) assert.equal(disposed.get(resource), 0, 'shared imported resource must remain owned by the loader');
      assert.deepEqual(resources(data.scene), before, 'no showcase resources may remain attached after disposal');
    } finally { showcase?.dispose(); data.dispose(); }
  });
}

test('water showcase: another imported scene is left untouched', async () => {
  const data = await loadPool(pools[0][1]);
  try {
    const children = [...data.scene.children], before = resources(data.scene), ground = sourceGround(data);
    const visible = ground.visible, water = snapshot(meshNamed(data.scene, 'water'));
    assert.equal(createWaterShowcase({ ...data, manifest: { ...data.manifest, name: 'CartoonWater' } }), undefined);
    assert.deepEqual(data.scene.children, children);
    assert.deepEqual(resources(data.scene), before);
    assert.equal(ground.visible, visible);
    assert.equal(Object.hasOwn(data.scene.userData, 'waterShowcase'), false);
    samePlacement(water);
  } finally { data.dispose(); }
});


for (const [name, id] of pools) {
  test('water showcase framing: ' + name + ' centers the full basin across wide and portrait viewports', async t => {
    const data = await loadPool(id);
    let showcase;
    try {
      showcase = createWaterShowcase(data);
      const item = { kind: 'scene', group: 'Water', name, id, path: data.manifest.source };
      const results = [];
      for (const aspect of [.5, 9 / 16, 390 / 620, 1, 4 / 3, 16 / 9, 1354 / 720, 21 / 9, 3]) {
        const frame = studyFrame(data.scene, item, data.camera, aspect);
        const screen = new T.Box2(), point = new T.Vector3(), xy = new T.Vector2();
        for (const object of frame.objects) {
          const positions = object.geometry.getAttribute('position');
          for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld).project(frame.camera);
            assert.ok([...point.toArray()].every(Number.isFinite));
            assert.ok(point.z >= -1 && point.z <= 1, 'basin vertex must remain inside depth clipping planes');
            screen.expandByPoint(xy.set(point.x, point.y));
          }
        }
        const size = screen.getSize(new T.Vector2()).multiplyScalar(.5);
        const center = screen.getCenter(new T.Vector2());
        assert.ok(Math.abs(center.x) < .015 && Math.abs(center.y) < .015, 'projected basin should be centered: ' + center.toArray());
        assert.ok(size.x <= .901 && size.y <= .821, 'framing must leave safe margins: ' + size.toArray());
        assert.ok(Math.max(size.x / .9, size.y / .82) > .98, 'one viewport dimension should be filled instead of leaving excessive blank space');
        if (aspect >= 16 / 9) assert.ok(size.y >= .80 && size.y <= .84, 'wide view should devote about 82% of height to the pool');
        if (aspect <= 1) assert.ok(size.x >= .88, 'portrait view should fit by width without cropping');
        assert.equal(frame.camera.layers.mask, data.camera.layers.mask | 1);
        const look = frame.camera.getWorldDirection(new T.Vector3());
        const orbitLook = frame.target.clone().sub(frame.camera.position).normalize();
        assert.ok(look.dot(orbitLook) > 1 - 1e-12, 'returned orbit target must match the camera view to prevent first-frame snapping');
        assert.ok(Math.abs(frame.camera.position.distanceTo(frame.target) - frame.distance) < 1e-8);
        results.push({ aspect: +aspect.toFixed(3), width: +size.x.toFixed(3), height: +size.y.toFixed(3), center: center.toArray().map(v => +v.toFixed(4)) });
      }
      t.diagnostic(JSON.stringify(results));
    } finally { showcase?.dispose(); data.dispose(); }
  });
}
