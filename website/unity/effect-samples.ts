import * as T from "three";
import { previewKnot } from "../catalog/preview-model";
import { screenFinish } from "./occlusion-screen";
import { fieldJournal } from "./field-journal";
import { motionProp } from "./motion-props";
import { motionStudy } from "./motion-study";
import { prepareBurst, prepareOrb } from "./program-vfx";
import { plasma } from "./plasma";
import { slider, type UnityBehaviorContext } from "./behaviors/types";
import { prepareSnowSurface } from "./behaviors/snow-surface";
import type { Item } from "./index-types";
import type { SceneResources } from "./viewer";

type Sample = {
  dispose():void;
  reset?():void;
  interactionState?: ReturnType<typeof motionStudy>["interactionState"];
  journalPose?(index:number, angle:number):void;
  bind?(ctx:UnityBehaviorContext):()=>void;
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
  const rows=256, cols=768;
  const pixels=new Uint8Array(rows*cols*4);
  for(let i=0;i<rows;i++){
    const lane=i/rows*25, id=Math.floor(lane);
    const offset=id*.618+Math.sin(id*2.73)*.19;
    for(let j=0;j<cols;j++){
      const phase=T.MathUtils.euclideanModulo(j/cols+offset,1);
      const width=Math.abs(lane-id-.5+.13*Math.sin(j/cols*Math.PI*4+id));
      const tail=Math.exp(-phase*(3+id%4*2))*(.53+.47*Math.cos(.35+id*.36)**2);
      const head = Math.exp(-phase*82);
      const alpha=tail*(1-T.MathUtils.smoothstep(width,.051,.21+.17*head))+
        (.21*tail+.28*head)*(1-T.MathUtils.smoothstep(width,.12,.49));
      pixels.set([255,255,255,Math.round(Math.min(1,alpha)*255)],4*(i*cols+j));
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
  const tube=new T.TorusGeometry(1.22,.37,64,168);
  const twist=u.flowTwist={value:.89};
  const radiance=u.headLight={value:1.36};
  const swell=u.flowSwell={value:.17};
  // Wind individual lanes around the centreline without a discontinuity at u=1.
  material.vertexShader=material.vertexShader
    .replace("#define in_POSITION0 (vec4(position", "#define in_POSITION0 (vec4(streamPosition")
    .replace("void main()", `
      uniform vec4 _Time;
      uniform float _Speed, flowTwist, flowSwell;
      out highp float elevation;
      void main()`)
    .replace("vs_TEXCOORD0.xy =", `
      float t=_Time.y*_Speed*6.283185;
      float a=uv.x*6.283185;
      float theta=uv.y*6.283185+flowTwist*(2.1*sin(2.*a+t)+.6*cos(3.*a-t));
      float radius=.36*(.73+.25*sin(a*3.+t+theta));
      float wave=flowSwell*(.71*sin(3.*a+t)+.54*cos(2.*a-t));
      vec3 streamPosition=vec3(normalize(position.xy)*(1.19+radius*cos(theta)+wave),
        radius*sin(theta)+flowSwell*(1.4*cos(2.*a+t)+sin(a-t)));
      elevation=streamPosition.z;
      vs_TEXCOORD0.xy =`);
  material.fragmentShader=material.fragmentShader
    .replace("void main()", "in highp float elevation; uniform highp float headLight; void main()")
    .replace("u_xlat0.xyz = _Color.xyz;", `
      float head=smoothstep(.38,.91,u_xlat0.w);
      float phase=fract(vs_TEXCOORD0.y*25.);
      vec3 base=mix(_Color.rgb*.72+vec3(.16,.02,.38),_Color.rgb*1.20,smoothstep(-.50,.4,elevation));
      vec3 glint=mix(vec3(.16,.83,1.),vec3(1.,.58,.24),phase);
      u_xlat0.xyz = base + headLight * head * glint;
      u_xlat0.w = min(1., u_xlat0.w * 1.64);`);
  material.userData.studyFields=[
    slider("Leading glow","流线头部亮度",radiance.value,0,3,.01,v=>radiance.value=v),
    slider("Stream twist","流线缠绕",twist.value,0,1.5,.01,v=>twist.value=v),
    slider("Vortex undulation","涡环起伏",swell.value,0,.35,.01,v=>swell.value=v),
  ];
  const flow=new T.Mesh(tube,material);
  flow.rotation.set(-.91,.23,.27);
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
  // Wrap the current layer's moving highlights around the beam. The ribbon
  // profile is periodic across the cylinder seam and fades into each socket.
  const primary=ordered.find(m=>m.name.toLowerCase()===selected.toLowerCase())!;
  const coil={value:.91},clock={value:0};
  const filament=new T.ShaderMaterial({
    uniforms:{clock,speed:primary.uniforms._Speed,tint:primary.uniforms._Color,coil},
    transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 v;
      uniform vec4 tint;
      uniform float clock;
      uniform float speed,coil;
      void main(){
        float t=clock*speed, x=v.y;
        float a=v.x*6.283185-11.4*x+3.1*t+.26*sin(24.*x-6.*t);
        float d=abs(sin(a));
        float k=abs(sin(a+2.4*x-.52*cos(x*15.+2.*t)));
        float taper=smoothstep(.01,.052,min(x,1.-x));
        float f=1.-smoothstep(.012,.054+fwidth(d),d);
        float s=1.-smoothstep(.008,.033+fwidth(k),k);
        float halo=.25*exp(-d*7.);
        vec3 c=mix(tint.rgb,vec3(1.,.84,.54),.21+.68*s);
        gl_FragColor=vec4(c*1.95,coil*taper*(f+.57*s+halo));
      }`,
  });
  const coilShape=new T.CylinderGeometry(.46,.49,4.95,88,1,true);
  coilShape.rotateZ(-Math.PI/2);
  const braid=new T.Mesh(coilShape,filament);
  braid.renderOrder=7;
  group.add(braid);
  owned.push(filament,coilShape);
  // Two ceramic collars give all three layers the same endpoints.
  for(const side of [-1,1]) {
    for(const [x,r,w,mat] of [[2.58,.59,.27,metal],[2.45,.57,.055,lip],[2.398,.49,.06,lamp],
      [2.60,.607,.024,lamp],[2.665,.602,.013,lip],[2.75,.496,.10,metal],
      [2.795,.49,.021,lip],[2.83,.425,.082,metal],[2.86,.421,.016,lamp],[2.885,.29,.035,lip]] as const) {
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
      braid.visible=v<.5;
    }),slider("Spiral discharge","螺旋放电",coil.value,0,1.8,.01,v=>coil.value=v)],
    update(time){clock.value=time;},
    dispose(){group.removeFromParent();owned.forEach(asset=>asset.dispose());},
  };
}

export function prepareEffectSample(scene:T.Scene,item:Item,data?:SceneResources,single?:T.ShaderMaterial):Sample|undefined {
  const materials=single?[single]:[...(data?.materials.values()??[])].filter((m):m is T.ShaderMaterial=>m instanceof T.ShaderMaterial);
  const name=item.name;
  if(name==="ImageSquenceAnim"){
    const sheet=materials.find(m=>m.uniforms._HorizontalAmount);
    if(!sheet)throw Error("Missing explosion flipbook");
    prepareBurst(sheet);
  }
  if(name==="airflow"){
    const air=materials.find(mat=>mat.uniforms._TexScale && mat.uniforms._Speed);
    if(!air)throw Error("Missing airflow texture and speed inputs");
    return airflow(scene,air);
  }
  if(name==="Geometry_hair" || name==="Geometry_particl"){
    for(const m of materials) {
      const u=m.uniforms;
      if(name==="Geometry_hair" && u._Length){
        u._Length.value=.064;
        u._Color.value.set([1,.71,.39,1]);
        const comb=u.comb={value:.37};
        m.userData.studyFields=[slider("Fur lay","毛流倾斜",comb.value,-1,1,.01,v=>comb.value=v)];
        m.vertexShader=m.vertexShader.replace("in float atlasTip;","in float atlasTip, atlasRandom; uniform float comb; uniform mat3 normalMatrix;")
          .replace("gs_COLOR0=vec4(vec3(atlasTip),1.);", `
            vec3 viewN=normalize(normalMatrix*atlasFace);
            float wrap=.5+.5*dot(viewN,vec3(-.64,.69,.33));
            vec3 flax=mix(vec3(.34,.24,.29),vec3(1.47,1.37,1.32),pow(atlasTip,.62));
            float sheen=pow(1.-abs(viewN.z),2.);
            gs_COLOR0=vec4(flax*(.47+.72*wrap)*(.86+.3*atlasRandom)+vec3(.07,.19,.36)*sheen,1.);
            vec3 flow=vec3(.23,-1.,.18);
            flow=flow-atlasFace*dot(flow,atlasFace);
          `)
          .replace("atlasFace*_Length*atlasTip","normalize(atlasFace+comb*flow)*_Length*atlasTip*(.36+.64*atlasRandom)");
      }
      if(name==="Geometry_particl" && u._Size) {
        u._Color.value.set([.16,.84,1,1]);
        u._Size.value=.24;
        u._Time={value:new Float32Array(4)};
        const lift=u.lift={value:.78};
        m.userData.studyFields=[slider("Particle rise","粒子上升",lift.value,-1,2,.01,v=>lift.value=v)];
        m.transparent=true; m.depthWrite=false; m.blending=T.NormalBlending;
        m.vertexShader=m.vertexShader
          .replace("in float atlasTip;","in float atlasTip, atlasRandom; uniform vec4 _Time; uniform float lift; out highp float age;")
          .replace("gl_Position=clip(position+atlasFace*_Size); gl_PointSize=1.;", `
            age=fract(atlasRandom+_Time.y*.43);
            float spin=2.6*age+8.*position.y+atlasRandom*4.;
            vec3 drift=vec3(.48*cos(spin),lift,.48*sin(spin))*age;
            gl_Position=clip(position+(atlasFace+drift)*_Size*age*age);
            gl_PointSize=(1.9+2.*fract(atlasRandom*73.))*(1.-.51*age);
          `);
        m.fragmentShader=m.fragmentShader
          .replace("in highp vec2 gs_TEXCOORD0;","in highp vec2 gs_TEXCOORD0; in highp float age;")
          .replace("SV_Target0 = u_xlat0 * _Color;",`
            float q=length(gl_PointCoord-.5);
            if(q>.5) discard;
            vec3 tint=mix(_Color.rgb,vec3(.65,.28,1.)*_Color.b,age*age);
            float alpha=(1.-smoothstep(.16,.5,q))*smoothstep(0.,.09,age)*(1.-smoothstep(.66,1.,age));
            SV_Target0=u_xlat0*vec4(tint*(1.45-.7*age),alpha*_Color.a);
          `);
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
  if(name==="WaterRing2") scene.userData.showcaseDirection=new T.Vector3(.17,1.13,1);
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
    receiver?.uniforms._Color?.value.set([.71,.77,.84,1]);
    scene.userData.showcaseDirection=new T.Vector3(.34,.71,1);
    scene.userData.showcaseBounds=new T.Box3(new T.Vector3(1.53,0,-1.17),new T.Vector3(3.48,1.89,.49));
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
      const paint=screenFinish();
      wall?.traverse(child=>{if(child instanceof T.Mesh)child.material=paint;});
      // Use the same knot in every original depth pass. Its concave outline
      // separates the hidden fragments from the fully visible reference.
      const shape=previewKnot().center().scale(.57,.57,.57);
      const replaced = new Map<T.Mesh,T.BufferGeometry>();
      target.traverse(child=>{
        if(child instanceof T.Mesh) {
          replaced.set(child,child.geometry);
          child.geometry=shape;
        }
      });
      let span=3.6;
      return {
        controls:[slider("Travel distance","移动幅度",span,0,5,.05,v=>span=v)],
        update(t) { target.position.x=-3.8+span*Math.cos(t*1.12+.72); },
        dispose(){
          replaced.forEach((geometry,mesh)=>{mesh.geometry=geometry;});
          shape.dispose();
          enamel.dispose();
          paint.dispose();
        },
      };
    }
  }
  if(name==="OutLine_DepthShield" || name==="OutLine_PostProcess"){
    const wall=findNode("Wall");
    if(wall){
      // The exported wall is an upright plane. Its local X is height.
      const depth=name==="OutLine_DepthShield";
      wall.scale.x*=depth?.56:.79;
      wall.scale.z*=depth?.43:.48;
      wall.position.x=depth?-.39:.16;
      if(!depth)wall.position.y+=.21;
      wall.rotateOnWorldAxis(new T.Vector3(0,1,0),.12);
      const slate=screenFinish(true);
      wall.traverse(child=>{if(child instanceof T.Mesh)child.material=slate;});
      return {dispose:()=>slate.dispose()};
    }
  }
  if (name==="FlipBook"||name==="flipBook") {
    const paper=materials.find(m=>m.uniforms._Angle && m.uniforms._WaveLength);
    if(!paper) throw new Error("Missing double-sided leaf");
    clearBoard(scene);
    const journal=fieldJournal(scene,paper,item.kind==="scene");
    if(item.kind==="shader")paper.uniforms._Angle.value=125;
    return journal;
  }
  if (name==="Ghost"||name==="WaterBottle") {
    const prop=materials.find(m=>name==="Ghost"?m.uniforms._GhostColor:m.uniforms._FluidHeight);
    if(!prop) throw new Error("Missing "+name+" material");
    clearBoard(scene);
    if(item.kind==="scene")return motionStudy(scene,prop,name==="WaterBottle");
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
    const center=materials.find(m=>m.uniforms._GlowRange);
    const outer=materials.find(m=>m!==center && m.uniforms._Area && m.uniforms._NoiseTex);
    const core=findNode("whiteBall"), surface=findNode("blackBall")?.children.find(c=>c instanceof T.Mesh);
    if(core && surface && center && outer) {
      prepareOrb(center,"energyBallCenter");
      center.uniforms._Strength.value=1.65;
      center.uniforms._GlowRange.value=.115;
      outer.uniforms._Color.value.set([.12,.65,1,1]);
      outer.uniforms._Speed.value=-.21;
      outer.uniforms._Area.value=.51;
      outer.depthWrite=false;
      outer.transparent=true;
      return plasma(core,surface,center,outer);
    }
  }
  if (/^Dissolve/.test(name)) {
    for (const mat of materials) {
      const u=mat.uniforms;
      if (!u._Threshold) continue;
      const radial = name === "DissolveEdgeColorBlendFromPoint";
      u._Threshold.value = item.kind === "scene" ? .415 : radial ? .405 : .41;
      if (u._EdgeLength) u._EdgeLength.value = radial ? .061 : .065;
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
      if (u._Color) u._Color.value.set(name==="OutLine_Fresnel"?[.32,.49,.78,1]:[.76,.88,1,1]);
      if (u._FresnelScale) u._FresnelScale.value=name==="Fresnel_Shield"?.24:.06;
      if (u._FresnelPower) u._FresnelPower.value=name==="Fresnel_Shield"?.92:2.45;
      if (u._OutlinePower) u._OutlinePower.value=.018;
      if (u._OutlineColor) u._OutlineColor.value.set([.22,.93,1,1]);
      if (u._LineColor) u._LineColor.value.set([.54,.85,1,1]);
    }
    return {dispose:()=>map.dispose()};
  }
}
