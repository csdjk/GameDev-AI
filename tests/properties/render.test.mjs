import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after } from 'node:test';
import * as T from 'three';
import { createServer } from 'vite';
import { property } from './property.mjs';

// Exercise the same transformed TS, imported assets and Three.js classes as the gallery.
const vite = await createServer({
  root: 'website', configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
const { installSphereMask } = await vite.ssrLoadModule('/unity/behaviors/sphere-mask.ts');
const { installWaterContact } = await vite.ssrLoadModule('/unity/behaviors/water-contact.ts');
const { studyFrame } = await vite.ssrLoadModule('/unity/study-stage.ts');
const { filmSampleManifest } = await vite.ssrLoadModule('/unity/program-stage.ts');
const { loadUnityScene } = await vite.ssrLoadModule('/unity-assets/loader.ts');
const { prepareUnityTargets, bindUnityParticles } = await vite.ssrLoadModule('/unity-assets/particles.ts');
const { bindUnityAnimations } = await vite.ssrLoadModule('/unity-assets/animation.ts');

const filmArchive = JSON.parse(await readFile(new URL('../../website/public/unity-assets/scenes/993603193e1b82546a06bd4959d4ad6d.json', import.meta.url)));
const filmNodes = filmArchive.nodes.filter(n => n.meshSource.endsWith('/jacket.fbx') && n.active && n.enabled);
const filmIds = filmNodes.map(n => filmArchive.materials.find(m => n.materials.includes(m.id)).shaderGuid);
assert.equal(new Set(filmIds).size, 6);

after(() => vite.close());

function almost(actual, expected, epsilon = 1e-5) {
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} should equal ${expected}`);
}

function pointer(target, type, x, y, shiftKey = false) {
  target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
    pointerId: 1, button: 0, isPrimary: true, clientX: x, clientY: y, shiftKey,
  }));
}

property('sphere-mask [8675ded] selected surface, shader and bound share the same world point', rng => ({
  x: rng.int(-150, 150) / 100, y: rng.int(-150, 150) / 100, z: rng.int(-40, 40) / 10,
  parentX: rng.int(-18, 18), rotation: rng.int(-180, 180) / 180 * Math.PI,
  parentScale: rng.int(1, 20) / 4, width: rng.int(160, 1024), height: rng.int(160, 1024),
  shift: rng.bool(),
}), ({ x, y, z, parentX, rotation, parentScale, width, height, shift }) => {
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-2, 2, 2, -2, .1, 100);
  camera.position.z = z + 5;
  camera.updateMatrixWorld();
  const original = new Float32Array([0, 0, 0, 1]), slot = { value: original };
  const material = new T.ShaderMaterial({ uniforms: { _MaskCenter: slot } });
  material.userData.unity = { shaderPath: 'Assets/Scenes/Mask/SphereMask/SphereMask.shader' };
  const surface = new T.Mesh(new T.PlaneGeometry(4, 4), material);
  surface.position.z = z;
  // The outline is a sibling under an independently transformed parent in the source scene.
  const parent = new T.Group(), bound = new T.Object3D();
  parent.position.set(parentX, -1, 2);
  parent.rotation.y = rotation;
  parent.scale.setScalar(parentScale);
  bound.name = 'SphereBound';
  bound.position.set(.5, .3, .2);
  const rest = bound.position.clone();
  parent.add(bound);
  scene.add(surface, parent);
  scene.updateMatrixWorld(true);
  const element = new EventTarget();
  element.getBoundingClientRect = () => ({ left: 17, bottom: 31 + height, width, height });
  const previousWindow = globalThis.window;
  globalThis.window = new EventTarget();
  let behavior;
  try {
    behavior = installSphereMask({ scene, camera, element });
    const clientX = 17 + (x + 2) / 4 * width, clientY = 31 + (2 - y) / 4 * height;
    pointer(element, 'pointerdown', clientX, clientY, shift);
    pointer(shift ? element : window, 'pointerup', clientX, clientY, shift);
    const values = slot.value.toArray?.() ?? Array.from(slot.value);
    assert.equal(values.length, 3, 'compiled _MaskCenter consumes exactly three floats');
    values.forEach((v, i) => almost(v, [x, y, -z][i]));
    almost(bound.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(x, y, z)), 0);
    behavior.dispose();
    behavior = undefined;
    assert.equal(slot.value, original);
    assert.ok(bound.position.equals(rest));
  } finally {
    behavior?.dispose();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    surface.geometry.dispose();
    material.dispose();
  }
});

property('water-contact [984f5d1] remove the fixed stamp only in the affected pool preview', rng => ({
  original: rng.bool(), gallery: rng.bool(), pool: rng.pick(['Water_InteractionParticle', 'Water_InteractionParticle2']),
  time: rng.int(0, 400) / 100,
}), ({ original, gallery, pool, time }) => {
  const scene = new T.Scene(), element = new EventTarget(), geometry = new T.PlaneGeometry(1, 1);
  const material = new T.RawShaderMaterial({ uniforms: { _NormalTex: { value: null } } });
  const surface = new T.Mesh(geometry, material), quadMaterial = new T.MeshBasicMaterial();
  const quad = new T.Mesh(geometry, quadMaterial);
  surface.name = 'water'; quad.name = 'Quad'; quad.visible = original;
  scene.add(surface, quad);
  const previousWindow = globalThis.window;
  globalThis.window = new EventTarget();
  let behavior;
  try {
    behavior = installWaterContact({ scene, element, sourcePath: 'water.shader', galleryPreview: gallery, manifest: { name: pool } });
    behavior.update(time);
    assert.equal(quad.visible, original && !(gallery && pool === 'Water_InteractionParticle'));
    assert.ok(material.uniforms.contactPoints.value.every(point => point.w === 0));
  } finally {
    behavior?.dispose();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    geometry.dispose(); material.dispose(); quadMaterial.dispose();
  }
  assert.equal(quad.visible, original);
}, { examples: [{ original: true, gallery: true, pool: 'Water_InteractionParticle', time: 1 }] });

property('studio-framing [a4b1ca1] a rotated isolated subject fits the viewport at any tested aspect', rng => ({
  size: Array.from({ length: 3 }, () => rng.int(1, 160) / 10),
  position: Array.from({ length: 3 }, () => rng.int(-45, 45)),
  rotation: rng.int(0, 360) * Math.PI / 180, aspect: rng.int(30, 350) / 100,
}), ({ size, position, rotation, aspect }) => {
  const scene = new T.Scene();
  const mesh = new T.Mesh(new T.BoxGeometry(...size), new T.MeshBasicMaterial());
  mesh.position.fromArray(position);
  mesh.rotation.y = rotation;
  scene.add(mesh);
  const { camera, target } = studyFrame(scene, { kind: 'scene', group: 'Sample', name: 'Model' }, null, aspect);
  almost(target.distanceTo(mesh.position), 0);
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const point = new T.Vector3(x * size[0] / 2, y * size[1] / 2, z * size[2] / 2);
    mesh.localToWorld(point).project(camera);
    for (const n of point.toArray()) assert.ok(Number.isFinite(n) && Math.abs(n) <= 1.00001, point.toArray());
  }
  mesh.geometry.dispose(); mesh.material.dispose();
});

property('film-method [b5166fd] every method keeps its jacket, material and only referenced textures regardless of archive order', rng => ({
  id: rng.pick(filmIds), indices: rng.shuffle(filmArchive.nodes.map((_, i) => i)),
}), ({ id, indices }) => {
  const archive = { ...filmArchive, nodes: indices.map(i => filmArchive.nodes[i]) };
  const out = filmSampleManifest(archive, { id });
  const ownedMaterials = filmArchive.materials.filter(m => m.shaderGuid === id);
  assert.deepEqual(out.materials, ownedMaterials);
  assert.equal(out.nodes.length, 1);
  const expected = filmNodes.find(n => n.materials.some(key => ownedMaterials.some(m => m.id === key)));
  assert.deepEqual(out.nodes[0], { ...expected, parent: -1 });
  assert.equal(out.camera, -1);
  const referenced = new Set(ownedMaterials.flatMap(m => m.textures.map(t => t.id)));
  assert.deepEqual(out.textures, filmArchive.textures.filter(t => referenced.has(t.id)));
}, { examples: filmIds.map(id => ({ id, indices: filmArchive.nodes.map((_, i) => i) })) });

// Tiny U3M1 triangle with nonzero extent on all axes, read through the actual scene loader.
const id = '0'.repeat(32);
const vertices = [[1, 2, 3], [-2, 1, -4], [1, -3, 5]];
function triangle() {
  const data = Buffer.alloc(72);
  data.write('U3M1'); data.writeUInt32LE(3, 4); data.writeUInt32LE(1, 12);
  vertices.flat().forEach((v, i) => data.writeFloatLE(v, 16 + i * 4));
  data.writeUInt32LE(3, 56); [0, 1, 2].forEach((v, i) => data.writeUInt32LE(v, 60 + i * 4));
  return data;
}

property('baked-pose [e7a6d87] authored FBX scale is applied once while a regular sibling retains its local scale', rng => ({
  scale: Array.from({ length: 3 }, () => rng.pick([.01, .25, .5, 1, 2, 10, 100]) * (rng.bool() ? -1 : 1)),
}), async ({ scale }) => {
  const base = { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1],
    active: true, enabled: true, behaviours: [], layer: 0, materials: [], parent: 0, mesh: 'triangle' };
  const nodes = [{ ...base, name: 'parent', mesh: '', parent: -1, scale },
    { ...base, name: 'baked', pose: 'baked-edit-pose' }, { ...base, name: 'regular' }];
  const archive = { version: 1, id, name: 'pose', camera: -1, environment: filmArchive.environment,
    nodes, textures: [], materials: [] };
  const previousDocument = globalThis.document, previousFetch = globalThis.fetch;
  globalThis.document = { baseURI: 'https://test.invalid/' };
  globalThis.fetch = async url => {
    if (url.pathname === '/scenes/' + id + '.json') return Response.json(archive);
    assert.equal(url.pathname, '/meshes/triangle.bin');
    return new Response(triangle());
  };
  let result;
  try {
    result = await loadUnityScene(id, { baseUrl: '/', editModeScripts: new Set() });
    assert.deepEqual(result.warnings, []);
    for (const [index, baked] of [[1, true], [2, false]]) {
      const mesh = result.nodes[index].children[0];
      for (let i = 0; i < vertices.length; ++i) {
        const world = new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrixWorld).toArray();
        world.forEach((v, axis) => almost(v, vertices[i][axis] * (baked ? Math.sign(scale[axis]) : scale[axis]), .0001));
      }
    }
  } finally {
    result?.dispose();
    globalThis.fetch = previousFetch;
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});


property('mirror-feedback [e7a6d87] a camera never samples its current attachment through a visible mirror', rng => ({
  layer: rng.int(0, 31), visible: rng.bool(), enabled: rng.bool(), width: rng.int(1, 256), height: rng.int(1, 256),
}), ({ layer, visible, enabled, width, height }) => {
  const targetId = 'mirror-image';
  const manifest = {
    textures: [{ id: targetId, name: 'Mirror', file: 'mirror', width, height }],
    materials: [{ id: 'reader', textures: [{ id: targetId }] }],
    nodes: [
      { active: true, enabled: true, materials: [], camera: { enabled: true, target: targetId, mask: 1 << (visible ? layer : (layer + 1) % 32) } },
      { active: true, enabled, materials: ['reader'], layer },
    ],
  };
  const maps = new Map(), table = prepareUnityTargets(manifest, maps, new Set());
  const capture = table.get(targetId), read = maps.get(targetId);
  try {
    assert.equal(read.image.width, width);
    assert.equal(read.image.height, height);
    if (visible && enabled) {
      assert.notEqual(read, capture.target.texture, 'read/write feedback in one draw');
      assert.equal(read, capture.previous, 'reader must sample last completed capture');
    } else {
      assert.equal(read, capture.target.texture);
    }
  } finally {
    capture.target.dispose(); capture.previous?.dispose();
  }
});

function clipWithPosition(duration) {
  const bytes = new ArrayBuffer(48), view = new DataView(bytes);
  view.setUint32(0, 0x55334131); // U3A1: two XYZ keys on node 0
  view.setUint32(4, 2, true); view.setFloat32(8, duration, true);
  view.setUint32(12, 1, true); view.setUint32(20, 1, true);
  new Float32Array(bytes, 24).set([0, 0, 0, 10, 0, 0]);
  return bytes;
}

property('one-shot playback [390299c] gallery animation and particle streams replay together after the endpoint hold', rng => ({
  duration: rng.int(1, 5), phase: rng.int(1, 30) / 100, cycle: rng.int(2, 55), speed: rng.pick([.5, 1, 2]),
}), async ({ duration, phase, cycle, speed }) => {
  const clip = { name: 'motion', file: 'clip', tracks: 1, loop: false };
  const frame = triangle();
  // U3P1: a visible first sample and an empty final sample.
  const packet = Buffer.alloc(20 + frame.length);
  packet.write('U3P1'); packet.writeUInt32LE(2, 4); packet.writeUInt32LE(frame.length, 12); frame.copy(packet, 16);
  const source = { active: true, enabled: true, parent: -1, materials: ['particles'], layer: 0,
    animation: { enabled: true, defaultClip: clip.name, speed, clips: [{ clip, nodes: [0] }] },
    particles: { stream: 'stream', duration, frameRate: 1 / duration, settings: { playOnAwake: true, loop: false } } };
  const manifest = { nodes: [source] };
  for (const replay of [false, true]) {
    const scene = new T.Scene(), node = new T.Group(), material = new T.MeshBasicMaterial();
    scene.add(node);
    const warnings = [];
    const animation = await bindUnityAnimations(manifest, [node], scene, async () => clipWithPosition(duration), warnings, replay);
    const particles = await bindUnityParticles(manifest, [node], new Map([['particles', material]]),
      async () => packet.buffer.slice(packet.byteOffset, packet.byteOffset + packet.byteLength), warnings, replay);
    try {
      assert.deepEqual(warnings, []);
      const times = [phase, duration + .35, cycle * (duration + .7) + phase];
      for (const [i, time] of times.entries()) {
        animation.update(time / speed);
        particles.update(time);
        const restarted = i === 0 || (i === 2 && replay);
        almost(node.position.x, restarted ? 10 * phase / duration : 10);
        assert.equal(node.children[0].visible, restarted);
      }
    } finally {
      particles.dispose(); animation.dispose(); material.dispose();
    }
  }
});

property('authored-camera [a4b1ca1] a useful Unity camera preserves a subject’s screen coordinates', rng => ({
  distance: rng.int(3, 16), aspect: rng.int(65, 240) / 100, fov: rng.int(32, 78),
  x: rng.int(-90, 90) / 10, y: rng.int(-40, 40) / 10, offset: rng.int(-25, 25) / 100,
}), ({ distance, aspect, fov, x, y, offset }) => {
  const scene = new T.Scene(), authored = new T.PerspectiveCamera(fov, aspect, .1, 200);
  const halfHeight = distance * Math.tan(T.MathUtils.degToRad(fov / 2));
  const mesh = new T.Mesh(new T.PlaneGeometry(1.3 * halfHeight * aspect, 1.3 * halfHeight), new T.MeshBasicMaterial());
  authored.position.set(x, y, distance);
  mesh.position.set(x + offset * halfHeight, y, 0);
  scene.add(authored, mesh);
  const { camera } = studyFrame(scene, { kind: 'scene', group: 'Lighting', name: 'Plate' }, authored, aspect);
  const positions = mesh.geometry.getAttribute('position');
  for (let i = 0; i < positions.count; ++i) {
    const vertex = mesh.localToWorld(new T.Vector3().fromBufferAttribute(positions, i));
    const before = vertex.clone().project(authored), after = vertex.project(camera);
    almost(after.x, before.x); almost(after.y, before.y);
  }
  mesh.geometry.dispose(); mesh.material.dispose();
});
