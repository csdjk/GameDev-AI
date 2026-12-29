import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence({ scene: host.scene }, {
    duration: 4.85,
    glowPreservesAlpha: true,
    view: [0.18, 0.036, 1],
    frame: [16, 22.18, 5.2],
    extent: 0,
    fields: ["boltWidth","bend","forks","echoes","cloudHeight","cloudRadius","blastRadius"],
  });
  const sky = `
    const vec3 plasma=vec3(4.2,2.76,2.91);
    const vec3 gold=vec3(3.87,.47,.052);
    const vec3 ash=vec3(.003,.002,.011);
    float hitTime(float j){return j<.5?1.52:j<1.5?1.942:2.826;}
    float ageOf(float j){return p-hitTime(j);}
    float age(){return ageOf(p<1.942?0.:p<2.826?1.:2.);}
    float strokeId(){return p<1.942?0.:p<2.826?1.:2.;}
    float burst(float a,float w){
     return smoothstep(-.018,.018,a)*(1.-smoothstep(.023,w,a));
    }
    float heat(){
     return burst(ageOf(0.),.44)+.71*burst(ageOf(1.),.33)+1.19*burst(ageOf(2.),.54);
    }
    float glare(){
     return burst(ageOf(0.),.118)+.66*burst(ageOf(1.),.092)+burst(ageOf(2.),.164);
    }
    float storm(){
     return pulse(0.,.71,3.06,4.73);
    }
    float charge(){return pulse(.14,1.27,1.31,1.426)+.72*pulse(2.37,2.686,2.73,2.802);}
    float powerCut(){return pulse(1.325,1.433,1.482,1.514)+pulse(2.67,2.752,2.78,2.819);}
    float pressure(){return smoothstep(.0,1.41,p)-.51*heat()-smoothstep(3.19,4.78,p);}
    vec3 eye(){
     float kick=heat()*sin(56.*age())*.116;
     return vec3(kick+.43-.32*smoothstep(1.72,2.74,p),cloudHeight+1.12*(1.-pressure()),-.62);
    }
    vec3 current(){return tint*2.56+vec3(.014,.001,.018);}
    vec3 live(){return mix(gold,current(),.61);}
    float leader(){return smoothstep(.66,1.32,p);}
    #ifdef IS_VERTEX
    // Build thin arcs across their projected direction, including side views.
    vec3 ribbon(vec3 axis,float width) {
      vec2 projected=(mat3(modelViewMatrix)*axis).xy;
      vec2 across=vec2(-projected.y,projected.x)/max(.0001,length(projected));
      return vec3(across*width*(uv.y-.5),0.)*mat3(modelViewMatrix)/length(modelViewMatrix[0].xyz);
    }
    #endif
    float chainTime(float i){
     return 1.74+.126*i+.057*sin(i*1.6);
    }
    vec3 target(float i){
     float a=2.399963*i+1.47;
     vec2 b=polar(a)*blastRadius*(.51+.36*hash(vec2(i,13.)));
     return vec3(b.x,0.,b.y);
    }
  `;
  const path = sky + `
    // Linear interpolation between random knots keeps the bends sharp.
    float kink(float u,float epoch){
     float i=floor(u);
     return mix(hash(vec2(i,epoch)),hash(vec2(i+1.,epoch)),fract(u))-.5;
    }
    // The three strokes have different silhouettes but share the impact point.
    vec3 spine(float u,float j){
     float k=clamp(u,0.,1.)*8.;
     vec3 a[9]=vec3[9](
      vec3(0.,1.,0.),vec3(-1.13,.853,.37),vec3(-2.88,.764,.97),
      vec3(-.46,.679,.39),vec3(-1.76,.429,-.58),vec3(.61,.33,.14),
      vec3(-.77,.178,.57),vec3(-.19,.156,.25),vec3(0.));
     int i=min(7,int(floor(k)));
     vec3 v=mix(a[i],a[i+1],k-float(i));
     float weight=sin(3.141592*u);
     v.x*=j<.5?1.:j<1.5?-.76:1.22;
     v.z+=j*.37*weight;
     vec3 start=eye();
     vec2 b=start.xz*v.y+v.xz*bend*sqrt(start.y/12.);
     float freq=floor(max(0.,ageOf(j))*9.)+j*8.;
     float noise=kink(u*20.,freq+21.)*1.13+kink(u*80.,freq)*.43;
     b+=polar(.46+j*.92)*noise*weight*bend;
     b+=vec2(.84,-.53)*kink(u*10.,18.+j)*weight*bend;
     float dy=.089*kink(u*80.,freq+6.)*weight;
     return vec3(b.x,start.y*v.y+dy,b.y);
    }
    float channel(float u,float j){
     float a=ageOf(j);
     float energy=.62+.29*sin(21.*u+2.*j)+.56*kink(40.*u,j+8.);
     float throb=burst(a,.16)+.69*bell(a-.181,.049);
     return boltWidth*(.39+.22*energy+.19*throb)*(.48+.58*pow(1.-u,1.43)+.24*bell(u-1.,.12)+.24*bell(u-.39,.068))*(j==1.?.72:j==2.?1.22:1.);
    }
    float afterglow(float j){
     float a=ageOf(j);
     float end=j<.5?.46:j<1.5?.37:.87;
     return smoothstep(-.042,-.006,a)*(1.-smoothstep(.146,end,a));
    }
    float stepDown(float j){
     float a=ageOf(j);
     return j<.5?mix(.57*leader(),1.,smoothstep(-.054,.0,a)):smoothstep(-.083,.0,a);
    }
  `;
  const rock = sky + `
    vec3 basalt(vec3 n,float h,float phase){
     vec3 hot=mix(current(),gold,.44);
     float under=pow(sat(-n.y),3.);
     float rim=pow(sat(dot(n,normalize(vec3(.47,.65,.54)))),7.);
     float vein=fbm(point3.xz*3.6+point3.y*2.1);
     float flake=bell(vein-.54,.023)*smoothstep(.44,.79,h);
     return ash*(1.31+3.*sat(n.y))+hot*(.43*under+.15*rim+.53*flake)*phase;
    }
    float lift(){
     return smoothstep(1.519,1.81,p)*(1.-smoothstep(3.46,4.54,p));
    }
    vec3 fling(float a){
     float j=step(158.5,id);
     float start=blastRadius*(.088+.33*seed.x);
     float end=(.63+.52*seed.z)*blastRadius;
     float angle=id*2.399963+.19*a+j*2.38;
     vec2 offset=polar(angle)*mix(start,end,1.-exp(-a*2.83));
     float h=a*(4.07+seed.y*11.62+j*1.28)-11.28*a*a;
     return vec3(offset.x,h,offset.y);
    }
  `;
  // The storm casts a soft moving shadow over the warning circle.
  const shadow = fx.disk(`
    pos*=cloudRadius*1.54;
    pos.y=.014;
  `, `
    float shade=1.-smoothstep(.19,1.,r);
    col=ash*vec3(.28,.31,.48);
    opacity=shade*pulse(.0,.71,3.22,4.79)*(.72+.22*powerCut()-.32*heat());
  `, 1, "glass", sky);
  shadow.renderOrder = 1;

  const cloud = sky + `
    float spread(){
      return .68+.32*smoothstep(0.,1.36,p)+.064*heat()-.17*smoothstep(3.34,4.84,p);
    }
    float cloudLight(){
      float rumble=sq(sq(.5+.5*sin(17.*p+sin(8.3*p)*2.)));
      return (.096+.48*charge()+.94*heat()+.19*rumble)*(1.-.96*powerCut());
    }
    float shelf(float r){
      return 1.42*r-.94*bell(r-.25,.18)-.56*pressure();
    }
  `;
  // A warped, continuous underside carries the light between the banks of cloud.
  fx.strip(1, 96, `
    vec2 d=uv*2.-1.;
    float r=length(d);
    float b=fbm(spin(p*.23+r*2.1)*d*4.+p*.17);
    vec2 q=d*cloudRadius*spread();
    pos=eye()+vec3(q.x,shelf(r)+1.6*(b-.5),q.y);
  `, `
    vec2 q=st*2.-1.;
    float r=length(q);
    if(r>1.)discard;
    vec2 z=spin(-p*.35+2.24*r)*q;
    float n=fbm(z*5.4+p*.24);
    float k=fbm(z*13.6+n*3.71-p*.33);
    float f=fbm(z*36.+k*3.1+n*2.);
    float c=.49*n+.36*k+.15*f;
    float radial=r+.37*(c-.5);
    float pocket=bell(radial-.18,.21);
    float web=bell(k+n*.32-.722,.029)*f;
    float light=cloudLight();
    col=mix(ash,vec3(.059,.035,.117),sq(c));
    col+=current()*light*(pocket*(.14+sq(k)*1.98)+.52*web+.16*f*bell(radial-.54,.25));
    col+=live()*light*bell(radial-.161,.049)*(.21+f);
    col+=plasma*light*web*pocket;
    opacity=storm()*(1.-smoothstep(.58,.95,radial));
  `, "glass", 74, cloud);

  // Broad, slowly turning banks above the eye, with smaller scud along the rim.
  fx.strip(86, 1, `
    float fringe=step(57.5,id);
    float a=id*2.399963+p*(.142+.087*seed.z+.13*fringe);
    float ring=.27+.61*sqrt(seed.x)+.16*fringe;
    vec2 dir=polar(a);
    float size=cloudRadius*(.161+.183*seed.y)*(1.-.46*fringe);
    float bank=.69*sin(a*3.+p*.68)+.59*sin(7.*a-p*.57);
    float h=1.21+bank+1.22*seed.z-1.26*ring*ring-1.28*fringe-.8*pressure();
    vec3 b=eye()+vec3(dir.x*ring*cloudRadius*spread(),h,dir.y*ring*cloudRadius*spread());
    vec2 q=(uv*2.-1.)*size*vec2(1.16,.526+.21*seed.z);
    q.y+=q.x*.16*sin(a*4.+p);
    pos=b+vec3(q,0.)*mat3(modelViewMatrix)/length(modelViewMatrix[0].xyz);
  `, `
    vec2 q=st*2.-1.;
    float r=length(q);
    if(r>1.)discard;
    vec2 drift=vec2(id*.47+p*.13,p*.22);
    float n=fbm(q*2.85+drift);
    float f=fbm(q*7.7+n*2.85+vec2(-p*.37,id));
    float mist=grain2(q*24.+f*2.+n*2.9+drift);
    float density=.52*n+.37*f+.11*mist;
    float d=r-.64-(density-.5)*.96;
    float lip=bell(d+.09,.196);
    float face=sat(.26-.92*q.y+.58*(f-.5));
    float lit=cloudLight()*(.083+1.04*sq(1.-seed.x))*(.64+.36*sin(id+5.1*p));
    float ridge=lip*sq(.28+f)+.32*bell(d+.26,.16)*mist;
    vec3 cold=vec3(.098,.097,.198);
    col=ash+vec3(.022,.014,.051)*sq(.24+n)*(.61+.56*mist);
    col+=cold*ridge*sat(.38+.87*q.y)*(.44+seed.z);
    col+=(current()+vec3(.04,.0,.12))*lit*face*(.19*face+ridge*(.64+.89*face));
    opacity=storm()*(1.-smoothstep(-.26,.112,d))*(1.-smoothstep(.75,1.,r));
  `, "glass", 1, cloud);
  // Sheet lightning runs out along the underside in staggered, broken paths.
  fx.strip(27, 78, `
    float u=uv.x;
    float epoch=floor(p*3.9+seed.z);
    float a=id*2.39996+.22*p+.53*u;
    vec2 dir=polar(a);
    float r=.028+u*(.27+.65*seed.x);
    float jitter=grain2(vec2(id+epoch,u*22.))-.5;
    float zig=grain2(vec2(u*49.,epoch-id))-.5;
    vec2 b=dir*r*cloudRadius*spread()+vec2(-dir.y,dir.x)*(jitter*1.68+zig*.74)*sqrt(u);
    float y=shelf(r)-.46+u*(.95*sin(a*5.+p)+.37)+(.6*jitter+.38*zig)*sqrt(u);
    pos=eye()+vec3(b.x,y,b.y);
    pos+=ribbon(vec3(dir.x,.11,dir.y),(.145+.26*seed.y)*(1.-.6*u));
  `, `
    float amp=sin(3.14159*fract(p*3.9+seed.z));
    float arc=bell(st.y-.5,.129);
    col=current()*(arc+bell(st.y-.5,.28)*.58)+plasma*arc*.88;
    opacity=pulse(.17,.72,3.05,4.27)*amp*cloudLight()*(1.-st.x)*smoothstep(.0,.16,st.x);
  `, "glow", 1, cloud);
  fx.flare(`
    pos=eye()-vec3(0.,.91,0.);
    radius=vec2(7.8,3.82)*spread()/length(modelViewMatrix[0].xyz);
  `, `
    col=current()*(.42*bell(r,.55)+glint(q)*.37)+plasma*.72*glint(q)*heat();
    opacity=storm()*cloudLight();
  `, 1, cloud);
  // Broken rain curtains fade out at different heights, leaving the central channel clear.
  const curtains = fx.strip(2, 144, `
    float u=uv.y;
    float a=uv.x*tau+.29*p+id*3.1+.25*u;
    vec2 dir=polar(a);
    float n=fbm(dir*3.7+p*.23+id);
    float r=(.47+.27*id-.054*u)*cloudRadius*spread();
    vec3 radial=mat3(modelViewMatrix)*vec3(dir.x,0.,dir.y);
    facing=abs(radial.z)/length(radial);
    float h=1.26-u*cloudHeight*(.51+.33*n);
    pos=eye()+vec3(r*dir.x,h,r*dir.y);
  `, `
    float u=st.y;
    vec2 dir=polar(st.x*tau+.026*sin(u*6.));
    float n=fbm(dir*5.3+id+vec2(p*.4,u));
    float rain=grain2(dir*76.+u*2.-p*1.16);
    float gap=smoothstep(.34,.81,n+.17*(rain-.5));
    float wisps=gap*(1.-smoothstep(.19,.76+.21*rain,u))*smoothstep(.0,.33,u);
    col=vec3(.051,.037,.104)+current()*(.056+.128*rain)*cloudLight()*(1.-u);
    opacity=.36*storm()*wisps*smoothstep(.06,.65,facing);
  `, "glass", 6, cloud + "varying float facing;");
  curtains.renderOrder = 1;
  const upLeaders = fx.strip(12, 36, `
    float u=uv.x;
     float a=id*2.39996;
     float spread=(.3+1.14*leader())*u;
     float jitter=grain2(vec2(14.*u,id+floor(p*2.42+seed.z)))-.5;
     vec2 d=polar(a+u*.31)*(spread+.58*jitter*u);
     float h=eye().y*u*(.08+.26*leader())*(.57+.43*seed.y);
     pos=vec3(d.x,h,d.y)+vec3((uv.y-.5)*.12*(1.-u),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float t0=fract(p*2.42+seed.z);
     col=live()+plasma*.41*bell(st.y-.5,.22);
     opacity=pulse(.58,1.15,1.32,1.45)*sin(t0*3.14159)*sin(st.y*3.14159);
  `, "glow", 1, sky);
  const scar = fx.strip(3, 160, `
    float u=uv.x;
     float j=id;
     float body=afterglow(j)*smoothstep(-.04,.024,ageOf(j));
     pos=spine(u,j);
     pos+=vec3((uv.y*2.-1.)*channel(u,j)*body*.699*smoothstep(.0,.043,u),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    if(st.x<.023)discard;
     float w=abs(st.y*2.-1.);
     float n=fbm(vec2(st.x*16.+id,st.y*3.-p*4.));
     col=vec3(.001,.0001,.001)+current()*(.08*pow(n,4.)+.44*pow(w,9.));
     col+=plasma*bell(ageOf(id)-.012,.031)*.36;
  `, "solid", 1, path);
  const trunk = fx.strip(3, 160, `
    float u=uv.x;
     pos=spine(u,id);
     pos+=vec3((uv.y*2.-1.)*channel(u,id)*4.26,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float j=floor(id+.5),a=ageOf(j),u=st.x;
     float v=st.y*2.-1.;
     float advance=stepDown(j);
     float pixel=fwidth(v);
     if(u>advance)discard;
     float burst0=burst(a,.163)+.47*bell(a-.184,.048);
     float tail=afterglow(j);
     float k=grain2(vec2(u*89.,floor(p*15.)));
     float core=tail*smoothstep(-.04,.024,a)*.17;
     float x=abs(v);
     float d=x-core;
     float filament=.043*sin(u*15.+p*38.)+.028*(grain2(vec2(43.*u,j+p*4.))-.5);

     float w=max(.012+.009*burst0+.006*k,min(.051,.48*pixel));
     float razor=bell(d,w);
     float fil=bell(d-.088-.075*k,.011);
     float edge=bell(d,.046+.026*burst0);
     float halo=bell(d,.359);
     float mask=smoothstep(-.006,.029,d);
     vec3 c=current();
     col=c*(.099*halo+1.52*edge)*mask+live()*fil*tail;
     float leading=smoothstep(-.041,.041,v*cos(u*19.));
     col+=plasma*(razor*(.36+leading+.71*burst0)+.053*edge*mask)+live()*.69*bell(d-.027,.041);
     col+=live()*bell(v-filament,.008)*(.034+.21*k)*tail;
     float precursor=(j<.5?.26*leader():.38)*step(a,-.001)*(1.-powerCut());
     if(a<-.04)col*=.39;
     float tip=smoothstep(.0,.068,advance-u+.068*smoothstep(.93,1.,advance));
     opacity=tip*smoothstep(.0,.063,u)*max(tail,precursor)*(.73+.39*k)*(.66+.74*burst0);
  `, "glow", 1, path);
  const branches = fx.strip(72, 48, `
    float i=floor(id/3.);
      float sub=mod(id,3.);
      float j=strokeId();
      float u=uv.x;
      vec2 dir=polar(arcHeading(i,j));
      pos=splitArc(i,u,j,dir);
      if(sub>.5){
       float root=floor(48.*(.21+.47*seed.z))/48.;
       pos=splitArc(i,root,j,dir);
       dir=polar(id+j*.69);
       pos.xz+=dir*u*(1.13+seed.y+.52*grain2(vec2(u*14.,seed.x)));
       pos.y=max(.02,pos.y-u*(.83+seed.x)+.49*(grain2(vec2(u*18.,id))-.5)*sqrt(u));
      }
      float w=(sub>.5?.17:.32)*(.71+.61*seed.z)*(1.-.59*u)*step(i+.5,forks);
      pos+=ribbon(vec3(dir.x,-1.,dir.y),w);
  `, `
    float u=st.x,w=st.y*2.-1.;
      float i=floor((id+.5)/3.);
      float base=.051+.61*fract(i*.5819+.024);
      float a=age();
      float on=smoothstep(-.044,.034,a-u*.062);
      float life=on*(1.-smoothstep(.155,.36+.208*seed.x,a));
      float pre=pulse(.72,1.27,1.34,1.435)*smoothstep(base,base+.041,.57*leader())*(1.-smoothstep(.28,.74,u));
      col=mix(current(),vec3(.49,.23,2.63),.68*sq(seed.y))*.84+plasma*bell(w,.29)+live()*bell(w,.51)*.36;
      opacity=(life+.163*pre)*(.31+.45*seed.x)*bell(w,.58)*(1.-smoothstep(.65,1.,u));
  `, "glow", 1, path + `
     float arcHeading(float i,float j){
      return 3.14159*mod(i,2.)+1.46*hash(vec2(i,79.))-.54+.24*j;
     }
     vec3 splitArc(float i,float v,float j,vec2 dir){
      float u=floor((.051+.61*fract(i*.5819+.024))*160.)/160.;
      vec3 b=spine(u,j);
      float reach=(2.31+4.86*hash(vec2(i,13.)))*min(1.2,bend);
      float epoch=floor(max(0.,ageOf(j))*8.);
      float n=kink(v*12.,i+epoch);
      float f=kink(v*24.,i+42.);
      vec2 d=dir*reach*v;
      d+=vec2(-dir.y,dir.x)*(.67*sin(v*8.+i)*v+(1.46*n+.63*f)*sqrt(v));
      d+=dir*(.91*f+.85*n)*sin(v*3.14159);
      b.xz+=d;
      b.y-=min(b.y-.019,reach*(.63+.98*hash(vec2(i,48.))))*v;
      b.y+=.98*(n+f*.58)*sin(3.14159*v);
      b.y=max(.02,b.y);
      return b;
     }
  `);
  const echoBolts = fx.strip(9, 92, `
    float u=uv.x;
     float a=2.39996*id;
     vec3 hit=target(id);
     vec3 from=eye()+vec3(hit.x*1.13,-.019,hit.z*1.13);
     float j=floor(max(0.,p-chainTime(id))*13.);
     float noise=fbm(vec2(u*16.,id+31.+j))-.5;
     float fine=grain2(vec2(u*55.,id+j))-.5;
     float bend0=(4.12*noise+.67*fine+1.23*sin(u*8.+id))*sin(3.14159*u);
     pos=mix(from,hit,u);
     pos.xz+=polar(a)*bend0+polar(a+1.57)*(.73*fine+1.23*noise)*sin(3.14159*u);
     pos.y+=fine*.22*sin(u*3.14159);
     pos+=vec3((uv.y-.5)*(.61+.46*seed.x)*step(id+.5,echoes),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float a=p-chainTime(id);
     float w=st.y*2.-1.;
     col=plasma*1.56*bell(w,.063)+gold*bell(w,.139)+current()*(1.46*bell(w,.22)+.18*bell(w,.66));
     opacity=smoothstep(.0,.067,st.x)*smoothstep(-.073,.0,a)*step(st.x,smoothstep(-.074,.0,a))*(1.-smoothstep(.068,.323,a));
  `, "glow", 1, sky);
  const echoRipples = fx.disk(`
    float a=p-chainTime(id);
      pos*=step(id+.5,echoes)*(.34+.94*smoothstep(.0,.26,a));
      pos+=target(id);pos.y=.14;
  `, `
    float a=p-chainTime(id);
      col=gold*(.53*bell(r-.72,.064)+.26*bell(r,.6))+plasma*bell(r,.23);
      opacity=smoothstep(-.23,-.09,a)*(1.-smoothstep(.026,.35,a));
  `, 9, "glow", sky);
  const echoGlares = fx.flare(`
    float a=p-chainTime(id);
      pos=target(id)+vec3(0.,.18,0.);
      radius=vec2(2.16,1.44)*step(id+.5,echoes)*burst(a,.32);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=current()*bell(r,.51)+plasma*glint(q)*3.;
  `, 9, sky);
  fx.disk(`
    pos*=blastRadius*1.32;
     pos.y=.034;
  `, `
    float n=fbm(q*6.);
     float k=fbm(q*31.+n*1.4);
     float rough=n*.62+.38*k;
     float ramp=pulse(.0,.84,1.29,1.52);

     float d=r-.067*(rough-.57);
     float a=angle+.126*rough+.047*k;
     float f=abs(sin(a*11.+sin(a*4.)*.92+rough*1.42));
     float branches=abs(sin(a*21.+k*3.1+n*2.));
     float split=bell(f,.096)+.26*bell(f,.31)+.41*bell(branches,.17)*bell(f,.56);
     float scar=split*(.36+.81*rough)*smoothstep(.0,.14,r);
     float risk=bell(d-.71,.006)+.29*bell(d-.69,.047);
     float burn=smoothstep(1.505,1.598,p)*(1.-smoothstep(3.22,4.69,p));
     float shock=bell(r-age()*1.64,.21)*heat();
     float gather=bell(d-(.744-.654*smoothstep(.27,1.364,p)),.06);
     vec3 c=current();
     col=(c*(.087+scar)*bell(d,.46)+gather*(gold*.22+c*scar*1.46))*ramp+live()*risk*ramp*(.32+.31*sin(a*4.+p*4.));
     col+=burn*(c*(.083+1.65*scar+shock)*bell(d,.55)+gold*scar*bell(d,.37)*(.53+heat()));
     col+=plasma*bell(d,.18)*heat()*burn;
     opacity=(1.-powerCut()*.86)*(1.-smoothstep(.61,.96,r));
  `, 1, "glow", sky);
  fx.flare(`
    pos.y=.31;
     radius=vec2(6.81,2.19)*(.43*charge()+.86*heat()+.46*glare()+.26*pulse(1.53,1.71,3.13,4.26));

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    opacity=smoothstep(-.52,.19,point3.y);
     col=current()*.69*bell(r,.46)+gold*.91*bell(r,.23)+plasma*glint(q)*2.64;
  `, 1, sky);
  const splinters = fx.strip(48, 4, `
    float t0=p-1.516-.085*seed.y;
      float open=smoothstep(0.,.237,t0)*(1.-smoothstep(3.66,4.57,p));
      float jump=heat()+.44*burst(ageOf(2.)-.18,.74);
      float a=id*2.39996;
      float v=uv.y;
      float size=blastRadius*(.106+.22*sq(seed.z));
      float height=(.48+.96*seed.y+.52*jump)*size*open;
      float r=blastRadius*(.081+.24*seed.x)+(.17+.91*v)*size*open;
      vec2 side=polar(uv.x*tau+.73)*(.39+.41*seed.x)*size*(1.-.94*v)*open;
      vec2 b=spin(a)*vec2(r+side.x,side.y);
      pos=vec3(b.x,.029+v*height,b.y);
  `, `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
      float k=fract(st.x*4.);
      float hot=bell(k,.051)+bell(1.-k,.051);
      col=basalt(n,st.y,lift())*.65+live()*(hot*.62+.27*pow(st.y,4.))*lift()*(.48+heat())+vec3(.052,.022,.141)*sq(n.z);
  `, "solid", 1, rock);
  const rim = fx.layer(new T.DodecahedronGeometry(1,0), `
    float t0=p-1.54-.089*seed.z;
      float eject=smoothstep(.0,.237,t0);
      float a=tau*(id+.42*seed.y)/38.;
      float size=(.32+.77*seed.x)*(.72+.36*heat())*eject*(1.-smoothstep(3.64,4.59,p));
      vec3 b=position*vec3(1.16,.59+seed.z,.47+seed.y*.54)*size;
      b.xy=spin(.37+.52*seed.y+.31*heat())*b.xy;
      b.x+=blastRadius*(.328+.174*seed.z+.079*heat())*eject;
      b.xz=spin(a)*b.xz;
      pos=b+vec3(0.,.059,0.);
  `, `
    if(point3.y<.01)discard;
      vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
      float h=point3.y;
      col=basalt(n,h,lift())+current()*.42*bell(h,.127)*lift();
  `, "solid", 38, rock);
  const flyingRock = fx.layer(new T.DodecahedronGeometry(1,0), `
    float a=p-(id<158.5?1.52:2.826)-.152*seed.z;
      vec3 b=fling(max(0.,a));
      vec3 v=position*vec3(1.,.78+seed.z,.75);
      v.xy=spin(a*6.+id)*v.xy;
      v.yz=spin(id*.73+a*9.1)*v.yz;
      float size=(.034+.251*pow(seed.x,4.))*smoothstep(.0,.31,b.y);
      pos=b+v*size;
  `, `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
      col=basalt(n,1.,1.)+live()*(.024+.46*pow(sat(-n.y),4.));
  `, "solid", 318, rock);
  const trails = fx.strip(318, 6, `
    float a=p-(id<158.5?1.52:2.826)-.152*seed.z;
      float u=uv.x;
      vec3 b=fling(max(.0,a-(1.-u)*.139));
      pos=b+vec3((uv.y-.5)*(.039+.228*pow(seed.x,4.))*u,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    if(point3.y<.036)discard;
      col=current()*.92+gold*.39;
      opacity=bell(st.y-.5,.29)*st.x*.63;
  `, "glow", 1, rock);
  const fronts = fx.disk(`
    float t0=ageOf(id);
      float d=blastRadius*(id==1.?.87:1.254)*(1.-exp(-max(0.,t0)*5.64));
      pos*=d;
      pos.y=.083+id*.014;
  `, `
    float a=ageOf(id);
      float n=fbm(q*8.+.36*p);
      float d=r-.876+.081*(n-.5);
      float wake=smoothstep(.43,.85,r)*(1.-smoothstep(.84,.92,r));
      float ray=pow(.24+grain2(polar(angle)*42.+n),3.);
      col=current()*(.28*wake*ray+.86*bell(d,.044))+gold*bell(d,.023)+plasma*bell(d,.0074);
      opacity=smoothstep(.0,.048,a)*(1.-smoothstep(.224,.76,a))*(1.-smoothstep(.92,1.,r));
  `, 3, "glow", sky);
  const waveLip = fx.strip(3, 132, `
    float a=uv.x*tau,v=uv.y;
      float t0=max(0.,ageOf(id));
      vec2 d=polar(a);
      float n=fbm(d*8.+t0*2.);
      float r=blastRadius*(id==1.?.87:1.254)*(1.-exp(-t0*5.64))*.834;
      float h=(.62+1.6*sq(n+.16)+.93*pow(.5+.5*sin(a*9.),6.));
      vec2 b=d*(r+v*.83+n*.39);
      pos=vec3(b.x,.024+h*v,b.y);
  `, `
    vec2 d=polar(tau*st.x);
      float n=fbm(d*18.+st.y*2.-p*3.);
      float k=fbm(d*32.+n*4.+st.y*4.-p*.68);
      float t0=ageOf(id);
      col=mix(current(),gold,.55*n)*(.34+.92*k);
      col+=plasma*.57*bell(st.y,.086);
      opacity=sq(1.-st.y)*smoothstep(.14,.78,n+k*.26)*smoothstep(.02,.133,t0)*(1.-smoothstep(.26,.67,t0));
  `, "glow", 5, sky);
  // A shallow wind picks up loose dust and pulls it toward the mark.
  // Leave a short still interval before the outward shock takes over.
  const inflow = fx.strip(42, 1, `
    float pull=smoothstep(.0,1.,leader()+.15*seed.y);
    float a=id*2.39996+.23*p+.51*pull;
    float r=blastRadius*(.97+.37*seed.z-.66*pull);
    vec2 d=polar(a)*r;
    float s=1.46+1.38*seed.y;
    vec2 q=uv*2.-1.;
    vec3 base=vec3(d.x,.26+.58*seed.x*pull,d.y);
    pos=base+vec3(q*vec2(1.73,.47+.26*pull)*s,0.)*mat3(modelViewMatrix)/length(modelViewMatrix[0].xyz);
  `, `
    if(point3.y<.01)discard;
    vec2 q=st*2.-1.;
    float n=fbm(q*vec2(3.,1.28)+vec2(id+p,p*.65));
    float f=grain2(q*vec2(11.,6.)+2.8*n+id);
    float d=length(q)+.73*(.5-n)+.33*(.5-f);
    col=vec3(.077,.068,.132)*(.34+.66*f)+current()*.22*charge()*sq(n);
    opacity=pulse(.17,.98,1.15,1.43)*.41*(1.-smoothstep(.04,.98,d))*smoothstep(.02,.41,point3.y);
  `, "glass", 1, sky);
  const dustFront = fx.strip(90, 1, `
    float j=mod(id,3.);
      float t0=ageOf(j)-.064*seed.z;
      float a=id*2.39996;
      float reach=blastRadius*(.51+.44*seed.x)*(1.-exp(-max(.0,t0)*4.7));
      vec2 b=polar(a)*reach;
      float size=(.78+1.047*seed.y)*(1.-exp(-max(.0,t0)*7.1));
      vec3 origin=vec3(b.x,.22+t0*(.72+seed.y),b.y);
      pos=origin+vec3((uv*2.-1.)*vec2(1.48,1.04)*size,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    if(point3.y<.021)discard;
      float a=ageOf(floor(mod(id+.01,3.)));
      vec2 q=st*2.-1.;
      float n=fbm(q*2.14+vec2(id,-a*1.42));
      float f=fbm(q*6.72+2.*n+vec2(a,id));
      float d=length(q)+.51*(.5-n)+.45*(.52-f);
      float rim=bell(d-.673,.116);
      vec3 shadow=ash+vec3(.057,.038,.069)*sq(n);
      col=shadow+current()*(.18*rim+.31*bell(q.y+.36,.29))*(.57+heat());
      opacity=(1.-smoothstep(.34,.9,d))*smoothstep(.0,.29,a)*(1.-smoothstep(.34,1.25,a))*.83;
  `, "glass", 1, sky);
  const streaks = fx.strip(567, 9, `
    float j=mod(id,3.);
      float a=ageOf(j)-.109*seed.z;
      float speed=.084+.083*seed.y;
      float t0=max(0.,a-speed*(1.-uv.x));
      float angle=id*2.39996+.17*t0;
      float d=(.64+.72*seed.x)*blastRadius*(1.-exp(-t0*5.1));
      float v=(6.4+25.7*seed.y)*(.96-.54*seed.x);
      float h=max(.0,v*t0-28.9*t0*t0);
      vec2 b=polar(angle)*d;
      pos=vec3(b.x,.064+h,b.y)+vec3((uv.y-.5)*(.038+.069*seed.x)*uv.x,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float j=floor(mod(id+.01,3.));
      float a=ageOf(j)-.109*seed.z;
      if(point3.y<.079)discard;
      col=mix(current(),gold,.23+.71*seed.z)+plasma*pow(st.x,5.)*1.83;
      opacity=st.x*smoothstep(.0,.053,a)*(1.-smoothstep(.19,.57+.28*seed.y,a))*(.44+.53*seed.x);
  `, "glow", 1, sky);
  const eruption = fx.strip(102, 14, `
    float j=mod(id,3.);
      float a=max(.0,ageOf(j)-.059*seed.z);
      float u=uv.x,v=uv.y;
      float g=smoothstep(.0,.087+.139*seed.x,a);
      float f=(1.-smoothstep(.191,.53+.16*seed.z,a));
      float angle=id*2.39996+.41*u+.17*p;
      float s=sin(3.14159*u);
      float r=blastRadius*(.06+.35*a+g*u*(.24+.57*seed.x));
      float h=(.52+pow(seed.y,1.5)*6.41)*u*g*f*(1.29-.36*u);
      vec2 b=polar(angle)*r+polar(angle+1.57)*(v-.5)*(1.-.82*u)*(.41+1.08*seed.z)*g*f;
      pos=vec3(b.x,.043+max(0.,h+.48*s*(v-.5)*f*g),b.y);
  `, `
    float j=floor(mod(id+.01,3.));
      float a=ageOf(j)-.059*seed.z;
      float u=st.x;
      float n=fbm(vec2(u*3.-a*4.72+id,st.y*3.3));
      float edge=bell(st.y-.34+.21*(n-.5),.098);
      float life=smoothstep(.0,.093,a)*(1.-smoothstep(.13,.55,a));
      col=current()*(.31+1.24*sq(n))+gold*(edge+.16)+plasma*.77*pow(edge,3.);
      opacity=life*(1.-u)*sin(st.y*3.14159)*smoothstep(.24,.71,n+edge*.54);
  `, "glow", 4, sky);
  const shrapnel = fx.layer(new T.OctahedronGeometry(1,0), `
    float j=step(32.5,id);
      float a=ageOf(j*2.);
      float rise=smoothstep(-1.29,-.09,a);
      float flingTime=max(0.,a-.044*seed.y);
      float f=smoothstep(.0,.39,flingTime);
      float amp=rise*(1.-smoothstep(.29,.97,flingTime));
      float angle=id*2.39996+a*.41+rise*.39;
      float r=blastRadius*((.63-.39*rise)+.43*seed.z+.53*f);
      float y=rise*(.22+seed.y*1.56+.72*rise)+flingTime*(4.15+seed.x*8.47)-flingTime*flingTime*15.64;
      vec3 b=position*vec3(.37,1.09,.54)*(.17+.37*sq(seed.y))*(.65+f)*amp;
      b.xy=spin(.32+id+flingTime*5.1)*b.xy;
      b.xz=spin(angle)*b.xz;
      vec2 d=polar(angle)*r;
      pos=vec3(d.x,y,d.y)+b;
  `, `
    if(point3.y<.023)discard;
      vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
      col=ash*.46+current()*(.028+.24*heat())*pow(sat(-n.y+.41*n.x),3.)+vec3(.08,.044,.185)*sq(n.x);
  `, "solid", 66, sky);
  const crawlers = fx.strip(48, 62, `
    float j=mod(id,3.);
      float t0=max(.0,ageOf(j));
      float u=uv.x;
      float a=id*2.39996+.28*u;
      float noise=grain2(vec2(u*23.,id+floor(t0*8.)))-.5;
      float e=grain2(vec2(u*7.,id))-.5;
      float reach=(.61+.53*seed.x)*blastRadius*(1.-exp(-t0*7.6));
      vec2 b=polar(a)*u*reach+polar(a+1.57)*(noise*.98+e*1.37)*sqrt(u);
      pos=vec3(b.x,.087+.27*abs(noise)+.33*e*u,b.y);
      pos.y+=.24*seed.y*abs(sin(3.14159*u))+(uv.y-.5)*.135;
  `, `
    float j=floor(mod(id+.005,3.));
      float t0=ageOf(j);
      col=live()*1.54+plasma*bell(st.y-.5,.131);
      opacity=sin(st.y*3.14159)*smoothstep(.018,.127,t0)*(1.-smoothstep(.21,.63,t0))*(1.-smoothstep(.81,1.,st.x));
  `, "glow", 1, sky);
  fx.strip(248, 5, `
    float u=uv.x;
      float life=fract(seed.x+p*(.82+seed.y));
      float h=max(.0,life-u*(.026+.054*seed.y));
      float a=id*2.39996+p*.27+.33*h;
      float r=cloudRadius*(.24+seed.z*.65)*(1.-.32*h);
      vec2 b=polar(a)*r;
      pos=vec3(b.x,(1.-h)*eye().y,b.y)+vec3((uv.y-.5)*(.012+.019*seed.z)*(.15+.85*(1.-u)),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float life=fract(seed.x+p*(.82+seed.y));
      col=mix(current(),vec3(.66,.34,1.16),seed.y);
      opacity=pulse(.0,.61,3.28,4.12)*(.043+.14*charge()+.075*heat())*(1.-powerCut())*sin(life*3.14159)*sin(st.x*3.14159);
  `, "glow", 1, sky);
  fx.flare(`
    float life=fract(seed.z+p*(.27+.46*seed.y));
      float a=id*2.39996-.36*p+life*.42;
      float d=blastRadius*(.21+seed.x*.83)*(.66+.47*life);
      vec2 b=polar(a)*d;
      pos=vec3(b.x,.16+(1.55+4.93*seed.y)*life,b.y);
      radius=vec2(.027+.116*seed.y)*sin(3.14159*life)*pulse(.24,1.38,3.68,4.799);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=mix(current(),gold,seed.z)*(.43+heat())*(glint(q)+.69*bell(r,.31));
     opacity=1.-powerCut();
  `, 554, sky);
  const fan = fx.strip(7, 88, `
    float i=id;
     float u=uv.x;
     float root=floor((.2+.22*seed.x)*160.)/160.;
     vec3 from=spine(root,2.);
     vec3 hit=target(i);
     float t0=ageOf(2.)-.021*seed.z;
     float a=i*2.39996+1.47;
     float flicker=floor(max(0.,t0)*14.);
     float n=grain2(vec2(u*15.,flicker+id))-.5;
     float jag=grain2(vec2(u*53.,id))-.5;
     float reach=sin(u*3.14159);
     float offset=(1.12+.65*sin(8.*u+i)+1.21*n+.58*jag)*reach;
     pos=mix(from,hit,u);
     pos.xz+=polar(a)*offset+polar(a+1.57)*(1.66*n+.39*jag)*reach;
     pos.y+=reach*n*.79;
     pos+=vec3((uv.y-.5)*(.76-.39*u)*step(id+.5,echoes),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float a=ageOf(2.)-.021*seed.z;
     float w=st.y*2.-1.;
     col=plasma*bell(w,.084)*1.78+current()*(1.62*bell(w,.24)+.21*bell(w,.68));
     opacity=step(st.x,smoothstep(.044,.176,a))*smoothstep(.04,.15,a)*(1.-smoothstep(.202,.512,a));
  `, "glow", 1, path);
  const flashover = fx.flare(`
    float a=ageOf(2.)-.021*seed.z;
     pos=target(id)+vec3(0.,.084,0.);
     radius=vec2(2.68,1.26)*step(id+.5,echoes)*burst(a-.169,.34);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=plasma*glint(q)*2.67+current()*bell(r,.54);
  `, 7, sky);
  const backwash = fx.strip(3, 128, `
    float a=uv.x*tau;
     float t0=ageOf(id);
     float n=fbm(polar(a)*6.+2.1*t0)-.5;
     float d=cloudRadius*(.08+.76*smoothstep(-.012,.49,t0))*(1.+.1*n);
     vec2 q=polar(a)*d;
     pos=eye()+vec3(q.x,-1.06+2.14*n+1.45*(uv.y-.5),q.y);
  `, `
    float a=ageOf(id);
     float n=fbm(polar(st.x*tau)*9.+a*3.);
     float w=st.y-.41+.42*(n-.5);
     col=current()*(.31+.93*bell(w,.153))+plasma*.39*bell(w,.037);
     opacity=sin(st.y*3.14159)*smoothstep(.35,.78,n)*smoothstep(.017,.099,a)*(1.-smoothstep(.14,.412,a));
  `, "glow", 2, sky);
  const shockShards = fx.strip(74, 16, `
    float u=uv.x;
     float t0=p-2.847-.072*seed.z;
     float a=id*2.39996+.39*u;
     float spread=smoothstep(.0,.246,t0);
     float x=blastRadius*(.08+(.58+.54*seed.x)*u*spread);
     float y=(1.-smoothstep(.21,.69,t0))*spread*(.28+2.28*seed.y)*pow(u,1.34);
     vec2 b=polar(a)*x;
     pos=vec3(b.x,.067+y+(uv.y-.5)*(.63-.54*u)*spread,b.y);
  `, `
    float n=fbm(vec2(st.x*8.-p*4.,st.y*3.+id));
     float w=st.y-.44+.2*n;
     col=mix(current(),gold,seed.z)*bell(w,.24)+plasma*bell(w,.061);
     opacity=smoothstep(.18,.79,n)*(1.-st.x)*pulse(2.85,3.05,3.19,3.49);
  `, "glow", 2, sky);
  const demo = fx.finish();
  const step = demo.update;
  demo.update = (seconds: number) => {
    const time = seconds % demo.timeline.duration;
    shadow.visible = time > 0 && time < 4.79;
    curtains.visible = time > 0 && time < 4.73;
    upLeaders.visible = time > .57 && time < 1.46;
    scar.visible = time > 1.46 && time < 3.72;
    trunk.visible = time > .65 && time < 3.72;
    branches.visible = time > .72 && time < 3.54;
    echoBolts.visible = time > 1.65 && time < 3.18;
    echoRipples.visible = time > 1.5 && time < 3.18;
    echoGlares.visible = time > 1.69 && time < 3.18;
    splinters.visible = time > 1.51 && time < 4.57;
    rim.visible = time > 1.51 && time < 4.59;
    flyingRock.visible = time > 1.52 && time < 4.54;
    trails.visible = time > 1.52 && time < 4.71;
    fronts.visible = time > 1.52 && time < 3.61;
    waveLip.visible = time > 1.52 && time < 3.51;
    inflow.visible = time > .17 && time < 1.43;
    dustFront.visible = time > 1.52 && time < 4.1;
    streaks.visible = time > 1.52 && time < 3.84;
    eruption.visible = time > 1.52 && time < 3.49;
    shrapnel.visible = time > .21 && time < 3.85;
    crawlers.visible = time > 1.52 && time < 3.47;
    fan.visible = time > 2.85 && time < 3.4;
    flashover.visible = time > 2.97 && time < 3.39;
    backwash.visible = time > 1.52 && time < 3.33;
    shockShards.visible = time > 2.84 && time < 3.51;
    return step(seconds);
  };
  // Fit the cloud eye and the impact together. The outer wind and sparks
  // have a much wider depth range than the central lightning channel.
  const { framing, motion } = demo.layout;
  framing.translate(new T.Vector3(0, -.75, 0));
  motion.min.set(-35, -1.1, -35);
  motion.max.set(35, 32, 35);
  const effect = {
    ...demo,
    studioBounds: framing,
    set(values: Parameters<typeof demo.set>[0]) {
      demo.set(values);
      // Anchor the bottom of the frame. Give large clouds headroom while
      // keeping the original low, compact presets in view.
      const height = Number(values.cloudHeight);
      const radius = Number(values.cloudRadius);
      const headroom = Math.max(0, height - 17) + .46 * Math.max(0, radius - 18)
                     + .71 * Math.min(0, Math.max(height - 15, radius - 16));
      const top = framing.max.y + headroom;
      if (effect.studioBounds.max.y === top) return;
      const box = framing.clone();
      box.max.y = top;
      effect.layout = { ...demo.layout, framing: box };
      effect.studioBounds = box;
    },
  };
  return effect;
}
