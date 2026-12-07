import * as T from "three";
import { createStudioCamera } from "../catalog/studio";
import type { Item } from "./index-types";
import type { SceneResources } from "./viewer";
import type { UnityMaterial } from "../unity-assets/types";

type Surface = T.Mesh | T.Points | T.Line;

function materialMatches(mesh: T.Mesh, item: Item) {
  return (
    item.kind === "shader" &&
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some(
      (m) =>
        (m.userData.unity as UnityMaterial | undefined)?.shaderPath ===
        item.path,
    )
  );
}

export function sampleGeometry(source: string) {
  if (/head|skin|SSS|character|robot|unitychan/i.test(source))
    return new T.CapsuleGeometry(0.55, 0.75, 20, 64);
  if (
    /plane|billboard|sheet|flag|ripple|wave|water|grass|height|uv|flowmap|sprite|terrain|parallax/i.test(
      source,
    )
  )
    return new T.PlaneGeometry(1.9, 1.45, 64, 48);
  if (/cube|block|voxel|triplanar|box/i.test(source))
    return new T.BoxGeometry(1.45, 1.45, 1.45, 12, 12, 12);
  if (/metal|reflect|fresnel|matcap|dissolve|outline|rim/i.test(source))
    return new T.TorusKnotGeometry(0.61, 0.21, 112, 20);
  return new T.SphereGeometry(0.85, 64, 44);
}

// Keep source geometry, physics and shader coordinates in their original units.
// Replace only unavailable model inputs and plain set dressing.
export function prepareSubjects(
  data: SceneResources,
  item: Item,
  notes: string[],
) {
  const generated: (T.BufferGeometry | T.Material)[] = [];
  const outlineLesson = /^OutLine_(PostProcess|DepthShield)$/.test(item.name);
  const withheld = new Set(
    data.manifest.withheld?.map((asset) => asset.source),
  );
  data.scene.traverse((object) => {
    if (
      object instanceof T.AmbientLight ||
      object instanceof T.HemisphereLight ||
      object instanceof T.DirectionalLight ||
      object.name === "Unity orthographic sky"
    )
      object.visible = false;
  });
  data.scene.background = null;
  data.scene.fog = null;
  for (const [index, group] of data.nodes.entries()) {
    const node = data.manifest.nodes[index];
    if (
      node.enabled &&
      !node.mesh &&
      node.meshSource &&
      withheld.has(node.meshSource)
    ) {
      let mat = node.materials
        .map((id) => data.materials.get(id))
        .find(Boolean);
      if (!mat) continue;
      const silhouette = outlineLesson && /^Jan_000_/.test(node.name);
      const body = node.name.endsWith("_Body"),
        face = node.name.endsWith("_Face");
      const geometry = silhouette
        ? body
          ? new T.CapsuleGeometry(0.29, 0.61, 12, 40)
          : new T.SphereGeometry(face ? 0.215 : 0.21, 32, 20)
        : sampleGeometry(node.meshSource);
      if (silhouette) {
        mat = new T.MeshStandardMaterial({
          color: body ? 0x55768b : face ? 0xbd957d : 0x30353d,
          roughness: 0.58,
        });
        generated.push(mat);
      }
      if (geometry instanceof T.PlaneGeometry) geometry.rotateX(-Math.PI / 2);
      const model = new T.Mesh(geometry, mat);
      model.name = node.name;
      model.userData.unity = node;
      model.layers.set(node.layer);
      // Imported FBX scale can be 0.01 or 100. Present the reusable sample in world units.
      const scale = group.getWorldScale(new T.Vector3());
      model.scale.set(
        1 / (Math.abs(scale.x) || 1),
        1 / (Math.abs(scale.y) || 1),
        1 / (Math.abs(scale.z) || 1),
      );
      if (silhouette) {
        model.quaternion
          .copy(group.getWorldQuaternion(new T.Quaternion()))
          .invert();
        const at = group.getWorldPosition(new T.Vector3());
        at.y += body ? 0.63 : face ? 1.41 : 1.54;
        if (!body && !face) model.scale.y *= 0.58;
        model.position.copy(group.worldToLocal(at));
      }
      group.add(model);
      generated.push(geometry);
    }
    for (const child of group.children) {
      if (
        !(child instanceof T.Mesh) ||
        !child.userData.unity ||
        !/^(?:scene\s*)?(?:plane|ground|floor)(?:\s*\(\d+\))?$/i.test(
          node.name,
        ) ||
        node.terrain ||
        node.behaviours.some((v) => v.enabled && /\.cs$/i.test(v.source))
      )
        continue;
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      // Preserve painted terrain, pass receivers, displaced geometry and textured surfaces.
      if (
        materials.some((m) => {
          const def = m.userData.unity as UnityMaterial | undefined;
          return (
            def?.shaderPath.startsWith("Assets/") ||
            def?.textures.some((t) => t.id)
          );
        })
      )
        continue;
      const b = new T.Box3().setFromObject(child),
        s = b.getSize(new T.Vector3());
      if (s.x > 0.01 && s.z > 0.01 && s.y < Math.min(s.x, s.z) * 0.03)
        child.visible = false;
    }
  }
  if (generated.length)
    notes.push(
      "Studio sample geometry displays the material where original model data is unavailable.",
    );
  if (item.kind === "shader") {
    const matches: T.Mesh[] = [];
    data.scene.traverse((n) => {
      if (n instanceof T.Mesh && materialMatches(n, item)) matches.push(n);
    });
    // Some teaching scenes store alternative materials on disabled examples. Select the requested one.
    if (matches.length) {
      const alreadyVisible = new Set<T.Object3D>();
      data.scene.traverseVisible((n) => alreadyVisible.add(n));
      if (!matches.some((m) => alreadyVisible.has(m))) {
        for (let n: T.Object3D | null = matches[0]; n; n = n.parent)
          n.visible = true;
      }
    }
  }
  return () => generated.forEach((g) => g.dispose());
}

export function studyFrame(
  scene: T.Scene,
  item: Item,
  authored?: T.Camera | null,
  aspect = 16 / 9,
) {
  scene.updateMatrixWorld(true);
  const all: { object: Surface; bounds: T.Box3; specific: boolean }[] = [];
  const candidates = new Set<T.Object3D>();
  scene.traverseVisible((n) => candidates.add(n));
  // Some command buffers draw a disabled Renderer explicitly after the beauty pass.
  scene.traverse((n) => {
    if (n.userData.commandSubject) candidates.add(n);
  });
  candidates.forEach((n) => {
    if (!(n instanceof T.Mesh || n instanceof T.Points || n instanceof T.Line))
      return;
    if (
      n.name === "Unity orthographic sky" ||
      !n.geometry?.getAttribute("position")?.count
    )
      return;
    if (authored && !(n.layers.mask & authored.layers.mask)) return;
    const bounds = new T.Box3();
    if (n instanceof T.InstancedMesh) {
      n.computeBoundingBox();
      if (n.boundingBox) bounds.copy(n.boundingBox).applyMatrix4(n.matrixWorld);
    } else {
      if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
      if (n.geometry.boundingBox)
        bounds.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld);
    }
    if (
      bounds.isEmpty() ||
      ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)
    )
      return;
    all.push({
      object: n,
      bounds,
      specific: n instanceof T.Mesh && materialMatches(n, item),
    });
  });
  let visible = all;
  if (authored) {
    authored.updateWorldMatrix(true, false);
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        authored.projectionMatrix,
        authored.matrixWorldInverse,
      ),
    );
    const inView = all.filter((s) => frustum.intersectsBox(s.bounds));
    if (inView.length) visible = inView;
  }
  const selected = all.filter((s) => s.specific);
  const subjects = selected.length ? selected : visible;
  const bounds = new T.Box3();
  subjects.forEach((s) => bounds.union(s.bounds));
  if (bounds.isEmpty())
    bounds.set(new T.Vector3(-1, -0.9, -1), new T.Vector3(1, 0.9, 1));
  const target = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3());
  const extent = Math.max(0.035, size.x, size.y, size.z);
  const direction = new T.Vector3(2.6, 1.7, 3.4).normalize();
  if (
    authored &&
    (Math.min(size.x, size.z) < 0.16 * extent ||
      item.group === "ScreenEffect" ||
      /^OutLine_(PostProcess|DepthShield)$/.test(item.name))
  ) {
    authored.getWorldDirection(direction).negate();
    if (/^OutLine_(PostProcess|DepthShield)$/.test(item.name))
      direction.applyAxisAngle(new T.Vector3(0, 1, 0), 0.85);
    direction.y = Math.max(0.12, direction.y);
    direction.normalize();
  }
  const camera = createStudioCamera();
  camera.aspect = aspect;
  camera.layers.mask = authored?.layers.mask ?? 1;
  camera.layers.enable(0);
  camera.userData = { ...authored?.userData };
  camera.near = Math.max(0.0001, extent / 500);
  camera.far = Math.max(40, extent * 120);
  let distance =
    item.group === "ShaderToy" ? 0.18 : Math.max(0.18, extent * 1.75);
  const right = new T.Vector3().crossVectors(camera.up, direction).normalize();
  const up = new T.Vector3().crossVectors(direction, right);
  const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
  const fit = (v: T.Vector3) => {
    const reach = Math.max(
      Math.abs(v.dot(up)) / (tan * 0.78),
      Math.abs(v.dot(right)) / (tan * aspect * 0.8),
    );
    distance = Math.max(distance, v.dot(direction) + reach);
  };
  if (item.group === "ShaderToy") {
    // A rotated thin display occupies only a small diagonal slice of its world-space box.
    const point = new T.Vector3();
    for (const { object } of subjects) {
      const positions = object.geometry.getAttribute("position");
      for (let i = 0; i < positions.count; i++)
        fit(
          point
            .fromBufferAttribute(positions, i)
            .applyMatrix4(object.matrixWorld)
            .sub(target),
        );
    }
  } else {
    for (const x of [-0.5, 0.5])
      for (const y of [-0.5, 0.5])
        for (const z of [-0.5, 0.5])
          fit(new T.Vector3(size.x * x, size.y * y, size.z * z));
  }
  if (/depth|reconstruct|scan/i.test(item.group + " " + item.name))
    camera.far = Math.max(0.3, distance + extent * 1.55);
  camera.updateProjectionMatrix();
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return {
    camera,
    target,
    bounds,
    objects: subjects.map((s) => s.object),
    distance,
  };
}
