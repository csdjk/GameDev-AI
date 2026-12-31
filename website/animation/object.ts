import * as T from "three";
import type { Performance } from "./types";

export function previewSurface() {
  return new T.MeshStandardMaterial({ color: 0xd8e2ef, roughness: .46, metalness: .06 });
}

/** Only for unshared, owned objects. Rig and cached models supply their own cleanup. */
export function staticObject(root: T.Object3D, release?: () => void): Performance {
  return {
    root, duration: 0, sample() {},
    dispose() {
      root.removeFromParent();
      if (release) return release();
      const geometry = new Set<T.BufferGeometry>();
      const materials = new Set<T.Material>();
      const textures = new Set<T.Texture>();
      root.traverse(node => {
        if (!(node instanceof T.Mesh)) return;
        geometry.add(node.geometry);
        for (const m of [node.material].flat()) {
          materials.add(m);
          if (m.map) textures.add(m.map);
        }
      });
      for (const g of geometry) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

export function perform(
  subject: T.Object3D,
  duration: number,
  pose: (seconds: number) => void,
  dispose: () => void,
  { floor = 0, bounds }: Pick<Performance, "floor" | "bounds"> = {},
): Performance {
  const root = new T.Group();
  root.add(subject);
  const placement = new T.Matrix4();
  function sample(seconds: number) {
    // These legacy IK drivers express their poles, targets and weapons in
    // stage space. Solve there first, then place the result in the caller's
    // scene. Never detach/reparent live bones or mutate their bind poses.
    root.updateWorldMatrix(true, false);
    const follow = root.matrixWorldAutoUpdate;
    placement.copy(root.matrixWorld);
    root.matrixWorldAutoUpdate = false;
    root.matrixWorld.identity();
    try {
      pose(T.MathUtils.clamp(seconds, 0, duration));
    } finally {
      root.matrixWorldAutoUpdate = follow;
      root.matrixWorld.copy(placement);
    }
    subject.updateMatrixWorld(true);
  }
  sample(0);
  return {
    root, duration, floor, bounds, sample,
    dispose() {
      root.removeFromParent();
      dispose();
    },
  };
}

// Keep one composition for a whole take, including poses outside the bind box.
// The drivers update their own world-space IK, so frame the camera, not the rig.
export function measurePerformance(subject: Performance) {
  if (subject.bounds) return subject.bounds.clone();
  const box = new T.Box3();
  const steps = subject.duration ? 20 : 0;
  for (let i = 0; i <= steps; ++i) {
    subject.sample(i * subject.duration / (steps || 1));
    subject.root.updateMatrixWorld(true);
    box.expandByObject(subject.root, true);
  }
  if (steps) subject.sample(0);
  if (box.isEmpty() || !Number.isFinite(box.min.lengthSq() + box.max.lengthSq())) {
    throw Error("Invalid model bounds");
  }
  return box;
}
