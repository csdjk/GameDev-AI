import * as T from "three";
import { ease } from "../../tide-cut/src/motion";
import { edgePoint } from "./katana";
import type { FlashSettings, Performer } from "./index";
import type { Ink } from "./strokes";
import { stormMotion } from "./storm-motion";
import { stormBrush } from "./storm-brush";

const { sin, cos, PI, max, min } = Math;
const tau = PI * 2;
const vec = () => new T.Vector3();
const envelope = (f: number, a: number, b: number, c: number, d: number) => ease(a, b, f) * (1 - ease(c, d, f));
const riceCuts = [36, 41.8, 47, 52.7, 58.9];

export function stormForms(performer: Performer, ink: Ink, settings: FlashSettings, contact: T.Vector3) {
  const root = new T.Group();
  const brush = stormBrush(ink, settings), motion = stormMotion(performer, contact);
  root.add(brush.mesh);
  const axis = vec(), tangent = vec(), p = vec(), q = vec(), a = vec(), b = vec(), tip = vec(), hilt = vec();
  const tipLocal = edgePoint(1);
  const center = contact.clone().add(new T.Vector3(-0.23, -0.14, -0.17));

  // Bake only the selected take. Sampling the swept steel at half-frame
  // intervals keeps the active edge identical on rewind and at low frame rates.
  const paths = new Map<string, { edge: T.Vector3; base: T.Vector3; hip: T.Vector3 }[]>();
  const hip = performer.actor.getObjectByName("pelvis")!;
  let current = "";
  function sample(id: string, f: number, loaded: boolean) {
    current = loaded ? id + "-loaded" : id;
    if (!paths.has(current)) {
      const path = Array.from({ length: 97 }, (_, i) => {
        motion(id, 23 + i / 2, loaded);
        return { edge: tipLocal.clone().applyMatrix4(performer.blade.matrixWorld),
          base: performer.blade.getWorldPosition(vec()), hip: hip.getWorldPosition(vec()) };
      });
      paths.set(current, path);
    }
    motion(id, f, loaded);
  }
  function history(f: number) {
    return paths.get(current)![Math.round(T.MathUtils.clamp(f - 23, 0, 48) * 2)];
  }
  function blade(id: string, f: number, color: number) {
    performer.blade.getWorldPosition(hilt);
    tip.copy(tipLocal).applyMatrix4(performer.blade.matrixWorld);
    const ready = id === "swarm" ? 24 : id === "heat" ? 25 : id === "rice" ? 28 : 31;
    const light = envelope(f, ready, ready + 3, 67, 81);
    if (!light) return;
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      p.lerpVectors(hilt, tip, u);
      p.y -= 0.053 * sin(PI * u);
      ink.point(p, (0.022 + 0.024 * u) * settings.boltWidth, light * (0.69 + 0.62 * u), color, i === 0);
    }
    const charge = light * (1 - ease(55.7, 59.2, f));
    if (charge) {
      const heel = history(f).hip;
      for (let i = 0; i < 3; i++) {
        const phase = f * 0.26 + i * tau / 3;
        a.copy(heel);
        a.x += cos(phase) * 1.08;
        a.y = max(0.018, a.y - 0.66 + 0.38 * sin(phase));
        a.z += sin(phase) * 0.86;
        brush.bolt(a, i === 0 ? hilt : tip, 0.023 + 0.021 * ease(35, 54, f),
          charge * (0.49 + 0.39 * sin(0.72 * f + i * 2.3)), color, 8 * i + 7);
      }
    }
    if (f >= 71) return;
    const duration = id === "rice" ? 2.1 : 3.1;
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const row = history(f - duration * (1 - u));
      const end = i === 8 ? tip : row.edge;
      const start = i === 8 ? hilt : row.base;
      p.lerpVectors(end, start, 0.46 * u);
      const power = light * u * ease(0.03, 0.46, end.distanceTo(history(f - duration * (1 - u) - 0.5).edge));
      brush.pair(end, p, u, color, power, i === 0);
      ink.point(end, 0.026 * settings.boltWidth, power, color, i === 0);
    }
  }

  // Five alternating slashes leave the wrist one by one. Their crescents
  // separate in depth before spreading into the final palm-shaped fan.
  function rice(f: number) {
    for (let i = 0; i < riceCuts.length; i++) {
      const frame = riceCuts[i], t = f - frame;
      const power = envelope(f, frame, frame + 2, 65 + 0.7 * i, 74 + 0.9 * i);
      if (!power) continue;
      const spread = ease(0, 6, t);
      const sweep = ease(59.5 + i * 0.27, 71 + i * 0.43, f);
      a.copy(history(frame).edge);
      b.set(2.84, 1.1 + 0.1 * i, -0.55);
      a.lerp(b, spread);
      // Keep each forming sickle short of the shell until the wrist releases the fan.
      const release = ease(57, 60, f);
      const extent = (2.57 + (5 - i) * 0.41) * spread * (0.69 + 0.31 * release) + sweep * 3.85;
      // Spread five separate sickles along a fan. The leading tips fly
      // first while the paired tails near the launch hand pull in later.
      const open = 0.58 + 0.42 * ease(56, 64, f);
      for (let k = 0; k <= 44; k++) {
        const u = k / 44, bevel = sin(u * PI);
        const slope = (i * 0.86 - 1.62) * open;
        p.copy(a);
        p.x -= u * extent + 1.93 * sweep;
        p.y = max(0.069, p.y + spread * (slope * u + 0.59 * bevel));
        p.z -= spread * (0.13 * i + bevel * 0.39 - u * 0.37);
        q.copy(p);
        q.y -= settings.boltWidth * bevel * 0.246;
        q.y = max(0.027, q.y);
        q.x += bevel * (0.31 + 0.11 * i);
        brush.pair(p, q, u, i === 2 ? 2 : 0, power * bevel, !k);
        p.y += 0.045 * bevel * sin(k * 3.7 + f);
        ink.point(p, settings.boltWidth * (0.028 + 0.042 * bevel) * (1 - u ** 8),
          power * (0.31 + 0.48 * bevel), i === 2 ? 2 : 0, !k);
        if (k === 19 || k === 34) brush.branch(p, i * 17 + k, 0.39, power * 0.67, 0);
      }
    }
  }

  function swarm(f: number) {
    const power = envelope(f, 32, 41, 66, 84);
    if (!power) return;
    const spin = ease(32, 59, f) * tau;
    const collapse = ease(54, 67, f), expansion = ease(64, 80, f);
    for (let j = 0; j < 4; j++) {
      const angle = spin + (f - 56) * 0.085 + j * PI * 0.5;
      const reach = ease(32 + j * 3, 44 + j * 3, f);
      if (!reach) continue;
      for (let i = 0; i <= 68; ++i) {
        const u = i / 68, taper = sin(u * PI), theta = angle - u * 3.93 * reach;
        const radius = 2.93 - 2.34 * collapse + 2.57 * expansion + u * 0.87 + 0.12 * sin(4 * theta);
        const height = 0.65 + j * 0.41 + (u - 0.5) * 0.58 + 0.34 * sin(theta * 3 + j * 1.43);
        p.set(center.x + cos(theta) * radius, max(0.047, height), center.z - 0.85 * sin(theta) * radius);
        q.copy(p);
        const depth = taper * settings.boltWidth * 0.31;
        q.x -= depth * cos(theta); q.y += depth * (j % 2 ? -0.4 : 0.58); q.z += depth * sin(theta);
        const inkPower = power * reach * (0.38 + 0.62 * taper) * (p.z > 0.3 ? 0.72 : 1);
        brush.pair(p, q, u, j % 2 ? 0 : 4, inkPower, i === 0);
        p.y += taper * 0.082 * sin(i * 7.91 + j);
        ink.point(p, settings.boltWidth * 0.078 * taper, inkPower, j === 1 ? 2 : 0, !i);
        if (i % 11 === 2) brush.branch(p, i + j * 3.1, 0.7, inkPower, 0);
      }
    }
    // Detached strokes remain where the blade passed in world space.
    for (let i = 0; i <= 60; ++i) {
      const u = i / 60;
      const row = history(min(59, f) - u * 19);
      ink.point(row.edge, settings.boltWidth * 0.05 * (1 - u), power * (1 - u), 2, !i);
    }
  }

  function distant(f: number) {
    const pilot = envelope(f, 42, 52, 59, 66);
    if (pilot) {
      a.copy(tip);
      b.copy(contact).addScaledVector(axis.set(0.47, 0.41, -0.23), 1 - ease(53, 60, f));
      b.lerp(a, 1 - ease(42, 58, f));
      brush.bolt(a, b, 0.128, pilot, 0, 4.8);
      a.y += 0.3;
      brush.bolt(a, b, 0.046, pilot, 2, 2.6);
    }
    const power = envelope(f, 56, 61, 65, 79);
    if (!power) return;
    for (let i = 0; i < 4; i++) {
      const sign = i % 2 ? -1 : 1;
      const angle = sign * (i < 2 ? 0.38 : 0.24);
      axis.set(cos(angle), sin(angle), -0.11);
      tangent.set(-sin(angle), cos(angle), 0.13 * sign);
      a.copy(contact).addScaledVector(axis, 5.07).addScaledVector(tangent, i < 2 ? 0 : 0.34);
      b.copy(contact).addScaledVector(axis, -5.65);
      b.lerp(a, 1 - ease(55 + i * 2.2, 64.5 + i * 1.2, f));
      a.y = max(0.064, a.y); b.y = max(0.064, b.y);
      // Let the guide flash lead the dive, then open the upper arms of
      // the crossing bolt after the fighter has cleared their path.
      const clear = sign > 0 ? ease(61.05, 62.55, f) : 1;
      const pulse = power * ease(55 + i * 2, 60 + i * 1.5, f) * (i < 2 ? 1 : 0.61) * clear;
      brush.bolt(a, b, i < 2 ? 0.119 : 0.065, pulse, 0, 17 + i * 3);
      for (let k = 0; k <= 18; ++k) {
        const u = k / 18, taper = sin(u * PI);
        p.lerpVectors(a, b, u);
        q.copy(p).addScaledVector(tangent, taper * settings.boltWidth * (i < 2 ? 0.33 : 0.1));
        brush.pair(p, q, u, 0, pulse * taper, !k);
        ink.point(p, 0.035 * settings.boltWidth * taper, pulse, 2, !k);
      }
    }
  }

  function heat(f: number) {
    const wind = envelope(f, 36, 51, 57, 61.5);
    if (wind) {
      for (let i = 0; i < 5; i++) {
        const phase = tau * i / 5 + f * 0.11;
        a.copy(tip); a.x += cos(phase) * 1.17; a.z += sin(phase) * 1.1;
        a.y += 0.6 * sin(phase * 2);
        brush.bolt(a, tip, 0.055, wind, 3, 5.4 * i);
      }
    }
    const power = envelope(f, 56.5, 60.5, 65, 74);
    if (power) {
      const stroke = ease(56.5, 64, f);
      axis.set(-0.72, -0.69, 0); tangent.set(-0.69, 0.72, 0.16);
      a.copy(contact).addScaledVector(axis, -1.8 + stroke * 2.66);
      a.z -= 0.26;
      const spread = 0.53 + 0.47 * ease(57, 62, f);
      brush.arc(a, axis, tangent, 2.89 * spread, 1.9 * spread, 0.81, power, 3, 24);
      for (let i = 0; i < 5; ++i) {
        b.set(contact.x + 0.54 + 0.86 * i, 3.82 - 0.21 * i, -0.79 - 0.15 * i);
        a.copy(contact).addScaledVector(axis, 1.58 * stroke);
        a.x += i * 0.23;
        brush.bolt(b, a, i === 2 ? 0.133 : 0.053, power * (1 - ease(63 + i, 69 + i, f)), 3, i * 6.8);
      }
    }
    if (f < 60 || f > 106) return;
    // The delayed burn descends the rounded shell and then splits across
    // the floor. With the target hidden the cuts do not hang in mid-air.
    for (let j = 0; j < 7; j++) {
      const age = f - 60 - j * 0.8, surge = envelope(age, 0, 3, 20, 39);
      if (!surge) continue;
      const angle = tau * j / 7;
      const reach = ease(0, 13, age);
      for (let i = 0; i <= 36; ++i) {
        const u = i / 36, s = u * reach, t = 0.35 - min(s, 0.35);
        const length = 0.324 + (3.26 + 1.54 * sin(2.39 * j)) * max(0, s - 0.35);
        const theta = angle + 0.08 * sin(i * 1.1 + angle) + 0.048 * sin(i * 6.1 + j) + t * 2.3;
        const y = t * 3.34 + 0.013;
        p.set(center.x + length * cos(theta), y, center.z + length * sin(theta));
        const bright = surge * (0.84 + 0.16 * sin(age * 1.9 + j)) * (1 - u * u);
        ink.point(p, settings.boltWidth * (t > 0 ? 0.034 : 0.045) * (1 - 0.75 * u),
          settings.target || t <= 0 ? bright : 0, 3, i === 0);
      }
    }
  }

  function burst(f: number) {
    const compression = envelope(f, 37, 51, 54, 60);
    if (compression) {
      for (let j = 0; j < 5; j++) {
        const phase = f * 0.19 + tau * j / 5;
        a.copy(hilt); a.y += sin(phase) * 0.52; a.z += cos(phase) * 0.9;
        a.x += 0.9 * cos(phase);
        brush.bolt(a, tip, 0.067, compression, 4, j * 4.4);
      }
    }
    if (f < 59 || f >= 88) return;
    // Low spokes rake the floor. Taller blades break out a moment later
    // on different planes, keeping the central point and the exit readable.
    for (let i = 0; i < 11; i++) {
      const t = f - 59.8 - (i % 3) * 0.9;
      const power = envelope(t, 0, 4, 8 + i % 4, 20 + i % 5);
      if (power <= 0) continue;
      const angle = i * tau / 11 + 0.17;
      const far = sin(angle) < 0, crown = i % 2 === 0;
      const growth = 1 - (1 - min(1, t / (13 + i % 4))) ** 2;
      const length = (3.46 + 1.97 * Math.abs(cos(angle))) * growth;
      axis.set(cos(angle), (crown ? 0.48 : -0.16), sin(angle) * 0.64).normalize();
      tangent.set(-axis.x * axis.y, 0.87, -axis.z * axis.y).normalize();
      a.copy(contact).addScaledVector(axis, length);
      a.y = T.MathUtils.clamp(a.y, 0.11, 3.34);
      a.z = T.MathUtils.clamp(a.z, -2.87, 2.76);
      // The two outer leaders keep an unbroken inner tail as the shorter
      // spokes fragment. Let those last two connections close in sequence.
      const delay = i === 0 || i === 6 ? 2.8 * ease(69, 73, f) : 0;
      b.copy(contact).lerp(a, 0.32 + ease(3, 18, t - delay) * 0.56);
      const gain = power * (far ? 0.81 : 0.56);
      brush.bolt(b, a, crown ? 0.104 : 0.062, gain, i % 3 ? 4 : 0, i * 7.1);
      const lengthY = crown ? 0.99 : 0.64;
      brush.arc(a, axis, tangent, lengthY * growth, 0.86 * growth, 0.36, gain, i % 3 ? 4 : 0, i * 2.3);
      if (i % 3 === 1) brush.bolt(a, b, 0.038, gain * 0.82, 2, i * 4.13);
    }
  }
  function draw(id: string, f: number) {
    brush.begin(f);
    const color = id === "heat" ? 3 : id === "burst" ? 4 : 0;
    blade(id, f, color);
    if (id === "rice") rice(f);
    else if (id === "swarm") swarm(f);
    else if (id === "distant") distant(f);
    else if (id === "heat") heat(f);
    else if (id === "burst") burst(f);
    brush.finish();
  }
  return { root, sample, draw, dispose() { root.removeFromParent(); brush.dispose(); } };
}
