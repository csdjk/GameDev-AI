import { Mesh, DoubleSide } from "three";
import { createPreviewPrimitive } from "../catalog/preview-model";
import { previewModelOptions } from "../catalog/preview-model-options";
import { meadowModelSources } from "../catalog/meadow-models";
import { skillMotions } from "./actions";
import { fieldMotions, createYaeModel } from "./field";
import { nativeActor, nativeMotions } from "./native";
import { previewSurface, staticObject } from "./object";
import { unityMeshes } from "./unity-meshes";
import { weapons } from "./weapons";
import { registerMotions } from "./registry";
import type { LibraryModel, Performance } from "./types";

export type { LibraryModel, Motion, Performance } from "./types";
export { bindClip } from "./native";
export { measurePerformance } from "./object";

const quinn: LibraryModel = {
  id: "quinn", group: "character", zh: "Quinn", en: "Quinn",
  motions: [...nativeMotions("quinn"), ...skillMotions, ...fieldMotions("quinn")],
  create: () => nativeActor("quinn"),
};
const robot: LibraryModel = {
  id: "robot", group: "character", zh: "机器人", en: "Robot Expressive",
  motions: nativeMotions("robot"), create: () => nativeActor("robot"),
};
const shapes = previewModelOptions.flatMap<LibraryModel>(option => {
  const { id } = option;
  if (id === "quinn") return [];
  return [{
    ...option, group: "shape", motions: [],
    async create() {
      const material = previewSurface();
      if (id === "plane" || id === "cloth") material.side = DoubleSide;
      return staticObject(new Mesh(createPreviewPrimitive(id), material));
    },
  }];
});

const yae: LibraryModel = {
  id: "yae", zh: "八重神子", en: "Yae Miko", group: "character",
  motions: fieldMotions("yae"), create: createYaeModel,
};

// Discover only lightweight descriptors. Their create() functions load the
// actual pose drivers on demand, without initializing an effect or a scene.
const registered = registerMotions(
  [quinn, robot, yae, ...weapons, ...shapes, ...unityMeshes],
  import.meta.glob("./registrations/*/*.ts", { eager: true, import: "default" }),
);
// Unity also ships individual walls, effect parts and its own primitives.
// Keep those available by ID without offering them as general-purpose models.
const generalMeshes = new Set([
  "mesh-bunny", "mesh-dragon", "mesh-teapot", "mesh-jacket",
  "mesh-cloth", "mesh-knot", "mesh-material-ball", "mesh-diamond",
]);
const models = registered.filter(model =>
  model.group !== "mesh" || generalMeshes.has(model.id) || model.motions.length > 0,
);
export const publicModels: readonly LibraryModel[] = models.filter(model => model.id !== "yae");

/** Local assets are advertised only by the existing local asset server. */
export async function listModels(): Promise<readonly LibraryModel[]> {
  const sources = await meadowModelSources();
  return sources.yae ? models : publicModels;
}

/** Old links and previously copied code may still address a scene part directly. */
export function resolveModel(id: string, catalog: readonly LibraryModel[] = publicModels) {
  return catalog.find(model => model.id === id)
    ?? registered.find(model => model.group === "mesh" && model.id === id);
}

/** Omit motionId for an unanimated model. No scene, renderer or clock is created. */
export async function createPerformance(modelId: string, motionId?: string): Promise<Performance> {
  const available = modelId === "yae" ? await listModels() : publicModels;
  const model = resolveModel(modelId, available);
  if (!model) throw new RangeError("Unknown or unavailable model: " + modelId);
  if (motionId === undefined) return model.create();
  const motion = model.motions.find(item => item.id === motionId);
  if (!motion) throw new RangeError(`Unknown motion for ${modelId}: ${motionId}`);
  return motion.create();
}
