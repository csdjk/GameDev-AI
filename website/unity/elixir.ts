import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { slider } from "./behaviors/types";

const tau=2*Math.PI;
const radial=(r:number,a:number,y:number)=>new T.Vector3(r*Math.sin(a),y,r*Math.cos(a));
const amplitudeX=.07, amplitudeZ=.04;

// Keep both translated passes. The source shader folds the upper hemisphere
// onto a disk, then applies the two wobble rotations. Displace the free surface
// in the same coordinate system and keep the seam pinned to the wall.
function elixirSurface(liquid:T.ShaderMaterial) {
  const u=liquid.uniforms;
  const phase=u.vialPhase={value:0};
  const wave=u.vialWave={value:0};
  u.vialFizz={value:.75};
  u.vialPrism={value:.82};
  // The inspector and share links store the two wave amplitudes. Keep
  // compensation for the bottle roll and the changing phase separate.
  const drive=u.vialDrive={value:new T.Vector3()};
  u._WobbleX.value=amplitudeX;
  u._WobbleZ.value=amplitudeZ;
  u._FluidHeight.value=.048;
  u._Color.value.set([.015,.548,.76,.95]);
  u._TopColor.value.set([.11,.845,.794,1]);
  u._FoamColor.value.set([.86,1,.96,1]);
  u._LiquidRimColor.value.set([.115,.82,1,1]);
  u._BottleColor.value.set([.27,.51,.82,.048]);
  u._BottleRimColor.value.set([.48,.88,1,.43]);
  liquid.depthWrite=false;
  liquid.vertexShader=liquid.vertexShader
    .replace("void main()",`
      uniform float vialPhase, vialWave;
      uniform vec3 vialDrive;
      out highp vec3 poolPosition;
      void main()`)
    .replace("vec2(_WobbleZ, _WobbleX)", "vec2(_WobbleZ*vialDrive.z, vialDrive.x+_WobbleX*vialDrive.y)")
    .replace("u_xlat16_4.x / u_xlat1.x","max(0.,u_xlat16_4.x) / max(1.e-9,u_xlat1.x)")
    .replace("u_xlat5.x = dot",`
      // Redistribute coincident rings over the cap to resolve the wave
      // profile, retaining the source threshold at the outer meniscus.
      if (u_xlat14 > .5) {
        float f=acos(clamp(2.*position.y,-1.,1.))/max(.001,acos(clamp(2.*_FluidHeight,-1.,1.)));
        float r=sqrt(max(0.,.25-_FluidHeight*_FluidHeight));
        vec2 direction=in_POSITION0.xz / max(1.e-6, length(in_POSITION0.xz));
        u_xlat5.yz = mix(direction*r*min(1.,1.08*f),u_xlat5.yz,smoothstep(.72,1.,f));
      }
      poolPosition = u_xlat5.ywz;
      float wall = max(0., 1.-dot(poolPosition.xz,poolPosition.xz) / max(.0001,.25-_FluidHeight*_FluidHeight));
      vec2 k = poolPosition.xz;
      float undulation = sin(17.*k.x-5.*vialPhase)*cos(k.y*11.+3.5*vialPhase)
                       + .57*sin(dot(k,vec2(8.,19.))+6.*vialPhase);
      u_xlat5.w += u_xlat14*undulation*wall*vialWave;
      u_xlat5.x = dot`);
  liquid.fragmentShader=liquid.fragmentShader
    .replace("void main()",`
      in highp vec3 poolPosition;
      uniform float vialPhase, vialPrism;
      uniform mediump float _FluidHeight;
      uniform mediump float _Threshold;
      float foldedLight(vec2 p) {
        vec2 q=p+.22*sin(p.yx*1.54+vialPhase*.91);
        float f=sin(q.x)+cos(q.y)+.58*sin(dot(q,vec2(.77,1.2))-.72*vialPhase);
        return pow(max(0.,1.-abs(f)),5.);
      }
      float ripple(vec2 st,float id) {
        float age=fract(vialPhase*(1./3.)+id/3.);
        float angle=id*2.4+.15*sin(vialPhase*2.0944);
        float r=length(st-.179*vec2(cos(angle),sin(angle)));
        float front=r-.52*age;
        float weight=1.-smoothstep(.0,.117,abs(front));
        return (.5+.5*cos(128.*front))*weight*(1.-smoothstep(.25,.69,age))*smoothstep(.0,.075,age);
      }
      void main()`)
    .replace("/ _DepthMaxDistance;","/ max(.0001,_DepthMaxDistance);")
    .replace("SV_Target0 = u_xlat0;",`
      float depth = max(0.,_FluidHeight-poolPosition.y);
      float rim = max(.0,sqrt(max(.0,.25-_FluidHeight*_FluidHeight))-length(poolPosition.xz));
      float foamWidth = (.009 + .48 * _DepthMaxDistance) * mix(.24,1.24,_Threshold);
      float foam = 1.-smoothstep(.0,foamWidth, rim);
      vec3 cap = mix(u_xlat0.rgb,_FoamColor.rgb,foam*.88*_FoamColor.a);
      float fronts = ripple(poolPosition.xz,.0)+ripple(poolPosition.xz,1.)+ripple(poolPosition.xz,2.);
      float band = .5+.5*sin(11.*poolPosition.z+2.*vialPhase+1.2*sin(13.*poolPosition.x));
      float vein=foldedLight(19.*poolPosition.xz);
      cap *= .61+.21*band+.22*vein;
      cap += vialPrism*vec3(.32,.48,.31)*vein*(.2+.8*fronts);
      // Thin meniscus where the moving disk intersects the glass.
      cap += vialPrism*vec3(.51,.33,.16)*exp(-148.*abs(rim-.021))*(.59+.41*band);
      cap += _FoamColor.rgb*_FoamColor.a*(.39*fronts+.56*exp(-132.*rim));
      vec3 body = u_xlat0.rgb*mix(vec3(1.14,1.31,1.17),vec3(.48,.09,.62),smoothstep(.0,.465,depth));
      float thread=foldedLight(12.*poolPosition.xy+6.*poolPosition.z);
      body += _LiquidRimColor.rgb*(.21*thread+.207*exp(-18.*depth));
      body += _FoamColor.rgb*_FoamColor.a*.655*exp(-depth*126.);
      float streak=foldedLight(poolPosition.xy*27.+vec2(6.*poolPosition.z,vialPhase*.33));
      float pool=smoothstep(.07,.44,depth);
      body *= 1.-.24*pool;
      body += vialPrism*mix(vec3(.016,.39,.48),vec3(.37,.19,.58),pool)*pool*streak;
      body += vialPrism*_LiquidRimColor.rgb*pow(pool,3.)*(.32+.32*thread);
      SV_Target0 = vec4(mix(body,cap,u_xlat16_4),u_xlat0.a);`);
  // Narrow rectangular softboxes, mirrored in the outer glass. Use the
  // pass normals so the reflection moves with the camera and the rim.
  liquid.userData.preparePreviewPass=(glass:T.ShaderMaterial,index:number)=>{
    if(index!==1)return;
    glass.fragmentShader=glass.fragmentShader.replace("SV_Target0 = u_xlat16_0;",`
      vec3 N=normalize(vs_TEXCOORD2), V=normalize(vs_COLOR0);
      vec3 R=reflect(-V,N);
      float edge=1.-max(0.,dot(V,N));
      float box=1.-smoothstep(.76,1.,length((R.xy-vec2(-.74,.49))*vec2(9.5,4.5)));
      box+=.56*(1.-smoothstep(.72,1.,length((R.xy-vec2(-.59,.57))*vec2(22.,4.5))));
      box+=.64*(1.-smoothstep(.61,1.,length((R.xy-vec2(.83,.25))*vec2(14.,1.9))));
      box*=smoothstep(-.09,.16,-R.z);
      float arc=pow(max(0.,1.-abs(R.y-.84)),28.)*(.4+.6*R.x);
      float band=pow(max(0.,1.-abs(edge-.51)),48.);
      vec4 glass=u_xlat16_0;
      glass.rgb=mix(glass.rgb, _BottleRimColor.rgb, .32*edge);
      glass+=vec4(vec3(.51,.72,.81)*_BottleSpecular.rgb,.31)*(arc+.62*band);
      glass.rgb=mix(glass.rgb,vec3(.94,.98,1.)*_BottleSpecular.rgb,box);
      glass.a+=box*.68;
      SV_Target0=glass;`);
  };
  return {phase,wave,drive};
}

// Each bubble has a vertical chord with an independently timed birth,
// rise and pop. The two rotations match the source liquid vertex pass.
function bubbles(u:T.ShaderMaterial["uniforms"]) {
  const plane=new T.PlaneGeometry(1,1);
  const geo=new T.InstancedBufferGeometry();
  geo.setIndex(plane.index);
  geo.setAttribute("position",plane.getAttribute("position"));
  plane.dispose();
  geo.instanceCount=86;
  const seeds=Float32Array.from({length:geo.instanceCount*4},(_,i)=>{
    const h=Math.sin(25.09+i*119.45)*37242.68;
    return h-Math.floor(h);
  });
  geo.setAttribute("seed",new T.InstancedBufferAttribute(seeds,4));
  const surface=new T.ShaderMaterial({
    uniforms:{fizz:u.vialFizz,t:u.vialPhase,h:u._FluidHeight,x:u._WobbleX,z:u._WobbleZ,drive:u.vialDrive,tint:u._TopColor},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float t,h,x,z,fizz;
      uniform vec3 drive;
      attribute vec4 seed;
      varying vec2 p;
      varying float fade;
      mat2 turn(float r){float a=cos(r),b=sin(r);return mat2(a,b,-b,a);}
      void main(){
        float u=fract(seed.z + t*(1.+step(.67,seed.y))/3.);
        float r=.467*sqrt(seed.x);
        float chord=sqrt(.237-r*r);
        float end=min(h-.012,chord);
        float a=6.28318*seed.y+.164*sin(2.0944*t+seed.z);
        float size=(.011+.043*pow(seed.w,4.))*(.52+.63*fizz);
        size*=1.+.17*smoothstep(.67,1.,u);
        float swell=smoothstep(.0,.12,u)*(1.-smoothstep(.86,1.,u));
        vec3 q=vec3(cos(a)*r,mix(-chord,end,u),sin(a)*r);
        q.x+=.009*sin(18.*u+a);
        q.xy=turn(-atan(.5*(drive.x+x*drive.y)))*q.xy;
        q.yz=turn(atan(.5*z*drive.z))*q.yz;
        vec4 center=modelViewMatrix*vec4(q,1.);
        center.xy+=size*position.xy*swell;
        gl_Position=projectionMatrix*center;
        fade=swell*smoothstep(.0,.087,chord+end)*(.56+.44*seed.x)*smoothstep(0.,.31,fizz+.23-seed.y);
        p=position.xy*2.;
      }`,
    fragmentShader:`
      uniform vec4 tint;
      varying vec2 p;
      varying float fade;
      void main(){
        float r=length(p);
        float ring=1.-smoothstep(.025,.174+fwidth(r),abs(r-.71));
        float shine=1.-smoothstep(.05,.4,length(p-vec2(-.31,.4)));
        float lamp=exp(-1.9*r*r);
        gl_FragColor=vec4(mix(tint.rgb,vec3(1.),.54),fade*(ring*.57+shine+.35*lamp));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const foam=new T.Mesh(geo,surface);
  foam.renderOrder=3.0005;
  foam.frustumCulled=false;
  return foam;
}

// Turned collars, bent wires, claws and ticks are baked into one draw
// per finish. The wide spaces between the claws keep the meniscus legible.
function fittings(body:T.Group) {
  const gold=new T.MeshStandardMaterial({color:0xe9a551,metalness:.82,roughness:.24});
  const blue=new T.MeshStandardMaterial({color:0x142338,metalness:.58,roughness:.26});
  const stone=new T.MeshStandardMaterial({color:0x10c7c9,metalness:.54,roughness:.12,
    emissive:0x007c92,emissiveIntensity:.42,flatShading:true});
  const shell=new T.MeshStandardMaterial({color:0xb16630,metalness:.09,roughness:.91});
  const kit=new Map<T.Material,T.BufferGeometry[]>();
  function add(m:T.Material,g:T.BufferGeometry){
    if(!kit.has(m))kit.set(m,[]);
    kit.get(m)!.push(g);
  }
  function turn(m:T.Material,profile:number[][],n=72) {
    add(m,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),n));
  }
  function wire(m:T.Material,path:T.Vector3[],thick:number) {
    add(m,new T.TubeGeometry(new T.CatmullRomCurve3(path),Math.max(6,path.length*2),thick,7));
  }
  function gem(r:number,a:number,y:number,w:number,h:number) {
    const pt=radial(r,a,y);
    add(gold,new T.CylinderGeometry(w*1.17,w*1.33,.022,8)
      .rotateX(Math.PI/2).scale(1,h/w,1).rotateY(a).translate(pt.x,pt.y,pt.z));
    add(stone,new T.SphereGeometry(1,8,5).scale(w,h,.024).rotateY(a).translate(pt.x,pt.y,pt.z));
  }
  function band(r:number,y:number,w=.006) {
    add(gold,new T.TorusGeometry(r,w,8,72).rotateX(Math.PI/2).translate(0,y,0));
  }

  turn(blue,[[0,-.525],[.232,-.525],[.282,-.506],[.287,-.479],[.248,-.449],[.305,-.42],[.322,-.405],[0,-.405]]);
  turn(gold,[[.22,-.52],[.288,-.509],[.293,-.494],[.29,-.488],[.279,-.484]]);
  band(.258,-.457);
  band(.314,-.417,.009);
  turn(blue,[[0,.415],[.315,.415],[.278,.452],[.195,.489],[.153,.54],[0,.54]]);
  turn(gold,[[.273,.454],[.216,.489],[.202,.507],[.177,.518],[.158,.518]]);
  band(.321,.418,.009);
  band(.199,.512);
  turn(shell,[[.095,.57],[.115,.676],[.105,.707],[0,.707]],28);
  turn(blue,[[.136,.517],[.125,.56],[.126,.61],[.16,.624],[.164,.66],[.138,.678]]);
  for (const y of [.53,.545,.617,.665,.698]) band(y<.55?.15:y>.67?.116:.162,y,y===.665?.014:.008);
  for (let j=0;j<24;j++) {
    const a=tau*j/24,pt=radial(.164,a,.642);
    add(gold,new T.BoxGeometry(.008,.024,.007).rotateY(a).translate(pt.x,pt.y,pt.z));
  }
  turn(gold,[[0,.702],[.142,.702],[.151,.72],[.144,.734],[.083,.763],[.046,.768],[0,.768]],12);
  turn(stone,[[0,.746],[.057,.746],[.127,.818],[.127,.837],[.115,.865],[.042,.958],[.016,.971],[0,.974]],8);
  for(let k=0;k<8;k++){
    const a=tau*k/8;
    wire(gold,[radial(.109,a,.717),radial(.111,a,.762),radial(.127,a,.807),radial(.122,a,.837)],.007);
  }

  function onOrb(y:number,a:number,r=.536){return radial(Math.sqrt(r*r-y*y),a,y);}
  for(let k=0;k<8;k++) {
    const a=k*tau/8;
    for(const sign of [-1,1]){
      const start=sign*.415;
      const end=sign*(k%2===0?.303:.245);
      const pt=onOrb(end,a);
      for(const side of [-1,1]){
        wire(gold,[onOrb(start,a+.34*side),onOrb(.388*sign,a+.29*side),
          onOrb(.367*sign,a+.12*side),onOrb((.351*sign+end)/2,a+.035*side),pt],.0065);
      }
      const loop=onOrb(start,a,.529);
      gem(Math.hypot(loop.x,loop.z),a,start,.026,.041);
      add(gold,new T.SphereGeometry(.012,10,7).translate(pt.x,pt.y,pt.z));
    }
    if(k===2 || k===6) {
      for(const side of [-1,1]){
        const path=Array.from({length:29},(_,i)=>onOrb(-.414+.828*i/28,a+side*(.095+.08*Math.cos(tau*i/14))));
        wire(gold,path,.009);
      }
      gem(.529,a,0,.037,.067);
    }
  }
  for(let j=-7;j<=7;j++){
    const y=j*.041;
    const w=j%4===0?.19:j%2===0?.122:.078;
    wire(gold,[0,.5,1].map(v=>onOrb(y,-.51+w*v,.53)),j%4===0?.0055:.0035);
  }
  for(const [m,items] of kit){
    const piece=new T.Mesh(mergeGeometries(items),m);
    body.add(piece);
    items.forEach(g=>g.dispose());
  }
}

export function elixir(scene:T.Scene,material:T.ShaderMaterial) {
  const data=scene.userData;
  data.showcaseDirection=new T.Vector3(.13,.23,1);
  data.showcaseBounds=new T.Box3(new T.Vector3(-.785,-.72,-.58),new T.Vector3(.785,.99,.58));
  data.showcasePoints=[new T.Vector3(0,.994,0),new T.Vector3(0,-.73,.24)];
  for(const sign of [-1,1])data.showcasePoints.push(new T.Vector3(.751*sign,.11,.26));
  const root=new T.Group(),body=new T.Group();
  root.add(body);
  scene.add(root);
  const u=material.uniforms;
  const {phase,wave,drive}=elixirSurface(material);
  const glass=new T.Mesh(new T.SphereGeometry(.5,112,84),material);
  glass.renderOrder=3;
  glass.userData.previewOccluder=true;
  body.add(glass,bubbles(u));
  fittings(body);

  const caustic=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock:phase,tint:u._Color,fill:u._FluidHeight,prism:u.vialPrism,drive},
    vertexShader:`
      varying vec2 st;
      void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform float clock,fill,prism;
      uniform vec3 drive;
      uniform vec4 tint;
      varying vec2 st;
      void main(){
        vec2 p=st+.092*vec2(drive.x, .18*drive.z);
        float a=atan(p.y,p.x), r=length(p);
        float axis=r+.042*sin(6.*a-3.*clock)+.029*cos(10.*a+2.*clock);
        float lobe=.5+.5*cos(14.*a+sin(8.*a-2.*clock)+4.*axis);
        float shine=exp(-abs(axis-.43)*16.)*(.15+.85*lobe);
        float arc=exp(-abs(r-.68)*86.)*.11*(.5+.5*cos(4.*a+2.*clock));
        float focus=exp(-56.*abs(axis-.47-.08*lobe));
        vec3 caustic=tint.rgb*(.16*exp(-r*r*5.)+.43*shine+arc);
        caustic+=prism*focus*(.18+.33*lobe)*mix(tint.rgb,vec3(.63,1.,.74),lobe);
        gl_FragColor=vec4(caustic,smoothstep(-.5,.05,fill));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const light=new T.Mesh(new T.PlaneGeometry(1.97,1.97),caustic);
  light.rotation.x=-Math.PI/2;
  light.position.y=-.713;
  root.add(light);
  let surge=.085,rate=1;
  const controls=[
    slider("Slosh amplitude","晃动幅度",surge,0,.2,.005,v=>{surge=v;}),
    slider("Effervescence","气泡丰度",u.vialFizz.value,0,1,.01,v=>u.vialFizz.value=v),
    slider("Caustic glints","焦散流光",u.vialPrism.value,0,1.8,.01,v=>u.vialPrism.value=v),
    slider("Slosh frequency","晃动频率",rate,.25,2,.05,v=>{rate=v;}),
  ];
  const update=(t:number,field:T.Vector4)=>{
    const theta=t*rate*tau/3;
    const age=Math.max(0,field.z-.085);
    const kick=Math.cos(10*age)*Math.exp(-2.65*age)*field.w;
    const lean=.237*Math.sin(theta+.69)-field.x*.74*kick;
    phase.value=t*rate;
    wave.value=surge*(.088+.183*Math.abs(kick));
    body.rotation.z=lean;
    body.position.x=.096*Math.sin(theta)+.126*field.x*kick;
    body.position.y=.032*Math.cos(2*theta)+.031*field.y*kick;
    light.position.x=body.position.x;
    drive.value.set(2*Math.tan(lean),
      surge*(1.67*Math.sin(2*theta+.43)+5*kick)/amplitudeX,
      surge*(.9*Math.cos(2*theta)+4*field.y*kick)/amplitudeZ);
  };
  return {
    controls,update,
    target:(p:T.Vector3,local:T.Vector2)=>{
      local.set(p.x/.61,p.y/.83).clampScalar(-1,1);
      return Math.abs(p.x)<.69 && p.y>-.6 && p.y<1.;
    },
    dispose(){
      root.removeFromParent();
      root.traverse(node=>{
        if(!(node instanceof T.Mesh))return;
        node.geometry.dispose();
        if(node.material!==material)node.material.dispose();
      });
      delete material.userData.preparePreviewPass;
      delete data.showcaseBounds;
      delete data.showcaseDirection;
      delete data.showcasePoints;
    },
  };
}
