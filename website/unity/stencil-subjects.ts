import { attachQuinnOutline, bindQuinnMaterial, quinnMaterial } from "../../skills/instanced-grass/src/quinn-npr";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { screenFinish } from "./occlusion-screen";
import { createPreviewModel } from "../catalog/preview-model";
import { slider } from "./behaviors/types";

export async function stencilSubjects(scene: T.Scene) {
  const quinn = await createPreviewModel({model:"quinn"});
  scene.traverse(n=>{if(n instanceof T.Mesh) n.visible=false;});
  scene.userData.gallerySceneCharacters=1;
  const body = quinnMaterial();
  bindQuinnMaterial(body, quinn.quinnMaps);
  const actor = new T.Mesh(quinn.geometry,body);
  actor.userData.galleryCharacter="Quinn";
  const bounds=new T.Box3().setFromObject(actor);
  const h=bounds.max.y-bounds.min.y;
  actor.position.y=-bounds.min.y;
  actor.renderOrder=2;
  const outline = attachQuinnOutline(actor);
  // Preserve Obstacle's Replace(1) and OutlineObject's back-face Greater /
  // Equal(1) / IncrSat. Only the hidden part of Quinn can advance to 2.
  const barrier=screenFinish();
  barrier.stencilWrite=true;
  barrier.stencilRef=1;
  barrier.stencilZPass=T.ReplaceStencilOp;
  const wall = new T.Mesh(new RoundedBoxGeometry(.6*h,.54*h,.075*h,4,.02*h),barrier);
  wall.rotation.y=.25;
  wall.rotation.z=-.058;
  wall.position.set(-.18*h,.29*h,.27*h);
  wall.renderOrder=1;
  const behind = new T.MeshBasicMaterial({
    color:0x00ff00,side:T.BackSide,depthWrite:false,depthFunc:T.GreaterDepth,
    colorWrite:false,stencilWrite:true,stencilRef:1,stencilFunc:T.EqualStencilFunc,
    stencilZPass:T.IncrementStencilOp,
  });
  const hidden = new T.Mesh(actor.geometry,behind);
  hidden.renderOrder=3;
  actor.add(hidden);
  scene.add(actor,wall);
  const camera = new T.PerspectiveCamera(38,16/9,.03,80);
  camera.position.set(.15*h,.72*h,1.8*h);
  camera.lookAt(0,.5*h,0);
  const controls=[slider("Show stencil mask","显示模板遮罩",0,0,1,1,v=>{
    scene.userData.stencilDiagnostic=behind.colorWrite=v>=.5;
  }), slider("Occluder offset","遮挡偏移",0,-1.5,1.5,.05,v=>{wall.position.x=v-.18*h;})];
  return {camera,controls,dispose(){
    wall.geometry.dispose(); barrier.dispose(); outline.material.dispose(); body.dispose(); behind.dispose(); quinn.dispose();
  }};
}
