import * as T from "three";
import { meadowModelSources } from "../catalog/meadow-models";
import { loadSwordCompanion, loadYae, runSpeed, walkSpeed, yaeStride } from "../../skills/instanced-grass/src/companions";
import { cloudRegalia, cloudSilk, loadEclipse, type Eclipse } from "../../skills/instanced-grass/src/cloud-regalia";
import { createSwordMotion, swordTiming } from "../../skills/instanced-grass/src/flame-arc";
import { JumpMotor } from "../../skills/instanced-grass/src/jump";
import type { Sunlight } from "../../skills/instanced-grass/src/wardrobe";
import type { Motion, Performance } from "./types";
import { perform } from "./object";

type Swordsman = "quinn" | "yae";
type Action = "guard" | "jump" | "combo" | 0 | 1 | 2;

// Measured in the walker's frame over the full swings of both rigs. Bound
// the moving tip as well as the actor, without replaying cloth during layout.
function sweepBounds(action: Action) {
  if (action === "guard" || action === "jump") {
    return new T.Box3(new T.Vector3(-1.5, 0, -0.7), new T.Vector3(0.62, action === "jump" ? 2.82 : 1.92, 1));
  }
  const overhead = action === 2 || action === "combo";
  return new T.Box3(new T.Vector3(-1.75, 0, -0.72), new T.Vector3(1.56, overhead ? 2.8 : 2.1, 2));
}

function studioLight(): Sunlight {
  return {
    sun: { value: new T.Vector3(-0.5, 0.8, 0.6).normalize() },
    solarTint: { value: new T.Color() },
    daylight: { value: new T.Vector2(1, 1) },
    fireCenter: { value: new T.Vector4(0, 0, 0, 0) },
    bladeLight: { value: new T.Vector4(0, 0, 0, 0) },
    fireLight: { value: 0 },
    emberColor: { value: new T.Color(0) },
  };
}

// Share the painted blade and its two simulated silk strips, without creating
// the meadow, the cutting trail, the fire system or any input handlers.
function equipment(model: Eclipse, characterLight: Sunlight) {
  const uniforms = {
    sun: characterLight.sun, fireHue: { value: 18 }, swordFlame: { value: 1 }, swordGlow: { value: 1 },
    flow: { value: new T.Vector2() }, strength: { value: 0 },
  };
  const blade = cloudRegalia({ uniforms, characterLight }, model);
  const silk = cloudSilk({ uniforms, characterLight });
  blade.mesh.castShadow = blade.mesh.receiveShadow = true;
  return {
    blade,
    silk,
    dispose() {
      blade.mesh.material.dispose();
      silk.mesh.geometry.dispose();
      silk.mesh.material.dispose();
    },
  };
}

export async function createEclipseModel(): Promise<Performance> {
  const model = await loadEclipse();
  const prop = equipment(model, studioLight());
  const root = new T.Group();
  root.add(prop.blade.mesh, prop.silk.mesh);
  prop.silk.update(prop.blade.mesh, 0, 0, false, true);
  return {
    root,
    duration: 0,
    sample() {},
    dispose() {
      root.removeFromParent();
      prop.dispose();
      model.dispose();
    },
  };
}

// Evaluate the same bounded substeps as the live gesture. Seek backwards
// from rest so wrist damping, jump physics and cloth do not accumulate.
function sampler(duration: number, reset: () => void, advance: (dt: number, time: number, present: boolean) => void) {
  const hz = 120;
  let tick = -1;
  return (seconds: number) => {
    const end = Math.round(T.MathUtils.clamp(seconds, 0, duration) * hz);
    if (tick < 0 || end < tick) {
      reset();
      tick = 0;
      advance(0, 0, end === 0);
    }
    while (tick < end) {
      tick++;
      advance(1 / hz, tick / hz, tick === end);
    }
  };
}

async function unarmed(speed: number, duration: number): Promise<Performance> {
  const sources = await meadowModelSources();
  if (!sources.yae) throw Error("Missing local Yae model");
  const body = await loadYae(sources.yae, studioLight());
  const root = new T.Group();
  root.add(body.actor);
  const flow = new T.Vector2();
  const sample = sampler(duration, body.reset, dt => {
    body.pose(dt, speed, 0, flow);
    body.settle(dt, 0, flow);
  });
  return perform(root, duration, sample, body.dispose, {
    bounds: new T.Box3(new T.Vector3(-0.45, 0, -0.8), new T.Vector3(0.45, 1.92, 0.8)),
  });
}

export function createYaeModel(): Promise<Performance> {
  return unarmed(0, 0);
}

async function armed(id: Swordsman, action: Action): Promise<Performance> {
  const light = studioLight();
  const traveler = await loadSwordCompanion(id, await meadowModelSources(), light);
  const prop = equipment(traveler.eclipse, light);
  const { blade, silk } = prop;
  const root = new T.Group(), actor = new T.Group();
  actor.add(traveler.actor);
  root.add(actor, blade.mesh, silk.mesh);
  const jump = new JumpMotor();
  const motion = createSwordMotion(actor, traveler.rig, jump, blade, () => 0);
  const flow = new T.Vector2();
  const lastStart = swordTiming[0].chainAt + swordTiming[1].chainAt;
  const duration = typeof action === "number" ? swordTiming[action].duration
    : action === "combo" ? lastStart + swordTiming[2].duration : action === "jump" ? 1.15 : 4;
  const noContact = () => false;
  function reset() {
    motion.restore();
    motion.reset();
    traveler.reset();
    jump.reset();
    silk.reset();
    actor.position.y = 0;
  }
  const sample = sampler(duration, reset, (dt, time, present) => {
    jump.step(dt, actor.position, 0);
    motion.restore();
    traveler.pose(dt, 0, 0, flow, jump);
    const chain = action === "combo" && time < lastStart + swordTiming[2].chainAt;
    motion.update(dt, chain && dt > 0, false, noContact);
    silk.update(blade.mesh, dt, time, false, present);
    if ("settle" in traveler) traveler.settle(dt, 0, flow);
    if (dt === 0) {
      if (action === "jump") jump.request();
      else if (action === "combo") motion.begin(0);
      else if (typeof action === "number") motion.begin(action);
    }
  });
  return perform(root, duration, sample, () => {
    motion.dispose();
    prop.dispose();
    traveler.dispose();
  }, { bounds: sweepBounds(action) });
}

export function fieldMotions(id: Swordsman): readonly Motion[] {
  const source = "instanced-grass";
  const sword = (key: string, zh: string, en: string, action: Action): Motion => ({
    id: key, zh, en, source, create: () => armed(id, action),
  });
  const motions: Motion[] = [];
  if (id === "yae") {
    const body = (key: string, zh: string, en: string, speed: number): Motion => ({
      id: key, zh, en, source, create: () => unarmed(speed, speed ? 2 * yaeStride(speed) / speed : 2 * Math.PI / 2.5),
    });
    motions.push(body("idle", "待机", "Idle", 0), body("walking", "行走", "Walk", walkSpeed), body("running", "奔跑", "Run", runSpeed));
  }
  return [
    ...motions,
    sword("sword-idle", "持剑待机", "Sword stance", "guard"),
    sword("sword-jump", "持剑跳跃", "Sword jump", "jump"),
    sword("sword-slash", "持剑斜斩", "Diagonal slash", 0),
    sword("sword-sweep", "反手横扫", "Reverse sweep", 1),
    sword("sword-cleave", "举剑下劈", "Overhead cut", 2),
    sword("sword-combo", "持剑三连击", "Three-hit combo", "combo"),
  ];
}
