import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, Vector3 } from "three";
import { cloudPointCount, createCloudEmission, moteLife, motes, slotStride, sparks } from "../../website/unity/cloud-emission.ts";

function source() {
  const points = new BufferAttribute(new Float32Array(cloudPointCount * 3), 3);
  for (let i = 0; i < points.count; i++) points.setXYZ(i, .5, 1, 0);
  return points;
}

function near(a, b) { assert.ok(Math.abs(a-b) < 2e-5, a + " != " + b); }

test("partial uploads reproduce the full cloud through row and lifetime wraps", () => {
  const cloud = createCloudEmission(), points = source(), origin = new Vector3();
  for (let i = 0; i < points.count; i++) points.setX(i, i);
  cloud.update(0, 0, origin, 2, points);
  const { texture } = cloud;
  const data = texture.image.data, gpu = data.slice();
  texture.onUpdate();
  const row = texture.image.width * 4;
  for (let i = 1; i <= 40; i++) {
    cloud.update(i / 10, 0, origin, 2, points);
    for (const { start, count } of texture.updateRanges) {
      assert.ok(start % row + count <= row);
      gpu.set(data.subarray(start, start + count), start);
    }
    assert.deepEqual(gpu, data);
    texture.clearUpdateRanges();
  }
  for (let i = 0; i < motes; i++) {
    assert.equal(gpu[(i * slotStride % motes) * 8], Math.floor(i / 5) * 20 + i % 5);
    if (i < sparks) assert.equal(gpu[(motes + i * slotStride % sparks) * 8], i * 20 + 5);
  }
  cloud.dispose();
});

test("emissions follow a turn's arc at birth, then survive a counter-turn in world space", () => {
  const cloud = createCloudEmission(), points = source();
  const offset = new Vector3(-.1, .2, 0);
  const advance = (time, yaw) => cloud.update(time, yaw, offset, 2, points);
  advance(0, 0);
  const data = cloud.texture.image.data, old = data.slice();
  advance(.1, .6);
  const first = data.slice();
  advance(.2, 0);
  let forward = 0, reverse = 0;
  for (let i = 0; i < data.length; i += 8) {
    const born = data[i+3];
    if (born <= 0) {
      for (let k = 0; k < 8; k++) assert.equal(data[i+k], old[i+k]);
      continue;
    }
    const positive = born < .10001;
    if (positive) {
      forward++;
      for (let k = 0; k < 8; k++) assert.equal(data[i+k], first[i+k]);
    } else reverse++;
    const yaw = 6 * (positive ? born : .2-born);
    near(data[i], .4 * Math.cos(yaw));
    near(data[i+1], 1.2);
    near(data[i+2], -.4 * Math.sin(yaw));
    near(data[i+4], data[i+2] * (positive ? 6 : -6));
    near(data[i+6], -data[i] * (positive ? 6 : -6));
  }
  assert.ok(forward > 0 && reverse > 0);
  cloud.dispose();
});

test("a paused turn carries no momentum into resume, and bone motion still emits without turning", () => {
  const cloud = createCloudEmission(), points = source(), offset = new Vector3();
  cloud.update(0, 0, offset, 2, points);
  const data = cloud.texture.image.data, first = data.slice();
  cloud.update(0, 2, offset, 2, points);
  assert.deepEqual(data, first);
  cloud.update(.05, 2, offset, 2, points);
  for (let i = 0; i < points.count; i++) points.setY(i, 1.05);
  cloud.update(.1, 2, offset, 2, points);
  let moving = 0;
  for (let i = 0; i < data.length; i += 8) {
    near(data[i+4], 0);
    near(data[i+6], 0);
    if (data[i+3] > .05001) {
      near(data[i+5], 1);
      near(data[i+1], 1 + data[i+3] - .05);
      moving++;
    } else near(data[i+5], 0);
  }
  assert.ok(moving > 0);
  cloud.dispose();
});

test("reset, model replacement and time jumps prewarm both lifetimes without stale velocity", () => {
  const cloud = createCloudEmission(), points = source(), offset = new Vector3();
  const data = cloud.texture.image.data;
  cloud.update(0, 0, offset, 2, points);
  const opening = data.slice();
  cloud.update(.05, 1, offset, 2, points);
  cloud.reset();
  cloud.update(0, 0, offset, 2, points);
  assert.deepEqual(data, opening);
  cloud.update(.05, 1, offset, 2, points);
  offset.x = 1;
  cloud.reset();
  cloud.update(.05, 0, offset, 2, points);
  for (let i = 0; i < data.length; i += 8) {
    near(data[i], 1.5);
    near(data[i+4], 0);
    near(data[i+6], 0);
  }
  cloud.update(.1, -.5, offset, 2, points);
  cloud.update(0, 0, new Vector3(), 2, points);
  assert.deepEqual(data, opening);
  for (let i = 1; i <= 60; ++i) cloud.update(moteLife*i/60, 0, offset, 2, points);
  for (let i = 0; i < motes * 8; i += 8) assert.ok(data[i+3] > 0);
  cloud.dispose();
});
