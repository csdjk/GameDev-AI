import * as T from "three";
import { loadQuinn } from "../../../website/catalog/preview-model";
import type { PreviewEffect, WebGLContext } from "../../../website/rendering/effect";
import { palmLight } from "../../instanced-grass/src/quinn-npr";
import { createFighter, duration, strikeFrame } from "./fighter";
import { createWater } from "./water";
import { createImpact } from "./impact";

export { FPS, count } from "./fighter";
export type WaterSettings = {
  water: boolean;
  waveWidth: number;
  foamHeight: number;
  dragonScale: number;
  spray: number;
};

// Only the actor and weapon are solid. Sheets, speed lines and droplets must
// not write an uncut rectangle into the studio shadow map.
export async function createDemo({ scene }: Pick<WebGLContext, "scene">) {
  const asset = await loadQuinn();
  const power = { value: 0 },
    origin = new T.Vector3();
  const quinn = asset.instantiate(palmLight(origin, new T.Color(0x229dff), power));
  const water: WaterSettings = { water: true, waveWidth: 1, foamHeight: 1, dragonScale: 1, spray: 1 };
  let rate = 1;
  const fighter = createFighter(quinn.actor);
  const fx = createWater(fighter, power, water);
  const impact = createImpact(water);
  const light = new T.PointLight(0x2c9bff, 0, 5, 1.65);
  const root = new T.Group();
  root.name = "Water strike";
  root.add(quinn.actor, fx.root, impact.mesh, light);
  const optical: T.Mesh[] = [];
  fx.root.traverse((obj) => {
    if (obj instanceof T.Mesh) optical.push(obj);
  });
  scene.add(root);

  function update(t: number) {
    const frame = strikeFrame(t);
    fighter.pose(frame);
    origin.set(1.1, 0, 0).applyMatrix4(fighter.sword.matrixWorld);
    light.position.set(2.75, 0.14, 0).applyMatrix4(fighter.sword.matrixWorld);
    fx.draw(frame);
    light.intensity = power.value * 2.8;
    impact.update(frame);
    // The generic studio inspects mesh materials when attaching the floor.
    for (const node of optical) node.castShadow = false;
  }
  update(0);
  return {
    layout: {
      kind: "grounded",
      supportY: 0,
      motion: new T.Box3(new T.Vector3(-13, 0, -11), new T.Vector3(13, 11, 11)),
      framing: new T.Box3(new T.Vector3(-6.65, 0, -3.28), new T.Vector3(7.05, 6.1, 3.28)),
    },
    studioBounds: new T.Box3(new T.Vector3(-2.75, 0, -2.65), new T.Vector3(2.75, 3.8, 2.65)),
    homeOffset: new T.Vector3(0, 0.46631, 1),
    timeline: {
      duration,
      advance(time: number, delta: number) {
        return (time + delta * rate) % duration;
      },
    },
    set(values) {
      if (typeof values.water === "boolean") water.water = values.water;
      function number(key: string, lo: number, hi: number, previous: number) {
        const value = values[key];
        return typeof value === "number" && Number.isFinite(value) ? T.MathUtils.clamp(value, lo, hi) : previous;
      }
      water.waveWidth = number("waveWidth", 0.55, 1.4, water.waveWidth);
      water.foamHeight = number("foamHeight", 0.45, 1.45, water.foamHeight);
      water.dragonScale = number("dragonScale", 0.7, 1.25, water.dragonScale);
      water.spray = number("spray", 0.2, 1.5, water.spray);
      rate = number("playRate", 0.1, 2, rate);
    },
    update,
    dispose() {
      root.removeFromParent();
      light.dispose();
      impact.dispose();
      fx.dispose();
      fighter.dispose();
      quinn.dispose();
    },
  } satisfies PreviewEffect;
}
