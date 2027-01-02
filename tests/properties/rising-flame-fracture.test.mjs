import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Vector3 } from "three";
import { previewCapsule } from "../../website/catalog/preview-capsule.ts";
import { fracture } from "../../skills/rising-flame/src/fracture.ts";

const capsule = previewCapsule(0.32, 0.76);
// The first blade contact at F42.25 in the centered capsule's local frame.
const contact = new Vector3(0.240835, 0.014229, -0.21071);
const pieces = fracture(capsule, contact);
after(() => {
  for (const p of pieces) p.geometry.dispose();
  capsule.dispose();
});

function* triangles(geometry) {
  const { index, attributes: { position } } = geometry;
  const points = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i));
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    yield { i, ids, vertices: ids.map(id => points[id]) };
  }
}

function mass(geometry) {
  const moment = new Vector3();
  let volume = 0;
  for (const { vertices: [a, b, c] } of triangles(geometry)) {
    const weight = a.dot(b.clone().cross(c)) / 6;
    volume += weight;
    moment.addScaledVector(a.clone().add(b).add(c), weight / 4);
  }
  return { volume, center: moment.divideScalar(volume) };
}

test("the shards preserve the capsule's volume, center of mass and opposite cut faces", () => {
  assert.ok(pieces.length >= 10 && pieces.length <= 14);
  const source = mass(capsule);
  const volumes = [], cuts = [];
  const moment = new Vector3();
  for (const { geometry, center, planes } of pieces) {
    const { volume, center: local } = mass(geometry);
    assert.ok(volume > 0.02 * source.volume, "empty or sliver shard");
    assert.ok(local.length() < 1e-7, "rotation pivot misses solid centroid");
    moment.addScaledVector(center, volume);
    volumes.push(volume);
    const [shell, cap] = geometry.groups;
    assert.equal(geometry.groups.length, 2);
    assert.equal(shell.materialIndex, 0);
    assert.equal(cap.materialIndex, 1);
    assert.equal(shell.start, 0);
    assert.ok(shell.count > 0 && cap.count > 0);
    assert.equal(cap.start, shell.count);
    assert.equal(cap.start + cap.count, geometry.index.count);

    const { position, normal } = geometry.attributes;
    for (const plane of planes) {
      assert.ok(Math.abs(plane.normal.length() - 1) < 1e-7 && plane.constant < 0);
      for (let i = 0; i < position.count; i++) {
        const v = new Vector3().fromBufferAttribute(position, i);
        assert.ok(plane.distanceToPoint(v) < 1e-7, "cut plane faces into the shard");
      }
    }
    const area = planes.map(() => 0);
    for (const { i, ids, vertices } of triangles(geometry)) {
      const [a, b, c] = vertices;
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      const size = face.length() / 2;
      assert.ok(size > 1e-12, "collapsed triangle at a pole or cut");
      face.normalize();
      const flat = i >= cap.start;
      if (flat) {
        const cut = planes.findIndex(p => p.normal.dot(face) > 0.99999 &&
          vertices.every(v => Math.abs(p.distanceToPoint(v)) < 1e-7));
        assert.notEqual(cut, -1, "cut triangles need an outward local plane");
        area[cut] += size;
      }
      for (let j = 0; j < 3; j++) {
        const n = new Vector3().fromBufferAttribute(normal, ids[j]);
        assert.ok(Math.abs(n.length() - 1) < 1e-6);
        if (flat) {
          assert.ok(n.dot(face) > 0.99999, "smoothed over a broken edge");
        } else {
          const radial = vertices[j].clone().add(center);
          radial.y -= Math.min(0.38, Math.max(-0.38, radial.y));
          assert.ok(n.dot(radial.normalize()) > 0.99999, "lost smooth capsule normal");
          assert.ok(n.dot(face) > 0.99, "inverted shell");
        }
      }
    }
    planes.forEach((plane, i) => {
      assert.ok(area[i] > 0, "reported a plane that never cuts this shard");
      cuts.push({ plane: plane.clone().translate(center), area: area[i] });
    });
  }
  const total = volumes.reduce((a, b) => a + b);
  assert.ok(Math.max(...volumes) > 2 * Math.min(...volumes));
  assert.ok(Math.abs(total - source.volume) < 1e-7);
  assert.ok(moment.divideScalar(total).distanceTo(source.center) < 1e-7);
  for (const { plane, area } of cuts) {
    const mates = cuts.filter(c => c.plane.normal.dot(plane.normal) < -0.999999 &&
      Math.abs(c.plane.constant + plane.constant) < 1e-7);
    assert.equal(mates.length, 1, "unpaired interior face");
    assert.ok(Math.abs(mates[0].area - area) < 1e-7);
  }
});

test("each shard is closed and fire follows exactly the paired shell-to-cut edges", () => {
  // A sharp normal duplicates a render vertex. Compare positions in the same
  // Float32 format as the buffer when counting the two sides of an edge.
  const key = p => p.toArray().map(Math.fround).join(",");
  const common = new Map();
  let near = 0;
  for (const { geometry, seams, center } of pieces) {
    const edges = new Map(), lips = new Set();
    for (const { i, vertices } of triangles(geometry)) {
      const shell = i < geometry.groups[1].start;
      let a = key(vertices[2]);
      for (const point of vertices) {
        const b = key(point);
        assert.ok(!edges.has(a + "/" + b), "duplicate directed edge");
        edges.set(a + "/" + b, shell);
        a = b;
      }
    }
    for (const [edge, shell] of edges) {
      const [a, b] = edge.split("/");
      const opposite = edges.get(b + "/" + a);
      assert.notEqual(opposite, undefined, "open edge in the solid");
      if (shell && !opposite) lips.add(edge);
    }
    assert.ok(seams.length > 0);
    const world = p => p.clone().add(center).toArray().map(x => Math.round(x * 1e7)).join(",");
    for (const [a, b] of seams) {
      assert.ok(lips.delete(key(a) + "/" + key(b)), "interior line or duplicate seam");
      const pair = [world(a), world(b)].sort().join("/");
      common.set(pair, (common.get(pair) ?? 0) + 1);
    }
    assert.equal(lips.size, 0, "missing seam along a cut");
    if (seams.some(([a]) => a.clone().add(center).distanceTo(contact) < 0.003)) near++;
  }
  for (const count of common.values()) assert.equal(count, 2, "crack does not meet its neighbor");
  assert.ok(near >= 3, "cracks should branch at the strike");
});

test("turning the strike around the barrel rotates the fracture without reordering shards", () => {
  const rotate = v => new Vector3(v.z, v.y, -v.x);
  const turned = fracture(capsule, rotate(contact));
  assert.equal(turned.length, pieces.length);
  turned.forEach((piece, i) => {
    assert.ok(piece.center.distanceTo(rotate(pieces[i].center)) < 1e-6);
    piece.geometry.dispose();
  });
});
