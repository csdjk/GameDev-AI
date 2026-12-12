import { seededRandom } from "../../seeded-random";
import type { UnityNode } from "../../unity-assets/types";
import * as THREE from "three";
import { bindCanvasTap } from "../../ui/canvas-tap";
import { bindUnityBuffer } from "../shaders-buffer";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehaviorContext,
  type UnityBehavior,
} from "./types";

type Native = THREE.ShaderMaterial;
const mirror = new THREE.Matrix4().makeScale(1, 1, -1);
export const sceneNodes = (ctx: UnityBehaviorContext) =>
  ctx.manifest?.nodes ?? [];
function assetKey(data: SerializedBehavior, k: string) {
  const ref = vectorValue(data, k);
  return String(ref.guid) + "_" + ref.fileID;
}
export function meshFor(ctx: UnityBehaviorContext, n: string) {
  let found: THREE.Mesh | undefined;
  ctx.scene.traverse((o) => {
    if (
      !found &&
      (o as THREE.Mesh).isMesh &&
      (o.userData.unity?.path === n ||
        o.userData.unity?.name === n ||
        o.name === n)
    )
      found = o as THREE.Mesh;
  });
  return found;
}
function scriptOwner(ctx: UnityBehaviorContext, data: SerializedBehavior) {
  const nodes = sceneNodes(ctx);
  return nodes.find(n => n.name === data.node && n.behaviours?.some(b =>
    b.enabled && data.script.endsWith("/" + b.type + ".cs"))) ?? nodes.find(n => n.name === data.node);
}
export function nodeReference(
  ctx: UnityBehaviorContext,
  data: SerializedBehavior,
  field: string,
) {
  const nodes = sceneNodes(ctx),
    src = scriptOwner(ctx, data);
  const ref = src?.behaviours
    ?.find((b) => data.script.endsWith("/" + b.type + ".cs"))
    ?.properties.find((p) => p.name === field)?.value as
    { node?: number } | undefined;
  return typeof ref?.node === "number" ? nodes[ref.node] : undefined;
}
export function cameraFor(ctx: UnityBehaviorContext, n: UnityNode | undefined) {
  let result: THREE.Camera | undefined;
  ctx.scene.traverse((o) => {
    if ((o as THREE.Camera).isCamera && o.userData.unity?.path === n?.path)
      result = o as THREE.Camera;
  });
  return result;
}

function grass(
  ctx: UnityBehaviorContext,
  entry: SerializedBehavior,
): UnityBehavior | null {
  const owner = scriptOwner(ctx, entry);
  const group = owner && ctx.nodes?.[sceneNodes(ctx).indexOf(owner)];
  const mesh = group?.children.find((node): node is THREE.Mesh => node instanceof THREE.Mesh) ?? meshFor(ctx, entry.node),
    m = ctx.materials?.get(assetKey(entry, "grassMaterial")) as
      Native | undefined;
  if (!mesh || !m?.uniforms?.atlasData_GrassInfoBuffer) return null;
  const geo = mesh.geometry,
    indices = geo.index,
    p = geo.attributes.position,
    triangles = Math.floor((indices?.count || p.count) / 3);
  const per = numberValue(entry, "grassCount", 1),
    size = vectorValue(entry, "grassQuadSize"),
    count = triangles * per,
    buffer = new Float32Array(count * 20);
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    pos = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    v = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0),
    unit = new THREE.Vector3(1, 1, 1),
    q = new THREE.Quaternion(),
    spin = new THREE.Quaternion(),
    matrix = new THREE.Matrix4();
  ctx.scene.updateMatrixWorld();
  const random = seededRandom(32719);
  for (let i = 0; i < triangles; i++) {
    a.fromBufferAttribute(p, indices ? indices.getX(i * 3) : i * 3);
    b.fromBufferAttribute(p, indices ? indices.getX(i * 3 + 1) : i * 3 + 1);
    c.fromBufferAttribute(p, indices ? indices.getX(i * 3 + 2) : i * 3 + 2);
    normal.crossVectors(pos.subVectors(b, a), v.subVectors(c, a)).normalize();
    for (let j = 0; j < per; j++) {
      const x = random(),
        y = random() * (1 - x);
      pos
        .copy(a)
        .multiplyScalar(x)
        .addScaledVector(b, y)
        .addScaledVector(c, 1 - x - y)
        .addScaledVector(normal, size.y / 2)
        .applyMatrix4(mesh.matrixWorld);
      q.setFromUnitVectors(up, normal).multiply(
        spin.setFromAxisAngle(up, -random() * Math.PI),
      );
      matrix.compose(pos, q, unit).premultiply(mirror).multiply(mirror);
      const k = (i * per + j) * 20;
      buffer.set(matrix.elements, k);
      buffer[k + 16] = buffer[k + 17] = 1;
    }
  }
  bindUnityBuffer(m, "_GrassInfoBuffer", buffer, 20);
  const blade = new THREE.PlaneGeometry(1, 1),
    instances = new THREE.InstancedMesh(blade, m, count);
  instances.name = "Unity GrassTerrian";
  instances.frustumCulled = false;
  ctx.scene.add(instances);
  if (m.uniforms._GrassQuadSize)
    m.uniforms._GrassQuadSize.value = new Float32Array([size.x, size.y]);
  if (m.uniforms._PushStrength)
    m.uniforms._PushStrength.value = numberValue(entry, "pushStrength", 0);
  const player = nodeReference(ctx, entry, "playerTrs"),
    obj = player ? ctx.nodes?.[sceneNodes(ctx).indexOf(player)] : undefined;
  const contact = new Float32Array([
    0,
    0,
    0,
    numberValue(entry, "crashRadius", 0),
  ]);
  const ray = new THREE.Raycaster(), xy = new THREE.Vector2();
  const rest = obj?.position.clone();
  function updateContact() {
    if (!obj || !m?.uniforms._PlayerPos) return;
    obj.getWorldPosition(pos);
    contact[0] = pos.x;
    contact[1] = pos.y;
    contact[2] = -pos.z;
    m.uniforms._PlayerPos.value = contact;
  }
  const release = obj && m.uniforms._PlayerPos ? bindCanvasTap(ctx.element, ({ x, y }) => {
    ray.layers.mask = ctx.camera.layers.mask;
    ray.setFromCamera(xy.set(2 * x - 1, 2 * y - 1), ctx.camera);
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit) return;
    const point = hit.point;
    point.y = obj.getWorldPosition(pos).y;
    obj.position.copy(obj.parent ? obj.parent.worldToLocal(point) : point);
    updateContact();
  }) : undefined;
  return {
    interactionHint: release ? { en: "Tap the grass to move the collider", zh: "点按草地移动碰撞体，拨开草叶" } : undefined,
    implemented: [
      entry.script,
      m.userData.unity?.shaderPath ||
        "Assets/Scenes/GPUInstance/GrassSimulation/Grass3.shader",
    ],
    update: updateContact,
    dispose() {
      release?.();
      if (rest) obj!.position.copy(rest);
      instances.removeFromParent();
      instances.dispose();
      blade.dispose();
    },
  };
}

function frustum(
  ctx: UnityBehaviorContext,
  data: SerializedBehavior,
): UnityBehavior | null {
  const count = numberValue(data, "instanceCount", 10000),
    radius = numberValue(data, "radius", 100),
    offset = numberValue(data, "offsetDistance", 2);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff }),
    geo = new THREE.SphereGeometry(0.5, 12, 8),
    model = new THREE.InstancedMesh(geo, material, count);
  const values = new Float32Array(count * 3);
  const random = seededRandom(1);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2,
      h = random() * 2 - 1,
      q = Math.sqrt(1 - h * h),
      r = Math.cbrt(random()) * radius;
    values.set(
      [Math.cos(angle) * q * r, h * r, Math.sin(angle) * q * r],
      3 * i,
    );
  }
  const volume = new THREE.Frustum(),
    previous = new THREE.Matrix4(),
    vp = new THREE.Matrix4(),
    v = new THREE.Vector3(),
    m = new THREE.Matrix4();
  function update() {
    ctx.camera.updateWorldMatrix(true, false);
    vp.multiplyMatrices(
      ctx.camera.projectionMatrix,
      ctx.camera.matrixWorldInverse,
    );
    if (vp.equals(previous)) return;
    previous.copy(vp);
    volume.setFromProjectionMatrix(vp);
    let n = 0;
    for (let i = 0; i < count; i++) {
      v.fromArray(values, i * 3);
      if (volume.planes.some((p) => p.distanceToPoint(v) + offset < 0))
        continue;
      model.setMatrixAt(n++, m.makeTranslation(v.x, v.y, v.z));
    }
    model.count = n;
    model.instanceMatrix.needsUpdate = true;
  }
  model.frustumCulled = false;
  model.name = "Unity ViewFrustumCulling";
  ctx.scene.add(model);
  update();
  return {
    implemented: [data.script],
    timeDependent: false,
    update,
    dispose() {
      model.removeFromParent();
      model.dispose();
      geo.dispose();
      material.dispose();
    },
  };
}

function projector(
  ctx: UnityBehaviorContext,
  name: string,
  data: SerializedBehavior,
): UnityBehavior | null {
  const decal = name === "ProjectorEffect",
    target = decal ? data.node : nodeReference(ctx, data, "mCamera")?.path;
  const source = sceneNodes(ctx).find((n) => n.path === target),
    projector = cameraFor(ctx, source);
  const key = decal ? "_ProjectorVPMatrix" : "_CameraMatxVP",
    matrix = new THREE.Matrix4();
  const mats = Array.from(ctx.materials?.values() || []).filter((m) => {
    const u = (m as Native).uniforms;
    return !!(u?.["hlslcc_mtx4x4" + key] || u?.[key]);
  }) as Native[];
  if (!projector || !mats.length) return null;
  const originals = mats.map((m) => m.onBeforeRender);
  mats.forEach((mat, i) => {
    mat.onBeforeRender = function (...args) {
      originals[i].apply(this, args);
      projector.updateWorldMatrix(true, false);
      matrix
        .multiplyMatrices(
          projector.projectionMatrix,
          projector.matrixWorldInverse,
        )
        .multiply(mirror);
      const u = mat.uniforms["hlslcc_mtx4x4" + key] || mat.uniforms[key];
      u.value = matrix.elements;
    };
  });
  return {
    implemented: [data.script],
    dispose() {
      mats.forEach((m, i) => (m.onBeforeRender = originals[i]));
    },
  };
}

export function installSourceRuntime(
  ctx: UnityBehaviorContext,
  name: string,
  entry: SerializedBehavior,
): UnityBehavior | null {
  if (name === "GrassTerrian") return grass(ctx, entry);
  if (name === "ViewFrustumCulling") return frustum(ctx, entry);
  if (name === "ProjectionMatrix" || name === "ProjectorEffect")
    return projector(ctx, name, entry);
  return null;
}
