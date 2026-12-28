import assert from "node:assert/strict";
import { ParticleWorld, signedDistance, resolveCollision, PARTICLE_RADIUS, FLOOR_Y } from "../src/physics.ts";

let state = 424242;
const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
let projected = 0;
for (const shape of ["sphere", "box", "torus"]) {
  for (let sample = 0; sample < 5000; sample++) {
    const settings = { shape, colliderX: random() * 1.5 - .75, angle: (random() - .5) * Math.PI, bounce: random(), gravity: 3.5, collision: true };
    const p = { x: settings.colliderX + (random() - .5) * 2, y: (random() - .5) * 2, z: (random() - .5) * 2, vx: random() * 4 - 2, vy: random() * 4 - 2, vz: random() * 4 - 2, age: 0, life: 5 };
    const before = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
    if (resolveCollision(p, settings)) projected++;
    assert.ok(Object.values(p).every(Number.isFinite), "Collision state remains finite");
    assert.ok(signedDistance(p.x, p.y, p.z, shape, settings.colliderX, settings.angle) >= PARTICLE_RADIUS - .0002, JSON.stringify({ shape, settings, p }));
    assert.ok(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz <= before + 1e-9, "Restitution <= 1 does not add kinetic energy");
  }
  for (const bounce of [0, 1]) {
    const settings = { shape, colliderX: .6, angle: -1.3, bounce, gravity: 8, collision: true };
    const world = new ParticleWorld(120, 120);
    for (let frame = 0; frame < 900; frame++) {
      world.step(1 / 120, settings);
      for (const p of world.particles) {
        assert.ok(Object.values(p).every(Number.isFinite));
        assert.ok(p.y >= FLOOR_Y + PARTICLE_RADIUS - 1e-8);
        assert.ok(signedDistance(p.x, p.y, p.z, shape, settings.colliderX, settings.angle) >= PARTICLE_RADIUS - .0002);
      }
    }
  }
}
const settings = { shape: "sphere", colliderX: 0, angle: 0, bounce: 0, gravity: 3.5, collision: true };
const center = { x: 0, y: 0, z: 0, vx: 0, vy: -1, vz: 0, age: 0, life: 5 };
resolveCollision(center, settings);
assert.ok(signedDistance(center.x, center.y, center.z, "sphere") >= PARTICLE_RADIUS - .0002, "Zero gradient center is resolved");
assert.ok(center.vy >= 0, "Zero bounce removes inward normal velocity");
const disabled = { x: 0, y: 0, z: 0, vx: 1, vy: -1, vz: 0, age: 0, life: 5 };
const copy = { ...disabled };
assert.equal(resolveCollision(disabled, { ...settings, collision: false }), false);
assert.deepEqual(disabled, copy);
const a = new ParticleWorld(100, 100), b = new ParticleWorld(100, 100);
for (let frame = 0; frame < 300; frame++) { a.step(1 / 120, settings); b.step(1 / 120, settings); }
assert.deepEqual(a.particles, b.particles, "Seed and fixed steps reproduce the simulation");
const snapshot = structuredClone(a.particles);
for (const bad of [0, -1, NaN, Infinity]) a.step(bad, settings);
assert.deepEqual(a.particles, snapshot, "Invalid or paused timesteps do not advance");
const contact = { ...settings, colliderX: -.34, shape: "torus", angle: .72, bounce: .86 };
const live = new ParticleWorld(180, 180), replay = new ParticleWorld(180, 180);
for (const end of [211, 326, 2233, 17006]) {
  while (live.tick < end) live.step(1 / 120, contact);
  live.copyPositions();
  replay.replay(end, contact);
  assert.deepEqual(replay.positions, live.positions, "Late seek restores the displayed positions");
  assert.deepEqual(replay.motion, live.motion, "Late seek restores velocity and heat");
  const pose = structuredClone(live.particles);
  live.copyPositions({ ...contact, colliderX: .43 });
  assert.deepEqual(live.particles, pose, "Dragging a paused surface cannot apply impulses");
  live.copyPositions();
  assert.deepEqual(live.positions, replay.positions, "Cancel restores the exact frame");
}
console.log("SDF properties passed: 15,000 random collision states, " + projected + " projections, six 900-step extreme simulations, determinism and pause.");
