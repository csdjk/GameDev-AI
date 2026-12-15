import * as T from "three";
import type { Item } from "./index-types";
import { addLampStudy } from "./lamp-study";
import { nightLayer } from "./post-layer";
import { stencilSubjects } from "./stencil-subjects";

export function framePencilSketch(frame: {camera:T.PerspectiveCamera;target:T.Vector3;bounds:T.Box3}) {
  const height=frame.bounds.max.y-frame.bounds.min.y;
  const shift=.23*height;
  frame.target.y+=shift;
  frame.camera.position.y+=shift;
  frame.camera.zoom=Math.min(2,Math.max(1,frame.camera.aspect*2));
  frame.camera.updateProjectionMatrix();
  frame.camera.updateMatrixWorld();
}

export async function preparePostSubjects(scene: T.Scene, item: Item, authored?: T.Camera | null, primary?: T.ShaderMaterial) {
  if(item.name==="CoverDissolve") {
    const plate=await nightLayer();
    scene.userData.transitionPlate=plate;
    return {camera:undefined,dispose:()=>plate.dispose()};
  }
  if(item.name==="fire" && item.group==="Shader2D" && primary) primary.uniforms._scale.value=.51;
  if(item.name==="PencilSketch") {
    scene.traverseVisible(mesh=>{
      if (!(mesh instanceof T.Mesh && mesh.material instanceof T.ShaderMaterial)) return;
      const material=mesh.material;
      if (!material.uniforms._TileFactor || !material.uniforms._Level1) return;
      material.uniforms._TileFactor.value=4;
      // Keep the six original hatch levels, bending the screen-space strokes
      // toward the underlying normal to convey the helmet and armour planes.
      material.fragmentShader=material.fragmentShader.replace("vs_TEXCOORD0.xy / vs_TEXCOORD0.ww",
        "(mat2(.84,.54,-.54,.84)*(vs_TEXCOORD0.xy/vs_TEXCOORD0.ww)+.026*normalize(vs_TEXCOORD1.xyz).xy)");
    });
  }
  if(item.kind==="scene" && item.name==="ShieldOutline") return stencilSubjects(scene);
  if(item.kind==="scene" && item.name==="MotionBlur") {
    const crate=scene.getObjectByName("Cube");
    if(!crate) throw Error("Missing motion blur crate");
    for (const name of ["Cube (1)","Cube (2)","Cube (3)","Plane"]) {
      const prop=scene.getObjectByName(name);
      if(prop) prop.visible=false;
    }
    crate.position.set(0,.72,0);
    crate.rotation.set(-.14,.48,.12);
    const old=scene.onBeforeRender;
    scene.onBeforeRender=function(...args){
      old.apply(this,args);
      const time=Number(scene.userData.unityTime ?? 0);
      crate.position.x=1.12*T.MathUtils.clamp(Math.sin(2.5*time+.21)*1.52,-1,1);
      crate.updateMatrixWorld();
    };
    const camera=new T.PerspectiveCamera(36,16/9,.03,60);
    camera.position.set(0,1.18,3.86);
    camera.lookAt(0,.72,0);
    return {camera,dispose(){scene.onBeforeRender=old;}};
  }
  if (item.kind === "shader" && (item.name === "OutLine" || item.name === "OutLine_c")) {
    // Keep the three screen passes off the character surface itself.
    const model = scene.getObjectByName("Shared material preview")?.getObjectByProperty("isMesh", true);
    if (!(model instanceof T.Mesh)) throw Error("Missing outline surface");
    const body = new T.MeshStandardMaterial({ color: 0x93abc2, roughness: .64 });
    model.material = body;
    return {camera:undefined,dispose:()=>body.dispose()};
  }
  if (/^(Bloom|BloomMobile|ACES|MobileACES)$/.test(item.name)) {
    if (item.kind === "scene") scene.traverse(node => {
      if (node instanceof T.Mesh || node instanceof T.Sprite) node.visible=false;
    });
    const camera = new T.PerspectiveCamera(34,16/9,.02,60);
    camera.position.set(.64,1.69,3.92);
    camera.lookAt(.02,.92,0);
    camera.updateMatrixWorld();
    return {camera,dispose:addLampStudy(scene,item.name.endsWith("ACES"),item.kind==="scene")};
  }
  if (item.kind !== "scene") return;
  if (item.name === "OutLine" || item.name === "OutLine_PostProcess" || item.name === "OutLine_EdgeDetection") {
    const body = new T.Box3();
    scene.updateMatrixWorld(true);
    scene.traverseVisible(mesh => {
      if (mesh instanceof T.Mesh && mesh.userData.galleryCharacter)
        body.expandByObject(mesh);
    });
    if (!authored || body.isEmpty()) return;
    const target = body.getCenter(new T.Vector3());
    const wall = scene.getObjectByName("Wall");
    if (item.name === "OutLine_PostProcess" && wall) {
      // The wall quad's local Z axis runs across the actor. Leave one side exposed.
      wall.scale.z *= .35;
      wall.position.x -= .36;
      wall.position.y -= .11;
    }
    const camera = new T.PerspectiveCamera(42, 16/9, .03, 80);
    camera.layers.mask = authored.layers.mask;
    const distance = body.getSize(new T.Vector3()).y * 1.78;
    camera.position.copy(authored.getWorldDirection(new T.Vector3())).multiplyScalar(-distance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    return { camera, dispose() {} };
  }
}
