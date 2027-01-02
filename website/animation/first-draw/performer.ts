import { loadQuinn } from "../../catalog/preview-model";
import { perform } from "../object";
import { bindDraw } from "./driver";
import { endFrame, fps } from "./poses";

export async function createFirstDraw() {
  const asset = await loadQuinn();
  const instance = asset.instantiate();
  const draw = bindDraw(instance.actor);
  const take = perform(draw.root, endFrame / fps, draw.pose, () => {
    draw.dispose();
    instance.dispose();
  });
  return { ...take, keyTimes: Array.from({ length: endFrame + 1 }, (_, i) => i / fps) };
}
