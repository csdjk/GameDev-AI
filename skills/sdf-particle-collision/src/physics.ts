export type Shape = "sphere" | "box" | "torus";
export type Particle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number };
export type Settings = { shape: Shape; colliderX: number; angle: number; bounce: number; gravity: number; collision: boolean };
export const PARTICLE_RADIUS = .026;
export const FLOOR_Y = -1.6;
export const STEP_HZ = 120;
const MAX_LIFE = 6.5;
export const REPLAY_TICKS = (MAX_LIFE + 2) * STEP_HZ;

/** All distances are world units. angle is radians, matching Three.js rotation.y. */
export function signedDistance(x: number, y: number, z: number, shape: Shape, centerX = 0, angle = 0) {
  const c = Math.cos(angle), s = Math.sin(angle), px = x - centerX;
  const qx = c * px - s * z, qz = s * px + c * z;
  if (shape === "sphere") return Math.hypot(qx, y, qz) - .85;
  if (shape === "torus") return Math.hypot(Math.hypot(qx, y) - .72, qz) - .24;
  const dx = Math.abs(qx) - .61, dy = Math.abs(y) - .51, dz = Math.abs(qz) - .41;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0) - .14;
}

/** Project out of the surface before reflecting only inward normal velocity. */
export function resolveCollision(p: Particle, settings: Settings) {
  if (!settings.collision) return false;
  // All three primitives and their collision margin fit inside this slab.
  if (Math.abs(p.y) > .96 + PARTICLE_RADIUS) return false;
  const { shape, colliderX, angle, bounce } = settings;
  let hit = false;
  for (let iteration = 0; iteration < 5; iteration++) {
    const distance = signedDistance(p.x, p.y, p.z, shape, colliderX, angle);
    if (distance >= PARTICLE_RADIUS - .00001) break;
    const e = .0005;
    let nx = signedDistance(p.x + e, p.y, p.z, shape, colliderX, angle) - signedDistance(p.x - e, p.y, p.z, shape, colliderX, angle);
    let ny = signedDistance(p.x, p.y + e, p.z, shape, colliderX, angle) - signedDistance(p.x, p.y - e, p.z, shape, colliderX, angle);
    let nz = signedDistance(p.x, p.y, p.z + e, shape, colliderX, angle) - signedDistance(p.x, p.y, p.z - e, shape, colliderX, angle);
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-9) { nx = 0; ny = 1; nz = 0; }
    else { nx /= length; ny /= length; nz /= length; }
    const correction = PARTICLE_RADIUS - distance + .0001;
    p.x += nx * correction; p.y += ny * correction; p.z += nz * correction;
    const inward = p.vx * nx + p.vy * ny + p.vz * nz;
    if (inward < 0) {
      p.vx -= (1 + bounce) * inward * nx;
      p.vy -= (1 + bounce) * inward * ny;
      p.vz -= (1 + bounce) * inward * nz;
    }
    hit = true;
  }
  return hit;
}

export class ParticleWorld {
  readonly particles: Particle[] = [];
  readonly positions: Float32Array;
  // XYZ velocity and a short-lived contact signal for the particle sprites.
  readonly motion: Float32Array;
  count: number;
  collisions = 0;
  // Fired on real impulses, before a particle can be reused by spawn().
  onImpact?: (p: Particle, floor: boolean) => void;
  private seed = 78257;
  private readonly period: Uint16Array;
  private readonly offset: Uint16Array;
  tick = 0;
  readonly capacity: number;
  constructor(capacity = 1600, count = 900) {
    this.capacity = capacity;
    this.count = Math.max(0, Math.min(capacity, count));
    this.positions = new Float32Array(capacity * 3);
    this.motion = new Float32Array(capacity * 4);
    this.period = new Uint16Array(capacity);
    this.offset = new Uint16Array(capacity);
    for (let i = 0; i < capacity; i++) {
      const p: Particle = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1 };
      this.spawn(p, true);
      this.period[i] = Math.ceil(p.life * STEP_HZ);
      this.offset[i] = Math.floor(p.age * STEP_HZ);
      this.particles.push(p);
    }
    this.copyPositions();
  }
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  private spawn(p: Particle, initial = false) {
    p.x = (this.random() - .5) * 1.7;
    p.y = 1.75 + this.random() * (initial ? 2.8 : .3);
    p.z = (this.random() - .5) * .9;
    p.vx = (this.random() - .5) * .12;
    p.vy = -.2 - this.random() * .45;
    p.vz = (this.random() - .5) * .12;
    p.age = 0;
    if (initial) {
      p.life = 4 + this.random() * (MAX_LIFE - 4);
      p.age = this.random() * p.life;
    }
  }
  reset(tick = 0) {
    this.seed = 78257;
    this.tick = tick;
    this.collisions = 0;
    this.motion.fill(0);
    for (const p of this.particles) this.spawn(p, true);
    this.copyPositions();
  }
  // Each emitter has a staggered renewal time, independent of its hits.
  // One full lifetime replaces every particle. The extra 2s clears the
  // short-lived ripples, bounding the work even for a very late share link.
  replay(tick: number, settings: Settings, pose?: (tick: number) => void) {
    if (!Number.isSafeInteger(tick) || tick < 0) return;
    this.reset(Math.max(0, tick - REPLAY_TICKS));
    while (this.tick < tick) {
      pose?.(this.tick);
      this.step(1 / STEP_HZ, settings);
    }
    this.copyPositions();
  }
  step(dt: number, settings: Settings) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    dt = Math.min(dt, 1 / STEP_HZ);
    this.tick++;
    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i];
      p.age += dt;
      p.vy -= settings.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const signal = i * 4 + 3;
      this.motion[signal] = Math.max(0, this.motion[signal] - dt * 1.67);
      const vx = p.vx, vy = p.vy, vz = p.vz;
      if (resolveCollision(p, settings)) {
        this.collisions++;
        const impulse = Math.hypot(p.vx - vx, p.vy - vy, p.vz - vz);
        this.motion[signal] = Math.max(this.motion[signal], Math.min(1, impulse * .55));
        if (impulse > .55) this.onImpact?.(p, false);
      }
      if (p.y < FLOOR_Y + PARTICLE_RADIUS) {
        p.y = FLOOR_Y + PARTICLE_RADIUS;
        if (p.vy < -.82) this.onImpact?.(p, true);
        if (p.vy < 0) p.vy = -p.vy * settings.bounce * .68;
        p.vx *= .96; p.vz *= .96;
      }
      if ((this.tick + this.offset[i]) % this.period[i] === 0 || Math.abs(p.x) > 2.5 || Math.abs(p.z) > 2.5) {
        this.seed = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(this.tick, 0x85ebca6b);
        this.spawn(p);
        this.motion[signal] = 0;
      }
    }
  }
  project(settings: Settings) {
    for (let i = 0; i < this.count; i++) {
      if (settings.collision) resolveCollision(this.particles[i], settings);
      else this.motion[i * 4 + 3] = 0;
    }
    this.copyPositions();
  }
  // When a paused drag previews a different pose, project a scratch particle.
  // Only the next physics step may commit impulses to the simulation.
  copyPositions(preview?: Settings) {
    const scratch = preview?.collision ? {} as Particle : null;
    for (let i = 0; i < this.count; i++) {
      const p = scratch ? Object.assign(scratch, this.particles[i]) : this.particles[i], j = i * 3;
      if (scratch && preview) resolveCollision(p, preview);
      this.positions[j] = p.x; this.positions[j + 1] = p.y; this.positions[j + 2] = p.z;
      this.motion[i * 4] = p.vx; this.motion[i * 4 + 1] = p.vy; this.motion[i * 4 + 2] = p.vz;
    }
  }
}
