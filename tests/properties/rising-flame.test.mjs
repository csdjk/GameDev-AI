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
const { createPerformance } = await vite.ssrLoadModule(
  "/website/animation/index.ts",
);
const { loadQuinn } = await vite.ssrLoadModule(
  "/website/catalog/preview-model.ts",
);
const bytes = await readFile(
  new URL("../../website/public/models/Quinn.glb", import.meta.url),
);
const position = (node) => node.getWorldPosition(new T.Vector3());
const at = (take, f) => take.sample(f / 30);

async function motion(t) {
  t.mock.method(GLTFLoader.prototype, "loadAsync", function (url) {
    assert.equal(url, "/models/Quinn.glb");
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  const take = await createPerformance("quinn", "rising-flame");
  t.after(take.dispose);
  const sword = take.root.getObjectByName("Nichirin");
  const joint = (name) => position(take.root.getObjectByName(name));
  return { ...take, sword, joint };
}

test("Rising Scorching Sun draws through the mouth, sweeps up and returns the same blade", async (t) => {
  const take = await motion(t);
  const { guard, tip, exposedTip, sheath, sword, joint, bounds } = take;
  const vertices = sword.geometry.attributes.position,
    point = new T.Vector3();
  for (let i = 0; i < vertices.count; i++) {
    if (vertices.getX(i) > point.x) point.fromBufferAttribute(vertices, i);
  }
  const standing = joint("pelvis").y;
  // Both feet are in the air during the dash and the retreat. Keep toe
  // pins throughout every support interval on either side of each bound.
  const contacts = [
    ["ball_l", -10, 32],
    ["ball_l", 39.25, 90.25],
    ["ball_l", 96, 97],
    ["ball_l", 103, 113.75],
    ["ball_l", 121, 165],
    ["ball_r", -10, 28],
    ["ball_r", 35, 99],
    ["ball_r", 112.5, 165],
  ].map(([bone, start, end]) => ({ bone, start, end, pin: null }));
  const thumb = () => sheath.worldToLocal(joint("thumb_03_l")).x;
  const thumbRest = thumb();
  let lastDraw = 0,
    returning = false,
    low = Infinity,
    left = Infinity;
  for (let i = -40; i <= 4 * 165; i++) {
    const f = i / 4;
    at(take, f);
    const where = " at frame " + f;
    const mouth = position(sheath),
      draw = mouth.distanceTo(guard);
    const handle = new T.Line3(
      guard,
      sword.localToWorld(new T.Vector3(-1.4, 0, 0)),
    );
    const hold = new T.Line3(
      mouth,
      sheath.localToWorld(new T.Vector3(0.23, 0, 0)),
    );
    // The narrow braid is enclosed by curled fingers. On the wider sheath
    // the thumb opposes the fingers on the opposite side of the opening.
    const right = joint("middle_01_r").lerp(joint("ring_03_r"), 0.5);
    const leftHand = joint("middle_03_l").lerp(joint("thumb_03_l"), 0.5);
    assert.ok(
      handle
        .closestPointToPoint(right, true, new T.Vector3())
        .distanceTo(right) < 0.03,
      "lost hilt" + where,
    );
    assert.ok(
      hold
        .closestPointToPoint(leftHand, true, new T.Vector3())
        .distanceTo(leftHand) < 0.035,
      "lost sheath" + where,
    );
    assert.ok(
      sword.localToWorld(point.clone()).distanceTo(tip) < 1e-5,
      "detached trail" + where,
    );
    assert.ok(guard.distanceTo(position(sword)) < 1e-5, "guard" + where);
    if (f <= 34 || f >= 118)
      assert.ok(
        exposedTip.distanceTo(mouth) < 0.002,
        "fire inside sheath" + where,
      );
    if (f >= 36 && f <= 113)
      assert.ok(
        exposedTip.distanceTo(tip) < 0.002,
        "emitter left the blade" + where,
      );
    assert.ok(tip.y > 0 && bounds.containsPoint(tip), "tip clipped" + where);
    for (const contact of contacts) {
      if (f < contact.start || f > contact.end) continue;
      const toe = joint(contact.bone);
      contact.pin ??= toe;
      assert.ok(
        toe.distanceTo(contact.pin) < 0.005,
        contact.bone + " slipped" + where,
      );
      assert.ok(
        Math.abs(toe.y - 0.013) < 0.002,
        contact.bone + " lifted" + where,
      );
    }

    if (f <= 17 || f >= 131.5)
      assert.ok(draw < 0.006, "guard not seated" + where);
    if (f === 22) {
      assert.ok(draw > 0.015 && draw < 0.18, "missing short thumb release");
      assert.ok(
        thumb() < thumbRest - 0.01,
        "thumb stayed behind as the guard moved",
      );
    }
    if (f === 35)
      assert.ok(
        draw > 0.98 && joint("pelvis").y < standing - 0.1,
        "missing loaded draw",
      );
    const edge = new T.Line3(guard, tip);
    if (f >= 99 && f <= 114) {
      // The front foot is moving toward the player as the sword rolls
      // across the body. Check the moving toe, not just the floor.
      const toe = joint("ball_r");
      assert.ok(
        edge.closestPointToPoint(toe, true, new T.Vector3()).distanceTo(toe) >
          0.15,
        "recovery crossed the retreating foot" + where,
      );
    }
    const gap = edge
      .closestPointToPoint(mouth, true, new T.Vector3())
      .distanceTo(mouth);
    if (f >= 108 && !returning && tip.distanceTo(mouth) < 0.05)
      returning = true;
    if ((f < 35 && draw < 1.02) || returning) {
      // The straight chord misses the belly of the curved blade slightly.
      assert.ok(gap < 0.045, "blade missed the opening" + where);
      const inside = sheath.worldToLocal(tip.clone());
      assert.ok(
        inside.x > -0.04 &&
          inside.x < 1.08 &&
          Math.abs(inside.z) < 0.03 &&
          Math.abs(inside.y) < 0.1,
        "blade through the scabbard wall" + where,
      );
      assert.ok(
        returning ? draw <= lastDraw + 0.005 : draw >= lastDraw - 0.005,
        "reversed draw" + where,
      );
    }
    lastDraw = draw;

    if (f >= 32 && f < 47) {
      low = Math.min(low, tip.y);
      left = Math.min(left, tip.x);
    }
    if (f >= 48 && f <= 87)
      assert.ok(
        tip.y > 2.8 && guard.y > joint("head").y + 0.1,
        "lost high guard" + where,
      );
  }
  assert.ok(
    low < 0.26 && left < -1.15,
    "missing low sweep into the rising cut",
  );
  assert.ok(returning, "tip never entered the scabbard");
});

test("The flash step leads a continuous rising cut and an early, clean return to the scabbard", async (t) => {
  const take = await motion(t);
  function state(frame) {
    at(take, frame);
    const hip = take.joint("pelvis");
    return {
      hip,
      lead: hip.x - take.joint("head").x,
      gap: take.guard.distanceTo(position(take.sheath)),
      tip: take.tip.clone(),
    };
  }
  const rest = state(0),
    coil = state(20),
    ready = state(26);
  assert.ok(
    rest.hip.y - coil.hip.y > 0.24 && coil.hip.x > rest.hip.x,
    "load the rear leg",
  );
  assert.ok(
    coil.gap > 0.03 && ready.gap > coil.gap + 0.035,
    "the draw never stalls after the thumb release",
  );
  const stride = state(33),
    plant = state(35),
    load = state(38);
  assert.ok(
    stride.lead > 0.48 && ready.hip.x - plant.hip.x > 2,
    "low forward drive",
  );
  for (let f = 32; f < 35; ++f) {
    const from = state(f),
      to = state(f + 1);
    const distance = from.hip.x - to.hip.x;
    assert.ok(
      distance > 0.4 && distance < 0.8 && to.gap > from.gap,
      "continuous draw in flight " + f,
    );
  }
  assert.ok(
    load.hip.y < plant.hip.y - 0.07 && load.tip.x > -0.3,
    "absorb the landing before lifting",
  );
  const low = state(41),
    attack = state(43),
    hit = state(44),
    carry = state(45),
    high = state(47);
  assert.ok(
    low.hip.y - load.hip.y > 0.18 && low.tip.y < 0.2,
    "hips lead the point",
  );
  assert.ok(
    high.tip.y > 2.85 && attack.tip.distanceTo(hit.tip) > 0.72,
    "complete the fast sweep",
  );
  assert.ok(
    hit.tip.distanceTo(carry.tip) > 0.6 && carry.tip.distanceTo(high.tip) > 0.6,
    "unbroken follow-through",
  );
  assert.ok(
    state(49).tip.distanceTo(state(56).tip) > 0.24,
    "settle after the overshoot",
  );

  for (let f = 41; f < 45; f += 0.25) {
    assert.ok(
      state(f).tip.distanceTo(state(f + 0.25).tip) > 0.1,
      "sub-frame stall at " + f,
    );
  }
  assert.ok(
    state(103).hip.x - state(99).hip.x > 1.25,
    "overlap return with wrist turn",
  );
  assert.ok(
    state(117).gap > 0.98 && state(128).gap < 0.08 && state(132).gap < 0.006,
    "quick sheath",
  );

  // At the turn of the wrist a one-frame check can miss a thigh strike.
  const nearLeg = new T.Line3(),
    closest = new T.Vector3();
  for (let i = 37 * 32; i <= 41 * 32; i++) {
    at(take, i / 32);
    nearLeg.set(take.joint("thigh_l"), take.joint("calf_l"));
    nearLeg.closestPointToPoint(take.tip, true, closest);
    assert.ok(
      closest.distanceTo(take.tip) > 0.14,
      "low draw grazed the thigh at " + i / 32,
    );
  }
  const legs = [
    "calf_r",
    "calf_l",
    "thigh_l",
    "thigh_r",
    "foot_l",
    "foot_r",
  ].map((id) => ({
    joint: take.root.getObjectByName(id),
    samples: [],
  }));
  for (let i = 0; i <= take.duration * 30 * 4; i++) {
    at(take, i / 4);
    for (const { joint, samples } of legs) {
      if (i >= 4) {
        const delta = T.MathUtils.radToDeg(
          joint.quaternion.angleTo(samples[i % 4]),
        );
        assert.ok(delta < 25, joint.name + " snapped at " + i / 4);
      }
      samples[i % 4] = joint.quaternion.clone();
    }
  }
});

test("Rising Scorching Sun keeps both arms continuous through the draw and the high hold", async (t) => {
  const take = await motion(t);
  const { joint, root } = take;
  const bind = (await loadQuinn()).instantiate();
  t.after(bind.dispose);
  const sides = ["l", "r"];
  const arms = sides.flatMap((side) =>
    [
      "clavicle",
      "upperarm",
      "lowerarm",
      "hand",
      "upperarm_twist_01",
      "upperarm_twist_02",
      "lowerarm_twist_01",
      "lowerarm_twist_02",
    ].map((key) => {
      const name = key + "_" + side;
      return {
        key,
        name,
        bone: root.getObjectByName(name),
        poses: [],
        inverse: bind.actor.getObjectByName(name).quaternion.clone().invert(),
      };
    }),
  );
  const degrees = 180 / Math.PI;
  for (let i = 0; i <= 165 * 4; i++) {
    const f = i / 4;
    at(take, f);
    for (const side of sides) {
      const wrist = joint("hand_" + side),
        forearm = wrist.clone().sub(joint("lowerarm_" + side));
      const bend =
        forearm.angleTo(joint("middle_01_" + side).sub(wrist)) * degrees;
      assert.ok(bend < 60, side + " folded wrist " + bend + " at " + f);
    }
    for (const { key, name, bone, poses, inverse } of arms) {
      const q = bone.quaternion,
        where = name + " at frame " + f;
      // The hand can spin around the forearm without changing wrist bend.
      // Measure its rotation in the parent's frame, and the upper arm's
      // rotation in its own bind frame, along Quinn's longitudinal X axes.
      if (key === "upperarm" || key === "hand") {
        const delta =
          key === "hand"
            ? q.clone().multiply(inverse)
            : q.clone().premultiply(inverse);
        const twist =
          2 * Math.atan2(Math.abs(delta.x), Math.abs(delta.w)) * degrees;
        assert.ok(
          twist < (key === "hand" ? 105 : 130),
          "axial twist " + twist + " on " + where,
        );
      }
      if (i >= 4) {
        const jump = q.angleTo(poses[i % 4]) * degrees;
        assert.ok(jump < 25, "one-frame jump " + jump + " on " + where);
      }
      if (i)
        assert.ok(
          q.angleTo(poses[(i - 1) % 4]) * degrees < 21,
          "snap on " + where,
        );
      poses[i % 4] = q.clone();
    }
  }
});

test("Rising Scorching Sun lands on its opening stance and preserves both props when seeking and placing", async (t) => {
  const take = await motion(t);
  const { root, sword, sheath, bounds } = take;
  const skin = root.getObjectByName("SKM_Quinn_Simple_LOD2");
  const pose = () =>
    [...skin.skeleton.bones, sword, sheath].map((node) =>
      node.matrixWorld.clone(),
    );
  const start = pose(),
    seen = new Map();
  for (const f of [
    0, 20, 27, 32, 33, 34, 35, 37.5, 43, 49, 80, 99, 101, 103, 105, 125, 131,
    135, 144, 158,
  ]) {
    at(take, f);
    const box = new T.Box3().setFromObject(root, true);
    const above = box.min.y - take.floor;
    const inFlight = (f > 32 && f < 35) || (f > 99 && f < 103);
    assert.ok(bounds.containsBox(box), "bounds at " + f);
    assert.ok(
      inFlight ? above > 0.01 && above < 0.13 : Math.abs(above) < 0.005,
      "stance at " + f,
    );
    seen.set(f, pose());
  }
  take.sample(take.duration);
  assert.deepEqual(pose(), start, "loop seam");
  for (const [frame, snapshot] of [...seen].reverse()) {
    at(take, frame);
    assert.deepEqual(
      pose(),
      snapshot,
      "history-dependent seek at frame " + frame,
    );
  }
  root.position.set(1, 2, -0.5);
  root.rotation.y = -0.75;
  root.scale.setScalar(0.6);
  for (const f of [27, 49, 144]) {
    at(take, f);
    const actual = pose();
    seen.get(f).forEach((expected, j) => {
      const target = expected.clone().premultiply(root.matrixWorld);
      assert.ok(
        actual[j].elements.every(
          (v, k) => Math.abs(v - target.elements[k]) < 1e-6,
        ),
        "placement at " + f,
      );
    });
  }
});

test("Rising shot follows the draw without accumulating on the studio orbit", async (t) => {
  const take = await motion(t);
  const { makeShot } = await vite.ssrLoadModule(
    "/skills/rising-flame/src/camera.ts",
  );
  for (const [clientWidth, clientHeight] of [
    [1344, 720],
    [296, 355],
    [366, 589],
  ]) {
    const shot = makeShot({ clientWidth, clientHeight });
    const aspect = clientWidth / clientHeight;
    const { eye, target, fov } = shot.home(aspect);
    const cam = new T.PerspectiveCamera(fov, aspect, 0.065, 80);
    cam.position.copy(eye);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    const before = cam.matrixWorld.clone(),
      aim = target.clone();
    let last;
    const sample = (f) => {
      let result;
      shot.draw(
        cam,
        target,
        () => {
          result = cam.matrixWorld.clone();
          if (f >= 51 && f <= 88) {
            // The outer flame, not just the actor, must fit above the feet.
            for (let i = 0; i < 32; ++i) {
              const a = (i * Math.PI) / 16;
              const p = new T.Vector3(
                1.8 * Math.sin(a),
                1.69 + 1.66 * Math.cos(a),
                0.33,
              ).project(cam);
              assert.ok(
                Math.max(Math.abs(p.x), Math.abs(p.y)) < 1,
                "cropped ring at " + f,
              );
              if (clientWidth === 296)
                assert.ok(
                  ((1 - p.y) * clientHeight) / 2 > 105,
                  "under toolbar at " + f,
                );
            }
          }
        },
        f,
      );
      assert.deepEqual(cam.matrixWorld, before);
      assert.deepEqual(target, aim);
      return result;
    };
    const first = sample(0);
    assert.notDeepEqual(first, sample(21));
    assert.deepEqual(first, sample(165));
    for (let i = 0; i <= 165 * 4; ++i) {
      const point = new T.Vector3().setFromMatrixPosition(sample(i / 4));
      if (last)
        assert.ok(point.distanceTo(last) < 0.22, "camera jump at " + i / 4);
      last = point;
    }
    const peak = sample(63);
    sample(129);
    assert.deepEqual(sample(63), peak);
    const hipX = (frame) => {
      at(take, frame);
      let x;
      shot.draw(
        cam,
        target,
        () => {
          x = take.joint("pelvis").project(cam).x;
          const end = take.sheath.localToWorld(new T.Vector3(1.08, 0, 0));
          for (const point of [
            end,
            take.guard.clone(),
            take.exposedTip.clone(),
          ]) {
            point.project(cam);
            assert.ok(
              Math.max(Math.abs(point.x), Math.abs(point.y)) < 1,
              "cropped blade at " + frame,
            );
          }
        },
        frame,
      );
      return x;
    };
    for (let frame = 0; frame < 165; frame++) hipX(frame);
    assert.ok(hipX(32) - hipX(35) > 0.38, "camera cancelled the dash");
    assert.throws(
      () =>
        shot.draw(
          cam,
          target,
          () => {
            throw new Error("interrupted");
          },
          45,
        ),
      /interrupted/,
    );
    assert.deepEqual(cam.matrixWorld, before);
  }
});

test("Flame streamers use a seekable instance buffer and release their GPU resources", async () => {
  const { makeTrails } = await vite.ssrLoadModule(
    "/skills/rising-flame/src/trails.ts",
  );
  const trails = makeTrails();
  const { mesh } = trails;
  const { stroke, form } = mesh.geometry.attributes;
  const spec = { flameWidth: 1, curl: 1, trails: 1 };
  assert.equal(stroke.count, form.count);
  assert.equal(stroke.count, mesh.geometry.instanceCount);
  for (let i = 0; i < stroke.count; ++i) {
    const start = stroke.getX(i),
      life = stroke.getY(i);
    assert.ok(start >= 36 && life > 0 && start + life <= 125);
  }
  let disposed = 0;
  for (const resource of [mesh.geometry, mesh.material])
    resource.addEventListener("dispose", () => disposed++);
  for (const f of [0, 63, 126, 63]) {
    trails.draw(f, spec);
    assert.equal(mesh.visible, f === 63);
    assert.equal(mesh.material.uniforms.frame.value, f);
  }
  trails.draw(63, { ...spec, trails: 0 });
  assert.equal(mesh.visible, false);
  trails.dispose();
  assert.equal(disposed, 2);
});

test("The first shot primes dormant effects and ignores the stale startup timestamp only once", async (t) => {
  const { createDemo } = await vite.ssrLoadModule(
    "/skills/rising-flame/src/index.ts",
  );
  const previous = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  globalThis.matchMedia = () => ({ matches: false });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "matchMedia", previous);
    else delete globalThis.matchMedia;
  });
  t.mock.method(GLTFLoader.prototype, "loadAsync", function () {
    return this.parseAsync(new Uint8Array(bytes).buffer, "");
  });
  const scene = new T.Scene();
  const demo = await createDemo({ scene });
  t.after(demo.dispose);
  const { advance } = demo.timeline;
  assert.equal(advance(0, 0), 0);
  assert.equal(advance(0, 1.37), 0);
  assert.equal(advance(0, 1 / 60), 1 / 60);
  demo.set({ playRate: 2, shot: false, flames: false });
  assert.equal(advance(1, 0.125), 1.25);
  const layers = scene.children
    .find((g) => g.children.some((c) => c.isPointLight))
    .children.filter((m) => m.isMesh);
  const shot = (show) =>
    demo.renderShot(new T.PerspectiveCamera(), new T.Vector3(), show);
  const restored = () =>
    assert.ok(layers.every((m) => !m.visible && m.material.colorWrite));
  const priming = () =>
    assert.ok(
      layers.length &&
        layers.every(
          (m) => m.visible && !m.material.colorWrite && !m.material.depthWrite,
        ),
    );
  demo.update(0);
  shot(restored);
  demo.set({ flames: true });
  demo.update(0);
  assert.throws(
    () =>
      shot(() => {
        priming();
        throw Error("interrupted");
      }),
    /interrupted/,
  );
  restored();
  shot(priming);
  shot(restored);
  demo.update(44 / 30);
  shot(() => assert.ok(layers.some((m) => m.visible && m.material.colorWrite)));
});
