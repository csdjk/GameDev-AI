import type { LibraryModel, MotionEntry } from "./types";

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Resolve one descriptor per model/motion pair, including existing built-ins. */
export function registerMotions(models: readonly LibraryModel[], entries: Record<string, MotionEntry>) {
  const catalog = new Map(models.map(model => [model.id, model]));
  if (catalog.size !== models.length) throw Error("Duplicate model ID");
  for (const [path, motion] of Object.entries(entries)) {
    const [, key, id] = /^\.\/registrations\/([^/]+)\/([^/]+)\.ts$/.exec(path) ?? [];
    if (!key || !slug.test(key) || !slug.test(id) || id === "none") {
      throw Error("Invalid motion path: " + path);
    }
    const model = catalog.get(key);
    if (!model) {
      // Downloaded replays only include the meshes needed by the selected scene.
      if (import.meta.env.GAMEDEV_REPLAY_FILES && key.startsWith("mesh-")) continue;
      throw Error("Unknown model for motion: " + path);
    }
    if (model.motions.some(item => item.id === id)) throw Error("Duplicate motion: " + key + "/" + id);
    if (!motion?.zh?.trim() || !motion.en?.trim() || typeof motion.create !== "function" ||
        (motion.source !== undefined && !slug.test(motion.source))) {
      throw Error("Invalid motion descriptor: " + path);
    }
    catalog.set(key, { ...model, motions: [...model.motions, { ...motion, id }] });
  }
  return [...catalog.values()];
}
