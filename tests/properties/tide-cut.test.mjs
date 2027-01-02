import { test } from "node:test";
import assert from "node:assert/strict";
import { runnerImport } from "vite";
import * as T from "three";
import { fileURLToPath } from "node:url";
const load = async (path) =>
  (
    await runnerImport(
      fileURLToPath(
        new URL("../../skills/tide-cut/src/" + path + ".ts", import.meta.url),
      ),
      { configFile: false },
    )
  ).module;
const {
  pose,
  cycle,
  loopTime,
  strike,
  length,
  plane: cutPlane,
} = await load("motion");
const { makeSword, profile, finish } = await load("sword");
const { wake, defaults, setControls, limits } = await load("torrent");
const { backwash } = await load("backwash");
const { current, section, flowFrame, liftOff } = await load("river-path");
const { surge } = await load("surge");
const { thrownSpray, castOff } = await load("cast-off");
const { whitewater } = await load("whitewater");
const { aboveLake, landing } = await load("surface");
const { droplets } = await load("currents");
const { shot, linkedShot } = await load("../examples/shot");
const {
  linkedPose,
  arcs,
  contactTime,
  beats,
  intoArc,
  arcRotation,
  takeTime,
  fullPeriod,
} = await load("continuous");
const { keys } = await load("beats");
const { handover } = await load("handover");
const { edgeAt } = await load("river-path");
const { overfall, overfallSpray } = await load("overfall");
const { intake } = await load("intake");
const { landfall } = await load("landfall");
const { timingAt, frameRate, duration } = await load("../examples/timing");
const { createLegacyDemo: createDemo } = await load("index");
const { createSequence } = await load("sequence");

// CPU-only checks need the brush's path operations, not the painted pixels.
function stubFoamCanvas(t) {
  const context = {};
  for (const name of ["scale", "save", "restore", "translate", "rotate", "stroke", "fill"])
    context[name] = () => {};
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  globalThis.Path2D = class {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.Path2D;
  });
}

test("studio and lake share poses, folded surfaces and spray in sequence space", (t) => {
  stubFoamCanvas(t);
  const scene = new T.Scene(), lake = new T.Scene();
  const demo = createDemo({ scene, renderer: { initTexture() {} } });
  const original = createSequence(lake);
  const root = scene.children[0];
  assert.equal(demo.layout.kind, "floating");
  assert.equal(demo.layout.supportY, 0);
  assert.equal(demo.renderShot, undefined);
  assert.equal(demo.timeline.duration, 6);
  assert.ok(root.getObjectByName("Nichirin").material.isMeshStandardMaterial);
  assert.ok(lake.getObjectByName("Nichirin").material.isShaderMaterial);
  const depth = [], lights = [];
  root.traverse((node) => {
    if (node.isPointLight) lights.push(node);
    const mat = node.material;
    if (mat?.userData.tideSurface) assert.ok(mat.lights);
    if (mat?.isShaderMaterial && !mat.transparent && mat.fragmentShader.includes("discard")) {
      assert.ok(node.customDepthMaterial?.fragmentShader.includes("discard"));
      assert.equal(node.customDepthMaterial.vertexShader, mat.vertexShader);
      assert.equal(node.customDepthMaterial.colorWrite, false);
      depth.push(node.customDepthMaterial);
    }
  });
  assert.ok(depth.length > 0 && lights.length > 0);
  const compiled = [];
  const gl = { compile: (batch, camera, source) => compiled.push([batch, camera, source]) };
  const camera = new T.PerspectiveCamera();
  scene.onBeforeRender(gl, scene, camera);
  scene.onBeforeRender(gl, scene, camera);
  assert.equal(compiled.length, 2);
  assert.equal(compiled[0][0], scene);
  assert.equal(compiled[1][1], camera);
  assert.equal(compiled[1][2], scene);
  assert.deepEqual(compiled[1][0].children.map((m) => m.material), depth);
  const objects = (parent) => {
    const meshes = [];
    parent.traverseVisible((node) => { if (node.isMesh) meshes.push(node); });
    return meshes;
  };
  const p = new T.Vector3(), m = new T.Matrix4();
  let landed = 0, lit = false;
  for (const time of [0, 1.53, 2.27, 2.77, 3.73, 1.53, 6]) {
    demo.update(time);
    original.update(takeTime(time));
    scene.updateMatrixWorld(true);
    lake.updateMatrixWorld(true);
    const local = root.matrixWorld.clone().invert();
    const active = objects(root), reference = objects(lake);
    assert.equal(active.length, reference.length);
    for (const [i, subject] of active.entries()) {
      const ref = reference[i];
      m.multiplyMatrices(local, subject.matrixWorld);
      assert.ok(m.elements.every((v, j) => Math.abs(v - ref.matrixWorld.elements[j]) < 1e-6));
      if (subject.isInstancedMesh) {
        assert.equal(subject.count, ref.count);
        assert.deepEqual(subject.instanceMatrix.array.subarray(0, subject.count * 16),
          ref.instanceMatrix.array.subarray(0, ref.count * 16));
        if (subject.geometry.attributes.splash) {
          for (let j = 0; j < subject.count; ++j) {
            subject.getMatrixAt(j, m);
            p.setFromMatrixPosition(m).applyMatrix4(subject.matrixWorld);
            assert.ok(p.y > 0 && p.y < .004);
            ++landed;
          }
        }
      } else if (subject.customDepthMaterial) {
        assert.deepEqual(subject.geometry.attributes.position.array, ref.geometry.attributes.position.array);
      }
    }
    lit ||= lights.some((light) => light.intensity > 0);
  }
  assert.ok(landed > 0 && lit);
  assert.ok(lights.every((light) => light.intensity === 0));
  demo.set({ playRate: .25 });
  assert.equal(demo.timeline.advance(1, 2), 1.5);
  let disposed = 0;
  for (const mat of depth) mat.addEventListener("dispose", () => disposed++);
  demo.dispose();
  original.dispose();
  assert.equal(disposed, depth.length);
  assert.equal(scene.children.length + lake.children.length, 0);
});

test("an abandoned preview restores the studio before its first frame", (t) => {
  stubFoamCanvas(t);
  const scene = new T.Scene();
  const before = scene.onBeforeRender;
  const demo = createDemo({ scene, renderer: { initTexture() {} } });
  demo.dispose();
  assert.equal(scene.onBeforeRender, before);
  assert.equal(scene.children.length, 0);
});

test("failed foam upload detaches the complete studio subject", (t) => {
  stubFoamCanvas(t);
  const scene = new T.Scene();
  const renderer = { initTexture() { throw new Error("upload failed"); } };
  assert.throws(() => createDemo({ scene, renderer }), /upload failed/);
  assert.equal(scene.children.length, 0);
});

test("one continuous shot passes through both sets of short-take poses in order", () => {
  const model = new T.Group(),
    ref = new T.Group();
  assert.equal(beats.length, keys.length);
  const views = [0, 4, 8, 14, 22, 36, 48, 50, 54, 60, 86];
  for (const [i, [f, station]] of keys.entries()) {
    const t = beats[i];
    if (i) assert.ok(t > beats[i - 1]);
    assert.equal(station, timingAt(f / frameRate).pose);
    assert.ok(Math.abs(contactTime(station) - t) < 1e-6);
    assert.ok(Math.abs(arcs(t)[f < 50 ? "first" : "second"] - station) < 1e-6);
    pose(station, ref);
    intoArc(ref.position);
    ref.quaternion.premultiply(arcRotation);
    linkedPose(t, model);
    assert.ok(ref.position.distanceTo(model.position) < 1e-6, "grip " + f);
    assert.ok(ref.quaternion.angleTo(model.quaternion) < 1e-6, "angle " + f);
    if (views.includes(f)) {
      for (const axis of ["yaw", "pitch", "bank"])
        assert.ok(
          Math.abs(linkedShot(t)[axis] - shot(station)[axis]) < 1e-6,
          axis + " " + f,
        );
    }
  }
  assert.ok(beats[20] - beats[19] > 0.7);
});

test("both cuts stay in the air, including between output frames", () => {
  const blade = new T.Group(),
    p = new T.Vector3(),
    last = new T.Vector3();
  const peaks = [0, 0],
    speeds = [0, 0];
  let prevTime = 0;
  for (let i = 0; i <= fullPeriod * 600; ++i) {
    const time = i / 600,
      tick = takeTime(time);
    assert.ok(tick >= prevTime || tick === 0);
    prevTime = tick;
    linkedPose(tick, blade);
    for (let k = 0; k <= 32; k++) {
      edgeAt(blade, k / 32, p);
      assert.ok(aboveLake(p.y, p.z) > 0.72, "clearance " + time + " at " + k);
    }
    assert.ok(aboveLake(p.y, p.z) > 1.2, "tip " + time);
    const speed = p.distanceTo(last) * 600;
    const cut = time < 2 ? 0 : 1;
    if (i && speed > speeds[cut]) {
      peaks[cut] = time;
      speeds[cut] = speed;
    }
    if (i) assert.ok(speed < 145, "continuous point " + time);
    last.copy(p);
    if (i % 10 === 0) {
      assert.equal(tick, takeTime(time + fullPeriod));
      assert.equal(tick, takeTime(time - fullPeriod));
    }
  }
  assert.ok(peaks[0] > 1.28 && peaks[0] < 1.45 && speeds[0] > 95);
  assert.ok(peaks[1] > 2.43 && peaks[1] < 2.68 && speeds[1] > 95);
});

test("the live trail meets the rotated cutting edge and the wrist stops feeding the last stream", () => {
  const blade = new T.Group(),
    ref = new T.Group(),
    p = new T.Vector3(),
    q = new T.Vector3();
  for (let i = 0; i < 48; i++) {
    const tick = 3.358 + i * 0.019;
    const at = arcs(tick).second;
    linkedPose(tick, blade);
    const { sweep, a } = pose(at, ref);
    const frame = wake(a, sweep, at, defaults, true);
    if (frame.span > 0.01 && at < 2.4) {
      intoArc(frame.sample(0, 1, p));
      edgeAt(blade, 1, q);
      assert.ok(
        p.distanceTo(q) < 0.003,
        "wet point " + tick + " delta " + p.distanceTo(q),
      );
    }
  }
  const turn = handover();
  turn.draw(4.96, defaults);
  const tip = turn.group.children[3];
  assert.ok(tip.visible);
  assert.ok(tip.material.uniforms.interval.value.y < 4.8);
  assert.ok(turn.drops.some((d) => d.t > 4.9 && d.t < 5.1 && d.v.y > 0));
  turn.draw(5.55, defaults);
  assert.equal(turn.group.visible, false);
  for (const m of turn.group.children) {
    m.geometry.dispose();
    m.material.dispose();
  }
});

test("the grip, point, camera and projection remain continuous across the handover and loop", () => {
  const g = new T.Group();
  let last;
  for (let i = 0; i <= cycle * 600; i++) {
    const t = i / 600,
      width = linkedPose(t, g);
    const camera = linkedShot(t % cycle);
    const tip = edgeAt(g, 1, new T.Vector3());
    assert.ok(width > 6 && width < 17);
    if (last) {
      assert.ok(tip.distanceTo(last.tip) < 0.18, "point " + t);
      assert.ok(g.position.distanceTo(last.guard) < 0.062, "guard " + t);
      assert.ok(g.quaternion.angleTo(last.q) < 0.037, "wrist " + t);
      assert.ok(Math.abs(width - last.width) < 0.055, "width " + t);
      for (const axis of ["x", "y", "yaw", "pitch", "bank", "zoom"]) {
        assert.ok(
          Math.abs(camera[axis] - last.camera[axis]) < 0.028,
          axis + " " + t,
        );
      }
    }
    last = {
      width,
      camera,
      tip,
      guard: g.position.clone(),
      q: g.quaternion.clone(),
    };
  }
  for (const t of [1.61, 2.924, 3.179, 3.431, 4.981, 5.262]) {
    linkedPose(t, g);
    const q = g.quaternion.clone(),
      p = g.position.clone();
    linkedPose(t - cycle, g);
    assert.ok(g.position.equals(p) && g.quaternion.equals(q));
  }
});

test("rolling streams start on steel, separate into free droplets and rewind without history", () => {
  const turn = handover(),
    g = new T.Group(),
    p = new T.Vector3();
  const read = (t, index, station) => {
    turn.draw(t, defaults);
    const mesh = turn.group.children[index];
    assert.ok(mesh.visible);
    const pos = mesh.geometry.attributes.position;
    assert.ok(pos.array.every(Number.isFinite));
    const { widthSegments: n, heightSegments: m } = mesh.geometry.parameters;
    const center = new T.Vector3();
    for (let i = 0; i < m; i++)
      center.add(p.fromBufferAttribute(pos, n + i * (n + 1)));
    center.divideScalar(m);
    linkedPose(t, g);
    const hit = edgeAt(g, station, new T.Vector3());
    assert.ok(hit.distanceTo(center) < 0.11, "wet edge " + t);
    return pos.array.slice();
  };
  for (const [t, index, u] of [
    [2.764, 0, 0.964],
    [2.981, 0, 0.964],
    [3.23, 0, 0.964],
    [3.34, 0, 0.964],
    [4.595, 3, 0.974],
    [4.676, 3, 0.974],
    [4.762, 3, 0.974],
  ]) {
    const trace = read(t, index, u);
    turn.draw(5.86, defaults);
    assert.equal(turn.group.visible, false);
    turn.draw(1, defaults);
    assert.deepEqual(read(t, index, u), trace);
  }
  for (const [a, b] of [
    [2.76, 3.13],
    [3.203, 3.388],
    [4.47, 4.632],
    [4.92, 5.23],
  ]) {
    const set = turn.drops.filter((x) => a < x.t && x.t < b);
    assert.ok(set.length > 12);
    assert.ok(
      set.every(
        (x) =>
          Number.isFinite(x.p.length() + x.v.length()) &&
          x.width > 0 &&
          x.life > 0,
      ),
    );
  }
  for (const m of turn.group.children) {
    m.geometry.dispose();
    m.material.dispose();
  }
});

test("the short take holds a frame for 20 ms, cuts without tweening and wraps both ways", () => {
  const count = Math.round(duration * frameRate);
  assert.equal(count, 92);
  assert.equal(duration, 1.84);
  assert.equal(frameRate, 50);
  for (let i = 0; i < count; i++) {
    const t = i / frameRate;
    const a = timingAt(t);
    for (const k of [-1, 0, 1]) {
      assert.equal(timingAt(t + k * duration), a);
      assert.equal(timingAt(t + k * duration + 0.01999), a);
      assert.equal(
        timingAt(t + k * duration + 1 / frameRate),
        timingAt(((i + 1) % count) / frameRate),
      );
      assert.equal(
        timingAt(t + k * duration - 1 / frameRate),
        timingAt(((i + count - 1) % count) / frameRate),
      );
    }
    assert.ok(
      a.zoom > 0.6 &&
        a.zoom < 1.1 &&
        a.y > 0.3 &&
        a.y < 0.6 &&
        a.x > 0.33 &&
        a.x < 0.72,
    );
    if (i > 0)
      assert.equal(a.pose > timingAt((i - 1) / frameRate).pose, i !== 50);
  }
  assert.equal(timingAt(0.98).pose, 4.268);
  assert.equal(timingAt(1).pose, 1.138);
});

test("the short take projects the moving edge through the two authored arcs", () => {
  const camera = new T.OrthographicCamera();
  const blade = new T.Group();
  const tip = new T.Vector3();
  const cues = new Map([
    [0, 119],
    [4, 78],
    [8, 34],
    [14, -176],
    [22, 177],
    [36, 172],
    [48, 170],
    [50, -4],
    [54, 7],
    [60, 26],
    [86, 20],
  ]);
  for (let i = 0; i < 92; i++) {
    const { pose: t, x, y, zoom } = timingAt(i / frameRate);
    const dolly = shot(t);
    camera.position.setFromSphericalCoords(
      20,
      Math.PI / 2 - dolly.pitch,
      dolly.yaw,
    );
    camera.lookAt(0, 0, 0);
    camera.rotateZ(dolly.bank);
    const reach = pose(t, blade).width;
    const axis = new T.Vector3(0, 0, 1).applyQuaternion(cutPlane);
    const up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const height =
      ((reach - 6.36) / 7.92) * (11.34 * axis.cross(up).length() + 2.58);
    const width = (Math.max(reach, (16 / 9) * height) * dolly.zoom) / zoom;
    tip
      .set(length, profile(1).back, 0)
      .applyQuaternion(blade.quaternion)
      .applyQuaternion(camera.quaternion.clone().invert());
    const angle = (Math.atan2(tip.y, tip.x) * 180) / Math.PI;
    const target = cues.get(i);
    if (target !== undefined)
      assert.ok(Math.abs(angle - target) < 1, "bearing at " + i);
    const endX = x + tip.x / width,
      endY = y - (16 * tip.y) / (9 * width);
    assert.ok(
      endX > 0.055 && endX < 0.96 && endY > 0.07 && endY < 0.945,
      "tip at " + i,
    );
  }
});

test("the final splash sheds moving beads that settle into fixed ripples on the lake", () => {
  const maps = Array.from({ length: 4 }, () => new T.Texture());
  const splash = landfall(maps);
  const instanced = splash.group.children.filter((obj) => obj.isInstancedMesh);
  const rings = instanced.find((obj) => obj.geometry.getAttribute("splash"));
  const drops = instanced.find((obj) => obj !== rings);
  assert.ok(rings && drops);
  const matrix = new T.Matrix4();
  const read = (t, params) => {
    splash.draw(t, params);
    if (!splash.group.visible) return [];
    return instanced.map((mesh) => {
      assert.ok(mesh.count <= mesh.instanceMatrix.count);
      const positions = [];
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        assert.ok(matrix.elements.every(Number.isFinite));
        const [x, y, z] = matrix.elements.slice(12, 15);
        const h = aboveLake(y, z);
        if (mesh === rings) assert.ok(Math.abs(h - 0.003) < 0.00001);
        else assert.ok(h >= -0.00001);
        positions.push([x, y, z]);
      }
      return positions;
    });
  };
  for (const params of [
    defaults,
    { ...defaults, foam: limits.foam[0], spray: limits.spray[0] },
    { ...defaults, foam: limits.foam[1], spray: limits.spray[1] },
  ]) {
    const active = read(5.37, params);
    let previous = new Set(),
      settled = 0,
      total = 0;
    for (let i = 306; i <= 416; i++) {
      const frame = read(i / 60, params);
      if (!frame.length) continue;
      const centers = frame[instanced.indexOf(rings)].map((p) => p.join("/"));
      for (const center of centers) if (previous.has(center)) settled++;
      previous = new Set(centers);
      total += centers.length;
      if (i >= 414) assert.ok(frame.every((points) => points.length === 0));
    }
    assert.ok(total > 0 && settled > total * 0.7);
    assert.ok(active[instanced.indexOf(drops)].length > 0);
    assert.deepEqual(read(5.37, params), active);
    assert.deepEqual(read(0, params), []);
  }
  let disposed = 0;
  for (const mesh of instanced)
    mesh.addEventListener("dispose", () => disposed++);
  splash.dispose();
  assert.equal(disposed, instanced.length);
  for (const mesh of splash.group.children) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  for (const map of maps) map.dispose();
});

test("single-frame steps and wrapped seeks land on one time sample", () => {
  for (let i = 0; i < cycle * 60; i++) {
    const t = i / 60;
    assert.equal(loopTime(t), loopTime(t - cycle));
    assert.equal(loopTime(t), loopTime(t + cycle));
    assert.equal(loopTime(t), loopTime(loopTime(t + 1 / 60) - 1 / 60));
    assert.equal(loopTime(t), loopTime(loopTime(t - 1 / 60) + 1 / 60));
  }
});

test("breaking water advances beyond the point, rolls and falls without a stored simulation", () => {
  const surf = overfall(),
    sword = new T.Group();
  const sample = new T.Vector3(),
    tip = new T.Vector3();
  function read(t, opts = defaults) {
    surf.draw(t, opts);
    pose(t, sword);
    tip
      .set(length, profile(1).back, 0)
      .applyQuaternion(sword.quaternion)
      .add(sword.position);
    const packet = [];
    let high = -Infinity;
    surf.group.traverseVisible((mesh) => {
      if (!mesh.isMesh) return;
      if (!mesh.matrixAutoUpdate) {
        assert.ok(mesh.matrix.elements.every(Number.isFinite));
        packet.push(...mesh.matrix.elements);
        return;
      }
      const { position, normal } = mesh.geometry.attributes;
      assert.ok(normal.array.every(Number.isFinite));
      for (let j = 0; j < position.count; j++) {
        sample.fromBufferAttribute(position, j);
        assert.ok(Number.isFinite(sample.lengthSq()));
        high = Math.max(high, sample.x - tip.x);
        if (j % 39 === 0) packet.push(...sample.toArray());
      }
    });
    return { high, packet };
  }
  const plateau = read(2.114);
  assert.ok(plateau.high > 0.33);
  const turn = read(3.737);
  assert.ok(turn.packet.length > 100);
  assert.notDeepEqual(turn.packet, read(3.741).packet);
  for (const i of [0, 1]) {
    const params = Object.fromEntries(
      Object.entries(limits).map(([key, range]) => [key, range[i]]),
    );
    for (let frame = 34; frame <= 366; frame += 2) read(frame / 60, params);
  }
  for (const t of [0, 1.52, 2.72, 3.162, 4.265, 5.31, cycle])
    assert.equal(read(t).packet.length, 0);
  assert.deepEqual(turn, read(3.737));
  assert.deepEqual(plateau, read(2.114));
  const ejected = overfallSpray(defaults);
  assert.deepEqual(ejected, overfallSpray(defaults));
  for (const [a, b] of [
    [1.8, 2.55],
    [3.42, 4.22],
    [4.31, 4.98],
  ]) {
    assert.ok(
      ejected.some(
        ({ t, p, v, life }) =>
          t > a &&
          t < b &&
          v.length() > 1 &&
          Number.isFinite(p.length()) &&
          life > 0.21,
      ),
    );
  }
  surf.group.traverse((obj) => {
    if (obj.isMesh) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
  });
});

test("the shorter intake empties first and sheds falling groups of drops", () => {
  const blade = new T.Group();
  const run = intake(blade);
  const state = (t) => {
    pose(t, blade);
    run.draw(t, defaults);
    return blade.children.map((x) => x.visible);
  };
  assert.ok(run.runoff.length > 30);
  assert.ok(
    run.runoff.every(
      ({ p, v, t }) =>
        t < 1.08 && v.y < 0 && p.toArray().every(Number.isFinite),
    ),
  );
  assert.equal(state(0.93).filter(Boolean).length, 3);
  assert.deepEqual(state(1.18), [true, false, true]);
  assert.deepEqual(state(1.62), [false, false, false]);
  const a = state(1.1);
  const points = blade.children[0].geometry.attributes.position.array.slice();
  state(3.18);
  assert.deepEqual(a, state(1.1));
  assert.deepEqual(
    points,
    blade.children[0].geometry.attributes.position.array,
  );
  blade.children.forEach((m) => {
    m.geometry.dispose();
    m.material.dispose();
  });
});

test("the projected cutting edge hits the rise, foreshortening, level and recoil poses", () => {
  const sword = new T.Group(),
    view = new T.OrthographicCamera();
  const from = new T.Vector3(),
    to = new T.Vector3();
  const poses = [
    [1.138, -4],
    [1.222, 7],
    [1.96, 26],
    [2.35, 20],
    [3.01, 119],
    [3.166, 78],
    [3.315, 34],
    [4.048, -176],
    [4.108, 177],
    [4.18, 172],
    [4.264, 170],
    [4.305, 170],
  ];
  for (const [t, wanted] of poses) {
    pose(t, sword);
    const camera = shot(t);
    view.position.setFromSphericalCoords(
      20,
      Math.PI / 2 - camera.pitch,
      camera.yaw,
    );
    view.lookAt(0, 0, 0);
    view.rotateZ(camera.bank);
    view.updateMatrixWorld();
    from.copy(sword.position).applyMatrix4(view.matrixWorldInverse);
    to.set(length, profile(1).back, 0)
      .applyQuaternion(sword.quaternion)
      .add(sword.position)
      .applyMatrix4(view.matrixWorldInverse)
      .sub(from);
    const angle = Math.atan2(to.y, to.x);
    const error = Math.acos(Math.cos(angle - T.MathUtils.degToRad(wanted)));
    assert.ok(T.MathUtils.radToDeg(error) < 1.5, "screen angle at " + t);
  }
});

test("the katana has a continuous curved spine, a converging edge and valid normals", () => {
  const mesh = makeSword({ value: 0 }).getObjectByName("Nichirin");
  const { position, normal, lacquer } = mesh.geometry.attributes;
  const v = new T.Vector3();
  assert.equal(position.count, lacquer.count);
  for (let i = 0; i < position.count; i++) {
    assert.ok(Number.isFinite(v.fromBufferAttribute(position, i).length()));
    assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < 0.001);
  }
  const faces = mesh.geometry.index;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  const materials = new Set();
  assert.equal(faces.count % 3, 0);
  for (let i = 0; i < faces.count; i += 3) {
    const ia = faces.getX(i),
      ib = faces.getX(i + 1),
      ic = faces.getX(i + 2);
    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib).sub(a);
    c.fromBufferAttribute(position, ic).sub(a);
    assert.ok(b.cross(c).lengthSq() > 1e-28);
    const coat = lacquer.getW(ia);
    assert.equal(coat, lacquer.getW(ib));
    assert.equal(coat, lacquer.getW(ic));
    materials.add(coat);
  }
  assert.deepEqual(materials, new Set(Object.values(finish).map(Math.fround)));
  assert.ok(profile(0.5).back < 0.5 * (profile(0).back + profile(1).back));
  assert.ok(profile(0.9).width > 0);
  assert.equal(profile(1).width, 0);
  mesh.material.dispose();
  mesh.geometry.dispose();
});

test("tip and leading row stay together through the cut, including the width limits", () => {
  const sword = new T.Group();
  const p = new T.Vector3(),
    expected = new T.Vector3(),
    inverse = new T.Matrix4();
  for (const width of [defaults.width, ...limits.width])
    for (let i = 171; i < 280; i++) {
      const t = i / 120;
      const { a, sweep } = pose(t, sword);
      const f = wake(a, sweep, t, { ...defaults, width });
      sword.updateMatrix();
      expected.set(length, profile(1).back, 0).applyMatrix4(sword.matrix);
      for (let j = 0; j <= 16; j++) {
        f.sample(0, j / 16, p).applyMatrix4(
          inverse.copy(sword.matrix).invert(),
        );
        const u = p.x / length;
        assert.ok(u > 0.046 && u <= 1.000001);
        const shape = profile(u);
        assert.ok(
          Math.hypot(p.y - shape.back + shape.width, p.z) < 1e-5,
          "first edge at " + t,
        );
      }
      assert.ok(
        expected.distanceTo(f.sample(0, 1, p)) < 1e-5,
        "tip drift at " + t,
      );
    }
});

test("the shedding lip stays above the cutting edge until the wrist has turned", () => {
  const g = new T.Group(),
    p = new T.Vector3(),
    inverse = new T.Matrix4();
  for (const linger of [defaults.linger, ...limits.linger])
    for (const width of [defaults.width, ...limits.width]) {
      for (let i = 0; i <= 67; i++) {
        const t = 2.4 + i / 200;
        const { a, sweep } = pose(t, g);
        const frame = wake(a, sweep, t, { ...defaults, width, linger });
        if (frame.span <= 0) continue;
        g.updateMatrix();
        inverse.copy(g.matrix).invert();
        for (let j = 0; j <= 32; j += 2)
          for (let k = 0; k <= 16; k++) {
            frame.sample(j / 256, k / 16, p).applyMatrix4(inverse);
            if (p.x < 0.23 || p.x > length) continue;
            const shape = profile(p.x / length);
            assert.ok(
              p.y >= shape.back - shape.width - 1e-6,
              "crossing at " + t,
            );
          }
      }
    }
});

test("the narrow stream stays on the outer third until the first wrist turn", () => {
  const sword = new T.Group(),
    p = new T.Vector3();
  for (let f = 518; f <= 535; f++) {
    const t = f / 200;
    const { a, sweep } = pose(t, sword);
    const film = wake(a, sweep, t, defaults);
    for (let j = 0; j <= 8; j++) {
      film.sample(0, j / 8, p);
      sword.worldToLocal(p);
      const u = p.x / length;
      assert.ok(u > 0.67 && u <= 1.000001);
      const shape = profile(u);
      assert.ok(Math.hypot(p.y - shape.back + shape.width, p.z) < 0.003);
    }
  }
});

test("falling spray lands on the lake and ripples stay at the impact point after a seek", () => {
  assert.equal(landing(-12, 5, 0, 0, 10.6), -1);
  const dt = landing(1.4, 2.63, 2.13, -1.7, 10.6);
  assert.ok(dt > 0);
  assert.ok(
    Math.abs(aboveLake(1.4 + dt * (2.13 - 5.3 * dt), 2.63 - 1.7 * dt)) < 1e-10,
  );
  const spray = droplets();
  const v = new T.Vector3(),
    m = new T.Matrix4();
  function check(t, impulse) {
    spray.draw({ t, params: { ...defaults, spray: impulse } });
    for (const mesh of [spray.mesh, spray.rings]) {
      assert.equal(mesh.visible, mesh.count > 0);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        v.setFromMatrixPosition(m);
        const height = aboveLake(v.y, v.z);
        if (mesh === spray.rings) assert.ok(Math.abs(height - 0.003) < 1e-5);
        else assert.ok(height >= -1e-5, "sunken bead at " + t);
      }
    }
    return spray.rings.count;
  }
  const snapshot = () => {
    const n = check(2.52, 1);
    return [
      n,
      ...spray.rings.geometry.getAttribute("splash").array.slice(0, n * 4),
      ...spray.rings.instanceMatrix.array.slice(0, n * 16),
    ];
  };
  const expected = snapshot();
  assert.ok(expected[0] > 0);
  for (const power of [1, ...limits.spray]) {
    let hits = 0;
    for (let i = 81; i <= 241; i++) hits += check(i / 60, power);
    assert.ok(hits > 0);
  }
  assert.equal(check(0, 1), 0);
  assert.equal(check(cycle, 1), 0);
  assert.deepEqual(snapshot(), expected);
  spray.dispose();
  for (const mesh of [spray.mesh, spray.rings]) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test("the visible loop closes, seeking is deterministic and controls clamp to their bounds", () => {
  const sword = new T.Group(),
    p = new T.Vector3();
  const snapshot = (t, values) => {
    const { a, sweep, width } = pose(t, sword);
    sword.updateMatrix();
    const f = wake(a, sweep, t, values);
    return [
      width,
      ...sword.matrix.elements,
      ...(f.span > 0 ? f.sample(0.54, 0.3, p).toArray() : []),
      f.span,
    ];
  };
  const base = snapshot(strike, defaults);
  for (let i = 0; i < cycle * 120; i++) {
    const state = snapshot(i / 120, defaults);
    assert.ok(state.every(Number.isFinite));
  }
  assert.deepEqual(snapshot(strike, defaults), base);
  assert.ok(
    snapshot(0, defaults).every(
      (n, i) => Math.abs(n - snapshot(cycle, defaults)[i]) < 1e-6,
    ),
  );
  const values = { ...defaults };
  setControls(values, { foam: Infinity, spray: NaN });
  assert.deepEqual(values, defaults);
  for (const [key, [low, high]] of Object.entries(limits)) {
    setControls(values, { [key]: -100 });
    assert.equal(values[key], low);
    setControls(values, { [key]: 100 });
    assert.equal(values[key], high);
  }
  assert.notDeepEqual(snapshot(strike, values), base);
  assert.notEqual(
    snapshot(2.67, values).at(-1),
    snapshot(2.67, defaults).at(-1),
  );
  setControls(values, defaults);
  assert.deepEqual(values, defaults);
});

test("the second wake follows the real blade and has no dependence on frame history", () => {
  const sword = new T.Group(),
    tip = new T.Vector3(),
    actual = new T.Vector3();
  const trail = backwash(),
    { geometry } = trail.mesh;
  const read = (t, opts) => {
    trail.draw(t, opts);
    assert.ok(trail.mesh.visible);
    pose(t, sword);
    sword.updateMatrix();
    tip.set(length, profile(1).back, 0).applyMatrix4(sword.matrix);
    actual.fromBufferAttribute(geometry.attributes.position, 0);
    assert.ok(tip.distanceTo(actual) < 1e-5, "return cut at " + t);
    const { widthSegments: n, heightSegments: m } = geometry.parameters;
    for (let j = 0; j <= m; j++) {
      actual.fromBufferAttribute(geometry.attributes.position, (n + 1) * j);
      sword.worldToLocal(actual);
      const u = actual.x / length;
      assert.ok(u > 0.046 && u <= 1.000001);
      const shape = profile(u);
      assert.ok(
        Math.hypot(actual.y - shape.back + shape.width, actual.z) < 1e-5,
        "return edge at " + t,
      );
    }
    const { lead, tail } = current(t, opts.linger);
    for (let i = 0; i <= n; i += 11) {
      const s = lead - ((lead - tail) * i) / n;
      const pt = flowFrame(s, t, section()).p;
      actual.fromBufferAttribute(geometry.attributes.position, i);
      assert.ok(actual.distanceTo(pt) < 1e-5, "seam at " + t);
      pose(s, sword);
      tip
        .set(length, profile(1).back, 0)
        .applyQuaternion(sword.quaternion)
        .add(sword.position);
      assert.ok(
        tip.distanceTo(pt) < (i === 0 ? 1e-6 : 0.98),
        "off path at " + s,
      );
    }
  };
  const options = [
    defaults,
    ...[0, 1].map((i) =>
      Object.fromEntries(
        Object.entries(limits).map(([key, range]) => [key, range[i]]),
      ),
    ),
  ];
  read(3.71, defaults);
  const reference = geometry.attributes.position.array.slice();
  for (const v of options)
    for (let i = 0; i <= 123; i++) read(3.073 + i / 60, v);
  read(liftOff, defaults);
  read(3.71, defaults);
  assert.deepEqual(reference, geometry.attributes.position.array);
  for (const t of [0, 1.02, 2.8, 5.66, 6.97]) {
    trail.draw(t, defaults);
    assert.equal(trail.mesh.visible, false);
  }
  trail.dispose();
  trail.mesh.traverse((node) => {
    node.geometry.dispose();
    node.material.dispose();
  });
});

test("the surge keeps an orthonormal frame from the rising current to immersion", () => {
  const plane = section(),
    v = new T.Vector3();
  let last;
  for (let i = 384; i <= 687; i++) {
    const t = i / 120;
    const { lead, tail } = current(t);
    if (tail >= lead - 0.007) continue;
    for (let j = 0; j <= 48; j++) {
      const s = tail + ((lead - tail) * j) / 48;
      const { forward, up, across, p, r } = flowFrame(s, t, plane, j === 48);
      for (const axis of [forward, up, across])
        assert.ok(Math.abs(axis.length() - 1) < 1e-7);
      assert.ok(v.crossVectors(forward, up).distanceTo(across) < 1e-7);
      assert.ok(Number.isFinite(p.lengthSq()) && r > 0);
      if (j === 48) {
        if (last)
          assert.ok(last.distanceTo(p) < 0.254, "position jump at " + t);
        last = p.clone();
      }
    }
  }
});

test("the breaking wave and wake are deterministic after rewinding the dive", () => {
  const seconds = { value: 0 },
    river = surge(seconds);
  const snapshot = (t) => {
    seconds.value = t;
    river.draw(t, defaults);
    river.group.updateMatrixWorld(true);
    const sample = [];
    river.group.traverseVisible((node) => {
      sample.push(...node.matrixWorld.elements);
      if (!node.isMesh) return;
      const { position, normal } = node.geometry.attributes;
      if (normal) assert.ok(normal.array.every(Number.isFinite));
      assert.ok(position.array.every(Number.isFinite));
      for (let i = 1; i < position.count; i += 139)
        sample.push(position.getX(i), position.getY(i), position.getZ(i));
      if (node.isInstancedMesh)
        sample.push(...node.instanceMatrix.array.slice(0, 16 * node.count));
    });
    assert.ok(sample.every(Number.isFinite));
    return sample;
  };
  const crest = snapshot(4.13);
  for (const t of [
    3.18, 3.254, 3.546, 3.742, 4.415, 4.67, 5.03, 5.14, 5.264, 5.47, 5.68,
  ]) {
    snapshot(t);
  }
  assert.deepEqual(snapshot(4.13), crest);
  for (const t of [0, 1.97, 3.13, 5.79, cycle])
    assert.equal(snapshot(t).length, 0);
  river.dispose();
  const resources = new Set();
  river.group.traverse((node) => {
    if (node.isMesh) {
      resources.add(node.geometry);
      resources.add(node.material);
    }
  });
  for (const resource of resources) resource.dispose();
});

test("the breaking lip and spray are bounded by the lake at every playback frame", () => {
  const foam = whitewater();
  const matrix = new T.Matrix4();
  const sample = new T.Vector3();
  const read = (t, params) => {
    foam.draw(t, params);
    let sheets = 0,
      drops = 0;
    const snapshot = [];
    foam.group.traverseVisible((mesh) => {
      if (!mesh.isMesh) return;
      if (mesh.isInstancedMesh) {
        for (let j = 0; j < mesh.count; j++) {
          mesh.getMatrixAt(j, matrix);
          sample.setFromMatrixPosition(matrix);
          assert.ok(aboveLake(sample.y, sample.z) >= -1e-5);
          if (!j) snapshot.push(...matrix.elements);
        }
        drops += mesh.count;
      } else {
        const points = mesh.geometry.attributes.position;
        for (let j = 0; j < points.count; j++) {
          sample.fromBufferAttribute(points, j);
          assert.ok(aboveLake(sample.y, sample.z) >= -1e-5);
          if (j % 131 === 0) snapshot.push(...sample.toArray());
        }
        sheets++;
      }
    });
    if (t > 3.91 && t < 5.07) assert.ok(sheets > 0 && drops > 0);
    return snapshot;
  };
  const base = read(4.96, defaults);
  for (const values of [
    defaults,
    ...[0, 1].map((i) =>
      Object.fromEntries(
        Object.entries(limits).map(([key, pair]) => [key, pair[i]]),
      ),
    ),
  ]) {
    for (let frame = 202; frame <= 328; frame++) read(frame / 60, values);
  }
  assert.deepEqual(read(0, defaults), []);
  assert.deepEqual(read(4.96, defaults), base);
  foam.dispose();
  foam.group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
});

test("every released bead originates on the real cutting edge and survives rewinding", () => {
  const sword = new T.Group(),
    p = new T.Vector3();
  const snapshot = thrownSpray();
  assert.deepEqual(thrownSpray(), snapshot);
  let early = 0,
    late = 0;
  for (const { p: birth, v, t } of snapshot) {
    pose(t, sword);
    p.copy(birth);
    sword.worldToLocal(p);
    const u = p.x / length;
    assert.ok(u > 0.046 && u <= 1.000001);
    const shape = profile(u);
    assert.ok(Math.hypot(p.y - shape.back + shape.width, p.z) < 1e-5);
    assert.ok(Number.isFinite(v.lengthSq()) && v.lengthSq() > 0);
    if (t < 3) early++;
    if (t > liftOff) late++;
  }
  assert.ok(early > 0 && late > 0);
  const foam = droplets(),
    matrix = new T.Matrix4(),
    threads = castOff();
  for (const spray of [defaults.spray, ...limits.spray]) {
    let hits = 0,
      loose = 0;
    for (let f = 307; f <= 432; f++) {
      const t = f / 60;
      foam.draw({ t, params: { ...defaults, spray } });
      threads.draw(t, defaults);
      hits += foam.rings.count;
      if (t > 5.34) loose += foam.mesh.count;
      for (let k = 0; k < foam.mesh.count; k++) {
        foam.mesh.getMatrixAt(k, matrix);
        p.setFromMatrixPosition(matrix);
        assert.ok(aboveLake(p.y, p.z) >= -1e-5, "below lake " + t);
      }
      if (t > 5.28 && t < 5.59) assert.ok(threads.group.visible);
      // The line lets go of the tip while free beads are still in flight.
      if (t > 5.6 && t < 5.84) {
        assert.ok(!threads.group.children.at(-1).visible);
        if (t > 5.66) assert.ok(!threads.group.visible);
        assert.ok(foam.mesh.count > 0);
      }
      if (t > 6.9)
        assert.ok(
          !threads.group.visible && !foam.mesh.count && !foam.rings.count,
        );
    }
    assert.ok(hits > 0 && loose > 0);
  }
  foam.dispose();
  for (const mesh of [foam.mesh, foam.rings, ...threads.group.children]) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test("the wrist turn never snaps and its motion is continuous across the loop", () => {
  const sword = new T.Group(),
    p = new T.Vector3(),
    q = new T.Quaternion();
  for (let i = 0; i <= 120 * cycle; i++) {
    pose(i / 120, sword);
    if (i) {
      assert.ok(
        q.angleTo(sword.quaternion) < 0.125,
        "abrupt spin at " + i / 120,
      );
      assert.ok(
        p.distanceTo(sword.position) < 0.209,
        "abrupt move at " + i / 120,
      );
    }
    p.copy(sword.position);
    q.copy(sword.quaternion);
  }
  pose(0, sword);
  assert.ok(p.distanceTo(sword.position) < 1e-6);
  assert.ok(q.angleTo(sword.quaternion) < 1e-6);
});
