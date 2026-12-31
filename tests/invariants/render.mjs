import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { createServer } from "vite";
import {
  sampleStudioCurve,
  createStudioColorStudy,
} from "../../website/catalog/studio-color-transform.ts";
import {
  waterContactField,
  waterImpulses,
} from "../../website/water-impulses.ts";

process.chdir(fileURLToPath(new URL("../../", import.meta.url)));
const vite = await createServer({
  root: "website",
  configFile: false,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [], entries: [] },
});
function witness(claim, violated, observations) {
  console.log(
    violated ? "COUNTEREXAMPLE" : "NO LONGER REPRODUCED",
    claim,
    JSON.stringify(observations),
  );
}

function colorCurve(entry) {
  // Derivative of normalized PCHIP: constant, linear and quadratic coefficients.
  // At the four corners of [0,3]^2 it equals 6t(1-t), 3t², 3(1-t)² and 3(2t-1)².
  const corners = [
    [0n, 0n, [0n, 6n, -6n]],
    [0n, 3n, [0n, 0n, 3n]],
    [3n, 0n, [3n, -6n, 3n]],
    [3n, 3n, [3n, -12n, 12n]],
  ];
  for (const [a, b, expected] of corners) {
    assert.deepEqual([a, 6n - 4n * a - 2n * b, 3n * (a + b - 2n)], expected);
  }
  const controls = entry.controls.filter((c) =>
    ["shadows", "midtones", "highlights"].includes(c.key),
  );
  assert.equal(controls.length, 3);
  assert.ok(
    controls.every((c) => c.min === 0 && c.max === 1 && c.step === 0.01),
  );
  const study = createStudioColorStudy("color-curves");
  const u = study.uniforms,
    p = [0, 0, 0],
    state = { type: "color-curves", channel: "master", points: p };
  let count = 0;
  for (let a = 0; a <= 100; a++)
    for (let b = 0; b <= 100; b++)
      for (let c = 0; c <= 100; c++) {
        p[0] = a / 100;
        p[1] = b / 100;
        p[2] = c / 100;
        study.sync(state);
        const secants = [p[0], p[1] - p[0], p[2] - p[1], 1 - p[2]];
        for (let i = 0; i < 4; i++) {
          const d = secants[i];
          for (const slopes of [u.studySlopeA.value, u.studySlopeB.value]) {
            const m = slopes.getComponent(i);
            assert.ok(
              d === 0 ? m === 0 : m / d >= 0 && m / d <= 3 + 8 * Number.EPSILON,
              "Unexpected slope at " + p.join(",") + " segment " + i,
            );
          }
        }
        count++;
      }
  console.log(
    "BOUNDED curve tangents:",
    count,
    "slider triples,",
    4 * count,
    "segments; real-polynomial certificate verified",
  );
  const expected = 0.03,
    x = 33 / 128,
    knots = [expected, expected, expected],
    observed = sampleStudioCurve(x, knots);
  witness("bit-exact flat curve (binary64)", observed !== expected, {
    knots,
    x,
    expected,
    observed,
  });
}

function water() {
  // BFS from the untouched helper. Prefixes use two distinguishable impulses; no alias writes.
  const fresh = () => waterImpulses();
  const add = (ring, bit) => ring.add(bit, 0.5, 0, 1);
  const values = (ring) => ring.uniform.value.map((p) => (p.w ? p.x : null));
  const queue = [{ path: [], slots: Array(6).fill(null), cursor: 0 }];
  const seen = new Set([JSON.stringify([queue[0].slots, 0])]);
  let edges = 0;
  for (let j = 0; j < queue.length; j++) {
    const { path, slots, cursor } = queue[j],
      ring = fresh();
    for (const bit of path) add(ring, bit);
    assert.deepEqual(values(ring), slots);
    const restore = ring.snapshot();
    for (const bit of [0, 1]) {
      add(ring, bit);
      const next = slots.slice();
      next[cursor] = bit;
      assert.deepEqual(values(ring), next);
      const index = (cursor + 1) % 6,
        key = JSON.stringify([next, index]);
      if (!seen.has(key)) {
        seen.add(key);
        queue.push({ path: [...path, bit], slots: next, cursor: index });
      }
      restore();
      assert.deepEqual(values(ring), slots);
      edges++;
    }
  }
  assert.equal(seen.size, 447);
  console.log(
    "EXHAUSTIVE water ring:",
    seen.size,
    "two-symbol states,",
    edges,
    "add/restore transitions",
  );
  const ring = fresh();
  for (let i = 0; i < 7; i++) ring.add(i / 10, 0.5, 0, 1);
  const ids = ring.uniform.value.filter((p) => p.w).map((p) => p.x);
  witness(
    "every tap persists for two seconds under arbitrary input rate",
    !ids.includes(0),
    { age: 0, taps: 7, retainedX: ids },
  );
}

function hitStops({ motionTime, eventTime, beats, duration }) {
  // The three jian contacts use motion time. Only confirmed hits delay later events.
  assert.equal(duration, 5.2);
  assert.deepEqual(
    beats.map((b) => [b.at * 1000, b.hold * 1000]),
    [
      [1220, 55],
      [1880, 75],
      [3360, 170],
    ],
  );
  let checks = 0;
  for (let mask = 0; mask < 8; mask++) {
    const hits = [0, 1, 2].map((i) =>
      mask & (1 << i) ? new T.Vector3() : null,
    );
    let prior = 0;
    const spans = beats.map((b, i) => {
      const at = b.at * 1000 + prior,
        hold = hits[i] ? b.hold * 1000 : 0;
      // A slider seek to the exact millisecond must activate both clocks.
      assert.equal(eventTime(i, hits), at / 1000);
      assert.equal(motionTime(at / 1000, hits), b.at);
      assert.ok(Math.abs(eventTime(i, hits) * 1000 - at) < 1e-9);
      prior += hold;
      return [at, hold];
    });
    for (let wall = 0; wall <= duration * 1000; wall++) {
      const motion =
        wall -
        spans.reduce(
          (sum, [at, hold]) => sum + Math.max(0, Math.min(wall - at, hold)),
          0,
        );
      assert.ok(Math.abs(1000 * motionTime(wall / 1000, hits) - motion) < 1e-9);
      checks++;
    }
  }
  console.log(
    "BOUNDED hit-stop clock:",
    checks,
    "wall-clock samples; all 8 hit patterns",
  );
}

async function swordHandoff({ beats, duration, eventTime, preset, measureContacts }) {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { clone } = await import("three/addons/utils/SkeletonUtils.js");
  const { createFighters } = await vite.ssrLoadModule(
    "/@fs/" + fileURLToPath(new URL("../../skills/ink-slash/src/fighters.ts", import.meta.url)).replaceAll("\\", "/"),
  );
  const bytes = await readFile("website/public/models/Quinn.glb");
  const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
  const asset = {
    animations,
    instantiate() {
      const actor = clone(scene);
      return {
        actor,
        dispose() {
          actor.removeFromParent();
          actor.traverse(node => node.skeleton?.dispose());
        },
      };
    },
  };
  const fighters = createFighters(asset, new T.Vector3(1.45, 0, 0));
  const { arm, elbow, hand, socket } = fighters.hero.rig;
  const sword = fighters.sword.group;
  const settings = preset("ink"), stroke = new T.Group();
  stroke.position.x = -0.94;
  const points = beats.map(() => new T.Vector3()), hits = [];
  const forward = new T.Vector3(1, 0, 0);
  measureContacts(settings, forward.clone().negate(), points, hits);
  assert.deepEqual(hits, [null, null, null], "A reverse cut should miss the opponent");
  measureContacts({ ...settings, radius: 1 }, forward, points, hits);
  assert.deepEqual(hits, [null, null, null], "Short reach should miss");
  for (const radius of [3.4, settings.radius]) {
    measureContacts({ ...settings, radius }, forward, points, hits);
    assert.ok(hits.every(Boolean), "The blade should connect at and beyond normal reach");
  }
  const { paperFlash } = await vite.ssrLoadModule(
    "/@fs/" + fileURLToPath(new URL("../../skills/ink-slash/src/render.ts", import.meta.url)).replaceAll("\\", "/"),
  );
  let previous = 1;
  for (let ms = -1; ms <= beats[2].hold * 1000; ms++) {
    const age = ms / 1000;
    assert.equal(paperFlash(age, 1, true), 0);
    assert.equal(paperFlash(age, 0, false), 0);
    const brightness = paperFlash(age, 1, false);
    if (ms < 0) assert.equal(brightness, 0);
    else {
      if (ms === 0) assert.ok(brightness > 0);
      assert.ok(brightness >= 0 && brightness <= previous, "Flash should decay without pulsing again");
      previous = brightness;
    }
  }
  assert.equal(previous, 0, "Flash must clear before the thrust releases");
  function pose(clock) {
    fighters.sample(clock, settings, stroke, hits);
    const grip = sword.localToWorld(new T.Vector3(-0.17, 0, 0));
    const palm = hand.localToWorld(socket.position.clone());
    assert.ok(grip.distanceTo(palm) < 1e-8, `Grip left the palm at ${clock}s`);
    const tip = sword.localToWorld(new T.Vector3(1.45, 0, 0));
    return { grip, axis: tip.sub(grip).normalize() };
  }
  function checkSweep(start, end, stepMs) {
    let previous = pose(start);
    const steps = Math.ceil((end - start) * 1000 / stepMs);
    for (let tick = 1; tick <= steps; tick++) {
      const clock = T.MathUtils.lerp(start, end, tick / steps);
      const after = pose(clock);
      const degrees = T.MathUtils.radToDeg(previous.axis.angleTo(after.axis));
      assert.ok(degrees < 5 * stepMs, `Sword jumped ${degrees}° in ${stepMs} ms at ${clock}s`);
      previous = after;
    }
  }
  try {
    // Sample the full routine, then resolve the original 325 ms jump and each attack at 0.2 ms.
    checkSweep(0, duration, 2);
    checkSweep(0.3249, 0.5201, 0.2);
    for (const clock of [0.3249, 1.58, 3.33]) {
      const before = pose(clock);
      pose(duration);
      const replay = pose(clock);
      assert.ok(before.axis.distanceTo(replay.axis) < 1e-12, `Reverse seek changed sword pose at ${clock}s`);
      assert.ok(before.grip.distanceTo(replay.grip) < 1e-12, `Reverse seek moved the grip at ${clock}s`);
    }

    // Turning the wrist also translates the socket. Allow one milliradian
    // of residual aim error after solving the offset grip on the live rig.
    for (const [i, { lead, hold, tail }] of beats.entries()) {
      const at = eventTime(i, hits);
      checkSweep(at - lead, at + hold + tail, 0.2);
      for (const elapsed of [0, hold / 2, hold - 0.001]) {
        const clock = at + elapsed;
        const { axis, grip } = pose(clock);
        const target = stroke.localToWorld(hits[i].clone());
        const angle = axis.angleTo(target.sub(grip));
        assert.ok(angle < 0.001, `Strike ${i + 1} missed by ${angle} rad at ${clock}s`);
        if (i === 2) {
          // A wrist-only correction can aim the sword while leaving the elbow bent.
          const shoulder = arm.getWorldPosition(new T.Vector3());
          const joint = elbow.getWorldPosition(new T.Vector3());
          const upper = joint.clone().sub(shoulder);
          const lower = hand.getWorldPosition(new T.Vector3()).sub(joint);
          const deviation = T.MathUtils.radToDeg(Math.max(
            upper.angleTo(lower), upper.angleTo(axis), lower.angleTo(axis),
          ));
          assert.ok(deviation < 20, `Thrust arm and blade diverged by ${deviation}° at ${clock}s`);
        }
      }
    }
  } finally {
    fighters.dispose();
    scene.traverse(node => {
      if (!node.isSkinnedMesh) return;
      node.skeleton.dispose();
      node.geometry.dispose();
      node.material.dispose();
    });
  }
}

function maskPicking(install) {
  const path = "Assets/Scenes/Mask/SphereMask/SphereMask.shader";
  for (const mode of ["visible", "hidden", "other-layer", "multi-material"]) {
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.z = 4;
    camera.updateMatrixWorld();
    const geometry = new T.PlaneGeometry(2, 2);
    const mat = () => {
      const m = new T.ShaderMaterial({
        uniforms: { _MaskCenter: { value: new T.Vector3(9, 9, 9) } },
      });
      m.userData.unity = { shaderPath: path };
      return m;
    };
    const first = mat(),
      second = mat();
    const mesh = new T.Mesh(
      geometry,
      mode === "multi-material" ? [first, second] : first,
    );
    if (mode === "multi-material") {
      geometry.addGroup(0, 3, 0);
      geometry.addGroup(3, 3, 1);
    }
    scene.add(mesh);
    if (mode === "other-layer" || mode === "hidden") {
      const front = new T.Mesh(geometry, first);
      front.position.z = 1;
      if (mode === "hidden") front.visible = false;
      else front.layers.set(1);
      scene.add(front);
    }
    scene.updateMatrixWorld(true);
    const element = new EventTarget(),
      win = new EventTarget();
    element.getBoundingClientRect = () => ({
      left: 0,
      bottom: 100,
      width: 100,
      height: 100,
    });
    const previous = globalThis.window;
    globalThis.window = win;
    let behavior;
    try {
      behavior = install({ scene, camera, element });
      for (const [target, type] of [
        [element, "pointerdown"],
        [win, "pointerup"],
      ]) {
        target.dispatchEvent(
          Object.assign(new Event(type), {
            pointerId: 1,
            button: 0,
            isPrimary: true,
            clientX: 50,
            clientY: 50,
          }),
        );
      }
      const center = first.uniforms._MaskCenter.value,
        extra = second.uniforms._MaskCenter.value;
      if (mode === "visible") assert.ok(center.length() < 1e-10);
      else if (mode === "multi-material")
        witness(
          "all matching shader slots follow the selected point",
          center.distanceTo(extra) > 1e-9,
          { mode, first: center.toArray(), second: extra.toArray() },
        );
      else
        witness(
          "tap picks the camera-visible target",
          Math.abs(center.z) > 1e-9,
          { mode, expectedZ: 0, storedUnityZ: center.z },
        );
    } finally {
      behavior?.dispose();
      if (previous === undefined) delete globalThis.window;
      else globalThis.window = previous;
      geometry.dispose();
      first.dispose();
      second.dispose();
    }
  }
}

async function cameraGeometry(load, prepare, frame) {
  const base = new URL("../../website/public/unity-assets/", import.meta.url);
  const inv = JSON.parse(
    await readFile("website/public/unity-index.json", "utf8"),
  );
  const previous = globalThis.document,
    originalFetch = globalThis.fetch;
  globalThis.document = { baseURI: "https://fixture.invalid/" };
  globalThis.fetch = async (url) =>
    new Response(await readFile(new URL(new URL(url).pathname.slice(1), base)));
  try {
    // Use the active pencil sketch ground plane and retain the original two-plane
    // projection fixture even though its card is now the ACES shader.
    const archived = JSON.parse(await readFile(new URL("scenes/9236b284b8ae0a8489d8ddb1a3d5d671.json", base), "utf8"));
    assert.equal(archived.name, "ToneMapping");
    for (const [item, meshName, index] of [
      [inv.scenes.find(s => s.name === "PencilSketch"), "Plane", 73],
      [archived, "Plane", 110],
    ]) {
      assert.ok(item?.id);
      const { name } = item;
      // Keep the authored hierarchy, matrix, camera and mesh bytes. Textures are not inputs to projection.
      const data = await load(item.id, {
        baseUrl: document.baseURI,
        selectManifest: (m) => ({ ...m, textures: [] }),
        materialFactory: () => new T.MeshBasicMaterial(),
      });
      let cleanup;
      try {
        cleanup = await prepare(data, item, []);
        const result = frame(data.scene, item, data.camera, 16 / 9);
        const mesh = result.objects.find((m) => m.name === meshName);
        assert.ok(mesh && index < mesh.geometry.getAttribute("position").count,
          name + " needs projection point " + meshName + "/" + index + " on " + result.objects.map(m => m.name).join(","));
        const world = mesh.localToWorld(
          new T.Vector3().fromBufferAttribute(
            mesh.geometry.getAttribute("position"),
            index,
          ),
        );
        const a = world.clone().project(data.camera),
          b = world.clone().project(result.camera);
        const px = Math.hypot((a.x - b.x) * 320, (a.y - b.y) * 180);
        witness(
          "authored projection always matches the gallery first camera",
          px > 0.01,
          {
            name,
            id: item.id,
            mesh: meshName,
            index,
            authoredNdc: [a.x, a.y],
            galleryNdc: [b.x, b.y],
            pixels640x360: px,
          },
        );
      } finally {
        cleanup?.();
        data.dispose();
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

async function shaderBindings() {
  // Bind the algebra in render.md to the shipped fragment, not only the Python generator.
  const id = "c6c117bae8cc1bd4f95b278e67570d1c";
  const descriptor = JSON.parse(
    await readFile(
      "website/unity/shaders/programs/" + id + ".unityshader",
      "utf8",
    ),
  );
  assert.ok(descriptor.programs.length);
  for (const { fragment } of descriptor.programs) {
    const compact = fragment.replace(/\s+/g, "");
    assert.ok(compact.includes("floatdistanceToBox=length(outside);"));
    assert.ok(
      compact.includes(
        "floatcoverage=_Falloff>0.?clamp(distanceToBox/_Falloff,0.,1.):float(distanceToBox>0.);",
      ),
    );
    assert.ok(compact.includes("SV_Target0=vec4(coverage);"));
  }
  const waterGLSL = waterContactField.replace(/\s+/g, "");
  // The shared point / segment shader rejects empty slots before computing
  // the (different) contact ages. Neither guard may follow the wave sample.
  const empty = waterGLSL.indexOf("if(point.w==0.)continue;");
  const age = waterGLSL.indexOf("floatage=time-point.z;");
  const outside = waterGLSL.indexOf("if(age<0.||age>=2.)continue;");
  const use = waterGLSL.indexOf("floatradius=length(delta);");
  assert.ok(empty >= 0 && empty < age && age < outside && outside < use);
  const scene = JSON.parse(
    await readFile(
      "website/public/unity-assets/scenes/ba57ade93cdb26147b750e912f007119.json",
      "utf8",
    ),
  );
  const materials = new Set(
    scene.materials
      .filter((m) => m.shaderPath.endsWith("/SphereMask/SphereMask.shader"))
      .map((m) => m.id),
  );
  const targets = scene.nodes.filter(
    (n) => n.mesh && n.materials.some((id) => materials.has(id)),
  );
  assert.ok(targets.length);
  console.log(
    "SOURCE BINDINGS: BoxMask dispatched fragment and water lifetime predicate match proof;",
    "archived SphereMask targets:",
    JSON.stringify(
      targets.map((n) => ({
        name: n.name,
        active: n.active,
        enabled: n.enabled,
        layer: n.layer,
        slots: n.materials.length,
      })),
    ),
  );
}

const curveEntry = JSON.parse(
  await readFile("skills/color-curves/entry.json", "utf8"),
);
try {
  const { installSphereMask } = await vite.ssrLoadModule(
    "/unity/behaviors/sphere-mask.ts",
  );
  const { studyFrame, prepareSubjects } = await vite.ssrLoadModule(
    "/unity/study-stage.ts",
  );
  const { loadUnityScene } = await vite.ssrLoadModule(
    "/unity-assets/loader.ts",
  );
  const motion = await vite.ssrLoadModule(
    "/@fs/" +
      fileURLToPath(
        new URL("../../skills/ink-slash/src/motion.ts", import.meta.url),
      ).replaceAll("\\", "/"),
  );
  colorCurve(curveEntry);
  water();
  hitStops(motion);
  await swordHandoff(motion);
  maskPicking(installSphereMask);
  await shaderBindings();
  await cameraGeometry(loadUnityScene, prepareSubjects, studyFrame);
} finally {
  await vite.close();
}
