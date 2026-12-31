import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
const load = (path) => vite.ssrLoadModule("/skills/crimson-cross/" + path + ".ts");
const { choreography, BLADE_LENGTH } = await load("src/choreography");
const { bakeClip } = await load("src/clip");
const { beats, DURATION, FPS, HIT, OPENING, playbackTime, scoreFrame } = await load("src/score");
const { rupture } = await load("src/rift");
const { sweeps } = await load("src/sweeps");
const { embers } = await load("src/embers");
const { cinema } = await load("examples/shot");
const { resolveLayout } = await vite.ssrLoadModule("/website/rendering/layout.ts");
const { disposeTree } = await load("src/art");
const { weapon } = await load("src/weapon");

async function actor() {
  const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
  return (await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "")).scene;
}

test("gallery playback shares the combo clock and returns the orbit even after an interrupted draw", async (t) => {
  const { createDemo } = await load("src/index");
  const path = new URL("../../website/public/models/Quinn.glb", import.meta.url);
  const model = "data:model/gltf-binary;base64," + (await readFile(path)).toString("base64");
  const preference = new EventTarget();
  const saved = new Map(["location", "matchMedia", "ProgressEvent"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    T.DefaultLoadingManager.setURLModifier(undefined);
    for (const [key, old] of saved) {
      if (old) Object.defineProperty(globalThis, key, old);
      else delete globalThis[key];
    }
  });
  globalThis.location = new URL("https://example.test/");
  globalThis.matchMedia = () => preference;
  globalThis.ProgressEvent ??= class extends Event {};
  T.DefaultLoadingManager.setURLModifier(url => url.endsWith("/models/Quinn.glb") ? model : url);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(43, 0.5);
  const ground = new T.Color(0x112233);
  scene.background = ground;
  let draws = 0;
  let post;
  const renderer = { compile(root, cam, host) {
    assert.equal(root.parent, scene);
    assert.equal(cam, camera);
    assert.equal(host, scene);
  } };
  const demo = await createDemo({ scene, camera, renderer, setPostEffect(pass) { post = pass; }, requestDraw() { draws++; } });
  const placement = resolveLayout(demo.layout);
  assert.equal(placement.standard, true);
  assert.equal(placement.groundY, 0);
  assert.equal(scene.background, ground);
  scene.traverse(node => assert.ok(!node.isDirectionalLight && !node.isHemisphereLight));
  const overlay = scene.getObjectByName("Sword light and ground fracture");
  assert.equal(overlay.material.transparent, true);
  assert.equal(overlay.material.depthWrite, false);
  const entry = JSON.parse(await readFile(new URL("../../skills/crimson-cross/entry.json", import.meta.url)));
  const defaults = Object.fromEntries(entry.controls.map(c => [c.key, c.default]));
  demo.set(defaults);
  assert.equal(demo.timeline.duration, DURATION);
  assert.ok(Math.abs(demo.timeline.advance(DURATION - 0.1, 0.15) - 0.05) < 1e-8);
  demo.set({ ...defaults, playRate: 0.25, shot: "wide" });
  assert.equal(demo.timeline.advance(0, 1), 0.25);
  const target = new T.Vector3(0.2, 0.1, -0.5);
  camera.position.copy(demo.homeOffset).multiplyScalar(2.8).add(target);
  camera.lookAt(target);
  const before = camera.clone();
  demo.update(playbackTime(HIT + 3));
  assert.throws(() => demo.renderShot(camera, target, draw => {
    assert.equal(draw, undefined, "the studio renders the scene");
    assert.notDeepEqual(camera.position.toArray(), before.position.toArray());
    throw Error("interrupted");
  }), /interrupted/);
  equalPoint(camera.position, before.position, "camera");
  assert.deepEqual(camera.quaternion.toArray(), before.quaternion.toArray());
  assert.equal(camera.zoom, before.zoom);
  assert.deepEqual(camera.projectionMatrix, before.projectionMatrix);
  demo.update(0);
  const color = new T.Texture();
  demo.renderShot(camera, target, () => assert.equal(post(color), color, "no impact pass during the opening"));
  demo.dispose();
  assert.equal(post, undefined);
  assert.equal(scene.background, ground);
  assert.equal(scene.children.length, 0);
  const prev = draws;
  preference.dispatchEvent(new Event("change"));
  assert.equal(draws, prev);
});

function equalPoint(a, b, label) {
  assert.ok(a.distanceTo(b) < 0.0001, label + " drifted by " + a.distanceTo(b));
}

test("Quinn's attack keeps support, clears the blade and braces the point through recoil", async () => {
  const body = await actor(),
    rig = choreography(body),
    p = new T.Vector3(),
    local = new T.Matrix4();
  const mesh = body.getObjectByName("SKM_Quinn_Simple_LOD2");
  rig.pose(HIT + 1);
  const mark = rig.tip.clone();
  for (let i = 0; i <= DURATION * FPS * 4; i++) {
    const f = i / 4;
    rig.pose(f);
    assert.ok(Math.abs(rig.tip.distanceTo(rig.grip) - BLADE_LENGTH) < 1e-5);
    assert.ok(rig.tip.y > 0.015, "tip below floor at " + f);
    if (f >= HIT + 0.1 && f <= HIT + 6.5) equalPoint(rig.tip, mark, "strike at " + f);
    local.copy(rig.blade.matrixWorld).invert();
    mesh.skeleton.update();
    let lowest = Infinity;
    for (let n = 0; n < mesh.geometry.attributes.position.count; n++) {
      mesh.getVertexPosition(n, p).applyMatrix4(mesh.matrixWorld);
      lowest = Math.min(lowest, p.y);
      p.applyMatrix4(local);
      if (p.y >= 0.32 && p.y < BLADE_LENGTH && Math.abs(p.x) < 0.098 && Math.abs(p.z) < 0.038)
        assert.fail("skinned surface in blade at " + f);
    }
    assert.ok(lowest > -0.002, "floor penetration at " + f);
    if (f <= 38 || f >= 52.25) assert.ok(lowest < 0.004, "foot lift without a jump at " + f);
    if (f === 45) assert.ok(lowest > 1.1);
  }
});

test("the guard, low lunge and spring share one clock with all four unchanged attacks", async () => {
  const body = await actor();
  const rig = choreography(body);
  const pos = (name) => body.getObjectByName(name).getWorldPosition(new T.Vector3());
  const pose = (tick) => rig.pose(scoreFrame(tick / 60));
  assert.equal(scoreFrame(0), OPENING);
  assert.equal(scoreFrame(DURATION), OPENING);
  assert.deepEqual(beats, [8.45, 18.32, 39.9, 52.8]);
  for (const f of beats) {
    assert.ok(Math.abs(playbackTime(f) - (f + 20) / FPS) < 1e-10);
    assert.ok(Math.abs(scoreFrame(playbackTime(f)) - f) < 1e-10);
  }

  pose(0);
  const start = rig.tip.clone(), lead = pos("index_03_l"), pivot = pos("ball_r");
  assert.ok(pos("pelvis").y > 1.22 && start.y > pos("head").y);
  assert.ok(start.x > rig.grip.x + 1 && lead.y > pos("hand_l").y + 0.16);
  assert.ok(lead.x < pos("head").x - 0.2);
  // Track the grounded ball of the foot, allowing the heel to pivot.
  const plant = pos("ball_l");
  let height = start.y;
  for (let i = 0.25; i <= 31; i += 0.25) {
    pose(i);
    equalPoint(pos("ball_r"), pivot, "turn at " + i);
    if (i <= 6) equalPoint(pos("ball_l"), plant, "guard at " + i);
    if (i > 6) assert.ok(rig.tip.y < height, "point hesitates during the drop at " + i);
    height = rig.tip.y;
  }

  const front = pos("ball_l");
  for (let i = 31; i <= 35; i += 0.25) {
    pose(i);
    equalPoint(pos("ball_l"), front, "lunge at " + i);
    equalPoint(pos("ball_r"), pivot, "support at " + i);
    assert.ok(pos("pelvis").y < 0.65 && rig.tip.y > 0.035 && rig.tip.y < 0.13);
    assert.ok(rig.tip.x < rig.grip.x - 1.4);
    assert.ok(pos("index_03_l").x > pos("calf_l").x + 0.28);
    assert.ok(pos("index_03_l").y > pos("spine_05").y);
  }
  height = rig.tip.y;
  let falling = false;
  for (let i = 35.25; i <= 47; i += 0.25) {
    pose(i);
    equalPoint(pos("ball_r"), pivot, "spring at " + i);
    if (rig.tip.y < height && !falling) {
      assert.ok(i > 43 && i < 46 && height > 3, "short draw at " + i);
      falling = true;
    }
    assert.ok(falling ? rig.tip.y < height : rig.tip.y > height, "extra reversal at " + i);
    height = rig.tip.y;
  }
  assert.ok(falling);
  rig.pose(scoreFrame(DURATION));
  equalPoint(rig.tip, start, "sword at loop");
  equalPoint(pos("index_03_l"), lead, "sword fingers at loop");
});

test("the turn clears the supporting leg and the camera sees the arc into the first sweep", async () => {
  const rig = choreography(await actor());
  const camera = new T.PerspectiveCamera(43, 16 / 9, 0.1, 160);
  const shot = cinema(camera);
  const pos = (name) => rig.actor.getObjectByName(name).getWorldPosition(new T.Vector3());
  for (let i = -48; i <= 47; i += 0.25) {
    const f = scoreFrame(i / 60 + (i < 0 ? DURATION : 0));
    rig.pose(f);
    const left = pos("calf_l"), right = pos("calf_r");
    const across = pos("thigh_l").sub(pos("thigh_r")).normalize();
    assert.ok(left.sub(right).dot(across) > 0.16, "knees cross at " + i);
    if (i < 0) continue;
    shot.aim(f);
    camera.updateMatrixWorld(true);
    const tip = rig.tip.clone().project(camera), hilt = rig.grip.clone().project(camera);
    assert.ok(Math.abs(tip.x) < 0.94 && Math.abs(tip.y) < 0.94, "cropped tip at " + i);
    if (i >= 35) {
      const length = Math.hypot((tip.x - hilt.x) * camera.aspect, tip.y - hilt.y) / 2;
      assert.ok(length > 0.12, "foreshortened draw at " + i);
    }
  }
});

test("the sword hand closes around the wrap, sharing the wrist twist without shifting the cuts", async () => {
  const body = await actor();
  const hand = body.getObjectByName("hand_r");
  const bind = hand.quaternion.clone().invert();
  const forearm = body.getObjectByName("lowerarm_twist_01_r");
  const rig = choreography(body);
  const mesh = body.getObjectByName("SKM_Quinn_Simple_LOD2");
  weapon(rig.blade, { value: 1 });
  // Allow the hilt to roll under the pads at any angle. Both coordinates
  // matter here: a tilted band can project beyond its nominal radius.
  let wrapRadius = 0;
  for (const name of ["Guard", "Inlay"]) {
    const pos = rig.blade.getObjectByName(name).geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i)) < 0.08)
        wrapRadius = Math.max(wrapRadius, Math.hypot(pos.getX(i), pos.getZ(i)));
    }
  }
  assert.ok(Math.abs(wrapRadius - 0.0193) < 1e-6);
  const indices = mesh.geometry.attributes.skinIndex;
  const digits = new Map(["index", "middle", "ring", "pinky"].map((name) => [name, { all: [], pad: [] }]));
  const thumbPad = [],
    indexPad = [];
  const positions = new Map();
  for (let i = 0; i < indices.count; i++) {
    const bone = mesh.skeleton.bones[indices.getX(i)];
    if (!bone.name.endsWith("_r")) continue;
    const group = digits.get(bone.name.split("_")[0]);
    if (!group && !/^(thumb_|hand_r)/.test(bone.name)) continue;
    const v = new T.Vector3();
    positions.set(i, v);
    group?.all.push(v);
    if (bone.name.endsWith("_03_r")) group?.pad.push(v);
    if (bone.name === "thumb_03_r") thumbPad.push(v);
    if (/^index_0[23]_r$/.test(bone.name)) indexPad.push(v);
  }
  const faces = [];
  const index = mesh.geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const a = positions.get(index[i]), b = positions.get(index[i + 1]), c = positions.get(index[i + 2]);
    if (a && b && c) faces.push(new T.Triangle(a, b, c));
  }
  const origin = new T.Vector3();
  const local = new T.Matrix4(),
    p = new T.Vector3(),
    q = new T.Quaternion();
  const axis = new T.Vector3(1, 0, 0);
  const samples = Array.from({ length: DURATION * FPS * 4 + 1 }, (_, i) => i / 4);
  for (const i of [...samples, ...beats]) {
    rig.pose(i);
    const swing = axis.angleTo(p.copy(axis).applyQuaternion(hand.quaternion));
    q.copy(forearm.quaternion).invert().multiply(hand.quaternion).multiply(bind);
    const twist = 2 * Math.atan2(q.x, q.w);
    assert.ok(swing < T.MathUtils.degToRad(26), "wrist bends at sample " + i);
    assert.ok(Math.abs(twist) < T.MathUtils.degToRad(26), "wrist twists at sample " + i);

    // Measure the posed surface, not the centers of the knuckles. The
    // thumb presses over the index and sits farther out than the fingers.
    local.copy(rig.blade.matrixWorld).invert().multiply(mesh.matrixWorld);
    mesh.skeleton.update();
    for (const [n, v] of positions) mesh.getVertexPosition(n, v).applyMatrix4(local);
    for (const [name, { all, pad }] of digits) {
      let radius = Infinity;
      for (const v of all) {
        radius = Math.min(radius, Math.hypot(v.x, v.z));
        assert.ok(v.y < 0.084, name + " intersects the collar");
      }
      assert.ok(radius < wrapRadius + 0.0012, name + " loses contact");
      // A close metacarpal can hide a floating fingertip. Only the
      // little finger should release between strikes.
      const gap = Math.min(...pad.map((v) => Math.hypot(v.x, v.z))) - wrapRadius;
      const loose = name === "pinky" && !beats.includes(i);
      assert.ok(gap < (loose ? 0.007 : 0.0012), name + " pad lifts at " + i);
      if (loose && [0, 13.25, 35, 46].includes(i)) assert.ok(gap > 0.004, "grip stays clenched at " + i);
    }
    assert.ok(
      thumbPad.some((v) => indexPad.some((u) => v.distanceToSquared(u) < 0.006 ** 2)),
      "thumb opens at sample " + i,
    );

    // A face can cut a chord through the wrap even when all its vertices
    // clear it. Project the skinned palm and fingers onto the hilt cross section.
    for (const v of positions.values()) v.y = 0;
    for (const face of faces) {
      face.closestPointToPoint(origin, p);
      assert.ok(p.lengthSq() > wrapRadius ** 2, "hand enters the wrap at sample " + i);
    }
  }

  // Sword-tip anchors used by the original trails, airborne sweep and impact.
  for (const [f, x, y, z] of [
    [8.45, -2.609133, 1.256184, 1.235927],
    [18.32, -1.805442, 1.431862, 0.401076],
    [39.9, 0.402744, 4.68297, -0.067215],
    [HIT, -2.065159, 0.018, 1.942494],
  ]) {
    rig.pose(f);
    equalPoint(rig.tip, p.set(x, y, z), "sword tip at " + f);
  }
  disposeTree(rig.blade);
});

test("the loose grip firms at each cut and the left sword fingers stay paired", async () => {
  const body = await actor();
  const bone = (name) => body.getObjectByName(name);
  const hand = bone("hand_l");
  const inverseBind = hand.quaternion.clone().invert();
  const twist = bone("lowerarm_twist_01_l");
  const rig = choreography(body);
  rig.pose(0);
  const grip = ["index_03_r", "pinky_02_r", "thumb_01_r"].map((name) => {
    const b = bone(name);
    return { b, open: b.quaternion.clone() };
  });
  for (const f of [8.45, 18.32, 39.9, HIT]) {
    rig.pose(f);
    for (const { b, open } of grip) assert.ok(b.quaternion.angleTo(open) > 0.1, b.name + " at " + f);
  }
  const x = new T.Vector3(1, 0, 0);
  const pos = (name) => bone(name).getWorldPosition(new T.Vector3());
  for (let i = 0; i <= DURATION * FPS * 4; i++) {
    rig.pose(i / 4);
    const relative = hand.quaternion.clone().multiply(inverseBind);
    assert.ok(x.angleTo(x.clone().applyQuaternion(relative)) < T.MathUtils.degToRad(20));
    const residual = relative.premultiply(twist.quaternion.clone().invert());
    assert.ok(Math.abs(2 * Math.atan2(residual.x, residual.w)) < T.MathUtils.degToRad(14));
    const index = pos("index_03_l"), middle = pos("middle_03_l");
    assert.ok(index.distanceTo(middle) < 0.032);
    const wrist = pos("hand_l");
    assert.ok(index.distanceTo(wrist) > 0.19 && middle.distanceTo(wrist) > 0.19);
    for (const name of ["ring_03_l", "pinky_03_l"]) {
      assert.ok(pos(name).distanceTo(wrist) < 0.125);
    }
  }
  for (const { b, open } of grip) assert.ok(b.quaternion.angleTo(open) < 0.00001);
});

test("the cutting edge leads the swing and the baked sword follows the palm", async () => {
  const rig = choreography(await actor());
  const copy = choreography(await actor());
  const clip = bakeClip(rig, true);
  const mixer = new T.AnimationMixer(copy.actor);
  mixer.clipAction(clip).play();
  const axis = new T.Quaternion(), tip = new T.Vector3();
  for (const f of [8.45, 18.32, 39.9, 51, 51.75, 52, 52.5, 52.7]) {
    // Ignore velocity along the sword and measure deviation from either
    // sharp edge in its local cross section. Stop before the tip brakes.
    rig.pose(f - 0.005);
    tip.copy(rig.tip);
    rig.pose(f + 0.005);
    tip.sub(rig.tip);
    rig.pose(f);
    tip.applyQuaternion(rig.blade.getWorldQuaternion(axis).invert());
    assert.ok(Math.atan2(Math.abs(tip.z), Math.abs(tip.x)) < T.MathUtils.degToRad(6), "flat hit at " + f);
  }
  for (let i = 0; i <= DURATION * FPS * 4; i++) {
    const time = i / (FPS * 4);
    rig.pose(scoreFrame(time));
    mixer.setTime(time);
    copy.actor.updateMatrixWorld(true);
    const q = copy.blade.getWorldQuaternion(axis).normalize();
    assert.ok(q.angleTo(rig.blade.getWorldQuaternion(new T.Quaternion()).normalize()) < 0.0001);
    equalPoint(tip.set(0, BLADE_LENGTH, 0).applyMatrix4(copy.blade.matrixWorld), rig.tip, "baked tip " + i);
  }
});

test("baked clip preserves the unweighted limb links and loops on a fresh Quinn", async () => {
  const ref = choreography(await actor()),
    copy = await actor();
  const clip = bakeClip(ref);
  assert.ok(clip.validate());
  assert.equal(clip.duration, DURATION);
  const mixer = new T.AnimationMixer(copy);
  const act = mixer.clipAction(clip);
  act.setLoop(T.LoopOnce, 1);
  act.clampWhenFinished = true;
  act.play();
  const a = new T.Vector3(),
    b = new T.Vector3();
  const bones = [
    "pelvis",
    "head",
    "lowerarm_twist_01_r",
    "hand_r",
    "index_03_r",
    "thumb_03_r",
    "hand_l",
    "calf_l",
    "calf_r",
    "foot_l",
    "foot_r",
  ];
  const start = ref.tip.clone();
  for (let k = 0; k <= DURATION * FPS * 4; k++) {
    const t = k / (FPS * 4);
    ref.pose(scoreFrame(t));
    mixer.setTime(t);
    copy.updateMatrixWorld(true);
    for (const name of bones)
      equalPoint(
        ref.actor.getObjectByName(name).getWorldPosition(a),
        copy.getObjectByName(name).getWorldPosition(b),
        name + " at " + t,
      );
  }
  equalPoint(ref.tip, start, "loop");
});

test("all four luminous rims originate at the animated tip, including the overhead attack", async () => {
  const rig = choreography(await actor()),
    root = new T.Group();
  const cuts = sweeps(root, rig, { value: 0 });
  assert.equal(cuts.hit.length, 4);
  assert.equal(root.children.length, 4);
  for (const { geometry: g } of root.children) {
    const { born, position, uv } = g.attributes,
      p = new T.Vector3();
    let matches = 0;
    for (let j = 0; j < position.count; j++) {
      if (Math.abs(uv.getY(j) - 0.77) > 0.001) continue;
      rig.pose(born.getX(j));
      p.fromBufferAttribute(position, j);
      equalPoint(rig.tip, p, "sweep at " + born.getX(j));
      matches++;
    }
    assert.ok(matches > 1);
  }
  disposeTree(root);
});

test("embers launch from the moving tip or the advancing fracture and fade before the guard", async () => {
  const root = new T.Group(), rig = choreography(await actor());
  const frame = { value: 0 }, span = { value: 1 };
  const cuts = sweeps(root, rig, frame);
  const update = embers(root, frame, cuts, span);
  const mesh = root.children.find((obj) => obj.geometry.isInstancedBufferGeometry);
  const { shape, source, style } = mesh.geometry.attributes;
  const p = new T.Vector3();
  let fromGround = 0;
  for (let j = 0; j < mesh.geometry.instanceCount; j++) {
    const birth = shape.getX(j);
    assert.ok(birth + shape.getY(j) < OPENING);
    p.fromBufferAttribute(source, j);
    if (style.getZ(j)) {
      assert.ok(birth >= HIT && p.y > 0);
      fromGround++;
    } else {
      rig.pose(birth);
      equalPoint(rig.tip, p, "ember at " + birth);
    }
  }
  assert.ok(fromGround > 0 && fromGround < mesh.geometry.instanceCount);
  for (const f of [...beats, OPENING, HIT, 0]) {
    update(f);
    assert.equal(mesh.visible, beats.includes(f));
  }
  disposeTree(root);
});

test("the fracture is reversible and its near fragments clear the planted sword in both shots", async () => {
  const rig = choreography(await actor()),
    root = new T.Group();
  const frame = { value: 0 },
    span = { value: 1 },
    force = { value: 1 };
  const rift = rupture(root, frame, span, force);
  const chunks = root.children.filter((child) => child.isInstancedMesh);
  assert.ok(chunks.length > 0);
  const camera = new T.PerspectiveCamera(43, 16 / 9, 0.1, 160);
  const shot = cinema(camera);
  const cast = new T.Raycaster(),
    p = new T.Vector3();
  const pose = (f) => {
    rift.update(f);
    return chunks.map((m) => m.instanceMatrix.array.slice(0, m.count * 16));
  };
  const base = pose(64);
  assert.ok(base.every((m) => m.length > 0));
  assert.notDeepEqual(pose(72), base);
  assert.deepEqual(pose(64), base);
  span.value = 0.8;
  assert.notDeepEqual(pose(64), base);
  span.value = 1;
  rift.height.value = 0.7;
  assert.notDeepEqual(pose(64), base);
  rift.height.value = 1;
  assert.deepEqual(pose(64), base);
  for (const wide of [true, false]) {
    shot.view.wide = wide;
    for (let f = 53; f <= 76; f += 0.5) {
      rig.pose(f);
      rift.update(f);
      for (const mesh of chunks) mesh.computeBoundingSphere();
      shot.aim(f);
      camera.updateMatrixWorld(true);
      for (let j = 3; j <= 20; j++) {
        p.lerpVectors(rig.grip, rig.tip, j / 20);
        cast.far = camera.position.distanceTo(p) - 0.04;
        cast.ray.origin.copy(camera.position);
        cast.ray.direction.copy(p).sub(camera.position).normalize();
        assert.equal(cast.intersectObjects(chunks, false).length, 0, "hidden blade at " + f);
      }
    }
  }
  rift.update(DURATION * FPS);
  assert.ok(chunks.every((m) => !m.visible));
  let released = 0;
  for (const mesh of chunks) mesh.addEventListener("dispose", () => released++);
  disposeTree(root);
  assert.equal(released, chunks.length);
});

test("turning debris follows a ballistic arc between release and contact", () => {
  const root = new T.Group();
  const rift = rupture(root, { value: 0 }, { value: 1 }, { value: 1 });
  const matrix = new T.Matrix4();
  const p = new T.Vector3();
  const paths = new Map();
  for (let i = 106; i <= 196; i++) {
    rift.update(i / 2);
    for (const mesh of root.children.filter((c) => c.isInstancedMesh && c.visible)) {
      const { position, data } = mesh.geometry.attributes;
      for (let k = 0; k < mesh.count; k++) {
        mesh.getMatrixAt(k, matrix);
        const key = data.getY(k);
        const size = p.setFromMatrixScale(matrix).length();
        let bottom = Infinity;
        for (let j = 0; j < position.count; j++)
          bottom = Math.min(bottom, p.fromBufferAttribute(position, j).applyMatrix4(matrix).y);
        if (!paths.has(key)) paths.set(key, []);
        paths.get(key).push({ y: matrix.elements[13], size, bottom });
      }
    }
  }
  let samples = 0,
    deviation = 0;
  for (const points of paths.values()) {
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = points.slice(i - 1, i + 2);
      if (
        Math.min(a.bottom, b.bottom, c.bottom) < 0.45 ||
        Math.max(Math.abs(a.size - b.size), Math.abs(c.size - b.size)) > 0.0001
      )
        continue;
      deviation = Math.max(deviation, Math.abs(c.y - 2 * b.y + a.y + 13.72 / (60 * 60)));
      samples++;
    }
  }
  assert.ok(samples > 1000);
  assert.ok(deviation < 0.0001, "airborne acceleration error " + deviation);
  disposeTree(root);
});

test("both blade faces have nondegenerate facets and outward normals", () => {
  const socket = new T.Group();
  weapon(socket, { value: 1 });
  const { geometry } = socket.children.find((c) => c.material.isShaderMaterial);
  const { position: p, normal: n } = geometry.attributes;
  const index = geometry.index,
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(p, index.getX(i));
    b.fromBufferAttribute(p, index.getX(i + 1));
    c.fromBufferAttribute(p, index.getX(i + 2));
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-9, "zero-area triangle at " + i);
  }
  for (let i = 0; i < n.count; i++) assert.ok(n.getZ(i) * (i < n.count / 2 ? -1 : 1) > 0.2);
  disposeTree(socket);
});

test("portrait pinch and return to landscape preserve both shots throughout the zoom-out", () => {
  const camera = new T.PerspectiveCamera(43, 16 / 9, 0.1, 160);
  const shot = cinema(camera);
  const p = new T.Vector3();
  for (const wide of [false, true]) {
    shot.view.wide = wide;
    for (const aspect of [320 / 900, 390 / 844, 1, 4 / 3, 16 / 9]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      for (const zoom of [2.9, 1]) {
        shot.view.zoom = zoom;
        for (let f = 0; f <= DURATION * FPS; f += 0.5) {
          shot.aim(f);
          camera.updateMatrixWorld(true);
          p.set(0, 1, 0).project(camera);
          assert.ok(
            Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1,
            "hero outside frustum at " + f + " aspect " + aspect,
          );
          if (aspect === 16 / 9 && zoom === 1) assert.equal(camera.zoom, 1);
        }
      }
    }
  }
});
