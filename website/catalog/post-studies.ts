import * as T from "three";
import type { Values } from "./data";
import { setStudioEffectOverrides, studioSampleCount } from "./studio-panel";
import { cameraBody, chart, disposeStudyGroup, impeller } from "./post-study-subjects";

type Study = "fxaa" | "msaa" | "smaa" | "vignette" | "film-grain" | "lens-distortion" | "image-sharpening";
export type PostStudyContext = { scene: T.Scene; canvas: HTMLCanvasElement; lang: "zh" | "en" };

const lensControl = {
  vignette: "vignette",
  "film-grain": "grain",
  "lens-distortion": "lensDistortion",
  "image-sharpening": "sharpen",
} as const;

export function createPostStudy({ scene, canvas, lang }: PostStudyContext, study: Study) {
  const root = new T.Group();
  root.name = "Optical test subject";
  root.rotation.y = study === "lens-distortion" ? .65 : study === "film-grain" ? .20 : .45;
  scene.add(root);
  let rotor: T.Group | undefined;
  if (study === "fxaa" || study === "msaa" || study === "smaa") rotor = impeller(root, study);
  else if (!scene.userData.studioReferenceImage) {
    if (study === "vignette" || study === "film-grain") cameraBody(root, study === "film-grain");
    else chart(root, study === "image-sharpening");
  }

  let speed = 0, requestedMode = 0;
  return {
    staticPreview: !rotor && study !== "film-grain",
    set(values: Values) {
      const enabled = values.enabled !== false;
      speed = T.MathUtils.degToRad(Number(values.speed) || 0);
      if (study === "fxaa" || study === "msaa" || study === "smaa") {
        const multisample = values.samples === "2" ? 2 : values.samples === "4" ? 3 : 4;
        root.rotation.x = T.MathUtils.degToRad(Number(values.tilt ?? 0));
        requestedMode = enabled ? study === "fxaa" ? 1 : study === "smaa" ? 6 : multisample : 0;
        setStudioEffectOverrides(canvas, { aa: requestedMode });
      } else {
        if (scene.userData.studyLensScale) scene.userData.studyLensScale.value = Number(values.lensScale ?? 1);
        setStudioEffectOverrides(canvas, { [lensControl[study]]: enabled ? Number(values.amount) : 0 });
      }
    },
    update(_time: number, delta = 0) {
      if (rotor) rotor.rotation.z += speed * delta;
    },
    metrics: study === "msaa" ? () => {
      const samples = studioSampleCount(canvas, requestedMode);
      const label = lang === "zh" ? "实际多重采样" : "Effective multisampling";
      return label + " · " + (samples > 1 ? samples + "× MSAA" : lang === "zh" ? "关闭" : "Off");
    } : undefined,
    dispose() {
      setStudioEffectOverrides(canvas, {});
      disposeStudyGroup(root);
    },
  };
}
