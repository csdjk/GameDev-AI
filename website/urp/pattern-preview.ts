import * as T from "three";
import type { PreviewEffect } from "../rendering/effect";
import type { QuinnMaps } from "../../skills/instanced-grass/src/quinn-npr";
import { isQuinnTextured, observeQuinnStyle, quinnPreset, trackQuinnMaterial } from "../../skills/instanced-grass/src/quinn-style";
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
  material: (item: UrpEntry, controls: Controls & PatternInputs, maps?: QuinnMaps) => T.Material,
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
  const mesh = new T.Mesh(slot, surface);
  root.add(mesh);
  let armor: T.Material | undefined;
  const release = () => { slot.dispose(); surface.dispose(); armor?.dispose(); };
  const preview = await installUrpPreviewModel(root, item).catch(error => {
    release();
    throw error;
  });
  if (!preview) {
    release();
    throw Error("Missing material preview model for " + item.kernel);
  }
  // Both GLSL and TSL need the slot attribute only on the Quinn geometry.
  // Reuse the two materials and their live controls across model changes.
  const model = preview.model;
  let stopStyle: (() => void) | undefined;
  let version = model.version;
  function bindSurface() {
    const maps = model.quinnMaps;
    // The same linear multiplier reaches both the GLSL and TSL lessons.
    // The inspector still owns the independent surface-light control.
    mesh.material = maps && isQuinnTextured() ? armor ??= material(item, {
      ...inputs, surfaceLight: { get value() { return inputs.surfaceLight.value * quinnPreset.brightness; } },
    }, maps) : surface;
  }
  if (item.kernel === "bands") {
    trackQuinnMaterial(surface, !!model.quinnMaps);
    stopStyle = observeQuinnStyle(bindSurface);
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
    update(time) {
      preview.update(time);
      if (stopStyle && version !== model.version) {
        version = model.version;
        bindSurface();
        trackQuinnMaterial(surface, !!model.quinnMaps);
      }
    },
    dispose() {
      stopStyle?.();
      preview.dispose();
      delete scene.userData.previewModel;
      root.removeFromParent();
      release();
    },
  };
}
