import * as T from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import type { UrpEntry } from "./catalog";
import type { PreviewEffect } from "../rendering/effect";
import { installUrpPreviewModel } from "./preview-model";
import { tuningControls } from "./tuning";

// The same subject, material slots, animation and controls serve both renderers.
export async function createPbrPreview(
  scene: T.Scene,
  item: UrpEntry,
  material: () => T.MeshStandardMaterial | MeshStandardNodeMaterial,
): Promise<PreviewEffect> {
  const root = new T.Group();
  root.name = item.title.en;
  const colors = [0xd49c5b, 0x6297bc, 0xddcfb1];
  const samples = colors.map((color, i) => {
    const m = material();
    m.color.setHex(color);
    const mesh = new T.Mesh(new T.BufferGeometry(), m);
    mesh.position.set((i - 1) * 0.4 * 2.05, 0, Math.cos(i * 1.7) * 0.09);
    root.add(mesh);
    return { material: m, geometry: mesh.geometry };
  });
  function releaseSamples() {
    for (const { geometry, material } of samples) {
      geometry.dispose();
      material.dispose();
    }
  }
  const preview = await installUrpPreviewModel(root, item).catch(error => {
    releaseSamples();
    throw error;
  });
  if (!preview) {
    releaseSamples();
    throw Error("PBR preview model missing");
  }
  scene.add(root);
  scene.userData.previewModel = preview.model.state;
  const tint = new T.Color();
  const defaults = Object.fromEntries(
    tuningControls(item.kernel, item.variant).map((c) => [c.key, c.default]),
  );
  return {
    orbitAnchor: root,
    rotationTarget: root,
    layout: { kind: "grounded", motion: preview.bounds, supportY: 0 },
    previewModel: preview.model,
    previewBounds: () => preview.bounds,
    surfacePresets: preview.presets,
    set(values) {
      if (typeof values.sampleTint === "string") tint.set(values.sampleTint);
      const n = Number(values.strength);
      const amount = Number.isFinite(n) ? T.MathUtils.clamp(n, 0, 1) : 0.7;
      const light = Number(values.surfaceLight ?? defaults.surfaceLight);
      const bias = Number(values.roughnessBias ?? defaults.roughnessBias);
      samples.forEach(({ material: m }, i) => {
        const t = i / (samples.length - 1);
        m.color.setHex(colors[i]).multiplyScalar(light).multiply(tint);
        m.metalness = item.variant === 1 ? t : amount;
        const roughness =
          item.variant === 0 ? 0.4 : Math.max(0.02, amount * (1 - 0.68 * t));
        m.roughness = T.MathUtils.clamp(roughness + bias, 0.015, 1);
      });
    },
    update: preview.update,
    dispose() {
      preview.dispose();
      delete scene.userData.previewModel;
      root.removeFromParent();
      releaseSamples();
    },
  };
}
