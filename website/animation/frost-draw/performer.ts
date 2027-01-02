import { loadQuinn } from "../../catalog/preview-model";
import { perform } from "../object";
import { bindFrostDraw } from "./driver";
import { endFrame, fps } from "./advance";

export async function createFrostDraw() {
  const asset = await loadQuinn(),
    instance = asset.instantiate();
  const draw = bindFrostDraw(instance.actor);
  const take = perform(draw.root, endFrame / fps, draw.pose, () => {
    draw.dispose();
    instance.dispose();
  });
  return { ...take, keyTimes: Array.from({ length: endFrame + 1 }, (_, i) => i / fps) };
}
