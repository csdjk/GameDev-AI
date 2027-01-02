import { MathUtils, Object3D, Vector3 } from "three";
import { fps, last } from "../../animation/gale-poses";
import type { Performance } from "../../animation/types";

export const targetRadius = 0.34,
  shaft = 1.76;
export const beats = [
  { name: "进步刺拳", point: "left", start: 27, end: 39, radius: 0.061, push: 0.08, tilt: 0.078, response: 0.8 },
  { name: "转髋直拳", point: "right", start: 51, end: 63, radius: 0.06, push: 0.27, tilt: 0.165, response: 0.92 },
  { name: "中段踢", point: "kick", start: 83, end: 95, radius: 0.108, push: 0.074, tilt: 0.441, response: 1.1 },
  { name: "高位回旋踢", point: "kick", start: 108, end: 124, radius: 0.107, push: 0.415, tilt: 0.412, response: 0.3 },
] as const;

export type Hit = { index: number; frame: number; position: Vector3; direction: Vector3 };
const v = () => new Vector3();

// The bottom cap stays on the ground while the target tips about its centre.
// Events are solved in chronological order against the already recoiling target.
export function capsule(f: number, hits: Hit[], bottom: Vector3, top: Vector3, distance = 1.628) {
  let z = distance,
    pitch = 0;
  const reset = 1 - MathUtils.smoothstep(f, 149, 203);
  for (const hit of hits) {
    // Give the striking surface a short compression phase before spring recoil.
    const age = f - hit.frame - 0.05;
    if (age <= 0) continue;
    const beat = beats[hit.index];
    z += beat.push * MathUtils.smoothstep(age, 0, 6) * reset;
    pitch += beat.tilt * (1 - Math.exp(-age * beat.response)) * Math.exp(-age * 0.096) * reset;
  }
  bottom.set(0, targetRadius, z);
  top.set(0, targetRadius + Math.cos(pitch) * shaft, z + Math.sin(pitch) * shaft);
  return pitch;
}

export function measureStrikes(motion: Performance, distance = 1.628) {
  const get = (name: string) => {
    const joint = motion.root.getObjectByName(name);
    if (!joint) throw Error("Missing strike joint " + name);
    return joint;
  };
  const sampleRate = 4;
  const tracks = { left: [] as Vector3[], right: [] as Vector3[], kick: [] as Vector3[] };
  const blink = v();
  function fist(a: Object3D, b: Object3D) {
    return () => a.getWorldPosition(v()).lerp(b.getWorldPosition(blink), 0.5);
  }
  const left = fist(get("middle_01_l"), get("index_01_l"));
  const right = fist(get("middle_01_r"), get("index_01_r"));
  const ball = get("ball_r");
  for (let i = 0; i <= last * sampleRate; i++) {
    motion.sample(i / (fps * sampleRate));
    tracks.left.push(left());
    tracks.right.push(right());
    tracks.kick.push(ball.getWorldPosition(v()));
  }
  motion.sample(0);
  function position(beat: number, f: number, result: Vector3) {
    const track = tracks[beats[beat].point];
    const at = MathUtils.clamp(f * sampleRate, 0, track.length - 1);
    const i = Math.min(track.length - 2, Math.floor(at));
    return result.lerpVectors(track[i], track[i + 1], at - i);
  }
  const hits: Hit[] = [];
  const low = v(),
    high = v(),
    axis = v(),
    point = v(),
    nearest = v(),
    delta = v();
  for (const [index, beat] of beats.entries()) {
    function gap(f: number) {
      capsule(f, hits, low, high, distance);
      axis.subVectors(high, low);
      position(index, f, point);
      delta.subVectors(point, low);
      nearest.copy(low).addScaledVector(axis, MathUtils.clamp(delta.dot(axis) / axis.lengthSq(), 0, 1));
      return nearest.distanceTo(point) - targetRadius - beat.radius;
    }
    if (gap(beat.start) <= 0) throw Error("Overlapping strike start: " + beat.name);
    for (let i = beat.start * sampleRate + 1; i <= beat.end * sampleRate; i++) {
      let hi = i / sampleRate,
        lo = hi - 1 / sampleRate;
      if (gap(hi) > 0) continue;
      for (let j = 0; j < 16; j++) {
        const mid = (lo + hi) * 0.5;
        if (gap(mid) > 0) lo = mid;
        else hi = mid;
      }
      gap(hi);
      const contact = nearest.clone().addScaledVector(delta.subVectors(point, nearest).normalize(), targetRadius);
      const direction = point
        .clone()
        .sub(position(index, hi - 0.25, delta))
        .normalize();
      hits.push({ index, frame: hi, position: contact, direction });
      break;
    }
  }
  return { hits, position };
}

export type Strikes = ReturnType<typeof measureStrikes>;
