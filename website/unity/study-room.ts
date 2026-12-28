import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { slider } from "./behaviors/types";

type Sample = (u:number,v:number)=>number[];
export type TextureFactory = (width:number,height:number,sample:Sample)=>T.DataTexture;

// The lesson looks down the cubemap's +X axis. Project the same wooden
// floor and lit study onto all six faces without a seam at the corners.
function librarySurface(x:number,y:number,z:number) {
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

// Bake the warm pool under the pendant and the cooler daylight at the
// doorway into the projected faces. The parallax lookup stays a single tap.
function library(u:number,v:number) {
  // The unrotated lesson stores horizontal in Y and vertical in Z.
  const a = (.5-u)*2*Math.PI, slope = Math.tan((v-.5)*Math.PI);
  const x = Math.cos(a), y = Math.sin(a);
  const radius = 1/Math.max(Math.abs(x),Math.abs(y),Math.abs(slope));
  return litLibrary(x*radius,y*radius,slope*radius);
}

function litLibrary(dx:number,dy:number,dz:number) {
  const surface = librarySurface(dx,dy,dz);
  const lamp = Math.hypot(dx-.62,dy-.25,dz+.55);
  const warmth = .65 / (.50 + lamp*lamp);
  const edge = Math.min(Math.max(1-Math.abs(dx),1-Math.abs(dy)),
    Math.max(1-Math.abs(dz),1-Math.abs(dy)));
  const shade = (.48+.19*(dy+1))*(.67+.33*T.MathUtils.smoothstep(edge,0,.22));
  const glint = .48*Math.exp(-lamp*lamp*5.4);
  return [surface[0]*(shade+warmth)+glint, surface[1]*(shade+.76*warmth)+.69*glint,
    surface[2]*(shade+.47*warmth+.15)+.28*glint];
}

// The 4 × 4 material has no distributable atlas. Bake the same study in
// perspective for its original UV layout. At the back wall, the source
// projection shrinks both axes by 1 - _RoomMaxDepth01.
export function interiorAtlas(mat:T.ShaderMaterial,texture:TextureFactory) {
  const depth = mat.uniforms._RoomMaxDepth01.value;
  const lights = [[1.25,1.02,.78],[.52,.72,.97],[.39,.40,.59],[1.28,.81,.52]];
  mat.uniforms._RoomTex.value = texture(768,768,(u,v)=>{
    const col = Math.floor(4*u), row = Math.floor(4*v);
    const x = (4*u-col)*2-1, y = (4*v-row)*2-1;
    const edge = Math.max(Math.abs(x),Math.abs(y));
    if (edge>.957) return edge>.98 ? [.065,.09,.14] : [.25,.25,.27];
    const width = Math.max(1-depth,edge);
    const z = 2*(1-width)/depth-1;
    const flip = (row+col)%2 === 0 ? 1 : -1;
    const rgb = litLibrary(z,y/width,flip*x/width);
    const tint = lights[(row*3+col+(row+1)*(col+1))%4];
    const blind = ((row*3+col*7)%5)*.13;
    if (y>1-blind) {
      const k = .32+.31*Math.cos(y*103);
      return [.18+k*.18,.21+k*.27,.27+k*.32];
    }
    return [rgb[0]*tint[0],rgb[1]*tint[1],rgb[2]*tint[2]];
  });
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
function evening(x:number,y:number) {
  // Four silhouettes in the reflected window give even a near-normal
  // refraction ray several depth and color cues.
  const sun = Math.hypot(x-.012,y-.61);
  if (sun<.053) return [1,.96,.74];
  const glow = Math.exp(-sun*7);
  if (y < .37+.025*Math.cos(53*x)+.043*Math.cos(x*17)) return [.065,.15,.23];
  if (y < .47+.039*Math.sin(17*x)+.016*Math.sin(43*x)) return [.13,.29,.37];
  if (y < .53+.056*Math.sin(18*x-1.4)+.021*Math.cos(39*x)) return [.30,.42,.52];
  if (y < .56+.094*Math.sin(14*x)+.022*Math.sin(26*x)) return [.55,.54,.57];
  const sky=T.MathUtils.smoothstep(y,.53,.86);
  return [.98-.73*sky+.47*glow, .65-.22*sky+.21*glow, .48+.21*sky+.13*glow];
}

function wall(x:number,y:number,side:boolean) {
  const sill = Math.abs(x+.14);
  if (y<.068 || y>.96) return [.08,.10,.16];
  if (y<.081 || y>.947) return [.72,.45,.23];
  if (sill<.65 && y>.15 && y<.86) {
    if (sill>.616 || y<.18 || y>.83) {
      const bevel=sill>.64||y<.162||y>.848;
      return bevel?[.26,.18,.15]:[.92,.64,.33];
    }
    if (Math.abs(sill-.31)<.012 || sill<.009 || Math.abs(y-.71)<.009)
      return [.087,.11,.17];
    return evening(x,y);
  }
  const halo=Math.exp(-12*Math.hypot(x-.735,y-.64));
  if (x>.608 && x<.86) {
    if (Math.abs(x-.735)<.008 && y>.65) return [.07,.1,.13];
    const lum=Math.hypot(x-.735,y-.64);
    if (lum<.056) return [1,.94,.69];
    if (lum<.063) return [.86,.59,.34];
    if (Math.abs(y-.31)<.014 || Math.abs(y-.25)<.006) return [.88,.59,.28];
  }
  const groove = Math.abs(Math.sin((x+.03)*45));
  const k = (.48+.28*y+.26*Math.exp(-6*Math.abs(sill-.65)))*(groove<.14?.63:1);
  return side ? [.53*k+halo,.33*k+.54*halo,.23*k+.26*halo]
    : [.21*k+halo,.32*k+.61*halo,.45*k+.34*halo];
}

function panorama(u:number,v:number) {
  const a = 2*Math.PI*(u-.5), x=Math.cos(a), z=Math.sin(a);
  const reach = Math.max(Math.abs(x),Math.abs(z));
  const y = Math.tan(Math.PI*(v-.5))/reach;
  if (y<-.5) {
    const fx=x/Math.abs(y)/reach, fz=z/Math.abs(y)/reach;
    const joint = Math.abs(Math.sin(fx*24));
    const grain = .016*Math.sin(fx*83+2*Math.cos(fz*8));
    const lit = .095+.11*Math.exp(-2*fx*fx)+grain-(joint<.086?.062:0);
    return [lit*.89,lit,lit*1.23];
  }
  if (y>.5) {
    const panel = Math.abs(z/reach/y);
    const strip = Math.abs(x/reach/y);
    if (panel>.19 && panel<1.28 && strip<1.4) return [.86,.92,1];
    if (strip>1.53 && strip<1.62) return [1,.79,.52];
    return [.18,.22,.28];
  }
  return Math.abs(z)>=Math.abs(x) ? wall(x/reach,y+.5,false) : wall(z/reach,y+.5,true);
}

export function reflectionRoom(scene:T.Scene,root:T.Group,name:string,mat:T.ShaderMaterial,texture:TextureFactory) {
  const map = texture(1024,512,panorama);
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
    // The original ten-unit mask enclosed the whole preview. Keep its fade
    // visible at the floor and where the moving sample nears either wall.
    u._MaskSize.value.set([4.2,3.36,7.2]);
    mat.fragmentShader = mat.fragmentShader.replace(
      "u_xlat16_19 = (-u_xlat0.x) + 1.0;",
      "u_xlat16_19 = clamp(1.0 - u_xlat0.x, 0.0, 1.0);",
    );
    mat.userData.studyFields = [
      slider("Box projection","局部校正",1,0,1,1,v=>probe[3]=v),
      slider("Distance along wall","沿墙位置",0,-1.65,1.65,.01,v=>root.position.x=v),
    ];
  }
  if (name==="PBR_Custom_Reflect_Cube") return;
  const panel = texture(1024,512,(x,y)=>wall(2*x-1,y,false));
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
  const brass = new T.MeshStandardMaterial({color:0xc99259,roughness:.29,metalness:.74});
  const box = new RoundedBoxGeometry(1,1,1,2,.043);
  function rail(x:number,y:number,w:number,h:number,d:number,trim=false) {
    const r = new T.Mesh(box,trim ? brass : metal);
    r.position.set(x,y,trim?.091:.035); r.scale.set(w,h,d);
    r.userData.studyBackdrop=true;
    group.add(r);
    return r;
  }
  const sides:T.Mesh[]=[];
  for (const sign of [-1,1]) {
    rail(1.20*sign,1.2,.093,2.46,.14);
    sides.push(rail(.76*sign,1.2,.04,2.4,.086));
    rail(1.145*sign,1.2,.016,2.32,.028,true);
    rail(0,1.2+1.145*sign,2.30,.016,.028,true);
    rail(0,1.2+1.2*sign,2.5,.094,.15);
  }
  const top=rail(0,1.93,2.4,.04,.085);
  const dividers=[rail(0,1.2,.04,2.4,.086),rail(0,.6,2.4,.04,.062),rail(0,1.2,2.4,.04,.062)];
  rail(0,.032,2.55,.085,.32);
  rail(0,.084,2.5,.018,.24,true);
  root.add(group);
  return {
    show(plane:boolean, material:T.ShaderMaterial) {
      group.visible=plane;
      // The atlas maps four rooms across each axis of the 2.4-unit plane.
      // The single-room preset keeps its wider, uninterrupted center pane.
      const tiled=material.userData.unity?.keywords?.includes("_USE_ATLAS")===true;
      sides[1].position.x=tiled?.6:.76;
      sides[0].position.x=-sides[1].position.x;
      top.position.y=tiled?1.8:1.93;
      for (const bar of dividers) bar.visible=tiled;
    },
    dispose(){group.removeFromParent();box.dispose();metal.dispose();brass.dispose();},
  };
}
