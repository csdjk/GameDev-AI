import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import test, { after } from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { topologyObject } from "../../website/unity/shaders-topology.ts";

const vite = await createServer({
  root: "website", configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
after(() => vite.close());
const { createPreviewModelFromAsset } = await vite.ssrLoadModule("/catalog/preview-model.ts");
const { writePreviewAnimationSnapshot, restorePreviewAnimationSnapshot } = await vite.ssrLoadModule("/catalog/preview-animation-state.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
async function loadAsset() {
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
}
const asset = await loadAsset();
const controller = options => createPreviewModelFromAsset(asset.scene, asset.animations, options);
const reference = await loadAsset();
const referenceMixer = new T.AnimationMixer(reference.scene);
let referenceMesh;
reference.scene.traverse(node => { if (node.isSkinnedMesh) referenceMesh = node; });
assert(referenceMesh, "the shipped preview must contain an actual skinned character");

function referencePose(name, time) {
  referenceMixer.stopAllAction();
  const clip = T.AnimationClip.findByName(reference.animations, name);
  assert(clip, "the shipped model has " + name);
  referenceMixer.clipAction(clip).reset().setLoop(T.LoopRepeat, Infinity).play();
  referenceMixer.setTime(time);
  reference.scene.updateMatrixWorld(true);
  referenceMesh.skeleton.update();
  const values = new Float64Array(referenceMesh.geometry.attributes.position.count * 3);
  const point = new T.Vector3();
  for (let i = 0; i < values.length / 3; i++) {
    referenceMesh.getVertexPosition(i, point).applyMatrix4(referenceMesh.matrixWorld);
    point.toArray(values, i * 3);
  }
  return values;
}
function attributeSnapshot(geometry) {
  return Object.fromEntries(Object.entries(geometry.attributes).map(([key, attr]) =>
    [key, { attribute: attr, array: attr.array, values: attr.array.slice(), version: attr.version }]));
}
function finiteSurface(geometry) {
  const p = geometry.getAttribute("position"), count = p.count;
  for (const name of ["position", "normal", "tangent", "uv", "color"]) {
    const attribute = geometry.getAttribute(name);
    assert(attribute && attribute.count === count, name + " must match current vertex count");
    assert(attribute.array.every(Number.isFinite), name + " must remain finite");
  }
  assert(geometry.index && geometry.index.count > 0 && geometry.index.count % 3 === 0);
  const used = new Set();
  for (const index of geometry.index.array) {
    assert(Number.isInteger(index) && index >= 0 && index < count, "index must address the current model");
    used.add(index);
  }
  const normal = geometry.getAttribute("normal"), tangent = geometry.getAttribute("tangent");
  for (const index of used) {
    for (const [name, attribute] of [["normal", normal], ["tangent", tangent]]) {
      const length = Math.hypot(attribute.getX(index), attribute.getY(index), attribute.getZ(index));
      assert(Math.abs(length - 1) < 3e-5,
        "referenced " + name + " at vertex " + index + " must have unit length (got " + length + ")");
    }
    assert(Math.abs(Math.abs(tangent.getW(index)) - 1) < 1e-6, "tangent handedness must be +/-1");
    const alignment = normal.getX(index) * tangent.getX(index) +
      normal.getY(index) * tangent.getY(index) + normal.getZ(index) * tangent.getZ(index);
    assert(Math.abs(alignment) < 3e-5, "normal and tangent remain orthogonal for normal-mapped materials");
  }
  assert(geometry.boundingBox && geometry.boundingSphere && Number.isFinite(geometry.boundingSphere.radius));
}
function uniformTransform(source, target) {
  // Fit the public output to independently skinned source positions. This does
  // not repeat the controller's envelope calculation or assume a particular pivot.
  const centerA = [0, 0, 0], centerB = [0, 0, 0], count = source.length / 3;
  for (let i = 0; i < source.length; i++) {
    centerA[i % 3] += source[i] / count; centerB[i % 3] += target[i] / count;
  }
  let numerator = 0, denominator = 0;
  for (let i = 0; i < source.length; i++) {
    const a = source[i] - centerA[i % 3], b = target[i] - centerB[i % 3];
    numerator += a * b; denominator += a * a;
  }
  const scale = numerator / denominator;
  return { scale, translation: centerB.map((v, axis) => v - centerA[axis] * scale) };
}
function normalizedError(source, target, transform) {
  let error = 0;
  for (let i = 0; i < source.length; i++)
    error = Math.max(error, Math.abs(source[i] * transform.scale + transform.translation[i % 3] - target[i]));
  return error;
}
function digest(array) {
  return createHash("sha256").update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest("hex");
}

test("Quinn default and every selected action preserve the shipped character's actual skeletal deformation", t => {
  const view = controller();
  try {
    assert.equal(view.model, "quinn");
    assert.equal(view.animated, true);
    assert.equal(view.state.model, "Quinn");
    assert.equal(view.state.animation, "Idle");
    assert.equal(view.controls[0].value, 3, "Idle is the default without reordering existing action IDs");
    const geometry = view.geometry, opening = geometry.attributes.position.array.slice();
    const transform = uniformTransform(referencePose("Idle", 0), opening);
    assert(transform.scale > 0 && transform.scale < 2);
    assert(normalizedError(referencePose("Idle", 0), opening, transform) < 3e-6);
    const names = ["Running", "Walking", "Dance", "Idle"];
    let maximumError = 0;
    for (let action = 0; action < names.length; action++) {
      view.controls[0].set(action);
      view.reset(); view.update(0);
      const initial = geometry.attributes.position.array.slice();
      const attributes = attributeSnapshot(geometry);
      for (const time of [.173, .431, .793]) {
        assert.equal(view.update(time), true);
        assert.equal(view.geometry, geometry, "animation must not replace the geometry");
        for (const name of ["position", "normal", "tangent"])
          assert.equal(geometry.attributes[name].array, attributes[name].array, "animation reuses " + name);
        maximumError = Math.max(maximumError, normalizedError(
          referencePose(names[action], view.state.phase), geometry.attributes.position.array, transform));
        finiteSurface(geometry);
      }
      const movement = initial.reduce((max, value, index) =>
        Math.max(max, Math.abs(value - geometry.attributes.position.array[index])), 0);
      assert(movement > .001, names[action] + " changes the character's actual vertices");
      assert.equal(geometry.index.count, referenceMesh.geometry.index.count);
      assert.deepEqual(geometry.attributes.uv.array, referenceMesh.geometry.attributes.uv.array, "animation retains imported UVs");
    }
    assert(maximumError < 3e-6, "controller deformation must agree with independent GLTF animation");
    t.diagnostic("Maximum normalized position error: " + maximumError);
  } finally { view.dispose(); }
});

test("Idle loops by default and every explicit action survives a share/reload snapshot", () => {
  const view = controller();
  try {
    const duration = T.AnimationClip.findByName(asset.animations, "Idle").duration;
    view.update(.21);
    const idlePose = view.geometry.attributes.position.array.slice();
    view.update(duration * 2 + .21);
    assert.equal(view.state.animation, "Idle");
    assert(Math.abs(view.state.phase - .21) < 1e-10);
    assert(maximumDifference(idlePose, view.geometry.attributes.position.array) < 3e-6,
      "the default action repeats its real Idle pose instead of stopping at the clip end");

    for (const [index, name] of ["Running", "Walking", "Dance", "Idle"].entries()) {
      view.controls[0].set(index);
      view.controls[1].set(1.35);
      view.reset(); view.update(.27);
      const before = view.geometry.attributes.position.array.slice();
      const query = new URLSearchParams("lang=ja&studio.model=quinn&preview.animation=99&preview.phase=99");
      writePreviewAnimationSnapshot(query, view);
      assert.equal(query.get("lang"), "ja");
      assert.equal(query.get("studio.model"), "quinn");
      assert.equal(query.get("preview.animation"), index === 3 ? null : String(index),
        "only Idle is omitted; explicit Running=0 must survive");
      assert.equal(query.get("preview.speed"), "1.35");
      const restored = controller({
        animation: query.has("preview.animation") ? Number(query.get("preview.animation")) : undefined,
      });
      try {
        restored.controls[1].set(Number(query.get("preview.speed")));
        restorePreviewAnimationSnapshot(query, restored, .27);
        assert.equal(restored.state.animation, name);
        assert.equal(restored.controls[0].value, index);
        assert(Math.abs(restored.state.phase - view.state.phase) < 1e-10);
        assert(maximumDifference(before, restored.geometry.attributes.position.array) < 3e-6);
        restored.reset();
        assert.equal(restored.state.animation, name, "playback reset keeps the selected action");
      } finally { restored.dispose(); }
    }
  } finally { view.dispose(); }
});

function maximumDifference(a, b) {
  return a.reduce((largest, value, index) => Math.max(largest, Math.abs(value - b[index])), 0);
}

test("all five models can round-trip through one geometry and existing point, line and face passes", () => {
  const view = controller();
  const material = new T.ShaderMaterial({ uniforms: { tint: { value: new T.Color("#c87cdb") }, power: { value: .31 } } });
  const geometry = view.geometry;
  const mesh = new T.Mesh(geometry, material);
  const passes = ["GeometryShader1", "GeometryShader2", "GeometryShader3"].map(kind => topologyObject(geometry, material, kind));
  const camera = new T.PerspectiveCamera();
  const saved = {
    position: geometry.attributes.position.array.slice(),
    uv: geometry.attributes.uv.array.slice(), index: geometry.index.array.slice(),
    tint: material.uniforms.tint.value, power: material.uniforms.power,
  };
  try {
    for (const model of ["sphere", "cube", "capsule", "plane", "quinn", "cube", "plane", "sphere", "quinn"]) {
      view.setModel(model);
      for (const pass of passes) pass.update?.(camera);
      assert.equal(view.geometry, geometry);
      assert.equal(mesh.geometry, geometry, "existing material mesh stays attached to the shared surface");
      assert.equal(mesh.material, material);
      assert.equal(material.uniforms.tint.value, saved.tint);
      assert.equal(material.uniforms.power, saved.power);
      assert.equal(material.uniforms.power.value, .31);
      assert.equal(view.model, model);
      assert.equal(view.animated, model === "quinn");
      for (const key of ["position", "normal", "tangent"]) {
        assert.equal(geometry.getAttribute(key).usage, view.animated ? T.DynamicDrawUsage : T.StaticDrawUsage,
          model + " " + key + " upload schedule");
      }
      finiteSurface(geometry);
      const positions = geometry.attributes.position;
      assert.equal(passes[0].node.geometry, geometry);
      const lines = passes[1].node.geometry;
      assert.equal(lines.attributes.position, positions, "line vertices follow a replaced source attribute");
      const expectedEdges = new Set();
      for (let i = 0; i < geometry.index.count; i += 3) {
        const a = geometry.index.getX(i), b = geometry.index.getX(i + 1), c = geometry.index.getX(i + 2);
        for (const [u, v] of [[a, b], [b, c], [c, a]])
          if (u !== v) expectedEdges.add(Math.min(u, v) + ":" + Math.max(u, v));
      }
      const actualEdges = new Set();
      for (let i = 0; i < lines.index.count; i += 2) {
        const u = lines.index.getX(i), v = lines.index.getX(i + 1);
        assert(u < positions.count && v < positions.count, "line indices do not retain a previous model");
        actualEdges.add(Math.min(u, v) + ":" + Math.max(u, v));
      }
      assert.deepEqual(actualEdges, expectedEdges, "all current triangle edges are represented");
      const faces = passes[2].node.geometry.attributes.position;
      assert.equal(faces.count, geometry.index.count, "expanded faces resize for the current model");
      for (const corner of [0, 3, 27, faces.count - 1]) {
        const sourceIndex = geometry.index.getX(corner);
        assert.deepEqual([faces.getX(corner), faces.getY(corner), faces.getZ(corner)],
          [positions.getX(sourceIndex), positions.getY(sourceIndex), positions.getZ(sourceIndex)]);
      }
      if (model === "quinn") {
        assert.deepEqual(positions.array, saved.position);
        assert.deepEqual(geometry.attributes.uv.array, saved.uv);
        assert.deepEqual(geometry.index.array, saved.index);
      }
    }
  } finally {
    for (const pass of passes) pass.dispose?.();
    view.dispose(); material.dispose();
  }
});

test("paused time avoids buffer rewrites, reset is deterministic and switching models preserves animation settings", () => {
  const view = controller({ animation: 2 });
  try {
    view.controls[1].set(1.35);
    view.update(.4);
    const attributes = attributeSnapshot(view.geometry), phase = view.state.phase;
    for (let i = 0; i < 5; i++) assert.equal(view.update(.4), false);
    for (const name of ["position", "normal", "tangent"]) {
      assert.equal(view.geometry.attributes[name], attributes[name].attribute);
      assert.equal(view.geometry.attributes[name].version, attributes[name].version);
      assert.deepEqual(view.geometry.attributes[name].array, attributes[name].values);
    }
    view.setModel("sphere");
    const primitive = attributeSnapshot(view.geometry);
    assert.equal(view.update(5), false);
    assert.equal(view.update(20), false);
    assert.equal(view.state.phase, phase, "primitive views freeze the character phase");
    assert.equal(view.geometry.attributes.position.version, primitive.position.version);
    view.setModel("quinn");
    assert.equal(view.controls[0].value, 2); assert.equal(view.controls[1].value, 1.35);
    assert.equal(view.state.animation, "Dance");
    assert.equal(view.state.phase, phase);
    assert.deepEqual(view.geometry.attributes.position.array, attributes.position.values);
    view.update(20);
    assert.equal(view.state.phase, phase, "returning from a primitive does not jump forward by its idle duration");
    view.update(20.2);
    assert(Math.abs(view.state.phase - (phase + .2 * 1.35)) < 1e-10);
    view.reset();
    const resetPose = view.geometry.attributes.position.array.slice();
    view.update(0); view.update(.7); view.reset();
    assert.deepEqual(view.geometry.attributes.position.array, resetPose);
    assert.equal(view.state.phase, 0);
    assert.equal(view.controls[0].value, 2); assert.equal(view.controls[1].value, 1.35);
  } finally { view.dispose(); }
});

test("independent controllers and their disposal leave the cached GLTF geometry, materials and rig intact", () => {
  const sourceMeshes = [];
  asset.scene.traverse(node => { if (node.isMesh) sourceMeshes.push(node); });
  const sourceGeometry = sourceMeshes[0].geometry, sourceMaterial = sourceMeshes[0].material;
  const sourcePosition = digest(sourceGeometry.attributes.position.array);
  const sourceIndex = digest(sourceGeometry.index.array);
  const sourceRig = [];
  asset.scene.traverse(node => sourceRig.push([node, node.position.clone(), node.quaternion.clone(), node.scale.clone()]));
  let geometryDisposals = 0, materialDisposals = 0;
  const onGeometry = () => geometryDisposals++, onMaterial = () => materialDisposals++;
  sourceGeometry.addEventListener("dispose", onGeometry);
  sourceMaterial.addEventListener("dispose", onMaterial);
  const a = controller(), b = controller({ animation: 3 });
  try {
    const bPose = b.geometry.attributes.position.array.slice();
    a.update(.6); a.setModel("plane");
    assert.deepEqual(b.geometry.attributes.position.array, bPose, "one preview cannot mutate another's live buffer");
    a.dispose(); a.dispose();
    b.update(.9);
    finiteSurface(b.geometry);
    assert.equal(geometryDisposals, 0); assert.equal(materialDisposals, 0);
    assert.equal(digest(sourceGeometry.attributes.position.array), sourcePosition);
    assert.equal(digest(sourceGeometry.index.array), sourceIndex);
    for (const [node, p, q, s] of sourceRig) {
      assert(node.position.equals(p)); assert(node.quaternion.equals(q)); assert(node.scale.equals(s));
    }
    const c = controller();
    try { c.update(.35); finiteSurface(c.geometry); }
    finally { c.dispose(); }
    assert.equal(geometryDisposals, 0); assert.equal(materialDisposals, 0);
  } finally {
    a.dispose(); b.dispose();
    sourceGeometry.removeEventListener("dispose", onGeometry);
    sourceMaterial.removeEventListener("dispose", onMaterial);
  }
});

test("new builtin models have valid shading attributes and deterministic geometry", async () => {
  const { createPreviewPrimitive } = await vite.ssrLoadModule("/catalog/preview-model.ts");
  for (const id of ["cylinder", "cloth", "gem"]) {
    const a = createPreviewPrimitive(id), b = createPreviewPrimitive(id);
    finiteSurface(a);
    assert.equal(digest(a.attributes.position.array), digest(b.attributes.position.array));
    if (id === "cloth") {
      const size = a.boundingBox.getSize(new T.Vector3());
      // The imported swatch is low and broad. Preserve its proportions and topology.
      assert(Math.abs(size.x - 2.4) < 1e-4);
      assert(Math.abs(size.y / size.x - .27547) < .0001);
      assert(Math.abs(size.z / size.x - .92826) < .0001);
      assert.equal(a.attributes.position.count, 6561);
      assert.equal(a.index.count, 12800 * 3);
      const folds = a.getAttribute("foldOcclusion");
      assert.equal(folds.count, a.attributes.position.count);
      assert(folds.normalized && folds.array.some(value => value > 0));
      assert(a.attributes.uv.array.some(value => value < 0), "retain the original UV overscan");
      assert(Math.abs(a.boundingBox.min.y) < 1e-6);
      // A face folded over in UV space mirrors the fabric direction even
      // when the lighting and surface normals still look plausible.
      const uv = a.attributes.uv;
      const indices = a.index.array;
      for (let t = 0; t < indices.length; t += 3) {
        const i = indices[t], j = indices[t+1], k = indices[t+2];
        const area = (uv.getX(j)-uv.getX(i))*(uv.getY(k)-uv.getY(i))
          - (uv.getY(j)-uv.getY(i))*(uv.getX(k)-uv.getX(i));
        assert(area > 0, "the weave must stay continuous through every fold");
      }
    }
    a.dispose(); b.dispose();
  }
});

test("the brilliant surface closes exactly on the planes used for internal rays", async () => {
  const { brilliantCut, brilliantPlanes } = await import("../../website/catalog/brilliant-cut.ts");
  const geometry = brilliantCut();
  const positions = geometry.getAttribute("position"), normals = geometry.getAttribute("normal");
  const edgeCount = new Map(), hit = new Set();
  const point = new T.Vector3(), normal = new T.Vector3();
  for (let i = 0; i < positions.count; i += 3) {
    const ids = [];
    normal.fromBufferAttribute(normals, i);
    for (let j = 0; j < 3; j++) {
      point.fromBufferAttribute(positions, i+j);
      ids.push(point.toArray().map(v => Math.round(1e5*v)).join(","));
      let aligned = false;
      for (const plane of brilliantPlanes) {
        const gap = plane.w - (plane.x*point.x + plane.y*point.y + plane.z*point.z);
        assert(gap > -1e-5, "facet vertices must stay inside the convex hull");
        if (gap < 1e-5 && normal.dot(plane) > .99999) { aligned = true; hit.add(plane); }
      }
      assert(aligned, "each vertex must match its outward ray plane");
    }
    for (let j=0; j<3; j++) {
      const key = [ids[j], ids[(j+1)%3]].sort().join("/");
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
    }
  }
  assert.equal(hit.size, brilliantPlanes.length);
  for (const uses of edgeCount.values()) assert.equal(uses, 2, "no holes or overlapping facets");
  geometry.dispose();
});

test("custom model retains transformed geometry, UVs and shading through binary replay", async () => {
  const { flattenLocalModel, encodeLocalGeometry, decodeLocalGeometry } =
    await vite.ssrLoadModule("/catalog/local-preview-model.ts");
  const source = new T.Group();
  const mesh = new T.Mesh(new T.BoxGeometry(2,3,4));
  mesh.position.set(4,8,-6);
  mesh.scale.set(-1,2,1);
  mesh.rotation.y = .3;
  source.add(mesh);
  const g = flattenLocalModel(source);
  finiteSurface(g);
  const size = g.boundingBox.getSize(new T.Vector3());
  assert(Math.abs(Math.max(size.x,size.y,size.z)-2.4)<1e-6);
  assert(Math.abs(g.boundingBox.min.y)<1e-6);
  const blob = await encodeLocalGeometry(g);
  const restored = decodeLocalGeometry(await blob.arrayBuffer());
  finiteSurface(restored);
  for (const key of Object.keys(g.attributes))
    assert.equal(digest(restored.attributes[key].array), digest(g.attributes[key].array));
  assert.deepEqual(restored.index.array, g.index.array);
  assert.throws(() => decodeLocalGeometry(new ArrayBuffer(5)));
  const view = controller({model:"cloth"});
  try {
    assert.equal(view.model,"cloth");
    await view.restoreLocalModel(blob);
    assert.equal(view.model,"custom");
    assert(view.localModelFile);
    finiteSurface(view.geometry);
    view.setModel("sphere");
    assert.equal(view.localModelFile, undefined);
    view.setModel("custom");
    assert.equal(digest(view.geometry.attributes.position.array),digest(g.attributes.position.array));
  } finally { view.dispose(); }
  g.dispose(); restored.dispose(); mesh.geometry.dispose(); mesh.material.dispose();
});
