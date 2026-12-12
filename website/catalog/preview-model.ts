import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { defaultPreviewAnimation, previewAnimationNames, previewModelQueryKey, type PreviewModelId, type BuiltinPreviewModelId } from "./preview-model-options";

export { previewAnimationNames } from "./preview-model-options";
export type PreviewAnimationControl = {
  label: string; value: number; min: number; max: number; step: number;
  set(value: number): void;
};
export type PreviewModelController = ReturnType<typeof createPreviewModelFromAsset>;

let assetPromise: Promise<{ scene: T.Group; animations: T.AnimationClip[] }> | undefined;
export function loadQuinn() {
  assetPromise ??= import("three/addons/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(import.meta.env.BASE_URL + "models/Quinn.glb"))
    .catch(error => { assetPromise = undefined; throw error; });
  return assetPromise;
}
export async function createPreviewModel(options: { animation?: number; model?: BuiltinPreviewModelId } = {}) {
  const requested = typeof location === "undefined" ? null : new URLSearchParams(location.search).get(previewModelQueryKey);
  const initial = options.model ?? "quinn";
  if (initial === "quinn" || requested === "quinn") {
    const asset = await loadQuinn();
    return createPreviewModelFromAsset(asset.scene, asset.animations, options);
  }
  return createPreviewModelController(undefined, options, async () => {
    const asset = await loadQuinn();
    return createQuinnSampler(asset.scene, asset.animations);
  });
}

export function finishGeometry(geometry: T.BufferGeometry) {
  const count = geometry.getAttribute("position").count;
  if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, i) => i));
  if (!geometry.hasAttribute("normal")) geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal"), unit = new T.Vector3();
  for (let i = 0; i < normals.count; i++) {
    unit.fromBufferAttribute(normals, i);
    if (!Number.isFinite(unit.lengthSq()) || unit.lengthSq() < 1e-12) unit.set(0, 1, 0);
    unit.normalize(); normals.setXYZ(i, unit.x, unit.y, unit.z);
  }
  if (geometry.index && geometry.hasAttribute("uv") && !geometry.hasAttribute("tangent")) geometry.computeTangents();
  const normal = geometry.getAttribute("normal"), tangent = geometry.getAttribute("tangent");
  if (tangent) {
    const n = new T.Vector3(), t = new T.Vector3(), axis = new T.Vector3();
    for (let i = 0; i < tangent.count; i++) {
      n.fromBufferAttribute(normal, i).normalize();
      t.fromBufferAttribute(tangent, i).addScaledVector(n, -t.dot(n));
      if (!Number.isFinite(t.lengthSq()) || t.lengthSq() < 1e-12) {
        axis.set(Math.abs(n.y) > .99 ? 1 : 0, Math.abs(n.y) > .99 ? 0 : 1, 0);
        t.crossVectors(axis, n);
      }
      t.normalize();
      tangent.setXYZW(i, t.x, t.y, t.z, tangent.getW(i) < 0 ? -1 : 1);
    }
  }
  if (!geometry.hasAttribute("color")) {
    const colors = new Float32Array(geometry.getAttribute("position").count * 4).fill(1);
    geometry.setAttribute("color", new T.BufferAttribute(colors, 4));
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Indexed surfaces use the same units, floor origin, UVs and tangent layout as Quinn. */
/** A draped swatch with broad folds, diagonal creases and a curved hem. */
export function createClothGeometry() {
  const g = new T.PlaneGeometry(2.65, 2.15, 96, 72);
  const p = g.getAttribute("position"), uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = uv.getY(i), x = u - .5, y = v;
    const fold = Math.sin(2 * Math.PI * (u * 3.1 + .18 * Math.sin(v * Math.PI) + .22 * v));
    const fine = Math.sin(2 * Math.PI * (u * 6.1 - v * .65));
    const edge = .65 + .35 * Math.sin(Math.PI * v);
    p.setXYZ(i, 2.65 * x * (.96 - .07 * Math.sin(v * Math.PI)) + .12 * Math.sin(Math.PI * v) * x,
      2.15 * y + .13 * Math.cos(Math.PI * x * 2) * (1 - y) + .055 * fold * (1 - y),
      .30 * fold * edge * (1.1 - .38 * y) + .035 * fine + .23 * Math.sin(Math.PI * y) - .12 * x * y);
  }
  g.deleteAttribute("normal"); g.computeVertexNormals();
  g.computeBoundingBox(); g.translate(0, -g.boundingBox!.min.y, 0);
  return finishGeometry(g);
}

export function createPreviewPrimitive(model: Exclude<BuiltinPreviewModelId, "quinn">) {
  if (model === "cloth") return createClothGeometry();
  const geometry = model === "sphere" ? new T.SphereGeometry(1.2, 64, 40)
    : model === "cube" ? new T.BoxGeometry(2.4, 2.4, 2.4, 16, 16, 16)
    : model === "capsule" ? new T.CapsuleGeometry(.65, 1.1, 20, 48)
    : model === "cylinder" ? new T.CylinderGeometry(.86, .86, 2.4, 64, 32)
    : model === "gem" ? new T.IcosahedronGeometry(1.2, 0)
    : new T.PlaneGeometry(2.4, 2.4, 48, 48);
  geometry.translate(0, 1.2, 0);
  return finishGeometry(geometry);
}

/**
 * One mutable geometry feeds every material/pass. Changing model replaces its
 * attributes, while animation updates the existing arrays without allocations.
 * The cached GLTF owns its source buffers; each controller owns its cloned rig
 * and render buffers, and never disposes cached source geometry/materials.
 */
function createQuinnSampler(source: T.Object3D, animations: T.AnimationClip[]) {
  const rig = clone(source);
  const mixer = new T.AnimationMixer(rig);
  const clips = previewAnimationNames.map(name => {
    const clip = T.AnimationClip.findByName(animations, name);
    if (!clip) throw new Error("Missing Quinn preview animation: " + name);
    return clip;
  });
  const meshes: {
    mesh: T.Mesh; offset: number; normal: T.BufferAttribute | T.InterleavedBufferAttribute;
    tangent?: T.BufferAttribute | T.InterleavedBufferAttribute;
    worldNormal: T.Matrix3; worldDirection: T.Matrix3; bind: T.Matrix3; inverseBind: T.Matrix3;
  }[] = [];
  const skeletons = new Set<T.Skeleton>();
  let vertexCount = 0;
  rig.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const geometry = object.geometry;
    let normal = geometry.getAttribute("normal"), tangent = geometry.getAttribute("tangent");
    if (!normal || (!tangent && geometry.index && geometry.hasAttribute("uv"))) {
      const prepared = geometry.clone();
      finishGeometry(prepared);
      normal = prepared.getAttribute("normal");
      tangent ??= prepared.getAttribute("tangent");
      prepared.dispose();
    }
    meshes.push({ mesh: object, offset: vertexCount, normal, tangent,
      worldNormal: new T.Matrix3(), worldDirection: new T.Matrix3(),
      bind: new T.Matrix3(), inverseBind: new T.Matrix3() });
    vertexCount += geometry.getAttribute("position").count;
    if (object instanceof T.SkinnedMesh) skeletons.add(object.skeleton);
  });
  if (!vertexCount) throw new Error("Quinn preview model contains no surface vertices");
  const geometry = new T.BufferGeometry();
  geometry.name = "Shared preview surface";
  const positions = new T.BufferAttribute(new Float32Array(vertexCount * 3), 3).setUsage(T.DynamicDrawUsage);
  const normals = new T.BufferAttribute(new Float32Array(vertexCount * 3), 3).setUsage(T.DynamicDrawUsage);
  const tangents = new T.BufferAttribute(new Float32Array(vertexCount * 4), 4).setUsage(T.DynamicDrawUsage);
  const uv = new T.BufferAttribute(new Float32Array(vertexCount * 2), 2);
  const color = new T.BufferAttribute(new Float32Array(vertexCount * 4).fill(1), 4);
  const indices: number[] = [];
  for (const { mesh, offset } of meshes) {
    const g = mesh.geometry, sourceUV = g.getAttribute("uv");
    const count = g.getAttribute("position").count;
    for (let i = 0; i < count; i++) uv.setXY(offset + i, sourceUV?.getX(i) ?? 0, sourceUV?.getY(i) ?? 0);
    for (let i = 0; i < (g.index?.count ?? count); i++) indices.push(offset + (g.index?.getX(i) ?? i));
  }
  geometry.setAttribute("position", positions);
  geometry.setAttribute("normal", normals);
  geometry.setAttribute("tangent", tangents);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("color", color);
  geometry.setIndex(indices);
  const position = new T.Vector3(), direction = new T.Vector3(), blended = new T.Vector3();
  const origin = new T.Vector3();
  let scale = 1;
  function skinDirection(entry: typeof meshes[number], index: number, value: T.Vector3, normal: boolean) {
    const mesh = entry.mesh;
    if (mesh instanceof T.SkinnedMesh) {
      value.applyMatrix3(entry.bind);
      const x = value.x, y = value.y, z = value.z;
      const weights = mesh.geometry.getAttribute("skinWeight"), joints = mesh.geometry.getAttribute("skinIndex");
      const matrices = mesh.skeleton.boneMatrices!;
      blended.set(0, 0, 0);
      for (let slot = 0; slot < 4; slot++) {
        const weight = weights.getComponent(index, slot);
        if (!weight) continue;
        const o = joints.getComponent(index, slot) * 16;
        blended.x += weight * (matrices[o] * x + matrices[o + 4] * y + matrices[o + 8] * z);
        blended.y += weight * (matrices[o + 1] * x + matrices[o + 5] * y + matrices[o + 9] * z);
        blended.z += weight * (matrices[o + 2] * x + matrices[o + 6] * y + matrices[o + 10] * z);
      }
      value.copy(blended).applyMatrix3(entry.inverseBind);
    }
    return value.applyMatrix3(normal ? entry.worldNormal : entry.worldDirection).normalize();
  }
  function samplePose(seconds: number, output = geometry) {
    mixer.setTime(seconds);
    rig.updateMatrixWorld(true);
    for (const skeleton of skeletons) skeleton.update();
    const p = output.getAttribute("position") as T.BufferAttribute;
    const n = output.getAttribute("normal") as T.BufferAttribute;
    const t = output.getAttribute("tangent") as T.BufferAttribute;
    for (const entry of meshes) {
      const { mesh, offset, normal, tangent } = entry;
      entry.worldNormal.getNormalMatrix(mesh.matrixWorld);
      entry.worldDirection.setFromMatrix4(mesh.matrixWorld);
      if (mesh instanceof T.SkinnedMesh) {
        entry.bind.setFromMatrix4(mesh.bindMatrix);
        entry.inverseBind.setFromMatrix4(mesh.bindMatrixInverse);
      }
      const count = mesh.geometry.getAttribute("position").count;
      for (let i = 0; i < count; i++) {
        mesh.getVertexPosition(i, position).applyMatrix4(mesh.matrixWorld).sub(origin).multiplyScalar(scale);
        p.setXYZ(offset + i, position.x, position.y, position.z);
        direction.fromBufferAttribute(normal, i);
        skinDirection(entry, i, direction, true);
        n.setXYZ(offset + i, direction.x, direction.y, direction.z);
        if (tangent) direction.fromBufferAttribute(tangent, i);
        else direction.set(1, 0, 0);
        skinDirection(entry, i, direction, false);
        // Linear blend skinning can skew the tangent basis; keep the normal-map frame orthogonal.
        const nx = n.getX(offset + i), ny = n.getY(offset + i), nz = n.getZ(offset + i);
        const dot = direction.x * nx + direction.y * ny + direction.z * nz;
        direction.set(direction.x - dot * nx, direction.y - dot * ny, direction.z - dot * nz).normalize();
        if (direction.lengthSq() < 1e-12) direction.set(Math.abs(nz) > .99 ? 1 : ny, Math.abs(nz) > .99 ? 0 : -nx, 0).normalize();
        t.setXYZW(offset + i, direction.x, direction.y, direction.z, tangent?.getW(i) ?? 1);
      }
    }
    p.needsUpdate = n.needsUpdate = t.needsUpdate = true;
  }
  function play(index: number) {
    mixer.stopAllAction();
    mixer.clipAction(clips[index]).reset().setLoop(T.LoopRepeat, Infinity).play();
  }
  const envelopes = clips.map(() => new T.Box3()), total = new T.Box3(), pose = new T.Box3();
  for (let clip = 0; clip < clips.length; clip++) {
    play(clip);
    for (let frame = 0; frame < 16; frame++) {
      samplePose(clips[clip].duration * frame / 16);
      pose.setFromBufferAttribute(positions);
      envelopes[clip].union(pose);
      total.union(pose);
    }
  }
  scale = 2.4 / Math.max(.001, total.max.y - total.min.y);
  origin.set((total.min.x + total.max.x) * .5, total.min.y, (total.min.z + total.max.z) * .5);
  for (const envelope of envelopes) {
    envelope.min.sub(origin).multiplyScalar(scale);
    envelope.max.sub(origin).multiplyScalar(scale);
    envelope.expandByScalar(.045);
  }
  return {
    geometry, clips, envelopes, samplePose, play,
    dispose() {
      mixer.stopAllAction(); mixer.uncacheRoot(rig); geometry.dispose();
      for(const skeleton of skeletons) skeleton.dispose();
    },
  };
}

export function createPreviewModelFromAsset(source: T.Object3D, animations: T.AnimationClip[],
    options: { animation?: number; model?: BuiltinPreviewModelId } = {}) {
  return createPreviewModelController(createQuinnSampler(source,animations), options);
}

/** Primitive previews never need a rig, skinning buffers or animation envelopes.
 * Prepare the optional Quinn sampler on demand before committing an inspector edit. */
function createPreviewModelController(sampler: ReturnType<typeof createQuinnSampler> | undefined,
    options: { animation?: number; model?: BuiltinPreviewModelId },
    loader?: () => Promise<ReturnType<typeof createQuinnSampler>>) {
  const geometry = new T.BufferGeometry();
  geometry.name = "Shared preview surface";
  const bounds = new T.Box3();
  let animation = T.MathUtils.clamp(Math.round(options.animation ?? defaultPreviewAnimation), 0, previewAnimationNames.length-1);
  let model: PreviewModelId = options.model ?? "quinn", speed = 1, phase = 0, lastTime = 0, dirty = true, version = 0;
  let disposed = false, pending: Promise<boolean> | undefined;
  let localTemplate: T.BufferGeometry | undefined, localBytes: Blob | undefined, importRevision=0;
  const defaultModel = options.model ?? "quinn";
  const duration = () => sampler?.clips[animation].duration ?? 1;
  const state = {model: model === "quinn" ? "Quinn" : model as string, animation:previewAnimationNames[animation] as string,duration:duration(),phase};
  function updateBounds(){
    bounds.copy(model==="quinn"&&sampler?sampler.envelopes[animation]:geometry.boundingBox!);
    geometry.boundingBox=bounds.clone();geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
  }
  function samplePose(seconds:number){sampler?.samplePose(seconds,geometry);}
  function play(){sampler?.play(animation);}
  function replaceModel(next: PreviewModelId, force=false){
    if(disposed||(!force&&next===model)||(next==="custom"&&!localTemplate)||(next==="quinn"&&!sampler))return;
    const replacement=next==="quinn"?sampler!.geometry:next==="custom"?localTemplate!:createPreviewPrimitive(next);
    geometry.dispose();geometry.copy(replacement);
    for(const key of ["position","normal","tangent"])(geometry.getAttribute(key) as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
    model=next;state.model=next==="quinn"?"Quinn":next;
    if(next==="quinn"){play();samplePose(phase);state.duration=duration();}
    else if(next!=="custom")replacement.dispose();
    updateBounds();dirty=true;version++;
  }
  function installLocal(replacement:T.BufferGeometry,bytes:Blob){
    localTemplate?.dispose();localTemplate=replacement;localBytes=bytes;replaceModel("custom",true);
  }
  function prepareModel(next:PreviewModelId):boolean|Promise<boolean>{
    if(disposed)return false;
    if(next!=="quinn"||sampler)return true;
    if(!loader)return false;
    pending??=loader().then(loaded=>{
      if(disposed){loaded.dispose();return false;}
      sampler=loaded;state.duration=duration();return true;
    }).finally(()=>{pending=undefined;});
    return pending;
  }
  const controls:PreviewAnimationControl[]=[
    {label:"PreviewAnimation",value:animation,min:0,max:previewAnimationNames.length-1,step:1,set(value){
      if(!Number.isFinite(value))return;
      animation=this.value=T.MathUtils.clamp(Math.round(value),0,previewAnimationNames.length-1);
      phase=0;play();dirty=true;state.animation=previewAnimationNames[animation];state.duration=duration();state.phase=0;
      if(model==="quinn"){samplePose(0);updateBounds();}version++;
    }},
    {label:"AnimationSpeed",value:1,min:.25,max:2,step:.05,set(value){
      if(Number.isFinite(value))speed=this.value=T.MathUtils.clamp(value,.25,2);
    }},
  ];
  replaceModel(defaultModel,true);
  return {
    geometry,bounds,controls,state,defaultModel,prepareModel,
    get hasLocalModel(){return !!localTemplate;},
    get localModelFile(){return model==="custom"?localBytes:undefined;},
    async importLocalModel(files:File[]){
      const revision=++importRevision;
      const {loadLocalPreviewModel,encodeLocalGeometry}=await import("./local-preview-model");
      const replacement=await loadLocalPreviewModel(files);
      if(disposed||revision!==importRevision){replacement.dispose();return false;}
      let bytes:Blob;
      try{bytes=encodeLocalGeometry(replacement);}catch(error){replacement.dispose();throw error;}
      installLocal(replacement,bytes);return true;
    },
    async restoreLocalModel(bytes:Blob){
      const revision=++importRevision;
      const {decodeLocalGeometry}=await import("./local-preview-model");
      const replacement=decodeLocalGeometry(await bytes.arrayBuffer());
      if(disposed||revision!==importRevision){replacement.dispose();return false;}
      installLocal(replacement,bytes);return true;
    },
    get model(){return model;},
    get version(){return version;},
    get animated(){return model==="quinn";},
    setModel:replaceModel,
    update(time:number){
      if(disposed)return false;
      const elapsed=Math.max(0,time-lastTime);
      if(time<lastTime){phase=0;dirty=true;}
      lastTime=time;
      if(model!=="quinn"||!sampler||(!dirty&&!elapsed))return false;
      phase=T.MathUtils.euclideanModulo(phase+elapsed*speed,duration());
      samplePose(phase);state.phase=phase;state.animation=previewAnimationNames[animation];state.duration=duration();dirty=false;
      return true;
    },
    restorePhase(seconds:number){
      if(disposed||!Number.isFinite(seconds))return false;
      phase=T.MathUtils.euclideanModulo(Math.max(0,seconds),duration());
      state.phase=phase;dirty=true;if(model==="quinn")samplePose(phase);return true;
    },
    reset(){phase=0;lastTime=0;dirty=true;play();if(model==="quinn")samplePose(0);state.phase=0;},
    dispose(){
      if(disposed)return;disposed=true;geometry.dispose();sampler?.dispose();localTemplate?.dispose();
      localBytes=undefined;importRevision++;
    },
  };
}
