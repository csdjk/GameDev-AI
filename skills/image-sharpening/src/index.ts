import { createPostStudy, type PostStudyContext } from "../../../website/catalog/post-studies";

export function createDemo(context: PostStudyContext) {
  return createPostStudy(context, "image-sharpening");
}
