import * as T from "three";
import type { SceneResources } from "./viewer";

// Keep the source teapot, Fresnel pass, cutout sample, mirror shader and
// RenderTexture. The original secondary camera is fixed far behind a black box.
export function installMirror(data:SceneResources) {
  const {scene, nodes, manifest} = data;
  const node = (name:string) => nodes[manifest.nodes.findIndex(n => n.name===name)];
  const mesh = (parent:T.Object3D) => parent.children.find((c):c is T.Mesh=>c instanceof T.Mesh)!;
  const mirror = mesh(node("mirror"));
  const teapot = mesh(node("Teapot (2)"));
  const frame = mesh(node("GameObject").children.find(c=>c.name==="Cube (1)")!);
  const marker = mesh(node("GameObject").children.find(c=>c.name==="Cube")!);
  const capture = node("Camera").children.find((c):c is T.PerspectiveCamera=>c instanceof T.PerspectiveCamera)!;
  const resources:(T.Material|T.BufferGeometry)[]=[];
  const group = new T.Group();
  scene.add(group);
  scene.updateMatrixWorld(true);
  for (const m of [teapot,frame,marker]) group.attach(m);
  node("Plane").visible = false;
  function place(object:T.Mesh, width:number, x:number, y:number, z:number) {
    const box = new T.Box3().setFromObject(object);
    object.scale.multiplyScalar(width/box.getSize(new T.Vector3()).x);
    box.setFromObject(object);
    const center = box.getCenter(new T.Vector3());
    object.position.add(new T.Vector3(x-center.x,y-box.min.y,z-center.z));
  }
  place(teapot,2.05,-.83,0,2.05);
  place(frame,.51,1.46,0,.96);
  place(marker,.4,1.46,.51,.96);
  const amber = new T.MeshStandardMaterial({color:0xff672d, roughness:.36});
  marker.material = amber;
  resources.push(amber);
  const glaze = (teapot.material as T.ShaderMaterial).uniforms;
  glaze._FresnelScale.value = .19;
  glaze._Color.value.set([.06,.55,.67]);
  const width=4.6, height=2.5, left=-width/2, top=height+.07;
  const plate = new T.Mesh(new T.PlaneGeometry(width,height),mirror.material);
  resources.push(plate.geometry);
  plate.position.set(0,top-height/2,0);
  group.add(plate);
  function trim(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    const part = new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color, roughness:.53,metalness:.14}));
    part.position.set(x,y,z);
    group.add(part);
    resources.push(part.geometry,part.material);
  }
  trim(0,1.49,-.18,6.7,2.98,.16,0x93aab2);
  for(const k of [-1,1]) {
    trim(0,plate.position.y+k*(height/2+.035),0,width+.14,.07,.1,0xcd9457);
    trim(k*(width/2+.035),plate.position.y,0,.07,height,.1,0xcd9457);
  }

  // The source vertex shader mirrors U. Looking from the reflected eye in
  // +Z with an asymmetric frustum projects the four corners onto the plate.
  capture.matrixWorldAutoUpdate = false;
  // A pale wall seen only by the capture camera keeps the spout legible.
  const opposite = new T.Mesh(new T.PlaneGeometry(42,16), new T.MeshBasicMaterial({
    color:new T.Color(.24,.37,.48), side:T.DoubleSide, toneMapped:false,
  }));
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
  scene.userData.showcaseDirection = new T.Vector3(.36,.23,1);
  return () => {
    capture.updateProjectionMatrix = project;
    delete scene.userData.updateMirrorCamera;
    group.removeFromParent();
    resources.forEach(resource=>resource.dispose());
  };
}
