import * as T from "three";
import { meadowModelSources } from "../../../website/catalog/meadow-models";
import { loadQuinnRig } from "../../instanced-grass/src/quinn-rig";
import { choreography } from "./choreography";
import { weapon } from "./weapon";
import { disposeTree } from "./art";
import { DURATION, scoreFrame } from "./score";

export { DURATION } from "./score";

/** The gallery effect and the motion library share a single equipped rig. */
export async function createPerformer(model?: string) {
  const sources = await meadowModelSources();
  const light = {
    sun: { value: new T.Vector3(-0.706, 1, 0.39).normalize() },
    solarTint: { value: new T.Color(1, 0.9, 0.88) },
    daylight: { value: new T.Vector2(0.134, 0.086) },
    fireLight: { value: 1 },
    fireCenter: { value: new T.Vector4(0, 0, 0, 0) },
    bladeLight: { value: new T.Vector4() },
    emberColor: { value: new T.Color(1, 0.014, 0.018) },
  };
  const asset = await loadQuinnRig(model ?? sources.quinnModel, light, sources.quinn);
  const rig = choreography(asset.actor);
  const heat = { value: 1 };
  rig.actor.traverse((node) => {
    if (node instanceof T.Mesh && !node.userData.quinnOutline) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  weapon(rig.blade, heat);
  return {
    rig,
    light,
    heat,
    sample(seconds: number) {
      const frame = scoreFrame(T.MathUtils.clamp(seconds, 0, DURATION));
      rig.pose(frame);
      return frame;
    },
    dispose() {
      disposeTree(rig.blade);
      asset.dispose();
    },
  };
}
