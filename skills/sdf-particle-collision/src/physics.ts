export type Shape = "sphere" | "box" | "torus";
export type Particle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number };
export type Settings = { shape: Shape; colliderX: number; angle: number; bounce: number; gravity: number; collision: boolean };
export const PARTICLE_RADIUS = .026;
export const FLOOR_Y = -1.6;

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
  private seed = 78257;
  readonly capacity: number;
  constructor(capacity = 1600, count = 900) {
    this.capacity = capacity;
    this.count = Math.max(0, Math.min(capacity, count));
    this.positions = new Float32Array(capacity * 3);
    this.motion = new Float32Array(capacity * 4);
    for (let i = 0; i < capacity; i++) {
      const p: Particle = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1 };
      this.spawn(p, true);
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
    p.life = 4 + this.random() * 2.5;
  }
  reset() {
    this.seed = 78257;
    this.collisions = 0;
    this.motion.fill(0);
    for (const p of this.particles) this.spawn(p, true);
    this.copyPositions();
  }
  step(dt: number, settings: Settings) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    dt = Math.min(dt, 1 / 120);
    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i];
      p.age += dt;
      p.vy -= settings.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const signal = i * 4 + 3;
      this.motion[signal] = Math.max(0, this.motion[signal] - dt * 4);
      const vx = p.vx, vy = p.vy, vz = p.vz;
      if (resolveCollision(p, settings)) {
        this.collisions++;
        const impulse = Math.hypot(p.vx - vx, p.vy - vy, p.vz - vz);
        this.motion[signal] = Math.max(this.motion[signal], Math.min(1, impulse * .55));
      }
      if (p.y < FLOOR_Y + PARTICLE_RADIUS) {
        p.y = FLOOR_Y + PARTICLE_RADIUS;
        if (p.vy < 0) p.vy = -p.vy * settings.bounce * .68;
        p.vx *= .96; p.vz *= .96;
      }
      if (p.age > p.life || Math.abs(p.x) > 2.5 || Math.abs(p.z) > 2.5) {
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
  copyPositions() {
    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i], j = i * 3;
      this.positions[j] = p.x; this.positions[j + 1] = p.y; this.positions[j + 2] = p.z;
      this.motion[i * 4] = p.vx; this.motion[i * 4 + 1] = p.vy; this.motion[i * 4 + 2] = p.vz;
    }
  }
}
