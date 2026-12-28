import * as T from "three";
import { cartoonWaterFraming } from "./cartoon-water-framing";

// The two test floats share the Unity default material. Preserve its tint,
// specular response and bobbing transforms. Paint the markings in object space.
function paintFloats(nodes:T.Object3D[]) {
  const paints=new Set<T.Material>();
  for(const node of nodes) node.traverse(child=>{
    if(child instanceof T.Mesh && !Array.isArray(child.material))paints.add(child.material);
  });
  for (const paint of paints) {
    paint.customProgramCacheKey=()=>"pond-floats";
    paint.onBeforeCompile=program=>{
      program.vertexShader=`varying vec4 buoy;\n`+program.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        buoy=vec4(position,length(modelMatrix[0].xyz));`);
      program.fragmentShader=`varying vec4 buoy;\n`+program.fragmentShader.replace("#include <color_fragment>",`
        #include <color_fragment>
        if(buoy.w>.72) {
          float y=buoy.y+.17*buoy.x;
          float seam=smoothstep(.036,.048,abs(y-.36));
          vec3 coral=mix(vec3(.47,.026,.012),vec3(.95,.13,.033),smoothstep(-.22,.46,y));
          diffuseColor.rgb*=mix(vec3(.97,.91,.67),coral,seam);
        } else {
          vec3 p=abs(buoy.xyz);
          float border=max(min(p.x,p.y),max(min(p.x,p.z),min(p.y,p.z)));
          vec3 stain=mix(vec3(.47,.17,.035),vec3(.95,.54,.125),step(.33,border));
          float strap=1.-smoothstep(.04,.057,abs(buoy.x+.13));
          diffuseColor.rgb*=mix(stain,vec3(.035,.06,.096),strap);
        }`);
    };
    paint.needsUpdate=true;
  }
}

export function dressPond(scene:T.Scene,nodes:T.Object3D[]) {
  paintFloats(nodes.slice(1));
  const shore=scene.getObjectByName("Shoreline");
  const area=cartoonWaterFraming(scene);
  if(!area || !shore)throw Error("Missing waterline for the pond");
  const center=area.getCenter(new T.Vector3()),size=area.getSize(new T.Vector3());
  const group=new T.Group();
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  ray.layers.enableAll();
  const stone=new T.DodecahedronGeometry(1);
  const reed=new T.ConeGeometry(.062,1,5);
  reed.translate(0,.5,0);
  const finish=new T.MeshStandardMaterial({roughness:.81,flatShading:true});
  const pebbles=new T.InstancedMesh(stone,finish,24);
  const leaves=new T.InstancedMesh(reed,finish,40);
  pebbles.count=leaves.count=0;
  const pose=new T.Object3D();
  const color=new T.Color();
  // Cast down onto the authored, non-planar beach. Shore details must not
  // float, or move when WaterBob changes the props' heights.
  for(const [a,scale] of [[.62,.75],[2.07,.76],[3.22,1.02],[5.38,.92]]) {
    const x=center.x+.436*size.x*Math.cos(a);
    const z=center.z+.436*size.z*Math.sin(a);
    for(let i=0;i<16;i++) {
      const rock=i<6, l=i*2.39996+a;
      const d=(rock?.61:.38)*Math.sqrt((i%6)/6)*scale;
      ray.ray.origin.set(x+d*Math.cos(l),area.max.y+3,z+d*Math.sin(l));
      const hit=ray.intersectObject(shore,true)[0];
      if(!hit)continue;
      const s=scale*(rock?.29-.032*i:.39+.36*Math.abs(Math.sin(l*8.)));
      pose.position.copy(hit.point);
      if(rock)pose.position.y+=s*.05;
      pose.rotation.set(Math.sin(l)*.35,l,Math.cos(l)*(rock?.35:.64));
      pose.scale.set(s,rock?s*.74:s,rock?s*.91:s);
      pose.updateMatrix();
      const batch=rock?pebbles:leaves;
      batch.setMatrixAt(batch.count,pose.matrix);
      const tint=rock?[0x65748a,0x89929a,0x434b61]:[0x376960,0x71a353,0x99b94a];
      batch.setColorAt(batch.count++,color.setHex(tint[i%3]));
    }
  }
  group.add(pebbles,leaves);
  scene.add(group);
  return ()=>{
    group.removeFromParent();
    pebbles.dispose();leaves.dispose();
    stone.dispose();reed.dispose();finish.dispose();
  };
}
