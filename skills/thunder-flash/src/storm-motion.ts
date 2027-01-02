import * as T from "three";
import { curve } from "../../perfect-parry/src/striker";
import { ease } from "../../tide-cut/src/motion";
import type { SwordAccent } from "./fighter";
import type { Performer } from "./index";
import { actionFrame, FPS, HIT } from "./pose";

// Clock of the planted stance, drawing arm and flight are independent.
// The final tip contact and its very short cutting sweep use the same
// measured poses as the incision on the capsule.
const orbitTime = curve([[0, 0], [13, 15], [26, 49], [32, 57.9], [36, 58.95], [54, 59.13], [58, 59.5], [60, 60]]);
const diveTime = curve([[0, 0], [16, 16], [38, 51], [46, 58.36], [55, 59.23], [58, 59.45], [60, 60]]);
const rake = curve([[30, 67], [34, 74], [39, -24], [41, -29], [44.8, 54], [46.5, 62], [50.4, -25],
  [52.2, -28], [55, 44], [56.4, 59], [60, -5]]);
const overhand = curve([[27, 0], [39, 101], [46, 120], [53.5, 133], [56.7, 112], [59.8, 3]]);
const cross = curve([[29, -64], [36, 22], [43, 81], [49, 102], [56, -67], [58, -85], [60, 0]]);
const rad = Math.PI / 180;
const tau = Math.PI * 2;

export function stormMotion(performer: Performer, contact: T.Vector3) {
  const accent: SwordAccent = { clock: 0, wind: 0, clearance: 0, weight: 0, lean: 0, turn: 0, bank: 0,
    reach: new T.Vector3(), rotation: new T.Quaternion() };
  const hip = performer.actor.getObjectByName("pelvis")!;
  const pos = new T.Vector3(), placed = new T.Vector3(), aim = new T.Euler();
  const root = performer.root;
  const place = (turn: number) => {
    root.rotation.y = turn;
    root.position.copy(placed).sub(pos.applyQuaternion(root.quaternion));
    root.updateMatrixWorld(true);
  };
  return (id: string, f: number, loaded: boolean) => {
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    const swarm = id === "swarm", distant = id === "distant";
    const base = f >= HIT ? f : swarm ? orbitTime(f) : distant ? diveTime(f) : f;
    const drawAt = id === "rice" ? 18 : id === "heat" ? 15 : swarm ? 14 : 21;
    const pull = ease(drawAt, drawAt + 10, f);
    const release = ease(57.5, 59.92, f);
    const free = ease(drawAt + 10, drawAt + 13, f);
    const weight = free * (1 - release);
    if (loaded && !pull) {
      // Get the rear foot down early. Leave room for a distinct final
      // compression and a short hold before each form's first stroke.
      const t = f / drawAt;
      const settle = ease(0, 0.56, t);
      performer.sampleDraw((32 * settle + 24 * ease(0.56, 0.94, t)) / FPS);
    } else if (!pull || f >= HIT) {
      performer.sample(base / FPS);
    } else {
      const raw = actionFrame(base);
      accent.wind = loaded ? 1 - pull : 0;
      accent.clearance = loaded ? ease(0.61, 0.90, pull) * (1 - free) : 0;
      accent.clock = T.MathUtils.lerp(loaded ? actionFrame(56) : raw, 59.4 + 0.57 * ease(55, 57.5, f), pull);
      accent.weight = weight;
      let pitch: number, yaw: number;
      switch (id) {
        case "rice": {
          pitch = rake(f);
          yaw = -16 + Math.sin((f - 33) * 0.54) * 32;
          accent.turn = -18 + yaw * 0.6;
          accent.lean = -20 - 0.32 * pitch;
          accent.bank = yaw * 0.28;
          accent.reach.set(-0.51, 0.25 * Math.sin(pitch * rad) - 0.055, -0.075 + yaw * 0.0033);
          break;
        }
        case "swarm": {
          const sweep = Math.sin((f - 29.5) * 0.76);
          pitch = 8 + 28 * sweep;
          yaw = 27 + 51 * Math.cos((f - 29.5) * 0.76);
          accent.turn = -22 + 26 * sweep;
          accent.lean = -16 + 13 * sweep;
          accent.bank = -19 + 8 * sweep;
          accent.reach.set(-0.44, 0.18 * sweep, -0.16 + 0.003 * yaw);
          break;
        }
        case "distant": {
          const coil = ease(29, 46, f);
          pitch = 32 + 67 * coil - 63 * ease(54, 59.6, f);
          yaw = -55 + 35 * coil;
          accent.turn = -26 + 39 * coil;
          accent.lean = -31 - 13 * coil;
          accent.bank = 16 * coil;
          accent.reach.set(-0.5 + 0.48 * coil, 0.06 + 0.47 * coil, -0.24);
          break;
        }
        case "heat": {
          pitch = overhand(f);
          const lift = Math.sin(Math.min(90, pitch) * rad);
          yaw = -15;
          accent.turn = -6 - 14 * lift;
          accent.lean = -53 * lift;
          accent.bank = 8 * lift;
          accent.reach.set(-0.5 + 0.37 * lift, -0.11 + 0.69 * lift, -0.13);
          break;
        }
        case "burst":
          yaw = cross(f);
          pitch = 15 + 43 * Math.sin((f - 27) * 0.17);
          accent.turn = -18 + yaw * 0.34;
          accent.lean = -34 + 15 * Math.sin((f - 24) * 0.25);
          accent.bank = 0.16 * yaw;
          accent.reach.set(-0.34 - 0.21 * Math.cos(yaw * rad), 0.15 * Math.sin(pitch * rad), 0.37 * Math.sin(yaw * rad));
          break;
        default: throw new Error("Unknown storm form: " + id);
      }
      // Open the blade outside the drawing forearm before the first
      // stroke. The low orbit also needs room between elbow and knee.
      if (loaded && id !== "rice") {
        const open = ease(0.35, 0.7, free) * (1 - ease(drawAt + 13, drawAt + 17, f));
        yaw += (distant ? 90 : swarm ? 34 : 52) * open;
        if (swarm) {
          accent.reach.z -= 0.09 * open;
          accent.lean -= 20 * open;
          accent.reach.y += 0.14 * ease(25, 27, f) * (1 - ease(28, 29.5, f));
          accent.reach.x -= 0.12 * ease(27, 29, f) * (1 - ease(30, 31, f));
        }
      }
      accent.rotation.setFromEuler(aim.set(0.83 * Math.PI, Math.PI + yaw * rad, pitch * rad, "YZX"));
      performer.sampleAccent(base / FPS, accent);
    }
    if (swarm && f > 32 && f < HIT) {
      hip.getWorldPosition(pos);
      const travel = ease(32, 59, f);
      const a = tau * travel;
      const r = 3.05 + 0.29 * Math.cos(3 * a);
      const weight = ease(32, 36, f) * (1 - ease(55, 59.8, f));
      placed.set(contact.x - 0.2 + r * Math.cos(a), pos.y + 0.16 + 0.19 * Math.sin(a * 3),
        -0.04 - r * Math.sin(a) * 0.83).lerp(pos, 1 - weight);
      place(a + 0.73 * weight);
    } else if (distant && f < HIT) {
      hip.getWorldPosition(pos);
      const arc = ease(45.6, 53.6, f) * (1 - ease(53.6, 59.95, f));
      placed.set(pos.x + 0.95 * arc, pos.y + 1.05 * arc, pos.z - 1.83 * arc);
      place(0.41 * arc);
    }
  };
}
