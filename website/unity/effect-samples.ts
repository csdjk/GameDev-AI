import * as T from "three";
import { fieldJournal } from "./field-journal";
import { motionProp } from "./motion-props";
import { prepareOrb } from "./program-vfx";
import { slider } from "./behaviors/types";
import { prepareSnowSurface } from "./behaviors/snow-surface";
import type { Item } from "./index-types";
import type { SceneResources } from "./viewer";

type Sample = {
  dispose():void;
  update?(time:number):void;
  gestures?: ReturnType<typeof motionProp>["gestures"];
  controls?: ReturnType<typeof slider>[];
};

// Hide the source comparison board but retain its material instances. Their
// bindings, texture replacements, render passes and parameter history stay live.
function clearBoard(scene:T.Scene) {
  for (const child of scene.children) if (!(child instanceof T.Light)) child.visible=false;
}

// Each streamline runs once around the duct. A tapered alpha profile
// gives the scrolling UVs a visible leading edge and a fading tail.
function airflow(scene:T.Scene, material:T.ShaderMaterial):Sample {
  clearBoard(scene);
  const rows=128, cols=512;
  const pixels=new Uint8Array(rows*cols*4);
  for(let i=0;i<rows;i++){
    const lane=i/8, id=Math.floor(lane);
    const offset=id*.618+Math.sin(id*2.73)*.19;
    for(let j=0;j<cols;j++){
      const phase=T.MathUtils.euclideanModulo(j/cols+offset,1);
      const width=Math.abs(lane-id-.5+.13*Math.sin(j/cols*Math.PI*4+id));
      const tail=Math.exp(-phase*(3+id%4*2));
      const alpha=tail*(1-T.MathUtils.smoothstep(width,.09,.32));
      pixels.set([255,255,255,Math.round(alpha*255)],4*(i*cols+j));
    }
  }
  const streak=new T.DataTexture(pixels,cols,rows);
  streak.magFilter=T.LinearFilter;
  streak.minFilter=T.LinearMipMapLinearFilter;
  streak.generateMipmaps=true;
  streak.wrapS=streak.wrapT=T.RepeatWrapping;
  streak.needsUpdate=true;
  const u=material.uniforms;
  u._MainTex.value=streak;
  u._Color.value.set([.26,.93,1,1]);
  u._Speed.value=.33;
  u._TexScale.value=1;
  material.transparent=true;
  material.side=T.DoubleSide;
  material.depthWrite=false;
  material.blending=T.AdditiveBlending;
  const tube=new T.TorusGeometry(1.32,.27,64,144);
  const flow=new T.Mesh(tube,material);
  flow.rotation.x=-.66;
  scene.userData.showcaseDirection=new T.Vector3(.2,.32,1);
  scene.add(flow);
  return {dispose(){flow.removeFromParent();tube.dispose();streak.dispose();}};
}

function energyColumn(scene:T.Scene, materials:T.ShaderMaterial[], selected:string): Sample {
  const ordered = ["EnergyColumnBlack","EnergyColumnCenter","EnergyColumnWhite"].map(name=>{
    const material=materials.find(m=>m.name===name);
    if (!material) throw new Error("Missing beam material "+name);
    return material;
  });
  clearBoard(scene);
  const group=new T.Group();
  const owned:(T.BufferGeometry|T.Material)[]=[];
  const metal=new T.MeshStandardMaterial({color:0x334457,metalness:.76,roughness:.28});
  const lip=new T.MeshStandardMaterial({color:0xe9ab63,metalness:.63,roughness:.32});
  const lamp=new T.MeshBasicMaterial({color:0x70ebff});
  owned.push(metal,lip,lamp);
  const layers=ordered.map((m,i)=>{
    const focus=m.name.toLowerCase()===selected.toLowerCase();
    const radius=[.45,.19,.355][i]*(focus?1.17:1);
    const geometry=new T.CylinderGeometry(radius*.92,radius,4.98,88,1,true);
    geometry.rotateZ(-Math.PI/2);
    const uv=geometry.getAttribute("uv");
    for(let j=0;j<uv.count;j++) uv.setXY(j,uv.getX(j)*2,uv.getY(j)*.56);
    owned.push(geometry);
    const tube=new T.Mesh(geometry,m);
    tube.renderOrder=i*2;
    m.transparent=true;
    m.depthWrite=false;
    m.forceSinglePass=true;
    m.uniforms._Area.value=focus?[.44,.24,.48][i]:[.59,.39,.66][i];
    m.uniforms._Speed.value=[-.39,.72,-.95][i];
    m.uniforms._Color.value.set([[.05,.11,.26,1],[.45,.98,1,1],[.07,.48,1,1]][i]);
    if(i>0){
      m.uniforms._Strength.value=focus?1.48:.84;
      m.uniforms._GlowRange.value=focus?.14:.045;
      m.uniforms._GlowColor.value.set([.05,.5,1,.45]);
    }
    if(i===1){
      m.uniforms._CenterColor.value.set(focus?[1,.96,.66,1]:[.83,1,1,1]);
      m.uniforms._EdgeColor.value.set(focus?[1,.35,.04,1]:[.1,.66,1,1]);
    }
    if(i===2)m.uniforms._Color1.value.set(focus?[.97,1,1,1]:[.4,.75,1,1]);
    group.add(tube);
    return tube;
  });
  // Two ceramic collars give all three layers the same endpoints.
  for(const side of [-1,1]) {
    for(const [x,r,w,mat] of [[2.58,.59,.27,metal],[2.45,.57,.055,lip],[2.398,.49,.06,lamp],
      [2.78,.39,.16,metal],[2.85,.35,.05,lip]] as const) {
      const g=new T.CylinderGeometry(r,r,w,64);
      owned.push(g);
      const ring=new T.Mesh(g,mat);
      ring.rotation.z=Math.PI/2;
      ring.position.x=x*side;
      ring.userData.previewOccluder=true;
      group.add(ring);
    }
  }
  group.rotation.z=.18;
  scene.userData.showcaseDirection=new T.Vector3(.43,.29,1);
  scene.add(group);
  return {
    controls:[slider("Isolate selected layer","单看当前层",0,0,1,1,v=>{
      layers.forEach((mesh,i)=>{mesh.visible=v<.5||ordered[i].name.toLowerCase()===selected.toLowerCase();});
    })],
    dispose(){group.removeFromParent();owned.forEach(asset=>asset.dispose());},
  };
}

export function prepareEffectSample(scene:T.Scene,item:Item,data?:SceneResources,single?:T.ShaderMaterial):Sample|undefined {
  const materials=single?[single]:[...(data?.materials.values()??[])].filter((m):m is T.ShaderMaterial=>m instanceof T.ShaderMaterial);
  const name=item.name;
  if(name==="airflow"){
    const air=materials.find(mat=>mat.uniforms._TexScale && mat.uniforms._Speed);
    if(!air)throw Error("Missing airflow texture and speed inputs");
    return airflow(scene,air);
  }
  if(name==="Geometry_hair" || name==="Geometry_particl"){
    for(const m of materials) {
      const u=m.uniforms;
      if(name==="Geometry_hair" && u._Length){
        u._Length.value=.055;
        u._Color.value.set([1,.63,.24,1]);
        m.vertexShader=m.vertexShader.replace("in float atlasTip;","in float atlasTip, atlasRandom;")
          .replace("atlasFace*_Length*atlasTip","atlasFace*_Length*atlasTip*smoothstep(.13,.76,atlasRandom)");
      }
      if(name==="Geometry_particl" && u._Size) {
        u._Color.value.set([.16,.84,1,1]);
        u._Size.value=.14;
        u._Time={value:new Float32Array(4)};
        m.vertexShader=m.vertexShader
          .replace("in float atlasTip;","in float atlasTip, atlasRandom; uniform vec4 _Time; out highp float age;")
          .replace("gl_Position=clip(position+atlasFace*_Size); gl_PointSize=1.;",
            "age=fract(atlasRandom+_Time.y*.53); gl_Position=clip(position+atlasFace*_Size*age*age); gl_PointSize=3.1-1.9*age;");
        m.fragmentShader=m.fragmentShader
          .replace("in highp vec2 gs_TEXCOORD0;","in highp vec2 gs_TEXCOORD0; in highp float age;")
          .replace("SV_Target0 = u_xlat0 * _Color;","if(distance(gl_PointCoord,vec2(.5))>.5) discard; SV_Target0 = u_xlat0 * _Color * vec4(vec3(1.48-1.4*age),1.);");
      }
    }
  }
  const findNode=(key:string)=>data?.nodes.find(node=>node.name===key);
  if(name==="Cloth"){
    const ball = findNode("Sphere");
    if (ball) {
      ball.traverse(child=>{
        if(child instanceof T.Mesh && child.material instanceof T.MeshStandardMaterial) {
          child.material.color.setHex(0x2b5268);
          child.material.roughness = .33;
          child.material.metalness = .16;
        }
      });
      // Keep the ground and camera fixed as the fabric contracts around the ball.
      const center = ball.getWorldPosition(new T.Vector3());
      scene.userData.showcaseBounds = new T.Box3(
        center.clone().add(new T.Vector3(-.67,-.5,-.69)),
        center.clone().add(new T.Vector3(.85,.81,.61)));
    }
    scene.userData.showcaseDirection=new T.Vector3(.29,.39,1);
  }
  if(name==="SnowFall") scene.userData.snowRefill=true;
  const snowPlane = name==="SnowGround" && findNode("floor");
  if(snowPlane && data){
    const floor=materials.find(m=>m.uniforms._FloorTex);
    if(floor){
      const depth = snowPlane.scale.z;
      snowPlane.scale.z = snowPlane.scale.x;
      snowPlane.updateMatrixWorld(true);
      scene.userData.showcaseDirection=new T.Vector3(.32,.56,-1);
      scene.userData.showcaseBounds=new T.Box3(new T.Vector3(-2.15,0,-5.3),new T.Vector3(2.15,3.55,6.6));
      const restore = prepareSnowSurface(floor,data.textures);
      return {dispose(){ snowPlane.scale.z = depth; restore(); }};
    }
  }
  if(name==="SnowGround" && findNode("Ground")){
    const snow=materials.find(m=>m.uniforms._SnikPower);
    if(snow){
      snow.uniforms._GroundColor.value.set([.34,.45,.57,1]);
      snow.uniforms._SnowColor.value.set([.79,.88,.95,1]);
      snow.uniforms._SnikPower.value=.24;
      snow.uniforms._HeightNormalPower.value=6;
    }
    const holder=findNode("GameObject");
    if(holder)holder.position.set(.1,1.68,.3);
    for(const key of ["Capsule","Cube (1)","Sphere (1)","vBasicController_OMEGA DISGUSE GUY"]) {
      const prop=findNode(key);
      if(prop) prop.visible=false;
    }
    scene.userData.showcaseDirection=new T.Vector3(.26,.88,-1);
    scene.userData.showcaseBounds=new T.Box3(new T.Vector3(-2.3,-.2,-2.3),new T.Vector3(2.8,.88,1.5));
  }
  if(name==="ShadowMap"){
    const receiver=materials.find(m=>m.name==="ShadowReceiver");
    receiver?.uniforms._Color?.value.set([.44,.52,.63,1]);
    scene.userData.showcaseDirection=new T.Vector3(.44,.68,1);
    scene.userData.showcaseBounds=new T.Box3(new T.Vector3(-1.3,0,-1.15),new T.Vector3(3.15,1.85,1.6));
  }
  if(name==="PlanarShadow"){
    const cube=findNode("Cube");
    if(cube) cube.position.set(8.16,.51,-1.11);
  }
  if(name==="XRay" && item.kind==="scene"){
    const wall=findNode("Plane");
    if(wall){
      wall.scale.x*=.47;
      wall.position.y-=.55;
      wall.rotation.y+=.14;
    }
    const target=findNode("Cube");
    const extra=findNode("Sphere");
    if(extra)extra.visible=false;
    const control=findNode("Sphere (1)");
    if(control && target){
      target.position.y=1.42;
      control.position.x=6.4;
      const enamel = new T.MeshStandardMaterial({color:0xe69537,roughness:.35});
      control.traverse(child=>{if(child instanceof T.Mesh)child.material=enamel;});
      const paint=new T.MeshStandardMaterial({color:0x26394f,roughness:.51});
      wall?.traverse(child=>{if(child instanceof T.Mesh)child.material=paint;});
      return {
        update(t) { target.position.x=-3.8+3.6*Math.cos(t*1.12+.72); },
        dispose(){enamel.dispose();paint.dispose();},
      };
    }
  }
  if(name==="XRay" && item.kind==="shader"){
    const barrier=scene.getObjectByName("XRay")?.children.find(c=>c instanceof T.Mesh && c.material instanceof T.MeshStandardMaterial);
    if(barrier) return {
      update(t){barrier.position.x=-.38+(barrier.userData.offset??0)+.56*Math.sin(1.44*t);},
      dispose(){},
    };
  }
  if(name==="OutLine_DepthShield" || name==="OutLine_PostProcess"){
    const wall=findNode("Wall");
    if(wall){
      // The exported wall is an upright plane. Its local X is height.
      const depth=name==="OutLine_DepthShield";
      wall.scale.x*=depth?.56:.79;
      wall.scale.z*=depth?.66:.48;
      wall.position.x=depth?-.39:.16;
      if(!depth)wall.position.y+=.21;
      wall.rotateOnWorldAxis(new T.Vector3(0,1,0),.12);
      const slate=new T.MeshStandardMaterial({color:0x24364c,roughness:.52});
      wall.traverse(child=>{if(child instanceof T.Mesh)child.material=slate;});
      return {dispose:()=>slate.dispose()};
    }
  }
  if (name==="FlipBook"||name==="flipBook") {
    const paper=materials.find(m=>m.uniforms._Angle && m.uniforms._WaveLength);
    if(!paper) throw new Error("Missing double-sided leaf");
    clearBoard(scene);
    const dispose=fieldJournal(scene,paper);
    if(item.kind==="shader")paper.uniforms._Angle.value=125;
    return {dispose};
  }
  if (name==="Ghost"||name==="WaterBottle") {
    const prop=materials.find(m=>name==="Ghost"?m.uniforms._GhostColor:m.uniforms._FluidHeight);
    if(!prop) throw new Error("Missing "+name+" material");
    clearBoard(scene);
    return motionProp(scene,prop,name==="WaterBottle",item.kind==="shader");
  }
  if (/^energyColumn(White|Black|Center)$/.test(name)) return energyColumn(scene,materials,name);
  if (name==="energyBallBack" && single) {
    single.side=T.DoubleSide;
    single.forceSinglePass=false;
    single.depthWrite=false;
    single.transparent=true;
    single.fragmentShader=single.fragmentShader.replace("vec4(color, alpha *",
      "vec4(gl_FrontFacing ? color : color.bgr, (gl_FrontFacing ? .82 : .52) * alpha *");
    return {
      controls:[slider("Back layer only","只看背面",0,0,1,1,value=>{
        single.side=value>.5?T.BackSide:T.DoubleSide;
        single.needsUpdate=true;
      })],
      dispose(){},
    };
  }
  if (name==="EnergyBall") {
    for (const mat of materials) {
      const u=mat.uniforms;
      if (u._GlowRange) {
        prepareOrb(mat,"energyBallCenter");
        u._Strength.value=1.65;
        u._GlowRange.value=.115;
      } else if(u._Area && u._NoiseTex) {
        u._Color.value.set([.12,.65,1,1]);
        u._Speed.value=-.21;
        u._Area.value=.51;
        mat.depthWrite=false;
        mat.transparent=true;
        mat.fragmentShader=mat.fragmentShader.replace("u_xlat0.w = u_xlatb0 ? 1.0 : float(0.0);",
          "u_xlat0.w = smoothstep(_Area-.035, _Area+.055, u_xlat0.x) * .58;");
      }
    }
    const core=findNode("whiteBall"), surface=findNode("blackBall")?.children.find(c=>c instanceof T.Mesh);
    if(core && surface)return {
      controls:[
        slider("Plasma core","能量球内核",1,0,1,1,v=>{core.visible=v>.5;}),
        slider("Outer shell","流动外壳",1,0,1,1,v=>{surface.visible=v>.5;}),
      ],
      dispose(){},
    };
  }
  if (/^Dissolve/.test(name)) {
    for (const mat of materials) {
      const u=mat.uniforms;
      if (!u._Threshold) continue;
      const radial = name === "DissolveEdgeColorBlendFromPoint";
      u._Threshold.value = item.kind === "scene" ? .415 : radial ? .405 : .41;
      if (u._EdgeLength) u._EdgeLength.value = radial ? .048 : .065;
      if (u._EdgeFirstColor) u._EdgeFirstColor.value.set([1,.81,.19,1]);
      if (u._EdgeSecondColor) u._EdgeSecondColor.value.set([.98,.12,.018,1]);
    }
  }
  if (item.group==="OutLine" && /Fresnel|NormalExpansion/i.test(name)) {
    const map=new T.DataTexture(new Uint8Array([194,212,224,255]),1,1);
    map.needsUpdate=true;
    for (const mat of materials) {
      const u=mat.uniforms;
      if (!u._FresnelScale && !u._OutlinePower) continue;
      if (u._MainTex && item.kind==="shader") u._MainTex.value=map;
      if (u._Color) u._Color.value.set([.48,.62,.75,1]);
      if (u._FresnelScale) u._FresnelScale.value=.09;
      if (u._OutlineColor) u._OutlineColor.value.set([.05,.96,.84,1]);
    }
    return {dispose:()=>map.dispose()};
  }
}
