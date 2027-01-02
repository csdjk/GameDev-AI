import * as T from "three";
import { loadQuinn } from "../../../website/catalog/preview-model";
import type { PreviewEffect, WebGLContext } from "../../../website/rendering/effect";
import { palmLight } from "../../instanced-grass/src/quinn-npr";
import { createFighter, duration, strikeFrame } from "./fighter";
import { createWater } from "./water";
import { createImpact } from "./impact";

import { createFormWater } from "./form-water";
import { formFloor } from "./form-floor";
import { isWaterForm, type WaterForm } from "./forms";

export { FPS, count } from "./fighter";
export type WaterSettings = {
  water: boolean;
  waveWidth: number;
  foamHeight: number;
  dragonScale: number;
  spray: number;
};

// Frame the complete stroke once per technique. The orbit camera and its
// user-defined zoom remain in the studio, independent of the pose clock.
const framing: Record<WaterForm, [number, number, number, number, number, number]> = {
  // left, bottom, back, right, top, front
  flux: [-6.65, 0, -3.28, 7.05, 6.1, 3.28],
  surface: [-3.65, -0.56, -2.78, 4.55, 2.6, 2.78],
  wheel: [-3.45, 0, -1.15, 3.95, 6.28, 1.15],
  lateral: [-4.4, -0.68, -3.32, 4.55, 2.59, 3.32],
  dance: [-4.05, 0, -2.5, 4.61, 3.42, 2.5],
  tide: [-3.22, 0, -2.44, 5.13, 4.25, 2.44],
  rain: [-3.0, -0.12, -1.9, 3.52, 4.76, 1.9],
  whirlpool: [-4.66, 0, -3.02, 4.81, 4.0, 3.02],
  combine: [-4.14, 0, -2.85, 5.36, 3.63, 2.85],
  thrust: [-1.98, -0.3, -1.0, 5.33, 3.22, 1.0],
  curve: [-2.22, -0.5, -1.72, 4.55, 3.03, 2.88],
  basin: [-2.28, 0, -2.23, 6.44, 5.92, 2.23],
  splash: [-3.46, -0.33, -2.1, 5.04, 2.7, 2.1],
  calm: [-4.23, -0.66, -3.45, 4.23, 2.98, 3.45],
};
function frameLayout(form: WaterForm) {
  const [x, y, z, u, v, w] = framing[form];
  return {
    kind: "grounded" as const,
    supportY: 0,
    motion: new T.Box3(new T.Vector3(-13, 0, -11), new T.Vector3(13, 11, 11)),
    framing: new T.Box3(new T.Vector3(x, y, z), new T.Vector3(u, v, w)),
  };
}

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

  const light = new T.PointLight(0x2c9bff, 0, 5, 1.65);
  const root = new T.Group();
  root.name = "Water strike";
  root.add(quinn.actor, light);
  scene.add(root);
  function mount(form: WaterForm) {
    const group = new T.Group();
    const optical: T.Mesh[] = [];
    let wave, floor;
    if (form === "flux") {
      wave = createWater(fighter, power, water);
      const impact = createImpact(water);
      floor = { root: impact.mesh, draw: impact.update, dispose: impact.dispose };
    } else {
      const current = createFormWater(fighter, power, water, form);
      wave = current;
      floor = formFloor(form, current.track, water);
    }
    group.add(wave.root, floor.root);
    group.traverse(o => {
      if (o instanceof T.Mesh) optical.push(o);
    });
    root.add(group);
    return {
      form,
      layout: frameLayout(form),
      wave,
      floor,
      optical,
      dispose() {
        group.removeFromParent();
        floor.dispose();
        wave.dispose();
      },
    };
  }
  let active = mount("flux");
  const eye = new T.Vector3(),
    rotation = new T.Quaternion(),
    azimuth = new T.Quaternion();
  function update(t: number) {
    const frame = strikeFrame(t);
    fighter.pose(frame, active.form);
    origin.set(1.1, 0, 0).applyMatrix4(fighter.sword.matrixWorld);
    light.position.set(2.75, 0.14, 0).applyMatrix4(fighter.sword.matrixWorld);
    active.wave.draw(frame);
    light.intensity = power.value * 2.8;
    active.floor.draw(frame);
    // The generic studio inspects mesh materials when attaching the floor.
    for (const node of active.optical) node.castShadow = false;
  }
  update(0);
  return {
    get layout() {
      return active.layout;
    },
    renderShot(camera, target, show) {
      // A three-quarter view separates the concentric thrust rings.
      const yaw = active.form === "thrust" ? 0.52 : active.form === "curve" ? 0.12 : 0;
      if (!yaw) {
        show();
        return;
      }
      eye.copy(camera.position);
      rotation.copy(camera.quaternion);
      azimuth.setFromAxisAngle(T.Object3D.DEFAULT_UP, yaw);
      try {
        camera.position.sub(target).applyQuaternion(azimuth).add(target);
        camera.quaternion.premultiply(azimuth);
        camera.updateMatrixWorld();
        show();
      } finally {
        camera.position.copy(eye);
        camera.quaternion.copy(rotation);
        camera.updateMatrixWorld();
      }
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
      if (isWaterForm(values.form) && values.form !== active.form) {
        const previous = active;
        active = mount(values.form);
        previous.dispose();
      }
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
      active.dispose();
      fighter.dispose();
      quinn.dispose();
    },
  } satisfies PreviewEffect;
}
