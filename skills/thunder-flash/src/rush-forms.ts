import * as T from "three";
import { clamp, ease, random } from "../../tide-cut/src/motion";
import type { FlashSettings, Performer } from "./index";
import { coiledTrunk, FPS, HIT, rearFoot, trunk } from "./pose";
import { type Ink, wakeGold } from "./strokes";

const { atan2, sin, cos, PI, min, max } = Math;
const Y = new T.Vector3(0, 1, 0);
const Z = new T.Vector3(0, 0, 1);
const vector = () => new T.Vector3();
const launchPose = 54;
const hipShift = vector().set(coiledTrunk[0](launchPose) - trunk[0](launchPose), 0,
  coiledTrunk[2](launchPose) - trunk[2](launchPose));
const rearContact = vector().set(
  rearFoot[0](launchPose) - trunk[0](launchPose), 0, rearFoot[2](launchPose) - trunk[2](launchPose),
);

// Height is the elevation of the stance above the floor, not the blade.
// The last plant returns to the existing, measured launch stance. The last
// leg in both runs is the draw through the shell, not another rebound.
type Mark = [frame: number, x: number, height: number, z: number];
function course(keys: Mark[], finalHeading = 0) {
  const marks = keys.map(([frame, x, y, z]) => ({ frame, base: new T.Vector3(x, y, z), toe: vector(), yaw: finalHeading }));
  for (let i = 0; i + 1 < marks.length; i++) {
    const d = vector().subVectors(marks[i + 1].base, marks[i].base);
    marks[i].yaw = atan2(d.z, -d.x) - 0.08;
  }
  for (const mark of marks) mark.toe.copy(rearContact).applyAxisAngle(Y, mark.yaw).add(mark.base);
  return marks;
}

const six = course([
  [18, 3.08, 0, -0.34], [25, -3.67, 2.08, -2.06], [32, -5.61, 0, 1.12],
  [40, 1.14, 1.89, 1.36], [47, -3.86, 2.32, -1.68], [54, 3.08, 0, -0.34],
]);
const eight = course([
  [15, 3.08, 0, -0.34], [21, -4.22, 1.26, -2.03], [26, 1.21, 2.23, -1.74],
  [31, -4.97, 1.56, 1.08], [37, -3.58, 0, 1.63], [43, 1.96, 1.49, 1.36],
  [48, -4.21, 2.21, -1.57], [54, 3.08, 0, -0.34],
]);
const thrust = course([[58.15, 3.45, 0, -2.34]], 0.53);
type Course = typeof six;
const route = (id: string) => id === "six" ? six : id === "eight" ? eight : thrust;

function progression(t: number) {
  // Hold the load on the foot at each corner; release in two to four frames.
  return ease(0.085, 0.905, t);
}

function movement(performer: Performer) {
  const { root, actor } = performer;
  const pelvis = actor.getObjectByName("pelvis")!;
  const here = vector(), local = vector(), roll = new T.Quaternion();
  function plant(x: number, height: number, z: number, yaw: number, bank: number) {
    pelvis.getWorldPosition(local);
    root.quaternion.setFromAxisAngle(Y, yaw).multiply(roll.setFromAxisAngle(Z, bank));
    root.position.set(x, height + local.y, z).sub(local.applyQuaternion(root.quaternion));
  }
  return (id: string, frame: number, loaded: boolean) => {
    root.position.setScalar(0);
    root.quaternion.identity();
    const pose = loaded ? performer.sampleDraw : performer.sample;
    const marks = route(id);
    if (marks === thrust) {
      // Coil and keep the heel braced while facing in from the far lane.
      // The translation dies exactly on contact; the stopping foot is unaltered.
      const push = ease(thrust[0].frame, HIT, frame);
      pose((frame + 3.6 * ease(9, 25, frame) * (1 - ease(38, 54, frame))) / FPS);
      if (frame < HIT) {
        const q = 1 - push;
        root.quaternion.setFromAxisAngle(Y, thrust[0].yaw * q);
        here.set(3.08, 0, -0.34);
        root.position.set(3.08 + 0.37 * q, 0, -0.34 - 2 * q).sub(here.applyQuaternion(root.quaternion));
      }
    } else if (frame < marks[0].frame) {
      // Different winds into a shared launch pose, with both feet on the
      // studio plane. Keep the stance facing the first segment throughout.
      const t = frame / marks[0].frame;
      pose((30 * ease(0, 0.68, t) + 24 * ease(0.68, 1, t)) / FPS);
      here.copy(marks[0].base);
      root.quaternion.setFromAxisAngle(Y, marks[0].yaw);
      root.position.copy(here).sub(here.applyQuaternion(root.quaternion));
    } else if (frame < launchPose) {
      let leg = 0;
      while (frame >= marks[leg + 1].frame) leg++;
      const a = marks[leg], b = marks[leg + 1];
      const t = (frame - a.frame) / (b.frame - a.frame);
      const u = progression(t);
      const swing = sin(PI * u);
      const delta = b.yaw - a.yaw;
      const yaw = a.yaw + atan2(sin(delta), cos(delta)) * ease(0.65, 0.985, t);
      const bank = swing * (0.055 - 0.145 * (b.base.y - a.base.y));
      here.lerpVectors(a.base, b.base, u);
      // Use the crouch, toe extension and running poses before the blade
      // leaves the sheath. Only the final dash can deal a cutting blow.
      const step = launchPose + (leg % 2 ? 4.72 : 5.05) * swing;
      pose(step / FPS);
      // Pin the rebound to the same rear toe, allowing the pelvis to
      // travel forward relative to it. The flash stays on the plant.
      if (loaded) here.add(local.copy(hipShift).applyAxisAngle(Y, yaw));
      plant(here.x, here.y + 0.24 * swing, here.z, yaw, bank);
    } else {
      pose(frame / FPS);
    }
    root.updateMatrixWorld(true);
  };
}

/** Reusable world-space filaments. The strand tips travel together,
 * while each segment fades from its own takeoff end with a blue afterglow. */
function pathLight(ink: Ink, settings: FlashSettings) {
  const rand = random(372);
  const rough = Array.from({ length: 64 }, () => rand() - 0.5);
  const points = rough.map(vector);
  const p = vector(), outward = vector(), axis = vector(), depth = vector();
  function path(a: T.Vector3, b: T.Vector3, front: number, decay: number, seed: number, frame: number, speed: boolean, coil = false) {
    if (front < 0.002 || decay >= 1) return;
    axis.subVectors(b, a);
    const length = axis.length();
    if (length < 0.01) return;
    axis.divideScalar(length);
    outward.set(axis.y, -axis.x, 0).normalize();
    depth.crossVectors(outward, axis);
    const steps = Math.min(57, Math.ceil(length * 6) + 12);
    const strength = coil ? 0.49 : speed ? 1.42 : 1;
    const width = settings.boltWidth * strength;
    for (let j = 0; j < (coil ? 2 : speed ? 7 : 5); j++) {
      const cold = coil ? j === 0 : j === 3 || j === 5;
      const core = j === 0;
      const dir = j % 2 ? 1 : -1;
      const spread = core ? 0 : dir * (0.12 + j * 0.064) * strength;
      const offset = seed + 19 * j;
      const gain = core ? 1 : cold ? 0.86 : 0.77;
      const radius = width * (core ? 0.121 : cold ? 0.041 : 0.067);
      for (let i = 0; i <= steps; ++i) {
        const s = i / steps;
        const u = s * front;
        const noise = rough[(i + offset) % 64];
        const taper = sin(PI * s);
        const lift = spread * (0.75 + 0.31 * sin(s * 12 + offset - 0.35 * frame));
        const bite = (noise + 0.15 * sin(i * 1.97 + frame)) * (core ? 0.14 : 0.32);
        p.lerpVectors(a, b, u);
        p.addScaledVector(outward, (lift + bite) * taper);
        p.addScaledVector(depth, (0.32 * sin(s * 7 + offset) + noise * 0.19) * taper);
        p.y = max(0.035, p.y);
        const life = 1 - ease(0.06 + s * 0.34, 0.72 + s * 0.28, decay);
        const pressure = 0.28 + 0.74 * taper;
        points[i].copy(p);
        ink.point(p, radius * pressure * (1 + noise * 0.52) * life, gain * life * pressure, cold ? 0 : wakeGold, i === 0);
      }
      if (core || decay > 0.61 || front < 0.48) continue;
      // Thin offshoots share their parent path's end points and variable width.
      const count = Math.ceil(2 * settings.branches);
      for (let n = 0; n < count; ++n) {
        const r = rough[(offset + 13 * n) % 64];
        const start = points[Math.round((0.42 + 0.54 * r) * steps)];
        const power = clamp(settings.branches * 2 - n) * (1 - ease(0.18, 0.61, decay));
        for (let k = 0; k <= 5; ++k) {
          const v = k / 5;
          p.copy(start).addScaledVector(axis, length * (0.19 * v - (k === 3 ? 0.086 : 0)) * front);
          p.addScaledVector(outward, dir * v * (0.31 + 0.34 * r));
          p.addScaledVector(depth, 0.29 * v * dir);
          p.y = max(0.024, p.y);
          ink.point(p, radius * (0.52 - 0.47 * v), power * (1 - v * 0.8), cold ? 0 : 1, k === 0);
        }
      }
    }
  }
  return path;
}

export function rushForms(performer: Performer, ink: Ink, settings: FlashSettings) {
  const root = new T.Group();
  const sample = movement(performer);
  const trace = pathLight(ink, settings);
  const flash = new T.PointLight(0xffc43d, 0, 3.25, 1.65);
  root.add(flash);
  const guard = vector(), a = vector(), b = vector(), p = vector();
  const pelvis = performer.actor.getObjectByName("pelvis")!;
  const rand = random(928);
  const rays = Array.from({ length: 18 }, (_, i) => {
    const angle = (i + 0.44 * rand()) * PI / 9;
    return vector().set(cos(angle), sin(angle), rand() - 0.5).multiplyScalar(0.42 + 0.83 * rand());
  });
  function rebound(mark: Course[number], f: number) {
    const t = f - mark.frame;
    if (t < -0.5 || t > 6) return;
    const force = 1 - ease(0, 5.3, t);
    const spread = ease(-0.58, 4.5, t);
    const floor = !mark.base.y;
    const h = floor ? 0.055 : 0.27;
    const power = 10 * force;
    if (power > flash.intensity) {
      flash.position.copy(mark.toe);
      flash.position.y += h;
      flash.intensity = power;
    }
    for (let j = 0; j < rays.length; ++j) {
      const strength = clamp(12 * settings.sparks - j);
      if (strength === 0) break;
      for (let i = 0; i <= 2; ++i) {
        const u = i * 0.5;
        p.copy(mark.toe).addScaledVector(rays[j], spread * (0.56 + 0.44 * u));
        p.y = max(0.018, p.y + h);
        ink.point(p, i === 1 ? 0.039 : 0.002, strength * force, j % 3 ? wakeGold : 0, i === 0);
      }
    }
    // A concentric shock fronts the new direction at each rebound, including
    // the airborne deflections. Ground rings stay on the studio plane.
    const r = (0.07 + 0.91 * spread) * settings.dust;
    if (r <= 0) return;
    for (let k = 0; k <= 34; ++k) {
      const t = k * 2 * PI / 34;
      p.copy(mark.toe);
      p.x += r * cos(t);
      p.y += floor ? 0.024 : 0.24 + r * 0.52 * sin(t);
      p.z += r * (floor ? 1 : 0.69) * sin(t);
      ink.point(p, 0.031 * settings.boltWidth * (1 + 0.6 * sin(t * 3)), force * 0.76, floor ? 0.88 : 0.06, !k);
    }
  }
  // A pressure shell racing along a single oblique rail. Its blue leading
  // edge overtakes the gold exhaust as the swordsman clears the capsule.
  function overdrive(f: number) {
    if (f < 41 || f > 74) return;
    if (f < 59.9) {
      performer.sheath.getWorldPosition(guard);
      const charge = ease(41, 50, f) * (1 - ease(54.6, 57.5, f));
      const squeeze = ease(49, 57.4, f);
      if (charge > 0) {
        for (let j = 0; j < 2; ++j) {
          const radius = (0.92 - 0.77 * squeeze) * (1 + j * 0.17);
          for (let k = 0; k <= 40; ++k) {
            const u = k / 40;
            const angle = 1.81 * PI * u + f * 0.28 + PI * j;
            p.copy(guard);
            p.y = max(0.028, p.y + radius * sin(angle));
            p.z += radius * 0.85 * cos(angle);
            p.x += radius * 0.62 * cos(angle) + (u - 0.5) * 0.34;
            const width = 0.029 * sin(u * PI) * settings.boltWidth;
            ink.point(p, width, charge * 0.93, j === 0 ? 0.04 : 0.97, !k);
          }
        }
      }
    }
    if (f <= thrust[0].frame) return;
    a.copy(thrust[0].toe);
    a.y += 0.19;
    if (f < 65) {
      pelvis.getWorldPosition(b);
      b.y += 0.34;
      b.lerp(p.set(-5.68, 1.22, 0.24), ease(62, 65, f));
    } else b.set(-5.68, 1.22, 0.24);
    const decay = ease(62.4, 73.7, f);
    trace(a, b, 1, decay, 34, f, true);
    const drive = ease(58, 59.7, f) * (1 - ease(64, 71.5, f));
    for (let j = -1; j <= 1; ++j) {
      for (let k = 0; k <= 42; ++k) {
        const u = k / 42;
        const swell = sin(PI * u) * drive;
        p.lerpVectors(a, b, u);
        p.y += j * swell * (0.84 + 0.047 * sin(k * 2.52 + f * 0.91));
        p.z -= 0.82 * swell;
        const width = (j === 0 ? 0.154 : 0.053) * swell * settings.boltWidth;
        ink.point(p, width, drive * (1 - u * 0.47), j === 0 ? wakeGold : 0.03, !k);
      }
    }
  }
  function draw(id: string, f: number) {
    const marks = route(id), speed = marks === thrust;
    flash.intensity = 0;
    const start = marks[0].frame;
    if (f < start && f > start * 0.32) {
      performer.sheath.getWorldPosition(guard);
      const u = (f - start * 0.32) / (start * 0.68);
      const rise = ease(0, 0.37, u) * (1 - ease(0.83, 0.98, u));
      const arcs = speed ? 4 : 3;
      for (let i = 0; i < arcs; ++i) {
        const angle = i * 2 * PI / arcs + 1.54 * u;
        a.copy(guard);
        a.x += 1.45 * cos(angle);
        a.y = max(0.045, a.y + (speed ? 1.35 : 0.94) * sin(angle));
        a.z += 0.34 * cos(u * 5 + i) - (speed ? 0.62 : 0);
        trace(a, guard, min(1, u * 2.5), 1 - rise * (0.69 + 0.29 * sin(f * 0.86 + i)), i * 9, f, false, speed);
      }
      flash.position.copy(guard);
      flash.intensity = 3.2 * rise;
    }
    if (speed) {
      rebound(thrust[0], f);
      overdrive(f);
      return;
    }
    for (let i = 0; i < marks.length; i++) {
      const from = marks[i], to = marks[i + 1];
      rebound(from, f);
      const end = to?.frame ?? HIT;
      if (f <= from.frame || f >= end + 12) continue;
      a.copy(from.base);
      a.y += 0.72;
      if (to) {
        b.copy(to.base);
        b.y += 0.72;
      } else b.set(1.1, 0.915, -0.16);
      const front = to ? progression(clamp((f - from.frame) / (end - from.frame))) : ease(57.8, HIT, f);
      trace(a, b, front, ease(end, end + 10, f), 11 * i, f, false);
    }
  }
  return { root, sample, draw, dispose() { root.removeFromParent(); flash.dispose(); } };
}
