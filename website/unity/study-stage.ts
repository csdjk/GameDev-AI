import * as T from "three";
import { sampleTexture } from "./sample-texture";
import { createStudioCamera } from "../catalog/studio";
import { bindCharacterAtlas, characterAtlas, studyCharacterMesh } from "./study-character";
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
  const generated: (T.BufferGeometry | T.Texture)[] = [];
  const replacedFloors: T.Mesh[] = [];
  let avatarAtlas: T.Texture | undefined, avatarColor: T.Texture | undefined;
  const withheld = new Set(
    data.manifest.withheld?.map((asset) => asset.source),
  );
  const samples = new Map<string, T.Texture>();
  for (const material of data.materials.values()) {
    const def = material.userData.unity as UnityMaterial | undefined;
    if (!(material instanceof T.ShaderMaterial) || !def ||
        !/\/ViewSampleTexture\/|\/Shader2D\/OutLine\//i.test(def.shaderPath)) continue;
    const slot = def.textures.find(input => input.name === "_MainTex");
    if (!slot?.id || !withheld.has(slot.source) || data.textures.has(slot.id) || !material.uniforms._MainTex) continue;
    let texture = samples.get(slot.id);
    if (!texture) {
      texture = sampleTexture(slot.name, def.shaderPath);
      samples.set(slot.id, texture);
      generated.push(texture);
    }
    material.uniforms._MainTex.value = texture;
    const size = material.uniforms._MainTex_TexelSize;
    const { width, height } = texture.image as { width: number; height: number };
    if (size) size.value = new Float32Array([1 / width, 1 / height, width, height]);
  }
  if (samples.size) notes.push("A studio sample supplies the missing color or sprite coverage texture.");
  const sourceLights: T.Light[] = [];
  data.scene.traverseVisible(object => {
    if (object instanceof T.Light && object.userData.unity?.light?.enabled)
      sourceLights.push(object);
  });
  data.scene.userData.unityPreviewLights = sourceLights;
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
      const materials = node.materials.map(id => data.materials.get(id)).filter((material): material is T.Material => !!material);
      if (!materials.length) continue;
      const jan = /^Jan_000_(Body|Face|Hair)$/.test(node.name);
      const posed = /\/TS_ATTACK03\.FBX$/i.test(node.meshSource) && /^OBJ_(BODY|Sword_0[12])$/.test(node.name);
      const character = jan || posed ? studyCharacterMesh(group, materials) : undefined;
      if (character) {
        if (jan && !avatarAtlas) {
          avatarAtlas = characterAtlas();
          avatarColor = avatarAtlas.clone();
          avatarColor.colorSpace = T.SRGBColorSpace;
          avatarColor.needsUpdate = true;
          generated.push(avatarAtlas, avatarColor);
        }
        if (avatarAtlas && avatarColor && jan) {
          for (const material of materials) bindCharacterAtlas(material, data.textures, avatarAtlas, avatarColor);
        }
        character.name = node.name;
        character.layers.set(node.layer);
        character.userData.unity = node;
        group.add(character);
        generated.push(character.geometry);
        continue;
      }
      const geometry = sampleGeometry(node.meshSource);
      if (geometry instanceof T.PlaneGeometry) geometry.rotateX(-Math.PI / 2);
      const model = new T.Mesh(geometry, materials[0]);
      model.name = node.name;
      model.userData.unity = node;
      model.layers.set(node.layer);
      // Imported FBX scale can be 0.01 or 100. Present a generic sample in world units.
      const scale = group.getWorldScale(new T.Vector3());
      model.scale.set(
        1 / (Math.abs(scale.x) || 1),
        1 / (Math.abs(scale.y) || 1),
        1 / (Math.abs(scale.z) || 1),
      );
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
      if (child.visible && s.x > 0.01 && s.z > 0.01 && s.y < Math.min(s.x, s.z) * 0.03) {
        replacedFloors.push(child);
        child.visible = false;
      }
    }
  }
  if (generated.some(resource => resource instanceof T.BufferGeometry))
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
  data.scene.userData.unityReplacedFloors = replacedFloors;
  return () => {
    delete data.scene.userData.unityReplacedFloors;
    generated.forEach((g) => g.dispose());
  };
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
  const sourceView = authored instanceof T.PerspectiveCamera || authored instanceof T.OrthographicCamera
    ? authored : undefined;
  if (sourceView) {
    sourceView.updateWorldMatrix(true, false);
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        sourceView.projectionMatrix,
        sourceView.matrixWorldInverse,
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
  const filmSample = !authored && item.kind === "shader" && item.group === "FilmInterference";
  const direction = (filmSample ? new T.Vector3(.25, .13, 1) : new T.Vector3(2.6, 1.7, 3.4)).normalize();
  const camera = createStudioCamera();
  camera.aspect = aspect;
  camera.layers.mask = authored?.layers.mask ?? 1;
  camera.layers.enable(0);
  camera.userData = { ...authored?.userData };
  camera.near = Math.max(0.0001, extent / 500);
  camera.far = Math.max(40, extent * 120);

  if (sourceView && subjects.length) {
    // View-dependent shaders, outlines, and image plates need their original line of sight.
    // Orbit about a point on that ray to preserve off-centre compositions on the first frame.
    sourceView.getWorldDirection(direction).negate();
    const eye = sourceView.getWorldPosition(new T.Vector3());
    const depth = eye.clone().sub(target).dot(direction);
    const screen = new T.Box2();
    const point = new T.Vector3(), xy = new T.Vector2();
    const corners = Array.from({ length: 8 }, () => new T.Vector3());
    const project = (v: T.Vector3) => {
      point.copy(v).applyMatrix4(sourceView.projectionMatrix);
      screen.expandByPoint(xy.set(point.x, point.y));
    };
    for (const { bounds } of subjects) {
      for (let i = 0; i < 8; i++) {
        const v = corners[i].set(i & 1 ? bounds.max.x : bounds.min.x,
          i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z)
          .applyMatrix4(sourceView.matrixWorldInverse);
        if (-v.z >= sourceView.near && -v.z <= sourceView.far) project(v);
      }
      // A long mip-map runway can cross the whole viewport with every corner outside
      // the clipping range. Include edge intersections with both camera depth planes.
      for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) {
        if (i & bit) continue;
        const a = corners[i], b = corners[i | bit];
        for (const z of [-sourceView.near, -sourceView.far]) {
          if ((a.z < z) === (b.z < z)) continue;
          project(point.lerpVectors(a, b, (z - a.z) / (b.z - a.z)));
        }
      }
    }
    screen.intersect(new T.Box2(new T.Vector2(-1, -1), new T.Vector2(1, 1)));
    const span = screen.getSize(xy);
    // The default Unity camera may see only the culled underside of a horizontal lesson plane.
    const underneath = size.y < extent * .035 && eye.y <= bounds.min.y;
    if (!underneath && !screen.isEmpty() && Math.max(span.x, span.y) >= .76 && depth > sourceView.near && direction.y >= -.12) {
      target.copy(eye).addScaledVector(direction, -depth);
      const orthographic = sourceView instanceof T.OrthographicCamera;
      if (!orthographic) camera.fov = sourceView.getEffectiveFOV();
      const distance = orthographic
        ? (sourceView.top - sourceView.bottom) / (2 * sourceView.zoom * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))
        : depth;
      camera.position.copy(target).addScaledVector(direction, distance);
      camera.near = orthographic ? Math.max(.0001, Math.min(camera.near, distance * .25)) : sourceView.near;
      camera.far = Math.max(sourceView.far, distance + extent);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return { camera, target, bounds, objects: subjects.map(s => s.object), distance };
    }
    // Empty or distant source framing still gets the original bearing. Avoid an edge-on
    // horizontal plane (common in empty default-camera scenes) and the underside of the floor.
    if (Math.abs(direction.y) < .12 && size.y < extent * .035) direction.y = .46;
    direction.y = Math.max(0, direction.y);
    direction.normalize();
  }
  // If the reference camera is unhelpful, fit to visual height and width, irrespective
  // of the subject's longest world-space axis. A horizontal row should still fill the width.
  let distance = sourceView ? Math.max(.018, extent * .09)
    : filmSample || item.group === "ShaderToy" ? .18 : Math.max(.18, extent * 1.75);
  const right = new T.Vector3().crossVectors(camera.up, direction);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = new T.Vector3().crossVectors(direction, right);
  const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
  const fit = (v: T.Vector3) => {
    const reach = Math.max(
      Math.abs(v.dot(up)) / (tan * 0.78),
      Math.abs(v.dot(right)) / (tan * aspect * 0.8),
    );
    distance = Math.max(distance, v.dot(direction) + reach);
  };
  if (item.group === "ShaderToy" || filmSample) {
    // A rotated display or a jacket's sloping sleeves leave large empty corners in its bounding box.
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
    const corner = new T.Vector3();
    for (const { bounds } of subjects) {
      for (const x of [bounds.min.x, bounds.max.x])
        for (const y of [bounds.min.y, bounds.max.y])
          for (const z of [bounds.min.z, bounds.max.z])
            fit(corner.set(x, y, z).sub(target));
    }
    if (!subjects.length) distance = extent * 1.75;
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
