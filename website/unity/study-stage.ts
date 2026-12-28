import * as T from "three";
import { sampleTexture } from "./sample-texture";
import { createStudioCamera } from "../catalog/studio";
import { scanCityFrame } from "./scan-city";
import { cartoonWaterFraming, cartoonWaterFramingPoints } from "./cartoon-water-framing";
import { installSceneCharacters } from "./study-character";
import { installMirror } from "./mirror-installation";
import { contactFoam } from "./contact-foam";
import type { Item } from "./index-types";
import type { SceneResources } from "./viewer";
import type { UnityMaterial } from "../unity-assets/types";

type Surface = T.Mesh | T.Points | T.Line;

function materialMatches(mesh: T.Mesh, item: Item) {
  return (
    item.kind === "shader" &&
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some(
      (m) =>
        (m.userData.referenceShader ?? (m.userData.unity as UnityMaterial | undefined)?.shaderPath) ===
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
export async function prepareSubjects(
  data: SceneResources,
  item: Item,
  notes: string[],
) {
  const generated: (T.BufferGeometry | T.Texture)[] = [];
  const replacedFloors: T.Mesh[] = [];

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
  const characters = await installSceneCharacters(data, item);
  if (characters.count) notes.push("Humanoid inputs use the bundled Quinn model (Three.js), fitted to the source scene transforms.");
  for (const [index, group] of data.nodes.entries()) {
    const node = data.manifest.nodes[index];
    if (
      node.enabled &&
      !characters.handled.has(index) &&
      !node.mesh &&
      node.meshSource &&
      withheld.has(node.meshSource)
    ) {
      const materials = node.materials.map(id => data.materials.get(id)).filter((material): material is T.Material => !!material);
      if (!materials.length) continue;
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
        node.terrain || item.name === "CornellBox" ||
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
  if (item.kind === "shader" && item.name !== "BrushShader") {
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
  const mirror = item.name === "Mirror" ? installMirror(data) : undefined;
  const pond = item.name==="CartoonWater" ? contactFoam(data) : undefined;
  return () => {
    pond?.();
    mirror?.();
    characters.dispose();
    delete data.scene.userData.unityReplacedFloors;
    generated.forEach((g) => g.dispose());
  };
}

// Use just the selected renderers: their parent nodes can also contain set dressing.
function surfaceBounds(object: Surface, bounds: T.Box3) {
  if (object instanceof T.InstancedMesh) {
    object.computeBoundingBox();
    if (object.boundingBox) bounds.copy(object.boundingBox);
  } else {
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    if (object.geometry.boundingBox) bounds.copy(object.geometry.boundingBox);
  }
  if (!bounds.isEmpty()) bounds.applyMatrix4(object.matrixWorld);
  return !bounds.isEmpty() && [...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite);
}

export function studySubjectCenter(subjects: Surface[], fallback: T.Box3) {
  const total = new T.Box3(), box = new T.Box3();
  for (const subject of subjects) {
    if (!subject.parent) continue;
    subject.updateWorldMatrix(true, false);
    if (surfaceBounds(subject, box.makeEmpty())) total.union(box);
  }
  return (total.isEmpty() ? fallback : total).getCenter(new T.Vector3());
}

// The animated comparison keeps an entire clip safe without letting a wide
// previous layout dictate its next camera. The same metric also preserves a
// user's relative zoom when the viewport or selected motion changes.
export function animatedStudyDistance(
  bounds: T.Box3, bearing: T.Vector3, aspect: number, fov: number,
) {
  const direction = bearing.clone().normalize();
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), direction);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = new T.Vector3().crossVectors(direction, right);
  const target = bounds.getCenter(new T.Vector3()), corner = new T.Vector3();
  const tan = Math.max(.001, Math.tan(T.MathUtils.degToRad(fov / 2)));
  let distance = .18;
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        corner.set(x, y, z).sub(target);
        const reach = Math.max(
          Math.abs(corner.dot(up)) / (tan * .86),
          Math.abs(corner.dot(right)) / (tan * Math.max(.05, aspect) * .9),
        );
        distance = Math.max(distance, corner.dot(direction) + reach);
      }
  return distance;
}

export function studyFrame(
  scene: T.Scene,
  item: Item,
  authored?: T.Camera | null,
  aspect = 16 / 9,
  bearing?: T.Vector3,
) {
  scene.updateMatrixWorld(true);
  if (scene.userData.scanCity) return scanCityFrame(scene.userData.scanCity, aspect);
  const meadow = scene.userData.meadowView;
  if (meadow) {
    const camera = new T.PerspectiveCamera(53,aspect,.045,280);
    const target = meadow.target.clone() as T.Vector3;
    camera.position.copy(meadow.eye);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const bounds = new T.Box3().setFromCenterAndSize(target,new T.Vector3(2,2,2));
    const objects = (meadow.root as T.Group).children.filter((node): node is T.Mesh => node instanceof T.Mesh);
    return { camera, target, bounds, focusBounds: bounds, objects, distance: camera.position.distanceTo(target) };
  }
  const animatedCharacter = !!(scene.userData.previewModel || scene.userData.geometryAnimation);
  const focusBounds = item.name === "CartoonWater" ? cartoonWaterFraming(scene) :
    scene.userData.showcaseBounds as T.Box3 | undefined;
  const focusPoints = item.name === "CartoonWater" ? cartoonWaterFramingPoints(scene) :
    scene.userData.showcasePoints as T.Vector3[] | undefined;
  const poolShowcase = !!scene.userData.waterShowcase || !!focusBounds;
  const completeLayout = /^(FlowMap|ToneMapping|PainterBaseWorldPos|BrushShader|PrefabPainter|WaterBottle|GuiPaiQiGong|OutlineObject)$/.test(item.name);
  const studioBackdrop = new Set<T.Object3D>(scene.userData.studioBackdrop ?? []);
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
      n.userData.studyBackdrop ||
      studioBackdrop.has(n) ||
      !n.geometry?.getAttribute("position")?.count
    )
      return;
    if (authored && !(n.layers.mask & authored.layers.mask)) return;
    const bounds = new T.Box3();
    if (!surfaceBounds(n, bounds)) return;
    all.push({
      object: n,
      bounds,
      specific: n instanceof T.Mesh && materialMatches(n, item),
    });
  });
  let visible = all;
  const showcaseDirection = scene.userData.showcaseDirection as T.Vector3 | undefined;
  const sourceView = !showcaseDirection && !poolShowcase && (authored instanceof T.PerspectiveCamera || authored instanceof T.OrthographicCamera)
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
  // A multi-effect board needs all of its examples, while the stencil lesson
  // also needs the occluder/control mesh whose material is intentionally different.
  const subjects = item.name === "GuiPaiQiGong" || all.some(s => s.object.userData.previewOccluder) ? all : item.name === "OutlineObject" ? visible
    : selected.length ? selected : visible;
  const bounds = focusBounds?.clone() ?? new T.Box3();
  if (!focusBounds) subjects.forEach((s) => bounds.union(s.bounds));
  if (bounds.isEmpty())
    bounds.set(new T.Vector3(-1, -0.9, -1), new T.Vector3(1, 0.9, 1));
  const target = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3());
  const extent = Math.max(0.035, size.x, size.y, size.z);
  const filmSample = !authored && item.kind === "shader" && item.group === "FilmInterference";
  const glazeBowl = filmSample && item.name === "SimpleColorRamp" && scene.userData.previewModel?.model === "vessel";
  const box = scene.userData.previewModel?.model === "cube";
  const direction = (box ? new T.Vector3(.65, .48, 1) :
    item.kind === "shader" && item.group === "Shader2D" && item.name === "fire" ? new T.Vector3(0, .06, 1) :
    glazeBowl ? new T.Vector3(.045, .36, 1) :
    animatedCharacter ? new T.Vector3(.14, scene.userData.previewModel?.model === "cloth" ? .92 : .14, 1) :
    scene.userData.waterShowcase ? new T.Vector3(2.6, 2.4, 3.7) :
    poolShowcase ? new T.Vector3(2.6, 3.1, 3.7) : filmSample ? new T.Vector3(.25, .13, 1) : new T.Vector3(2.6, 1.7, 3.4)).normalize();
  if (showcaseDirection) direction.copy(showcaseDirection).normalize();
  const vertical = 1 - T.MathUtils.smoothstep(aspect,.55,1.2);
  if (item.name === "CartoonWater" && vertical > 0) {
    direction.y += vertical * .52;
    direction.normalize();
  }
  if (item.name === "PlanarShadow" && vertical > 0) {
    // Include the ground projection in a tall composition. The orbit target
    // moves slightly toward the shadow instead of cutting off the head.
    direction.x += .40 * vertical;
    direction.normalize();
    target.addScaledVector(new T.Vector3(-.16,-.055,-.085),size.y*vertical);
  }
  if (animatedCharacter && bearing && bearing.lengthSq() > 1e-8) direction.copy(bearing).normalize();
  const camera = createStudioCamera();
  if (sourceView instanceof T.PerspectiveCamera) camera.fov = sourceView.getEffectiveFOV();
  camera.aspect = aspect;
  camera.layers.mask = authored?.layers.mask ?? 1;
  camera.layers.enable(0);
  camera.userData = { ...authored?.userData };
  camera.near = Math.max(0.0001, extent / 500);
  camera.far = Math.max(40, extent * 120);

  // Fit the bright disk independently of the much larger sweep of its sparks.
  if (item.kind === "scene" && item.name === "EnergyBall") {
    camera.fov = 42;
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const distance = .5*extent*Math.hypot(1,1/(tan*.572*Math.min(1,aspect)));
    direction.set(0,.105,1).normalize();
    camera.position.copy(target).addScaledVector(direction,distance);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // The outer halo reaches 3.35 shell radii at full release.
    const sweep = bounds.clone().expandByScalar(1.18*extent);
    return { camera,target,bounds:sweep,focusBounds:bounds,objects:subjects.map(s=>s.object),distance };
  }

  // The original cameras sit inside both instance shells and outside a
  // Cornell side wall. Frame the shells from outside and look into the opening.
  if (item.kind === "scene" && (item.name === "CornellBox" || /^GpuInstanceExample[34]?$/.test(item.name))) {
    const room = item.name === "CornellBox", ring = item.name === "GpuInstanceExample";
    camera.fov = 42;
    const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const radius = extent / 2;
    const distance = room ? radius * (1 + 1 / (tan * .85 * Math.min(1, aspect)))
      : radius * Math.hypot(1, 1 / (tan * .86 * Math.min(ring ? 1.56 : 1, aspect)));
    direction.set(room ? 0 : .4, room ? .025 : ring ? .45 : .22, room ? -1 : 1).normalize();
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return { camera, target, bounds, focusBounds, objects: subjects.map(s => s.object), distance };
  }

  if (scene.userData.snowRefill) {
    // Follow the diagonal of the seeded boot prints as the viewport narrows.
    const portrait=1-T.MathUtils.smoothstep(aspect,.66,1.5);
    direction.set(-.035-.665*portrait,1.26+.49*portrait,.95-.25*portrait).normalize();
    const distance=extent*(.209+.06*portrait)*Math.min(1,1.86/aspect);
    camera.position.copy(target).addScaledVector(direction,distance);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return { camera, target, bounds, focusBounds, objects: subjects.map(s => s.object), distance };
  }
  if (sourceView && subjects.length) {
    // View-dependent shaders, outlines, and image plates need their original line of sight.
    // Orbit about a point on that ray to preserve off-centre compositions on the first frame.
    sourceView.getWorldDirection(direction).negate();
    const eye = sourceView.getWorldPosition(new T.Vector3());
    const depth = eye.clone().sub(target).dot(direction);
    // Judge the authored composition in this viewport, not the source's 16:9
    // canvas. Preserve deliberate cropped backdrops, but do not introduce new
    // clipping on otherwise complete models when the inspector becomes narrow.
    const viewport = sourceView.clone();
    if (viewport instanceof T.PerspectiveCamera) viewport.aspect = aspect;
    else {
      const centerX = (viewport.left + viewport.right) / 2;
      const halfWidth = (viewport.top - viewport.bottom) * aspect / 2;
      viewport.left = centerX - halfWidth;
      viewport.right = centerX + halfWidth;
    }
    viewport.updateProjectionMatrix();
    const screen = new T.Box2(), sourceScreen = new T.Box2();
    const point = new T.Vector3(), xy = new T.Vector2();
    const corners = Array.from({ length: 8 }, () => new T.Vector3());
    const project = (v: T.Vector3) => {
      const x = v.x, y = v.y, z = v.z;
      point.set(x, y, z).applyMatrix4(sourceView.projectionMatrix);
      sourceScreen.expandByPoint(xy.set(point.x, point.y));
      point.set(x, y, z).applyMatrix4(viewport.projectionMatrix);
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
    const contains = (box: T.Box2) => !box.isEmpty() &&
      box.min.x >= -1.02 && box.min.y >= -1.02 && box.max.x <= 1.02 && box.max.y <= 1.02;
    const newlyClipped = contains(sourceScreen) && !contains(screen);
    screen.intersect(new T.Box2(new T.Vector2(-1, -1), new T.Vector2(1, 1)));
    const span = screen.getSize(xy);
    // The default Unity camera may see only the culled underside of a horizontal lesson plane.
    const underneath = size.y < extent * .035 && eye.y <= bounds.min.y;
    const edgeOn = size.y < extent * .035 && span.y < .12 && Math.abs(direction.y) < .12;
    // These finite comparisons and interactive props were cropped in the source
    // scene. Keep their authored viewing direction, but frame the whole subject.
    if (!underneath && !edgeOn && !completeLayout && !newlyClipped && !screen.isEmpty() && Math.max(span.x, span.y) >= 1.1 && depth > sourceView.near && direction.y >= -.12) {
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
      return { camera, target, bounds, focusBounds, objects: subjects.map(s => s.object), distance };
    }
    // Empty or distant source framing still gets the original bearing. Avoid an edge-on
    // horizontal plane (common in empty default-camera scenes) and the underside of the floor.
    if (Math.abs(direction.y) < .12 && size.y < extent * .035) direction.y = .46;
    direction.y = Math.max(0, direction.y);
    direction.normalize();
  }
  // If the reference camera is unhelpful, fit to visual height and width, irrespective
  // of the subject's longest world-space axis. A horizontal row should still fill the width.
  // Start below the geometric fit. A world-space minimum based on the longest
  // axis makes shallow water, long rows and small imported models look distant.
  let distance = Math.max(.0001, extent * .09);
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
  if (poolShowcase) {
    // A shallow basin's nearest edge projects much lower than its far edge projects
    // upward. Fit the projected rectangle, then pan camera AND orbit target together.
    const points: T.Vector3[] = [], corner = new T.Vector3();
    if (focusPoints?.length) {
      for (const point of focusPoints) {
        corner.copy(point).sub(target);
        points.push(new T.Vector3(corner.dot(right), corner.dot(up), corner.dot(direction)));
      }
    }
    for (const box of focusPoints?.length ? [] : focusBounds ? [focusBounds] : subjects.length ? subjects.map(subject => subject.bounds) : [bounds])
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z]) {
            corner.set(x, y, z).sub(target);
            points.push(new T.Vector3(corner.dot(right), corner.dot(up), corner.dot(direction)));
          }
    const axes = (["x", "y"] as const).map((axis, i) => {
      const limit = tan * (i === 0 ? Math.max(.05, aspect) * .9 : .82);
      let low = -Infinity, high = Infinity;
      for (const point of points) {
        low = Math.max(low, point[axis] + limit * point.z);
        high = Math.min(high, point[axis] - limit * point.z);
      }
      // The intervals in which a camera-plane pan keeps each point on screen must
      // overlap. Their first overlap gives the smallest safe perspective distance.
      return { axis, limit, low, high, distance: (low - high) / (2 * limit) };
    });
    distance = Math.max(.18, ...axes.map(axis => axis.distance),
      ...points.map(point => point.z + camera.near * 2));
    for (const { axis, limit, low, high } of axes) {
      let from = low - limit * distance, to = high + limit * distance;
      // Center the actual projected bounds, not the world-space AABB midpoint.
      // Fixed iterations keep framing deterministic and independent of mesh density.
      for (let i = 0; i < 24; i++) {
        const pan = (from + to) / 2;
        let minimum = Infinity, maximum = -Infinity;
        for (const point of points) {
          const projected = (point[axis] - pan) / (distance - point.z);
          minimum = Math.min(minimum, projected);
          maximum = Math.max(maximum, projected);
        }
        if (minimum + maximum > 0) from = pan;
        else to = pan;
      }
      target.addScaledVector(axis === "x" ? right : up, (from + to) / 2);
    }
  } else if (animatedCharacter) {
    distance = animatedStudyDistance(bounds, direction, aspect, camera.fov);
    if (item.name === "PlanarShadow") distance *= 1 + .22 * vertical;
  } else if (item.group === "ShaderToy" || filmSample || completeLayout) {
    // A rotated display or a jacket's sloping sleeves leave large empty corners in its bounding box.
    const point = new T.Vector3();
    for (const { object, bounds } of subjects) {
      if (object instanceof T.InstancedMesh) {
        for (const x of [bounds.min.x, bounds.max.x])
          for (const y of [bounds.min.y, bounds.max.y])
            for (const z of [bounds.min.z, bounds.max.z]) fit(point.set(x, y, z).sub(target));
        continue;
      }
      const positions = object.geometry.getAttribute("position");
      const normals = object.geometry.getAttribute("normal");
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      const glow = item.name === "GuiPaiQiGong" ? Math.max(0, ...materials.map(material =>
        material instanceof T.ShaderMaterial ? Number(material.uniforms._GlowRange?.value ?? 0) : 0)
        .filter(Number.isFinite)) : 0;
      const normal = new T.Vector3();
      for (let i = 0; i < positions.count; i++) {
        fit(point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld).sub(target));
        // The energy-board's glow pass expands in object space before the MVP.
        // Its visible edge must be part of the frame even though the CPU mesh is smaller.
        if (glow > 0 && normals)
          fit(point.fromBufferAttribute(positions, i)
            .addScaledVector(normal.fromBufferAttribute(normals, i), glow)
            .applyMatrix4(object.matrixWorld).sub(target));
      }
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
  if (item.name === "airflow") {
    // Fitting the corners of the rotated torus box overestimates the UV
    // stream bundle. Leave room for the maximum animated displacement.
    distance *= .78;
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
    focusBounds,
    objects: subjects.map((s) => s.object),
    distance,
  };
}
