import * as T from "three";
import { loadQuinn } from "../catalog/preview-model";
import { previewAnimationNames } from "../catalog/preview-model-options";
import type { Motion, Performance } from "./types";

const labels: Record<string, string> = {
  Idle: "待机", Walking: "行走", Running: "奔跑", Dance: "舞蹈", Jump: "跳跃", WalkJump: "行进跳跃",
  Wave: "挥手", ThumbsUp: "点赞", Yes: "点头", No: "摇头", Punch: "出拳", Sitting: "坐下",
  Standing: "起立", Death: "倒地",
};

// Keep the legacy four numeric preview choices intact. The library uses clip
// names as stable keys and never mixes programmatic motions into those indices.
export const robotClips = [
  "Idle", "Walking", "Running", "Jump", "WalkJump", "Dance", "Punch", "Wave", "ThumbsUp",
  "Yes", "No", "Sitting", "Standing", "Death",
] as const;

export function bindClip(actor: T.Object3D, clip: T.AnimationClip) {
  const mixer = new T.AnimationMixer(actor);
  const action = mixer.clipAction(clip).play();
  action.paused = true;
  const keys = new Set<number>();
  for (const track of clip.tracks) for (const t of track.times) keys.add(t);
  return {
    duration: clip.duration,
    keyTimes: [...keys].sort((a, b) => a - b),
    sample(seconds: number) {
      action.time = T.MathUtils.clamp(seconds, 0, clip.duration);
      mixer.update(0);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(actor);
    },
  };
}

export async function nativeActor(model: "quinn" | "robot", name?: string): Promise<Performance> {
  let root: T.Object3D, clips: T.AnimationClip[], release: () => void;
  let accessory: ((seconds: number) => void) | undefined;
  if (model === "quinn") {
    const asset = await loadQuinn();
    const { actor, dispose } = asset.instantiate();
    root = actor;
    release = dispose;
    clips = asset.animations;
  } else {
    const [{ GLTFLoader }, { dressTraveler }] = await Promise.all([
      import("three/addons/loaders/GLTFLoader.js"), import("../../skills/instanced-grass/src/traveler"),
    ]);
    // Roaming edits the Jump track to transfer height to its motor. A fresh
    // GLTF here preserves all native tracks, including facial morph targets.
    const asset = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + "models/RobotExpressive.glb");
    root = asset.scene;
    clips = asset.animations;
    const look = dressTraveler(asset.scene);
    release = look.dispose;
    const speed = name === "Running" ? 4.1 : name === "Walking" || name === "WalkJump" ? 1.5 : 0;
    accessory = seconds => look.scarf(seconds, speed, 0, 0);
  }
  const clip = name && T.AnimationClip.findByName(clips, name);
  if (name && !clip) {
    release();
    throw new Error(`Missing animation ${model}/${name}`);
  }
  const player = clip ? bindClip(root, clip) : undefined;
  const sample = (seconds: number) => {
    player?.sample(seconds);
    accessory?.(seconds);
    root.updateWorldMatrix(true, true);
  };
  sample(0);
  return {
    root, duration: player?.duration ?? 0, keyTimes: player?.keyTimes, sample,
    dispose() {
      root.removeFromParent();
      player?.dispose();
      release();
    },
  };
}

export function nativeMotions(model: "quinn" | "robot"): Motion[] {
  const clips = model === "quinn" ? previewAnimationNames : robotClips;
  return [...clips].sort((a, b) => Number(b === "Idle") - Number(a === "Idle")).map(name => ({
    id: name.toLowerCase(), zh: labels[name], en: name.replace(/([a-z])([A-Z])/g, "$1 $2"),
    create: () => nativeActor(model, name),
  }));
}
