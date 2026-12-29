import * as T from "three";
import { bindQuinnMaterial, quinnMaterial } from "../../skills/instanced-grass/src/quinn-npr";
import { createPreviewModel } from "../catalog/preview-model";
import { defaultUrpPreviewModel } from "../catalog/preview-model-policy";
import { createSurfacePresets, type SurfacePresetOption } from "../catalog/surface-presets";
import { usesUrpPreviewModel } from "../catalog/preview-inputs";
export { usesUrpPreviewModel } from "../catalog/preview-inputs";
import type { UrpEntry } from "./catalog";

export async function installUrpPreviewModel(root: T.Group, item: UrpEntry, fillLight?: T.IUniform<number>) {
  if (!usesUrpPreviewModel(item)) return;
  root.updateWorldMatrix(true, true);
  const targets: T.Mesh[] = [];
  root.traverse(object => { if (object instanceof T.Mesh) targets.push(object); });
  if (!targets.length) return;
  const originals = new Map(targets.map(mesh => [mesh, mesh.geometry]));
  // An outline's fill/stencil/hull or a fur's base/shells share one subject.
  // Separate material presets retain separate copies, including fixed-hue glints.
  const slots = new Map<string, T.Mesh[]>();
  for (const mesh of targets) {
    const key = mesh.geometry.uuid + ":" + mesh.matrixWorld.elements.map(v => v.toFixed(7)).join(",");
    const slot = slots.get(key) ?? [];
    slot.push(mesh);
    slots.set(key, slot);
  }
  const model = await createPreviewModel({ model: defaultUrpPreviewModel(item) });
  root.traverse(object => {
    if (object === root) return;
    object.position.set(0, 0, 0);
    object.quaternion.identity();
    object.scale.set(1, 1, 1);
    object.updateMatrix();
  });
  for (const mesh of targets) {
    mesh.geometry = model.geometry;
    mesh.frustumCulled = false;
  }
  // A cell is one subject, not one draw. Preserve the companion passes.
  const spatial = item.kernel === "probe";
  root.userData.gallerySurfaceLayout = { sourceCount: slots.size, spatial };
  const signatures = new Set<string>();
  const cells = [...slots.values()].filter(meshes => {
    if (spatial) return true;
    const signature = meshes.flatMap(mesh => Array.isArray(mesh.material) ? mesh.material : [mesh.material])
      .map(mat => mat.uuid).join(":");
    if (signatures.has(signature)) { meshes.forEach(mesh => mesh.visible = false); return false; }
    signatures.add(signature); return true;
  });
  let activeIndex = 0;
  const options: SurfacePresetOption[] = cells.map((meshes, index) => {
    if (item.kernel === "glint") {
      const fixed = (meshes[0].material as T.ShaderMaterial).defines?.FIXED_HUES;
      return { id: "sample-" + index, en: fixed ? "Fixed hues" : "Rainbow glints", zh: fixed ? "固定色闪片" : "虹彩闪片" };
    }
    const colors = ["Gold", "Steel blue", "Ivory", "Bronze", "Silver"];
    const chinese = ["金色", "钢蓝", "象牙白", "青铜", "银灰"];
    if (["pbr", "cubeblur", "lookdev"].includes(item.kernel))
      return { id: "sample-" + index, en: colors[index] ?? "Preset " + (index + 1), zh: chinese[index] ?? "预设 " + (index + 1) };
    return { id: "sample-" + index, en: "Preset " + (index + 1), zh: "预设 " + (index + 1) };
  });
  const presets = !spatial && cells.length > 1 ? createSurfacePresets(options, index => {
    activeIndex = index; version = -1; layout();
  }, false) : undefined;
  // Outline studies own their stencil and silhouette. Only the fill
  // follows the subject, including switches back to primitives.
  const fill = item.kernel === "outline" ? targets.find(m => m.material instanceof T.MeshStandardMaterial) : undefined;
  const originalFill = fill?.material;
  const quinnFill = fill ? quinnMaterial() : undefined;
  if (quinnFill && fillLight) {
    const neutral = quinnFill.color.clone();
    quinnFill.onBeforeRender = () => {
      if (model.quinnMaps) quinnFill.color.setScalar(fillLight.value);
      else quinnFill.color.copy(neutral).multiplyScalar(fillLight.value);
    };
  }
  const bounds = new T.Box3();
  const offset = new T.Vector3();
  const box = new T.Box3();
  let version = -1;
  function layout() {
    if (version === model.version) return;
    version = model.version;
    if (fill && originalFill && quinnFill) {
      bindQuinnMaterial(quinnFill, model.quinnMaps);
      fill.material = model.model === "quinn" ? quinnFill : originalFill;
    }
    const padding = item.kernel === "fur" ? .3 : item.kernel === "outline" ? .13 : 0;
    const size = model.bounds.getSize(new T.Vector3());
    const spacing = Math.max(1.4, size.x + .34 + padding * 2);
    const centerX = (model.bounds.min.x + model.bounds.max.x) / 2;
    const centerZ = (model.bounds.min.z + model.bounds.max.z) / 2;
    bounds.makeEmpty();
    cells.forEach((meshes, index) => {
      const visible = spatial || index === activeIndex;
      offset.set((spatial ? (index - (cells.length - 1) / 2) * spacing : 0) - centerX, -model.bounds.min.y, -centerZ);
      for (const mesh of meshes) {
        mesh.visible = visible;
        mesh.position.copy(offset);
        mesh.updateMatrix();
        // Instanced fur bounds cache must follow the replaced source geometry.
        if (mesh instanceof T.InstancedMesh) {
          mesh.boundingBox = null;
          mesh.boundingSphere = null;
        }
      }
      if (visible) bounds.union(box.copy(model.bounds).expandByScalar(padding).translate(offset));
    });
    root.updateWorldMatrix(true, true);
  }
  presets?.selectRequested();
  layout();
  return {
    model,
    surface: targets[0],
    presets,
    bounds,
    update(time: number) { model.update(time, item.kernel === "fur" ? "surface" : "full"); layout(); },
    dispose() {
      // Existing effect disposal owns the old source geometries; the controller
      // alone owns its shared replacement buffer.
      for (const [mesh, geometry] of originals) mesh.geometry = geometry;
      if (fill && originalFill) fill.material = originalFill;
      quinnFill?.dispose();
      model.dispose();
    },
  };
}
