import * as T from "three";
import { clamp, ease } from "../../tide-cut/src/motion";
import type { createFighter } from "./fighter";
import { waterForms, type WaterForm } from "./forms";

type Fighter = ReturnType<typeof createFighter>;
type V = T.Vector3;
const { sin, cos, PI } = Math;
const TAU = PI * 2;
const Y = new T.Vector3(0, 1, 0);

// Capture one short interval, independent of display fps, camera and seeks.
// The blade extends along the sword's own X axis, even during a somersault.
export function bladeTrack(fighter: Fighter, form: WaterForm) {
  const { hits } = waterForms[form];
  const start = Math.max(0, hits[0] - 23),
    end = Math.min(125, hits[hits.length - 1] + 12);
  const pelvis = fighter.actor.getObjectByName("pelvis")!;
  const left = fighter.actor.getObjectByName("ball_l")!;
  const right = fighter.actor.getObjectByName("ball_r")!;
  const steps = 4;
  const samples = Array.from({ length: (end - start) * steps + 1 }, (_, i) => {
    fighter.pose(start + i / steps, form);
    const sword = fighter.sword.matrixWorld;
    return {
      heel: new T.Vector3(0.21, 0, 0).applyMatrix4(sword),
      tip: new T.Vector3(4.12, 0.264, 0).applyMatrix4(sword),
      hip: new T.Vector3().setFromMatrixPosition(pelvis.matrixWorld),
      left: new T.Vector3().setFromMatrixPosition(left.matrixWorld),
      right: new T.Vector3().setFromMatrixPosition(right.matrixWorld),
    };
  });
  fighter.pose(0, form);
  type Point = keyof (typeof samples)[number];
  function at(frame: number, key: Point, into = new T.Vector3()) {
    const f = (T.MathUtils.clamp(frame, start, end) - start) * steps;
    return into.lerpVectors(samples[Math.floor(f)][key], samples[Math.ceil(f)][key], f % 1);
  }
  const h = new T.Vector3();
  function axis(frame: number, out = new T.Vector3()) {
    return at(frame, "tip", out)
      .sub(at(frame, "heel", h))
      .normalize();
  }
  return { at, axis };
}
export type Track = ReturnType<typeof bladeTrack>;

// p = centre of a section, rail = direction from the spine to its rolling lip.
// Different curves can use the same wet pigment without sharing silhouettes.
export type Shape = (u: number, frame: number, p: V, rail: V) => void;
export type Wave = {
  shape: Shape;
  start: number;
  peak: number;
  fade: number;
  end: number;
  width: number;
  curls: number;
  layers: number;
  anchor?: number;
};

export function head(w: Wave, f: number) {
  return 1 - (1 - clamp((f - w.start) / (w.peak - w.start))) ** 1.6;
}
export function birth(w: Wave, u: number) {
  return w.start + (1 - (1 - u) ** (1 / 1.6)) * (w.peak - w.start);
}

// The pressure wave banks upward at the point and fans toward the
// outside of the bend. Its crest and translucent sheet share one axis.
export function impactRing(track: Track, form: "thrust" | "curve", f: number) {
  const bent = form === "curve",
    first = bent && f === waterForms.curve.hits[0];
  const axis = track.axis(f);
  if (first) axis.lerp(track.axis(waterForms.curve.peak), 0.52);
  axis.add(new T.Vector3(0, 0.44, first ? 0.45 : bent ? 0.14 : 0.67)).normalize();
  const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), axis);
  const center = track.at(f, "tip");
  const radius = first ? 0.76 : 1.25;
  const advance = track.axis(f);
  return { axis, rotation, center, advance, radius };
}
export function ringStage(f: number) {
  return 0.12 + 0.88 * (1 - Math.exp(-0.63 * Math.max(f, 0)));
}

export function paths(form: WaterForm, track: Track) {
  const { hits, peak } = waterForms[form];
  const waves: Wave[] = [];
  const { at, axis } = track;
  const tip = at(peak, "tip"),
    hero = at(peak, "hip");
  function add(
    start: number,
    peak: number,
    fade: number,
    end: number,
    width: number,
    curls: number,
    layers: number,
    shape: Shape,
    anchor?: number,
  ) {
    const wave = { start, peak, fade, end, width, curls, layers, shape, anchor };
    // The strips are much longer than the steel. Pin the arc's nearest
    // section to the actual sword point through the strike, then release it.
    // Free-standing ripples, rain curtains and toe jets have no such pin.
    if (form === "dance" && anchor !== undefined) {
      const strike = hits.reduce((nearest, f) => (Math.abs(f - peak) < Math.abs(nearest - peak) ? f : nearest));
      const point = at(strike, "tip");
      const p = new T.Vector3(),
        n = new T.Vector3(),
        offset = new T.Vector3();
      let best = Infinity,
        position = 0;
      for (let i = 0; i <= 72; i++) {
        const t = (head(wave, strike) * i) / 72;
        shape(t, strike, p, n);
        const distance = p.distanceToSquared(point);
        if (distance < best) {
          best = distance;
          position = t;
          offset.subVectors(point, p);
        }
      }
      wave.shape = (u, frame, v, rail) => {
        shape(u, frame, v, rail);
        const envelope = ease(anchor + 1, strike, frame) * (1 - ease(strike, strike + 7, frame));
        const join = 1 - ease(0, 0.18, Math.abs(u - position));
        v.addScaledVector(offset, envelope * join);
      };
    }
    waves.push(wave);
  }
  // Slashes launch directly from the sword. The outer front travels on while
  // the character turns, retaining its original centre in stage space.
  function crescent(
    f: number,
    radius: number,
    height: number,
    slope: number,
    width: number,
    sign: number,
    sweep: number,
    duration: number,
    curls: number,
  ) {
    const c = at(f, "hip");
    add(
      f - 8,
      f + 1,
      f + duration * 0.38,
      f + duration,
      width,
      curls,
      3,
      (u, frame, p, n) => {
        const age = Math.max(0, frame - f);
        const drift = 1 - Math.exp(-0.135 * age);
        const a = sign * (sweep * (0.54 - u) - 0.45 * drift);
        const r = radius + drift * 0.62 + 0.115 * sin(3 * a - 0.17 * age);
        p.set(c.x + r * cos(a), height + slope * sin(a) + 0.09 * cos(a * 2) - 0.019 * age, c.z + r * sin(a));
        n.set(cos(a), 0.62 + 0.34 * cos(2 * a) + slope * 0.45, sin(a));
      },
      f - 8,
    );
  }
  // A helix with a raised back wall and lower near lip leaves the body
  // readable from a side view. Compound helices counter-rotate.
  function vortex(f: number, start: number, end: number, radius: number, sign: number, rise: number) {
    const origin = at(f, "hip");
    add(
      start,
      f + 2,
      f + 9,
      end,
      1.26,
      16,
      2,
      (u, frame, p, n) => {
        const wind = sign * (frame - start) * 0.102;
        const a = sign * (2.53 - u * TAU * 1.42) - wind;
        const r = radius * (0.49 + 0.55 * u) + 0.13 * sin(2 * a + wind);
        const crest = 0.35 + rise * u * (0.82 - 0.49 * sin(a)) + 0.13 * sin(a * 3 + frame * 0.07);
        p.set(origin.x + cos(a) * r, crest, origin.z + sin(a) * r);
        n.set(cos(a) * 0.68, 0.91 + 0.16 * cos(a), sin(a) * 0.68);
      },
      start,
    );
  }
  switch (form) {
    case "surface":
      crescent(peak, 3.38, 1.1, -0.32, 1.53, 1, 4.82, 23, 13);
      break;
    case "wheel": {
      const radius = T.MathUtils.clamp(hero.y - tip.y, 2.22, 2.65);
      const y = radius + Math.max(0.12, tip.y);
      add(
        39,
        56,
        62,
        81,
        1.29,
        16,
        3,
        (u, f, p, n) => {
          const phase = ease(40, 70, f);
          const angle = 2.76 - TAU * 1.04 * u - 1.25 * phase;
          const r = radius + 0.1 * sin(3 * angle + f * 0.16) + 0.23 * ease(57, 77, f);
          p.set(
            hero.x + r * cos(angle) + 0.91 * (phase - 0.54),
            y + r * sin(angle),
            hero.z - 0.39 * cos(angle) + 0.24 * sin(2 * angle),
          );
          n.set(cos(angle), sin(angle), -0.17 * cos(angle));
        },
        39,
      );
      break;
    }
    case "lateral":
      crescent(peak, 3.46, 1.42, -0.76, 1.84, 1, TAU * 1.07, 26, 16);
      break;
    case "dance": {
      // Keep one uninterrupted ink line through both changes of direction.
      // The short local crests rise off that line and follow the actual point.
      const slalom = new T.CatmullRomCurve3([
        new T.Vector3(-4.25, 0.69, -0.5),
        new T.Vector3(-3.22, 0.53, 1.54),
        new T.Vector3(-1.31, 0.69, 1.74),
        new T.Vector3(-0.58, 1.04, 0.18),
        new T.Vector3(-1.52, 1.51, -1.78),
        new T.Vector3(-3.15, 1.79, -1.63),
        new T.Vector3(-3.07, 1.53, 0.18),
        new T.Vector3(-1.37, 0.94, 0.61),
        new T.Vector3(0.61, 0.94, -0.83),
        new T.Vector3(2.05, 1.34, -1.8),
        new T.Vector3(3.15, 1.76, -0.83),
        new T.Vector3(2.57, 1.23, 1.03),
        new T.Vector3(1.04, 0.71, 2.12),
        new T.Vector3(0.61, 0.78, 3.04),
        new T.Vector3(2.3, 1.42, 3.08),
        new T.Vector3(3.71, 2.48, 1.14),
        new T.Vector3(3.89, 2.74, -0.79),
      ]);
      add(31, 82, 86, 108, 0.82, 22, 2, (u, f, p, n) => {
        slalom.getPoint(u, p);
        const drift = ease(31, 92, f);
        p.x += 0.33 * drift;
        p.y += 0.13 * sin(22 * u - 0.26 * f);
        n.set(0.82 * sin(14 * u + 0.52), 1, 0.58 * cos(16 * u - 0.41));
      });
      hits.forEach((f, i) => {
        const dir = i === 1 ? -1 : 1;
        const c = at(f, "hip");
        add(
          f - 8,
          f + 1,
          f + 5,
          f + 17,
          0.68 + i * 0.12,
          6,
          1,
          (u, frame, p, n) => {
            const a = dir * (2.01 - u * 3.95 - ease(f, f + 18, frame) * 0.41);
            const r = 2.25 + 0.45 * u + 0.11 * cos(3 * a);
            p.set(c.x + cos(a) * r, 0.72 + 1.49 * u + 0.61 * sin(1.34 * a + i * 2.1), c.z + sin(a) * r);
            n.set(cos(a), 0.64 + sin(a * 1.8) * 0.5, sin(a));
          },
          f - 8,
        );
      });
      break;
    }
    case "tide":
      hits.forEach((f, i) => {
        const c = at(f, "hip"),
          dir = i === 1 ? -1 : 1;
        const bank = [0.28, 0.88, 0][i];
        // A row of distinct, crossing breakers travels out of the blade.
        add(
          f - 8,
          f + 1,
          f + 8,
          f + 29,
          1.17 + 0.15 * i,
          12,
          3,
          (u, frame, p, n) => {
            const drift = ease(f - 3, f + 17, frame),
              a = dir * (2.12 - u * 3.98) - 0.24 * drift;
            if (i === 2) {
              // The last stroke starts above the shoulder and crosses the
              // rising second crest before it strikes the ground.
              const drop = 1.97 - 2.72 * u - 0.33 * drift;
              const radius = 2.63 + 0.67 * drift;
              p.set(c.x + radius * cos(drop), 1.21 + radius * sin(drop), c.z + 0.76 * cos(drop * 1.13) - 0.46);
              n.set(cos(drop), sin(drop), 0.27);
              return;
            }
            const b = sin(a) * (2.46 + 0.27 * i),
              x = cos(a) * (2.36 + 0.29 * i);
            p.set(
              c.x + x + drift * 1.16,
              1.41 + b * sin(bank) * 0.72 + 0.59 * cos(a) - 0.45 * drift,
              c.z + b * cos(bank),
            );
            n.set(cos(a), sin(a) * sin(bank) + 0.46, sin(a) * cos(bank));
          },
          f - 8,
        );
      });
      break;
    case "rain": {
      const point = at(peak, "hip");
      add(
        47,
        68,
        72,
        94,
        0.43,
        6,
        2,
        (u, f, p, n) => {
          const a = 2.26 - 3.4 * u;
          const r = 2.32 + 0.28 * ease(64, 83, f);
          p.set(point.x + r * cos(a), 1.53 + r * sin(a), point.z + 0.15 * cos(a) - 0.55 * u);
          n.set(cos(a), sin(a), 0.24);
        },
        47,
      );
      break;
    }
    case "whirlpool": {
      const [turn, rise] = waterForms.whirlpool.hits;
      vortex(turn, 32, 79, 3.24, 1, 1.85);
      vortex(rise, 47, 99, 3.87, 1, 2.8);
      break;
    }
    case "combine": {
      const [spin, launch, twist, release] = waterForms.combine.hits;
      vortex(spin, 31, 69, 2.51, 1, 1.88);
      crescent(launch, 2.52, 1.67, -0.94, 0.88, 1, 4.73, 22, 7);
      vortex(twist, 57, 101, 2.95, -1, 2.28);
      crescent(release, 3.16, 1.76, 0.82, 1.2, 1, 5.2, 25, 10);
      break;
    }
    case "thrust":
    case "curve": {
      for (const beat of hits) {
        const ring = impactRing(track, form, beat);
        add(beat - 4, beat + 0.4, beat + 5, beat + 13, 0.135, 13, 1, (u, f, p, n) => {
          const t = f - beat + 4,
            size = ring.radius * ringStage(t);
          const a = u * TAU + 0.096 * t;
          n.set(cos(a), sin(a), 0).applyQuaternion(ring.rotation);
          p.copy(ring.center)
            .addScaledVector(ring.advance, 0.08 + 0.052 * t)
            .addScaledVector(n, 0.99 * size);
          p.y += 0.18 * ringStage(t);
        });
      }
      const bent = form === "curve";
      const f = hits[0],
        dir = axis(f),
        h = at(f, "heel"),
        d = axis(peak);
      // A tightly wound pressure bore widens only past the tip. The curved
      // thrust continues from the pivot to the new blade direction.
      const a = new T.Vector3().crossVectors(Y, dir).normalize();
      const b = new T.Vector3().crossVectors(Y, d).normalize();
      const origin = at(f, "tip");
      const q = new T.Vector3();
      for (let j = 0; j < 2; j++) {
        add(
          f - 6,
          peak + 1,
          peak + 4,
          peak + 17,
          0.44 - j * 0.14,
          j === 0 ? 9 : 4,
          1,
          (u, frame, p, n) => {
            const phase = TAU * (1.44 * u + 0.5 * j) - frame * 0.26;
            const mix = bent ? ease(0.28, 0.87, u) : 0;
            const radius = 0.12 + 0.34 * u;
            n.lerpVectors(a, b, mix).multiplyScalar(cos(phase)).addScaledVector(Y, sin(phase)).normalize();
            if (bent) {
              p.lerpVectors(h, origin, Math.min(1, u / 0.43));
              if (u > 0.43) {
                const t = (u - 0.43) / 0.57;
                q.copy(origin).lerp(tip, t);
                p.lerpVectors(q, tip, t).addScaledVector(d, 1.95 * t * t);
              }
            } else p.copy(h).addScaledVector(dir, u * (h.distanceTo(origin) + 2.26));
            p.addScaledVector(n, radius);
          },
          f - 6,
        );
      }
      break;
    }
    case "basin": {
      const bed = at(peak, "tip");
      bed.y = 0.05;
      const raised = at(peak - 7, "tip");
      // Water pours over the advancing edge of the blade before the central
      // sheet hits. Each tongue breaks into a distinct arc and sheds drops.
      for (let i = 0; i < 5; i++) {
        const flank = i < 2 ? -1 : 1;
        const k = i % 3,
          delay = i * 0.61;
        const root = raised.clone().add(new T.Vector3(0.56 + 0.16 * i, -0.35 + 0.04 * i, -0.12 * i));
        const bend = bed
          .clone()
          .add(new T.Vector3(0.35 + flank * (1.05 + 0.42 * k), 4.88 + 0.11 * k, 0.48 - 0.46 * k));
        const mouth = bed
          .clone()
          .add(new T.Vector3(0.36 + flank * (1.16 + 0.52 * k), 1.2 + 0.66 * k, 0.31 + 0.47 * k));
        const arc = new T.CubicBezierCurve3(
          root,
          root.clone().add(new T.Vector3(1.32, 0.91 + 0.14 * k, -0.51)),
          bend,
          mouth,
        );
        add(46 + delay, 56 + delay, 58 + delay, 68 + delay, 0.23 + 0.11 * k, 5, 1, (u, f, p, n) => {
          arc.getPoint(u, p);
          const fall = ease(55, 67, f);
          p.y -= 4.94 * fall * (0.78 + 0.22 * u);
          p.x += flank * (0.088 * sin(13 * u + 0.2 * f) + 0.32 * fall);
          if (flank < 0) {
            const tuck = ease(55, 60, f);
            p.x += 0.52 * tuck;
            p.z -= 1.89 * tuck;
          }
          n.set(flank * u, 1 - u, 0.16 + 0.27 * sin(5 * u));
        });
      }
      // The column is a continuous curtain in wave-accents. These two
      // divergent breakers and the rushing rim start at the actual impact.
      for (const sign of [-1, 1]) {
        const near = sign < 0;
        add(57, 61, 67, 82, near ? 0.69 : 1.01, 12, 2, (u, frame, p, n) => {
          const rise = ease(56, 64, frame) * (1 - ease(69, 82, frame)) * (near ? 0.56 : 1);
          const outward = 0.54 + (near ? 0.79 : 2.08) * ease(56, 70, frame);
          const a = 2.42 * u;
          p.set(
            bed.x + sign * (0.15 + outward * sin(a * 0.67)),
            0.07 + rise * (0.35 + 0.75 * u + 1.36 * u * u - 0.44 * Math.max(0, u - 0.88) * 11),
            bed.z + (near ? -1.65 : 1.08) * u - 0.51 * sin(a * 0.85),
          );
          n.set(-sign * sin(a), 0.36 + cos(a), 0.21);
        });
      }
      add(56, 61, 69, 85, 1.15, 19, 2, (u, frame, p, n) => {
        const a = TAU * u + 0.036 * frame;
        // The near edge spills behind the planted swordsman. Let the
        // unimpeded far flank keep its full height and forward momentum.
        const free = ease(-0.66, 0.16, cos(a));
        const rise = ease(56, 63, frame) * (1 - ease(67, 84, frame)) * (0.19 + 0.81 * free);
        const r = 0.52 + ease(55, 72, frame) * 2.72;
        p.set(
          bed.x + cos(a) * r * (0.25 + 0.75 * free),
          (0.21 + 0.51 * sin(5 * a) ** 2) * rise,
          bed.z + sin(a) * r * (0.39 + 0.61 * free) - 1.72 * (1 - free),
        );
        n.set(cos(a) * 0.47, 0.88, sin(a) * 0.47);
      });
      break;
    }
    case "splash":
      hits.slice(0, -1).forEach((f, i) => {
        const foot = at(f, i % 2 ? "right" : "left");
        const back = at(f - 4, "hip")
          .sub(at(f + 5, "hip"))
          .setY(0)
          .normalize();
        const side = new T.Vector3().crossVectors(back, Y);
        add(f - 1.05, f + 2.7, f + 10, f + 24, 0.71, 10, 2, (u, frame, p, n) => {
          const a = 3.42 * (u - 0.5),
            drift = ease(f - 1, f + 16, frame);
          const r = 0.34 + drift * 1.09;
          n.copy(back).multiplyScalar(cos(a)).addScaledVector(side, sin(a));
          p.copy(foot).addScaledVector(n, r);
          p.y = 0.07 + (0.28 + 0.55 * cos(a)) * ease(f - 1.5, f + 3, frame) * (1 - ease(f + 6, f + 19, frame));
          n.y = 1.09;
        });
        // A second tongue comes off the rear of each loaded toe. Its
        // trailing edge lingers as the opposite foot strikes.
        for (const sign of [-1, 1]) {
          add(f - 0.7, f + 2.6, f + 8, f + 20, 0.29 + 0.12 * (sign + 1), 3, 1, (u, frame, p, n) => {
            const travel = ease(f - 0.83, f + 10, frame);
            const crest = ease(f - 1.6, f + 3, frame) * (1 - ease(f + 5, f + 18, frame));
            p.copy(foot)
              .addScaledVector(back, (0.55 + 1.19 * travel) * u)
              .addScaledVector(side, sign * (0.19 + 0.75 * travel) * u);
            p.y = 0.07 + crest * (0.05 + 1.22 * sin(2.17 * u) * u) * (sign > 0 ? 1 : 0.73);
            n.copy(side).multiplyScalar(sign * 0.8);
            n.y = 0.88;
          });
        }
      });
      crescent(peak, 2.96, 1.06, 0.54, 1.16, 1, 4.55, 20, 9);
      break;
    case "calm":
      add(24, 37, 42, 59, 1.14, 25, 2, (u, f, p, n) => {
        const a = TAU * (u + 0.24),
          r = 2.25 + 2.03 * ease(24, 56, f);
        const h = 1 - ease(37, 56, f);
        p.set(
          hero.x + cos(a) * r,
          0.06 + h * (0.24 + 0.53 * sin(4 * a - 0.17 * f) ** 2 + 0.23 * cos(11 * a)),
          hero.z + sin(a) * r,
        );
        n.set(cos(a) * 0.58, 0.38 + h, sin(a) * 0.58);
      });
      break;
    case "flux":
      throw new Error("Constant Flux uses its dedicated dragon renderer");
  }
  return waves;
}
