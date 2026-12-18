import type { JumpMotor } from "./jump";
import { quinnArmor } from "./armor";
import { bindSwordRig } from "./sword-rig";
import { loadEclipse } from "./cloud-regalia";
import { normalizeQuinnWalk } from "./quinn";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Sunlight } from "./wardrobe";
import { loadTraveler } from "./traveler";

export type Companion = "quinn" | "robot" | "yae";
export type Sources = { quinnModel?: string; quinn?: string; yae?: string };

async function texture(url: string, color = true) {
  const response = await fetch(url);
  if (!response.ok) throw Error("Texture: " + response.status + " " + url);
  // Decode the local 4K source directly to a bounded preview mip chain.
  const bitmap = await createImageBitmap(await response.blob(), {
    // Yae packs emission in alpha, including zero over opaque base color.
    // Resizing or premultiplying before sampling destroys that RGB.
    imageOrientation: "flipY", premultiplyAlpha: "none",
    ...(!color ? {colorSpaceConversion:"none" as const} : {}),
    ...(url.includes("T_Quinn_") ? {
      resizeWidth: url.endsWith("_BN.png") && !matchMedia("(pointer:coarse)").matches ? 2048 : 1024,
      resizeQuality:"high" as const,
    } : {}),
  });
  const map = new T.Texture(bitmap);
  map.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  map.addEventListener("dispose", () => bitmap.close());
  map.needsUpdate = true;
  return map;
}

function disposeRig(rig: T.Object3D, releaseSurfaces?: () => void) {
  const geometries = new Set<T.BufferGeometry>();
  rig.removeFromParent();
  const materials = new Set<T.MeshStandardMaterial>();
  const skeletons = new Set<T.Skeleton>();
  rig.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    geometries.add(node.geometry);
    if (node instanceof T.SkinnedMesh) skeletons.add(node.skeleton);
    for (const surface of [node.material].flat()) materials.add(surface);
  });
  for (const skeleton of skeletons) skeleton.dispose();
  for (const geometry of geometries) geometry.dispose();
  if (releaseSurfaces) releaseSurfaces();
  else for (const surface of materials) { surface.map?.dispose(); surface.dispose(); }
}

// Share the original two material slots and texture decoding with scenes
// that drive Quinn's skeleton with their own contact-aware gait.
export async function loadQuinnRig(url: string, light:Sunlight, maps?: string) {
  const {scene: actor, animations} = await new GLTFLoader().loadAsync(url);
  const mesh = actor.getObjectByName("SKM_Quinn_Simple_LOD2") as T.SkinnedMesh;
  // Quinn.glb concatenates the Unity submeshes without changing triangle
  // order. Restore the two source slots on this instance only.
  if (mesh?.geometry.index?.count !== 38994) throw Error("Unexpected Quinn LOD");
  mesh.frustumCulled = false;
  (mesh.material as T.Material).dispose();
  mesh.geometry.addGroup(0, 15777, 0);
  mesh.geometry.addGroup(15777, 23217, 1);
  const armor = await quinnArmor(maps,light,texture).catch(error=>{
    disposeRig(actor);
    throw error;
  });
  mesh.material = armor.materials;
  normalizeQuinnWalk(actor, animations);
  return { actor, animations, dispose: () => disposeRig(actor,armor.dispose) };
}

async function quinn(url: string, light:Sunlight, maps?: string) {
  const {actor,animations,dispose} = await loadQuinnRig(url,light,maps);
  const mixer = new T.AnimationMixer(actor);
  const [idle,walk,run] = ["Idle","Walking","Running"].map(name =>
    {
      const clip = T.AnimationClip.findByName(animations,name);
      if (!clip) throw Error("Missing Quinn clip: "+name);
      return mixer.clipAction(clip).play();
    });
  actor.scale.setScalar(1.82/2.4);
  let time = 0, phase = 0;
  return {
    actor,
    pose(dt:number, speed:number) {
      const moving = T.MathUtils.smoothstep(speed,0,1.35);
      const fast = T.MathUtils.smoothstep(speed,1.8,4.1);
      time += dt;
      // Measure displacement per cycle from the planted ball_l track at
      // the rendered scale. Both clips start on the left support foot.
      phase += dt * speed / T.MathUtils.lerp(2.21, 3.27, fast);
      idle.setEffectiveWeight(1-moving);
      walk.setEffectiveWeight(moving*(1-fast));
      run.setEffectiveWeight(moving*fast);
      idle.time = time % idle.getClip().duration;
      // Walk has two cycles, run has three.
      walk.time = phase % 2 * walk.getClip().duration / 2;
      run.time = phase % 3 * run.getClip().duration / 3;
      mixer.update(0);
    },
    reset(){ time = phase = 0; },
    snapshot(){ const t=time,p=phase;return ()=>{time=t;phase=p;}; },
    dispose(){ mixer.stopAllAction(); mixer.uncacheRoot(actor); dispose(); },
  };
}

async function yae(base: string, light: Sunlight) {
  const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js");
  // The FBX references the original author's PNG filenames, not the
  // Unity project's remapped files. Import geometry and skin only; the
  // per-slot materials below own all texture reads and their lifetimes.
  class GeometryOnly extends T.TextureLoader {
    override load() { return new T.Texture<HTMLImageElement>(); }
  }
  const manager = new T.LoadingManager();
  manager.addHandler(/\.png$/i, new GeometryOnly(manager));
  const actor = await new FBXLoader(manager).loadAsync(base + "YaeMiko.fbx");
  const [{wardrobe},{outfit}] = await Promise.all([import("./wardrobe"),import("./outfit")]);
  const simulation=outfit(actor);
  const look=await wardrobe(base,light,texture).catch(error=>{disposeRig(actor);throw error;});
  const silhouettes:T.SkinnedMesh[]=[];
  actor.traverse(node=>{
    if (!(node instanceof T.Mesh)) return;
    if (node.name === "EffectMesh") { node.visible = false; return; }
    node.frustumCulled = false;
    const bind = (m:T.Material) => {
      m.dispose();
      const part=m.name.split("_").at(-1)!;
      const surface=look.materials.get(part);
      if (!surface) throw Error("Unknown costume slot "+part);
      return surface;
    };
    if (node instanceof T.SkinnedMesh && !/eye|brow/i.test(node.name)) silhouettes.push(node);
    node.material = Array.isArray(node.material) ? node.material.map(bind) : bind(node.material);
  });
  silhouettes.forEach(look.outline);
  // Apply additive swings around the imported character-space lateral axis.
  // The local costume rig uses different bind axes on the left and right.
  actor.updateMatrixWorld(true);
  function joint(name:string) {
    const node = actor.getObjectByName("Bip001_"+name);
    if (!node) throw Error("Missing Yae joint: "+name);
    const bind=node.quaternion.clone();
    const axis=new T.Vector3(1,0,0).applyQuaternion(node.parent!.getWorldQuaternion(new T.Quaternion()).invert());
    return (angle:number) => node.quaternion.setFromAxisAngle(axis,angle).multiply(bind);
  }
  const legs = ["L_","R_"].map(side => ({
    thigh:joint(side+"Thigh"), knee:joint(side+"Calf"), arm:joint(side+"UpperArm"), elbow:joint(side+"Forearm"),
  }));
  const spine=joint("Spine");
  let time=0, phase=0;
  return {
    actor,
    settle: simulation.integrate,
    pose(dt:number,speed:number,_wind:number,_flow:T.Vector2,jump?:JumpMotor) {
      time+=dt;
      // The common motion layer handles takeoff, knee bend and landing.
      const air = jump?.air ?? 0;
      const move=(1-air)*T.MathUtils.smoothstep(speed,0,1.4),run=T.MathUtils.smoothstep(speed,1.75,4);
      phase+=dt*speed*2*Math.PI/(1.45+1.35*run);
      const breathe=.018*Math.sin(2.5*time);
      actor.position.y=.005+move*(.035+.05*run)*Math.sin(phase)**2;
      spine(breathe+.14*run);
      legs.forEach(({thigh,knee,arm,elbow},i)=>{
        const swing=Math.sin(phase)*(i?-1:1)*move;
        const lift=Math.max(0,Math.cos(phase)*(i?-1:1))*move;
        thigh(-swing*(.42+.28*run)-.24*lift);
        knee((.52+.74*run)*lift);
        arm(swing*(.36+.23*run)+breathe);
        elbow(-move*(.22+.66*run));
      });
      const yaw=actor.parent?.rotation.y ?? 0;
      look.facing.set(Math.sin(yaw),0,Math.cos(yaw));
    },
    reset(){time=phase=0;simulation.reset();},
    snapshot(){const t=time,p=phase,restore=simulation.snapshot();return ()=>{time=t;phase=p;restore();};},
    dispose(){disposeRig(actor,look.dispose);},
  };
}

async function armedCompanion(kind: "quinn" | "yae", body: ReturnType<typeof yae | typeof quinn>) {
  // Both loads own GPU resources. Wait for both before disposing a partial result.
  const [avatar, blade] = await Promise.allSettled([body, loadEclipse()]);
  if (avatar.status === "rejected") {
    if (blade.status === "fulfilled") blade.value.dispose();
    throw avatar.reason;
  }
  const traveler = avatar.value;
  if (blade.status === "rejected") {
    traveler.dispose();
    throw blade.reason;
  }
  const eclipse = blade.value;
  function dispose() { eclipse.dispose(); traveler.dispose(); }
  try {
    const rig = bindSwordRig(traveler.actor, kind);
    return { ...traveler, rig, eclipse, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

export function loadCompanion(id: Companion, robotURL: string, sources: Sources, light: Sunlight):
  ReturnType<typeof armedCompanion | typeof loadTraveler> {
  if (id === "robot") return loadTraveler(robotURL);
  if (id === "yae") {
    if (!sources.yae) throw Error("Missing local Yae model");
    return armedCompanion(id, yae(sources.yae, light));
  }
  const url = sources.quinnModel ?? new URL("Quinn.glb", new URL(robotURL, document.baseURI)).href;
  return armedCompanion(id, quinn(url, light, sources.quinn));
}
