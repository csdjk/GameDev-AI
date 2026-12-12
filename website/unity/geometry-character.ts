import * as T from "three";
import type { Item } from "./index-types";
import { createPreviewModel } from "../catalog/preview-model";
import type { PreviewModelId } from "../catalog/preview-model-options";
import { defaultUnityPreviewModel } from "../catalog/preview-model-policy";
import { createSurfacePresets, materialDescriptorKey, type SurfacePresetOption } from "../catalog/surface-presets";
import compositions from "../content/gallery-compositions.json";
import { styleGeometryPrimitive } from "./geometry-presentation";
import { createGeometrySurfacePoints } from "./geometry-surface-points";
import { usesAnimatedGeometryCharacter, usesMaterialPreview } from "./material-preview-policy";
export { usesAnimatedGeometryCharacter } from "./material-preview-policy";

const primitiveKinds = ["GeometryShader1", "GeometryShader2", "GeometryShader3"];

/** Keep the material objects and their uniform bindings while changing the input surface. */
export async function createMaterialPreview(scene: T.Scene, item: Item, materials: Iterable<T.Material>) {
  if (!usesMaterialPreview(item)) return;
  const primitiveStudy = usesAnimatedGeometryCharacter(item);
  const visible = new Set<T.Material>();
  scene.traverseVisible(object => {
    if (object instanceof T.Mesh)
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) visible.add(material);
  });
  let selected = [...materials].filter((material): material is T.ShaderMaterial => {
    if (!(material instanceof T.ShaderMaterial)) return false;
    const metadata = material.userData.unityShader;
    if (!metadata || (primitiveStudy && !primitiveKinds.includes(metadata.adapter))) return false;
    if (item.kind === "shader" && metadata.id !== item.id &&
        material.userData.unity?.shaderPath !== item.path) return false;
    return true;
  });
  const shown = selected.filter(material => visible.has(material));
  if (shown.length && !primitiveStudy) selected = shown;
  const unique = primitiveStudy
    ? [...new Map(selected.map(material => [material.userData.unityShader.adapter, material])).values()]
    : [...new Map(selected.map(material => [materialDescriptorKey(material.userData.unity) ?? material.uuid, material])).values()];
  if (!unique.length) return;
  if (primitiveStudy) unique.sort((a, b) =>
    primitiveKinds.indexOf(a.userData.unityShader.adapter) - primitiveKinds.indexOf(b.userData.unityShader.adapter));
  const model = await createPreviewModel({ model: defaultUnityPreviewModel(item) });
  const visibility = scene.children.map(object => [object, object.visible] as const);
  for (const [object] of visibility) if (!(object instanceof T.Light)) object.visible = false;
  const root = new T.Group();
  root.name = "Shared material preview";
  root.userData.gallerySurfaceLayout = { sourceCount: new Set(selected).size };
  scene.add(root);
  scene.userData.previewModel = model.state;
  if (primitiveStudy) scene.userData.geometryAnimation = model.state;
  const pointGeometry = new T.BufferGeometry();
  let sampled: ReturnType<typeof createGeometrySurfacePoints> | undefined;
  const usesPoints = unique.some(material => material.userData.unityShader.adapter === "GeometryShader1");
  function rebuildPoints() {
    if (!usesPoints) return;
    sampled?.dispose();
    sampled = createGeometrySurfacePoints(model.geometry);
    pointGeometry.dispose();
    pointGeometry.copy(sampled.geometry);
  }
  function updatePoints() {
    if (!sampled) return;
    sampled.update();
    for (const key of ["position", "normal"]) {
      const target = pointGeometry.getAttribute(key) as T.BufferAttribute;
      target.array.set(sampled.geometry.getAttribute(key).array);
      target.needsUpdate = true;
    }
  }
  rebuildPoints();
  const cells: T.Group[] = [];
  for (const material of unique) {
    const kind = material.userData.unityShader.adapter;
    const cell = new T.Group();
    cell.name = material.name || kind || item.name;
    if (primitiveStudy && primitiveKinds.includes(kind)) styleGeometryPrimitive(material, kind);
    const draw = new T.Mesh(kind === "GeometryShader1" ? pointGeometry : model.geometry, material);
    draw.name = "Preview surface / " + (kind || material.name || item.name);
    draw.frustumCulled = false;
    draw.renderOrder = 1;
    cell.add(draw);
    root.add(cell);
    cells.push(cell);
  }
  let framingVersion = 0, modelVersion = -1, previousPosition = model.geometry.getAttribute("position"), lastPadding = -1;
  const comparison = Object.hasOwn(compositions, "unity:" + item.id);
  let activeIndex = 0;
  function padding(material: T.ShaderMaterial) {
    const kind = material.userData.unityShader?.adapter ?? "";
    if (!/^(GeometryShader[34]|Geometry_hair)$/.test(kind)) return 0;
    const value = Number(material.uniforms._Power?.value);
    return Number.isFinite(value) ? Math.abs(value) : 0;
  }
  function layout() {
    const bounds = model.bounds;
    const spacing = Math.max(1.8, bounds.max.x - bounds.min.x + .38);
    const centerX = (bounds.min.x + bounds.max.x) * .5;
    const centerZ = (bounds.min.z + bounds.max.z) * .5;
    cells.forEach((cell, index) => {
      cell.visible = comparison || index === activeIndex;
      cell.position.set((comparison ? (index - (cells.length - 1) / 2) * spacing : 0) - centerX,
        -bounds.min.y, -centerZ);
    });
    framingVersion++;
  }
  function synchronize() {
    if (model.version === modelVersion) return;
    if (model.geometry.getAttribute("position") !== previousPosition) { previousPosition = model.geometry.getAttribute("position"); rebuildPoints(); }
    modelVersion = model.version;
    layout();
  }
  const options: SurfacePresetOption[] = unique.map((material, index) => {
    const source = material.userData.unity;
    const name = source?.name || material.name || "Material " + (index + 1);
    const group = source?.id ? name + " · " + source.id.slice(0, 6) : undefined;
    return { id: source?.id || "material-" + index, en: name, zh: name, group };
  });
  const presets = !comparison && options.length > 1 ? createSurfacePresets(options, index => {
    activeIndex = index; layout();
  }) : undefined;
  synchronize();
  let disposed = false;
  return {
    model,
    presets,
    presetMaterials: presets ? unique : [],
    controls: model.controls,
    get framingVersion() {
      synchronize();
      const nextPadding = Math.max(0, ...(comparison ? unique : [unique[activeIndex]]).map(padding));
      if (nextPadding !== lastPadding) { lastPadding = nextPadding; framingVersion++; }
      return framingVersion;
    },
    creditURL: import.meta.env.BASE_URL + "models/Quinn-SOURCE.md",
    setModel(value: PreviewModelId) { model.setModel(value); synchronize(); },
    update(time: number) {
      synchronize();
      if (model.update(time)) updatePoints();
    },
    reset() { model.reset(); updatePoints(); },
    prepareFraming() {
      root.traverse(object => {
        if (!(object instanceof T.Mesh || object instanceof T.Points || object instanceof T.Line)) return;
        if (!object.geometry.getAttribute("position")) return;
        const extra = Math.max(0, ...(comparison ? unique : [unique[activeIndex]]).map(padding));
        object.geometry.boundingBox = model.bounds.clone().expandByScalar(extra);
        object.geometry.boundingSphere = object.geometry.boundingBox.getBoundingSphere(new T.Sphere());
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      sampled?.dispose(); pointGeometry.dispose(); model.dispose();
      for (const [object, value] of visibility) object.visible = value;
      delete scene.userData.geometryAnimation;
      delete scene.userData.previewModel;
    },
  };
}
