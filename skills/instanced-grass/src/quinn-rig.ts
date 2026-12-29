import { attachQuinnOutline } from "./quinn-npr";
import { quinnArmor } from "./armor";
import { normalizeQuinnWalk } from "./quinn";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Sunlight } from "./wardrobe";
import { texture } from "./quinn-maps";
export { texture };

export function disposeRig(rig: T.Object3D, releaseSurfaces?: () => void) {
  const geometries = new Set<T.BufferGeometry>();
  rig.removeFromParent();
  const materials = new Set<T.MeshStandardMaterial>();
  const skeletons = new Set<T.Skeleton>();
  rig.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    geometries.add(node.geometry);
    if (node instanceof T.SkinnedMesh) skeletons.add(node.skeleton);
    for (const surface of [node.material].flat()) materials.add(surface);
  });
  for (const skeleton of skeletons) skeleton.dispose();
  for (const geometry of geometries) geometry.dispose();
  if (releaseSurfaces) releaseSurfaces();
  else for (const surface of materials) { surface.map?.dispose(); surface.dispose(); }
}

// Share the original two material slots and texture decoding with scenes
// that drive Quinn's skeleton with their own contact-aware gait.
export async function loadQuinnRig(url: string, light:Sunlight, maps?: string) {
  const {scene: actor, animations} = await new GLTFLoader().loadAsync(url);
  const mesh = actor.getObjectByName("SKM_Quinn_Simple_LOD2") as T.SkinnedMesh;
  // Quinn.glb concatenates the Unity submeshes without changing triangle
  // order. Restore the two source slots on this instance only.
  if (mesh?.geometry.index?.count !== 38994) throw Error("Unexpected Quinn LOD");
  mesh.frustumCulled = false;
  (mesh.material as T.Material).dispose();
  mesh.geometry.addGroup(0, 15777, 0);
  mesh.geometry.addGroup(15777, 23217, 1);
  const armor = await quinnArmor(maps,light,texture).catch(error=>{
    disposeRig(actor);
    throw error;
  });
  mesh.material = armor.materials;
  const outline = attachQuinnOutline(mesh);
  normalizeQuinnWalk(actor, animations);
  return { actor, animations, dispose: () => { outline.material.dispose(); disposeRig(actor,armor.dispose); } };
}
