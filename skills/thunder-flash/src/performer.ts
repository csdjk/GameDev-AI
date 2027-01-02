import * as T from "three";
import { perform } from "../../../website/animation/object";
import { loadQuinn } from "../../../website/catalog/preview-model";
import type { QuinnLight } from "../../instanced-grass/src/quinn-npr";
import { swordForm, type SwordAccent } from "./fighter";
import { FPS, duration } from "./pose";

// The same independent, seekable take powers the model library and the
// lit gallery performance. The outer group is free for game placement.
export async function createThunderFlash(light?: QuinnLight) {
  const quinn = (await loadQuinn()).instantiate(light);
  const form = swordForm(quinn.actor);
  const bounds = new T.Box3(new T.Vector3(-6.83, -0.01, -1.78), new T.Vector3(4.26, 2.72, 1.92));
  let upper: SwordAccent | undefined;
  let loaded = false;
  let flight = 0;
  const motion = perform(
    form.root,
    duration,
    seconds => form.pose(seconds * FPS, upper, loaded, flight),
    () => {
      form.dispose();
      quinn.dispose();
    },
    { bounds },
  );
  function sampleAccent(seconds: number, accent: SwordAccent) {
    upper = accent;
    try {
      motion.sample(seconds);
    } finally {
      upper = undefined;
    }
  }
  function sampleDraw(seconds: number, tuck = 0) {
    loaded = true;
    flight = tuck;
    try {
      motion.sample(seconds);
    } finally {
      loaded = false;
      flight = 0;
    }
  }
  return { ...motion, blade: form.blade, sheath: form.sheath, actor: quinn.actor, sampleAccent, sampleDraw };
}
