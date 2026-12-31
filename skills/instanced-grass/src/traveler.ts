import type { JumpMotor } from "./jump";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// RobotExpressive by Quaternius, CC0. Each viewer owns its parsed scene;
// materials, fingers' skeletons and the mixer never leak into other studies.
export async function loadTraveler(url: string) {
  const { scene: rig, animations } = await new GLTFLoader().loadAsync(url);
  const actor = new T.Group();
  actor.name = "RobotExpressive";
  const mixer = new T.AnimationMixer(rig);
  function clip(name: string) {
    const animation = T.AnimationClip.findByName(animations, name);
    if (!animation) throw new Error("RobotExpressive: missing " + name);
    return mixer.clipAction(animation).play();
  }
  const idle = clip("Idle"),
    walk = clip("Walking"),
    run = clip("Running");
  // Strip shared vertical travel from the robot's three root tracks;
  // the motor owns altitude, the clip owns articulation.
  const leap = clip("Jump");
  leap.setEffectiveWeight(0);
  const roots = leap
    .getClip()
    .tracks.filter((t) => /^(Foot[.]?[LR]|Body)[.]position$/.test(t.name));
  const feet = roots.filter((t) => t.name.startsWith("Foot"));
  if (roots.length !== 3 || feet.length !== 2)
    throw Error("Unexpected RobotExpressive Jump tracks");
  for (let i = 1; i < feet[0].values.length; i += 3) {
    const lift = Math.min(
      feet[0].values[i] - feet[0].values[1],
      feet[1].values[i] - feet[1].values[1],
    );
    for (const track of roots) track.values[i] -= lift;
  }
  walk.setEffectiveWeight(0);
  run.setEffectiveWeight(0);
  mixer.update(0);
  const bounds = new T.Box3().setFromObject(rig, true);
  const scale = 1.82 / (bounds.max.y - bounds.min.y);
  rig.scale.multiplyScalar(scale);
  rig.position.y = -bounds.min.y * scale;
  actor.add(rig);
  const look = dressTraveler(rig);
  let gait = 0,
    clock = 0;
  function pose(
    dt: number,
    speed: number,
    wind: number,
    flow: T.Vector2,
    jump?: JumpMotor,
  ) {
    // Walk and run have the same cycle length. Keep heel strikes aligned
    // across the blend instead of restarting either clip at the threshold.
    const moving = T.MathUtils.smoothstep(speed, 0, 1.3);
    const sprint = T.MathUtils.smoothstep(speed, 1.8, 4.1);
    gait += (dt * speed) / T.MathUtils.lerp(1.46, 2.75, sprint);
    clock += dt;
    const frame = jump?.clipFrame ?? 0;
    const w =
      T.MathUtils.smoothstep(frame, 0, 2) *
      (1 - T.MathUtils.smoothstep(frame, 15, 17));
    leap.time = (leap.getClip().duration * frame) / 17;
    leap.setEffectiveWeight(w);
    idle.setEffectiveWeight((1 - moving) * (1 - w));
    walk.setEffectiveWeight(moving * (1 - sprint) * (1 - w));
    run.setEffectiveWeight(moving * sprint * (1 - w));
    idle.time = clock % idle.getClip().duration;
    walk.time = (gait % 1) * walk.getClip().duration;
    run.time = (gait % 1) * run.getClip().duration;
    mixer.update(0);
    const yaw = actor.parent?.rotation.y ?? actor.rotation.y;
    const crossWind = (flow.x * Math.cos(yaw) - flow.y * Math.sin(yaw)) * wind;
    look.scarf(clock, speed, wind, crossWind);
  }
  function dispose() {
    actor.removeFromParent();
    mixer.stopAllAction();
    mixer.uncacheRoot(rig);
    look.dispose();
  }
  return {
    actor,
    pose,
    dispose,
    reset() {
      gait = clock = 0;
    },
    snapshot() {
      const phase = gait,
        time = clock;
      return () => {
        gait = phase;
        clock = time;
      };
    },
  };
}

// Both the roam motor and the independent clip player keep the original
// helmet, emissive lenses and wind-deformed scarf on the same joints.
export function dressTraveler(rig: T.Group) {
  const shells = new Map<string, T.MeshStandardMaterial>();
  rig.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const m = node.material as T.MeshStandardMaterial;
    const part =
      m.name === "Main" && node.name.startsWith("Head") ? "Helmet" : m.name;
    let surface = shells.get(part);
    if (!surface) {
      surface = m.clone();
      const colors: Record<string, number> = {
        Helmet: 0xffc147,
        Main: 0xfaa12d,
        Grey: 0x25364a,
        Black: 0x081a2d,
      };
      surface.color.setHex(colors[part]);
      surface.metalness = 0.15;
      surface.roughness = part === "Black" ? 0.19 : 0.4;
      shells.set(part, surface);
    }
    m.dispose();
    node.material = surface;
    // Several parts use morphs or finger bones. The whole rig is always
    // near the focus; rest-pose bounds can reject a moving hand.
    node.frustumCulled = false;
  });
  const head = rig.getObjectByName("Head");
  if (!head) throw new Error("RobotExpressive: missing head joint");
  const lamp = new T.MeshBasicMaterial({ color: 0x9efbff, toneMapped: false });
  const lenses = new T.InstancedMesh(new T.SphereGeometry(1, 12, 8), lamp, 2);
  const lensMatrix = new T.Matrix4();
  for (let i = 0; i < 2; i++) {
    lensMatrix
      .makeScale(0.00157, 0.00206, 0.00068)
      .setPosition(i ? 0.0071 : -0.0071, 0.00625, 0.01336);
    lenses.setMatrixAt(i, lensMatrix);
  }
  head.add(lenses);
  const neck = rig.getObjectByName("Neck");
  if (!neck) throw new Error("RobotExpressive: missing neck joint");
  const knot = new T.Group();
  neck.add(knot);
  // The source joints use centimetres. Attach the collar to the neck
  // rather than to the character origin so it bobs on the gait.
  knot.scale.setScalar(0.01);
  const cloth = new T.MeshStandardMaterial({
    color: 0xeb301c,
    emissive: 0x4e0703,
    roughness: 0.88,
    side: T.DoubleSide,
  });
  const collar = new T.Mesh(new T.TorusGeometry(0.73, 0.18, 7, 24), cloth);
  collar.rotation.x = Math.PI / 2 + 0.12;
  collar.position.y = -0.1;
  knot.add(collar);

  const sections = 14;
  const strip = new T.PlaneGeometry(1, 1, 1, sections);
  // Woven gold edging, carried in the same draw as the scarf.
  const thread = [];
  for (let i = 0; i <= sections; i++) {
    const gold = i === sections - 2;
    for (const side of [1, 0.84])
      thread.push(side, gold ? 6 : side, gold ? 1.6 : side);
  }
  strip.setAttribute("color", new T.Float32BufferAttribute(thread, 3));
  const silk = cloth.clone();
  silk.vertexColors = true;
  const vertices = strip.getAttribute("position") as T.BufferAttribute;
  vertices.setUsage(T.DynamicDrawUsage);
  const scarf = new T.Mesh(strip, silk);
  scarf.frustumCulled = false;
  knot.add(scarf);
  function updateScarf(clock: number, speed: number, wind: number, crossWind: number) {
    const lift = Math.min(1, wind * 0.8 + speed * 0.17);
    for (let i = 0; i <= sections; i++) {
      const t = i / sections,
        wave = Math.sin(t * 7 - clock * 6);
      const x = -0.45 + (-0.86 + crossWind * 2.35) * t + 0.2 * t * wave;
      const y =
        -0.13 - (1.82 - lift * 1.33) * t + 0.25 * t * wave * (0.28 + lift);
      const z = -0.76 - t * (0.52 + lift * 1.13);
      const width = 0.28 - 0.08 * t;
      vertices.setXYZ(i * 2, x + width * 0.34, y - width, z + 0.03);
      vertices.setXYZ(i * 2 + 1, x - width * 0.34, y + width, z - 0.03);
    }
    vertices.needsUpdate = true;
    strip.computeVertexNormals();
  }
  function dispose() {
    const skeletons = new Set<T.Skeleton>();
    rig.traverse((node) => {
      if (node instanceof T.Mesh) node.geometry.dispose();
      if (node instanceof T.SkinnedMesh) skeletons.add(node.skeleton);
    });
    for (const s of skeletons) s.dispose();
    for (const m of shells.values()) m.dispose();
    cloth.dispose();
    silk.dispose();
    lenses.dispose();
    lamp.dispose();
  }
  return { scarf: updateScarf, dispose };
}
