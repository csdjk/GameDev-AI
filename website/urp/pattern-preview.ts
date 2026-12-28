import * as T from "three";
import type { PreviewEffect } from "../rendering/effect";
import type { UrpEntry } from "./catalog";
import type { Controls } from "./surfaces";
import { installUrpPreviewModel } from "./preview-model";
import { tuningControls } from "./tuning";

export type PatternInputs = Pick<Controls, "amount" | "surfaceLight" | "patternScale"> & {
  ditherStep: { value: number };
  grayLevels: { value: number };
  hexGlow: { value: number };
  bandRim: { value: number };
};

// These three lessons have a single mesh slot. The controller owns its geometry,
// so no source sphere, tangent mesh or rotated plane needs to be built first.
export async function createPatternPreview(
  scene: T.Scene,
  item: UrpEntry,
  material: (item: UrpEntry, controls: Controls & PatternInputs) => T.Material,
): Promise<PreviewEffect> {
  const root = new T.Group();
  root.name = item.title.en;
  const inputs = {
    surfaceLight: { value: 1 }, patternScale: { value: 1 }, amount: { value: .7 },
    grayLevels: { value: 8 }, hexGlow: { value: 1 }, bandRim: { value: 0 },
    ditherStep: { value: 1 }, dataMap: { value: null }, clock: { value: 0 },
    boltWidth: { value: 1 }, boltRate: { value: 7 }, lampHeight: { value: .84 },
  };
  const sliders = tuningControls(item.kernel, item.variant).map(({ key, default: initial }) => ({
    key, initial, input: inputs[key as keyof PatternInputs],
  }));
  const slot = new T.BufferGeometry();
  const surface = material(item, inputs);
  root.add(new T.Mesh(slot, surface));
  const release = () => { slot.dispose(); surface.dispose(); };
  const preview = await installUrpPreviewModel(root, item).catch(error => {
    release();
    throw error;
  });
  if (!preview) {
    release();
    throw Error("Missing material preview model for " + item.kernel);
  }
  scene.add(root);
  scene.userData.previewModel = preview.model.state;
  return {
    orbitAnchor: root,
    rotationTarget: root,
    homeOffset: item.kernel === "bands" ? undefined : new T.Vector3(0, 0, 1),
    previewModel: preview.model,
    previewBounds: () => preview.bounds,
    layout: { kind: "grounded", motion: preview.bounds, supportY: 0 },
    set(values) {
      const n = Number(values.strength);
      inputs.amount.value = Number.isFinite(n)
        ? T.MathUtils.clamp(item.kernel === "dither" ? n / 5 : n, 0, 1) : .7;
      for (const { key, initial, input } of sliders) input.value = Number(values[key] ?? initial);
    },
    update: preview.update,
    dispose() {
      preview.dispose();
      delete scene.userData.previewModel;
      root.removeFromParent();
      release();
    },
  };
}
