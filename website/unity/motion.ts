import * as T from "three";
import type { SceneResources } from "./viewer";
import type { UnityBehaviour } from "../unity-assets/types";
import { bindCanvasTap } from "../ui/canvas-tap";
import { translate } from "../language";
import { slider } from "./behaviors/types";
import { bindDrapeGrab, createDrape, shadeDrape } from "./cloth-drape";
type Motion = {
  controls?: ReturnType<typeof slider>[];
  update(time: number, dt: number): void;
  pick?(ray: T.Raycaster): { distance: number; activate(): void } | undefined;
  reset?(): void;
  dispose(): void;
};
const prop = (b: UnityBehaviour, name: string) =>
  b.properties.find((x) => x.name === name)?.value;
const num = (b: UnityBehaviour, name: string, initial: number) =>
  Number(prop(b, name) ?? initial);
function dynamics(
  data: SceneResources,
  root: T.Group,
  b: UnityBehaviour,
  camera: T.Camera,
  canvas?: HTMLCanvasElement,
): Motion {
  const cloth = b.type === "Cloth",
    simple = b.type === "DemoLine1",
    n = cloth ? 2 * num(b, "massCount", 20) + 1 : num(b, "massCount", 10),
    rows = cloth ? n : 1,
    count = n * rows;
  const len = cloth ? num(b, "restLen", .05) * .81 : num(b, "restLen", 0.3),
    mass = cloth
      ? num(b, "clothMass", 1) / count
      : num(b, "pointMass", simple ? 0.1 : 1);
  const ks = num(b, "ks", simple ? 100 : 35000),
    kd = num(b, "kd", simple ? 1 : 150),
    drag = num(b, "drag", 1),
    loops = num(b, "looper", 1);
  const dt = num(b, "simulateStep", 0.01) / loops,
    explicit = !!prop(b, "isExplicit"),
    external = (prop(b, "externalForce") ?? [0, 0, 0]) as number[];
  const pos = new Float32Array(count * 3),
    vel = new Float32Array(count * 3),
    forces = new Float32Array(count * 3),
    uv = new Float32Array(count * 2);
  const springs: { a: number; b: number; len: number; k: number }[] = [],
    tri: number[] = [];
  const index = (i: number, j: number) => i * rows + j;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < rows; j++) {
      const v = index(i, j);
      pos[v * 3] = (simple ? -1 : 1) * i * len;
      pos[v * 3 + 1] = -j * len;
      uv[v * 2] = i / (n - 1);
      uv[v * 2 + 1] = j / Math.max(1, rows - 1);
      const join = (x: number, y: number, l: number, k: number) => {
        if (x < n && y >= 0 && y < rows)
          springs.push({
            a: v * 3,
            b: index(x, y) * 3,
            len: l * len,
            k: k * ks,
          });
      };
      join(i + 1, j, 1, 1);
      if (cloth) {
        join(i, j + 1, 1, 1);
        join(i + 1, j + 1, Math.SQRT2, 0.7);
        join(i + 1, j - 1, Math.SQRT2, 0.7);
        join(i + 2, j, 2, 0.5);
        join(i, j + 2, 2, 0.5);
        if (i < n - 1 && j < rows - 1)
          tri.push(v, v + 1, v + rows, v + 1, v + rows + 1, v + rows);
      }
    }
  const owned: T.Material[] = [],
    generated: T.Object3D[] = [],
    geometries: T.BufferGeometry[] = [];
  const ver = new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage);
  const clothGeo = new T.BufferGeometry();
  clothGeo.setAttribute("position", ver);
  clothGeo.setAttribute("uv", new T.BufferAttribute(uv, 2));
  clothGeo.setIndex(tri);
  geometries.push(clothGeo);
  let sheet: T.Mesh | undefined;
  if (cloth) {
    const saved = data.materials.get(String(prop(b, "clothMat")));
    const existing = root.children.find((c) => c instanceof T.Mesh) as
      T.Mesh | undefined;
    const mat =
      saved ??
      (existing
        ? Array.isArray(existing.material)
          ? existing.material[0]
          : existing.material
        : undefined) ??
      new T.MeshStandardMaterial({ color: 0xc9cac9, side: T.DoubleSide });
    if (!saved && !existing) owned.push(mat);
    if (mat instanceof T.ShaderMaterial) shadeDrape(mat);
    if (existing) existing.visible = false;
    sheet = new T.Mesh(clothGeo, mat);
    sheet.frustumCulled = false;
    sheet.layers.mask = root.layers.mask;
    root.add(sheet);
    generated.push(sheet);
  }
  const strand = cloth ? undefined : new T.BufferGeometry();
  if (strand) {
    strand.setAttribute("position", ver);
    const material = new T.LineBasicMaterial({ color: 0x91aeb9 });
    const line = new T.Line(strand, material);
    line.layers.mask = root.layers.mask;
    line.frustumCulled = false;
    root.add(line);
    generated.push(line);
    geometries.push(strand);
    owned.push(material);
  }
  let balls: T.InstancedMesh | undefined;
  if (!cloth || prop(b, "showMass")) {
    const ball = new T.SphereGeometry(num(b, "massSize", 0.1) * 0.5, 10, 8),
      m = new T.MeshStandardMaterial({ color: 0xc3c3c3 });
    geometries.push(ball);
    owned.push(m);
    balls = new T.InstancedMesh(ball, m, count);
    balls.frustumCulled = false;
    balls.layers.mask = root.layers.mask;
    root.add(balls);
    generated.push(balls);
  }
  const matrix = new T.Matrix4(),
    localSphere = new T.Vector3(),
    sphere = data.nodes.find((g) =>
      g.userData.unity?.components.includes("SphereCollider"),
    );
  const radius = sphere
    ? new T.Box3().setFromObject(sphere).getSize(new T.Vector3()).x / 2
    : 0;
  if (cloth && (!sphere || !radius)) throw Error("Cloth requires a sphere collider");
  if (sphere) root.worldToLocal(sphere.getWorldPosition(localSphere));
  const drape = cloth ? createDrape(n, len, pos, vel, springs, localSphere, radius) : undefined;
  const releaseGrab = drape && canvas && sheet && sphere
    ? bindDrapeGrab(canvas, camera, sheet, sphere, drape.grab) : undefined;
  function draw() {
    ver.needsUpdate = true;
    if (cloth) clothGeo.computeVertexNormals();
    if (balls) {
      for (let v = 0; v < count; v++)
        balls.setMatrixAt(
          v,
          matrix.makeTranslation(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]),
        );
      balls.instanceMatrix.needsUpdate = true;
    }
  }
  draw();
  let accumulator = 0, gravity=9.81, spring=1, wind=0, resistance=1, bend=.21;
  return {
    controls: [
      slider("Gravity (m/s²)","重力 (m/s²)",9.81,0,16,.01,v=>{gravity=v;}),
      slider("Spring stiffness","弹性刚度",1,.35,1,.01,v=>{spring=v;}),
      slider("Crosswind (m/s²)","侧风加速度 (m/s²)",0,-12,12,.1,v=>{wind=v;}),
      slider("Drag multiplier","空气阻力倍率",1,.5,1.5,.05,v=>{resistance=v;}),
      ...(cloth ? [slider("Bending stiffness","抗弯刚度",bend,.02,.95,.01,v=>{bend=v;})] : []),
    ],
    reset() { drape?.reset(); draw(); },
    pick(ray) {
      // The cloth and mass positions change every frame. Refresh their picking bounds on demand.
      (strand ?? clothGeo).computeBoundingSphere();
      if (cloth) clothGeo.computeBoundingBox();
      if (strand) ray.params.Line.threshold = Math.max(.04, len * .3);
      balls?.computeBoundingSphere();
      const hit = ray.intersectObjects(generated, false)[0];
      if (!hit || (drape && sphere && ray.intersectObject(sphere)[0]?.distance < hit.distance)) return;
      const center = root.worldToLocal(hit.point.clone());
      const inv = new T.Matrix4().copy(root.matrixWorld).invert();
      const push = ray.ray.direction.clone().transformDirection(inv);
      return {
        distance: hit.distance,
        activate() {
          for (let i = cloth ? 0 : 3; i < pos.length; i += 3) {
            const distance = Math.hypot(pos[i] - center.x, pos[i + 1] - center.y, pos[i + 2] - center.z);
            const strength = cloth ? 3.8 * Math.max(0, 1-distance/.36)
              : 5 * len * Math.max(0, 1 - distance / (2.5 * len));
            vel[i] += strength * push.x;
            vel[i + 1] += strength * (push.y + .7);
            vel[i + 2] += strength * push.z;
          }
        },
      };
    },
    update(_time, elapsed) {
      if (drape && sphere) {
        root.worldToLocal(sphere.getWorldPosition(localSphere));
        drape.advance(elapsed, gravity, spring, wind, resistance, bend);
        draw();
        return;
      }
      accumulator += Math.min(elapsed, 0.05) * 60;
      while (accumulator >= 1) {
        accumulator--;
        for (let k = 0; k < loops; k++) {
          for (let v = 0; v < count; v++) {
            const i = 3 * v;
            forces[i] = external[0] + wind * mass - resistance * drag * vel[i];
            forces[i + 1] = external[1] - gravity * mass - resistance * drag * vel[i + 1];
            forces[i + 2] = -external[2] - resistance * drag * vel[i + 2];
          }
          for (const s of springs) {
            const a = s.a,
              b = s.b,
              dx = pos[b] - pos[a],
              dy = pos[b + 1] - pos[a + 1],
              dz = pos[b + 2] - pos[a + 2],
              l = Math.hypot(dx, dy, dz) || 1e-6;
            const damping =
              ((vel[a] - vel[b]) * dx +
                (vel[a + 1] - vel[b + 1]) * dy +
                (vel[a + 2] - vel[b + 2]) * dz) /
              l;
            const f = (s.k * spring * (l - s.len) - kd * damping) / l;
            forces[a] += dx * f;
            forces[b] -= dx * f;
            forces[a + 1] += dy * f;
            forces[b + 1] -= dy * f;
            forces[a + 2] += dz * f;
            forces[b + 2] -= dz * f;
          }
          for (let i = 3; i < count * 3; i += 3) {
            for (let axis = 0; axis < 3; axis++) {
              const p = i + axis;
              if (explicit) pos[p] += vel[p] * dt;
              vel[p] += (forces[p] / mass) * dt;
              if (!explicit) pos[p] += vel[p] * dt;
            }
          }
        }
      }
      draw();
    },
    dispose() {
      releaseGrab?.();
      for (const m of generated) m.removeFromParent();
      owned.forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
      balls?.dispose();
    },
  };
}
export function installMotion(data: SceneResources, host: HTMLElement, camera: T.Camera, interactive: boolean) {
  const canvas = host.querySelector("canvas")!;
  const actions: Motion[] = [],
    types = new Set<string>(),
    moves: (() => void)[] = [];
  for (let i = 0; i < data.nodes.length; i++) {
    const root = data.nodes[i],
      node = data.manifest.nodes[i];
    if (!node.active) continue;
    for (const b of node.behaviours) {
      if (!b.enabled) continue;
      if (["Cloth", "Rope", "DemoLine1"].includes(b.type)) {
        actions.push(dynamics(data, root, b, camera, interactive ? canvas : undefined));
        types.add(b.type);
        continue;
      }
      const start = root.position.clone();
      if (b.type === "WaterBob") {
        const offset = Math.sin((i + 1) * 17.71);
        actions.push({
          update(t) {
            root.position.y =
              start.y -
              Math.sin((t + offset) * num(b, "period", 1)) *
                num(b, "height", 0.1);
          },
          dispose() {},
        });
        types.add(b.type);
        continue;
      }
      if (b.type !== "WaterBottle" && b.type !== "Ghost") continue;
      types.add(b.type);
      const mats = new Set<T.ShaderMaterial>();
      root.traverse((n) => {
        if (n instanceof T.Mesh)
          for (const m of Array.isArray(n.material) ? n.material : [n.material])
            if (m instanceof T.ShaderMaterial) mats.add(m);
      });
      const last = root.position.clone(),
        dir = new T.Vector3();
      let impulse = -1,
        wx = 0,
        wz = 0;
      const nudge = () => { impulse = 0; };
      moves.push(nudge);
      actions.push({
        pick(ray) {
          const hit = ray.intersectObject(root, true)[0];
          if (hit) return { distance: hit.distance, activate: nudge };
        },
        update(t, dt) {
          if (impulse >= 0) {
            impulse += dt;
            const arc = Math.min(1, impulse / 0.8);
            root.position.x =
              start.x + Math.sin(arc * Math.PI * 2) * Math.exp(-arc * 2) * 0.8;
            if (arc === 1) {
              impulse = -1;
              root.position.copy(start);
            }
          }
          dir.copy(last).sub(root.position);
          const length = dir.length();
          if (b.type === "WaterBottle") {
            const max = num(b, "MaxWobble", 0.03),
              wave = Math.sin(2 * Math.PI * num(b, "WobbleSpeed", 1) * t);
            wx *= 1 - dt;
            wz *= 1 - dt;
            for (const m of mats) {
              if (m.uniforms._WobbleX) m.uniforms._WobbleX.value = wx * wave;
              if (m.uniforms._WobbleZ) m.uniforms._WobbleZ.value = wz * wave;
            }
            if (dt > 0) {
              wx += T.MathUtils.clamp((dir.x / dt) * max, -max, max);
              wz += T.MathUtils.clamp((-dir.z / dt) * max, -max, max);
            }
          } else {
            dir.normalize();
            for (const m of mats) {
              const u = m.uniforms;
              if (u._Direction) u._Direction.value = [dir.x, dir.y, -dir.z];
              if (u._Power) u._Power.value = length * num(b, "power", 1);
              if (u._GhostColor) u._GhostColor.value = prop(b, "ghostColor");
            }
          }
          last.copy(root.position);
        },
        dispose() {},
      });
    }
  }
  if (!actions.length) return null;
  const canPick = interactive && actions.some(action => action.pick);
  const ray = new T.Raycaster(), cursor = new T.Vector2();
  const release = canPick ? bindCanvasTap(canvas, ({ x, y }) => {
    ray.layers.mask = camera.layers.mask;
    ray.setFromCamera(cursor.set(x * 2 - 1, y * 2 - 1), camera);
    const hits = actions.flatMap(action => action.pick?.(ray) ?? []);
    hits.sort((a, b) => a.distance - b.distance)[0]?.activate();
  }) : undefined;
  let button: HTMLButtonElement | undefined;
  if (moves.length) {
    button = document.createElement("button");
    button.type = "button";
    button.textContent = translate("Move model", "移动模型");
    button.onclick = () => moves.forEach((m) => m());
    (host.closest(".viewport") ?? host).after(button);
  }
  return {
    implemented: [...types],
    reset() { for (const action of actions) action.reset?.(); },
    controls: actions.flatMap(action=>action.controls ?? []),
    interactionHint: canPick ? (types.has("Cloth")
      ? { en: "Drag the fabric to lift it or tap to push", zh: "拖动布面提起，松手落下，点按施力" }
      : moves.length
      ? { en: "Tap a model to nudge it", zh: "点按模型使它晃动" }
      : { en: "Tap the cloth or a mass to give it a push", zh: "点按布面或质点，观察受力后的摆动" }) : undefined,
    update(time: number, dt: number) {
      for (const a of actions) a.update(time, dt);
    },
    dispose() {
      release?.();
      button?.remove();
      actions.forEach((a) => a.dispose());
    },
  };
}
