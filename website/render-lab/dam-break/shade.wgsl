@group(0) @binding(1) var<storage,read> water:array<Particle>;
@group(0) @binding(2) var<storage,read> body:Box;
@group(0) @binding(3) var front:texture_2d<f32>;
@group(0) @binding(4) var volume:texture_2d<f32>;
@group(0) @binding(5) var linearSampler:sampler;

const key=vec3f(-.481,.806,-.343);
const golden=vec3f(1.,.59,.045);
const ink=vec3f(.012,.024,.046);
const white=vec3f(.85,.92,.98);

fn rand2(q:vec2f)->f32{
  var p=fract(vec3f(q.xyx)*vec3f(.1031,.103,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
fn noise(q:vec2f)->f32{
  let i=floor(q);var f=fract(q);f=f*f*(3.-2.*f);
  return mix(mix(rand2(i),rand2(i+vec2f(1,0)),f.x),mix(rand2(i+vec2f(0,1)),rand2(i+1.),f.x),f.y);
}
fn rect(q:vec2f,b:vec2f)->f32{
  let d=abs(q)-b;
  return length(max(d,vec2f(0.)))+min(max(d.x,d.y),0.);
}
fn line(d:f32,w:f32)->f32{return 1.-smoothstep(w,w+1.15/cfg.axis.w,abs(d));}
fn stripe(x:f32,period:f32,w:f32)->f32{return line((fract(x/period+.5)-.5)*period,w);}
fn hitBox(o:vec3f,r:vec3f,c:vec3f,b:vec3f)->vec4f{
  let inv=1./(r+vec3f(.000001));
  let a=(c-o)*inv-abs(b*inv);
  let l=a+2.*abs(b*inv);
  let d=max(a.x,max(a.y,a.z));
  let n=-sign(r)*step(a.yzx,a)*step(a.zxy,a);
  return vec4f(n,select(999.,d,d>0.&&d<min(l.x,min(l.y,l.z))));
}
fn paint(p:vec3f,face:vec3f)->vec3f{
  let normal=normalize(p-clamp(p,-extent+.56,extent-.56));
  let q=select(select(p.xz,p.xy,abs(face.z)>.5),p.zy,abs(face.x)>.5);
  let ext=select(extent.xy,extent.zy,abs(face.x)>.5);
  let m=ext-abs(q);
  let edge=rect(q,ext-1.1);
  var col=vec3f(1.06,.218,.005)*(.90+.08*noise(q*2.));
  col*=1.-.58*line(edge,.09);
  col+=vec3f(.34,.12,.015)*line(edge-.18,.05);
  if(abs(face.y)>.5){
    col*=.93+.07*stripe(q.y,.87,.24);
    let plate=rect(q,vec2f(3.,3.45));
    col=mix(col,vec3f(1.2,.44,.02),1.-smoothstep(-.06,.06,plate));
    col*=1.-.53*line(plate,.071);
    let u=q.x+.34*q.y;
    let mark=max(line(u,.41),line(abs(u)-1.42,.41))*line(q.y,1.59);
    col=mix(col,white*1.4,mark);
  }else{
    col=mix(col,ink,line(q.y-6.8,.32));
    col*=1.-.3*stripe(q.x,2.06,.16)*line(q.y,5.5);
    col=mix(col,white,1.-smoothstep(.0,.1,rect(q-vec2f(0.,2.),vec2f(2.55,1.52))));
    col=mix(col,ink,line(q.y-2.2,.26)*line(q.x,1.85));
  }
  if(abs(face.x)<.5){
    col=mix(col,ink*.68,line(abs(q.x)-5.06,.81));
    col=mix(col,golden*.60,line(abs(abs(q.x)-5.06)-.58,.045));
  }
  let pad=line(m.x,1.65)*line(m.y,1.72);
  col=mix(col,ink*1.6,pad);
  col=mix(col,white,pad*line(length(m-.8),.21));
  let highlight=pow(saturate(dot(normal,normalize(key-cfg.forward.xyz))),55.);
  return col*(.38+.86*saturate(dot(key,normal))+.13*max(normal.z,.0))+.81*highlight+.14*pow(1.-saturate(dot(normal,-cfg.forward.xyz)),4.);
}

fn deck(p:vec2f,x:f32)->vec3f{
  let sd=abs(p)-basin.xz;
  let d=max(sd.x,sd.y);
  let grain=noise(p*2.6);
  if(d>0.){
    let u=select(p.x,p.y,sd.x>sd.y);
    var col=vec3f(.018,.037,.064)*(.7+.34*grain+.23*noise(p*.16));
    if(d<.43){return vec3f(.23,.34,.46);}
    if(d<1.85){return vec3f(.055,.09,.14)+.13*line(d-.75,.12);}
    if(d<2.3){return ink*.52;}
    if(d<5.3){
      if(abs(u)>63.||abs(u+37.)<9.||sd.x>sd.y){
        return mix(ink,golden*.93,smoothstep(.46,.50,fract((u+d*.68)*.19)));
      }
      let ruler=stripe(u,2.,.09)*line(d-2.3,.79+1.1*stripe(u,10.,.21));
      return mix(col*2.3,white*.76,ruler)+vec3f(.02,.76,1.)*line(d-4.99,.09)*step(.17,fract((u+2.)/26.));
    }
    if(d<5.68){return vec3f(.22,.31,.4);}
    if(d<6.25){return ink*.29;}
    if(d<10.2){return col*(.29+.77*stripe(u,1.25,.30));}
    let tile=max(stripe(p.x,23.,.11),stripe(p.y,18.,.11));
    col*=1.-.72*tile;
    col+=vec3f(.025,.053,.071)*max(stripe(p.x-.21,23.,.044),stripe(p.y-.21,18.,.044));
    col+=.098*line(length(vec2f(fract(u/17.+.5)-.5,(d-11.5)/17.)*17.)-.33,.088);
    return col*exp(-.024*max(d-12.,0.));
  }
  let uv=p/vec2f(15.2,11.5)+.5;
  let a=(fract(uv)-.5)*vec2f(15.2,11.5);
  var col=vec3f(.208,.287,.362)*(.84+.12*rand2(floor(uv))+.074*grain+.05*noise(p*.62));
  col*=1.-.69*max(stripe(p.x+7.6,15.2,.058),stripe(p.y+5.75,11.5,.058));
  col+=.054*max(stripe(p.x+7.42,15.2,.049),stripe(p.y+5.57,11.5,.049));
  col*=1.-.64*line(length(abs(a)-vec2f(6.93,5.06)),.134);
  col=mix(col,white,.43*line(abs(p.y)*.62+fract((p.x+13.)/33.)*33.-17.,.42)*line(p.y,3.36));
  col=mix(col,white,.59*line(abs(p.y)-20.5,.116));
  col=mix(col,golden,.96*line(p.x+37.,.113));
  col*=.62+.38*smoothstep(.0,5.,-d);
  let dist=rect(p-vec2f(x,0),extent.xz);
  let sh=rect(p-vec2f(x+6.02,4.2),vec2f(12.9,11.45));
  col*=.44+.56*smoothstep(-1.32,1.4,sh);
  col*=.35+.65*smoothstep(.0,3.6,dist);
  return col;
}

fn zread(p:vec2i)->f32{
  return textureLoad(front,clamp(p,vec2i(0),vec2i(textureDimensions(front))-1),0).x;
}
fn smoothDepth(q:vec2f)->f32{
  let a=vec2i(floor(q));
  let v=vec4f(zread(a),zread(a+vec2i(1,0)),zread(a+vec2i(0,1)),zread(a+vec2i(1,1)));
  let f=fract(q);
  let near=min(min(v.x,v.y),min(v.z,v.w));
  let w=vec4f((1.-f.x)*(1.-f.y),f.x*(1.-f.y),f.y*(1.-f.x),f.x*f.y)*step(v,vec4f(near+4.));
  return select(360.,dot(v,w)/max(.001,dot(w,vec4f(1.))),dot(w,vec4f(1.))>.18);
}
fn slope(a:f32,z:f32,b:f32)->f32{
  let d1=z-a;
  let d2=b-z;
  let single=select(d2,d1,abs(d1)<abs(d2));
  return select(0.,select(single,.5*(d1+d2),abs(d1-d2)<.84),abs(single)<2.1);
}
fn sky(r:vec3f,rough:f32)->vec3f{
  let u=r.xz/(.23+max(r.y,0.));
  let bias=.046+rough*.05;
  let panel=1.-smoothstep(-bias,bias,rect(u-vec2f(.1,-.89),vec2f(.98,.063)));
  let band=1.-smoothstep(-bias,bias,rect(u-vec2f(-1.04,.36),vec2f(.132,.88)));
  let strip=1.-smoothstep(.005,.04+rough*.02,abs(dot(normalize(vec2f(.46,1.)),u)+.205));
  let skyCol=mix(vec3f(.014,.055,.081),vec3f(.36,.59,.78),smoothstep(-.22,.78,r.y));
  return skyCol+vec3f(.78,.92,1.)*(3.95*panel+6.87*band+3.21*strip)*smoothstep(.01,.23,r.y);
}
fn ripple(p:vec2f)->vec3f{
  let f=fract(p);
  let i=floor(p);
  let s=f*f*(3.-2.*f);
  let grad=6.*f*(1.-f);
  let a=rand2(i);
  let b=rand2(i+vec2f(1,0));
  let c=rand2(i+vec2f(0,1));
  let d=rand2(i+1.);
  let h=a-b-c+d;
  return vec3f(a+(b-a)*s.x+(c-a)*s.y+h*s.x*s.y,grad*vec2f(b-a+s.y*h,c-a+s.x*h));
}
fn waves(p:vec2f)->vec3f{
  let m=mat2x2f(.8,.6,-.6,.8);
  let a=ripple(p*.48);
  let b=ripple(m*p*1.22);
  let c=ripple(p*2.88);
  let d=ripple(m*p*6.11);
  return a*.59+vec3f(b.x,b.yz*m)*.33+c*.21+vec3f(d.x,d.yz*m)*.116;
}
fn liquid(p:vec3f,n0:vec3f,vol:vec4f,center:vec3f,opaque:f32,depth:f32)->vec3f{
  let ray=cfg.forward.xyz;
  let v=vol.zw/max(.04,vol.x);
  let air=saturate(vol.y/max(.03,vol.x));
  let motion=smoothstep(2.,40.,length(v));
  let time=cfg.poke.w;
  let phase=fract(time/.245);
  let phase2=fract(phase+.5);
  let q=p.xz+vec2f(.12,.82)*p.y;
  let uv1=q-v*((phase-.5)*.245);
  let uv2=q-v*((phase2-.5)*.245);
  let phaseWeight=smoothstep(.0,.5,abs(phase-.5));
  let rip=mix(waves(uv1),waves(uv2+14.5),phaseWeight);
  let wall=smoothstep(22.29,23.22,abs(p.z));
  let contact=smoothstep(74.9,76.,abs(p.x));
  let flatness=1.-smoothstep(.05,.53,time);
  let flowNormal=normalize(n0+vec3f(rip.y,.0,rip.z)*(.065+.14*motion+air*.09));
  let top=normalize(mix(flowNormal,vec3f(0.,1.,0.),.82*flatness*smoothstep(.76,.975,n0.y)));
  var n=mix(top,vec3f(0.,0.,sign(p.z)),wall);
  n=mix(n,vec3f(sign(p.x),0.,0.),contact);
  n=normalize(n-ray*max(0.,dot(n,ray)+.017));
  let eye=saturate(dot(-ray,n));
  let reflected=reflect(ray,n);
  let bent=refract(ray,n,.7502);
  let path=max(.0,min(vol.x,(opaque-depth)*1.10));
  let hit=hitBox(p,bent,center,extent);
  let reach=min(76.,-p.y/min(-.04,bent.y));
  let bedPoint=clamp((p+bent*reach).xz,-basin.xz+.04,basin.xz-.04);
  var bed=deck(bedPoint,center.x);
  if(hit.w<reach){bed=paint(p+bent*hit.w-center,hit.xyz);}
  let current=bedPoint+vec2f(.32,-.22)*time+vec2f(rip.y,rip.z)*.17;
  let lace=abs(noise(current*.46+noise(current*.79))-.51);
  let focus=1.-smoothstep(.0,.108,lace);
  bed*=1.+(.72*focus-.18)*smoothstep(.7,5.,path);
  let tr=exp(-vec3f(.193,.068,.032)*cfg.forward.w*path);
  let fog=vec3f(.001,.030,.069)+vec3f(.001,.054,.087)*saturate(.12+.86*dot(n,key));
  let scatter=vec3f(.001,.023,.032)*rip.x*wall;
  var col=tr*bed*mix(vec3f(.91,.98,1.),vec3f(.28,.83,.97),smoothstep(.0,5.,path))+(1.-tr)*(fog+scatter);
  let rim=hitBox(p,reflected,center,extent);
  var light=sky(reflected,air);
  if(rim.w<70.){light=mix(light,paint(p+reflected*rim.w-center,rim.xyz),1.-smoothstep(25.,68.,rim.w));}
  let fresnel=.0204+.9796*pow(1.-eye,5.);
  let spec=pow(saturate(dot(n,normalize(key-ray))),mix(160.,40.,air));
  col=mix(col,light,fresnel*cfg.aim.w*(1.-.69*flatness))+white*(spec*cfg.aim.w*1.96);
  let objX=select(cfg.physics.z,center.x,cfg.mode.y>.5);
  let distance=rect(p.xz-vec2f(objX,0),extent.xz);
  let wake=(1.-smoothstep(0.,4.,distance))*smoothstep(.36,.76,time);
  let edge=(1.-smoothstep(.0,2.3,p.y))*(1.-wall)*motion;
  let foamNoise=mix(noise(uv1*3.5),noise(uv2*3.5+7.1),phaseWeight);
  let bubbles=saturate(air*1.6+edge*.48+wake*.34+motion*.18*abs(n.x));
  let foam=smoothstep(.14,.99,bubbles*(.29+foamNoise*.72+.42*rip.x))*cfg.screen.z*(1.-.71*wall);
  let crest=saturate(1.-n.y)*(1.-wall);
  col+=vec3f(.068,.19,.21)*crest*(.21+.54*motion);
  col=mix(col,vec3f(.55,.91,1.08)*(.63+.4*foamNoise),min(.80,foam));
  let froth=abs(.65*foamNoise+.35*rip.x-.56);
  let filament=(1.-smoothstep(.01,.073,froth))*smoothstep(.23,.87,rip.x);
  col+=vec3f(.32,.58,.65)*filament*(wake*.55+air*.85+motion*.13)*cfg.screen.z;
  return col;
}

@vertex fn fullscreen(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
  return vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,0.,1.);
}

fn panelOrigin()->vec2f{
  return vec2f(max(0.,cfg.screen.w),max(0.,-cfg.screen.w));
}
fn viewOrigin(pixel:vec2f)->vec3f{
  let d=(pixel-cfg.screen.xy*.5)/cfg.axis.w;
  return cfg.aim.xyz+cfg.axis.xyz*d.x-cfg.up.xyz*d.y-cfg.forward.xyz*170.;
}
fn cratePos()->vec3f{
  return vec3f(mix(body.previous,body.x,cfg.up.w),10.,0.);
}
@fragment fn shade(@builtin(position) screen:vec4f)->@location(0) vec4f{
  let pixel=screen-vec4f(panelOrigin(),0.,0.);
  let uv=pixel.xy/cfg.screen.xy;
  let o=viewOrigin(pixel.xy);
  let ray=cfg.forward.xyz;
  let b=cratePos();
  let box=hitBox(o,ray,b,extent);
  let t=-o.y/ray.y;
  let floorPos=(o+ray*t).xz;
  let solid=min(t,box.w);
  var base=deck(floorPos,b.x);
  if(box.w<t){base=paint(o+ray*box.w-b,box.xyz);}
  let size=vec2f(textureDimensions(front));
  let coord=uv*size-.5;
  let z=smoothDepth(coord);
  if(z<solid){
    let stepPx=clamp(cfg.axis.w*size.x/cfg.screen.x*.24,1.25,6.);
    let h=vec2f(stepPx,0.);
    let grad=vec2f(slope(smoothDepth(coord-h),z,smoothDepth(coord+h)),slope(smoothDepth(coord-h.yx),z,smoothDepth(coord+h.yx)))*cfg.axis.w*size.x/(cfg.screen.x*stepPx);
    let n=normalize(-ray+cfg.axis.xyz*grad.x-cfg.up.xyz*grad.y);
    let width=1.1/size;
    let vol=textureSampleLevel(volume,linearSampler,uv,0.)*.4
      +.15*(textureSampleLevel(volume,linearSampler,uv+width,0.)+textureSampleLevel(volume,linearSampler,uv-width,0.)
      +textureSampleLevel(volume,linearSampler,uv+width*vec2f(1,-1),0.)+textureSampleLevel(volume,linearSampler,uv+width*vec2f(-1,1),0.));
    base=liquid(o+ray*z,n,vol,b,solid,z);
  }
  if(cfg.physics.w>.5 && box.w>t){
    let m=floorPos-vec2f(cfg.physics.z,0.);
    let edge=abs(rect(m,extent.xz));
    let dash=step(.27,fract((m.x+m.y)/3.));
    base=mix(base,ink,line(edge,.255)*dash);
    base=mix(base,vec3f(1.48,1.,.039),line(edge,.13)*dash);
  }
  let vignette=1.-.86*dot(uv-.5,uv-.5);
  return vec4f(base*vignette,1.);
}

struct Spray {
 @builtin(position) pos:vec4f,
 @location(0) q:vec2f,
 @location(1) extra:vec3f
}
@vertex fn mist(@builtin(vertex_index) k:u32,@builtin(instance_index) id:u32)->Spray{
  let i=id/5u;
  let a=water[i];
  var s:Spray;
  s.pos=vec4f(4.,4.,0.,1.);
  let strength=max(a.p.w,smoothstep(.73,1.,a.v.w))*cfg.screen.z;
  if(strength<.115){return s;}
  let u=vec3f(hash(id*7u),hash(id*7u+1u),hash(id*7u+2u));
  let v=a.v.xyz;
  let speed=clamp(length(v)/48.,.04,1.);
  let spread=select(1.,.0,id%5u==0u);
  let p=mix(a.old.xyz,a.p.xyz,cfg.up.w)+(u-.5)*(1.5+speed*4.2)*spread;
  if(abs(p.z)>23.||p.y<.2||(cfg.mode.y!=1.&&cfg.forward.y<-.985&&p.y>13.)){return s;}
  let e=project(p);
  let delta=vec2f(dot(cfg.axis.xyz,v),dot(cfg.up.xyz,v));
  let direction=normalize(delta+vec2f(.00001));
  let r=cfg.axis.w*(.039+.158*pow(u.y,3.));
  let size=vec2f(max(.82,r)+length(delta)*.00155*cfg.axis.w,max(.83,r));
  let q=vec2f(f32(k&1u),f32(k>>1u))*2.-1.;
  let off=mat2x2f(direction,vec2f(-direction.y,direction.x))*(size*q);
  s.pos=toClip(e+vec3f(off/cfg.axis.w,.0));
  s.q=q;
  s.extra=vec3f(e.z,strength*min(1.,r)*(.22+.37*u.x),u.z);
  return s;
}
@fragment fn mistColor(a:Spray)->@location(0) vec4f{
  let pixel=a.pos.xy-panelOrigin();
  let samplePos=vec2i(pixel/cfg.screen.xy*vec2f(textureDimensions(front)));
  let z=zread(samplePos);
  let opacity=smoothstep(-.4,.86,z-a.extra.x);
  let solid=hitBox(viewOrigin(pixel),cfg.forward.xyz,cratePos(),extent);
  if(solid.w<a.extra.x){discard;}
  let falloff=1.-smoothstep(.31,1.,dot(a.q,a.q));
  let tint=mix(vec3f(.09,.28,.49),vec3f(1.,1.15,1.29),a.extra.z);
  return vec4f(tint,falloff*opacity*a.extra.y);
}
