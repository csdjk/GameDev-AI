import * as T from "three";
import { aboveLake } from "./surface";
import { section, flowFrame } from "./river-path";
import { ease, PI, cos, sin } from "./motion";
import type { Options } from "./torrent";

// Time, duration, station along the tip trace, transport rate,
// span, rise, drawing, facing, bank, offset from the cutting point.
const swells = [
  [3.164, 0.388, 3.108, 0.49, 1.71, 1.13, 1, -1, 0.176, -0.374],
  [3.253, 0.476, 3.211, 0.51, 1.984, 1.17, 2, -1, -0.287, 0.051],
  [3.434, 0.588, 3.378, 0.284, 2.413, 1.724, 1, 1, 1.125, -0.234],
  [3.549, 0.711, 3.473, 0.282, 2.633, 1.771, 2, 1, 0.463, -0.063],
  [3.727, 0.945, 3.679, 0.172, 3.112, 1.522, 2, -1, -0.146, 0.117],
  [3.865, 0.894, 3.717, 0.216, 2.629, 1.17, 1, -1, -0.228, 0.156],
  [3.878, 0.652, 3.477, 0.318, 2.394, 1.854, 3, 1, -0.857, 0.156],
  [3.946, 0.812, 3.543, 0.253, 2.783, 1.785, 2, -1, 0.33, 0.107],
  [3.911, 0.579, 3.844, 0.428, 2.364, 1.79, 1, -1, -0.421, -0.064],
  [3.99, 0.592, 3.878, 0.392, 2.428, 1.596, 2, 1, -0.1, 0.118],
  [4.103, 0.467, 4.003, 0.388, 1.92, 1.307, 3, -1, -0.833, -0.021],
  [4.297, 0.762, 4.021, 0.512, 1.79, 1.868, 1, 1, 0.454, -0.51],
  [4.489, 0.645, 4.381, 0.424, 2.035, 1.225, 2, 1, -0.231, -0.087],
  [4.581, 0.804, 4.567, 0.444, 2.817, 1.437, 1, -1, 0.217, -0.151],
  [4.647, 0.651, 4.553, 0.347, 2.535, 1.698, 2, 1, 0.424, 0.147],
  [4.774, 0.524, 4.692, 0.61, 1.651, 1.216, 1, 1, 0.154, 0.21],
];
export function combers(
  make: (
    brush: number,
    index: number,
  ) => T.Mesh<T.PlaneGeometry, T.ShaderMaterial>,
) {
  const group = new T.Group();
  const sheets = swells.map((s, i) => {
    const mesh = make(s[6], i + 4);
    group.add(mesh);
    return mesh;
  });
  const lip = section(),
    dir = new T.Vector3(),
    normal = new T.Vector3(),
    v = new T.Vector3();
  function draw(t: number, params: Options, empty = 0) {
    group.visible = t > 3.16 && t < 5.48;
    if (!group.visible) return;
    for (let k = 0; k < sheets.length; k++) {
      const [born, duration, from, rate, width, height, , face, angle, shift] =
        swells[k];
      const mesh = sheets[k],
        dt = t - born;
      const age = dt / (duration * (0.667 + 0.333 * params.linger));
      mesh.visible = age > 0 && age < 1;
      if (!mesh.visible) continue;
      const s = from + dt * rate;
      const { p, forward } = flowFrame(s, t, lip, true);
      // Crests over the forward skim break down quickly after impact.
      const runout = k >= 4 && k <= 7 ? ease(4.209, 4.51, t) : 0;
      const ebb = empty * (1 - ease(4.39, 4.572, from));
      const fade = ease(0.0, 0.424, age) * (1 - ease(0.51, 1, age)) * (1 - ebb);
      const wet = ease(0, 0.581, age);
      const skim = ease(0.351, 0.031, aboveLake(p.y, p.z));
      const surge = sin(PI * Math.pow(age, 0.837));
      const lift = height * surge * params.foam;
      const reach =
        width *
        (1 - 0.612 * ebb) *
        (0.71 + 0.29 * params.width) *
        (0.42 + 0.61 * wet);
      const twist = angle + 0.237 * sin(k * 1.38 + 6.53 * age);
      dir.set(cos(twist), sin(twist), 0.281 * forward.z).normalize();
      normal.set(-sin(twist), cos(twist), 0.346).normalize();
      const pos = mesh.geometry.attributes.position;
      const { widthSegments: columns, heightSegments: rows } =
        mesh.geometry.parameters;
      for (let i = 0; i <= columns; i++) {
        const u = i / columns;
        const x = (u - 0.5) * face;
        for (let j = 0; j <= rows; j++) {
          const b = 1 - j / rows;
          const h = b - 0.211;
          const phase = 10.7 * x - 8.65 * age + k * 1.31;
          const f = sin(phase + 5.1 * b) + 0.486 * sin(phase * 1.93 - 3.6 * b);
          // The foot keeps the direction of flow. The crest leans out,
          // turns under at its leading edge and falls into separate flecks.
          const shear = 0.536 * h * (wet - 0.228) * face + 0.084 * f * b;
          const run = x * (0.788 + 0.447 * b) + shear;
          const crest = lift * (h + 0.116 * f * b - 0.472 * h * h * wet);
          v.copy(p)
            .addScaledVector(dir, run * reach)
            .addScaledVector(normal, crest)
            .addScaledVector(
              forward,
              (0.27 * wet + 0.351 * x + 0.253 * b * b) * surge,
            );
          v.z +=
            0.194 + 0.573 * surge + 0.164 * f * b + 0.233 * sin(u * PI) * wet;
          v.y +=
            shift +
            0.364 * skim +
            0.083 * surge * f -
            0.62 * age * age -
            0.165 * x * x;
          v.y -= 0.827 * ebb * ebb;
          v.y -= Math.min(0, aboveLake(v.y, v.z));
          pos.setXYZ(i + (columns + 1) * j, v.x, v.y, v.z);
        }
      }
      pos.needsUpdate = true;
      mesh.material.uniforms.weather.value = 4.9 * age + k;
      mesh.material.uniforms.split.value =
        0.013 + 0.886 * (1 - fade) + 0.181 * age + 0.41 * runout;
    }
  }
  return { group, draw };
}
