import * as T from "three";
import type { bindSwordRig } from "../../instanced-grass/src/sword-rig";

// The wider scabbard rests across the heel of the left palm. Offsets from
// Quinn's hilt grip are in local radians, from the metacarpal to the tip.
const fit = [
  ["index", 0.5, -0.19, 0.02, 0.08, 0.01],
  ["middle", 0.55, -0.13, -0.13, 0.43, 0.11],
  ["ring", 0.59, 0.16, 0.11, 0.32, 0.09],
  ["pinky", 0.51, 0.19, 0.33, 0.42, -0.03],
] as const;

export function bindGrip(rig: ReturnType<typeof bindSwordRig>) {
  const finger = (name: string) => rig.leftHand.getObjectByName(name + "_l")!;
  for (const { b, q } of rig.fingers) {
    b.quaternion.copy(q);
    finger(b.name.slice(0, -2)).quaternion.copy(q);
  }
  for (const [name, open, spread, proximal, middle, tip] of fit) {
    finger(name + "_metacarpal")
      .rotateZ(open)
      .rotateY(spread);
    finger(name + "_01").rotateZ(proximal);
    finger(name + "_02").rotateZ(middle);
    finger(name + "_03").rotateZ(tip);
  }
  // The last two fingers close first. Keep the web of the thumb and the
  // middle knuckle against the hilt as the loose fingers take the load.
  const squeeze = rig.fingers.flatMap(({ b, q }) => {
    const part = /^(index|middle|ring|pinky)_0([123])_r$/.exec(b.name);
    if (!part) return [];
    const finger = ["pinky", "ring", "middle", "index"].indexOf(part[1]);
    return [{ b, q, lead: finger * 1.35, slack: [0.08, 0.14, 0.1][Number(part[2]) - 1] }];
  });
  // Roll the pad onto the guard just before it moves. As the blade draws,
  // clear the mouth again without releasing the four supporting fingers.
  const thumb = [
    [1.01, 1.34, -0.61, 1.07, 0.91, -0.68],
    [-0.86, 0.38, 0.22, -0.86, 0.4, 0.12],
    [-0.32, -0.26, 0, 0.08, 0.06, 0],
  ].map(([z, y, x, pz, py, px], i) => {
    const bone = finger("thumb_0" + (i + 1));
    const turn = (z: number, y: number, x: number) =>
      bone.quaternion.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(x, y, z, "ZYX")));
    return { bone, relaxed: turn(z, y, x), pushed: turn(pz, py, px) };
  });
  return (f: number) => {
    for (const { b, q, lead, slack } of squeeze) {
      const close = T.MathUtils.smoothstep(f, 6 + lead, 14 + lead);
      const release = T.MathUtils.smoothstep(f, 155 - lead, 164 - lead);
      const relax = T.MathUtils.smoothstep(f, 52, 73) * (1 - T.MathUtils.smoothstep(f, 83, 96));
      b.quaternion.copy(q);
      b.rotateZ(slack * (1 - close + release + 0.35 * relax));
    }
    const press = T.MathUtils.smoothstep(f, 15, 21) * (1 - T.MathUtils.smoothstep(f, 22, 29));
    for (const { bone, relaxed, pushed } of thumb) bone.quaternion.slerpQuaternions(relaxed, pushed, press);
  };
}
