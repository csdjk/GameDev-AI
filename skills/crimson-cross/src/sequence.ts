import * as T from "three";
import { createPerformer } from "./performer";
import { groundEffects } from "./floor";
import { sweeps } from "./sweeps";
import { rupture } from "./rift";
import { dust } from "./dust";
import { sparks } from "./particles";
import { embers } from "./embers";
import { disposeTree } from "./art";
import { bell, beats, HIT, smooth } from "./score";

export const defaults = { trailWidth: 1, waveReach: 1, shardHeight: 1, radiance: 1 };

export async function createSequence(scene: T.Scene, model?: string) {
  const performer = await createPerformer(model);
  const { rig, light, heat } = performer;
  const stage = new T.Group();
  const fx = new T.Group();
  const frame = { value: 0 };
  const surface = groundEffects(fx, frame, rig.tip, rig.grip);
  const cuts = sweeps(fx, rig, frame);
  const updateDust = dust(fx, frame, surface.span);
  const rift = rupture(fx, frame, surface.span, surface.force);
  sparks(fx, frame, cuts, surface.force, surface.span);
  const updateEmbers = embers(fx, frame, cuts, surface.span);
  stage.add(rig.actor, fx);
  scene.add(stage);
  const left = rig.actor.getObjectByName("foot_l")!,
    right = rig.actor.getObjectByName("foot_r")!;
  const bp = new T.Vector3();
  function update(seconds: number) {
    const f = (frame.value = performer.sample(seconds));
    left.getWorldPosition(surface.footA);
    right.getWorldPosition(surface.footB);
    const hit =
      bell(f - beats[0], 1.99) + bell(f - beats[1], 2.2) + bell(f - 40.5, 2.9) + 1.53 * bell(f - HIT, 4);
    heat.value = (0.83 + 0.54 * hit) * surface.force.value;
    bp.lerpVectors(rig.grip, rig.tip, 0.32);
    light.bladeLight.value.set(bp.x, bp.z, bp.y, 0.433 * heat.value);
    light.fireCenter.value.set(
      0,
      0.12,
      0.51,
      smooth(52.44, 53.5, f) * (1 - smooth(55, 75, f)) * 1.77 * surface.force.value,
    );
    cuts.update(f);
    updateEmbers(f);
    rift.update(f);
    updateDust(f);
  }
  function set(values: Partial<typeof defaults>) {
    if (values.trailWidth !== undefined) cuts.width.value = T.MathUtils.clamp(values.trailWidth, 0.5, 1.5);
    if (values.waveReach !== undefined) surface.span.value = T.MathUtils.clamp(values.waveReach, 0.6, 1.25);
    if (values.shardHeight !== undefined)
      rift.height.value = T.MathUtils.clamp(values.shardHeight, 0.3, 1.45);
    if (values.radiance !== undefined)
      cuts.power.value = surface.force.value = T.MathUtils.clamp(values.radiance, 0.35, 1.8);
  }
  function dispose() {
    stage.removeFromParent();
    disposeTree(fx);
    performer.dispose();
  }
  update(0);
  return { update, set, dispose, rig, stage, frame, hit: cuts.hit };
}
