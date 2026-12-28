import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createPoolCharacter } from "../unity/pool-character";
import { createPreviewPrimitive } from "../catalog/preview-model";

export const ssprFloorY = -.65;
export const ssprFloorBounds = [-2.65,2.65,-2.25,2.85] as const;

/** A compact architectural study: one planar receiving surface and
 * unmistakable vertical objects. No mirror cameras or reflected meshes. */
export async function createSsprCourtyard(root:T.Group,technique:"sspr"|"ssr"="sspr") {
  const rayTrace=technique==="ssr";
  const floorY=ssprFloorY;
  const stone=new T.MeshStandardMaterial({color:rayTrace?0x686f79:0x777d7e,roughness:.42,metalness:.06});
  const dark=new T.MeshStandardMaterial({color:0x343c43,roughness:.48,metalness:.18});
  const bronze=new T.MeshStandardMaterial({color:rayTrace?0xb08458:0xad7948,roughness:.31,metalness:.65});
  const teal=new T.MeshStandardMaterial({color:rayTrace?0x355c86:0x327e83,roughness:.29,metalness:.3});
  const amber=new T.MeshStandardMaterial({color:0xffc68c,emissive:0xffa348,emissiveIntensity:2.2,roughness:.3});
  const blue=new T.MeshStandardMaterial({color:0xa1e8ef,emissive:0x63cfe8,emissiveIntensity:1.6,roughness:.3});
  function box(name:string,w:number,h:number,d:number,x:number,y:number,z:number,mat:T.Material) {
    const radius=Math.min(.035,Math.min(w,h,d)*.18);
    const object=new T.Mesh(radius>.005?new RoundedBoxGeometry(w,h,d,2,radius):new T.BoxGeometry(w,h,d),mat);
    object.name=name;object.position.set(x,y,z);object.castShadow=true;object.receiveShadow=true;
    root.add(object);return object;
  }
  // Subtle tiled stone at a constant height, rather than geometry that punches
  // holes in the planar receiver. Stable seeded grain, no network texture.
  const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
  const context=canvas.getContext("2d")!;
  let seed=4719;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const image=context.createImageData(512,512);
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const i=(y*512+x)*4;
    const joint=x%128<2||y%128<2;
    const grain=Math.sin(x*.045+y*.032)*3+Math.sin(y*.078-x*.017)*2;
    const vein=y+x*.39+12*grain+6*Math.sin(x*.083+y*.051);
    const variation=grain+14*Math.pow(.5+.5*Math.cos(vein*.071),13);
    const v=joint?48:77+variation+(rand()-.5)*9;
    image.data[i]=v;image.data[i+1]=v+4;image.data[i+2]=v+11;image.data[i+3]=255;
  }
  context.putImageData(image,0,0);
  const map=new T.CanvasTexture(canvas);map.name="Courtyard tile color";map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(2,2);map.anisotropy=8;
  const floorMaterial=new T.MeshStandardMaterial({color:0x8a9cae,map,roughness:.24,metalness:.22});
  const [x0,x1,z0,z1]=ssprFloorBounds;
  // One closed slab, one exact top surface. The old plane and the
  // foundation's nearly coplanar top competed for the resolved depth.
  const thickness=.115;
  const floor=new T.Mesh(new T.BoxGeometry(x1-x0,thickness,z1-z0),
    [dark,dark,floorMaterial,dark,dark,dark]);
  floor.position.set(0,floorY-thickness*.5,(z0+z1)/2);
  floor.receiveShadow=true;floor.name=technique.toUpperCase()+" receiver / polished stone";root.add(floor);
  // Raised, stepped architectural elements along the rear of the courtyard.
  box("Back plinth",4.7,.18,.65,0,floorY+.09,-1.86,stone);
  for(const x of [-1.95,-.70,1.95]) {
    box("Column base",.56,.14,.58,x,floorY+.25,-1.83,dark);
    box("Stone column",.39,2.05,.4,x,floorY+1.345,-1.83,stone);
    box("Column capital",.55,.16,.56,x,floorY+2.45,-1.83,bronze);
    box("Warm vertical inlay",.043,1.78,.018,x+.10,floorY+1.37,-1.609,amber);
  }
  box("Architectural lintel",4.60,.26,.52,0,floorY+2.62,-1.83,stone);
  box("Lintel shadow trim",4.52,.065,.55,0,floorY+2.44,-1.83,dark);
  box("Lintel gold edge",4.56,.032,.047,0,floorY+2.635,-1.557,bronze);
  for(const x of [-1.95,-.70,1.95])
    box("Column shoe",.415,.093,.42,x,floorY+.364,-1.83,bronze);
  // A deep teal wall and light frame give the reflection clear color separation.
  box("Recessed teal wall",2.12,1.82,.16,.60,floorY+1.25,-2.10,teal);
  for(const x of [-.43,1.63])box("Door edge",.055,1.82,.03,x,floorY+1.25,-2.005,blue);
  box("Door light header",2.10,.055,.03,.60,floorY+2.13,-2.005,blue);
  for(let i=0;i<9;i++)box("Bronze screen slat",.055,1.70,.075,.12+i*.13,floorY+1.23,-1.98,bronze);
  for(let i=0;i<3;i++)box("Side step",.84,.10*(i+1),.32,-1.65,floorY+.05*(i+1),-.97-i*.31,stone);
  box("Sculptural pedestal",.58,.39,.58,1.83,floorY+.195,-.46,dark);
  box("Bronze riser",.36,.17,.36,1.83,floorY+.475,-.46,bronze);
  box("Sculpture light",.41,.035,.41,1.83,floorY+.58,-.46,amber);
  const sculpture = new T.Mesh(createPreviewPrimitive("knot"),bronze);
  sculpture.position.set(1.83,floorY+.598,-.46);
  sculpture.scale.setScalar(.244);
  sculpture.rotation.y=-.42;
  sculpture.castShadow=sculpture.receiveShadow=true;
  root.add(sculpture);
  const portal = new T.Mesh(new T.TorusGeometry(.616,.024,12,96),rayTrace?amber:blue);
  portal.position.set(-1.317,floorY+1.347,-1.988);
  root.add(portal);
  // These rails expose discontinuities at the edge of the single receiver.
  if (!rayTrace) {
    for (let i=0; i<9; i++) box("Baluster",.047,.71,.047,2.27,floorY+.355,-1.21+i*.36,bronze);
    box("Handrail",.085,.08,3.01,2.27,floorY+.74,.23,teal);
    box("Handrail light",.019,.029,3.01,2.22,floorY+.74,.23,blue);
  }
  // Both algorithms receive the same moving object in the source pass.
  const beacon = new T.Mesh(createPreviewPrimitive("sphere").center().scale(.2125,.2125,.2125),
    new T.MeshStandardMaterial({color:0xff542d,emissive:0xe52a0b,emissiveIntensity:.62,roughness:.21}));
  beacon.position.set(.73,floorY+.31,.56);
  root.add(beacon);
  // The cached built-in humanoid uses GPU skinning. It is an ordinary object
  // in the source color/depth pass, never a duplicate in the reflection.
  let character:Awaited<ReturnType<typeof createPoolCharacter>>|undefined;
  try {
    character=await createPoolCharacter(root,new T.Vector3(-.20,floorY,-.45),1);
    character.holder.name="Courtyard Quinn";character.holder.scale.setScalar(.76);
    character.holder.rotation.y=.18;
  } catch(error) { console.warn("SSPR character unavailable",error); }
  return {
    floor,
    previewBounds:()=>new T.Box3(new T.Vector3(-2.12,-1.24,-1.92),new T.Vector3(2.12,1.67,1.97)),
    update(time:number){
      beacon.position.x=2.21*Math.sin(time*.71+.39);
      beacon.position.y=floorY+.345+.058*Math.sin(time*1.42);
      character?.update(time);
    },
    dispose(){character?.dispose();map.dispose();},
  };
}
