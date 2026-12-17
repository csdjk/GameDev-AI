// Integration probe. A runs the production studio. B/C use the same stage
// dimensions, lights and subjects with Three's native node material pipeline.
import * as T from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { nodeStage, pbrFinish } from "../rendering/node-stage";
import { createStudio } from "../catalog/studio";
import { createPreviewPrimitive } from "../catalog/preview-model";
import { sampleFinish } from "../urp/sample-finish";
import { createStudioCamera, stagePlacement } from "../rendering/stage";
import { resolveLayout } from "../rendering/layout";
import type { Device } from "../rendering/backend";
import type { State } from "./pipeline";
import { createEffect, effectLayout, type Case } from "./effects";

// First gallery material pilot. Reuse the actual sphere and GLSL hook for A.
// Keep the same three roughness bands and antialiased grooves in the TSL path.
function pbrSample(scene: T.Scene, modern: boolean) {
  const settings = { color: 0xd49c5b, roughness: 0.4, metalness: 0.5 };
  const mat = modern
    ? new MeshStandardNodeMaterial(settings)
    : new T.MeshStandardMaterial(settings);
  if (mat instanceof MeshStandardNodeMaterial) {
    pbrFinish(mat);
  } else sampleFinish(mat, "pbr");
  const geometry = createPreviewPrimitive("sphere");
  geometry.center();
  const model = new T.Mesh(geometry, mat);
  scene.add(model);
  return {
    model,
    update(_time: number, metalness: number) {
      mat.metalness = metalness;
    },
    dispose() {
      model.removeFromParent();
      geometry.dispose();
      mat.dispose();
    },
  };
}

export function studioPipeline(
  device: Device,
  id: Case | "pbr",
  w: number,
  h: number,
) {
  const route = device.route;
  const renderer = device.renderer;
  renderer.info.autoReset = false;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const scene = new T.Scene(),
    camera = createStudioCamera();
  const effect =
    id === "pbr"
      ? pbrSample(scene, route !== "A")
      : createEffect(scene, id, route !== "A");
  const layout = resolveLayout(
    effectLayout(id === "pbr" ? "stage" : id, effect.model),
  );
  if (!layout.standard) throw Error("Expected studio subject");
  const placement = stagePlacement(layout.motion, true, layout.groundY, {
    slug: id,
    hdr: true,
  });
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  let studio: { render(): void; dispose(): void };
  let settle: (() => Promise<void>) | undefined;
  if (device.route === "A") {
    const original = createStudio(device.renderer, scene, camera, id);
    original.attachSubject([effect.model], layout.motion, layout.groundY);
    original.resize(w, h);
    settle = original.settleEnvironment;
    studio = original;
  } else {
    effect.model.traverse((obj) => {
      if (obj instanceof T.Mesh && !obj.material.transparent) {
        obj.castShadow = true;
        obj.receiveShadow = !!obj.material.isMeshStandardMaterial;
      }
    });
    studio = nodeStage(device.renderer, scene, camera, placement, w, h);
  }
  function update({ time: t, angle, amount: value }: State) {
    const radius =
      id === "particles" || id === "rainbow" ? 6.6 : id === "pbr" ? 6 : 4.25;
    camera.position
      .set(Math.sin(angle), 0.34, Math.cos(angle))
      .normalize()
      .multiplyScalar(radius);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    effect.update(t, value);
  }
  return {
    async compile(state: State) {
      if (settle) await settle();
      update(state);
      await renderer.compileAsync(scene, camera);
    },
    render(state: State) {
      renderer.info.reset();
      update(state);
      studio.render();
    },
    dispose() {
      studio.dispose();
      effect.dispose();
    },
  };
}
