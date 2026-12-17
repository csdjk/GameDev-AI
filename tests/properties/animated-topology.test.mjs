import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { topologyObject } from "../../website/unity/shaders-topology.ts";

const camera = new T.PerspectiveCamera();
function triangle(indexed = true) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 2, 0, 0, 0, 3, 0], 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  if (indexed) geometry.setIndex([0, 1, 2]);
  geometry.computeVertexNormals();
  return geometry;
}
function close(actual, expected, label) {
  assert.equal(actual.length, expected.length, label);
  actual.forEach((value, index) => assert(Math.abs(value - expected[index]) < 1e-6, label + ": " + actual));
}

test("animated triangle, pyramid, hair and particle outputs follow the deformed surface", () => {
  for (const indexed of [true, false]) {
    for (const kind of ["GeometryShader3", "GeometryShader4", "Geometry_hair", "Geometry_particl"]) {
      const source = triangle(indexed);
      const material = new T.ShaderMaterial();
      const adapted = topologyObject(source, material, kind);
      const output = adapted.node.geometry;
      const positions = output.getAttribute("position");
      const faces = output.getAttribute("atlasFace");
      const positionArray = positions.array;
      const faceArray = faces.array;
      const uv = Array.from(output.getAttribute("uv").array);
      const random = Array.from(output.getAttribute("atlasRandom").array);
      const initialVersion = positions.version;
      adapted.update(camera);
      assert.equal(positions.version, initialVersion, "a stationary source is not reuploaded");

      source.getAttribute("position").setXYZ(2, 0, 0, 3);
      source.getAttribute("position").needsUpdate = true;
      adapted.update(camera);
      assert.equal(adapted.node.geometry, output, "geometry is reused");
      assert.equal(positions.array, positionArray, "position storage is reused");
      assert.equal(faces.array, faceArray, "face storage is reused");
      for (let i = 0; i < faces.count; i++)
        close([faces.getX(i), faces.getY(i), faces.getZ(i)], [0, -1, 0], kind + " current face normal");
      const centroid = [2 / 3, 0, 1];
      if (kind === "Geometry_particl") close(Array.from(positions.array), centroid, "moving face centroid");
      else {
        close([positions.getX(0), positions.getY(0), positions.getZ(0)], [0, 0, 0], "first corner");
        if (kind !== "GeometryShader3") {
          assert.equal(positions.count, 4);
          assert.deepEqual([...output.index.array], [0,1,3, 1,2,3, 2,0,3], "preserve the three sides and winding");
          assert.deepEqual([...output.attributes.atlasTip.array], [0,0,0,1]);
          close([positions.getX(3), positions.getY(3), positions.getZ(3)], centroid, "moving generated tip");
        } else close(Array.from(positions.array), [0, 0, 0, 2, 0, 0, 0, 0, 3], "moving triangle corners");
      }
      assert.deepEqual(Array.from(output.getAttribute("uv").array), uv, "animation preserves UVs");
      assert.deepEqual(Array.from(output.getAttribute("atlasRandom").array), random, "animation preserves face seeds");
      const uploadedVersion = positions.version;
      adapted.update(camera);
      assert.equal(positions.version, uploadedVersion, "pausing does not rebuild or reupload topology");
      assert.equal(output.boundingBox.max.z, 3 * (kind === "Geometry_particl" ? 1 / 3 : 1));

      let sourceDisposals = 0, outputDisposals = 0;
      source.addEventListener("dispose", () => sourceDisposals++);
      output.addEventListener("dispose", () => outputDisposals++);
      adapted.dispose();
      assert.equal(sourceDisposals, 0, "the source remains owned by the model");
      assert.equal(outputDisposals, 1, "the expanded geometry is released");
      source.dispose();
      material.dispose();
    }
  }
});

test("point and line primitives share the model's live vertex buffer without owning it", () => {
  for (const kind of ["GeometryShader1", "GeometryShader2"]) {
    const source = triangle();
    const material = new T.ShaderMaterial();
    const adapted = topologyObject(source, material, kind);
    const output = adapted.node.geometry, index = output.index;
    assert.equal(output === source, kind === "GeometryShader1", "lines own their edge index, points reuse the source");
    assert.equal(output.getAttribute("position"), source.getAttribute("position"), "vertices are shared");
    assert.equal(output.getAttribute("normal"), source.getAttribute("normal"), "normals are shared");
    source.getAttribute("position").setXYZ(0, 4, 5, 6);
    source.getAttribute("position").needsUpdate = true;
    adapted.update?.(camera);
    close(Array.from(output.getAttribute("position").array).slice(0, 3), [4, 5, 6], kind);
    assert.equal(output.index, index, "animation does not rebuild edge indices");
    const replacement = new T.Float32BufferAttribute([2, 3, 4, 2, 0, 0, 0, 3, 0], 3);
    source.setAttribute("position", replacement);
    adapted.update?.(camera);
    assert.equal(output.getAttribute("position"), replacement, "replacement vertex buffers propagate");
    let disposed = false, outputDisposals = 0;
    source.addEventListener("dispose", () => { disposed = true; });
    if (output !== source) output.addEventListener("dispose", () => {
      outputDisposals++;
      assert.deepEqual(Object.keys(output.attributes), [], "shared GPU attributes remain source-owned");
    });
    adapted.dispose();
    if (kind === "GeometryShader2") adapted.dispose();
    assert.equal(disposed, false);
    assert.equal(outputDisposals, kind === "GeometryShader2" ? 1 : 0);
    source.dispose();
    material.dispose();
  }
});

test("replacing a source position attribute also refreshes the expanded topology", () => {
  const source = triangle();
  const material = new T.ShaderMaterial();
  const adapted = topologyObject(source, material, "GeometryShader3");
  source.setAttribute("position", new T.Float32BufferAttribute([0, 0, 1, 2, 0, 1, 0, 3, 1], 3));
  adapted.update(camera);
  close(Array.from(adapted.node.geometry.getAttribute("position").array), [0, 0, 1, 2, 0, 1, 0, 3, 1], "replacement");
  adapted.dispose();
  source.dispose();
  material.dispose();
});

function edgeSet(geometry) {
  const index = geometry.index;
  assert(index && index.count % 2 === 0, "wire indices must form complete pairs");
  const pairs = [];
  for (let i = 0; i < index.count; i += 2) {
    const a = index.getX(i), b = index.getX(i + 1);
    assert.notEqual(a, b, "no self edge");
    pairs.push([Math.min(a, b), Math.max(a, b)].join(":"));
  }
  assert.equal(new Set(pairs).size, pairs.length, "an undirected edge is drawn only once");
  return new Set(pairs);
}

test("wire topology contains the complete edges of disconnected triangulated surfaces under arbitrary vertex and face order", () => {
  // Two coincident quads are still independent mesh parts: position welding
  // would silently join them, while pairing consecutive triangle indices
  // creates a false bridge between their independently indexed triangles.
  const expected = [[0, 1], [1, 2], [0, 2], [2, 3], [0, 3],
                    [4, 5], [5, 6], [4, 6], [6, 7], [4, 7]];
  for (let seed = 1; seed <= 64; seed++) {
    let state = seed;
    const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
    const permutation = Array.from({ length: 8 }, (_, i) => i);
    for (let i = permutation.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [permutation[i], permutation[j]] = [permutation[j], permutation[i]];
    }
    const positions = new Float32Array(24);
    const quad = [[0, 0, 0], [2, 0, 0], [2, 3, 0], [0, 3, 0]];
    for (let vertex = 0; vertex < 8; vertex++) positions.set(quad[vertex % 4], permutation[vertex] * 3);
    const triangles = [[0, 1, 2], [4, 5, 6], [0, 2, 3], [4, 6, 7], [2, 1, 0]];
    for (const face of triangles) if (random() < .5) face.reverse();
    if (random() < .5) triangles.reverse();
    const source = new T.BufferGeometry();
    source.setAttribute("position", new T.BufferAttribute(positions, 3));
    source.setIndex(triangles.flat().map(vertex => permutation[vertex]));
    const material = new T.ShaderMaterial();
    const adapted = topologyObject(source, material, "GeometryShader2");
    assert(adapted.node instanceof T.LineSegments);
    assert.deepEqual(edgeSet(adapted.node.geometry),
      new Set(expected.map(([a, b]) => [permutation[a], permutation[b]].sort((x, y) => x - y).join(":"))));
    assert.equal(adapted.node.geometry.index.count, 20, "ten complete unique edges");
    const part = Object.fromEntries(permutation.map((index, old) => [index, Math.floor(old / 4)]));
    for (let i = 0; i < adapted.node.geometry.index.count; i += 2) {
      const a = adapted.node.geometry.index.getX(i), b = adapted.node.geometry.index.getX(i + 1);
      assert.equal(part[a], part[b], "no connection between independent mesh parts");
    }
    adapted.dispose();
    source.dispose();
    material.dispose();
  }
});

test("non-indexed triangle edges stay separate and an updated index rebuilds only the owned line index", () => {
  const source = new T.BufferGeometry();
  source.setAttribute("position", new T.Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 0, 1, 0, 4, 0, 0, 5, 0, 0, 4, 1, 0,
  ], 3));
  const material = new T.ShaderMaterial();
  const adapted = topologyObject(source, material, "GeometryShader2");
  const output = adapted.node.geometry;
  assert.deepEqual(edgeSet(output), new Set(["0:1", "1:2", "0:2", "3:4", "4:5", "3:5"]));
  let sourceDisposed = 0;
  source.addEventListener("dispose", () => sourceDisposed++);
  output.addEventListener("dispose", () => {
    assert.deepEqual(Object.keys(output.attributes), [], "disposing an owned index does not release source attributes");
  });
  source.setIndex([0, 1, 2]);
  adapted.update(camera);
  assert.deepEqual(edgeSet(output), new Set(["0:1", "1:2", "0:2"]));
  assert.equal(output.getAttribute("position"), source.getAttribute("position"));
  source.index.set([3, 4, 5]);
  source.index.needsUpdate = true;
  adapted.update(camera);
  assert.deepEqual(edgeSet(output), new Set(["3:4", "4:5", "3:5"]));
  assert.equal(sourceDisposed, 0);
  adapted.dispose();
  source.dispose();
  material.dispose();
});


function snapshot(geometry) {
  return {
    index: geometry.index ? Array.from(geometry.index.array) : null,
    attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) =>
      [name, { size: attribute.itemSize, values: Array.from(attribute.array) }])),
  };
}

function sameAsFresh(source, material, kind, actual, label) {
  // A switched instance must be observationally equal to a newly constructed
  // instance for the same model, independent of the previous model's capacity.
  const freshSource = source.clone();
  const fresh = topologyObject(freshSource, material, kind);
  fresh.update?.(camera);
  assert.deepEqual(snapshot(actual), snapshot(fresh.node.geometry), label);
  fresh.dispose();
  freshSource.dispose();
}

test("point, line, face, hair and particle representations survive 3 to many to 3 model switches", () => {
  for (const kind of ["GeometryShader1", "GeometryShader2", "GeometryShader3", "GeometryShader4", "Geometry_hair", "Geometry_particl"]) {
    const source = triangle();
    const material = new T.ShaderMaterial();
    const adapted = topologyObject(source, material, kind);
    const node = adapted.node, output = node.geometry;
    let sourceDisposals = 0, ownerDisposals = 0, materialDisposals = 0;
    source.addEventListener("dispose", () => sourceDisposals++);
    material.addEventListener("dispose", () => materialDisposals++);
    if (output !== source) output.addEventListener("dispose", () => {
      if (kind === "GeometryShader2")
        assert.deepEqual(Object.keys(output.attributes), [], "line cleanup detaches shared streams");
      else for (const attribute of Object.values(output.attributes))
        assert(!Object.values(source.attributes).includes(attribute), "expanded buffers are never source-owned");
    });
    const models = [
      new T.SphereGeometry(1, 12, 8),
      triangle(false).translate(0, 0, 2),
      new T.BoxGeometry(2, 1, 3, 2, 2, 2).toNonIndexed(),
      triangle().translate(2, 3, 4),
    ];
    for (const model of models) {
      ownerDisposals++;
      source.dispose(); // The common preview controller keeps this geometry identity.
      source.copy(model);
      adapted.update?.(camera);
      assert.equal(adapted.node, node, "model replacement keeps the render object");
      assert.equal(node.material, material, "model replacement keeps the edited material");
      assert.equal(node.geometry, output, "expanded and line output identities remain stable");
      sameAsFresh(source, material, kind, output, kind + " switched output matches the current model");
      for (const attribute of Object.values(output.attributes))
        assert(Array.from(attribute.array).every(Number.isFinite), "no stale or out-of-range vertices");
      const positions = output.getAttribute("position"), array = positions.array, version = positions.version;
      const index = output.index;
      adapted.update?.(camera);
      assert.equal(output.getAttribute("position").array, array, "idle frames reuse storage");
      assert.equal(output.getAttribute("position").version, version, "idle frames do not upload streams");
      assert.equal(output.index, index, "idle frames do not rebuild edge indices");
      assert.equal(sourceDisposals, ownerDisposals, "the adapter cannot dispose the shared source");
      assert.equal(materialDisposals, 0, "switching cannot dispose the original material");
      model.dispose();
    }
    adapted.dispose();
    adapted.dispose();
    assert.equal(sourceDisposals, ownerDisposals);
    assert.equal(materialDisposals, 0);
    source.dispose();
    material.dispose();
  }
});

test("a dense hair surface keeps distinct face indices above the 16-bit limit", () => {
  const source = new T.PlaneGeometry(1, 1, 128, 64);
  const material = new T.ShaderMaterial();
  const hair = topologyObject(source, material, "Geometry_hair");
  const { index, attributes } = hair.node.geometry;
  assert.equal(attributes.position.count, 65536);
  assert.ok(index.array instanceof Uint32Array);
  assert.deepEqual([...index.array.slice(-3)], [65534,65532,65535]);
  source.attributes.position.needsUpdate = true;
  hair.update(camera);
  assert.equal(hair.node.geometry.index, index);
  hair.dispose(); material.dispose(); source.dispose();
});

test("expanded primitives refresh in-place index and UV edits without reallocating animated streams", () => {
  for (const kind of ["GeometryShader3", "GeometryShader4", "Geometry_hair", "Geometry_particl"]) {
    const source = new T.PlaneGeometry(2, 3);
    const material = new T.ShaderMaterial();
    const adapted = topologyObject(source, material, kind);
    const output = adapted.node.geometry;
    const positionArray = output.getAttribute("position").array;
    const faceArray = output.getAttribute("atlasFace").array;
    source.index.set([1, 0, 2, 3, 1, 2]);
    source.index.needsUpdate = true;
    adapted.update(camera);
    sameAsFresh(source, material, kind, output, "same-sized index edit updates all generated streams");
    const seeds = Array.from(output.getAttribute("atlasRandom").array);
    const uv = source.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, i * .071 + .13, i * .113 + .21);
    uv.needsUpdate = true;
    adapted.update(camera);
    sameAsFresh(source, material, kind, output, "in-place UV edits update coordinates and face seeds");
    assert.notDeepEqual(Array.from(output.getAttribute("atlasRandom").array), seeds, "face seed follows updated UV");
    assert.equal(output.getAttribute("position").array, positionArray);
    assert.equal(output.getAttribute("atlasFace").array, faceArray);
    source.deleteAttribute("uv");
    adapted.update(camera);
    assert(Array.from(output.getAttribute("uv").array).every(value => value === 0), "absent UV does not retain the previous model's UV");
    assert(Array.from(output.getAttribute("atlasRandom").array).every(value => value === 0));
    source.setAttribute("uv", uv.clone());
    adapted.update(camera);
    sameAsFresh(source, material, kind, output, "replacement UV is restored");
    adapted.dispose();
    source.dispose();
    material.dispose();
  }
});

test("tessellation follows animation and model replacement while stable factors reuse generated storage", () => {
  camera.position.set(0, 0, 4);
  camera.updateMatrixWorld();
  for (const kind of ["DistanceBasedTessell", "TessellDemo1", "FloorShader", "SnowGround"]) {
    const source = triangle();
    source.setAttribute("tangent", new T.Float32BufferAttribute([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], 4));
    const material = new T.ShaderMaterial({ uniforms: {
      _TessellationFactors: { value: 2 }, _DistanceRange: { value: new Float32Array([0, 50]) },
    } });
    const adapted = topologyObject(source, material, kind);
    adapted.update(camera);
    const node = adapted.node, output = node.geometry;
    assert.notEqual(output, source, "subdivision owns its generated geometry");
    assert(output.hasAttribute("tangent"), "tessellation preserves the tangent channel");
    let sourceDisposals = 0, ownerDisposals = 0;
    source.addEventListener("dispose", () => sourceDisposals++);
    const initialArray = output.getAttribute("position").array;
    const version = output.getAttribute("position").version;
    adapted.update(camera);
    assert.equal(output.getAttribute("position").version, version, "a stationary source does not upload");
    source.getAttribute("position").setXYZ(2, 0, 0, 3);
    source.getAttribute("position").needsUpdate = true;
    source.computeVertexNormals();
    adapted.update(camera);
    assert.equal(node.geometry, output);
    assert.equal(output.getAttribute("position").array, initialArray, "ordinary skinning reuses subdivision capacity");
    sameAsFresh(source, material, kind, output, "deformation reaches the subdivided output with unchanged factors");

    for (const model of [new T.SphereGeometry(1, 8, 6), triangle(false)]) {
      ownerDisposals++;
      source.dispose();
      source.copy(model);
      adapted.update(camera);
      assert.equal(adapted.node, node);
      assert.equal(node.material, material);
      assert.equal(node.geometry, output, "model replacement reuses the output geometry object");
      sameAsFresh(source, material, kind, output, "switching topology resizes and refreshes all tessellated channels");
      assert(!output.hasAttribute("tangent"), "a removed source tangent cannot survive the switch");
      assert.equal(sourceDisposals, ownerDisposals, "generated cleanup leaves the shared source alive");
      model.dispose();
    }
    const array = output.getAttribute("position").array;
    source.getAttribute("uv").setXY(0, .23, .47);
    source.getAttribute("uv").needsUpdate = true;
    adapted.update(camera);
    sameAsFresh(source, material, kind, output, "UV changes propagate with stable subdivision levels");
    assert.equal(output.getAttribute("position").array, array, "UV edits do not allocate new position storage");
    source.deleteAttribute("uv");
    adapted.update(camera);
    assert(!output.hasAttribute("uv"), "removed UV streams are released");
    adapted.dispose();
    adapted.dispose();
    assert.equal(sourceDisposals, ownerDisposals);
    source.dispose();
    material.dispose();
  }
});

test("distance tessellation responds to object motion and unit subdivision never owns the source", () => {
  const source = triangle();
  const material = new T.ShaderMaterial({ uniforms: {
    _TessellationFactors: { value: 4 }, _DistanceRange: { value: new Float32Array([0, 10]) },
  } });
  const adapted = topologyObject(source, material, "DistanceBasedTessell");
  camera.position.set(0, 0, 2);
  camera.updateMatrixWorld();
  adapted.node.updateMatrixWorld();
  adapted.update(camera);
  const expanded = adapted.node.geometry;
  assert.notEqual(expanded, source);
  let releases = 0, sourceDisposals = 0;
  expanded.addEventListener("dispose", () => releases++);
  source.addEventListener("dispose", () => sourceDisposals++);
  adapted.node.position.x = 100;
  adapted.node.updateMatrixWorld();
  adapted.update(camera);
  assert.equal(adapted.node.geometry, source, "distance follows the moved subject even when the camera is still");
  assert.equal(releases, 1, "the former generated geometry is released once");
  assert.equal(sourceDisposals, 0);
  source.getAttribute("position").needsUpdate = true;
  adapted.update(camera);
  assert.equal(adapted.node.geometry, source);
  assert.equal(releases, 1);
  adapted.dispose();
  assert.equal(sourceDisposals, 0);
  source.dispose();
  material.dispose();
});
