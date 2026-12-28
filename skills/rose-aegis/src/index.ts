import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";
import { fieldInput, interactiveSequence } from "../../../website/rendering/field-input";

type XY = [number, number];

// One draw for the armour. Every island has a back, a machined bevel, a
// recessed stripe and its own centre of mass for the overload animation.
function armour() {
  const vertices:number[]=[], pivots:number[]=[], uvs:number[]=[], indices:number[]=[], centers:number[]=[];
  let id=0;
  function plate(outline:XY[], height:number, finish:number) {
    const cx=outline.reduce((v,q)=>v+q[0],0)/outline.length;
    const cy=outline.reduce((v,q)=>v+q[1],0)/outline.length;
    const count=outline.length, offset=vertices.length/3;
    centers.push(cx,cy,id);
    const profile=[[.57,-.137,-1],[.74,-.15,-.68],[.95,-.145,-.14],[1,-.041,.1],
      [.92,0,.52],[.84,.005,.65],[.82,.006,.74],[.69,.026,1]];
    for(const [inset,z,band] of profile) {
      for(const [x,y] of outline) {
        vertices.push(cx+inset*(x-cx),cy+inset*(y-cy),height+z);
        pivots.push(cx,cy,id);
        uvs.push(band,finish);
      }
    }
    for(let j=0;j<profile.length-1;j++) for(let i=0;i<count;i++) {
      const a=offset+j*count+i,b=offset+j*count+(i+1)%count;
      indices.push(a,b,a+count,b,b+count,a+count);
    }
    for(let i=2;i<count;i++) {
      const top=offset+(profile.length-1)*count;
      indices.push(offset,offset+i,offset+i-1,top,top+i-1,top+i);
    }
    id++;
  }
  for(const s of [-1,1]){
    function half(points:XY[],z:number,finish=0) {
      plate(points.map(([x,y])=>[s*x,y]),z,finish);
    }
    // Stepped shoulder vanes, interlocking central plates and a long keel.
    half([[.022,1.35],[.41,1.07],[.47,.87],[.16,.59],[.022,.74]],.09,1);
    half([[.44,1.06],[1.24,.89],[1.11,.66],[.57,.48],[.49,.86]],.08);
    half([[.026,.66],[.17,.53],[.52,.79],[.57,.45],[.26,.26],[.026,.46]],.1,2);
    half([[.62,.41],[1.09,.57],[1.06,.01],[.69,-.28],[.43,-.03]],.055);
    half([[.57,.39],[.34,.025],[.205,.18]],.09,1);
    half([[.428,-.105],[.662,-.34],[.52,-.58],[.182,-.34]],.12,1);
    half([[.7,-.38],[1.042,-.12],[.89,-.52],[.41,-1.02],[.523,-.68]],.045);
    half([[.03,-.456],[.14,-.37],[.48,-.642],[.31,-1.088],[.03,-1.465]],.11,1);
    half([[1.16,.62],[1.36,.936],[1.57,1.033],[1.435,.37],[1.14,.05]],.1,1);
    half([[1.123,-.038],[1.385,.221],[1.23,-.348],[.897,-.683]],.096,2);
    half([[.84,-.76],[1.21,-.45],[.921,-.864],[.178,-1.461]],.045,1);
    half([[.12,1.358],[.422,1.247],[1.512,1.094],[1.249,1.004],[.483,1.143]],.058,2);
    half([[1.52,.695],[1.93,1.20],[1.707,.476],[1.422,.223]],-.11,2);
    half([[1.45,.101],[1.636,.346],[1.517,-.16],[1.234,-.46]],-.09,1);
    for(let j=0;j<3;j++){
      const x=.7+.084*j,y=.349+.03*j;
      half([[x,y],[x+.055,y+.02],[x-.029,y-.185],[x-.077,y-.19]],.15,3);
    }
  }
  for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI*.25;
    const at=(r:number,t:number):XY=>[r*Math.cos(a+t),r*Math.sin(a+t)];
    plate([at(.426,-.361),at(.426,.361),at(.305,.36),at(.305,-.36)],.159,i%2===0?1:2);
  }
  const mesh=new T.BufferGeometry();
  mesh.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  mesh.setAttribute("pivot",new T.Float32BufferAttribute(pivots,3));
  mesh.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
  mesh.setIndex(indices);
  return {mesh, centers:new T.InstancedBufferAttribute(new Float32Array(centers),3)};
}

const shell = /* glsl */ `
uniform vec4 contactPoint;
const vec3 amber=vec3(1.,.22,.024);
float moment(float i){return i<.5?1.28:i<1.5?2.138:3.37;}
vec2 mark(float i){return i<.5?vec2(-.78,.48):i<1.5?vec2(.64,-.39):i<2.5?vec2(.18,.41):contactPoint.xy*1.56;}
float strength(float i){return i<.5?.78:i<1.5?1.:i<2.5?1.6:1.27*contactPoint.w;}
float launch(float i){return i<2.5?p-moment(i):contactPoint.z;}
float loadAt(float i,float age){
 float u=max(0.,age-.048);
 return strength(i)*smoothstep(0.,.045,age)*exp(-7.5*u)*cos(21.*u);
}
float shock(float i,vec2 x){
 float d=length(x-mark(i));
 return loadAt(i,launch(i)-.115*d)*(.16+.84*bell(d,.55));
}
float overload(){return pulse(3.38,3.57,3.66,4.08)*(1.-contactPoint.w);}
float burst(){return pulse(3.56,4.16,4.63,5.52)*(1.-contactPoint.w);}
vec3 surface(vec2 q){
 float hit=shock(0.,q)+shock(1.,q)+shock(2.,q)+shock(3.,q);
 vec3 v=vec3(q,.31-.148*dot(q,q)-.33*impact*hit)*shieldSize;
 float sway=.068*sin(2.*tau*p/5.8)+.074*impact*(loadAt(0.,launch(0.))-loadAt(1.,launch(1.)));
 v.xz=spin(sway)*v.xz;
 v.y+=1.83+.046*sin(tau*p/5.8);
 return v;
}
vec3 target(float i){return surface(mark(i))+vec3(0.,0.,.12);}
float dmg(float i,vec2 at){
 float age=launch(i),d=length(at-mark(i));
 return strength(i)*smoothstep(-.025,.02,age)*exp(-max(age,0.)*3.7)*bell(d-2.8*age,.09+.19*max(age,0.));
}
float border(vec2 at){
 vec2 q=vec2(abs(at.x),at.y);
 return max(max(q.x*.94+.3*q.y-1.48, q.y-.28*max(0.,1.-q.x)-1.036),
     max(.709*q.x-.706*q.y-1.135,q.x-.23*q.y-1.48));
}
vec3 approach(float i){return normalize(i<.5?vec3(-1.62,.87,1.47):i<1.5?vec3(1.53,.93,1.32):vec3(-1.35,1.16,1.61));}
vec3 outgoing(float i){return normalize(i<.5?vec3(-1.32,-.51,.84):vec3(1.63,-.786,.71));}
vec3 head(float i,float age){
 vec3 at=target(i);
 if(age<=0.)return at+approach(i)*(min(-age,.35)*15.);
 if(i>1.5)return at;
 return at+outgoing(i)*(1.-sq(1.-sat((age-.05)/.32)))*3.47;
}
`;

const panel = shell + /* glsl */ `
#ifdef IS_VERTEX
 attribute vec3 pivot;
 vec3 plateCenter(vec2 pin,out float f,out float parting){
   float a=p-3.56-.085*length(pin-mark(2.))-.06*seed.y;
   f=smoothstep(0.,.91,a)*(1.-smoothstep(.91,1.57+.19*seed.z,a))*(1.-contactPoint.w);
   parting=1.-sq(1.-f);
   vec3 mid=surface(pin);
   vec2 rad=normalize(pin+.001);
   vec3 kick=vec3(rad*(.42+.95*seed.x),1.68*(seed.z-.4));
   kick.y*=.78;
   mid+=kick*parting*scatter;
   mid.xy+=vec2(-rad.y,rad.x)*(.43*parting*sin(a*4.+seed.y*4.));
   mid.y+=f*(.52+.86*seed.y)-1.03*f*f;
   mid.y=max(mid.y,.256);
   return mid;
 }
#endif
varying vec2 rest;
varying float heat;
`;

export function createDemo(host:Host) {
  const fx=sequence(host,{
    duration:5.8, frame:[4.42,3.64,1.25],view:[.27,.14,1],extent:5,
    fields:["shieldSize","impact","cracks","scatter"],
  });
  const {mesh,centers}=armour();
  const plates=fx.layer(mesh, /* glsl */ `
    rest=position.xy;
    id=pivot.z;
    seed=vec3(hash(vec2(id,41.)),hash(vec2(id,28.)),hash(vec2(id,91.)));
    vec2 pin=pivot.xy;
    float f,parting;
    vec3 mid=plateCenter(pin,f,parting);
    vec3 v=surface(rest)-surface(pin)+vec3(0.,0.,position.z);
    v.yz=spin(parting*(seed.z-.45)*6.)*v.yz;
    v.xz=spin(parting*(seed.x-.54)*9.)*v.xz;
    v.xy=spin(parting*(seed.y-.49)*6.)*v.xy;
    pos=mid+v*(1.-.31*f);
    heat=overload()+.29*parting;
  `,/* glsl */ `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    vec3 v=normalize(cameraPosition-point3);
    vec3 refl=reflect(-v,n);
    float rough=grain2(vec2(rest.x*260.,rest.y*630.));
    float plate=st.y;
    vec3 pigment=plate<.5?vec3(.009,.017,.031):plate<1.5?vec3(.026,.041,.064):vec3(.105,.139,.161);
    pigment*=.79+.32*seed.y;
    pigment*=mix(.44,1.,smoothstep(-1.,-.12,st.x));
    vec3 sky=mix(vec3(.07,.13,.22),vec3(.64,.81,1.),smoothstep(-.2,.74,refl.y));
    float key=bell(refl.y+.21*refl.x-.41,.146)+.67*bell(refl.x+.83,.186)+.74*bell(refl.y+.75,.084);
    float line=bell(refl.y+.36*refl.x-.76,.037)+bell(refl.x-.63,.03);
    float rim=pow(1.-sat(dot(v,n)),3.);
    col=pigment*(.32+.91*max(0.,dot(n,normalize(vec3(-.55,.98,.54))))+.11*rough);
    col+=sky*(key*.165+.25*line+.39*rim);
    col+=vec3(.76,.9,1.)*.29*bell(st.x-.38,.187)*(.25+key);
    vec3 electric=mix(tint,amber,sat(heat));
    float pulseLight=.71+.28*cos(6.*length(rest)-p*tau*3./5.8);
    float aa=min(.15,fwidth(st.x));
    float track=1.-smoothstep(.012,.029+aa,abs(abs(st.x)-.68));
    float conduit=1.-smoothstep(.012,.061+aa*.58,abs(st.x-.04));
    float sweep=bell(fract(length(rest)*.62-.57*p+.08*seed.y)-.5,.084);
    float brushed=.34+.66*smoothstep(.21,.72,rough);
    col+=electric*(conduit*1.15+track*.58)*pulseLight;
    col+=vec3(.87,.61,.26)*line*brushed*.37;
    col+=electric*sweep*(.086+.49*conduit+.79*track)*(1.-sat(heat));
    float ring=dmg(0.,rest)+dmg(1.,rest)+dmg(2.,rest)+dmg(3.,rest);
    col+=mix(electric,vec3(1.),.28)*ring*1.05;
    col+=electric*bell(length(rest)-.41,.19)*(.37+.16*key);
    col+=amber*(heat*(.048+.43*track+.26*conduit)+ring*.66);
    if(plate>2.5)col=amber*(.86+.48*key)+vec3(.46,.10,.01);
  `,"solid",1,panel);

  // The separated plates stay connected to the coil as it pulls them back.
  const leads=fx.strip(centers.count,42,`
    float f,spread;
    vec3 tip=plateCenter(pivot.xy,f,spread);
    float u=uv.x;
    vec2 axis=normalize(pivot.xy);
    vec3 pin=surface(axis*.74);
    vec2 side=vec2(-axis.y,axis.x);
    float pulse=sin(3.14159*u);
    float tick=floor(t*17.+id);
    float jitter=grain2(vec2(14.*u,id+tick))-.5+.42*(hash(vec2(uv.x,tick))-.5);
    pos=mix(pin,tip,u);
    pos.xy+=side*((uv.y-.5)*.045+.16*pulse*(jitter+sin(3.1*p+id)));
    pos.z+=pulse*.15;
    heat=spread*(.2+.8*hash(vec2(tick,id)));
  `,`
    float s=abs(st.y-.5);
    float flow=bell(fract(st.x*1.4+p*2.6+seed.y)-.5,.13);
    col=mix(tint,vec3(.86,.92,1.),flow);
    opacity=cracks*heat*(.51+flow)*(.19*bell(s,.26)+.72*bell(s,.085));
  `,"glow",1,panel);
  leads.geometry.setAttribute("pivot",centers);

  // A curved field joins the metal islands. The wave and its branching
  // cracks use the same coordinates as the actual dents in the armour.
  fx.strip(1,68,`
    vec2 q=(uv*2.-1.)*1.75;
    pos=surface(q);
    pos.z-=.098;
  `,`
    vec2 q=(st*2.-1.)*1.75;
    float edge=border(q);
    if(edge>.035)discard;
    vec2 a=q*vec2(8.,13.8564);
    a.x+=.5*mod(floor(a.y),2.);
    vec2 f=abs(fract(a)-.5);
    float grid=bell(max(f.x,.5*f.x+.75*f.y)-.47,.036);
    col=tint*(.13+.21*grid+1.42*bell(edge,.032)+.4*bell(edge,.12));
    col+=tint*.56*bell(length(q)-.49,.25);
    opacity=(1.-smoothstep(-.006,.026,edge))*(1.-.78*burst());
  `,"glass",48,shell);
  fx.strip(1,72,`
    vec2 q=(uv*2.-1.)*1.75;
    pos=surface(q);
    pos.z+=.199;
  `,`
    vec2 q=(st*2.-1.)*1.75;
    float edge=border(q);
    if(edge>.006)discard;
    float energy=0., streak=0.;
    for(int i=0;i<4;i++){
      float k=float(i);
      vec2 d=q-mark(k);
      float r=length(d);
      float age=launch(k);
      float force=strength(k)*smoothstep(-.006,.02,age)*(1.-smoothstep(.32,1.6,age));
      energy+=force*(1.2*bell(r,.086)+.24*bell(r,.22)+.62*bell(r-age*2.8,.023+.067*max(age,0.)));
      float theta=atan(d.y,d.x);
      float ridge=abs(sin(theta*(6.+k)+r*2.+1.4*grain2(d*10.)+.7*grain2(d*32.)))*r;
      float split=abs(ridge-.065*sin(theta*4.+.65));
      float fork=bell(split,.009)*smoothstep(.14,.32,r)*bell(r-.4,.32);
      streak+=force*(bell(ridge,.021)+.66*fork)*(1.-smoothstep(.1,.92,r))*(1.-smoothstep(age*5.,age*5.+.07,r));
    }
    col=vec3(.88,.49,.15)*energy+mix(tint,vec3(1.),.55)*streak*cracks;
    col+=tint*(.08*energy+bell(length(q)-.43,.046)*.17);
    opacity=(1.-.83*burst());
  `,"glow",52,shell);

  // The core remains lit when the outer assemblies separate.
  fx.layer(new T.IcosahedronGeometry(.263,1),`
    pos.xz=spin(tau*p/5.8)*pos.xz;
    pos.xy=spin(tau*2.*p/5.8)*pos.xy;
    pos=surface(vec2(0.))+pos*shieldSize+vec3(0.,0.,.16);
  `,`
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    float v=abs(dot(n,normalize(cameraPosition-point3)));
    col=mix(tint,amber,overload())*(.28+1.7*sq(1.-v))+.8*pow(max(v,0.),24.);
  `,"solid",1,shell);
  fx.flare(`
    pos=surface(vec2(0.))+vec3(0.,0.,.46);
    radius=vec2(1.21,.66)*shieldSize*(.94+.22*sin(tau*p*3./5.8)+burst());
  `,`
    col=mix(tint,amber,overload())+.21;
    opacity=.63*glint(spin(.26)*q)+.16*bell(r,.38)+.137*bell(q.y,.021);
  `,1,shell);

  // Each arc takes a broken path between the capacitor and a plate. One
  // paired strip draws the core of the discharge and its wider halo.
  fx.strip(22,48,`
    float span=uv.x;
    float tick=floor(t*15.+seed.x*7.);
    float angle=seed.x*tau+.56*sin(seed.z*tau+tau*p/5.8);
    vec2 dir=polar(angle);
    float r=.26+span*(1.09+.76*seed.z+.79*burst());
    vec2 q=r*dir;
    float n=grain2(vec2(span*9.,id*3.+tick))-.5;
    n+=.45*(grain2(vec2(span*36.,tick))-.5);
    q+=vec2(-dir.y,dir.x)*(.34*n*sin(span*3.14159)+(uv.y-.5)*.082);
    pos=surface(q);
    pos.z+=.213+.18*sin(span*3.14159)+.25*burst();
  `,`
    float flicker=hash(vec2(id,floor(t*12.)));
    float power=.19+.81*smoothstep(.47,.83,flicker);
    float y=abs(st.y-.5);
    col=mix(tint,amber,overload())+.44*bell(y,.04);
    opacity=(1.05*bell(y,.095)+.34*bell(y,.235))*power*(1.-smoothstep(.58,1.,st.x))*(.68+1.23*burst())*cracks;
  `,"glow",1,shell);
  // Concentric induction coils charge behind the armour as its segments fly apart.
  fx.strip(5,126,`
    float a=uv.x*tau;
    float s=burst();
    float r=(.22+s*(.38+.172*id)+(uv.y-.5)*.13);
    pos=surface(polar(a)*r);
    pos.z+=.18*cos(id*2.+a)*s-.16;
  `,`
    float s=burst(),theta=st.x*tau;
    float phase=theta*(3.+id)+p*(2.+id*1.61)*cos(id*3.14159);
    float gate=smoothstep(-.23,.13,cos(phase));
    float y=st.y-.5;
    float bars=smoothstep(.44,.49,fract(phase*2.54))*bell(y-.28,.082);
    col=mix(tint,vec3(1.),.41*gate);
    opacity=s*(.78*bell(y,.044)+.21*bell(y,.25)+.48*bars)*(.23+.77*gate);
  `,"glow",1,shell);

  // Each spear has a faceted head. The trail samples the same trajectory
  // on both sides of the deflection instead of rotating a straight sprite.
  fx.layer(
    new T.OctahedronGeometry(1),
    `
 float age=launch(id);
 vec3 axis=approach(id);
 if(id<1.5){
 float start=id<.5?.031:.052;
 axis=normalize(mix(axis,-outgoing(id),smoothstep(start,start+.032,age)));
 }
 vec3 side=normalize(vec3(-axis.y,axis.x,0.));
 float fade=smoothstep(-.31,-.19,age)*(1.-smoothstep(.119,.205+.08*step(1.5,id),age));
 float width=(.067+.046*strength(id))*fade;
 pos=head(id,age)+axis*(1.+position.z)*.292*fade+
    width*(position.x*side+position.y*cross(side,axis));
 `,
    `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 float light=dot(n,normalize(vec3(-.4,.7,.51)));
 col=mix(vec3(.39,.015,.013),vec3(2.3,1.16,.34),smoothstep(-.42,.51,light));
 col+=vec3(.98,.38,.051)*bell(st.y-.45,.046);
 `,
    "solid",
    3,
    shell,
  );
  fx.strip(
    3,
    34,
    `
 float age=launch(id);
 float past=age-uv.x*.143;
 vec3 center=head(id,past);
 vec3 dir=normalize(head(id,past-.005)-center+vec3(.00001,0.,0.));
 vec3 side=normalize(vec3(-dir.y,dir.x,0.));
 float width=(.33+.13*strength(id))*(1.-.66*uv.x)*pulse(moment(id)-.34,moment(id)-.314,moment(id)+.285,moment(id)+.3);
 pos=center+side*(uv.y-.5)*width*smoothstep(0.,.084,uv.x);
 `,
    `
 float age=launch(id);
 float y=abs(st.y-.5)*2.;
 float x=st.x;
 float body=.91*bell(y,.115)+.34*bell(y,.48)+.091*bell(y,.68);
 col=mix(vec3(1.92,.075,.014),vec3(2.1,1.35,.41),bell(y,.17));
 float swept=.49*bell(y-.37-.16*sin(x*5.),.046);
 opacity=(body+swept)*(1.-smoothstep(.18,1.,x))*smoothstep(-.31,-.126,age)*(1.-smoothstep(.11,.282,age));
 `,
    "glow",
    1,
    shell,
  );
  fx.flare(
    `
 float age=launch(id);
 pos=head(id,age);
 radius=vec2(.27,.21)*pulse(moment(id)-.274,moment(id)-.12,moment(id)+.099,moment(id)+.257);
 `,
    `col=vec3(1.72,.54,.084);opacity=.71*glint(q)+.38*bell(r,.48);`,
    3,
    shell,
  );
  fx.flare(
    `
 pos=target(id)+vec3(0.,0.,.105);
 radius=vec2(1.34,.66)*min(1.04,strength(id))*pulse(moment(id)-.008,moment(id)+.015,moment(id)+.049,moment(id)+.247);
 `,
    `
 col=mix(tint+.61,vec3(2.1,1.23,.56),.64);
 opacity=(1.15*glint(spin(.29+id*.54)*q)+.21*bell(r,.24))*(1.-overload());
 `,
    3,
    shell,
  );

  // Tangential shrapnel follows each strike, including pointer-driven ones.
  fx.strip(344,1,`
    float k=mod(id,4.);
    float age=launch(k)-.04*seed.x;
    vec2 axis=polar(seed.y*tau);
    vec3 vel=vec3(axis*(2.6+6.1*seed.z),.5+3.6*seed.x);
    float travel=(1.-exp(-max(0.,age)*3.2))/3.2;
    float fade=step(0.,age)*(1.-smoothstep(.14,.62,age));
    fade*=min(1.,strength(k));
    pos=target(k)+vel*travel*scatter;
    pos.y-=6.1*sq(max(age,0.));
    pos.z+=.09;
    pos.xy+=spin(seed.y*tau)*vec2((uv.x-.5)*(.042+.23*seed.x),(uv.y-.5)*.035)*fade;
  `,`
    col=mix(amber+vec3(.6,.22,.09),tint+.42,step(.66,seed.z));
    opacity=bell(st.y-.5,.158)*sin(st.x*3.14159);
  `,"glow",1,shell);
  fx.flare(`
    float k=mod(id,4.);
    pos=target(k)+vec3(0.,0.,.26);
    float age=launch(k);
    radius=vec2(1.03)*strength(k)*step(.0,age)*(1.-smoothstep(.02,.49,age));
  `,`
    col=mix(vec3(1.,.37,.071),vec3(1.),bell(r,.14));
    opacity=1.05*glint(spin(id*2.47)*q)+.24*bell(r,.37);
  `,4,shell);
  fx.disk(`
    pos.xz*=2.38*shieldSize;
    pos.y=.019;
  `,`
    float k=p*tau/5.8;
    float edge=bell(r-.68-.16*burst(),.008)+.43*bell(r-.743,.005);
    float dashes=smoothstep(.2,.27,sin(angle*12.+k*2.));
    float ticks=step(.48,cos(108.*angle-k*4.))*bell(r-.62,.014);
    col=mix(tint,amber,overload());
    opacity=(.22+.16*burst())*bell(r,.57)+.46*edge*(.29+.71*dashes)+.22*ticks;
  `,1,"glow",shell);
  fx.flare(`
    float f=fract(seed.z+2.*p/5.8);
    vec2 dir=polar(seed.y*tau+.55*f);
    pos=vec3(dir.x*1.78*shieldSize, f*(1.+3.1*seed.x),dir.y*1.16);
    radius=vec2(.026+.064*seed.x)*sin(f*3.14159);
  `,`col=mix(tint,amber,step(.74,seed.y));opacity=glint(q);`,204,shell);

  const uniforms=plates.material.uniforms;
  const input=fieldInput(host,(point,local)=>{
    const scale=uniforms.shieldSize.value*1.56;
    local.set(point.x/scale,(point.y-1.83)/scale);
    return local.lengthSq()<1.03;
  },.27,1.25,5.8);
  return interactiveSequence(fx.finish(),uniforms,input);
}
