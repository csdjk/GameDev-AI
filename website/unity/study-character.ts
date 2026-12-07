import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { UnityMaterial } from "../unity-assets/types";

// Original training mannequin, fitted to the joint transforms already in each public scene.
const palette = [
  [124, 83, 62], [122, 141, 148], [177, 186, 181], [46, 56, 61],
  [57, 71, 77], [118, 86, 68], [47, 54, 59], [35, 47, 52],
];
export function characterAtlas() {
  const width = 64, band = 32, height = palette.length * band;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / band), v = (y % band) / band;
    for (let x = 0; x < width; x++) {
      const seam = row === 1 || row === 2 ? (v > .18 && v < .24) || (v > .73 && v < .78) : false;
      const weave = row === 1 ? .035 * Math.cos(x * Math.PI) * Math.cos(y * Math.PI) : 0;
      const light = seam ? .59 : .95 + weave + .035 * Math.cos(x * Math.PI * 2 / width);
      const i = (y * width + x) * 4;
      const rgb = palette[row];
      for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(rgb[c] * light);
      pixels[i + 3] = 255;
    }
  }
  const texture = new T.DataTexture(pixels, width, height);
  texture.name = "Training mannequin albedo";
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipMapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function bindCharacterAtlas(material: T.Material, maps: Map<string, T.Texture>, raw: T.Texture, color: T.Texture) {
  const descriptor = material.userData.unity as UnityMaterial | undefined;
  const diffuse = descriptor?.textures.find(slot => slot.name === "_MainTex");
  if (!diffuse?.id || maps.has(diffuse.id)) return;
  if (material instanceof T.ShaderMaterial && material.uniforms._MainTex) {
    material.uniforms._MainTex.value = raw;
    const size = material.uniforms._MainTex_TexelSize;
    const { width, height } = raw.image as { width: number; height: number };
    if (size) size.value = new Float32Array([1 / width, 1 / height, width, height]);
  } else if (material instanceof T.MeshStandardMaterial) {
    material.map = color;
    material.needsUpdate = true;
  }
}

// A simple display blade follows the exported attachment transform just like the
// posed body follows its joints. The negative X axis runs from the hand to the tip.
function bladeMesh(node: T.Object3D, bone: T.Object3D, material: T.Material) {
  const handle = new T.CylinderGeometry(.022, .022, .24, 10);
  handle.rotateZ(Math.PI / 2);
  handle.translate(.09, 0, 0);
  const guard = new T.BoxGeometry(.038, .115, .047);
  guard.translate(-.035, 0, 0);
  const blade = new T.CylinderGeometry(1, 1, 1, 4, 24);
  blade.rotateZ(Math.PI / 2);
  const position = blade.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const along = .5 - position.getX(i);
    const taper = Math.min(1, (1 - along) * 5);
    position.setXYZ(i, -.05 - .95 * along,
      .036 * position.getY(i) * taper - .015 * along * along,
      .015 * position.getZ(i) * taper);
  }
  blade.computeVertexNormals();
  const geometry = mergeGeometries([handle, guard, blade])!;
  handle.dispose(); guard.dispose(); blade.dispose();
  node.updateWorldMatrix(true, false);
  bone.updateWorldMatrix(true, false);
  geometry.applyMatrix4(node.matrixWorld.clone().invert().multiply(bone.matrixWorld));
  return new T.Mesh(geometry, material);
}

export function studyCharacterMesh(node: T.Object3D, materials: T.Material[]) {
  const rig = node.parent;
  if (!rig) return;
  const blade = /^OBJ_Sword_(\d+)$/.exec(node.name);
  if (blade) {
    const joint = rig.getObjectByName("Bone_Sword_" + blade[1]);
    if (joint) return bladeMesh(node, joint, materials[0]);
    return;
  }
  const bones = new Map<string, T.Vector3>();
  rig.traverse(bone => {
    if (/^Bip00[12] /.test(bone.name)) bones.set(bone.name.slice(7), bone.getWorldPosition(new T.Vector3()));
  });
  const names = ["Pelvis", "Spine1", "Neck", "Head", ...["L ", "R "].flatMap(side =>
    ["UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"].map(name => side + name))];
  if (!names.every(name => bones.has(name))) return;
  const joint = (name: string) => bones.get(name)!;
  const head = joint("Head"), pelvis = joint("Pelvis");
  const scale = head.distanceTo(pelvis) / .78;
  const up = head.clone().sub(pelvis).normalize();
  const right = joint("R UpperArm").clone().sub(joint("L UpperArm")).normalize();
  const forward = new T.Vector3().crossVectors(up, right).normalize();
  const axis = (origin: T.Vector3, x: number, y: number, z: number) =>
    origin.clone().addScaledVector(right, x * scale).addScaledVector(up, y * scale).addScaledVector(forward, z * scale);
  const parts: T.BufferGeometry[] = [], slots: number[] = [];
  const surface = (geo: T.BufferGeometry, center: T.Vector3, vertical: T.Vector3, width: number, height: number, depth: number, row: number, slot = 0) => {
    const y = vertical.clone().normalize();
    const z = forward.clone().addScaledVector(y, -forward.dot(y));
    if (z.lengthSq() < 1e-4) z.copy(up).addScaledVector(y, -up.dot(y));
    z.normalize();
    const x = new T.Vector3().crossVectors(y, z).normalize();
    geo.scale(width, height, depth);
    geo.applyMatrix4(new T.Matrix4().makeBasis(x, y, z).setPosition(center));
    const uv = geo.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, (row + .03 + .94 * uv.getY(i)) / palette.length);
    parts.push(geo);
    slots.push(slot);
  };
  const oval = (center: T.Vector3, x: number, y: number, z: number, row: number, slot = 0) =>
    surface(new T.SphereGeometry(1, 24, 16), center, up, x * scale, y * scale, z * scale, row, slot);
  const segment = (a: T.Vector3, b: T.Vector3, radius: number, depth: number, row: number, top = 1) => {
    const height = a.distanceTo(b);
    const profile = [[0,-.52],[.65,-.49],[.91,-.40],[1,-.18],[1,.14],[top,.37],[.71*top,.48],[0,.52]];
    const rings = profile.map(([r,h]) => new T.Vector2(r,h));
    const sampled: T.Vector2[] = [rings[0]];
    // Long limb segments also serve as point clouds. Sample along their length
    // so the point shader shows a continuous silhouette between the joints.
    for (let i = 1; i < rings.length; i++) {
      const last = rings[i - 1], next = rings[i];
      const steps = node.name === "OBJ_BODY" ? Math.max(1, Math.ceil((next.y - last.y) * height / (.024 * scale))) : 1;
      for (let step = 1; step <= steps; step++)
        sampled.push(last.clone().lerp(next, step / steps));
    }
    const geo = new T.LatheGeometry(sampled, 24);
    surface(geo, a.clone().lerp(b,.5), b.clone().sub(a), radius*scale,height,depth*scale,row);
  };
  const face = Math.max(0, materials.findIndex(material => /face/i.test(material.name)));
  const eye = Math.max(0, materials.findIndex(material => /eye/i.test(material.name)));
  if (node.name.endsWith("_Face")) {
    const center = axis(head,0,.077,.011);
    oval(center,.1,.124,.097,5,face);
    oval(axis(center,0,-.012,.088),.021,.032,.027,5,face);
    for (const x of [-.042,.042])
      oval(axis(center,x,.021,.086),.02,.009,.009,7,eye);
  } else if (node.name.endsWith("_Hair")) {
    oval(axis(head,0,.157,-.009),.109,.082,.102,6);
    oval(axis(head,0,.116,-.065),.086,.076,.062,6);
  } else {
    if (node.name === "OBJ_BODY") {
      const crown = bones.get("HeadNub") ?? axis(head,0,.21,0);
      oval(head.clone().lerp(crown,.45),.111,.14,.108,5);
    }
    oval(axis(pelvis,0,.003,0),.166,.138,.122,1);
    segment(axis(pelvis,0,.05,0),axis(joint("Spine1"),0,.11,0),.176,.112,0,1.11);
    segment(axis(joint("Spine1"),0,.007,0),axis(joint("Neck"),0,-.045,0),.218,.131,0,.89);
    segment(axis(joint("Neck"),0,-.11,0),axis(head,0,.032,0),.082,.078,0);
    oval(axis(pelvis,0,.089,0),.17,.039,.125,3);
    for (const side of ["L ", "R "]) {
      const bone = (name: string) => joint(side + name);
      const shoulder=bone("UpperArm"), elbow=bone("Forearm"), hand=bone("Hand");
      const hip=bone("Thigh"), knee=bone("Calf"), ankle=bone("Foot"), toes=bone("Toe0");
      oval(shoulder,.111,.119,.11,0);
      segment(shoulder,elbow,.087,.082,0,.86);
      oval(elbow,.073,.073,.074,3);
      segment(elbow,hand,.084,.081,2,.76);
      oval(hand,.077,.075,.075,4);
      segment(hip,knee,.141,.14,1,.83);
      oval(knee,.112,.105,.111,2);
      segment(knee,ankle,.113,.114,2,.75);
      oval(ankle,.08,.09,.087,3);
      segment(axis(ankle,0,-.044,-.037),toes,.094,.084,4);
    }
  }
  const merged = mergeGeometries(parts, true)!;
  parts.forEach(p => p.dispose());
  merged.groups.forEach((g,i) => g.materialIndex = slots[i]);
  merged.applyMatrix4(node.matrixWorld.clone().invert());
  merged.computeTangents();
  if (materials.length === 1) merged.clearGroups();
  return new T.Mesh(merged, materials.length === 1 ? materials[0] : materials);
}
