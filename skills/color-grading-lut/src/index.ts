import { createPhotographyStudy } from "../../../website/catalog/photography-studies";
import type { PostStudyContext } from "../../../website/catalog/post-studies";

export function createDemo(context: PostStudyContext) {
  return createPhotographyStudy(context, "color-grading-lut");
}
