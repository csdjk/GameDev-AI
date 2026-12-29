import { attachQuinnOutline, bindQuinnMaterial, quinnMaterial } from "../../skills/instanced-grass/src/quinn-npr";
import * as T from "three";
import { createPreviewModel } from "../catalog/preview-model";
import { quinnStudySurface } from "./quinn-surface";
import { usesMaterialPreview } from "./material-preview-policy";
import type { UnityNode } from "../unity-assets/types";
import type { SceneResources } from "./viewer";
import type { Item } from "./index-types";

// The original scene's transforms, cameras and material passes remain useful.
// Its humanoid mesh is only an input surface; use the same redistributable
// Quinn source as the interactive material preview, never an invented mannequin.
const legacyHumanoid = /\/(?:Jan\/|WhiteModel\/Role\/|RobotKyle\/|OverHit\/Anemone\/|FortniteOmega\/|YuanShen\/)/i;
export function isCharacterInput(node: Pick<UnityNode, "meshSource" | "skeleton">) {
  return !!node.meshSource && legacyHumanoid.test(node.meshSource) && node.skeleton != null;
}

const point = (object: T.Object3D) => object.getWorldPosition(new T.Vector3());

function actorTransform(data: SceneResources, index: number, geometry: T.BufferGeometry) {
  const node = data.manifest.nodes[index], group = data.nodes[index];
  const parent = group.parent ?? group;
  const origin = point(parent);
  const bones = (node.bones ?? []).map(i => data.nodes[i]).filter(Boolean);
  const box = new T.Box3();
  for (const bone of bones) box.expandByPoint(point(bone));
  const size = box.getSize(new T.Vector3());
  const height = Number.isFinite(size.y) && size.y > .001 ? size.y * 1.09 : 1.8;
  const floor = !box.isEmpty() && Math.abs(origin.y - box.min.y) > height * .2
    ? box.min.y - height * .025 : origin.y;
  const find = (pattern: RegExp) => bones.find(bone => pattern.test(bone.name));
  const left = find(/^(?:Bip00[12] L UpperArm|upperarm_l|Left arm|Left_Upper_Arm_Joint_01)$/i);
  const right = find(/^(?:Bip00[12] R UpperArm|upperarm_r|Right arm|Right_Upper_Arm_Joint_01)$/i);
  const across = left && right ? point(right).sub(point(left)) :
    new T.Vector3(1, 0, 0).applyQuaternion(parent.getWorldQuaternion(new T.Quaternion()));
  across.y = 0;
  if (across.lengthSq() < 1e-8) across.set(1, 0, 0);
  across.normalize();
  const yaw = Math.atan2(-across.z, across.x);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!, center = bounds.getCenter(new T.Vector3());
  const extent = bounds.max.y - bounds.min.y;
  const scale = height / Math.max(extent, .001);
  // Anchor the feet, not the old mesh's imported FBX scale or pivot.
  const world = new T.Matrix4().compose(new T.Vector3(origin.x, floor, origin.z),
    new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0), yaw),
    new T.Vector3().setScalar(scale));
  world.multiply(new T.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));
  return group.matrixWorld.clone().invert().multiply(world);
}

// Quinn has a helmet, not the anatomy or UV atlas of an anime character.
// Keep the actual toon face and body shading on nonoverlapping parts of its
// surface. This preserves both material inputs without applying two opaque
// full-body passes to the same pixels.
function splitHelmet(geometry: T.BufferGeometry) {
  const p = geometry.getAttribute("position"), index = geometry.index;
  if (!index) return false;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const threshold = box.min.y + (box.max.y - box.min.y) * .84;
  const body: number[] = [], head: number[] = [];
  for (let i=0; i<index.count; i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
    const target = (p.getY(a)+p.getY(b)+p.getY(c))/3 >= threshold ? head : body;
    target.push(a,b,c);
  }
  if (!body.length || !head.length) return false;
  geometry.setIndex([...body,...head]); geometry.clearGroups();
  geometry.addGroup(0,body.length,0); geometry.addGroup(body.length,head.length,1);
  return true;
}

export async function installSceneCharacters(data: SceneResources, item: Item) {
  const groups = new Map<string, number[]>();
  const handled = new Set<number>();
  data.scene.updateMatrixWorld(true);
  data.manifest.nodes.forEach((node, i) => {
    if (!isCharacterInput(node)) return;
    handled.add(i);
    if (!node.active || !node.enabled) return;
    // FBX face, hair and accessories may carry different bone subsets, but share one actor root.
    const key = node.meshSource + ":" + node.parent;
    const group = groups.get(key) ?? []; group.push(i); groups.set(key, group);
  });
  if (!groups.size) return { handled, count: 0, dispose() {} };
  const controller = await createPreviewModel({ model: "quinn" });
  const geometry = controller.geometry;
  const created: T.Mesh[] = [], owned = new Set<T.Material>();
  const old: [T.Object3D, boolean][] = [];
  let neutralMap: T.DataTexture | undefined;
  const mapped = new Set<T.Material>();
  try {
    for (const i of handled) {
      const group = data.nodes[i];
      for (const child of group.children) if (child instanceof T.Mesh) {
        old.push([child,child.visible]); child.visible = false;
      }
    }
    // The LOD authoring scene stores different old actors at the same origin.
    // A shared input should not render three overlapping bodies.
    const selected = item.name === "lod" ? [...groups.values()].slice(0,1) : [...groups.values()];
    for (const ids of selected) {
      const body = ids.find(i => /^(?:Jan_000_Body|OBJ_BODY|Body)$/i.test(data.manifest.nodes[i].name)) ??
        ids.find(i => !/sword|hair|face/i.test(data.manifest.nodes[i].name)) ?? ids[0];
      const node = data.manifest.nodes[body], group = data.nodes[body];
      const materials = ids.flatMap(i => data.manifest.nodes[i].materials.map(id => data.materials.get(id)))
        .filter((m): m is T.Material => !!m);
      let material = item.kind === "shader" ? materials.find(m => m.userData.unity?.shaderPath === item.path) : undefined;
      material ??= node.materials.map(id=>data.materials.get(id)).find(m=>m instanceof T.ShaderMaterial);
      material ??= materials[0];
      if (!material) continue;
      // Replace unavailable source-character albedo with a neutral Quinn
      // surface. Preserve the original shader and its actual effect controls.
      if (material instanceof T.ShaderMaterial && /\/Jan\//i.test(node.meshSource) && !mapped.has(material)) {
        const slot = material.userData.unity?.textures?.find((t: {name: string}) => t.name === "_MainTex");
        if (slot?.id && !data.textures.has(slot.id) && material.uniforms._MainTex) {
          neutralMap ??= new T.DataTexture(new Uint8Array([122,130,140,255]), 1, 1);
          neutralMap.name = "Quinn neutral albedo";
          neutralMap.needsUpdate = true;
          material.uniforms._MainTex.value = neutralMap;
          const size = material.uniforms._MainTex_TexelSize;
          if (size) size.value = new Float32Array([1,1,1,1]);
          mapped.add(material);
        }
      }
      // Bind after establishing the default texture so that restoring the
      // inspector's original input also restores the Quinn surface.
      if (item.name === "Dissolve" && !usesMaterialPreview(item) && controller.quinnMaps &&
          material instanceof T.ShaderMaterial && !material.uniforms.quinnTextured)
        quinnStudySurface([material], controller.quinnMaps);
      const surface = geometry.clone();
      surface.clearGroups();
      let selectedMaterials: T.Material | T.Material[] = material;
      if (item.name === "ToonOutline") {
        const toonBody = [...data.materials.values()].find(m=>m.userData.unity?.shaderPath?.endsWith("/ToonBody.shader"));
        const toonFace = materials.find(m=>m.userData.unity?.shaderPath?.endsWith("/ToonFace.shader"));
        if (toonBody && toonFace && splitHelmet(surface)) selectedMaterials = [toonBody,toonFace];
        else if (toonBody) selectedMaterials = toonBody;
      } else if (material instanceof T.MeshStandardMaterial && !(material instanceof T.ShaderMaterial)) {
        // Do not apply an unrelated character's texture atlas to Quinn UVs.
        const armor = quinnMaterial();
        bindQuinnMaterial(armor, controller.quinnMaps);
        armor.name = material.name;
        armor.userData = {...material.userData};
        armor.side = material.side;
        selectedMaterials = armor; owned.add(armor);
      }
      surface.applyMatrix4(actorTransform(data,body,surface));
      surface.computeBoundingBox(); surface.computeBoundingSphere();
      const mesh = new T.Mesh(surface,selectedMaterials);
      mesh.name = node.name;
      mesh.userData.unity = node;
      mesh.userData.galleryCharacter = "Quinn";
      mesh.layers.set(node.layer);
      mesh.castShadow = ids.some(i=>data.manifest.nodes[i].castShadow);
      mesh.receiveShadow = ids.some(i=>data.manifest.nodes[i].receiveShadow);
      if (selectedMaterials instanceof T.MeshStandardMaterial && owned.has(selectedMaterials))
        owned.add(attachQuinnOutline(mesh).material);
      group.add(mesh); created.push(mesh);
    }
  } catch (error) {
    for (const mesh of created) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    for (const material of owned) material.dispose();
    neutralMap?.dispose();
    old.forEach(([object,visible])=>object.visible=visible);
    throw error;
  } finally { controller.dispose(); }
  data.scene.userData.gallerySceneCharacters = created.length;
  return {
    handled, count: created.length,
    dispose() {
      for (const mesh of created) { mesh.removeFromParent(); mesh.geometry.dispose(); }
      for (const material of owned) material.dispose();
      neutralMap?.dispose();
      old.forEach(([object,visible])=>object.visible=visible);
      delete data.scene.userData.gallerySceneCharacters;
    }
  };
}
