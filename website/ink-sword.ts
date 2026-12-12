import * as T from "three";
import {
  beats,
  ease,
  path,
  styles,
  strokeProgress,
  type Style,
} from "../skills/ink-slash/src";

// A floating, faceted brush-shaped prop. Its pose is sampled on the same
// clock as the stroke so it also follows reverse timeline scrubbing.
export function inkSword() {
  const group = new T.Group();
  const shape = new T.Shape();
  shape.moveTo(0, -0.065);
  shape.lineTo(1.15, -0.046);
  shape.lineTo(1.48, 0.036);
  shape.lineTo(1.12, 0.073);
  shape.lineTo(0, 0.066);
  shape.closePath();
  const silver = new T.MeshStandardMaterial({
    color: 0xcdd7e0,
    metalness: 0.47,
    roughness: 0.24,
  });
  const blade = new T.Mesh(
    new T.ExtrudeGeometry(shape, {
      depth: 0.044,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 1,
    }),
    silver,
  );
  const facet = new T.BufferGeometry();
  facet.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [0, 0, 0.058, 1.44, 0.035, 0.058, 0, 0.065, 0.058],
      3,
    ),
  );
  const dark = new T.Mesh(
    facet,
    new T.MeshBasicMaterial({ color: 0x242336, side: T.DoubleSide }),
  );
  const accent = new T.MeshBasicMaterial();
  const grip = new T.Mesh(
    new T.BoxGeometry(0.34, 0.079, 0.083),
    new T.MeshStandardMaterial({ color: 0x241d24 }),
  );
  grip.position.x = -0.17;
  const seal = new T.Mesh(new T.BoxGeometry(0.054, 0.32, 0.13), accent);
  const bead = new T.Mesh(new T.OctahedronGeometry(0.068), accent);
  bead.position.x = -0.36;
  group.add(blade, dark, grip, seal, bead);
  const aim = new T.Vector3(),
    rest = new T.Vector3(),
    axis = new T.Vector3(1, 0, 0);
  function sample(t: number, style: Style, offset: number, radius: number) {
    const charge = ease(1.29, 1.79, t) - strokeProgress(2, t - beats[2].at);
    group.position.set(0.33 - 0.41 * charge, 0.77 + 0.59 * charge, 0.27);
    rest.set(0.86 - 0.95 * charge, -0.34 + 1.42 * charge, 0.19).normalize();
    aim.copy(rest);
    let glow = charge * 0.6;
    for (let i = 0; i < 3; i++) {
      const b = beats[i],
        age = t - b.at;
      if (age < -b.lead - 0.13 || age > b.tail + 0.29) continue;
      const u = strokeProgress(i, age);
      path(i, u, aim).multiplyScalar(radius);
      aim.x += 0.41 - offset;
      aim.sub(group.position);
      aim.y = Math.max(aim.y, -group.position.y * 0.52);
      const weight =
        ease(-b.lead - 0.13, -b.lead + 0.02, age) *
        (1 - ease(b.tail, b.tail + 0.29, age));
      aim
        .normalize()
        .lerp(rest, 1 - weight)
        .normalize();
      glow = Math.max(glow, weight);
    }
    group.quaternion.setFromUnitVectors(axis, aim);
    accent.color.set(styles[style].accent).multiplyScalar(1.4 + glow);
    silver.emissive.set(styles[style].edge).multiplyScalar(0.15 + glow * 0.46);
  }
  return { group, sample };
}
