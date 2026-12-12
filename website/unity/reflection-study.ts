import * as T from "three";
import type { UnityMaterial, UnityNode } from "../unity-assets/types";

// The local-reflection lessons share this probe from their original Unity scene.
const probeFile = "1da76ebad5e381b45b12e68a5c5c511e_8900000";
type StudyProbe = {
  source?: T.Texture;
  texture: T.Texture;
  objects: WeakMap<UnityNode, T.Object3D>;
};
const probes = new WeakMap<T.Material, StudyProbe>();

export async function prepareReflectionStudy(
  mat: T.RawShaderMaterial, descriptor: Partial<UnityMaterial>, textures: Map<string, T.Texture>,
) {
  const u = mat.uniforms;
  const custom = u._CustomReflectTex;
  const slot = descriptor.textures?.find(t => t.name === "_CustomReflectTex");
  const source = (slot && textures.get(slot.id)) || textures.get(probeFile);
  const texture = source?.clone() ?? await loadStudyProbe();
  texture.wrapS = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  probes.set(mat, { source, texture, objects: new WeakMap() });
  mat.addEventListener("dispose", () => texture.dispose());
  if (custom) {
    custom.value = texture;
    // The exported EXR already contains the decoded reflection. Unity's
    // multiplier must be one or every box projection is multiplied by zero.
    u._CustomReflectTex_HDR.value = new Float32Array([1, 1, 0, 0]);
  } else {
    u.unity_SpecCube0.value = texture;
    // Standalone samples have no probe GameObject. Use the captured 10-unit room.
    u.unity_SpecCube0_BoxMin.value = new Float32Array([-5, -5, -5, 1]);
    u.unity_SpecCube0_BoxMax.value = new Float32Array([5, 5, 5, 0]);
    u.unity_SpecCube0_ProbePosition.value = new Float32Array([0, 0, 0, 1]);
  }
}

async function loadStudyProbe() {
  const { EXRLoader } = await import("three/addons/loaders/EXRLoader.js");
  const map = await new EXRLoader().loadAsync(import.meta.env.BASE_URL + "unity-assets/textures/" + probeFile + ".exr");
  map.colorSpace = T.NoColorSpace;
  return map;
}

const position = new T.Vector3(), bounds = new T.Box3();
const center = new T.Vector3(), size = new T.Vector3();
export function applyStudyProbe(
  mat: T.RawShaderMaterial, scene: T.Scene, node: UnityNode, source: T.Texture,
) {
  const study = probes.get(mat), probe = node.reflectionProbe;
  if (!study || !probe || !mat.uniforms.unity_SpecCube0_ProbePosition) return source;
  let object = study.objects.get(node);
  if (!object) {
    scene.traverse(candidate => {
      if (!object && candidate.userData.unity === node) object = candidate;
    });
    if (object) study.objects.set(node, object);
  }
  if (object) {
    object.getWorldPosition(position);
    center.fromArray(probe.center);
    center.z *= -1;
    bounds.setFromCenterAndSize(center, size.fromArray(probe.size)).applyMatrix4(object.matrixWorld);
    const u = mat.uniforms;
    // Three mirrors the Z axis when importing Unity transforms.
    u.unity_SpecCube0_ProbePosition.value.set([position.x, position.y, -position.z, probe.boxProjection ? 1 : 0]);
    u.unity_SpecCube0_BoxMin.value.set([bounds.min.x, bounds.min.y, -bounds.max.z, 1]);
    u.unity_SpecCube0_BoxMax.value.set([bounds.max.x, bounds.max.y, -bounds.min.z, 0]);
  }
  return source === study.source ? study.texture : source;
}
