import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { elasticDrape } from '../../website/urp/fur-drag.ts';
import { BufferAttribute, BufferGeometry, Box3, Ray, Triangle, Vector3 } from 'three';
import { createDrape } from '../../website/unity/cloth-drape.ts';

// Test the rendered triangles independently of the solver's particle contacts.
const ray = new Ray(), hit = new Vector3();
function pierces(a, b, face) {
  ray.origin.copy(a);
  ray.direction.subVectors(b, a);
  return ray.intersectTriangle(face.a, face.b, face.c, false, hit) &&
    hit.distanceToSquared(a) < ray.direction.lengthSq();
}
function crosses({a, b, c}, face) {
  return pierces(a, b, face) || pierces(b, c, face) || pierces(c, a, face);
}

test('folding a loose corner over the ball keeps the hem outside the cloth and sphere', () => {
  const n = 41, spacing = .0405, radius = .5, center = new Vector3(.28, -1.089, .017);
  const positions = new Float32Array(3*n*n), velocity = new Float32Array(positions.length);
  const points = Array.from({length: n*n}, () => new Vector3());
  const links = [], faces = [];
  function face(i, j, k) {
    faces.push({ triangle: new Triangle(points[i], points[j], points[k]), bounds: new Box3() });
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = i*n+j;
    for (const [x,y] of [[1,0],[0,1],[1,1],[1,-1],[2,0],[0,2]]) {
      if (i+x < n && j+y >= 0 && j+y < n)
        links.push({a: 3*v, b: 3*(v+x*n+y), len: spacing*Math.hypot(x,y)});
    }
    if (i+1 < n && j+1 < n) {
      face(v,v+1,v+n);
      face(v+1,v+n+1,v+n);
    }
  }
  const simulation = createDrape(n, spacing, positions, velocity, links, center, radius);
  const advance = dt => simulation.advance(dt, 9.81, 1, 0, 1, .21);
  advance(1.7);
  const corner = 3*(39*n+39);
  const initialY = positions[corner+1];
  simulation.grab.index = corner;
  simulation.grab.target.copy(center).add(new Vector3(-.2, .7, .5));
  for (let frame = 0; frame < 48; frame++) {
    if (frame === 18) {
      assert.ok(positions[corner+1] > initialY + .3, 'the grip must actually lift the corner');
      simulation.grab.index = -1;
    }
    advance(1/30);
    assertClear(points, faces, positions, center, radius, frame);
  }
});

function assertClear(points, faces, positions, center, radius, frame) {
  points.forEach((point, i) => point.fromArray(positions, 3*i));
  for (const { triangle, bounds } of faces) {
    triangle.closestPointToPoint(center, hit);
    assert.ok(hit.distanceTo(center) >= radius, 'cloth enters sphere at frame ' + frame);
    bounds.makeEmpty().expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
  }
  faces.sort((a,b) => a.bounds.min.x - b.bounds.min.x);
  for (let i = 0; i < faces.length; i++) {
    const { triangle: a, bounds } = faces[i];
    for (let j = i+1; j < faces.length && faces[j].bounds.min.x <= bounds.max.x; j++) {
      if (!bounds.intersectsBox(faces[j].bounds)) continue;
      const b = faces[j].triangle;
      if ([a.a,a.b,a.c].some(p => p === b.a || p === b.b || p === b.c)) continue;
      assert.ok(!crosses(a,b) && !crosses(b,a), 'cloth pierces itself at frame ' + frame);
    }
  }
}

test('the fur swatch lifts locally, resists folding through itself and returns to its authored pose', () => {
  const data = readFileSync(new URL('../../website/catalog/assets/cloth-drape.bin', import.meta.url));
  const geometry = new BufferGeometry(), count = 81*81;
  for (const [k, name] of ['position','normal'].entries()) {
    const values = Float32Array.from({length: 3*count}, (_, i) => data.readInt16LE(2*(3*count*k+i))/25000);
    geometry.setAttribute(name, new BufferAttribute(values, 3));
  }
  const ids = Array.from({length: 80*80*6}, (_, i) => data.readUInt16LE(16*count + 2*i));
  geometry.setIndex(ids);
  const points = Array.from({length: count}, () => new Vector3()), faces = [];
  for (let i = 0; i < ids.length; i += 3) {
    const triangle = new Triangle(points[ids[i]], points[ids[i+1]], points[ids[i+2]]);
    faces.push({triangle, bounds: new Box3()});
  }
  const positions = geometry.attributes.position.array, rest = positions.slice();
  const normals = geometry.attributes.normal.array.slice(), simulation = elasticDrape(geometry);
  const center = new Vector3(0,.326,0);
  simulation.grab(0);
  simulation.target.set(-.65,.7,.77);
  for (let frame = 0; frame < 36; frame++) {
    if (frame === 18) {
      assert.ok(positions[1] > rest[1]+.3, 'corner did not lift');
      assert.deepEqual(geometry.attributes.furRoot.array, rest);
      simulation.release();
    }
    simulation.advance(1/30);
    if (frame%4 === 0) {
      assertClear(points, faces, positions, center, .326, frame);
      assert.ok(points.every(v => v.y >= 0), 'below the floor');
    }
  }
  for (let i = 0; i < 150; i++) simulation.advance(1/30);
  assert.deepEqual(positions, rest);
  assert.deepEqual(geometry.attributes.normal.array, normals);
});
