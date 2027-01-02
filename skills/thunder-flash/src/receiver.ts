import * as T from "three";
import { previewCapsule } from "../../../website/catalog/preview-capsule";
import { attachQuinnOutline, quinnMaterial } from "../../instanced-grass/src/quinn-npr";
import { ease, random } from "../../tide-cut/src/motion";
import { BRAKE, FPS, HIT, LATCH, dashSlope, laneZ } from "./pose";
import { edgePoint } from "./katana";
import { capMotion } from "./fall";
import { splitCapsule } from "./section";
import type { Performer } from "./index";
import type { Ink } from "./strokes";

const RADIUS = 0.32;
const BARREL = 0.76;
const { sin, cos, exp, max, PI } = Math;

type Stroke = Pick<Performer, "blade" | "sample">;

// Fit the height swept by the sharp edge, constrained to pass through the
// initial contact. Restrict the fit to the part of the draw inside the target.
function sweptPlane(take: Stroke, seat: T.Vector3, contact: T.Vector3) {
  const segments = 128;
  const edge = Array.from({ length: segments + 1 }, (_, i) => edgePoint(i / segments));
  const p = new T.Vector3();
  let xx = 0,
    xz = 0,
    zz = 0,
    xy = 0,
    zy = 0;
  try {
    for (let f = HIT; f <= BRAKE; f += 1 / 32) {
      take.sample(f / FPS);
      let inside = false;
      for (const point of edge) {
        p.copy(point).applyMatrix4(take.blade.matrixWorld).sub(seat);
        const dy = p.y - T.MathUtils.clamp(p.y, 0, BARREL);
        if (p.x * p.x + dy * dy + p.z * p.z > RADIUS * RADIUS) continue;
        inside = true;
        const { x, y, z } = p.sub(contact);
        xx += x * x;
        xz += x * z;
        zz += z * z;
        xy += x * y;
        zy += z * y;
      }
      if (!inside && xx > 0) break;
    }
  } finally {
    take.sample(HIT / FPS);
  }
  // Normal equations for dy = a dx + b dz. The positive Y component
  // identifies the falling half even when the direction of the cut changes.
  const det = xx * zz - xz * xz;
  if (det <= Number.EPSILON * xx * zz) throw Error("The cutting edge did not sweep a patch inside the target");
  const normal = new T.Vector3(xz * zy - zz * xy, det, xz * xy - xx * zy).normalize();
  return new T.Plane().setFromNormalAndCoplanarPoint(normal, contact);
}

export function createReceiver(take: Stroke) {
  take.sample(HIT / FPS);
  const contact = edgePoint(1).applyMatrix4(take.blade.matrixWorld);
  // Slide the capsule along the lane until its surface touches the blade.
  // Clamp the nearest axial point to account for both rounded ends.
  const axisY = T.MathUtils.clamp(contact.y, RADIUS, RADIUS + BARREL);
  const lane = new T.Ray(
    new T.Vector3(contact.x, axisY, laneZ(contact.x)),
    new T.Vector3(-1, 0, -dashSlope).normalize(),
  );
  const seat = new T.Vector3();
  if (!lane.intersectSphere(new T.Sphere(contact, RADIUS), seat)) {
    throw new Error("Blade misses the training lane at contact");
  }
  seat.y = RADIUS;
  const localHit = contact.clone().sub(seat);
  const plane = sweptPlane(take, seat, localHit);
  const geometry = previewCapsule(RADIUS, BARREL).translate(0, BARREL * 0.5, 0);
  const halves = splitCapsule(geometry, plane);
  const material = quinnMaterial();
  material.name = "White practice target";
  material.color.setHex(0xffffff);
  const root = new T.Group();
  function part(name: string, g: T.BufferGeometry) {
    const mesh = new T.Mesh(g, material);
    mesh.name = name;
    mesh.position.copy(seat);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  const body = part("Training capsule", geometry);
  const lower = part("Cut base", halves.lower);
  const upper = part("Falling cap", halves.upper);
  const outlines = [body, lower, upper].map(mesh => attachQuinnOutline(mesh));
  const fall = capMotion(upper, seat, plane, halves.rim);

  // A fine incision follows the actual intersection. Keep the original
  // shell intact until release so neither a gap nor a second outline leaks.
  const seamPath = new T.CatmullRomCurve3(halves.rim, true);
  const seam = new T.Mesh(
    new T.TubeGeometry(seamPath, 112, 0.0065, 8, true),
    new T.MeshBasicMaterial({ color: 0x383039 }),
  );
  seam.name = "Sword trace";
  body.add(seam);
  const rim = seamPath.getSpacedPoints(80).map(p => p.add(seat));
  const front = rim.reduce((a, b) => (a.z > b.z ? a : b));
  const tangent = new T.Vector3(plane.normal.y, -plane.normal.x, 0).normalize();

  // Follow the cut across the target. Only the distant energy trail flattens
  // and recedes behind the fighter, without bending the incision itself.
  function trailAt(x: number, p: T.Vector3) {
    const dx = x - front.x;
    const near = T.MathUtils.clamp(dx, -RADIUS, RADIUS);
    const reach = 3.4;
    const tail = Math.tanh((dx - near) / reach);
    const slope = tangent.y / tangent.x;
    const edgeY = front.y + near * slope;
    const rise = reach * tail * slope;
    // Ease the descending tail above the floor while retaining the true
    // tangent across the entire diameter and on the rising side.
    const room = edgeY - 0.2;
    const lift = rise < 0 ? room * Math.tanh(rise / room) : rise;
    return p.set(x, edgeY + lift, front.z - 0.9 * tail * tail);
  }

  function sample(frame: number, visible: boolean) {
    root.visible = visible;
    const separated = frame > LATCH;
    body.visible = visible && !separated;
    seam.visible = body.visible && frame >= HIT;
    upper.visible = lower.visible = visible && separated;
    if (upper.visible) fall.sample(frame);
    else {
      upper.position.copy(seat);
      upper.quaternion.identity();
    }
    root.updateMatrixWorld(true);
  }
  sample(0, true);
  return {
    root,
    body,
    upper,
    lower,
    seam,
    contact,
    rim,
    front,
    tangent,
    trailAt,
    plane,
    fall,
    sample,
    dispose() {
      root.removeFromParent();
      for (const hull of outlines) hull.material.dispose();
      for (const mesh of [body, lower, upper, seam]) mesh.geometry.dispose();
      material.dispose();
      seam.material.dispose();
    },
  };
}

export function impactLines(ink: Ink, target: ReturnType<typeof createReceiver>) {
  const rand = random(721),
    p = new T.Vector3(),
    { contact, rim, fall, front, tangent } = target;
  const fan = Array.from({ length: 20 }, (_, i) => {
    const a = (PI * 2 * (i + rand() * 0.55)) / 20;
    const v = new T.Vector3(cos(a) - 0.14, sin(a) * 0.81, 0.08 + rand() * 0.7).normalize();
    return {
      v,
      reach: 0.46 + 1.03 * rand() ** 2,
      width: 0.016 + 0.031 * rand(),
      speed: 0.66 + 0.49 * rand(),
      warm: i % 4 !== 0,
    };
  });
  function trace(points: T.Vector3[], power: number, width: number) {
    if (power <= 0) return;
    for (let i = 0; i < points.length; i++) ink.point(points[i], width, power, 1, i === 0);
  }
  return (frame: number, refined = false) => {
    const age = frame - HIT;
    if (age < 0) return;
    const split = frame - LATCH;
    if (split >= 0 && split < 7) {
      const burst = 1 - ease(0.25, 5, split);
      trace(rim, 1.8 * burst, 0.028);
      const extent = 0.55 + ease(0, 4, split) * 0.74;
      for (let i = -12; i <= 12; i++) {
        const t = i / 12;
        p.copy(front).addScaledVector(tangent, extent * t);
        const taper = 1 - Math.abs(t);
        ink.point(p, 0.029 * taper + 0.002, burst * taper * 1.6, 1, i === -12);
      }
    }
    const landing = frame - fall.impactFrame;
    if (landing >= 0 && landing < 5) {
      for (let i = 0; i < 7; i++) {
        const v = fan[i].v;
        for (let j = 0; j <= 2; j++) {
          const t = (landing + 0.45 + 0.7 * j) * 0.08;
          p.copy(fall.touch);
          p.x += (v.x - 0.26) * t;
          p.y = max(0.008, v.y * t * 0.67 - t * t);
          p.z += v.z * t;
          ink.point(p, 0.009, (1 - ease(0.15, 4.5, landing)) * (j === 1 ? 0.93 : 0.14), 0.66, j === 0);
        }
      }
    }
    if (age >= 17) return;
    trace(rim, 0.74 * (1 - ease(1.5, 8, age)), 0.014);
    for (const { v, reach, width, speed, warm } of fan) {
      // Keep a clear corridor above and below the gold incision.
      if (refined && Math.abs(v.y) < 0.48) continue;
      const a = age * speed;
      if (a > 7.4) continue;
      const end = 0.13 + 0.99 * ease(-0.6, 4.3, a);
      const start = end * ease(0, 5.1, a);
      for (let i = 0; i <= 4; i++) {
        const k = i / 4;
        p.copy(contact).addScaledVector(v, reach * (start + (end - start) * k));
        if (p.y < 0.018) break;
        ink.point(
          p,
          width * (0.13 + 0.87 * sin(PI * k)) * (refined ? 0.68 : 1),
          (1 - ease(1.9, 7.4, a)) * (1 - k * 0.62),
          warm ? 1 : 0.04,
          i === 0,
        );
      }
    }
    // Residual current travels down the stationary target to the ground.
    for (let j = 0; j < 2; j++) {
      const u = age - j * 2;
      if (u <= 0.35) continue;
      const live = ease(0.35, 1.65, u) * (1 - ease(6, 14, u));
      if (!live) continue;
      const x = j === 0 ? 1 : -1;
      for (let i = 0; i <= 30; i++) {
        const k = i / 30;
        p.copy(contact);
        p.x -= 0.26 * k;
        p.x += x * (sin(k * PI) * 0.39 + 0.056 * sin(i * 2.3 + 0.82 * u) + 0.33 * k * k);
        p.y = max(0.016, p.y * (1 - k) + 0.052 * sin(i * 7 - u * 0.49));
        p.z += 0.07 * sin(i + u * 0.43) + 0.19 * k;
        ink.point(p, 0.015 + 0.005 * sin(i), live * (1 - ease(0.04, 0.33, k - u * 0.19)), 0.02, i === 0);
      }
    }
  };
}
