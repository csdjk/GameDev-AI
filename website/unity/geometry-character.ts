import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Item } from "./index-types";
import { createPreviewModel } from "../catalog/preview-model";
import { prepareMaterialStudy, toonPalette } from "./material-studies";
import type { PreviewModelId } from "../catalog/preview-model-options";
import { defaultUnityPreviewModel } from "../catalog/preview-model-policy";
import { createSurfacePresets, materialDescriptorKey, type SurfacePresetOption } from "../catalog/surface-presets";
import compositions from "../content/gallery-compositions.json";
import { dissolveOutline, dissolveSparks, styleGeometryPrimitive } from "./geometry-presentation";
import { createGeometrySurfacePoints } from "./geometry-surface-points";
import { cloudPointCount } from "./cloud-emission";
import { usesAnimatedGeometryCharacter, usesMaterialPreview } from "./material-preview-policy";
export { usesAnimatedGeometryCharacter } from "./material-preview-policy";

const primitiveKinds = ["GeometryShader1", "GeometryShader2", "GeometryShader3"];

// Both shield passes use ZTest Greater. An isolated swatch has no previous
// occluder depth and would only draw the ordinary textured pass.
function createCover(scene: T.Scene) {
  const geometry = new RoundedBoxGeometry(1,.56,.075,3,.018);
  const material = new T.MeshStandardMaterial({ color: 0x243449, roughness: .58, metalness: .18 });
  const wall = new T.Mesh(geometry, material);
  wall.name = "Occlusion reference";
  wall.userData.previewOccluder = true;
  wall.receiveShadow = true;
  scene.add(wall);
  return {
    fit(bounds: T.Box3) {
      const size = bounds.getSize(new T.Vector3());
      const height = Math.max(.1, size.y);
      wall.scale.set(Math.max(size.x*.82,height*.49),height,height);
      wall.rotation.set(0,.2,-.11);
      wall.position.set(-.17*height,.28*height,size.z*.5+.11*height);
    },
    dispose() { wall.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}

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
  const pointDissolve = item.name === "DissolveEdgeColorBlendFromPoint";
  const model = await createPreviewModel({ model: defaultUnityPreviewModel(item), tintByBone:toonPalette(item) });
  const needsCover = item.group === "OutLine" && /_Shield$/i.test(item.name);
  const visibility = scene.children.map(object => [object, object.visible] as const);
  for (const [object] of visibility) if (!(object instanceof T.Light)) object.visible = false;
  const root = new T.Group();
  root.name = "Shared material preview";
  root.userData.gallerySurfaceLayout = { sourceCount: new Set(selected).size };
  scene.add(root);
  const study = prepareMaterialStudy(scene, item, unique, root);
  const cover = needsCover ? createCover(scene) : undefined;
  scene.userData.previewModel = model.state;
  if (primitiveStudy) scene.userData.geometryAnimation = model.state;
  const pointGeometry = new T.BufferGeometry();
  const sparks = pointDissolve ? dissolveSparks(pointGeometry,unique[0]) : undefined;
  const outline = pointDissolve ? dissolveOutline(model.geometry, unique[0]) : undefined;
  let sampled: ReturnType<typeof createGeometrySurfacePoints> | undefined;
  const usesPoints = unique.some(material => material.userData.unityShader.adapter === "GeometryShader1");
  const standaloneCloud = primitiveStudy && item.name === "GeometryShader1" && usesPoints;
  let cloud: ReturnType<typeof styleGeometryPrimitive>;
  function bindGeometry() {
    outline?.bind(model.model === "quinn");
    if (sparks) {
      for (const key of ["position","normal","uv"])
        pointGeometry.setAttribute(key, model.geometry.getAttribute(key));
    }
    if (!usesPoints) return;
    sampled?.dispose();
    sampled = standaloneCloud ? createGeometrySurfacePoints(model.geometry, cloudPointCount, "area")
      : createGeometrySurfacePoints(model.geometry);
    pointGeometry.dispose();
    // The draw keeps its geometry identity. Write directly into its live attributes.
    for (const key of ["position", "normal"])
      pointGeometry.setAttribute(key, sampled.geometry.getAttribute(key));
  }
  bindGeometry();
  const cells: T.Group[] = [];
  for (const material of unique) {
    const kind = material.userData.unityShader.adapter;
    const cell = new T.Group();
    cell.name = material.name || kind || item.name;
    if (primitiveStudy && primitiveKinds.includes(kind)) {
      cloud = styleGeometryPrimitive(material, kind, standaloneCloud);
      if (cloud) scene.userData.surfaceCloudTime = cloud.time;
    }
    const draw = new T.Mesh(kind === "GeometryShader1" ? pointGeometry : model.geometry, material);
    draw.name = "Preview surface / " + (kind || material.name || item.name);
    draw.frustumCulled = false;
    draw.renderOrder = 1;
    cell.add(draw);
    if (outline && !cells.length) cell.add(outline.hull);
    if (sparks && !cells.length) cell.add(sparks);
    if (study.reference && !cells.length) {
      const reference = new T.Mesh(model.geometry,study.reference);
      reference.renderOrder = draw.renderOrder;
      cell.add(reference);
    }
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
    study.frame?.show(model.model==="plane");
    if (cloud) {
      cloud.emission.reset();
      const size = bounds.getSize(new T.Vector3());
      cloud.span.value = Math.max(.001, size.x, size.y, size.z);
    }
    cover?.fit(bounds);
    const spacing = Math.max(1.8, bounds.max.x - bounds.min.x + .38);
    if (study.reference) {
      cells[0].children[0].position.x = spacing/2;
      cells[0].children[1].position.x = -spacing/2;
    }
    const centerX = (bounds.min.x + bounds.max.x) * .5;
    const centerZ = (bounds.min.z + bounds.max.z) * .5;
    cells.forEach((cell, index) => {
      cell.visible = comparison || index === activeIndex;
      cell.position.set((comparison ? (index - (cells.length - 1) / 2) * spacing : 0) - centerX,
        -bounds.min.y, -centerZ);
      if (cloud) cloud.origin.value.copy(cell.position);
    });
    framingVersion++;
  }
  function synchronize() {
    if (model.version === modelVersion) return;
    if (model.geometry.getAttribute("position") !== previousPosition) {
      previousPosition = model.geometry.getAttribute("position");
      bindGeometry();
    }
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
    rotationTarget: study.reference || comparison && cells.length > 1 ? undefined : root,
    cloud,
    presets,
    presetMaterials: presets ? unique : [],
    controls: model.controls,
    // A hair tip moves along a unit face normal, scaled by noise in [0, 1].
    // Its range is independent of the mesh envelope used for the authored view.
    get focusPadding() {
      const material = unique[activeIndex];
      if (material.userData.unityShader.adapter !== "Geometry_hair") return 0;
      const length = Number(material.uniforms._Length?.value);
      return Number.isFinite(length) ? Math.abs(length) : 0;
    },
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
      if (model.update(time, standaloneCloud || sparks ? "surface" : "full")) sampled?.update();
      outline?.update();
      if (cloud) {
        cloud.time.value = time;
        const q = root.quaternion;
        cloud.emission.update(time, 2 * Math.atan2(q.y, q.w), cloud.origin.value, cloud.span.value,
          pointGeometry.getAttribute("position") as T.BufferAttribute);
      }
    },
    reset() { model.reset(); sampled?.update(); cloud?.emission.reset(); },
    prepareFraming() {
      root.traverse(object => {
        if (!(object instanceof T.Mesh || object instanceof T.Points || object instanceof T.Line)) return;
        if (object.userData.studyBackdrop || !object.geometry.getAttribute("position")) return;
        const extra = Math.max(0, ...(comparison ? unique : [unique[activeIndex]]).map(padding));
        object.geometry.boundingBox = model.bounds.clone().expandByScalar(extra);
        object.geometry.boundingSphere = object.geometry.boundingBox.getBoundingSphere(new T.Sphere());
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      cloud?.emission.dispose();
      cover?.dispose();
      study.dispose();
      sparks?.material.dispose();
      outline?.dispose();
      sampled?.dispose(); pointGeometry.dispose(); model.dispose();
      for (const [object, value] of visibility) object.visible = value;
      delete scene.userData.geometryAnimation;
      delete scene.userData.surfaceCloudTime;
      delete scene.userData.previewModel;
    },
  };
}
