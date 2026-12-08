import * as T from "three";
import type { UnitySceneManifest, UnityNode } from "./types";
import { readUnityMesh } from "./mesh";

export interface UnityClipBinding {
  clip: {
    id: string;
    name: string;
    source: string;
    file: string;
    duration: number;
    loop: boolean;
    frames: number;
    tracks: number;
  };
  nodes: number[];
}
export interface UnityAnimator {
  enabled: boolean;
  controller: string;
  defaultClip: string;
  speed: number;
  clips: UnityClipBinding[];
}
export interface UnitySkin {
  id: string;
  source: string;
  file: string;
}
type Read = (file: string) => Promise<ArrayBuffer>;

function readClip(
  binary: ArrayBuffer,
  definition: UnityClipBinding,
  nodes: T.Object3D[],
  replayOneShots: boolean,
) {
  const view = new DataView(binary);
  if (view.getUint32(0) !== 0x55334131) throw Error("Invalid Unity animation");
  const frames = view.getUint32(4, true),
    duration = view.getFloat32(8, true),
    count = view.getUint32(12, true);
  let off = 16;
  const tracks: {
    node: T.Object3D;
    mask: number;
    dim: number;
    values: Float32Array;
  }[] = [];
  for (let t = 0; t < count; t++) {
    const node = nodes[definition.nodes[view.getUint32(off, true)]],
      mask = view.getUint32(off + 4, true);
    off += 8;
    const dim = (mask & 1 ? 3 : 0) + (mask & 2 ? 4 : 0) + (mask & 4 ? 3 : 0);
    const values = new Float32Array(binary, off, frames * dim);
    off += values.byteLength;
    if (node) tracks.push({ node, mask, dim, values });
  }
  const qa = new T.Quaternion(),
    qb = new T.Quaternion();
  return (time: number) => {
    const position =
      duration > 0
        ? ((definition.clip.loop
            ? T.MathUtils.euclideanModulo(time, duration)
            : T.MathUtils.clamp(replayOneShots ? time % (duration + 0.7) : time, 0, duration)) /
            duration) *
          (frames - 1)
        : 0;
    const frame = Math.floor(position),
      next = Math.min(frame + 1, frames - 1),
      mix = position - frame;
    for (const { node, mask, dim, values } of tracks) {
      let a = dim * frame,
        b = dim * next;
      if (mask & 1) {
        node.position.set(
          T.MathUtils.lerp(values[a], values[b], mix),
          T.MathUtils.lerp(values[a + 1], values[b + 1], mix),
          T.MathUtils.lerp(values[a + 2], values[b + 2], mix),
        );
        a += 3;
        b += 3;
      }
      if (mask & 2) {
        qa.fromArray(values, a);
        qb.fromArray(values, b);
        node.quaternion.slerpQuaternions(qa, qb, mix);
        a += 4;
        b += 4;
      }
      if (mask & 4)
        node.scale.set(
          T.MathUtils.lerp(values[a], values[b], mix),
          T.MathUtils.lerp(values[a + 1], values[b + 1], mix),
          T.MathUtils.lerp(values[a + 2], values[b + 2], mix),
        );
    }
  };
}

function deformSkin(
  binary: ArrayBuffer,
  source: T.BufferGeometry,
  dest: T.BufferGeometry,
  owner: T.Object3D,
  bones: (T.Object3D | undefined)[],
) {
  const view = new DataView(binary);
  if (view.getUint32(0) !== 0x55335331) throw Error("Invalid Unity skin");
  const count = view.getUint32(4, true),
    boneCount = view.getUint32(8, true);
  const joints = new Uint16Array(binary, 12, count * 4);
  let offset = 12 + joints.byteLength;
  const weights = new Float32Array(binary, offset, count * 4);
  offset += weights.byteLength;
  const inverse: T.Matrix4[] = [];
  for (let i = 0; i < boneCount; i++)
    inverse.push(
      new T.Matrix4().fromArray(new Float32Array(binary, offset + i * 64, 16)),
    );
  const matrices = new Float32Array(boneCount * 16),
    rootInverse = new T.Matrix4(),
    m = new T.Matrix4(),
    blended = new Float32Array(12);
  const channels = ["position", "normal", "tangent"]
    .filter((key) => source.hasAttribute(key))
    .map((key) => ({
      key,
      src: source.getAttribute(key),
      dst: dest.getAttribute(key) as T.BufferAttribute,
    }));
  for (const { dst } of channels) dst.setUsage(T.DynamicDrawUsage);
  return () => {
    rootInverse.copy(owner.matrixWorld).invert();
    for (let b = 0; b < boneCount; b++) {
      const bone = bones[b];
      if (!bone) m.identity();
      else
        m.multiplyMatrices(rootInverse, bone.matrixWorld).multiply(inverse[b]);
      m.toArray(matrices, b * 16);
    }
    for (let j = 0; j < count; j++) {
      blended.fill(0);
      for (let k = 0; k < 4; k++) {
        const weight = weights[j * 4 + k];
        if (!weight) continue;
        const mat = joints[j * 4 + k] * 16;
        for (let col = 0; col < 4; col++)
          for (let row = 0; row < 3; row++)
            blended[col * 3 + row] += matrices[mat + col * 4 + row] * weight;
      }
      for (const { key, src, dst } of channels) {
        const x = src.getX(j),
          y = src.getY(j),
          z = src.getZ(j),
          point = key === "position";
        dst.setXYZ(
          j,
          blended[0] * x +
            blended[3] * y +
            blended[6] * z +
            (point ? blended[9] : 0),
          blended[1] * x +
            blended[4] * y +
            blended[7] * z +
            (point ? blended[10] : 0),
          blended[2] * x +
            blended[5] * y +
            blended[8] * z +
            (point ? blended[11] : 0),
        );
      }
    }
    for (const { dst } of channels) dst.needsUpdate = true;
  };
}

export async function bindUnityAnimations(
  manifest: UnitySceneManifest,
  nodes: T.Object3D[],
  scene: T.Scene,
  read: Read,
  warnings: string[],
  replayOneShots = false,
) {
  const tracks: ((time: number) => void)[] = [],
    deformers: (() => void)[] = [],
    dynamic: T.BufferGeometry[] = [];
  const activeBones = new Set<number>(),
    cache = new Map<string, Promise<ArrayBuffer>>();
  const data = (file: string) => {
    let hit = cache.get(file);
    if (!hit) {
      hit = read(file);
      cache.set(file, hit);
    }
    return hit;
  };
  for (const n of manifest.nodes) {
    let parent = n.parent;
    let hierarchyActive = n.active;
    while (hierarchyActive && parent >= 0) {
      hierarchyActive = manifest.nodes[parent].active;
      parent = manifest.nodes[parent].parent;
    }
    const animator = n.animation;
    if (!hierarchyActive || !animator?.enabled || !animator.defaultClip)
      continue;
    const active = animator.clips.find(
      (b) =>
        b.clip.name === animator.defaultClip && b.clip.file && b.clip.tracks,
    );
    if (!active) continue;
    try {
      const sample = readClip(await data(active.clip.file), active, nodes, replayOneShots);
      tracks.push((time) => sample(time * animator.speed));
      for (const bone of active.nodes) activeBones.add(bone);
    } catch (error) {
      warnings.push("Animation " + animator.defaultClip + ": " + error);
    }
  }
  const sourceMeshes = new Map<string, T.BufferGeometry>();
  for (let i = 0; i < nodes.length; i++) {
    const n: UnityNode = manifest.nodes[i],
      skin = n.skin;
    if (!skin || !n.bones?.some((b) => activeBones.has(b))) continue;
    const mesh = nodes[i].children.find(
      (o): o is T.Mesh => o instanceof T.Mesh,
    );
    if (!mesh) continue;
    try {
      let original = sourceMeshes.get(skin.id);
      if (!original) {
        original = readUnityMesh(await data("meshes/" + skin.id + ".bin"));
        sourceMeshes.set(skin.id, original);
        dynamic.push(original);
      }
      const target = original.clone();
      dynamic.push(target);
      const deform = deformSkin(
        await data(skin.file),
        original,
        target,
        nodes[i],
        n.bones.map((j) => nodes[j]),
      );
      mesh.geometry = target;
      mesh.frustumCulled = false;
      deformers.push(deform);
    } catch (error) {
      warnings.push("Skin " + n.path + ": " + error);
    }
  }
  let previous = NaN;
  return {
    count: tracks.length,
    update(time: number) {
      if (!tracks.length) return;
      const frame = Math.floor(time * 30);
      if (frame === previous) return;
      previous = frame;
      for (const sample of tracks) sample(time);
      scene.updateMatrixWorld(true);
      for (const deform of deformers) deform();
    },
    dispose() {
      for (const geometry of dynamic) geometry.dispose();
    },
  };
}
