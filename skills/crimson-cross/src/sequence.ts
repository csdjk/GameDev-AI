import * as T from "three";
import { meadowModelSources } from "../../../website/catalog/meadow-models";
import { loadQuinnRig } from "../../instanced-grass/src/quinn-rig";
import { choreography } from "./choreography";
import { weapon } from "./weapon";
import { floor } from "./floor";
import { sweeps } from "./sweeps";
import { rupture } from "./rift";
import { dust } from "./dust";
import { sparks } from "./particles";
import { embers } from "./embers";
import { disposeTree } from "./art";
import { bell, beats, DURATION, HIT, scoreFrame, smooth } from "./score";

export const defaults = { trailWidth: 1, waveReach: 1, shardHeight: 1, radiance: 1 };

export async function createSequence(scene: T.Scene, model?: string) {
  const sources = await meadowModelSources();
  const light = {
    sun: { value: new T.Vector3(-0.706, 1, 0.39).normalize() },
    solarTint: { value: new T.Color(1, 0.9, 0.88) },
    daylight: { value: new T.Vector2(0.134, 0.086) },
    fireLight: { value: 1 },
    fireCenter: { value: new T.Vector4(0, 0, 0, 0) },
    bladeLight: { value: new T.Vector4() },
    emberColor: { value: new T.Color(1, 0.014, 0.018) },
  };
  const asset = await loadQuinnRig(model ?? sources.quinnModel, light, sources.quinn);
  const stage = new T.Group();
  const fx = new T.Group();
  const rig = choreography(asset.actor);
  const frame = { value: 0 },
    heat = { value: 1 };
  rig.actor.traverse((node) => {
    if (node instanceof T.Mesh && !node.userData.quinnOutline) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  weapon(rig.blade, heat);
  const surface = floor(fx, frame, rig.tip, rig.grip);
  const cuts = sweeps(fx, rig, frame);
  const updateDust = dust(fx, frame, surface.span);
  const rift = rupture(fx, frame, surface.span, surface.force);
  sparks(fx, frame, cuts, surface.force, surface.span);
  const updateEmbers = embers(fx, frame, cuts, surface.span);
  stage.add(asset.actor, fx);
  const key = new T.DirectionalLight(0xffebe1, 1.37);
  key.position.copy(light.sun.value).multiplyScalar(16);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -14, right: 14, bottom: -14, top: 14, near: 0.1, far: 33 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00013;
  key.shadow.normalBias = 0.009;
  key.shadow.radius = 1.56;
  const rim = new T.DirectionalLight(0xbad4ff, 1.4);
  rim.position.set(3.6, 2.1, -5.46);
  const sky = new T.HemisphereLight(0xe5edff, 0x514351, 0.22);
  stage.add(key, key.target, sky, rim);
  scene.add(stage);
  const left = rig.actor.getObjectByName("foot_l")!,
    right = rig.actor.getObjectByName("foot_r")!;
  const bp = new T.Vector3();
  function update(seconds: number) {
    const f = (frame.value = scoreFrame(T.MathUtils.clamp(seconds, 0, DURATION)));
    rig.pose(f);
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
    rig.blade.removeFromParent();
    disposeTree(rig.blade);
    disposeTree(fx);
    key.shadow.dispose();
    asset.dispose();
  }
  update(0);
  return { update, set, dispose, rig, stage, frame, hit: cuts.hit };
}
