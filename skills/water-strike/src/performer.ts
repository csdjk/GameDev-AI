import { loadQuinn } from "../../../website/catalog/preview-model";
import { perform } from "../../../website/animation/object";
import { createFighter, duration, strikeFrame } from "./fighter";
import type { WaterForm } from "./forms";

// Keep the same authored bones and sword as the stage, without its water,
// ground, camera or sound. The parent transform belongs to the caller.
async function create(form: WaterForm) {
  const quinn = (await loadQuinn()).instantiate();
  const fighter = createFighter(quinn.actor);
  return perform(
    quinn.actor,
    duration,
    t => fighter.pose(strikeFrame(t), form),
    () => {
      fighter.dispose();
      quinn.dispose();
    },
    { floor: 0 },
  );
}

export const createSurface = () => create("surface");
export const createWheel = () => create("wheel");
export const createLateral = () => create("lateral");
export const createDance = () => create("dance");
export const createTide = () => create("tide");
export const createRain = () => create("rain");
export const createWhirlpool = () => create("whirlpool");
export const createCombine = () => create("combine");
export const createThrust = () => create("thrust");
export const createCurve = () => create("curve");
export const createBasin = () => create("basin");
export const createSplash = () => create("splash");
export const createCalm = () => create("calm");
