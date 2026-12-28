import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createPreviewPrimitive } from "../catalog/preview-model";
import type { SceneResources } from "./viewer";

// Keep the source Fresnel pass, cutout sample, mirror shader and
// RenderTexture. The original secondary camera is fixed far behind a black box.
export function installMirror(data:SceneResources) {
  const {scene, nodes, manifest} = data;
  const node = (name:string) => nodes[manifest.nodes.findIndex(n => n.name===name)];
  const mesh = (parent:T.Object3D) => parent.children.find((c):c is T.Mesh=>c instanceof T.Mesh)!;
  const mirror = mesh(node("mirror"));
  const vessel = mesh(node("Teapot (2)"));
  const frame = mesh(node("GameObject").children.find(c=>c.name==="Cube (1)")!);
  const marker = mesh(node("GameObject").children.find(c=>c.name==="Cube")!);
  const capture = node("Camera").children.find((c):c is T.PerspectiveCamera=>c instanceof T.PerspectiveCamera)!;
  const resources:(T.Material|T.BufferGeometry)[]=[];
  const group = new T.Group();
  scene.add(group);
  scene.updateMatrixWorld(true);
  for (const m of [vessel,frame,marker]) group.attach(m);
  const originalVessel=vessel.geometry, originalMarker=marker.geometry, markerMaterial=marker.material;
  vessel.geometry=createPreviewPrimitive("vessel");
  marker.geometry=createPreviewPrimitive("gem");
  vessel.quaternion.identity();
  marker.quaternion.identity();
  resources.push(vessel.geometry,marker.geometry);
  node("Plane").visible = false;
  function place(object:T.Mesh, width:number, x:number, y:number, z:number) {
    const box = new T.Box3().setFromObject(object);
    object.scale.multiplyScalar(width/box.getSize(new T.Vector3()).x);
    box.setFromObject(object);
    const center = box.getCenter(new T.Vector3());
    object.position.add(new T.Vector3(x-center.x,y-box.min.y,z-center.z));
  }
  place(vessel,1.85,-.91,0,1.86);
  place(frame,.68,1.19,0,1.03);
  place(marker,.80,1.19,.68,1.03);
  const amber = new T.MeshStandardMaterial({color:0xff9735, roughness:.19,metalness:.42,flatShading:true});
  marker.material = amber;
  resources.push(amber);
  const glaze = (vessel.material as T.ShaderMaterial).uniforms;
  glaze._FresnelScale.value = .12;
  glaze._Color.value.set([.06,.55,.67]);
  const width=4.6, height=2.5, left=-width/2, top=height+.07;
  const plate = new T.Mesh(new T.PlaneGeometry(width,height),mirror.material);
  resources.push(plate.geometry);
  plate.position.set(0,top-height/2,0);
  group.add(plate);
  function trim(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    const part = new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.021),new T.MeshStandardMaterial({color,roughness:.28,metalness:.53}));
    part.position.set(x,y,z);
    group.add(part);
    resources.push(part.geometry,part.material);
  }
  trim(0,1.38,-.18,5.18,2.76,.16,0x223246);
  trim(0,.032,.02,5.39,.083,.48,0x384455);
  for(const k of [-1,1]) {
    trim(0,plate.position.y+k*(height/2+.035),0,width+.14,.07,.1,0xcd9457);
    trim(k*(width/2+.035),plate.position.y,0,.07,height,.1,0xcd9457);
    trim(k*2.48,plate.position.y,-.08,.022,height,.038,0xe5b67a);
  }

  // The source vertex shader mirrors U. Looking from the reflected eye in
  // +Z with an asymmetric frustum projects the four corners onto the plate.
  capture.matrixWorldAutoUpdate = false;
  // A dark cyclorama is visible only to the reflection camera.
  const opposite = new T.Mesh(new T.PlaneGeometry(42,16), new T.MeshBasicMaterial({
    color:new T.Color(.082,.15,.24), side:T.DoubleSide, toneMapped:false,
  }));
  opposite.material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 roomPoint;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nroomPoint=position.xy+vec2(0.,8.);");
    shader.fragmentShader="varying vec2 roomPoint;\n"+shader.fragmentShader.replace(
      "#include <color_fragment>",`
      #include <color_fragment>
      vec2 q=roomPoint*vec2(.32,.62);
      float ribbon=exp(-abs(abs(roomPoint.x)-3.25)*14.)*exp(-abs(roomPoint.y-1.6)*.65);
      diffuseColor.rgb*=.44+.83*exp(-dot(q,q));
      diffuseColor.rgb+=vec3(.86,.54,.22)*ribbon;`);
  };
  opposite.position.set(0,8,5);
  opposite.userData.mirrorBackdrop = true;
  opposite.layers.set(28);
  capture.layers.enable(28);
  data.camera?.layers.disable(28);
  resources.push(opposite.geometry,opposite.material);
  group.add(opposite);
  const eye = new T.Vector3();
  const project = capture.updateProjectionMatrix;
  capture.updateProjectionMatrix = () => {
    const d = Math.max(.01,eye.z);
    capture.matrixWorld.makeRotationY(Math.PI).setPosition(eye.x,eye.y,-d);
    capture.matrixWorldInverse.copy(capture.matrixWorld).invert();
    capture.projectionMatrix.makePerspective(eye.x+left,eye.x-left,top-eye.y,top-height-eye.y,d+.001,d+100);
    capture.projectionMatrixInverse.copy(capture.projectionMatrix).invert();
  };
  scene.userData.updateMirrorCamera = (camera:T.Camera)=>camera.getWorldPosition(eye);
  scene.userData.showcaseDirection = new T.Vector3(.54,.29,1);
  return () => {
    vessel.geometry=originalVessel;
    marker.geometry=originalMarker;
    marker.material=markerMaterial;
    capture.updateProjectionMatrix = project;
    delete scene.userData.updateMirrorCamera;
    group.removeFromParent();
    resources.forEach(resource=>resource.dispose());
  };
}
