import { spline, beats } from "../src/continuous";
import { keys } from "../src/beats";
import { sin, cos, ease } from "../src/motion";

// Camera translation is in scene units, never pixels. Use a short damped
// response at the water contacts so dragging and seeking remain deterministic.
const accents = [
  [1.398, 0.38],
  [1.606, 0.62],
  [1.895, 0.74],
  [3.038, 0.26],
  [3.462, 0.27],
  [3.758, 0.81],
  [4.093, 0.43],
  [4.703, 0.2],
  [5.127, 1.0],
  [5.291, 0.41],
];
export function shot(t: number) {
  const hold = (a: number, b: number, c: number, d: number) =>
    ease(a, b, t) * (1 - ease(c, d, t));
  const draw = hold(0.02, 0.696, 0.72, 1.47);
  const build = hold(0.65, 1.19, 1.321, 1.673);
  const left = hold(1.299, 1.633, 1.639, 1.967);
  const second = hold(2.169, 2.935, 3.039, 3.531);
  const swing = hold(3.446, 3.698, 3.751, 4.057);
  const turn = hold(3.744, 4.386, 4.507, 4.96);
  const hit = hold(4.639, 5.189, 5.53, 6.161);
  const settle = hold(5.844, 6.26, 6.4, 7.2);
  const speed =
    hold(1.395, 1.67, 1.801, 1.988) +
    0.82 * hold(3.027, 3.341, 3.973, 4.321) +
    0.666 * hold(4.508, 4.978, 5.063, 5.351);
  let vx = 0,
    vy = 0,
    strength = 0;
  for (const [start, amount] of accents) {
    const dt = t - start;
    if (dt <= 0 || dt >= 0.38) continue;
    const impulse =
      ease(0, 0.038, dt) *
      Math.exp(-11.64 * dt) *
      amount *
      (1 - ease(0.284, 0.38, dt));
    vx += impulse * (0.041 * sin(103 * dt) + 0.081 * cos(44 * dt));
    vy += impulse * (0.083 * sin(71 * dt) - 0.046 * cos(39 * dt));
    strength += impulse;
  }
  return {
    x:
      -0.206 * draw -
      0.507 * build -
      0.497 * left -
      1.083 * second -
      0.479 * hold(3.038, 3.277, 3.335, 3.755) +
      1.757 * hold(2.363, 2.686, 2.777, 3.181) +
      0.216 * swing +
      0.796 * turn +
      0.731 * hit +
      0.23 * settle +
      vx,
    y:
      0.105 * draw +
      0.221 * build +
      0.097 * hold(0.361, 0.665, 0.847, 1.071) -
      0.251 * hold(2.836, 3.068, 3.325, 3.752) -
      0.195 * second +
      0.303 * hold(2.336, 2.626, 2.78, 2.996) +
      0.067 * turn -
      0.279 * hold(3.867, 4.094, 4.31, 4.581) -
      0.11 * hit +
      vy,
    yaw:
      -0.191 * draw +
      0.112 * build +
      0.088 * second -
      0.099 * swing -
      0.071 * turn +
      0.083 * hit +
      0.121 * settle,
    pitch:
      0.048 * draw -
      0.052 * build +
      0.044 * left -
      0.004 * second +
      0.032 * swing +
      0.033 * turn -
      0.027 * hit -
      0.062 * settle,
    bank:
      0.027 * draw -
      0.038 * build +
      0.017 * left -
      0.043 * second +
      0.045 * swing -
      0.033 * turn +
      0.028 * hit +
      vx * 0.099,
    zoom:
      1 -
      0.075 * draw -
      0.058 * build -
      0.057 * second -
      0.1 * hold(2.447, 2.641, 2.786, 3.139) -
      0.049 * turn -
      0.048 * hit -
      0.079 * settle -
      0.031 * strength,
    strength,
    speed,
  };
}

// Orient the lens at the visible references, but dolly on a separate,
// much slower curve. Never follow a fast movement of the guard pixel by pixel.
const headings = [0, 4, 8, 14, 22, 36, 48, 50, 54, 60, 86].map((i) => {
  const k = keys.findIndex(([frame]) => frame === i);
  return { t: beats[k], shot: shot(keys[k][1]) };
});
function angles(key: "yaw" | "pitch" | "bank") {
  const stops = headings.map(({ t, shot }) => [t, shot[key]] as const);
  return spline([
    [0.52, shot(0.52)[key]],
    ...stops.slice(0, 7),
    [2.765, key === "yaw" ? -0.112 : key === "pitch" ? 0.009 : -0.044],
    ...stops.slice(7, 9),
    [3.357, key === "pitch" ? -0.234 : key === "yaw" ? 0.071 : -0.031],
    ...stops.slice(9),
    [5.18, shot(5.18)[key]],
  ]);
}
const yaw = angles("yaw"),
  pitch = angles("pitch"),
  bank = angles("bank");
const pan = spline([
  [0.42, -0.21],
  [1.165, -1.36],
  [1.365, -1.14],
  [1.813, 0.93],
  [2.33, 0.98],
  [2.757, 0.476],
  [3.176, -0.388],
  [3.446, -0.41],
  [3.851, 0.01],
  [4.294, 0.046],
  [4.525, 0.437],
  [4.855, 1.708],
  [5.32, 1.02],
  [5.675, 0.589],
]);
const lift = spline([
  [0.42, 0.132],
  [1.146, 0.234],
  [1.45, 0.094],
  [1.79, -0.152],
  [2.42, -0.239],
  [2.861, -0.269],
  [3.136, -0.075],
  [3.418, -0.181],
  [3.877, 0.003],
  [4.302, 0.012],
  [4.751, 0.614],
  [5.29, 0.821],
  [5.71, 0.362],
]);
const lens = spline([
  [0.35, 0.946],
  [1.09, 1.001],
  [1.318, 1.012],
  [1.726, 0.961],
  [2.41, 0.946],
  [2.89, 0.866],
  [3.211, 0.879],
  [3.475, 1.025],
  [3.687, 0.999],
  [4.389, 1.011],
  [4.939, 0.855],
  [5.609, 0.853],
]);
export function linkedShot(t: number) {
  const outer = shot(t);
  if (t < 0.35 || t > 5.928) return outer;
  const weight = ease(0.35, 0.79, t) * (1 - ease(5.387, 5.928, t));
  function mix(a: number, b: number) {
    return a + (b - a) * weight;
  }
  const run = (start: number, stop: number) =>
    ease(start - 0.121, start, t) * (1 - ease(stop, stop + 0.211, t));
  const velocity =
    run(1.41, 1.671) + 0.39 * run(2.72, 2.967) + 1.08 * run(3.321, 3.623);
  const pulse = (on: number, force: number) => {
    const d = Math.max(0, t - on);
    return force * ease(0, 0.036, d) * Math.exp(-13.23 * d);
  };
  const beat =
    pulse(1.552, 1.1) +
    pulse(1.696, 0.68) +
    pulse(3.418, 1.17) +
    pulse(3.606, 0.78);
  return {
    x: mix(outer.x, pan(t) + 0.071 * beat * sin(49 * t)),
    y: mix(outer.y, lift(t) + 0.06 * beat * cos(64 * t)),
    yaw: mix(outer.yaw, yaw(t)),
    pitch: mix(outer.pitch, pitch(t)),
    bank: mix(outer.bank, bank(t)),
    zoom: mix(outer.zoom, lens(t) - 0.016 * beat),
    strength: mix(outer.strength, beat),
    speed: mix(outer.speed, velocity),
  };
}
