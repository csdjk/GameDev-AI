import * as T from "three";
import { slider } from "./behaviors/types";

type Sample = (u:number,v:number)=>number[];
export type TextureFactory = (width:number,height:number,sample:Sample)=>T.DataTexture;

// The lesson looks down the cubemap's +X axis. Project the same wooden
// floor and lit study onto all six faces without a seam at the corners.
function library(u:number,v:number) {
  const a=(.5-u)*2*Math.PI, b=(v-.5)*Math.PI;
  const dx=Math.cos(a), dz=Math.sin(a), dy=Math.tan(b);
  const scale=1/Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz));
  // The unrotated lesson stores horizontal in Y and vertical in Z.
  const x=dx*scale, y=dz*scale, z=dy*scale;
  const wood=[.37,.18,.10], gold=[.97,.63,.22];
  if (y<-.9999) {
    const plank = (Math.floor(z*8)&1) ? .6 : .74;
    const k=(plank+.04*Math.cos(115*z+5*Math.cos(x*6)))*(1-.33*x);
    return [k,k*.6,k*.35];
  }
  if (y>.9999) return Math.abs(x)>.96 || Math.abs(z)>.95 ? wood : [.8,.70,.54];
  if (Math.abs(y)>.9 || Math.abs(z)>.94 && Math.abs(x)>.94) return wood;
  if (Math.abs(x)<.9999) {
    if (Math.abs(x)<.76 && y<.7) {
      const rung=(y+.96)*3, book=(x+1)*11;
      if (rung%1<.12 || Math.abs(x)<.035) return wood;
      if (rung%1>.72+.14*Math.sin(Math.floor(book)*27)) return [.12,.11,.16];
      if (book%1<.1) return [.15,.08,.065];
      if (rung%1<.18) return gold;
      return [[.27,.56,.62],[.74,.34,.18],[.85,.65,.31],[.47,.25,.22],[.28,.34,.45]][Math.floor(book)%5];
    }
    return [.25,.37,.41];
  }
  const lamp = Math.hypot(z+.55,y-.25);
  if (lamp<.14) return [1,.97,.74];
  if (Math.abs(z+.55)<.025 && y>.25) return gold;
  if (Math.abs(z-.3)<.46 && Math.abs(y-.3)<.39) {
    if (Math.abs(z-.3)>.42 || Math.abs(y-.3)>.35) return gold;
    if (y<.25+.09*Math.sin(9*z)) return [.2,.34,.4];
    return Math.hypot(z-.53,y-.48)<.1 ? [1,.93,.58] : [.88,.53,.32];
  }
  if (Math.abs(z+.29)<.52 && Math.abs(y+.43)<.044 || Math.abs(Math.abs(z+.29)-.42)<.024 && y<-.43) return wood;
  if (Math.abs(z-.35)<.21 && Math.abs(y+.48)<.24) return [.84,.44,.16];
  if (Math.abs(Math.abs(z-.35)-.15)<.024 && y<-.68) return wood;
  if (Math.abs(z+.59)<.09 && y>-.4 && y<-.23) return [.35,.71,.73];
  const glow=.45*Math.exp(-4*lamp);
  return [.21+glow,.36+.58*glow,.42+.18*glow];
}

export function interiorCubemap(mat:T.ShaderMaterial,texture:TextureFactory) {
  const slot = mat.uniforms._Cube, axes = slot.value;
  const room = texture(768,384,library);
  slot.value=room;
  mat.userData.studyFields=[slider("Show cubemap axes","显示立方体面编号",0,0,1,1,v=>{
    slot.value = v ? axes : room;
  })];
}

// A single room supplies the visible rear wall and the equirectangular
// environment. Distinct window panes make shifts in projection easy to follow.
function wall(x:number,y:number,side:boolean) {
  if (y<.075 || y>.96) return [.14,.17,.24];
  const edge = Math.abs(x+.24);
  if (edge<.53 && y>.2 && y<.88) {
    if (edge>.47 || y<.24 || y>.84) return [.98,.58,.27];
    if (Math.abs(edge-.16)<.014 || Math.abs(y-.55)<.017) return [.15,.21,.31];
    if (y<.39+.012*Math.sin(45*x)+.025*Math.cos(16*x)) return [.27,.44,.57];
    return [1.23-.63*y,1.16-.36*y,1.0];
  }
  if (x>.55 && x<.81) {
    if (x<.59 || x>.77) return [.97,.66,.35];
    return side?[1,.78,.52]:[.19,.24,.33];
  }
  const lit = .8+.2*y;
  return side ? [.67*lit,.29*lit,.15*lit] : [.31*lit,.39*lit,.50*lit];
}

function panorama(u:number,v:number) {
  const a = 2*Math.PI*(u-.5), x=Math.cos(a), z=Math.sin(a);
  const reach = Math.max(Math.abs(x),Math.abs(z));
  const y = Math.tan(Math.PI*(v-.5))/reach;
  if (y<-.5) {
    const tile = (Math.floor(x/Math.abs(y)/reach*4)+Math.floor(z/Math.abs(y)/reach*4))&1;
    return tile ? [.18,.22,.31] : [.24,.29,.37];
  }
  if (y>.5) {
    const panel = Math.abs(z/reach/y);
    return panel>.12 && panel<1.25 && Math.abs(x/reach/y)<1.46 ? [.96,.98,1] : [.45,.54,.64];
  }
  return Math.abs(z)>=Math.abs(x) ? wall(x/reach,y+.5,false) : wall(z/reach,y+.5,true);
}

export function reflectionRoom(scene:T.Scene,root:T.Group,name:string,mat:T.ShaderMaterial,texture:TextureFactory) {
  const map = texture(768,384,panorama);
  const render = mat.onBeforeRender;
  const u = mat.uniforms;
  const slot = u._CustomReflectTex ?? u._Cubemap ?? u.unity_SpecCube0;
  slot.value = map;
  mat.onBeforeRender = function(...args) {
    render.apply(this,args);
    const active = args[0].domElement.dataset.environmentActive;
    if ((!active || active==="default") && !slot.value?.userData?.localTexture) {
      slot.value = map;
      u.studioEnvironmentEnabled.value = false;
    }
  };
  if (name==="ReflectionLocal") {
    u.unity_SpecCube0_BoxMin.value.set([-3.6,0,-3.6,1]);
    u.unity_SpecCube0_BoxMax.value.set([3.6,3.6,3.6,0]);
    const probe = u.unity_SpecCube0_ProbePosition.value;
    probe.set([0,1.8,0,1]);
    mat.userData.studyFields = [
      slider("Box projection","局部校正",1,0,1,1,v=>probe[3]=v),
      slider("Distance along wall","沿墙位置",0,-1.65,1.65,.01,v=>root.position.x=v),
    ];
  }
  if (name==="PBR_Custom_Reflect_Cube") return;
  const panel = texture(512,256,(x,y)=>wall(2*x-1,y,false));
  panel.colorSpace=T.SRGBColorSpace;
  panel.wrapS=T.ClampToEdgeWrapping;
  const mesh = new T.Mesh(new T.PlaneGeometry(7.2,3.6),new T.MeshBasicMaterial({map:panel}));
  mesh.position.set(0,1.8,-3.6);
  mesh.userData.studyBackdrop = true;
  scene.add(mesh);
  return () => {mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();};
}

export function windowFrame(root:T.Group) {
  const group = new T.Group(), metal = new T.MeshStandardMaterial({color:0x244053,roughness:.44,metalness:.48});
  const box = new T.BoxGeometry();
  function rail(x:number,y:number,w:number,h:number,d:number) {
    const r = new T.Mesh(box,metal);
    r.position.set(x,y,.035); r.scale.set(w,h,d);
    r.userData.studyBackdrop=true;
    group.add(r);
  }
  for (const sign of [-1,1]) {
    rail(1.20*sign,1.2,.093,2.46,.14);
    rail(.76*sign,1.2,.04,2.4,.086);
    rail(0,1.2+1.2*sign,2.5,.094,.15);
  }
  rail(0,1.93,2.4,.04,.085);
  rail(0,.032,2.55,.085,.32);
  root.add(group);
  return {
    show(plane:boolean){group.visible=plane;},
    dispose(){group.removeFromParent();box.dispose();metal.dispose();},
  };
}
