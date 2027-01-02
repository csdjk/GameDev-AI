import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const { createPerformance } = await vite.ssrLoadModule("/website/animation/index.ts");
const { FPS, LAUNCH, HIT, BRAKE, LATCH } = await vite.ssrLoadModule("/skills/thunder-flash/src/pose.ts");
const { BLADE, GRIP, spineY } = await vite.ssrLoadModule("/skills/thunder-flash/src/katana.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));

// Load through the public registry, replacing only the GLB transport.
function offline(t) {
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    assert.equal(url, "/models/Quinn.glb");
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  t.mock.method(globalThis, "fetch", () => assert.fail("an isolated motion requested another asset"));
}

const position = node => node.getWorldPosition(new T.Vector3());
const matrices = take => {
  const skin = take.root.getObjectByName("SKM_Quinn_Simple_LOD2");
  return [...skin.skeleton.bones, take.blade, take.sheath].map(node => node.matrixWorld.clone());
};

function assertPlaced(take, expected, placement) {
  matrices(take).forEach((actual, i) => {
    const target = expected[i].clone().premultiply(placement);
    assert.ok(
      actual.elements.every((v, j) => Math.abs(v - target.elements[j]) < 1e-6),
      "misplaced joint or prop " + i,
    );
  });
}

test("Thunderclap draws once, leaves the floor in the dash and locks both feet after braking", async t => {
  offline(t);
  const take = await createPerformance("quinn", "thunder-flash");
  t.after(take.dispose);
  const { root, blade, sheath, duration, floor, bounds } = take;
  const skin = root.getObjectByName("SKM_Quinn_Simple_LOD2");
  const joint = name => position(root.getObjectByName(name));
  // Opposing curled finger joints measure the grip independently of the hand solver.
  const grip = side => joint("middle_01_" + side).lerp(joint("ring_03_" + side), 0.5);
  const toes = () => [joint("ball_l"), joint("ball_r")];
  const start = matrices(take),
    origin = joint("pelvis");
  const box = new T.Box3();
  let stance,
    airborne = false,
    jumps = 0,
    peak = 0,
    previousX = origin.x;
  let drawn = false,
    draws = 0,
    forward = false,
    returning = false;
  for (let frame = 0; frame <= duration * FPS; frame += 0.5) {
    take.sample(frame / FPS);
    const at = " at frame " + frame;
    skin.skeleton.update();
    box.setFromObject(skin, true);
    const gap = box.min.y - floor;
    assert.ok(gap > -0.005, "body penetrated floor" + at);
    assert.ok(bounds.containsBox(box.expandByObject(blade, true).expandByObject(sheath, true)), "clipped" + at);
    if (gap > 0.015) {
      if (!airborne) ++jumps;
      assert.ok(frame > LAUNCH && frame < BRAKE, "unintended lift" + at);
    }
    airborne = gap > 0.015;
    peak = Math.max(peak, gap);
    const hip = joint("pelvis");
    if (frame >= LAUNCH && frame <= BRAKE) assert.ok(hip.x <= previousX + 0.001, "dash reversed" + at);
    previousX = hip.x;
    if (frame === LAUNCH || frame === BRAKE) assert.ok(hip.y < origin.y * 0.8, "upright at push or stop" + at);
    // Both feet settle for the charge and again after the skid.
    if ((frame >= LAUNCH / 2 && frame <= LAUNCH) || (frame >= BRAKE + 5 && frame <= LATCH)) {
      stance ??= toes();
      toes().forEach((toe, i) => assert.ok(toe.distanceTo(stance[i]) < 0.005, "sliding foot" + at));
    } else stance = undefined;
    assert.ok(grip("r").distanceTo(blade.localToWorld(new T.Vector3(-GRIP, 0, 0))) < 0.03, "lost hilt" + at);
    assert.ok(grip("l").distanceTo(sheath.localToWorld(new T.Vector3(0.104, 0, 0))) < 0.03, "lost sheath" + at);
    const mouth = blade.worldToLocal(position(sheath));
    const open = mouth.length() > BLADE / 2;
    if (open && !drawn) ++draws;
    drawn = open;
    if (frame === 0 || frame >= LATCH) {
      assert.ok(
        mouth.length() < 0.002 && blade.quaternion.angleTo(sheath.quaternion) < 0.01,
        "guard not seated" + at,
      );
    }
    if (frame <= LAUNCH + 2 || frame >= LATCH - 10) {
      assert.ok(Math.hypot(mouth.z, mouth.y - spineY(mouth.x / BLADE)) < 0.01, "blade missed mouth" + at);
    }
    if (airborne) {
      const tip = blade.localToWorld(new T.Vector3(BLADE, spineY(1), 0));
      const reach = tip.x - position(blade).x;
      if (reach < -BLADE * 0.7 && mouth.length() > BLADE) forward = true;
      if (forward && reach > BLADE * 0.6) returning = true;
    }
  }
  assert.equal(draws, 1);
  assert.equal(jumps, 1);
  assert.ok(peak > 0.1 && returning, "missing airborne slash and follow-through");
  const travel = joint("pelvis").sub(origin);
  assert.ok(travel.x < -5 && Math.abs(travel.z) < 1.5, "expected a single lateral dash");
  assertPlaced(take, start, new T.Matrix4().makeTranslation(travel));
});

test("the coiled draw loads the lead leg without sliding the feet or moving the hit", async t => {
  offline(t);
  const take = await createPerformance("quinn", "thunder-flash");
  t.after(take.dispose);
  const joint = name => position(take.root.getObjectByName(name));
  const feet = () => [joint("ball_l"), joint("ball_r")];
  take.sample(56 / FPS);
  const original = matrices(take);
  const hip = joint("pelvis");
  const planted = feet();
  take.sampleDraw(56 / FPS);
  assert.ok(joint("pelvis").x < hip.x - 0.15);
  assert.ok(joint("pelvis").y < hip.y - 0.05);
  for (let f = 50; f <= LAUNCH; f += 0.25) {
    take.sampleDraw(f / FPS);
    feet().forEach((foot, i) => assert.ok(foot.distanceTo(planted[i]) < 0.001));
  }
  for (const f of [HIT, BRAKE, LATCH]) {
    take.sample(f / FPS);
    const shared = matrices(take);
    take.sampleDraw(f / FPS);
    assert.deepEqual(matrices(take), shared);
  }
  take.sample(56 / FPS);
  assert.deepEqual(matrices(take), original);
});

test("the tip strikes the capsule and clears it while the incision stays still until the latch", async t => {
  offline(t);
  const { createReceiver } = await vite.ssrLoadModule("/skills/thunder-flash/src/receiver.ts");
  const take = await createPerformance("quinn", "thunder-flash");
  t.after(take.dispose);
  const target = createReceiver(take);
  t.after(target.dispose);
  const { body } = target;
  const { radius, height } = body.geometry.parameters;
  assert.equal(body.material.color.getHex(), 0xffffff);
  assert.equal(body.material.map, null);
  const ground = v => v.setY(0);
  const seat = ground(body.position.clone());
  const hipAt = frame => {
    take.sample(frame / FPS);
    return ground(position(take.root.getObjectByName("pelvis")));
  };
  const lane = new T.Line3(hipAt(LAUNCH), hipAt(BRAKE));
  assert.ok(lane.start.distanceTo(seat) > 4 && lane.end.distanceTo(seat) > 4, "insufficient run-up or exit");
  assert.ok(lane.closestPointToPoint(seat, true, new T.Vector3()).distanceTo(seat) < 0.01, "off-axis target");
  const rest = body.matrixWorld.clone();
  function sample(f) {
    take.sample(f / FPS);
    target.sample(f, true);
    const tip = body.worldToLocal(take.blade.localToWorld(new T.Vector3(BLADE, spineY(1), 0)));
    const closest = new T.Vector3(0, T.MathUtils.clamp(tip.y, 0, height), 0);
    return { gap: tip.distanceTo(closest) - radius, x: position(take.root.getObjectByName("pelvis")).x };
  }
  for (let f = LAUNCH; f < HIT; f += 0.25) {
    assert.ok(sample(f).gap > 0, "early contact");
    assert.deepEqual(body.matrixWorld, rest);
  }
  const strike = sample(HIT);
  assert.ok(Math.abs(strike.gap) < 1e-6, "visible gap at the flash");
  const held = sample(HIT + 1);
  assert.ok(Math.abs(held.x - strike.x) < 0.2 && held.x - sample(HIT + 2).x > 2);
  assert.ok(body.castShadow && body.receiveShadow);
  const skin = take.root.getObjectByName("SKM_Quinn_Simple_LOD2");
  const point = new T.Vector3();
  for (let f = HIT; f <= LATCH; f += 0.25) {
    target.sample(f, true);
    assert.deepEqual(body.matrixWorld, rest, "the target flinched at " + f);
    assert.ok(body.visible && target.seam.visible && !target.upper.visible && !target.lower.visible);
    if (f < 61 || f > 62.5) continue;
    take.sample(f / FPS);
    skin.skeleton.update();
    for (let i = 0; i < skin.geometry.attributes.position.count; i++) {
      skin.getVertexPosition(i, point).applyMatrix4(skin.matrixWorld).sub(body.position);
      point.y -= T.MathUtils.clamp(point.y, 0, height);
      assert.ok(point.length() > radius, "fighter crossed the planted capsule at " + f);
    }
  }
});

test("the incision follows the swept cutting edge inside the capsule, not just the first point", async t => {
  offline(t);
  const { createReceiver } = await vite.ssrLoadModule("/skills/thunder-flash/src/receiver.ts");
  const { profile } = await vite.ssrLoadModule("/skills/tide-cut/src/blade.ts");
  const { length } = await vite.ssrLoadModule("/skills/tide-cut/src/motion.ts");
  const take = await createPerformance("quinn", "thunder-flash");
  t.after(take.dispose);
  const target = createReceiver(take);
  t.after(target.dispose);
  const { body, plane, rim, trailAt, front } = target;
  const { radius, height } = body.geometry.parameters;
  const midpoint = new T.Vector3(0, height / 2, 0);
  assert.ok(Math.abs(plane.distanceToPoint(midpoint)) < 0.02, "the cut should bisect the target");
  assert.ok(target.contact.y < body.position.y + midpoint.y, "contact should start on the low side");
  const p = new T.Vector3();
  let count = 0,
    squaredError = 0,
    peakError = 0;
  // Resample the forged blade's outer band at a different resolution.
  for (let k = 0; k <= 160; k++) {
    take.sample((HIT + k / 80) / FPS);
    for (let i = 0; i <= 200; i++) {
      const u = i / 200;
      const { back, width } = profile(u);
      p.set(BLADE * u, ((back - width) * BLADE) / length, 0);
      p.applyMatrix4(take.blade.matrixWorld).sub(body.position);
      const dy = p.y - T.MathUtils.clamp(p.y, 0, height);
      if (Math.hypot(p.x, dy, p.z) > radius) continue;
      const distance = Math.abs(plane.distanceToPoint(p));
      squaredError += distance ** 2;
      peakError = Math.max(peakError, distance);
      count++;
    }
  }
  assert.ok(count > 1000 && Math.sqrt(squaredError / count) < 0.024 && peakError < 0.08);
  assert.ok(plane.normal.x > 0 && plane.normal.y > 0, "the rising cut must be higher on the left");
  assert.ok(Math.atan2(plane.normal.x, plane.normal.y) > Math.PI / 12, "lost the diagonal");
  for (const point of rim) assert.ok(Math.abs(plane.distanceToPoint(p.copy(point).sub(body.position))) < 1e-5);
  for (const dx of [-radius, 0, radius]) {
    assert.ok(Math.abs(plane.distanceToPoint(trailAt(front.x + dx, p).sub(body.position))) < 1e-5);
  }
  for (let x = -7; x <= 4.6; x += 0.1) assert.ok(trailAt(x, p).y > 0.15, "submerged trail");
  // Same first contact, different wrist motion during the cut.
  const lowerStroke = createReceiver({
    blade: take.blade,
    sample(seconds) {
      take.sample(seconds);
      take.blade.matrixWorld.elements[13] -= (seconds * FPS - HIT) * 0.06;
    },
  });
  t.after(lowerStroke.dispose);
  assert.ok(target.contact.equals(lowerStroke.contact));
  assert.ok(plane.normal.angleTo(lowerStroke.plane.normal) > 0.05);
});

test("both cut faces meet the same seam and the upper half slides downhill, falls and lands flat", async t => {
  offline(t);
  const { createReceiver } = await vite.ssrLoadModule("/skills/thunder-flash/src/receiver.ts");
  const take = await createPerformance("quinn", "thunder-flash");
  t.after(take.dispose);
  const target = createReceiver(take);
  t.after(target.dispose);
  const { body, upper, lower, plane, fall } = target;
  const start = body.matrixWorld.clone();
  const v = new T.Vector3();
  assert.ok(Math.abs(plane.distanceToPoint(target.contact.clone().sub(body.position))) < 1e-6);
  for (const [part, sign] of [
    [upper, 1],
    [lower, -1],
  ]) {
    const { position, normal } = part.geometry.attributes;
    const n = new T.Vector3();
    let sealed = 0;
    for (let i = 0; i < position.count; i++) {
      const side = sign * plane.distanceToPoint(v.fromBufferAttribute(position, i));
      assert.ok(side > -1e-5);
      if (Math.abs(side) < 1e-5 && sign * n.fromBufferAttribute(normal, i).dot(plane.normal) < -0.999) sealed++;
    }
    assert.ok(sealed > 20, "open or inverted cut face");
    assert.ok(part.castShadow && part.receiveShadow);
  }
  const box = new T.Box3();
  const at = f => {
    target.sample(f, true);
    assert.ok(!body.visible && upper.visible && lower.visible && !target.seam.visible);
    assert.deepEqual(lower.matrixWorld, start);
    return box.setFromObject(upper, true).min.y;
  };
  const downhill = new T.Vector3(0, -1, 0).projectOnPlane(plane.normal).normalize();
  const lowLip = Math.min(...target.rim.map(point => point.y));
  assert.ok(Math.abs(at(112) - lowLip) < 0.02 && upper.position.x > lower.position.x);
  at(117);
  const travel = upper.position.clone().sub(lower.position);
  assert.ok(
    travel.y < 0 && travel.dot(downhill) > 0.15 && travel.angleTo(downhill) < 1e-5,
    "cap left the cut plane",
  );
  const sliding = upper.matrixWorld.clone();
  at(112);
  const previous = box.getCenter(new T.Vector3());
  for (let f = 112; f <= 144; f += 0.125) {
    assert.ok(at(f) > -1e-5, "ground penetration at " + f);
    assert.ok(box.getCenter(v).distanceTo(previous) < 0.03, "discontinuity at " + f);
    previous.copy(v);
  }
  assert.ok(fall.impactFrame < fall.settleFrame && fall.settleFrame < 143);
  assert.ok(at(fall.impactFrame - 0.25) > 0.02);
  assert.ok(Math.abs(at(fall.impactFrame)) < 1e-5 && Math.abs(at(fall.settleFrame)) < 1e-5);
  assert.ok(Math.abs(at(143)) < 1e-5 && box.min.x > new T.Box3().setFromObject(lower, true).max.x);
  assert.ok(
    plane.normal.clone().applyQuaternion(upper.quaternion).y > 0.999,
    "cut face should rest on the floor",
  );
  target.sample(131, false);
  assert.ok(!target.root.visible);
  at(117);
  assert.deepEqual(upper.matrixWorld, sliding);
  target.sample(0, true);
  assert.ok(body.visible && !target.seam.visible && !upper.visible && !lower.visible);
});

test("a dropped display frame keeps the contact readable without delaying audio or changing seeks", async t => {
  offline(t);
  const { createDemo } = await vite.ssrLoadModule("/skills/thunder-flash/src/index.ts");
  const scene = new T.Scene();
  const prev = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: false });
  t.after(() => {
    if (prev === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = prev;
  });
  let pass;
  const demo = await createDemo({ scene, setPostEffect: fn => (pass = fn) });
  const hip = scene.getObjectByName("pelvis");
  const sample = time => {
    demo.update(time);
    return position(hip).x;
  };
  const hit = sample((HIT + 0.25) / FPS);
  const after = sample((HIT + 2) / FPS);
  const time = demo.timeline.advance((HIT - 1) / FPS, 3 / FPS);
  assert.ok(Math.abs(time * FPS - (HIT + 2)) < 1e-6);
  assert.ok(hit > after);
  assert.ok(Math.abs(sample(time) - hit) < 1e-9);
  assert.ok(Math.abs(sample(time) - after) < 1e-9, "seek repeated the flash");
  assert.ok(Math.abs(sample(demo.timeline.advance(time - 0.5, 0.5)) - after) < 1e-9, "stale hit on resume");
  sample(0);
  const color = new T.Texture();
  assert.equal(pass(color, null, 1, 1, new T.Matrix4()), color, "post-effect active at rest");
  demo.dispose();
  assert.equal(pass, undefined);
  assert.equal(scene.children.length, 0);
});

test("all three discharge styles seek and switch at the same pose without stale strokes", async t => {
  offline(t);
  const { createDemo } = await vite.ssrLoadModule("/skills/thunder-flash/src/index.ts");
  const scene = new T.Scene();
  const prev = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: false });
  t.after(() => {
    if (prev === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = prev;
  });
  const demo = await createDemo({ scene, setPostEffect() {} });
  t.after(demo.dispose);
  const ink = scene.getObjectByName("Discharge").geometry;
  const hip = scene.getObjectByName("pelvis");
  function strokes(frame) {
    demo.update(frame / FPS);
    const buffer = ink.getAttribute("a").data;
    assert.ok(ink.instanceCount <= buffer.count);
    const sample = buffer.array.slice(0, ink.instanceCount * buffer.stride);
    assert.ok(sample.every(Number.isFinite));
    return sample;
  }
  const frames = [52, 56, HIT, 62.5, 64, 69, LATCH + 1];
  const initial = frames.map(f => ({ lines: strokes(f), pose: hip.matrixWorld.clone() }));
  demo.set({ style: "refined" });
  const refined = frames.map(strokes);
  assert.notDeepEqual(refined[0], initial[0].lines);
  assert.notDeepEqual(refined[4], initial[4].lines);
  assert.deepEqual(refined.at(-1), initial.at(-1).lines);
  demo.set({ style: "beam" });
  const focused = frames.map(strokes);
  assert.notDeepEqual(focused[4], refined[4]);
  assert.deepEqual(focused.at(-1), refined.at(-1));
  const beam = scene.getObjectByName("Thunder beam");
  const dust = scene.getObjectByName("Breath and dust");
  strokes(64);
  const rolling = dust.geometry;
  assert.ok(beam.visible);
  demo.set({ form: "six" });
  const onSwitch = strokes(67);
  demo.set({ style: "refined" });
  assert.deepEqual(strokes(67), onSwitch);
  assert.ok(!beam.visible && dust.geometry !== rolling);
  demo.set({ form: "first" });
  // At full density the wake shares its stroke buffer with all the target sparks.
  for (const style of ["refined", "beam"]) {
    for (const target of [true, false]) {
      demo.set({ style, branches: 1.6, boltWidth: 1.5, target });
      for (let f = 39; f < 93; f += 0.25) strokes(f);
    }
  }
  demo.set({ branches: 1, boltWidth: 1, target: true });
  for (let i = frames.length - 1; i >= 0; --i) {
    demo.set({ style: "beam" });
    assert.deepEqual(strokes(frames[i]), focused[i]);
    assert.deepEqual(hip.matrixWorld, initial[i].pose);
    demo.set({ style: "refined" });
    assert.deepEqual(strokes(frames[i]), refined[i]);
    assert.deepEqual(hip.matrixWorld, initial[i].pose);
    demo.set({ style: "original" });
    assert.deepEqual(strokes(frames[i]), initial[i].lines);
  }
});

test("every form can be replayed at full branching on one rig with one timed contact", async t => {
  offline(t);
  const { createDemo } = await vite.ssrLoadModule("/skills/thunder-flash/src/index.ts");
  const { edgePoint } = await vite.ssrLoadModule("/skills/thunder-flash/src/katana.ts");
  const { shots } = await vite.ssrLoadModule("/skills/thunder-flash/src/camera.ts");
  const { controls } = JSON.parse(await readFile("skills/thunder-flash/entry.json", "utf8"));
  const forms = controls.find(c => c.key === "form").options.map(o => o.value);
  assert.deepEqual(forms, Object.keys(shots));
  const scene = new T.Scene();
  const prev = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: false });
  t.after(() => {
    if (prev === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = prev;
  });
  const demo = await createDemo({ scene, setPostEffect() {} });
  const ink = scene.getObjectByName("Discharge").geometry;
  const blade = scene.getObjectByName("Katana");
  const contact = () => edgePoint(1).applyMatrix4(blade.matrixWorld);
  demo.set({ style: "refined", branches: 1.6, boltWidth: 1.5, sparks: 1.6, dust: 1.45 });
  demo.update(HIT / FPS);
  const target = contact();
  const stamps = new Map();
  const ready = { first: 56, six: 18, eight: 15, godspeed: 56, rice: 18, swarm: 14,
    distant: 21, heat: 15, burst: 21, dragon: 46 };
  const hip = scene.getObjectByName("pelvis");
  for (const form of forms) {
    const prep = ready[form] / FPS;
    demo.set({ form, stance: "classic" });
    demo.update(prep);
    const oldHeight = position(hip).y;
    const oldFeet = ["ball_l", "ball_r"].map(name => position(scene.getObjectByName(name)));
    demo.set({ stance: "loaded" });
    demo.update(prep);
    assert.ok(position(hip).y < oldHeight - 0.04, form + " failed to load the front knee");
    for (const [i, name] of ["ball_l", "ball_r"].entries()) {
      assert.ok(position(scene.getObjectByName(name)).distanceTo(oldFeet[i]) < 0.005, form + " lost the plant");
    }
    for (let f = 0; f < 144; f += 0.5) {
      demo.update(f / FPS);
      const buffer = ink.getAttribute("a").data;
      assert.ok(ink.instanceCount <= buffer.count, form + " exceeded the stroke capacity");
      if (f === HIT) assert.ok(contact().distanceTo(target) < 1e-6, form + " missed the target");
      if (f === 51.5) stamps.set(form, buffer.array.slice(0, ink.instanceCount * buffer.stride));
    }
  }
  for (const form of forms.reverse()) {
    demo.set({ form, stance: "classic" });
    demo.update(27 / FPS);
    demo.set({ stance: "loaded" });
    demo.update(51.5 / FPS);
    const buffer = ink.getAttribute("a").data;
    assert.deepEqual(buffer.array.slice(0, ink.instanceCount * buffer.stride), stamps.get(form), form);
    assert.equal(scene.getObjectByName("Katana"), blade);
  }
  demo.dispose();
  assert.equal(scene.children.length, 0);
});

test("the registered draw is seekable, independently placeable and releases its owned resources", async t => {
  offline(t);
  const first = await createPerformance("quinn", "thunder-flash");
  const other = await createPerformance("quinn", "thunder-flash");
  t.after(other.dispose);
  const stage = new T.Group(),
    owned = new Set();
  stage.add(first.root);
  first.root.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [node.material].flat()) owned.add(material);
    if (!node.isSkinnedMesh) owned.add(node.geometry);
    else if (!node.userData.quinnOutline) {
      node.skeleton.computeBoneTexture();
      owned.add(node.skeleton.boneTexture);
    }
  });
  for (const resource of owned) resource.addEventListener("dispose", () => owned.delete(resource));
  const frames = [0, LAUNCH - 2, LAUNCH + 2.75, BRAKE - 4, BRAKE + 6, LATCH - 3, LATCH];
  const expected = frames.map(f => {
    first.sample(f / FPS);
    return matrices(first);
  });
  const rest = matrices(other);
  stage.position.set(-2, 1, 6);
  stage.rotation.y = 0.54;
  first.root.position.set(4, 0, 1);
  first.root.rotation.y = -0.72;
  first.root.scale.setScalar(0.61);
  stage.updateMatrixWorld(true);
  const placement = first.root.matrixWorld.clone();
  for (let i = frames.length - 1; i >= 0; i--) {
    first.sample(frames[i] / FPS);
    assertPlaced(first, expected[i], placement);
  }
  first.dispose();
  assert.equal(stage.children.length, 0);
  assert.equal(owned.size, 0, "retained skeleton, material or prop");
  assert.deepEqual(matrices(other), rest);
  other.sample(frames[2] / FPS);
  assert.deepEqual(matrices(other), expected[2]);
});

test("the follow camera reveals the target on launch and keeps the hit in view", async t => {
  offline(t);
  const { home, makeShot } = await vite.ssrLoadModule("/skills/thunder-flash/src/camera.ts");
  const { createReceiver } = await vite.ssrLoadModule("/skills/thunder-flash/src/receiver.ts");
  const actor = await createPerformance("quinn", "thunder-flash");
  t.after(actor.dispose);
  const target = createReceiver(actor);
  t.after(target.dispose);
  const render = makeShot();
  const v = new T.Vector3();
  const vertices = target.body.geometry.attributes.position;
  for (const aspect of [390 / 636, 1212 / 1000, 16 / 9, 2560 / 1080, 32 / 9]) {
    const { eye, target: focus, fov } = home(aspect);
    const camera = new T.PerspectiveCamera(fov, aspect, 0.01, 400);
    camera.position.copy(eye);
    camera.lookAt(focus);
    for (const f of [
      0,
      7,
      18,
      35,
      48,
      55,
      58,
      HIT,
      HIT + 2,
      BRAKE,
      109,
      112,
      119,
      123,
      131,
      target.fall.impactFrame,
      target.fall.settleFrame,
      143,
    ]) {
      target.sample(f, true);
      actor.sample(f / FPS);
      render(
        camera,
        focus,
        () => {
          for (let i = 0; i < vertices.count; i++) {
            v.fromBufferAttribute(vertices, i).applyMatrix4(target.body.matrixWorld).project(camera);
            if (f < LAUNCH) assert.ok(v.x < -1, "target in charge shot at " + f);
            else assert.ok(Math.max(Math.abs(v.x), Math.abs(v.y)) < 0.98, "clipped target at " + f);
          }
          if (f >= 109) {
            const hand = position(actor.root.getObjectByName("hand_r")).project(camera);
            assert.ok(Math.abs(hand.x) < 0.96 && Math.abs(hand.y) < 0.96, "sheathing hand out of view");
            const top = target.upper;
            if (!top.visible) return;
            const points = top.geometry.attributes.position;
            for (let j = 0; j < points.count; j++) {
              v.fromBufferAttribute(points, j).applyMatrix4(top.matrixWorld).project(camera);
              assert.ok(Math.max(Math.abs(v.x), Math.abs(v.y)) < 0.98, "cap fell out of view at " + f);
            }
          }
        },
        f,
      );
    }
  }
});

test("the camera holds the charge and dash, then settles once before the blade rises", async () => {
  const { home, makeShot } = await vite.ssrLoadModule("/skills/thunder-flash/src/camera.ts");
  const render = makeShot();
  for (const aspect of [390 / 636, 1212 / 1000, 16 / 9, 32 / 9]) {
    const { eye, target, fov } = home(aspect);
    const camera = new T.PerspectiveCamera(fov, aspect, 0.01, 400);
    camera.position.copy(eye);
    camera.lookAt(target);
    const projection = new T.Matrix4();
    function viewAt(f, withTarget = true) {
      // The host camera is restored after drawing. Inspect the actual view
      // inside the render callback, including fractional playback frames.
      render(
        camera,
        target,
        () => {
          projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        },
        f,
        withTarget,
      );
      return projection.clone();
    }
    const charge = viewAt(0);
    const wide = viewAt(58);
    assert.ok(!wide.equals(charge));
    for (let f = 0; f <= BRAKE; f += 0.25) {
      assert.ok(viewAt(f).equals(f < 57.5 ? charge : wide), "camera moved before braking at " + f);
    }
    const anchor = new T.Vector3(-1.3, 0, 0);
    const screenX = f => anchor.clone().applyMatrix4(viewAt(f)).x;
    let last = screenX(BRAKE);
    for (let f = BRAKE + 0.25; f <= 86; f += 0.25) {
      const x = screenX(f);
      assert.ok(x >= last - 1e-9, "camera reversed during braking at " + f);
      last = x;
    }
    assert.ok(last > screenX(BRAKE) + 0.25);
    for (const withTarget of [true, false]) {
      const finish = viewAt(86, withTarget);
      for (let f = 86; f < 144; f += 0.25) {
        assert.ok(viewAt(f, withTarget).equals(finish), "camera drift during recovery at " + f);
      }
    }
  }
});

test("orbit zoom keeps both grips in view during the crouch and the return", async t => {
  offline(t);
  const { home, makeShot } = await vite.ssrLoadModule("/skills/thunder-flash/src/camera.ts");
  const actor = await createPerformance("quinn", "thunder-flash");
  t.after(() => actor.dispose());
  const render = makeShot();
  for (const aspect of [16 / 9, 390 / 636]) {
    const { eye, target, fov } = home(aspect);
    const camera = new T.PerspectiveCamera(fov, aspect, 0.01, 400);
    camera.position.lerpVectors(target, eye, 0.4);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const original = camera.position.clone();
    for (const f of [36, 112]) {
      actor.sample(f / FPS);
      render(
        camera,
        target,
        () => {
          for (const name of ["hand_l", "hand_r", "head"]) {
            const p = position(actor.root.getObjectByName(name)).project(camera);
            assert.ok(Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95, name + " left the shot at " + f);
          }
        },
        f,
      );
      assert.deepEqual(camera.position, original);
    }
  }
});
