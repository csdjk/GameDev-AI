import { createColorStudy } from "../../../website/catalog/color-studies";
import type { PostStudyContext } from "../../../website/catalog/post-studies";

export function createDemo(context: PostStudyContext) {
  return createColorStudy(context, "lift-gamma-gain");
}
