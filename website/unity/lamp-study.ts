import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// A common exposure target for the camera, desktop and mobile glow paths.
// Only the filaments and frosted bars emit. The pale porcelain is a reference.
export function addLampStudy(scene: T.Scene, filmic: boolean, gammaCapture: boolean) {
  const group = new T.Group();
  group.name = "Ceramic luminaires";
  scene.add(group);
  const lacquer = new T.MeshStandardMaterial({color:0x172337, roughness:.24,metalness:.18});
  const brass = new T.MeshStandardMaterial({color:0xba7832,roughness:.29,metalness:.8});
  const porcelain = new T.MeshStandardMaterial({color:gammaCapture ? 0x5e646d : 0x858b94,roughness:.84});
  const ember = new T.MeshBasicMaterial({color:new T.Color(5,.66,.08),toneMapped:false});
  const ice = new T.MeshBasicMaterial({color:new T.Color(.12,.84,3.8),toneMapped:false});
  const mesh = (g:T.BufferGeometry,m:T.Material,x:number,y:number,z:number) => {
    const object = new T.Mesh(g,m);
    object.position.set(x,y,z);
    object.castShadow = object.receiveShadow = m instanceof T.MeshStandardMaterial;
    group.add(object);
    return object;
  };
  const box = (m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number) =>
    mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(w,h,d)*.2),m,x,y,z);
  const disk = (m:T.Material,r:number,h:number,y:number) =>
    mesh(new T.CylinderGeometry(r,r,h,64),m,-.55,y,.04);
  disk(lacquer,.45,.12,.06);
  disk(brass,.43,.024,.131);
  disk(lacquer,.39,.22,.246);
  disk(brass,.28,.09,.4);
  for(let i=0;i<4;i++) disk(brass,.235,.026,.47+i*.042);
  disk(lacquer,.214,.18,.53);
  // A glass envelope with a reflective contour leaves the coil visible.
  const bulb = new T.MeshPhysicalMaterial({color:0xffcf90,roughness:.14,metalness:.44,
    transparent:true,opacity:.15,depthWrite:false,side:T.DoubleSide});
  const profile = [[.18,.56],[.18,.68],[.25,.8],[.43,.98],[.51,1.22],[.48,1.47],[.36,1.66],[.19,1.76],[0,1.8]];
  const curve = new T.SplineCurve(profile.map(([r,y])=>new T.Vector2(r,y)));
  mesh(new T.LatheGeometry(curve.getPoints(42),72),bulb,-.55,0,.04);
  const coil = Array.from({length:169},(_,i)=>{
    const t=i/168, angle=t*Math.PI*9;
    return new T.Vector3(Math.cos(angle)*.203, .85+t*.655, Math.sin(angle)*.203);
  });
  mesh(new T.TubeGeometry(new T.CatmullRomCurve3(coil),168,.017,7,false),ember,-.55,0,.04);
  for(const side of [-1,1])
    mesh(new T.CylinderGeometry(.012,.012,side>0?.32:.98,10),brass,-.55+side*.203,side>0?.69:1.02,.04);
  const light = new T.PointLight(0xff923e,.42,2.35);
  light.position.set(-.55,1.12,.08); group.add(light);
  box(lacquer,.79,.14,.53,.52,.07,-.3);
  for(let i=0;i<2;i++) {
    const x=.36+i*.265,h=1.45-i*.27;
    box(lacquer,.205,h,.18,x,h*.5+.1,-.32);
    box(brass,.161,h-.18,.024,x,h*.5+.12,-.224);
    box(ice,.105,h-.23,.032,x,h*.5+.12,-.205);
  }
  const fill = new T.PointLight(0x54c6ff,.24,1.55);
  fill.position.set(.56,.78,.035); group.add(fill);
  const vase = [[0,0],[.17,0],[.19,.05],[.22,.29],[.18,.46],[.11,.52],[.11,.61],[.091,.61],[.091,.52],[.14,.39],[0,.29]];
  mesh(new T.LatheGeometry(vase.map(([r,y])=>new T.Vector2(r,y)),64),porcelain,1.04,0,.33);
  mesh(new T.SphereGeometry(.152,36,18),brass,.32,.152,.54);
  if (filmic) {
    const daylight = new T.MeshBasicMaterial({color:new T.Color(2.6,3.4,4.5),toneMapped:false});
    for(let row=0;row<2;row++) for(let col=0;col<3;col++)
      box(daylight,.25,.46,.04,-2.05+col*.285,1+row*.51,-.94);
  }
  return () => {
    group.removeFromParent();
    const materials = new Set<T.Material>();
    for (const child of group.children) if (child instanceof T.Mesh) {
      child.geometry.dispose();
      materials.add(child.material);
    }
    for (const m of materials) m.dispose();
  };
}
