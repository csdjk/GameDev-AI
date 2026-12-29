import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence({ scene: host.scene }, {
    duration: 2.65,
    glowPreservesAlpha: true,
    view: [0.39, 0.345, 1],
    frame: [12.6, 8.55, 12.6],
    extent: 3.8,
    fields: ["nucleus","tailSpan","radiusSky","altitude","splinters","wave"],
  });
  const meteor = `
    const float hit=.3127;
    vec3 prism(float x){
     vec3 c=.5+.5*cos(tau*(x-vec3(0.,.33333,.66667)));
     return .005+pow(c,vec3(2.65));
    }
    vec3 fall(float u){
     return vec3(-.83*u-.013*u*u,.36+u,.12*u);
    }
    float spreadAt(float age){return 1.-exp(-max(0.,age)*5.7);}
  `;
  const starShower = meteor + `
    vec3 arcAt(float a,float v,float tilt,float j){
     float d=radiusSky*v*(1.24-.24*v)*(1.23-.25*tilt+.22*j);
     vec2 xz=polar(a+.27*v*(j-.5))*d;
     return vec3(xz.x,.08+4.*v*(1.-v)*altitude*tilt*(.24+.26*j),xz.y);
    }
  `;
  const butterfly = meteor + `
    const vec3 gold=vec3(2.45,1.16,.29);
    float raised(){return smoothstep(.47,.99,p);}
    float centerY(){
     return .18+raised()*(2.87+.13*(altitude-5.55))+.43*smoothstep(1.13,1.84,p)+.083*sin(11.*p);
    }
    vec3 throne(vec3 b){
     b.yz=spin(-.24)*b.yz;
     b.xz=spin(-.38+.077*sin((p-1.11)*5.))*b.xz;
     return vec3(b.x,b.y+centerY(),b.z);
    }
    vec3 vane(float l, float side,float x,float t0){
     float t=clamp(t0,.0001,.9999);
     float arch=sin(3.1415926*t),u=t*t*(3.-2.*t);
     vec2 end;
     float thick;
     if(l<.5){end=vec2(4.29,3.34);thick=.49;}
     else if(l<1.5){end=vec2(4.23,2.15);thick=.61;}
     else if(l<2.5){end=vec2(3.97,1.08);thick=.49;}
     else if(l<3.5){end=vec2(3.46,.47);thick=.38;}
     else if(l<4.5){end=vec2(3.28,-.65);thick=.53;}
     else if(l<5.5){end=vec2(2.82,-1.82);thick=.73;}
     else {end=vec2(1.69,-2.54);thick=.39;}
     float top=step(l,3.);
     float phase=p-.014*l-.042*t;
     float unfurl=smoothstep(.54,.97,phase);
     float beat=.056+1.16*bell(phase-1.37,.126)+.48*bell(phase-1.83,.14);
     float fold=mix(1.49,beat,unfurl)+.097*t*sin(phase*11.+t*3.);
     float spread=smoothstep(.455,.87,phase);
     vec2 n=normalize(vec2(-end.y,end.x));
     float bend=mix(-.05+.106*(l-4.),.43-.092*l,top)*arch;
     float width=thick*pow(arch,.67)*(.45+.99*t);
     vec2 v=end*t+n*(x*width+bend);
     v.y+=.25*arch*(1.-abs(x))*(top-.45);
     v.x*=.73+.27*radiusSky/4.15;
     float camber=arch*(.35-.29*x*x)-.093*l*t;
     vec3 b=vec3(v.x*cos(fold)-camber*sin(fold),v.y,v.x*sin(fold)+camber*cos(fold));
     b.xy=spin(.18*(1.-unfurl)-.06*bell(phase-1.24,.18))*b.xy;
     b.x*=side;
     return throne(b*spread);
    }
    float gone(float l,float side,float u){
     return smoothstep(1.56,2.19,p+.127*u-.018*l+.03*side);
    }
    float hueOf(float l){return .94-.108*l;}
  `;
  const etchedWings = butterfly + `
    #ifndef IS_VERTEX
    float etchLine(float d,float w){
     return 1.-smoothstep(w,w+max(.0001,fwidth(d)*.82),abs(d));
    }
    #endif
  `;

  fx.strip(7, 4, `
    float age=p-hit;
     float lead=max(0.,-age)*(23.+age*21.);
     float on=pulse(0.,.045,hit,hit+.05);

     float v=uv.y,x=uv.x*2.-1.,u=lead+v*max(.0,tailSpan-39.*max(0.,age));
     float a=id*tau/7.+.74*u-p*5.;
     vec2 b=polar(a)*nucleus*(.14+1.99*sqrt(v));
     pos=fall(u)+vec3(b.x,b.x*.85,b.y)+vec3(.74,.67,0.)*x*nucleus*(.7-.4*v);
  `, `
    float v=st.y,x=st.x*2.-1.;
     float strand=bell(x,.23)+.3*bell(x,.52);
     col=prism(id/7.+.02)*strand*3.4+vec3(1.7,1.55,1.29)*bell(x,.069);
     opacity=pulse(0.,.05,hit+.01,hit+.185)*(1.-smoothstep(.35,1.,v));
  `, "glow", 48, meteor);
  fx.layer(new T.IcosahedronGeometry(1,1), `
    float age=p-hit;
     float lead=max(0.,-age)*(23.+age*21.);
     float on=pulse(0.,.045,hit,hit+.05);

     vec3 b=position;b.xz=spin(p*12.)*b.xz;b.xy=spin(p*9.)*b.xy;
     pos=fall(lead)+b*nucleus*on;
  `, `
    float rim=1.-sat(faceN.z);
     float seam=fbm(faceN.xy*4.+p*4.);
     col=prism(faceN.y*.42+p+seam*.33)*1.39+tint*1.25+vec3(2.8,2.,1.41)*(pow(rim,3.)+bell(seam-.5,.049));
  `, "glass", 1, meteor);
  fx.flare(`
    float age=p-hit;
     float lead=max(0.,-age)*(23.+age*21.);
     float on=pulse(0.,.045,hit,hit+.05);
    pos=fall(lead);radius=vec2(5.2,3.6)*nucleus*on;
    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=vec3(4.,3.3,2.77)*(glint(q)+bell(r,.202))+tint*.91*bell(r,.46);
  `, 1, meteor);
  fx.flare(`
    float age=p-hit;
     float lead=max(0.,-age)*(23.+age*21.);
     float on=pulse(0.,.045,hit,hit+.05);

     float v=fract(seed.y+p*1.86);
     float a=mod(id,7.)*tau/7.+v*tailSpan*.74-5.*p;
     vec2 b=polar(a)*nucleus*(.21+(1.64+seed.z*2.97)*sqrt(v));
     pos=fall(lead+v*max(.0,tailSpan-39.*max(0.,age)))+vec3(b.x,b.x*.82,b.y);
     radius=vec2(.032+.185*pow(seed.x,3.))*sin(v*tau*.5)*pulse(0.,.053,hit,.464)*step(id,splinters*2.);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=(prism(mod(floor(id+.5),7.)/7.)*2.72+vec3(1.14))*(glint(q)+bell(r,.12));
  `, 440, meteor);
  fx.strip(3, 72, `
    float age=p-hit;
     float lead=max(0.,-age)*(23.+age*21.);
     float on=pulse(0.,.045,hit,hit+.05);

     float v=fract(p*3.37+id/3.);
     float a=uv.x*tau;
     vec2 b=polar(a)*nucleus*(.76+v*2.41+.07*(uv.y-.5));
     pos=fall(lead+v*1.59)+vec3(.76*b.x,.64*b.x,b.y);
  `, `
    float v=fract(p*3.37+id/3.);
     col=mix(tint,prism(st.x+v*.32),.72)*3.2;
     opacity=sin(v*tau*.5)*pulse(.02,.14,hit,hit+.082)*(.46+.54*sq(cos(st.x*tau*4.-p*15.)));
  `, "glow", 1, meteor);
  fx.disk(`
    pos*=wave;pos.y=.029;
  `, `
    float age=p-hit,front=spreadAt(age);
     if(r>front)discard;
     float n=fbm(q*8.)-.5;
     vec2 z=polar(angle+.18*n)*r;
     float j=(atan(z.y,z.x)/tau+.5)*17.;
     float k=floor(j),path=(fract(j)-.5)*r;
     float len=.35+.59*hash(vec2(k,4.));
     float crackle=fbm(z*26.+n*.49)-.5;
     float d=abs(path-.127*n-.081*crackle-.04*sin(k*8.+r*13.));
     d=min(d,abs(path+.14*n+.088*crackle+.163*(r-.34)*sin(k))*1.66+.4*max(.25-r,0.));
     float body=(.15*bell(d,.028)+bell(d,.0046))*(1.-smoothstep(len*.59,len,r));
     vec3 c=prism(.03+angle/tau-.12*age);
     col=mix(c,tint,.38)*body*2.8+c*.138*bell(r,.59)+tint*.31*bell(r,.21);
     opacity=pulse(hit,hit+.14,.66,2.33)*.39*(1.-smoothstep(.55,.99,r));
  `, 1, "glow", meteor);
  fx.disk(`
    float age=p-hit-id*.124;pos*=wave*spreadAt(age)*(1.-id*.053);pos.y=.07+id*.053;
  `, `
    float age=p-hit-id*.124;
     float d=r-.922+.019*(fbm(q*11.-p)-.5);
     vec3 c=prism(angle/tau+.25*age+d*1.8+id*.11);
     float fine=bell(d,.006)+.44*bell(d+.042,.004);
     col=c*(.45*bell(d,.022)+.086*bell(d+.06,.08)+2.82*fine)+vec3(.62,.86,.98)*fine;
     opacity=smoothstep(.0,.069,age)*(1.-smoothstep(.24,1.45,age));
  `, 2, "glow", meteor);
  fx.disk(`
    pos*=wave;pos.y=.085;
  `, `
    float a=angle-.149*p;
     float k=mod(a+tau/14.,tau/7.)-tau/14.;
     vec2 v=polar(k)*r;
     float lobes=etchLine(length(v-vec2(.54,0.))-.311,.0014);
     float ray=etchLine(abs(v.y)-.197*abs(v.x-.827),.0018)*step(.26,r)*step(r,.826);
     float loop=etchLine(r-.793,.002)+.51*etchLine(r-.715,.0012);
     float stars=glint((v-vec2(.822,0.))*9.3);
     float ticks=etchLine(sin(a*84.)*.012,.0012)*step(.72,r)*step(r,.767);
     vec3 c=prism(.83+angle/tau+.14*p);
     col=gold*(.48*ray+.46*loop+.38*lobes+.43*ticks+2.*stars)
         +c*.38*bell(r-.78,.055);
     opacity=pulse(.54,.88,1.43,2.21);
  `, 1, "glow", etchedWings);
  fx.layer(new T.SphereGeometry(1,80,40,0,6.283185,0,1.570796), `
    float v=spreadAt(p-hit);
     pos*=vec3(1.,.77,1.)*wave*v*.71;pos.y+=.05;
  `, `
    float rim=1.-sat(abs(normalize(faceN).z));
     float a=atan(point3.z,point3.x)/tau;
     float band=pow(rim,6.);
     col=prism(a+.32*point3.y-.57*p)*(.21*rim+1.42*band)+tint*.41*pow(rim,16.);
     opacity=pulse(hit,.398,.49,.75);
  `, "glow", 1, meteor);
  fx.strip(1, 1, `
    vec2 d=(uv-.5)*2.;
     pos=throne(vec3(d*3.31*smoothstep(.53,.94,p),-1.04));
  `, `
    vec2 d=st*2.-1.;
     float r=length(d),a=atan(d.y,d.x)+.21*p;
     float h=mod(a+tau/24.,tau/12.)-tau/24.;
     vec2 z=polar(h)*r;
     float fil=etchLine(r-.937,.0014)+.56*etchLine(r-.898,.0012)+.46*etchLine(r-.715,.0009);
     float stars=etchLine(abs(z.y)+abs(z.x-.917)*.42-.027,.0018);
     float ticks=etchLine(sin(96.*a)*.009,.0011)*step(.858,r)*step(r,.892);
     float rose=etchLine(length(z-vec2(.47,0.))-.339,.0013);
     float shine=glint((z-vec2(.917,0.))*9.);
     col=gold*(.32*fil+.54*stars+.31*ticks+.18*rose+1.85*shine)
      +vec3(.17,.036,.51)*(.23*bell(r,.82)+.38*bell(r-.91,.045));
     opacity=(.11+.89*smoothstep(.51,.78,abs(d.y)))*pulse(.51,.93,1.38,1.9)*(1.-smoothstep(.94,.995,r));
  `, "glow", 1, etchedWings);
  fx.strip(14, 14, `
    float l=floor(id*.5+.08),side=mod(floor(id+.5),2.)*2.-1.;
     pos=vane(l,side,uv.x*2.-1.,uv.y);
  `, `
    float l=floor(id*.5+.08),side=mod(floor(id+.5),2.)*2.-1.;
     float x=st.x*2.-1.,s=st.y,edge=abs(x);
     vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
     float face=abs(dot(n,vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z)));
     float f=fbm(vec2(s*5.+l,x*1.8));
     float erosion=gone(l,side,s);
     float dis=fbm(vec2(s*19.+l*11.,x*3.4))-.08*sin(s*41.);
     if(erosion>0.&&erosion>dis)discard;
     float hue=hueOf(l)+.183*(1.-face)+.063*x+.057*f-.083*cos(9.*s+3.*p);
     float flare=bell(s-.42-.63*sin(p*4.7+.31*l)+x*.086,.08);
     vec3 glass=mix(prism(hue),vec3(.12,.017,.34),.21);
     float bar=step(0.,sin(s*19.+abs(x)*3.+l));
     vec2 jewel=vec2((s-.716)*8.4,(x+.02)*1.47);
     float eye=length(jewel);
     float cut=abs(jewel.x)*.77+abs(jewel.y);
     float edgeDark=smoothstep(.61,.85,edge);
     float cell=abs(x)-(.67-.19*sin(9.*s));
     float stem=etchLine(x+.1*sin(s*7.),.012);
     float ribs=etchLine(sin(s*16.-edge*1.46+l*.44),.017);
     float rim=etchLine(edge-.977,.024)+.67*etchLine(edge-.827,.008);
     float filigree=.68*etchLine(cell,.009)+.28*stem+.24*ribs;
     float inset=step(.5,mod(l,2.));
     float medallion=inset*(.98*etchLine(eye-.766,.023)+.51*etchLine(eye-.955,.012)+.94*etchLine(cut-.424,.019)+1.34*glint(jewel*1.54));
     float border=etchLine(abs(fract(s*18.)-.5)+abs(edge-.71)*4.-.18,.027)*step(.24,s)*step(s,.9);
     vec3 enamel=glass*(.24+.84*f*f+.35*bar+flare*.59+1.34*pow(1.-face,2.))
         +prism(hue-.11)*.46*bell(edge-.6,.21);
     enamel*=.26+.74*smoothstep(.04,.38,s);
     enamel*=1.-.82*edgeDark;
     enamel*=1.-.91*inset*(1.-smoothstep(.73,.968,eye));
     enamel+=prism(hue+.45)*inset*(1.-smoothstep(.21,.39,cut))*2.8;
     enamel+=glass*.65*bell(s-.46-.12*edge,.09);
     col=enamel+gold*(.92*rim+.43*filigree+medallion+.35*border)*(.53+.47*s)
          +vec3(1.,.79,.61)*flare*.32+gold*bell(dis-erosion,.04)*step(.05,erosion);
     opacity=pulse(.56,.89,1.78,2.18)*(.89+.1*f);
  `, "glass", 40, etchedWings);
  fx.strip(8, 2, `
    float side=mod(id,2.)*2.-1.,j=floor(id*.5),t0=uv.y;
     float l=j<2.?0.:6.;
     float k=mod(j,2.);
     float x=mix(1.18,1.73,k)*(j<2.?1.:-1.);
     pos=vane(l,side,x,t0);
     float sweep=t0*t0*smoothstep(.57,1.,p);
     vec3 offset=vec3(side*(.25+.45*k+.31*sin(5.*t0+p*5.)),(j<2.?1.:-1.)*(.27+.22*k),.03);
     offset.xz=spin(-.38)*offset.xz;
     pos+=offset*sweep;
     pos+=vec3((uv.x-.5)*(.018+.036*k),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=mix(gold,prism(.84-st.y*.62),.46)*1.89;
     opacity=pulse(.72,1.04,1.54,1.98)*sin(st.y*3.14159)*(.34+1.21*bell(fract(st.y-p*.96)-.52,.077));
  `, "glow", 56, butterfly);
  fx.layer(new T.OctahedronGeometry(1,0), `
    vec3 b=position*vec3(.215,.86,.24);
     b.xz=spin(3.*p)*b.xz;
     b.y-=.196;
     pos=throne((b*nucleus*1.94+vec3(0.,0.,.37))*pulse(.5,.85,1.69,2.05));
  `, `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
     col=.22*tint+prism(.56+.23*n.x)*(.38+1.1*abs(n.z))+gold*pow(abs(n.y),3.);
  `, "solid", 1, butterfly);
  fx.strip(2, 2, `
    float v=uv.y,side=2.*id-1.;
     float x=.145*v+.636*v*v+.078*sin(v*5.);
     pos=throne(vec3(side*x,.34+1.33*v-.47*pow(v,5.),.34));
     pos+=vec3((uv.x-.5)*(.02+.055*bell(v-.96,.034)),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=gold+vec3(.71);opacity=pulse(.63,.86,1.71,1.96);
  `, "glow", 32, butterfly);
  fx.flare(`
    pos=throne(vec3(0.,.19,.73));
     radius=vec2(1.69,2.23)*nucleus*pulse(.48,.92,1.66,2.04);
    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=gold*(glint(q)*3.2+bell(r,.134))+.59*tint*bell(r,.49);
     col+=vec3(.58,.72,2.4)*glint(spin(.785)*q);
  `, 1, butterfly);
  fx.flare(`
    float l=mod(floor(id*.5),7.),side=mod(id,2.)*2.-1.;
     float u=fract(p*.53-.09*l+.25*floor(id/14.));
     pos=vane(l,side,.84,u);
     float a=pulse(.74,1.14,1.64,1.98)*(1.-gone(l,side,u));
     radius=vec2(.31,.49)*a*pow(max(0.,sin(3.14159*u)),1.4)*(.64+.34*cos(p*15.+l));

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=gold*(glint(q)+bell(r,.12))+vec3(1.3)*glint(spin(.785)*q);
  `, 56, butterfly);
  fx.flare(`
    float l=mod(floor(id*.5),7.),side=mod(id,2.)*2.-1.;
     float u=.08+.92*seed.y;
     float start=1.77-.13*u+.018*l-.03*side+.205*seed.z;
     float e=max(0.,p-start);
     pos=vane(l,side,seed.x*2.-1.,u);
     pos+=vec3(side*(seed.z-.31)*3.,3.45*seed.x-6.6*e,seed.y*4.-2.)*e;
     float b=pulse(.72,1.04,2.12,2.62)*(.56+.44*cos(p*8.+id));
     radius=vec2(.066+.197*pow(seed.y,6.))*b*step(id,splinters*4.)*(.56+smoothstep(.0,.17,e));

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=(prism(hueOf(mod(floor(id*.5),7.)))*2.92+vec3(.92))*(glint(q)+bell(r,.12));
  `, 880, butterfly);
  fx.strip(220, 2, `
    float age=p-hit-.016-seed.z*.055;
     float u=sat(age/(.42+.43*seed.x));
     float a=id*2.39996+.46*seed.z;
     float tilt=.19+.81*seed.z;

     float v=max(0.,u-uv.y*(.24+.36*seed.y)*(1.-smoothstep(.48,1.,u)));
     pos=arcAt(a,v,tilt,seed.x);
     float width=(.028+.114*pow(seed.y,3.))*(1.-uv.y*.93)*step(id+.5,splinters)*step(.0,age)*(1.-smoothstep(.68,1.,u));
     pos+=vec3((uv.x-.5)*width,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float x=st.x*2.-1.,v=st.y;
     vec3 c=prism(seed.x+.052*v);
     col=c*(1.8*bell(x,.6)+.19)+vec3(.57,.54,.5)*bell(x,.18);
     opacity=pow(1.-v,1.19);
  `, "glow", 16, starShower);
  fx.flare(`
    float age=p-hit-.016-seed.z*.055;
     float u=sat(age/(.42+.43*seed.x));
     float a=id*2.39996+.46*seed.z;
     float tilt=.19+.81*seed.z;

     pos=arcAt(a,u,tilt,seed.x);
     radius=vec2(1.,1.26)*(.093+.26*pow(seed.y,4.))*step(id+.5,splinters)*step(.0,age)*(1.-smoothstep(.65,1.,u));
    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=(prism(seed.x)*3.+vec3(.91))*glint(q)+prism(seed.x)*(.64*bell(r,.49)+3.2*bell(r,.19));
  `, 220, starShower);
  fx.layer(new T.OctahedronGeometry(1,0), `
    float age=p-hit-.016-seed.z*.055;
     float u=sat(age/(.42+.43*seed.x));
     float a=id*2.39996+.46*seed.z;
     float tilt=.19+.81*seed.z;

     vec3 b=position*vec3(.088,.32,.097)*(.4+seed.y);
     b.xy=spin(id+u*(3.+seed.z*4.))*b.xy;b.xz=spin(-a+u*2.)*b.xz;
     pos=arcAt(a,u,tilt,seed.x)+b*step(id+.5,splinters)*step(.0,age)*(1.-smoothstep(.6,1.,u));
  `, `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
     vec3 c=prism(seed.x+n.y*.124);
     col=c*(.33+2.21*abs(n.x))+.021+vec3(2.)*pow(abs(n.z),9.);
  `, "solid", 52, starShower);
  fx.flare(`
    float a=p-hit;float v=spreadAt(a);
     pos.y=.21+v*(.73+max(0.,a)*.54);
     radius=nucleus*vec2(5.6,5.6)*pulse(hit,.39,.453,.611)*(.67+.6*bell(p-.42,.14));
    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    vec2 d=spin(.7854)*q;
     float pin=glint(q)*2.4+glint(d)*1.26;
     float halo=bell(r-.36,.0048)+bell(r-.393,.0028);
     pin+=halo*.41*pulse(.47,.72,1.23,1.56);
     col=vec3(3.5,2.93,1.92)*(pin+bell(r,.089))+tint*(.68*bell(r,.218)+.125*bell(r,.58));
  `, 1, meteor);
  fx.flare(`
    pos.y=.28;radius=vec2(5.8,.34)*pulse(hit,.355,.407,.71);
    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=vec3(3.6,2.73,1.96)*bell(q.y,.047)*bell(q.x,.52)+tint*1.36*bell(r,.462);
  `, 1, meteor);
  fx.flare(`
    float age=p-1.43-.29*seed.z;
     float v=sat(age/(.51+seed.x*.37));
     vec2 d=polar(id*2.39996)*radiusSky*sqrt(v)*(.28+seed.z*.94);
     pos=vec3(d.x,.083+(1.-v)*(2.1+1.12*altitude*seed.y),d.y);
     radius=vec2(.044+.114*seed.z)*sin(v*tau*.5)*(.61+.39*cos(13.*p+id))*step(id,splinters*4.);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=(prism(seed.z)*4.+vec3(.8))*(glint(q)+bell(r,.18));
  `, 880, meteor);
  const demo = fx.finish();
  const framing = new T.Box3().setFromCenterAndSize(
    new T.Vector3(0, 2.72, 0), new T.Vector3(12.6, 8.55, 12.6),
  );
  const motion = framing.clone().expandByScalar(3.8);
  const layout = { kind: "grounded" as const, motion, framing, supportY: 0 };
  return { ...demo, layout, studioBounds: framing };
}
