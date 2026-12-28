import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createPreviewPrimitive } from "../catalog/preview-model";

// Directional detail, specular edges and a solid moving subject let the
// three camera lessons show what happens at different spatial frequencies.
export function opticsBench(scene:T.Scene, lesson:string) {
  const bench=new T.Group();
  scene.add(bench);
  const assets=new Set<T.BufferGeometry|T.Material>();
  const enamel=(color:number,metalness=.28,roughness=.32)=>
    new T.MeshStandardMaterial({color,metalness,roughness});
  const navy=enamel(0x18283e), rim=enamel(0xd49a51,.75,.25);
  const jade=enamel(0x247d8b,.48,.24);
  const ivory=enamel(0xf8dcab,.21,.44);
  const coral=enamel(0xbf5239,.36,.31);
  const lamp=new T.MeshBasicMaterial({color:new T.Color(1.94,.76,.21)});
  const mesh=(geometry:T.BufferGeometry,material:T.Material,x:number,y:number,z:number,parent:T.Object3D=bench)=>{
    assets.add(geometry);assets.add(material);
    const part=new T.Mesh(geometry,material);
    part.position.set(x,y,z);
    part.castShadow=part.receiveShadow=true;
    parent.add(part);
    return part;
  };
  const box=(w:number,h:number,d:number)=>new RoundedBoxGeometry(w,h,d,2,Math.min(w,h,d)*.21);
  const marks=(n:number,y:number,z:number,spacing:number,vertical=false)=>{
    const tick=new T.BoxGeometry(.012,.062,.016);
    const ticks=new T.InstancedMesh(tick,ivory,n);
    const pose=new T.Object3D();
    for(let i=0;i<n;i++){
      const step=(i-(n-1)*.5)*spacing;
      pose.position.set(vertical?-.93:step,vertical?y+step:y,z);
      pose.scale.y=i%5?1:2.05;
      pose.rotation.z=vertical?Math.PI/2:0;
      pose.updateMatrix();ticks.setMatrixAt(i,pose.matrix);
    }
    bench.add(ticks);
    assets.add(ivory);assets.add(tick);
  };
  if(lesson==="GlassWithoutGrab") {
    // A bright and a dark reference on each side of the actual refractive
    // pane makes direction and displacement readable even at zero blur.
    mesh(box(2.69,1.64,.13),navy,0,.84,-.12);
    const stripe=box(.132,1.17,.054);
    const colors=[jade,ivory,coral,navy,rim,jade,ivory];
    for(let i=0;i<15;i++)mesh(stripe,colors[i%7],(i-7)*.169,.84,-.028);
    for(const y of [.137,1.54])marks(31,y,.022,.08);
    const dial=mesh(new T.TorusGeometry(.493,.027,10,80),rim,-.37,.81,.085);
    mesh(new T.TorusGeometry(.405,.008,8,80),lamp,dial.position.x,.81,.081);
    mesh(box(.024,.84,.023),ivory,-.37,.81,.098).rotation.z=-.65;
    mesh(new T.SphereGeometry(.064,24,12),navy,-.37,.81,.102);
    scene.userData.showcaseDirection=new T.Vector3(.11,.057,1);
  } else if(lesson==="SeparableBlur") {
    mesh(box(2.81,1.76,.12),navy,0,.91,-.66);
    marks(31,.28,-.57,.079);
    marks(16,.95,-.56,.081,true);
    const bars=box(.086,.94,.086);
    for(let i=0;i<5;i++)mesh(bars,i%2?lamp:coral,.62+i*.14,1.03,-.526);
    mesh(createPreviewPrimitive("knot"),jade,-.44,.032,-.08).scale.setScalar(.543);
    const gem=mesh(createPreviewPrimitive("gem"),rim,.68,.091,.38);
    gem.scale.setScalar(.284);gem.rotation.y=.68;
    mesh(new T.CylinderGeometry(.47,.49,.091,56),navy,.68,.047,.38);
    mesh(new T.CylinderGeometry(.21,.24,.16,48),rim,.68,.15,.38);
    scene.userData.showcaseDirection=new T.Vector3(.21,.235,1);
  } else {
    mesh(box(3,.19,.91),navy,0,.104,0);
    mesh(box(2.89,.016,.82),rim,0,.204,0);
    mesh(box(2.85,.018,.73),navy,0,.216,0);
    marks(31,.107,.465,.089);
    for(const sign of [-1,1]){
      mesh(box(.085,.36,.71),jade,sign*1.42,.299,0);
      mesh(box(.026,.22,.18),lamp,sign*1.42,.314,.359);
    }
    const mover=mesh(createPreviewPrimitive("gem").center(),rim,0,.681,0);
    mover.name="Image motion subject";
    mover.scale.setScalar(.229);
    mesh(new T.TorusGeometry(1.94,.083,10,80),lamp,0,0,0,mover).rotation.x=.24;
    mesh(new T.TorusGeometry(1.72,.038,8,80),ivory,0,0,0,mover).rotation.x=-.63;
    scene.userData.showcaseDirection=new T.Vector3(.034,.18,1);
  }
  return ()=>{
    bench.removeFromParent();
    bench.traverse(part=>{if(part instanceof T.InstancedMesh)part.dispose();});
    for(const asset of assets)asset.dispose();
  };
}
