import { Group } from "three";
import { staticObject } from "../../object";
import { title, aliases } from "../../../../skills/tide-cut/entry.json";
import type { MotionEntry } from "../../types";

export default {
  ...title,
  aliases,
  source: "tide-cut",
  async create() {
    const [{ makeSword }, { fullPeriod, linkedPose, takeTime }] = await Promise.all([
      import("../../../../skills/tide-cut/src/sword"),
      import("../../../../skills/tide-cut/src/continuous"),
    ]);
    const clock = { value: 0 };
    const blade = makeSword(clock, true, true);
    const root = new Group();
    root.add(blade);
    return {
      root, duration: fullPeriod, dispose: staticObject(root).dispose,
      sample(seconds: number) {
        clock.value = takeTime(seconds);
        linkedPose(clock.value, blade);
        root.updateWorldMatrix(true, true);
      },
    };
  },
} satisfies MotionEntry;
