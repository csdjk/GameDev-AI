import { loadQuinn } from "../../catalog/preview-model";
import { perform } from "../object";
import { bindBreakDraw } from "./driver";
import { endFrame, fps } from "./advance";

export async function createBreakDraw() {
  const asset = await loadQuinn(),
    instance = asset.instantiate();
  const draw = bindBreakDraw(instance.actor);
  const take = perform(draw.root, endFrame / fps, draw.pose, () => {
    draw.dispose();
    instance.dispose();
  });
  return { ...take, keyTimes: Array.from({ length: endFrame + 1 }, (_, i) => i / fps) };
}
