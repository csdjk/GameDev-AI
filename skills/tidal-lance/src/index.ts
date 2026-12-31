import { loadQuinn } from "../../../website/catalog/preview-model";
import { castDuration, castFloor, createCaster } from "./caster";
import {
  createReceiver,
  hitTime,
  contactHz,
  sprayDuration,
  radius,
} from "./receiver";
import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

// One pressure front for the stream, its free surface and the impact sheets.
// The tail travels after shutoff, so the detached water still reaches the hit.
const water = /* glsl */ `
 uniform vec3 palm;
 uniform vec3 contact;
 uniform float lean;
 const float hit=${hitTime};
 const vec3 white=vec3(.68,1.21,1.56);
 float front(){return sat(sq(max(p-.515,0.)/.285));}
 float tail(){return smoothstep(2.06,2.39,p);}
 float charge(){return pulse(.02,.475,.53,.805);}
 float kick(){return bell(p-.628,.08);}
 float surge(){return bell(p-1.58,.105);}
 float blow(){return smoothstep(hit,hit+.022,p)*bell(p-.836,.056);}
 float impact(){return blow()+.65*surge();}
 float splash(){return pulse(hit,.929,2.31,2.65);}
 float reach(){return pow(spray,.72)*splash()*(.64+.34*bell(p-.968,.116)+.26*surge());}
 vec3 source(){
   float live=pulse(.01,.37,2.1,2.83);
   return palm+vec3(.058+poolSize*(.19*live+.61*charge()),.034+.093*charge(),0.);
 }
 vec3 axis(float x){
   float mid=sin(3.14159*x);
   return mix(source(),contact,x)
     +vec3(0.,.073+.035*sin(8.*x-10.*p),.073*sin(6.*x-9.*p))*mid;
 }
 float radiusAt(float x){
   float head=1.-smoothstep(.78,.81,p);
   float leading=1.-head*(1.-sqrt(sat((front()-x)*9.)));
   float trailing=mix(1.,sqrt(sat((x-tail())*8.)),smoothstep(2.05,2.17,p));
   float pressure=bell(x-(p-.56)*4.2,.24)+.68*bell(x-(p-1.345)*4.2,.23);
   float throat=mix(.47,1.,smoothstep(0.,.28*poolSize,x));
   float squeeze=1.-.42*smoothstep(.86,1.,x);
   return jet*throat*leading*trailing*squeeze*(1.05-.24*x+.34*pressure+.09*sin(14.*x-21.*p)
     +.36*head*bell(front()-x-.085,.105)+.44*blow()*x);
 }
 #ifndef IS_VERTEX
 // Approximate sky and floor reflections with flow-aligned ripples.
 vec3 surface(vec3 n,vec3 v,float f,float strand,float depth){
   float facing=abs(dot(v,n));
   vec3 R=reflect(-v,n);
   float rim=sq(1.-facing);
   float sky=smoothstep(.08,.42,R.y+.34*(f-.5));
   float light=bell(R.y-.54+.24*R.x+.36*(f-.5),.053);
   float pool=bell(R.y+.68-.25*R.z,.19);
   vec3 deep=mix(vec3(.002,.009,.057),tint*vec3(.015,.082,.4),.35+f*.59);
   vec3 body=mix(deep,tint*(.75+strand*.38),sat(.055+sky*.36+pool*.67+f*.48-depth*.45));
   return body+white*(.29*rim+.61*light+.19*pool*strand+.13*strand)
     +tint*(rim*.55+strand*.32);
 }
 #endif
`;

export async function createDemo(host: Host) {
  const asset = await loadQuinn();
  const caster = createCaster(asset);
  const receiver = createReceiver();
  const fx = sequence(host, {
    duration: castDuration,
    frame: [6.14, 2.34, 1.32],
    view: [-0.17, 0.19, 1],
    floor: castFloor,
    extent: 3,
    fields: ["jet", "twists", "spray", "poolSize"],
  });

  const reservoir = fx.layer(
    new T.SphereGeometry(1, 88, 56),
    `
    vec3 d=position;
    float turn=tau*p/3.2;
    float wave=sin(d.y*8.+turn*4.+2.*d.z)*sin(d.z*7.-turn*3.+d.x*4.);
    float size=poolSize*(.1+.65*charge()+.18*pulse(.5,.72,2.04,2.53))+.43*jet*pulse(.54,.74,2.06,2.29);
    float squash=.23*charge()-.31*kick()-.24*pulse(.56,.781,2.,2.22)+.035*sin(turn*7.);
    pos*=vec3(1.-squash,1.+squash*.53,1.+squash*.53)*size;
    pos*=1.+.061*wave+.04*sin(d.x*10.-turn*6.+3.*d.y);
    pos.x+=.13*sq(max(d.x,0.))*pulse(.42,.6,2.04,2.4);
    pos+=source();
    `,
    `
    vec3 v=normalize(cameraPosition-point3);
    vec3 d=normalize(point3-source());
    float turn=tau*p/3.2;
    vec2 uvw=vec2(d.x+.31*d.z,d.y+.24*d.z);
    float f=fbm(uvw*3.+polar(turn)*1.7);
    float veins=fbm(uvw*vec2(4.,9.)+f*3.+polar(turn*2.)*2.);
    vec3 n=normalize(d+.32*(f-.5)*vec3(1.,2.,-1.)+.25*(veins-.5)*vec3(-1.,1.,1.));
    float rim=1.-abs(dot(n,v));
    float vein=bell(veins-.59,.042)*smoothstep(.28,.73,f);
    col=surface(n,v,f,vein,.94)+tint*(.18*sq(veins)+.13*charge())
        +white*(.37*pow(rim,4.)+.58*smoothstep(.67,.78,veins));
    opacity=(.44+.3*rim+.2*f)*pulse(.0,.28,2.11,2.48)*(1.-.65*pulse(.58,.81,2.,2.22));
    `,
    "glass",
    1,
    water,
  );
  reservoir.material.side = T.FrontSide;
  reservoir.material.uniforms.palm = { value: caster.palm };
  reservoir.material.uniforms.contact = { value: receiver.contact };
  reservoir.material.uniforms.lean = { value: 0 };
  reservoir.material.uniforms.origins = { value: receiver.origins };

  // One continuous, closed water surface. Both the wave field and the
  // suspended bubbles travel downstream in the same material coordinates.
  const stream = fx.strip(
    1,
    176,
    `
    float x=mix(tail(),front(),uv.x);
    float a=-tau*uv.y;
    float flow=x-p*1.64;
    vec2 d=polar(a);
    float ripple=grain2(d*3.4+vec2(flow*9.,flow*4.));
    float w=radiusAt(x)*(1.+.27*(ripple-.5)+.064*sin(flow*26.+cos(a*3.+p*6.)));
    float rebound=impact()*bell(1.-x-.1,.128);
    // Match the tilted cylindrical wall at the leading edge.
    const float wall=${radius};
    float seal=smoothstep(.88,1.,x);
    vec2 offset=d*mix(w*(1.+.21*rebound),min(.82*wall,w),seal);
    float depth=(wall-sqrt(wall*wall-min(sq(offset.y),sq(wall))))/cos(lean);
    pos=axis(x)+vec3(seal*(offset.x*tan(lean)+depth),offset);
  `,
    `
    float x=mix(tail(),front(),st.x),a=-tau*st.y;
    float flow=x-p*1.64;
    vec3 eye=normalize(cameraPosition-point3);
    vec2 d=polar(a);
    vec2 q=vec2(flow*5.,d.x*4.+d.y*1.3);
    float swell=fbm(q+vec2(sin(p*4.+d.y),.57*cos(flow*9.+d.x*5.)));
    float ripples=grain2(q*vec2(3.8,7.)+swell*5.);
    vec3 n=normalize(vec3(.61*(swell-.5)+.18*(ripples-.5),polar(a+.43*(swell-.5)+.16*(ripples-.5))));
    float facing=sat(abs(dot(n,eye)));
    // Look through the near surface into a different layer of advected
    // caustics. The ray offset decreases at the thin silhouette.
    vec3 ray=refract(-eye,n,.751);
    vec2 inner=d+ray.yz*(1.52*facing);
    vec2 deep=vec2(flow*5.+ray.x*facing,inner.x*6.+inner.y*3.);
    deep.y+=.68*sin(tau*twists*(x-.38*p)+swell*3.);
    float lens=fbm(deep+2.2*swell);
    float caustic=bell(lens-.61,.048)*smoothstep(.34,.7,swell);
    float rim=pow(1.-facing,2.6);
    vec3 reflected=reflect(-eye,n);
    float sun=bell(reflected.y-.58+.25*reflected.x,.085);
    float pool=bell(reflected.y+.67,.24);
    float foam=smoothstep(.66,.8,swell*.72+ripples*.28);
    col=mix(vec3(.001,.013,.067),tint*vec3(.25,.8,1.),sat(.07+.5*lens+.61*pool+.34*caustic-.24*facing));
    col+=tint*(.53*rim+.24*caustic+.39*sq(swell))
       +white*(.53*rim+.71*sun+.28*caustic+.87*foam);
    col+=tint*(.66+.67*foam)*impact()*smoothstep(.69,1.,x);
    opacity=(.31+.29*rim+.24*pool+.31*sun+.33*foam+.22*caustic+.1*lens)
      *smoothstep(.0,.21*poolSize,x);
  `,
    "glass",
    42,
    water,
  );
  stream.material.side = T.FrontSide;

  fx.layer(
    new T.SphereGeometry(1, 6, 4),
    `
    float x=fract(seed.y+p*(1.59+.5*seed.x));
    float a=tau*seed.z+sin(x*twists*3.-p*7.);
    float width=radiusAt(x);
    float r=width*(.22+1.03*sqrt(seed.x));
    float life=smoothstep(.0,.05,x-tail())*smoothstep(.0,.04,front()-x);
    pos*=vec3(1.35+seed.z*2.,1.,1.)*(.002+.0065*sq(seed.z))*life;
    pos+=axis(x)+vec3(0.,polar(a)*r);
  `,
    `
    col=mix(tint*.48,white,.42+.5*abs(faceN.y));
  `,
    "solid",
    440,
    water,
  );

  // Surface beads peel away under shear. The tail and front masks keep
  // detached drops from appearing ahead of the pressure front.
  fx.layer(
    new T.SphereGeometry(1, 6, 4),
    `
    float x=fract(seed.x+p*(1.28+.46*seed.z));
    float a=tau*seed.y;
    float age=fract(seed.z+x*.84);
    float radius=radiusAt(x)*(1.03+.53*age);
    float live=smoothstep(.0,.092,x-tail())*smoothstep(.0,.082,front()-x);
    pos*=vec3(2.1,1.,1.)*live*(.003+.011*sq(seed.x))*sin(3.14159*age);
    pos+=axis(x)+vec3(0.,polar(a)*radius);
    pos.y-=.14*sq(age);
  `,
    `
    col=mix(tint*.52,white,.27+.68*abs(faceN.y));
  `,
    "solid",
    168,
    water,
  );

  // A spreading pressure sheet loses coherence toward the rim. Give the
  // foam a separate traveling front so the fan never freezes into a star.
  fx.strip(
    1,
    192,
    `
    float a=tau*uv.x;
    vec2 d=polar(a);
    float u=uv.y;
    float f=grain2(3.8*d+vec2(p*2.7,p*3.8));
    float r=reach()*(u-.19*sq(u))*(.73+.28*f+.09*sin(3.*a+p*7.));
    float dx=-reach()*(.11*u+(.29+.52*f)*u*u);
    pos=axis(1.)+vec3(dx,d*r);
    pos.y-=.19*u*u*splash()+.87*smoothstep(2.28,2.67,p);
  `,
    `
    float u=st.y;
    vec2 d=polar(st.x*tau);
    float f=fbm(d*(5.+4.*u)+u*5.-p*8.);
    float froth=grain2(d*30.+(u-p*2.)*16.+f*6.);
    float air=smoothstep(.47,.8,.6*f+.4*froth);
    float coverage=smoothstep(.1,.31,f+.18*froth-.7*sq(u));
    float edge=bell(f+.18*froth-.65*sq(u)-.2,.1);
    col=mix(tint*vec3(.2,.56,.92),white,.56*air+.27*edge);
    opacity=coverage*(.29+.45*air+.14*edge)*splash()*smoothstep(-1.,-.76,point3.y);
  `,
    "glass",
    26,
    water,
  );

  // Air entrained by the hit: soft overlapping foam clusters are driven by
  // short, staggered ballistic arcs, not fixed paths radiating from the tip.
  fx.flare(
    `
    float age=fract(seed.z+max(0.,p-hit)*(1.73+seed.x));
    float a=seed.y*tau+.37*sin(p*7.+id);
    float k=splash();
    float r=age*(.42+.49*seed.x)*pow(spray,.78);
    vec3 travel=vec3(-(.19+.69*seed.z)*age-.19*age*age,polar(a)*r);
    travel.y+=.36*age-.72*age*age;
    pos=axis(1.)+travel*k;
    radius=vec2(.115+.154*seed.x)*k*sin(age*3.14159);
  `,
    `
    float f=fbm(q*3.7+seed.x*33.+p*3.);
    col=tint*.49+vec3(.47,.65,.66);
    opacity=bell(r,.56)*smoothstep(.23,.73,f)*.14*smoothstep(-.99,-.81,point3.y);
  `,
    147,
    water,
  );

  // Larger strings of water atomize as they stretch; use slightly different
  // speeds for adjacent droplets so their spacing grows towards the apex.
  fx.layer(
    new T.SphereGeometry(1, 6, 4),
    `
    float group=floor(id/10.),u=mod(id,10.)/10.;
    float age=fract(hash(vec2(group,5.))+max(0.,p-hit)*(1.47+hash(vec2(group,8.)))-.36*u);
    float a=group*2.4+.24*sin(group+(p-age*.55)*6.)+.41*age+.25*(seed.x-.5);
    float speed=pow(spray,.75)*(.68+.54*hash(vec2(group,3.)));
    vec3 v=vec3(-.24-.84*hash(vec2(group,6.)),polar(a)*speed);
    float k=pulse(hit,.94,2.31,2.65),phase=age*(1.07-.17*u);
    vec3 offset=v*phase;
    offset.x-=.37*phase*phase;
    offset.y+=.32*phase-.68*phase*phase;
    float size=(.007+.019*seed.z)*k*sin(age*3.14159);
    vec3 dir=normalize(v+vec3(-.74*phase,.32-1.36*phase,0.));
    pos+=dir*dot(pos,dir)*(1.46-1.28*age);
    pos=pos*size+axis(1.)+k*offset;
  `,
    `
    if(point3.y<-.98)discard;
    col=mix(tint*.39,white,.045+.78*abs(faceN.y));
  `,
    "solid",
    520,
    water,
  );

  // Pinch off beads from the thin crown. A loose cloud of much smaller
  // grains carries the previous frames' radial momentum between surges.
  fx.layer(
    new T.SphereGeometry(1, 6, 4),
    `
    float age=fract(seed.y+max(0.,p-hit)*(1.75+seed.z));
    float a=tau*seed.x+age*.26;
    float k=pulse(hit,.886,2.28,2.64);
    float r=(.19+.94*age+.165*sin(id))*pow(spray,.65);
    vec3 d=vec3(-.12-(.23+seed.z*1.01)*age+.16*sin(a)*age,polar(a)*r);
    d.y-=.51*age*age;
    float size=.004+.012*pow(fract(id*.75488),4.);
    pos*=size*k*sin(age*3.14159);
    pos+=axis(1.)+d*k;
    `,
    `
    if(point3.y<-.977)discard;
    col=white*(.68+.3*faceN.y)+tint*.34;
    `,
    "solid",
    940,
    water,
  );

  const drops =
    water +
    /* glsl */ `
    #ifdef IS_VERTEX
    uniform vec3 origins[${receiver.origins.length}];
    float born(){
      // A dense first volley followed by smaller alternating spouts.
      return hit+(mod(id,3.)<.5?seed.y*.14:mix(.08,${sprayDuration},seed.y));
    }
    vec3 velocity(){
      float a=seed.x*tau;
      return vec3(-1.57+1.17*sin(id*11.)-.31*cos(a),
        polar(a)*(1.79+1.89*seed.z))*pow(spray,.6)+vec3(0.,.52,0.);
    }
    vec3 launch(float at){
      float frame=(at-hit)*${contactHz.toFixed(1)};
      int i=int(frame);
      return mix(origins[i],origins[i+1],fract(frame));
    }
    float fallTime(vec3 vel,vec3 start){return (vel.y+sqrt(vel.y*vel.y+19.6*(1.+start.y)))/9.8;}
    vec3 flight(vec3 start,vec3 vel,float age){
      return start+vel*age-vec3(0.,4.9*sq(age),0.);
    }
    #endif
  `;
  fx.layer(
    new T.SphereGeometry(1, 8, 6),
    `
    float age=max(p-born(),0.);
    vec3 vel=velocity();
    vec3 start=launch(born());
    float life=fallTime(vel,start);
    float k=sat(age/life);
    float size=.009+.026*pow(fract(seed.z*7.),3.);
    vec3 dir=normalize(vel-vec3(0.,9.8*age,0.));
    pos+=dir*dot(pos,dir)*(1.7-1.4*seed.z)*(1.-k);
    pos*=size*smoothstep(.0,.047,age)*(1.-smoothstep(.83,1.,k))*(1.-smoothstep(2.7,3.08,p));
    pos+=flight(start,vel,min(age,life));
    `,
    `
    vec3 n=normalize(faceN);
    col=mix(tint*.21,white,sat(.83*sq(1.-abs(n.z))+.56*max(0.,-n.y)+1.2*smoothstep(.58,.85,n.y)));
    `,
    "solid",
    320,
    drops,
  );

  fx.layer(
    new T.SphereGeometry(1, 7, 5),
    `
    float k=smoothstep(.0,.55,p+.28*seed.y-.14);
    float a=tau*seed.z+2.6*k;
    pos*=(.008+.039*sq(seed.x))*pulse(.01,.19,.48,.59)*(1.-sq(k));
    pos+=source()+vec3(seed.x*1.45-.48,polar(a))*(.18+.7*(1.-k));
    `,
    `col=mix(tint*.34,white,.77*(1.-abs(faceN.z))+.49*abs(faceN.y));`,
    "solid",
    85,
    water,
  );

  fx.disk(
    `
    vec3 vel=velocity();
    vec3 start=launch(born());
    float life=fallTime(vel,start);
    float age=sat((p-born()-life)*2.3);
    pos*=age*(.16+.3*seed.z);
    pos+=flight(start,vel,life);
    pos.y=-.989;
    // Pass the computed age to the fragment shader. Interpolated instance
    // IDs can round below an integer and pick the wrong emission volley.
    id=age;
    `,
    `
    float age=id;
    float rim=bell(r-.78,max(.045,.58*fwidth(r)))+.24*bell(r-.49,.09);
    col=tint+.23;
    opacity=rim*(1.-age)*(.34+.24*sin(3.*angle+tau*seed.z))*(1.-smoothstep(2.7,3.08,p));
    `,
    68,
    "glow",
    drops,
  );

  fx.disk(
    `
    pos*=vec3(1.13,1.,.94)*spray*pulse(.95,1.57,2.78,3.16);
    pos+=vec3(1.58,-.995,0.);
    `,
    `
    float f=fbm(q*5.+p);
    float d=r+.087*(f-.5);
    float rim=bell(d-.85,.024)+.36*bell(d-.7,.048);
    float w=.5+.5*sin(35.*d-p*21.+f*6.);
    col=tint*(.19+.37*w)+white*rim*.61;
    opacity=smoothstep(.2,.72,f)*(.27+.19*rim)*(1.-smoothstep(.82,.99,d))*pulse(.95,1.24,2.48,3.04);
    `,
    1,
    "glow",
    water,
  );

  fx.flare(
    `
    float age=sat((p-hit-1.43*seed.y)*2.);
    vec2 v=polar(seed.x*tau)*age*(.43+.98*seed.z)*spray;
    pos=axis(1.)+vec3(-age*(seed.x+.05),max(-.91,v.x-.34*age*age),v.y);
    radius=vec2(.29,.21)*sin(age*3.14159);
    `,
    `
    float f=fbm(q*2.3+id+p);
    col=tint+.4;
    opacity=bell(r,.65)*smoothstep(.21,.71,f)*.13;
    `,
    88,
    water,
  );

  fx.flare(
    `
    pos=id<.5?source():axis(front())-vec3(.08,0.,0.);
    radius=id<.5?vec2(.8):vec2(.61+.19*blow(),.67+.28*blow());
    `,
    `
    col=tint+.28*blow();
    opacity=id<.5?(.18*charge()+.071*pulse(.1,.45,2.07,2.51))*bell(r,.48):
      pulse(.54,.66,2.32,2.57)*(.13*bell(r,.41)+impact()*(.29*bell(r,.26)+.87*glint(q)));
    `,
    2,
    water,
  );
  // Split the first two bursts around the curved sides before carrying them downstream.
  fx.layer(
    new T.SphereGeometry(1, 6, 4),
    `
    float onset=id<190.?hit:1.58;
    float emission=onset+.128*seed.x;
    float dt=p-emission;
    float life=.24+.29*fract(seed.x*13.7+seed.z*7.);
    float u=sat(dt/life);
    float side=mod(id,2.)<.5?-1.:1.;
    vec3 start=launch(emission);
    vec3 speed=vec3(.33+2.43*seed.y,-.29+3.66*seed.z,side*(1.7+2.64*fract(seed.y*7.7)))*pow(spray,.6);
    float flightTime=u*life;
    vec3 travel=speed*flightTime;
    travel.x*=smoothstep(.01,.25,abs(travel.z));
    travel.y-=5.4*sq(flightTime);
    vec3 velocity=speed-vec3(0.,10.8*flightTime,0.);
    vec3 dir=normalize(velocity);
    pos+=dir*dot(pos,dir)*mix(3.1,.17,u);
    pos*=mix(.003,.015,sq(fract(seed.z*8.3)))*smoothstep(0.,.13,u)*(1.-smoothstep(.32,1.,u));
    pos+=start+travel;
  `,
    `
    if(point3.y<-.982)discard;
    col=mix(tint*.44,white,.27+.69*abs(faceN.y));
  `,
    "solid",
    292,
    drops,
  );

  // The moving base pushes a low bow wave and sheds a trail. The fixed
  // puddle and airborne drops are independent of its return to rest.
  const wake =
    water +
    /* glsl */ `
    uniform vec3 basePoint;
    uniform float showReceiver;
    float skim(){
      return showReceiver*(pulse(.927,1.09,1.21,1.49)+.71*pulse(1.62,1.78,1.97,2.25)
        +.39*pulse(2.5,2.73,2.82,3.14));
    }
  `;
  const bow = fx.disk(
    `
    pos*=vec3(.63,1.,.53)*showReceiver;
    pos+=vec3(basePoint.x,-.99,0.);
  `,
    `
    float f=grain2(q*6.-p*5.);
    float ring=bell(r-.62-.09*f,.072)+.47*bell(r-.81-.08*f,.055);
    col=tint+.45;
    opacity=skim()*ring*(.14+.63*f);
  `,
    1,
    "glow",
    wake,
  );
  bow.material.uniforms.basePoint = { value: receiver.target.position };
  bow.material.uniforms.showReceiver = { value: 1 };
  fx.layer(
    new T.SphereGeometry(1, 6, 4),
    `
    float age=fract(seed.x+p*(2.4+1.2*seed.y));
    vec2 d=polar(seed.z*tau);
    float r=.08+age*(.18+.38*seed.y);
    float lift=(.13+.49*seed.x)*age*(1.-age);
    pos*=vec3(1.,1.63,1.)*(.006+.017*sq(seed.y))*sin(3.14159*age)*skim();
    pos+=vec3(basePoint.x+d.x*r,-.987+lift,d.y*r);
  `,
    `
    col=mix(tint*.64,white,.26+.69*abs(faceN.y));
  `,
    "solid",
    119,
    wake,
  );

  // Skimming bursts where the lower fan folds onto the floor.
  fx.flare(
    `
    float age=fract(seed.x+p*2.8);
    float k=pulse(.96,1.19,2.42,2.89)*min(1.,spray);
    vec2 offset=polar(seed.z*tau)*(.12+.69*age)*spray;
    pos=vec3(1.61+offset.x,-.93+age*(1.-age)*(.25+.67*seed.y),offset.y);
    radius=vec2(.15,.093)*k*sin(age*3.14159);
  `,
    `
    col=tint+vec3(.33,.46,.47);
    opacity=bell(r,.54)*smoothstep(.34,.69,fbm(q*3.+id+p*4.))*.34;
  `,
    64,
    water,
  );

  // A short compression wave travels perpendicular to the jet at contact.
  fx.strip(
    1,
    136,
    `
    float age=sat((p-hit)*4.1);
    float a=uv.x*tau;
    float r=(.075+.87*(1.-sq(1.-age))+.08*uv.y)*pow(spray,.55);
    pos=axis(1.)+vec3(-.07-.35*age-.08*sin(a*3.)*age,polar(a)*r);
    `,
    `
    if(point3.y<-.98)discard;
    float f=grain2(polar(st.x*tau)*9.);
    col=tint+vec3(.47,.55,.59);
    opacity=bell(st.y-.44,.17)*.66*pulse(hit,.84,.868,.992)*smoothstep(.18,.54,f);
    `,
    "glow",
    1,
    water,
  );

  const effect = fx.finish();
  host.scene.add(caster.pivot, receiver.target);
  return {
    ...effect,
    set(values: Parameters<typeof effect.set>[0]) {
      effect.set(values);
      caster.tint.set(String(values.tint));
      caster.pivot.visible = values.caster !== false;
      receiver.tint.copy(caster.tint);
      receiver.target.visible = values.receiver !== false;
      bow.material.uniforms.showReceiver.value = Number(
        receiver.target.visible,
      );
    },
    update(seconds: number) {
      const phase = seconds % effect.timeline.duration;
      caster.update(phase);
      receiver.update(phase);
      reservoir.material.uniforms.lean.value = -receiver.target.rotation.z;
      effect.update(seconds);
    },
    dispose() {
      caster.dispose();
      receiver.dispose();
      effect.dispose();
    },
  };
}
