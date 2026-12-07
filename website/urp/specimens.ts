import * as T from "three";
import layouts from "./specimen-layouts.json";
import crystal from "./assets/ice-crystal.json";
import type { UrpEntry } from "./catalog";

const geometry = {
  crystal: () => {
    const mesh = new T.BufferGeometry();
    mesh.setAttribute("position",new T.Float32BufferAttribute(crystal.position,3));
    mesh.setAttribute("normal",new T.Float32BufferAttribute(crystal.normal,3));
    mesh.setAttribute("uv",new T.Float32BufferAttribute(crystal.uv,2));
    // The imported FBX positions are in centimeters.
    return mesh.scale(.01,.01,.01);
  },
  box: () => new T.BoxGeometry(1, 1, 1),
  sphere: () => new T.SphereGeometry(.5, 48, 32),
  capsule: () => new T.CapsuleGeometry(.5, 1, 12, 48),
  cylinder: () => new T.CylinderGeometry(.5, .5, 2, 48),
};

// Matrices in specimen-layouts are world transforms from the pinned Unity scenes,
// converted once from Unity's left-handed space. Center the entire group as one unit.
export function nativeSubjects(host: T.Group, item: UrpEntry, effect?: T.Material) {
  let key = item.kernel + ":" + item.variant;
  if (item.kernel === "green") key = "green:1";
  if (item.kernel === "rim") key = "rim:0";
  if (item.kernel === "coords" && item.variant === 5) key = "coords:4";
  const rows = layouts[key as keyof typeof layouts];
  if (!rows) return undefined;
  const objects = new T.Group();
  const neutral = effect ?? new T.MeshStandardMaterial({ color: 0xc9c9c9, roughness: .54 });
  for (const [name, kind, ...matrix] of rows) {
    if (item.kernel === "rim" && item.variant === 1 && name !== "Cube (1)") continue;
    const mesh = new T.Mesh(geometry[kind as keyof typeof geometry](), neutral);
    mesh.name = String(name);
    mesh.applyMatrix4(new T.Matrix4().fromArray(matrix as number[]));
    mesh.castShadow = mesh.receiveShadow = true;
    objects.add(mesh);
  }
  const bounds = new T.Box3().setFromObject(objects);
  const size = bounds.getSize(new T.Vector3());
  const center = bounds.getCenter(new T.Vector3());
  const scale = Math.min(2.6 / Math.max(size.x, size.z), 1.6 / size.y);
  objects.scale.setScalar(scale);
  objects.position.set(-scale * center.x, -.59 - scale * bounds.min.y, -scale * center.z);
  host.add(objects);
  return objects.children[0];
}
