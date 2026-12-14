import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { createGeometrySurfacePoints } from "../../website/unity/geometry-surface-points.ts";

const close = (actual, expected, message, tolerance = 2e-5) => {
  assert.equal(actual.length, expected.length, message);
  actual.forEach((value, index) => assert(Math.abs(value - expected[index]) <= tolerance,
    message + ": " + actual + " != " + expected));
};
function triangle() {
  const source = new T.BufferGeometry();
  source.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 2, 0, 0, 0, 3, 0], 3));
  source.setAttribute("normal", new T.Float32BufferAttribute([0, 0, 1, 0, 1, 0, 1, 0, 0], 3));
  source.setIndex([0, 1, 2]);
  return source;
}
function vector(attribute, index) {
  return new T.Vector3().fromBufferAttribute(attribute, index);
}

test("surface samples cover every triangle, honor the budget, favor larger areas and remain deterministic", () => {
  const source = new T.BufferGeometry();
  // Independent triangles with areas 1/2 and 9/2. Their X ranges distinguish
  // triangle membership without exposing the helper's sampling internals.
  source.setAttribute("position", new T.Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    10, 0, 0, 13, 0, 0, 10, 3, 0,
  ], 3));
  const cloud = createGeometrySurfacePoints(source, 202);
  const repeat = createGeometrySurfacePoints(source, 202);
  assert.equal(cloud.geometry.index, null);
  assert.equal(cloud.geometry.getAttribute("uv"), undefined);
  const points = cloud.geometry.getAttribute("position");
  assert.equal(points.count, 202);
  assert.deepEqual(Array.from(points.array), Array.from(repeat.geometry.getAttribute("position").array));
  const membership = [0, 0];
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), part = x < 5 ? 0 : 1;
    membership[part]++;
    const u = part ? (x - 10) / 3 : x, v = part ? y / 3 : y;
    assert(u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6, "sample lies inside its triangle");
    assert.equal(points.getZ(i), 0);
    close(vector(cloud.geometry.getAttribute("normal"), i).toArray(), [0, 0, 1], "missing normals use the face");
  }
  assert(membership.every(count => count > 0));
  assert(membership[1] > membership[0] * 8 && membership[1] < membership[0] * 10,
    "point density follows area, not just the count of split vertices");
  const tiny = createGeometrySurfacePoints(source, 1);
  assert.equal(tiny.geometry.getAttribute("position").count, 2, "at least one sample per triangle");
  cloud.dispose(); repeat.dispose(); tiny.dispose(); source.dispose();
});

test("area sampling gives equally sized patches equal coverage despite different tessellation", () => {
  const source = new T.BufferGeometry();
  const vertices = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  for (let i = 0; i < 128; i++)
    vertices.push(2 + i / 128, 0, 0, 2 + (i + 1) / 128, 0, 0, 2, 1, 0);
  source.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  const cloud = createGeometrySurfacePoints(source, 64, "area");
  const points = cloud.geometry.getAttribute("position");
  assert.equal(points.count, 64);
  const xs = Array.from({length: points.count}, (_, i) => points.getX(i));
  assert.equal(xs.filter(x => x < 2).length, 32);
  source.translate(3, 0, 0);
  cloud.update();
  close(xs.map((_, i) => points.getX(i)), xs.map(x => x + 3), "both patches follow the pose");
  cloud.dispose(); source.dispose();
});

test("fixed samples follow affine transforms and deformation with live interpolated unit normals", () => {
  const source = triangle();
  const cloud = createGeometrySurfacePoints(source, 257);
  const points = cloud.geometry.getAttribute("position"), normals = cloud.geometry.getAttribute("normal");
  const pointArray = points.array, normalArray = normals.array;
  const original = Array.from({ length: points.count }, (_, i) => vector(points, i));
  const barycentric = original.map(point => [1 - point.x / 2 - point.y / 3, point.x / 2, point.y / 3]);
  for (let i = 0; i < normals.count; i++) {
    const [a, b, c] = barycentric[i];
    close(vector(normals, i).toArray(), new T.Vector3(c, b, a).normalize().toArray(), "interpolated normal");
  }
  const before = Array.from(pointArray), beforeNormals = Array.from(normalArray);
  cloud.update();
  assert.deepEqual(Array.from(pointArray), before, "sampling does not jitter on repeated frames");
  assert.deepEqual(Array.from(normalArray), beforeNormals);
  const transform = new T.Matrix4().set(1.7, .25, .1, 3, -.2, .8, .3, -2, .4, -.1, 1.2, 5, 0, 0, 0, 1);
  const transformedPositions = new T.Float32BufferAttribute(Array.from(source.getAttribute("position").array), 3);
  transformedPositions.applyMatrix4(transform);
  source.setAttribute("position", transformedPositions);
  const transformedNormals = new T.Float32BufferAttribute(Array.from(source.getAttribute("normal").array), 3);
  transformedNormals.applyNormalMatrix(new T.Matrix3().getNormalMatrix(transform));
  source.setAttribute("normal", transformedNormals);
  cloud.update();
  assert.equal(cloud.geometry.getAttribute("position"), points);
  assert.equal(cloud.geometry.getAttribute("normal"), normals);
  assert.equal(points.array, pointArray);
  assert.equal(normals.array, normalArray);
  for (let i = 0; i < points.count; i++)
    close(vector(points, i).toArray(), original[i].clone().applyMatrix4(transform).toArray(), "affine motion");
  const posed = Array.from({ length: points.count }, (_, i) => vector(points, i));
  const delta = new T.Vector3(.3, -.2, .75);
  const vertex = vector(transformedPositions, 2).add(delta);
  transformedPositions.setXYZ(2, vertex.x, vertex.y, vertex.z);
  source.computeVertexNormals();
  cloud.update();
  const expectedNormal = vector(source.getAttribute("normal"), 0).normalize();
  for (let i = 0; i < points.count; i++) {
    close(vector(points, i).toArray(), posed[i].clone().addScaledVector(delta, barycentric[i][2]).toArray(),
      "a moving corner carries its fixed share of every point");
    close(vector(normals, i).toArray(), expectedNormal.toArray(), "normal follows the deformed surface");
    assert(Math.abs(vector(normals, i).length() - 1) < 1e-6);
  }
  cloud.dispose(); source.dispose();
});

test("sampling preserves the animation envelope and owns only its own buffers, including degenerate faces", () => {
  const source = new T.BufferGeometry();
  source.setAttribute("position", new T.Float32BufferAttribute([1, 2, 3, 1, 2, 3, 1, 2, 3], 3));
  source.setAttribute("normal", new T.Float32BufferAttribute(9, 3));
  source.boundingBox = new T.Box3(new T.Vector3(-5, -2, -4), new T.Vector3(5, 8, 4));
  source.boundingSphere = source.boundingBox.getBoundingSphere(new T.Sphere());
  const originalPosition = source.getAttribute("position").array, originalNormal = source.getAttribute("normal").array;
  const cloud = createGeometrySurfacePoints(source, 29);
  assert.deepEqual(cloud.geometry.boundingBox, source.boundingBox);
  assert.notEqual(cloud.geometry.boundingBox, source.boundingBox);
  assert.notEqual(cloud.geometry.getAttribute("position").array, originalPosition);
  assert.notEqual(cloud.geometry.getAttribute("normal").array, originalNormal);
  assert(Array.from(cloud.geometry.getAttribute("position").array).every(Number.isFinite));
  assert(Array.from(cloud.geometry.getAttribute("normal").array).every(Number.isFinite));
  for (let i = 0; i < 29; i++) {
    close(vector(cloud.geometry.getAttribute("position"), i).toArray(), [1, 2, 3], "degenerate triangle remains finite");
    close(vector(cloud.geometry.getAttribute("normal"), i).toArray(), [0, 1, 0], "finite fallback normal");
  }
  let sourceDisposed = 0, outputDisposed = 0;
  source.addEventListener("dispose", () => sourceDisposed++);
  cloud.geometry.addEventListener("dispose", () => outputDisposed++);
  cloud.dispose(); cloud.dispose(); cloud.update();
  assert.equal(sourceDisposed, 0);
  assert.equal(outputDisposed, 1);
  assert.equal(source.getAttribute("position").array, originalPosition);
  assert.equal(source.getAttribute("normal").array, originalNormal);
  source.dispose();
});
