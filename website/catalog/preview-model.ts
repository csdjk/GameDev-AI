import { attachQuinnOutline, bindQuinnMaterial, markQuinnSlots, quinnMaterial, type QuinnLight, type QuinnMaps } from "../../skills/instanced-grass/src/quinn-npr";
import { loadQuinnMaps } from "../../skills/instanced-grass/src/quinn-maps";
import { meadowModelSources } from "./meadow-models";
import { normalizeQuinnWalk } from "../../skills/instanced-grass/src/quinn";
import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { brilliantCut } from "./brilliant-cut";
import { previewCapsule } from "./preview-capsule";
import { lotusBowl } from "./lotus-bowl";
import clothDrape from "./assets/cloth-drape.bin?url&inline";
import { defaultPreviewAnimation, previewAnimationNames, previewModelQueryKey, type PreviewModelId, type BuiltinPreviewModelId } from "./preview-model-options";

export { previewAnimationNames } from "./preview-model-options";
export type PreviewAnimationControl = {
  label: string; value: number; min: number; max: number; step: number;
  set(value: number): void;
};
export type PreviewModelController = ReturnType<typeof createPreviewModelFromAsset>;

let assetPromise: Promise<{ scene: T.Group; animations: T.AnimationClip[]; maps?: QuinnMaps }> | undefined;
function loadQuinnSource() {
  assetPromise ??= import("three/addons/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(import.meta.env.BASE_URL + "models/Quinn.glb"))
    .then(async asset => {
      normalizeQuinnWalk(asset.scene, asset.animations);
      const { quinn } = await meadowModelSources();
      if (!quinn) return asset;
      asset.scene.traverse(node => {
        if (node instanceof T.SkinnedMesh) markQuinnSlots(node.geometry);
      });
      const { maps } = await loadQuinnMaps(quinn);
      return { ...asset, maps };
    })
    .catch(error => { assetPromise = undefined; throw error; });
  return assetPromise;
}
/** The source owns the shared geometry and texture pair. Each actor owns
 * its pose, NPR material, silhouette and skill-light uniforms. */
export async function loadQuinn() {
  const source = await loadQuinnSource();
  return {
    animations: source.animations,
    instantiate(light?: QuinnLight) {
      const actor = clone(source.scene);
      const surface = quinnMaterial(light);
      bindQuinnMaterial(surface, source.maps);
      const skins: T.SkinnedMesh[] = [];
      actor.traverse(node => {
        if (node instanceof T.SkinnedMesh) {
          node.material = surface;
          node.frustumCulled = false;
          node.castShadow = node.receiveShadow = true;
          skins.push(node);
        }
      });
      const hulls = skins.map(skin => attachQuinnOutline(skin));
      return {
        actor,
        dispose() {
          actor.removeFromParent();
          for (const hull of hulls) hull.material.dispose();
          for (const skeleton of new Set(skins.map(s => s.skeleton))) skeleton.dispose();
          surface.dispose();
        },
      };
    },
  };
}

type PreviewOptions = { animation?: number; model?: BuiltinPreviewModelId; tintByBone?:(name:string)=>readonly number[] };
export async function createPreviewModel(options: PreviewOptions = {}) {
  const requested = typeof location === "undefined" ? null : new URLSearchParams(location.search).get(previewModelQueryKey);
  const initial = options.model ?? "quinn";
  if (initial === "quinn" || requested === "quinn") {
    const asset = await loadQuinnSource();
    return createPreviewModelFromAsset(asset.scene, asset.animations, options, asset.maps);
  }
  return createPreviewModelController(undefined, options, async () => {
    const asset = await loadQuinnSource();
    return createQuinnSampler(asset.scene, asset.animations, options.tintByBone, asset.maps);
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

/** Cloth.FBX, baked in Y-up space. Signed fixed point preserves UVs outside
 * [0,1]. Keep the exported normals and triangle diagonals across tight folds. */
export function createClothGeometry() {
  const bytes = atob(clothDrape.slice(clothDrape.indexOf(",") + 1));
  const vertices = 6561, indices = 12800 * 3;
  if (bytes.length !== vertices * 17 + indices * 2) throw Error("Invalid cloth mesh");
  const view = new DataView(Uint8Array.from(bytes, c => c.charCodeAt(0)).buffer);
  const g = new T.BufferGeometry();
  let offset = 0;
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]] as const) {
    const values = new Float32Array(vertices * size);
    for (let i = 0; i < values.length; i++, offset += 2) values[i] = view.getInt16(offset, true) / 25000;
    g.setAttribute(name, new T.BufferAttribute(values, size));
  }
  const triangles = new Uint16Array(indices);
  for (let i = 0; i < indices; i++, offset += 2) triangles[i] = view.getUint16(offset, true);
  g.setIndex(new T.BufferAttribute(triangles, 1));
  g.setAttribute("foldOcclusion", new T.BufferAttribute(new Uint8Array(view.buffer, offset), 1, true));
  return finishGeometry(g);
}

export function previewKnot(segments=112, sides=20) {
  const knot = new T.TorusKnotGeometry(.61,.21,segments,sides).center();
  const scale = 2.4 / knot.boundingBox!.getSize(new T.Vector3()).y;
  return finishGeometry(knot.scale(scale,scale,scale).translate(0,1.2,0));
}

export function createPreviewPrimitive(model: Exclude<BuiltinPreviewModelId, "quinn">) {
  if (model === "cloth") return createClothGeometry();
  if (model === "gem") return finishGeometry(brilliantCut());
  if (model === "vessel") return finishGeometry(lotusBowl());
  if (model === "knot") return previewKnot();
  const geometry = model === "sphere" ? new T.SphereGeometry(1.2, 64, 40)
    : model === "cube" ? new RoundedBoxGeometry(2.4, 2.4, 2.4, 5, .084)
    : model === "capsule" ? previewCapsule()
    : model === "cylinder" ? new T.CylinderGeometry(.86, .86, 2.4, 64, 32)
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
function createQuinnSampler(source: T.Object3D, animations: T.AnimationClip[], tintByBone?:PreviewOptions["tintByBone"], maps?: QuinnMaps) {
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
  // Joint membership and normalized weights are constant across all clips.
  const boneOffsets = new Uint32Array(vertexCount * 4), weights = new Float32Array(vertexCount * 4);
  for (const { mesh, offset } of meshes) {
    const g = mesh.geometry, sourceUV = g.getAttribute("uv");
    const count = g.getAttribute("position").count;
    if (mesh instanceof T.SkinnedMesh) {
      const { skinWeight, skinIndex } = g.attributes;
      const palette = tintByBone && mesh.skeleton.bones.map(bone=>tintByBone(bone.name));
      for (let i = 0; i < count; i++) for (let slot = 0; slot < 4; slot++) {
        const k = (offset + i) * 4 + slot;
        weights[k] = skinWeight.getComponent(i, slot);
        boneOffsets[k] = skinIndex.getComponent(i, slot) * 16;
      }
      if (palette) for (let i = 0; i < count; i++) {
        let dominant = 0;
        for (let j=1; j<4; j++) if (skinWeight.getComponent(i,j)>skinWeight.getComponent(i,dominant)) dominant=j;
        const tint = palette[skinIndex.getComponent(i,dominant)];
        color.setXYZ(offset+i,tint[0],tint[1],tint[2]);
      }
    }
    for (let i = 0; i < count; i++) uv.setXY(offset + i, sourceUV?.getX(i) ?? 0, sourceUV?.getY(i) ?? 0);
    for (let i = 0; i < (g.index?.count ?? count); i++) indices.push(offset + (g.index?.getX(i) ?? i));
  }
  geometry.setAttribute("position", positions);
  geometry.setAttribute("normal", normals);
  geometry.setAttribute("tangent", tangents);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("color", color);
  geometry.setIndex(indices);
  if (maps) markQuinnSlots(geometry);
  const position = new T.Vector3(), direction = new T.Vector3();
  const skin = new T.Matrix3(), translation = new T.Vector3();
  const worldPosition = new T.Matrix4();
  const origin = new T.Vector3();
  let scale = 1;
  // Skeleton.update already computed world * inverseBind for every joint.
  // Blend the affine transform once for the vertex and both basis directions.
  function blendSkin(bones: Float32Array, index: number) {
    let xx = 0, xy = 0, xz = 0, x = 0;
    let yx = 0, yy = 0, yz = 0, y = 0;
    let zx = 0, zy = 0, zz = 0, z = 0;
    for (let k = index * 4; k < index * 4 + 4; k++) {
      const w = weights[k];
      if (!w) continue;
      const o = boneOffsets[k];
      xx += w * bones[o];     yx += w * bones[o + 1]; zx += w * bones[o + 2];
      xy += w * bones[o + 4]; yy += w * bones[o + 5]; zy += w * bones[o + 6];
      xz += w * bones[o + 8]; yz += w * bones[o + 9]; zz += w * bones[o + 10];
      x += w * bones[o + 12]; y += w * bones[o + 13]; z += w * bones[o + 14];
    }
    skin.set(xx, xy, xz, yx, yy, yz, zx, zy, zz);
    translation.set(x, y, z);
  }
  function samplePose(seconds: number, output = geometry, attributes: "bounds" | "surface" | "full" = "full") {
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
      worldPosition.copy(mesh.matrixWorld);
      const skinned = mesh instanceof T.SkinnedMesh;
      if (skinned) {
        entry.bind.setFromMatrix4(mesh.bindMatrix);
        entry.inverseBind.setFromMatrix4(mesh.bindMatrixInverse);
        worldPosition.multiply(mesh.bindMatrixInverse);
        entry.worldNormal.multiply(entry.inverseBind);
        entry.worldDirection.multiply(entry.inverseBind);
      }
      const count = mesh.geometry.getAttribute("position").count;
      for (let i = 0; i < count; i++) {
        if (skinned) {
          blendSkin(mesh.skeleton.boneMatrices!, offset + i);
          // Preserve morph targets, then apply our shared transform instead of skinning twice.
          T.Mesh.prototype.getVertexPosition.call(mesh, i, position);
          position.applyMatrix4(mesh.bindMatrix).applyMatrix3(skin).add(translation);
        } else mesh.getVertexPosition(i, position);
        position.applyMatrix4(worldPosition).sub(origin).multiplyScalar(scale);
        p.setXYZ(offset + i, position.x, position.y, position.z);
        if (attributes === "bounds") continue;
        direction.fromBufferAttribute(normal, i);
        if (skinned) direction.applyMatrix3(entry.bind).applyMatrix3(skin);
        direction.applyMatrix3(entry.worldNormal).normalize();
        n.setXYZ(offset + i, direction.x, direction.y, direction.z);
        if (attributes === "surface") continue;
        if (tangent) direction.fromBufferAttribute(tangent, i);
        else direction.set(1, 0, 0);
        if (skinned) direction.applyMatrix3(entry.bind).applyMatrix3(skin);
        direction.applyMatrix3(entry.worldDirection).normalize();
        // Linear blend skinning can skew the tangent basis; keep the normal-map frame orthogonal.
        const nx = n.getX(offset + i), ny = n.getY(offset + i), nz = n.getZ(offset + i);
        const dot = direction.x * nx + direction.y * ny + direction.z * nz;
        direction.set(direction.x - dot * nx, direction.y - dot * ny, direction.z - dot * nz).normalize();
        if (direction.lengthSq() < 1e-12) direction.set(Math.abs(nz) > .99 ? 1 : ny, Math.abs(nz) > .99 ? 0 : -nx, 0).normalize();
        t.setXYZW(offset + i, direction.x, direction.y, direction.z, tangent?.getW(i) ?? 1);
      }
    }
    p.needsUpdate = true;
    if (attributes !== "bounds") n.needsUpdate = true;
    if (attributes === "full") t.needsUpdate = true;
  }
  function play(index: number) {
    mixer.stopAllAction();
    mixer.clipAction(clips[index]).reset().setLoop(T.LoopRepeat, Infinity).play();
  }
  const envelopes = clips.map(() => new T.Box3()), total = new T.Box3(), pose = new T.Box3();
  for (let clip = 0; clip < clips.length; clip++) {
    play(clip);
    for (let frame = 0; frame < 16; frame++) {
      samplePose(clips[clip].duration * frame / 16, geometry, "bounds");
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
    geometry, clips, envelopes, samplePose, play, maps,
    dispose() {
      mixer.stopAllAction(); mixer.uncacheRoot(rig); geometry.dispose();
      for(const skeleton of skeletons) skeleton.dispose();
    },
  };
}

export function createPreviewModelFromAsset(source: T.Object3D, animations: T.AnimationClip[],
    options: PreviewOptions = {}, maps?: QuinnMaps) {
  return createPreviewModelController(createQuinnSampler(source,animations,options.tintByBone,maps), options);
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
  function samplePose(seconds:number, attributes: "surface" | "full" = "full"){sampler?.samplePose(seconds,geometry,attributes);}
  function play(){sampler?.play(animation);}
  function replaceModel(next: PreviewModelId, force=false){
    if(disposed||(!force&&next===model)||(next==="custom"&&!localTemplate)||(next==="quinn"&&!sampler))return;
    const replacement=next==="quinn"?sampler!.geometry:next==="custom"?localTemplate!:createPreviewPrimitive(next);
    // BufferGeometry.copy preserves each attribute's usage. Only Quinn's
    // sampled attributes are dynamic. Marking primitives dynamic would make
    // both WebGPURenderer backends upload them on every draw.
    geometry.dispose();geometry.copy(replacement);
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
    get quinnMaps(){return model === "quinn" ? sampler?.maps : undefined;},
    get version(){return version;},
    get animated(){return model==="quinn";},
    setModel:replaceModel,
    update(time:number, attributes: "surface" | "full" = "full"){
      if(disposed)return false;
      const elapsed=Math.max(0,time-lastTime);
      if(time<lastTime){phase=0;dirty=true;}
      lastTime=time;
      if(model!=="quinn"||!sampler||(!dirty&&!elapsed))return false;
      phase=T.MathUtils.euclideanModulo(phase+elapsed*speed,duration());
      samplePose(phase,attributes);state.phase=phase;state.animation=previewAnimationNames[animation];state.duration=duration();dirty=false;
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
