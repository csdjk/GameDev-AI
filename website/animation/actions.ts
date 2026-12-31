import * as T from "three";
import waterStrikeEntry from "../../skills/water-strike/entry.json";
import { loadQuinn } from "../catalog/preview-model";
import { perform } from "./object";
import type { Motion } from "./types";

// Reuse the original pose drivers without binding effect-specific lighting
// or hit decals to the isolated character's NPR material.
async function cast() {
  const asset = await loadQuinn();
  return { animations: asset.animations, instantiate: () => asset.instantiate() };
}

// The fastest half turns fall between the viewer's regular pose samples.
// Tight limits include the equipped mesh at 120 Hz and the tip at 720 Hz.
async function waterStrike() {
  const { createFighter, duration, strikeFrame } = await import("../../skills/water-strike/src/fighter");
  const quinn = (await cast()).instantiate();
  const fighter = createFighter(quinn.actor);
  const bounds = new T.Box3(new T.Vector3(-3.41, -.01, -2.14), new T.Vector3(2.45, 3.06, 3.09));
  return perform(quinn.actor, duration, t => fighter.pose(strikeFrame(t)), () => {
    fighter.dispose();
    quinn.dispose();
  }, { bounds });
}

async function crimsonCross() {
  const { createPerformer, DURATION } = await import("../../skills/crimson-cross/src/performer");
  const fighter = await createPerformer();
  const bounds = new T.Box3(new T.Vector3(-2.77, -.01, -2.44), new T.Vector3(2.42, 4.71, 2.78));
  return perform(fighter.rig.actor, DURATION, fighter.sample, fighter.dispose, { bounds });
}

async function basaltTide() {
  const { createStomper, stompDuration } = await import("../../skills/basalt-tide/src/stomper");
  const caster = createStomper(await cast());
  return perform(caster.root, stompDuration, t => caster.update(t, 0), caster.dispose);
}

async function tidalLance() {
  const { createCaster, castDuration, castFloor } = await import("../../skills/tidal-lance/src/caster");
  const caster = createCaster(await cast());
  return perform(caster.pivot, castDuration, caster.update, caster.dispose, { floor: castFloor });
}

async function flashCleave() {
  const [{ createStriker, strikeFloor }, { createCleaveSword, duration, strikeAge }, { controls }] = await Promise.all([
    import("../../skills/perfect-parry/src/striker"),
    import("../../skills/perfect-parry/src/sword"),
    import("../../skills/perfect-parry/entry.json"),
  ]);
  const hitStop = controls.find(c => c.key === "pauseTime")?.default;
  if (typeof hitStop !== "number") throw new Error("Missing Flash Cleave hit stop");
  const striker = createStriker(await cast());
  const sword = createCleaveSword();
  const root = new T.Group();
  root.add(striker.pivot, sword);
  const normal = new T.Vector3();
  sword.matrixAutoUpdate = false;
  return perform(root, duration, t => {
    const age = strikeAge(t, hitStop);
    striker.update(age);
    sword.material.uniforms.elapsed.value = age;
    normal.crossVectors(striker.blade, striker.edge);
    sword.matrix.makeBasis(striker.blade, striker.edge, normal).setPosition(striker.palm);
    sword.matrixWorldNeedsUpdate = true;
  }, () => {
    striker.dispose();
    sword.geometry.dispose();
    sword.material.dispose();
  }, { floor: strikeFloor });
}

async function inkSlash(role: "duel" | "hero" | "defender") {
  const [{ createFighters }, { beats, duration, measureContacts, preset }] = await Promise.all([
    import("../../skills/ink-slash/src/fighters"),
    import("../../skills/ink-slash/src/motion"),
  ]);
  const settings = preset("ink");
  const stroke = new T.Group();
  stroke.position.set(-.94, 0, 0);
  const hits: (T.Vector3 | null)[] = [];
  measureContacts(settings, new T.Vector3(1, 0, 0), beats.map(() => new T.Vector3()), hits);
  const fighters = createFighters(await cast(), new T.Vector3(1.45, 0, 0));
  // The hold on impact and the defender's knockback use the very same clock.
  // Isolate one role by mounting only its subtree, not the offstage opponent.
  const subject = role === "duel" ? fighters.root : fighters[role].base;
  return perform(subject, duration, t => fighters.sample(t, settings, stroke, hits), fighters.dispose);
}

export const skillMotions: readonly Motion[] = [
  { id: "water-strike", source: "water-strike", ...waterStrikeEntry.title, aliases: waterStrikeEntry.aliases, create: waterStrike },
  { id: "crimson-cross", source: "crimson-cross", zh: "赤月裂斩", en: "Crimson Cross", create: crimsonCross },
  { id: "perfect-parry", source: "perfect-parry", zh: "瞬影重斩", en: "Flash Cleave", create: flashCleave },
  { id: "tidal-lance", source: "tidal-lance", zh: "潮涌水束", en: "Tidal Lance", create: tidalLance },
  { id: "basalt-tide", source: "basalt-tide", zh: "熔岩地刺", en: "Basalt Tide", create: basaltTide },
  { id: "ink-slash", source: "ink-slash", zh: "水墨挥斩 · 对练", en: "Ink Slash · Duel", create: () => inkSlash("duel") },
  { id: "ink-slash-hero", source: "ink-slash", zh: "水墨挥斩 · 进攻", en: "Ink Slash · Attack", create: () => inkSlash("hero") },
  { id: "ink-slash-defender", source: "ink-slash", zh: "水墨挥斩 · 防守", en: "Ink Slash · Guard", create: () => inkSlash("defender") },
];
