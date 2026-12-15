import * as T from "three";
import { bindUnityBuffer } from "../shaders-buffer";
import type {
  SerializedBehavior,
  UnityBehavior,
  UnityBehaviorContext,
} from "./types";
import { vectorValue } from "./types";

const mirror = new T.Matrix4().makeScale(1, 1, -1);
export function installNativeRay(
  ctx: UnityBehaviorContext,
  name: string,
  entry: SerializedBehavior,
  entries: SerializedBehavior[],
): UnityBehavior | null {
  const meshRay = name === "RayTracingMaster";
  if (!meshRay && name !== "RayTracingManager") return null;
  const ref = vectorValue(entry, meshRay ? "RayTracingMaterial" : "material");
  const material = ctx.materials?.get(String(ref.guid) + "_" + ref.fileID) as
    T.RawShaderMaterial | undefined;
  if (!material?.isRawShaderMaterial) return null;
  const vertices: number[] = [],
    indices: number[] = [],
    materials: number[] = [],
    objects: number[] = [],
    fields: number[] = [];
  const position = new T.Vector3(),
    world = new T.Matrix4();
  ctx.scene.updateMatrixWorld();
  const meshes: T.Mesh[] = [];
  ctx.scene.traverse((o) => {
    if ((o as T.Mesh).isMesh) meshes.push(o as T.Mesh);
  });
  for (const mesh of meshes) {
    const g = mesh.geometry, p = g.attributes.position;
    // Studio helpers can draw procedurally without any triangle positions.
    if (!p?.count) continue;
    const ix = g.index, count = ix?.count ?? p.count;
    if (!count) continue;
    const object = entries.find(
      (e) =>
        e.enabled &&
        e.node === mesh.userData.unity?.name &&
        e.script.endsWith("/RayTracingObject.cs"),
    );
    if (meshRay && !object) continue;
    if (meshRay) {
      world.copy(mirror).multiply(mesh.matrixWorld).multiply(mirror);
      objects.push(...world.elements, indices.length, count);
      const offset = vertices.length / 3;
      for (let i = 0; i < p.count; i++) {
        position.fromBufferAttribute(p, i);
        vertices.push(position.x, position.y, -position.z);
      }
      for (let j = 0; j < count; j += 3) {
        for (const i of [j, j + 2, j + 1])
          indices.push((ix ? ix.getX(i) : i) + offset);
      }
      const props = object!.values.material as Record<
        string,
        number | { r: number; g: number; b: number; a: number }
      >;
      for (const key of [
        "ambientColor",
        "diffuseColor",
        "specularColor",
        "refractedColor",
        "reflectedColor",
      ]) {
        const c = props[key] as { r: number; g: number; b: number; a: number };
        materials.push(c.r, c.g, c.b, c.a);
      }
      materials.push(
        Number(props.reflectiveIndex),
        Number(props.refractiveIndex),
      );
    } else {
      g.computeBoundingSphere();
      const sphere = g.boundingSphere!;
      position.copy(sphere.center).applyMatrix4(mesh.matrixWorld);
      const scale = mesh.getWorldScale(new T.Vector3()).x;
      fields.push(
        position.x,
        position.y,
        -position.z,
        sphere.radius * scale,
        count,
        0,
        0,
        0,
      );
      const id = ["", "Quad", "Trillion", "Pyramid", "HdrPyramid"].indexOf(
        mesh.name,
      );
      for (let j = 0; j < count; j += 3)
        for (const i of [j, j + 2, j + 1]) {
          position
            .fromBufferAttribute(p, ix ? ix.getX(i) : i)
            .applyMatrix4(mesh.matrixWorld);
          fields.push(position.x, position.y, -position.z, Math.max(id, 0));
        }
    }
  }
  const u = material.uniforms;
  if (meshRay) {
    if (!objects.length || !u.atlasData_MeshObjects) return null;
    const packed = new Float32Array(objects),
      ints = new Uint32Array(packed.buffer);
    for (let o = 0; o < objects.length; o += 18) {
      ints[o + 16] = objects[o + 16];
      ints[o + 17] = objects[o + 17];
    }
    bindUnityBuffer(material, "_MeshObjects", packed, 18);
    bindUnityBuffer(material, "_Vertices", new Float32Array(vertices), 3);
    bindUnityBuffer(material, "_Indices", new Uint32Array(indices), 1);
    bindUnityBuffer(material, "_Materials", new Float32Array(materials), 22);
  } else {
    if (!u._Vertices || fields.length > 800 * 4 || !fields.length) return null;
    const payload = new Float32Array(800 * 4);
    payload.set(fields);
    u._Vertices.value = payload;
  }
  const pass = new T.Scene(),
    quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  pass.add(quad);
  const id = new T.Matrix4(),
    oldHook = material.onBeforeRender;
  const light = new T.Vector3(),
    tmp = new T.Vector3();
  let point: T.PointLight | undefined, sun: T.DirectionalLight | undefined;
  ctx.scene.traverse((o) => {
    if ((o as T.PointLight).isPointLight) point = o as T.PointLight;
    if ((o as T.DirectionalLight).isDirectionalLight)
      sun = o as T.DirectionalLight;
  });
  const dummy = new T.Camera();
  material.onBeforeRender = function (
    renderer,
    _scene,
    _cam,
    geom,
    obj,
    group,
  ) {
    ctx.camera.updateWorldMatrix(true, false);
    oldHook.call(this, renderer, ctx.scene, ctx.camera, geom, obj, group);
    if (u.hlslcc_mtx4x4unity_MatrixVP)
      u.hlslcc_mtx4x4unity_MatrixVP.value = id.elements;
    if (u.hlslcc_mtx4x4_MyCameraToWorld)
      u.hlslcc_mtx4x4_MyCameraToWorld.value = world
        .copy(mirror)
        .multiply(ctx.camera.matrixWorld).elements;
    if (!meshRay && u.hlslcc_mtx4x4unity_CameraToWorld) {
      // MyRayTracing flips cameraRay.z itself before using Unity's +Z-forward
      // camera transform. Convert both world and local axes for that matrix.
      u.hlslcc_mtx4x4unity_CameraToWorld.value = world
        .copy(mirror).multiply(ctx.camera.matrixWorld).multiply(mirror).elements;
    }
    if (u.hlslcc_mtx4x4_CameraInverseProjection)
      u.hlslcc_mtx4x4_CameraInverseProjection.value =
        ctx.camera.projectionMatrixInverse.elements;
    if (point && u._LightPos) {
      point.getWorldPosition(light);
      u._LightPos.value = [light.x, light.y, -light.z];
    }
    if (sun && u._DirectionalLight) {
      sun.getWorldPosition(tmp);
      sun.target.getWorldPosition(light).sub(tmp).normalize();
      u._DirectionalLight.value = [light.x, light.y, -light.z, sun.intensity];
    }
  };
  return {
    implemented: [
      entry.script,
      ...new Set(
        entries
          .filter((e) => e.enabled && e.script.endsWith("/RayTracingObject.cs"))
          .map((e) => e.script),
      ),
    ],
    render() {
      ctx.renderer.render(pass, dummy);
    },
    dispose() {
      material.onBeforeRender = oldHook;
      quad.geometry.dispose();
    },
  };
}
