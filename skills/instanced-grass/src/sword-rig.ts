import * as T from "three";

type Bone = (name: string) => T.Object3D;

function quinnGrip(bone: Bone) {
  const socket = new T.Object3D();
  socket.position.set(0.07533, -0.03212, -0.00019);
  socket.quaternion.setFromEuler(new T.Euler(-Math.PI / 2, -0.27, 0, "YXZ"));
  // Quinn LOD2: joint curls and metacarpal-side offsets fitted against
  // the skinned finger surfaces (proximal, middle, distal, roll, splay).
  const fit = [
    [0.898, 1.34, 0.952, 0, -0.009],
    [1.147, 1.297, 0.917, 0.103, 0.011],
    [1.079, 1.474, 0.847, -0.012, -0.009],
    [1.095, 1.182, 0.463, -0.35, -0.378],
    [-0.063, 0.42, 0.701, 0.057, 0.193],
  ];
  const fingers = ["index", "middle", "ring", "pinky", "thumb"].flatMap((name, i) =>
    [0, 1, 2].map((j) => {
      const b = bone(name + "_0" + (j + 1) + "_r");
      const q = i === 4 && !j ? new T.Quaternion(-0.581, 0.323, 0.057, 0.745).normalize() : new T.Quaternion();
      q.multiply(new T.Quaternion().setFromEuler(new T.Euler(j ? 0 : fit[i][3], j ? 0 : fit[i][4], -fit[i][j], "ZXY")));
      return { b, q };
    }),
  );
  return { socket, fingers };
}

function yaeGrip(bone: Bone) {
  // The FBX has +X along the fingers like Quinn, but +Y into the palm
  // and +Z toward the thumb. Flip the socket roll, not the motion track.
  const socket = new T.Object3D();
  socket.position.set(0.06736, 0.0324, 0);
  socket.quaternion.setFromEuler(new T.Euler(Math.PI / 2, 0.32, 0, "YXZ"));
  // Fit the skinned fingertips to the braid. Finger0 is the opposed thumb.
  const curls = [
    [1.137, 0.723, 0.761],
    [0.837, 0.946, 0.769],
    [1.11, 0.948, 0.722],
    [1.199, 1.009, 0.885],
    [1.124, 0.895, 0.694],
  ];
  const fingers = curls.flatMap((chain, i) =>
    chain.map((angle, j) => {
      const b = bone("R_Finger" + i + (j || ""));
      const thumb = i === 0 && j === 0;
      const q = new T.Quaternion().setFromEuler(new T.Euler(thumb ? -1.516 : 0, thumb ? -0.219 : 0, angle, "ZYX"));
      return { b, q };
    }),
  );
  return { socket, fingers };
}

// Resolve the entire skeleton before the picker releases the previous avatar.
// The shared motion solver works in character space, independent of bind axes.
export function bindSwordRig(actor: T.Object3D, kind: "quinn" | "yae") {
  const yae = kind === "yae";
  function bone(name: string) {
    const joint = actor.getObjectByName(yae ? "Bip001_" + name : name);
    if (!joint) throw Error("Missing " + kind + " joint: " + name);
    return joint;
  }
  return {
    // Aim the free hand by its middle knuckle, independent of the FBX wrist axes.
    yaeGesture: yae ? { knuckle: bone("L_Finger2"), fingers: [1, 2, 3, 4].map(i => bone("L_Finger" + i)) } : undefined,
    pelvis: bone(yae ? "Pelvis" : "pelvis"),
    lumbar: bone(yae ? "Spine" : "spine_01"),
    spine: bone(yae ? "Spine1" : "spine_03"),
    chest: bone(yae ? "Spine2" : "spine_04"),
    neck: bone(yae ? "Neck" : "neck_01"),
    shoulder: bone(yae ? "R_Clavicle" : "clavicle_r"),
    arm: bone(yae ? "R_UpperArm" : "upperarm_r"),
    elbow: bone(yae ? "R_Forearm" : "lowerarm_r"),
    hand: bone(yae ? "R_Hand" : "hand_r"),
    left: bone(yae ? "L_UpperArm" : "upperarm_l"),
    forearm: bone(yae ? "L_Forearm" : "lowerarm_l"),
    leftHand: bone(yae ? "L_Hand" : "hand_l"),
    legs: ["l", "r"].map((side) => ({
      thigh: bone(yae ? side.toUpperCase() + "_Thigh" : "thigh_" + side),
      calf: bone(yae ? side.toUpperCase() + "_Calf" : "calf_" + side),
      foot: bone(yae ? side.toUpperCase() + "_Foot" : "foot_" + side),
    })),
    ...(yae ? yaeGrip(bone) : quinnGrip(bone)),
  };
}
