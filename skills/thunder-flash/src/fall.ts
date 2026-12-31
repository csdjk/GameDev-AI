import * as T from "three";
import { FPS, LATCH } from "./pose";

// Integrate the signed tetrahedra of the sealed piece. Its mesh origin is
// still at the foot of the original capsule, far outside the small cap.
function centroid(g: T.BufferGeometry) {
  const indices = g.getIndex()!,
    points = g.getAttribute("position");
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    cross = new T.Vector3();
  const sum = new T.Vector3();
  let volume = 0;
  for (let i = 0; i < indices.count; i += 3) {
    a.fromBufferAttribute(points, indices.getX(i));
    b.fromBufferAttribute(points, indices.getX(i + 1));
    c.fromBufferAttribute(points, indices.getX(i + 2));
    const weight = a.dot(cross.crossVectors(b, c));
    sum.addScaledVector(a.add(b).add(c), weight);
    volume += weight;
  }
  if (Math.abs(volume) < 1e-9) throw Error("Empty cut solid");
  return sum.divideScalar(4 * volume);
}

export function capMotion(cap: T.Mesh, seat: T.Vector3, plane: T.Plane, rim: T.Vector3[]) {
  const gravity = 9.81;
  const up = T.Object3D.DEFAULT_UP;
  const down = up.clone().negate().projectOnPlane(plane.normal).normalize();
  const horizontal = down.clone().setY(0).normalize();
  const axle = new T.Vector3().crossVectors(up, horizontal);
  const slope = plane.normal.angleTo(up);
  const center = centroid(cap.geometry);
  const lip = rim.reduce((a, b) => (a.y < b.y ? a : b));
  const span = Math.max(...rim.map(v => lip.dot(down) - v.dot(down)));
  const overhang = lip.dot(down) - center.dot(down);
  const offset = new T.Vector3();
  const initialSpeed = 1.04;
  const acceleration = gravity * (-down.y - 0.12 * plane.normal.y);
  const timeAt = (s: number) => (2 * s) / (initialSpeed + Math.sqrt(initialSpeed ** 2 + 2 * acceleration * s));
  const tipTime = timeAt(overhang);
  const release = timeAt(span);
  const angularAcceleration = (0.7 * gravity) / span;
  const pivot = seat.clone().add(lip);

  // Slide along the actual cut. Once the mass passes the low rim, the
  // piece tips around that rim until its trailing edge loses support.
  function slide(t: number) {
    const s = initialSpeed * t + 0.5 * acceleration * t * t;
    const angle = 0.5 * angularAcceleration * Math.max(0, t - tipTime) ** 2;
    cap.quaternion.setFromAxisAngle(axle, angle);
    cap.position.copy(down).multiplyScalar(s).sub(lip).applyQuaternion(cap.quaternion).add(pivot);
    return angle;
  }

  // Carry both the linear and angular velocities through release. Gravity
  // acts on the centre of mass, not the original capsule's centre.
  const angleAtRelease = slide(release);
  const spin = (release - tipTime) * angularAcceleration;
  const launch = center.clone().applyQuaternion(cap.quaternion).add(cap.position);
  const radial = launch.clone().sub(pivot);
  const velocity = down
    .clone()
    .applyQuaternion(cap.quaternion)
    .multiplyScalar(initialSpeed + acceleration * release)
    .addScaledVector(offset.crossVectors(axle, radial), spin);
  const positions = cap.geometry.getAttribute("position");
  const along = new Float64Array(positions.count);
  for (let i = 0; i < along.length; i++)
    along[i] = offset.fromBufferAttribute(positions, i).sub(center).dot(horizontal);
  // Project the actual vertices onto the floor normal. This also handles
  // the change from a single rim contact to a flat resting face.
  function support(angle: number) {
    const sn = Math.sin(angle),
      cs = Math.cos(angle);
    let lift = -Infinity;
    for (let i = 0; i < along.length; i++) {
      lift = Math.max(lift, along[i] * sn - (positions.getY(i) - center.y) * cs);
    }
    return lift;
  }
  const flightY = (t: number) => launch.y + velocity.y * t - 0.5 * gravity * t * t;
  let lo = 0,
    hi = (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * gravity * launch.y)) / gravity;
  for (let i = 0; i < 26; i++) {
    const t = (lo + hi) / 2;
    if (flightY(t) > support(angleAtRelease + spin * t)) lo = t;
    else hi = t;
  }
  const flight = hi,
    impact = release + flight;
  const impactTilt = slope + angleAtRelease + spin * flight;
  const hit = launch.clone().addScaledVector(velocity, flight).setY(flightY(flight));
  const touch = lip
    .clone()
    .sub(center)
    .applyAxisAngle(axle, impactTilt - slope)
    .add(hit)
    .setY(0);
  const speed = velocity.dot(horizontal);
  const stopTime = speed / (gravity * 0.65);
  const rockTime = 0.18;
  const bounce = (t: number, length: number) => (t > 0 && t < length ? 0.5 * gravity * t * (length - t) : 0);

  function sample(frame: number) {
    const t = Math.max(0, (frame - LATCH) / FPS);
    if (t < release) {
      slide(t);
      return;
    }
    let angle;
    if (t < impact) {
      const air = t - release;
      angle = angleAtRelease + spin * air;
      cap.position.copy(launch).addScaledVector(velocity, air).setY(flightY(air));
    } else {
      // The low rim strikes first. Friction arrests the slide and the
      // shallow cap rocks back onto the cut face, rather than its side.
      const dt = t - impact;
      const u = Math.min(1, dt / rockTime);
      const rest = Math.max(0, dt - rockTime);
      angle = impactTilt * (1 - u) * (1 - 0.36 * u) - slope - 0.09 * Math.sin(32 * rest) * Math.exp(-22 * rest);
      const skid = Math.min(dt, stopTime);
      cap.position.copy(hit).addScaledVector(horizontal, speed * skid * (1 - (0.5 * skid) / stopTime));
      cap.position.y = support(angle) + bounce(dt, 0.137) + bounce(rest, 0.06);
    }
    cap.quaternion.setFromAxisAngle(axle, angle);
    cap.position.sub(offset.copy(center).applyQuaternion(cap.quaternion));
  }
  return { sample, impactFrame: LATCH + impact * FPS, settleFrame: LATCH + (impact + rockTime) * FPS, touch };
}
