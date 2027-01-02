import * as T from "three";
import { chain, curves } from "../quinn-motion";
import { arcAt, radius } from "./arc";
import { handle, throat } from "./poses";

const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
const deg = Math.PI / 180;

// Fitted to the two radii on the Quinn hand meshes. Last two values rotate
// only the proximal joint. The left palm wraps the larger lacquered section.
const rightGrip = [
  [0.94984, 0.9324, 0.86479, 0.17331, 0.14958],
  [1.08141, 1.00157, 0.80058, 0.07173, -0.05971],
  [0.84495, 1.16476, 0.71781, -0.0616, -0.12467],
  [0.63595, 0.83294, 0.35667, -0.37376, -0.26061],
  [-0.09185, 0.4214, 0.70295, 0.12411, 0.39445],
];
const leftGrip = [
  [0.77016, 0.75364, 0.83521, 0.07545, 0.07992],
  [1.00218, 0.72188, 0.74718, 0.06518, -0.08005],
  [0.64747, 1.03264, 0.62584, -0.0726, -0.10729],
  [0.37141, 0.71447, 0.3059, -0.35553, -0.19073],
  [-0.13046, 0.43986, 0.70266, 0.18104, 0.49886],
];

export function fingertips(hand: T.Object3D, right: boolean, alternate?: number[][]) {
  const fit = right ? rightGrip : leftGrip;
  const joints = ["index", "middle", "ring", "pinky", "thumb"].flatMap((name, i) =>
    [0, 1, 2].map((j) => {
      const finger = hand.getObjectByName(name + "_0" + (j + 1) + (right ? "_r" : "_l"))!;
      const base = i === 4 && !j ? new T.Quaternion(-0.581, 0.323, 0.057, 0.745).normalize() : new T.Quaternion();
      const turn = (curl: number, spread: number, roll = fit[i][3]) =>
        base
          .clone()
          .multiply(new T.Quaternion().setFromEuler(new T.Euler(j ? 0 : roll, j ? 0 : spread, -curl, "ZXY")));
      const other = alternate?.[i];
      const angled = other && turn(other[j], other[4], other[3]);
      // Widen the thumb and curl the little finger on release so the
      // opening hand clears the diagonal handle.
      const loose = (row: number[]) => {
        if (other && !j && i === 4) return turn(-0.15, row[4] * 0.82, row[3]);
        if (other && !j && i === 3) return turn(0.36, row[4] * 0.6, row[3]);
        return turn(i === 4 ? -0.04 : 0.14, row[4] * 0.6, row[3]);
      };
      return {
        finger,
        angled,
        closed: turn(fit[i][j], fit[i][4]),
        open: loose(fit[i]),
        slantOpen: other && loose(other),
        i,
      };
    }),
  );
  const target = new T.Quaternion(),
    spread = new T.Quaternion();
  return (f?: number, closure = 1, blend = 0) => {
    for (const { finger, angled, closed, open, slantOpen, i } of joints) {
      const t =
        right && f !== undefined
          ? T.MathUtils.smoothstep(f, 18 + i * 0.6, 27 + i * 0.45) *
            (1 - T.MathUtils.smoothstep(f, 215 - i * 0.4, 223 - i * 0.4))
          : closure;
      finger.quaternion.slerpQuaternions(
        slantOpen ? spread.slerpQuaternions(open, slantOpen, blend) : open,
        angled ? target.slerpQuaternions(closed, angled, blend) : closed,
        t,
      );
    }
  };
}

// Palm rotation about the tangent, clavicle protraction, elbow pole.
const rightArm = curves([
  [0, 118, 2, -0.58, -1, -0.66],
  [12, 92, 14, -0.91, -1, -0.22],
  [25, 82, 24, -1, -1, 0.02],
  [46, 74, 24, -1, -1, 0.06],
  [57, 96, 25, -1, -0.1, 0.14],
  [61, 81, 25, -1, -0.54, 0.15],
  [63, 57, 27, -0.38, -1, 0.15],
  [65, 29, 26, -0.46, -0.96, 0.04],
  [67, -31, 24, -0.99, -0.43, -0.17],
  [69, -73, 19, -0.84, 0.12, -0.61],
  [73, -102, 12, -0.29, 0.7, -0.63],
  [80, -98, 8, -0.1, 0.69, -0.69],
  [98, -94, 5, 0, 0.64, -0.75],
  [126, -82, 12, -0.4, 0.41, -0.8],
  [139, -56, 19, -1, -0.14, -0.41],
  [143, -32, 22, -1, -0.2, -0.34],
  [147, 10, 25, -1, -0.33, -0.25],
  [153, 84, 28, -1, -0.2, -0.07],
  [162, 98, 28, -1, -0.09, -0.06],
  [182, 82, 26, -1, -0.48, 0.1],
  [198, 80, 23, -1, -1, 0.1],
  [216, 80, 23, -1, -1, 0.1],
  [227, 92, 14, -0.91, -1, -0.22],
  [240, 118, 2, -0.58, -1, -0.66],
]);
const leftArm = curves([
  [0, -29, -9, 0.24, -0.89, -1],
  [40, -36, -13, 0.42, -0.78, -1],
  [58, -29, -15, 1, -0.5, -1],
  [69, -28, -17, 1, -0.39, -1],
  [81, -44, -18, 1, -0.48, -0.94],
  [120, -33, -18, 1, -0.49, -0.93],
  [165, -16, -12, 0.91, -0.4, -1],
  [208, -36, -8, 0.32, -0.83, -1],
  [240, -29, -9, 0.24, -0.89, -1],
]);
const [reachX, reachY, reachZ] = curves([
  [0, -0.505, -0.171, -0.045],
  [7, -0.424, -0.067, 0.062],
  [14, -0.223, 0.096, 0.106],
  [18, -0.059, 0.058, 0.055],
  [22, 0, 0, 0],
  [217, 0, 0, 0],
  [224, -0.126, 0.089, 0.104],
  [230, -0.348, 0.038, 0.093],
  [240, -0.505, -0.171, -0.045],
]);

export function grasp(
  upper: T.Object3D,
  elbow: T.Object3D,
  hand: T.Object3D,
  prop: T.Object3D,
  right: boolean,
  held?: ReturnType<typeof curves>,
) {
  const ik = chain(upper, elbow, hand);
  const clavicle = upper.parent!,
    initial = clavicle.quaternion.clone();
  const sign = right ? 1 : -1;
  const center = right
    ? new T.Vector3(0.076837807, -0.041054292, 0.000227298)
    : new T.Vector3(-0.079685255, 0.048232476, -0.001015352);
  const grip = right ? new T.Vector3(-handle, 0, 0) : arcAt(throat, new T.Vector3());
  const tangent = X.clone().applyAxisAngle(Z, right ? 0 : throat / radius);
  const scale = hand.getWorldScale(new T.Vector3()).x;
  const curl = fingertips(hand, right);
  const [alpha, push, px, py, pz] = held ?? (right ? rightArm : leftArm);
  const at = new T.Vector3(),
    axis = new T.Vector3(),
    pole = new T.Vector3(),
    offset = new T.Vector3();
  const q = new T.Quaternion(),
    rot = new T.Quaternion(),
    matrix = new T.Matrix4();
  const u = new T.Vector3(),
    v = new T.Vector3(),
    w = new T.Vector3(),
    p = new T.Vector3();
  const twists = ["01", "02"].map((n, i) => {
    const node = elbow.getObjectByName("lowerarm_twist_" + n + (right ? "_r" : "_l"))!;
    return { node, neutral: node.quaternion.clone(), part: (2 - i) / 3 };
  });
  const bindRoll = 2 * Math.atan2(hand.quaternion.x, hand.quaternion.w);
  const a = Math.sin(0.27),
    b = Math.cos(0.27);
  const palm = new T.Object3D();
  palm.name = right ? "right-palm" : "left-palm";
  palm.position.copy(center);
  hand.add(palm);
  return (f: number) => {
    clavicle.quaternion.copy(initial);
    clavicle.getWorldQuaternion(q).premultiply(rot.setFromAxisAngle(Y, sign * push(f) * deg));
    clavicle.parent!.getWorldQuaternion(clavicle.quaternion).invert().multiply(q);

    // Quinn's thumb axis is (sin(.27),0,-cos(.27)) in the local wrist basis.
    axis.copy(tangent).applyQuaternion(prop.quaternion);
    p.copy(Y)
      .projectOnPlane(axis)
      .normalize()
      .applyAxisAngle(axis, alpha(f) * deg);
    u.copy(axis).multiplyScalar(a).addScaledVector(p, b);
    v.crossVectors(p, axis);
    w.copy(axis).multiplyScalar(-b).addScaledVector(p, a);
    q.setFromRotationMatrix(matrix.makeBasis(u, v, w));
    at.copy(grip).applyQuaternion(prop.quaternion).add(prop.position);
    if (right && !held) at.add(offset.set(reachX(f), reachY(f), reachZ(f)));
    at.sub(offset.copy(center).applyQuaternion(q).multiplyScalar(scale));
    ik.solve(at, pole.set(px(f), py(f), pz(f)));
    elbow.getWorldQuaternion(hand.quaternion).invert().multiply(q);
    const delta = 2 * Math.atan2(hand.quaternion.x, hand.quaternion.w) - bindRoll;
    const twist = Math.atan2(Math.sin(delta), Math.cos(delta));
    for (const { node, neutral, part } of twists) {
      node.quaternion.copy(neutral).multiply(rot.setFromAxisAngle(X, twist * part));
    }
    curl(held ? undefined : f);
  };
}
