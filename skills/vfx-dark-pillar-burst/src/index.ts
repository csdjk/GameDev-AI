import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence({ scene: host.scene }, {
    duration: 17.84,
    glowPreservesAlpha: true,
    view: [0.29, 0.188, 1],
    frame: [16.7, 16.5, 16.7],
    extent: 5.77,
    fields: ["pillarWidth","pillarHeight","sealRadius","starSize","fracture","bolts"],
  });
  const night = `
    const vec3 ice=vec3(.043,1.12,2.73);
    const vec3 whiteHot=vec3(2.77,2.57,3.66);
    const vec3 ember=vec3(2.83,.212,.018);
    const vec3 sun=vec3(3.84,1.27,.206);
    const vec3 rose=vec3(1.81,.011,.29);
    float elapsed(){
     return p-(p>=11.8?11.8:p>=5.8?5.8:1.15);
    }
    float intake(){
     return pulse(4.79,5.63,5.68,5.89)+pulse(10.52,11.58,11.67,11.89);
    }
    float strike(){
     float a=elapsed();
     return smoothstep(.0,.102,a)*(1.-smoothstep(.16,1.26,a));
    }
    float flash(){return bell(p-1.29,.095)+bell(p-5.96,.107)+bell(p-11.98,.124);}
    float openGate(){return smoothstep(.055,1.135,p);}
    float recall(){return smoothstep(16.23,17.55,p);}
    float ascend(){return smoothstep(1.105,1.62,p);}
    float well(){return smoothstep(5.76,6.68,p);}
    float shattered(){return smoothstep(11.92,12.98,p);}
    float axisY(){
     float kick=.34*bell(p-1.49,.43)+.34*bell(p-6.13,.34)+.41*bell(p-12.25,.39);
     float plunge=smoothstep(16.56,17.46,p);
     return (pillarHeight*(.23+.77*openGate())*(1.-.097*shattered())-.91*intake()+.117*sin(2.*p)+kick)*(1.-.96*plunge);
    }
    float globe(){
     return starSize*openGate()*(1.-recall())*(1.-.145*intake()+.042*flash());
    }
    float radiusAt(float v){
     float h=abs(2.*v-1.);
     float spike=.36*pow(h,5.)+.18*(1.-shattered())*smoothstep(.83,.99,v);
     float wave=bell(v-elapsed()*1.54+.11,.17)*.36*strike();
     return pillarWidth*(1.14+spike+.18*sq(h)+.039*sin(v*13.-p*2.11)+.13*strike()+wave)
      *ascend()*(1.-recall())*(1.-.36*intake());
    }
    vec3 sacred(float a){return mix(ice,tint*3.2,smoothstep(.07,.89,.5+.5*sin(a)));}
    vec3 turn(vec3 v){
     v.yz=spin(-.234+.065*sin(.75*p))*v.yz;
     v.xy=spin(.37+.13*cos(.53*p)-.56*shattered()+.14*intake())*v.xy;
     v.xz=spin(-.29)*v.xz;
     return v+vec3(0.,axisY(),0.);
    }
  `;
  const engraving = night + `
    #ifndef IS_VERTEX
    float stroke(float x,float w){
      float a=max(fwidth(x)*.6,.00014);
      return 1.-smoothstep(w-a,w+a,abs(x));
    }
    float seg(vec2 q,vec2 a,vec2 b){
      vec2 e=b-a;
      return length(q-a-e*sat(dot(q-a,e)/dot(e,e)));
    }
    float glyph(vec2 q,float k){
      float side=mod(k,2.)>.5?1.:-1.;
      q.x*=side;
      float d=seg(q,vec2(0.,-.66),vec2(0.,.65));
      d=min(d,seg(q,vec2(-.39,.22),vec2(.37,-.21)));
      d=min(d,seg(q,vec2(.37,-.21),vec2(.0,-.46)));
      if(mod(k,3.)>.5)d=min(d,seg(q,vec2(0.,.61),vec2(.36,.28)));
      if(mod(k,5.)>1.5)d=min(d,seg(q,vec2(-.39,.22),vec2(.05,.56)));
      if(mod(k,7.)>3.)d=min(d,seg(q,vec2(-.4,-.5),vec2(.37,.29)));
      return min(d,length(q-vec2(-.36,-.39))-.026);
    }
    float zodiac(float a,float r,float rad,float count){
      float j=(a/tau+.5)*count;
      return stroke(glyph(vec2((fract(j)-.5)*1.38,(r-rad)*18.),floor(j)),.037)
        *(1.-smoothstep(.038,.052,abs(r-rad)));
    }
    #endif
  `;
  const pillar = night + `
    float funnel(float v){
     return radiusAt(v)*(1.-.81*shattered()*smoothstep(.73,1.,v));
    }
    // Each arm and its dust share a path. The second strike changes the pitch.
    vec3 helix(float u, float i, float spread){
     float a=u*(9.6-2.4*well())-p*1.34-1.52*well()-1.79*shattered()+i*3.14159;
     float bow=sin(3.14159*u);
     float r=funnel(u)*(.93-.53*smoothstep(.78,1.,u));
     r+=pillarWidth*(.33+(.84+.61*strike())*sq(sin(u*4.1-p*.79+i*1.46))+spread)*bow;
     vec2 plane=polar(a)*r;
     return vec3(plane.x,.07+u*axisY(),plane.y);
    }
  `;
  const voltage = night + `
    float cycle(float i){return p*(1.84+.38*hash(vec2(i,41.)))+hash(vec2(i,28.));}
    vec3 bolt(float i,float u){
     float epoch=floor(cycle(i));
     float a=i*2.39996+.12*epoch+u*1.57;
     float n=fbm(vec2(u*11.,i*3.+epoch))-.5;
     float e=grain2(vec2(u*55.,epoch+i))-.5;
     float d=mix(sealRadius*.81,globe()*.51,u);
     d+=sin(3.14159*u)*(.83*strike()-.93*intake());
     vec2 b=polar(a)*d+polar(a+tau*.25)*(2.2*n+.79*e)*sin(3.14*u);
     return vec3(b.x,u*(axisY()-globe()*.59),b.y);
    }
  `;
  const claws = night + `
    float launch(float i){return smoothstep(11.98+.14*mod(i,2.),13.96+.29*mod(i,2.),p);}
    float bearing(float i){
     return tau*i/8.-p*.154-launch(i)*2.36-.28*well()+.13*intake();
    }
    vec3 claw(float i,float h){
     float parity=mod(i,2.);
     float lift=smoothstep(1.21+.15*parity,2.49+.26*parity,p);
     float a=bearing(i);
     float bend=sin(h*3.14159);
     float open=launch(i);
     float height=(.25+.123*parity+.046*well())*pillarHeight*lift;
     float flex=well()*.115+.123*strike()-.137*intake();
     float r=sealRadius*(.853+h*(flex-.233)+.092*bend);
     float y=.08+(.24+.21*sin(2.48*p+i))+h*height+(.97-.41*parity)*strike()*lift;
     float inner=sealRadius*.35;
     float splay=inner+h*sealRadius*(.515+.16*parity)+.42*bend;
     float fanY=axisY()*(.51+.051*parity)+(.67*h-.16*bend)*height+.39*sin(1.3*p+i);
     r=mix(r,splay,open)*(1.-recall());
     y=mix(y,fanY,open)*(1.-recall());
     vec2 b=polar(a)*r+polar(a+tau/4.)*(.16*bend+.37*h*h*well());
     return vec3(b.x,y,b.y);
    }
  `;

  const shell = new T.BufferGeometry();
  const vertices: number[] = [], axes: number[] = [], coords: number[] = [];
  const seeds = Array.from({length: 76}, (_, i) => {
    const z = 1 - (i + .5) / 38;
    const a = i * 2.399963 + .162 * Math.sin(i * 31.9) + .077 * Math.cos(i * 5.3);
    const d = Math.sqrt(1 - z*z);
    return new T.Vector3(d*Math.cos(a), z, d*Math.sin(a));
  });
  for (const axis of seeds) {
    const east = new T.Vector3(axis.z, 0, -axis.x).normalize();
    const north = axis.clone().cross(east);
    let poly = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) =>
      axis.clone().addScaledVector(east,x).addScaledVector(north,y));
    for (const other of seeds) {
      if (axis.dot(other) < .45 || other === axis) continue;
      const plane = axis.clone().sub(other);
      const cut: T.Vector3[] = [];
      for (let i=0; i<poly.length; ++i) {
        const a = poly[i], b = poly[(i+1)%poly.length];
        const da = a.dot(plane), db = b.dot(plane);
        if (da >= 0) cut.push(a);
        if ((da >= 0) !== (db >= 0)) cut.push(a.clone().lerp(b,da/(da-db)));
      }
      poly = cut;
    }
    const add = (v: T.Vector3, rim: number, depth: number) => {
      vertices.push(v.x,v.y,v.z);
      axes.push(axis.x,axis.y,axis.z);
      coords.push(rim,depth);
    };
    poly.forEach(v=>v.normalize());
    for (let i=0;i<poly.length;++i) {
      const a=poly[i], b=poly[(i+1)%poly.length];
      const c=a.clone().multiplyScalar(.69), d=b.clone().multiplyScalar(.69);
      add(axis,0,0); add(a,1,0); add(b,1,0);
      add(a,1,0); add(c,1,1); add(b,1,0);
      add(c,1,1); add(d,1,1); add(b,1,0);
      add(axis.clone().multiplyScalar(.69),0,1); add(d,1,1); add(c,1,1);
    }
  }
  shell.setAttribute("position", new T.Float32BufferAttribute(vertices,3));
  shell.setAttribute("normal", new T.Float32BufferAttribute(axes,3));
  shell.setAttribute("uv", new T.Float32BufferAttribute(coords,2));
  fx.layer(shell, `
 crust=position;
 plate=normal;
 float k=hash(normal.xy*23.+normal.z);
 variation=k;
 float e=smoothstep(5.91+.23*k,6.26+.38*k,p);
 float freeFlight=smoothstep(11.9+.15*k,12.68+.37*k,p);
 float sep=fracture*(.009+.007*ascend()+(.026+.247*k)*e+.024*sin(2.2*p+k*tau)*e+.076*strike())*(1.-.81*intake());
 vec3 b=position-normal;
 b.xy=spin(k*sep*1.9+freeFlight*(p-11.82)*(1.+k))*b.xy;
 b.yz=spin(k*sep+freeFlight*(k-.5)*6.)*b.yz;
 vec3 center=normal*(1.+sep);
 // The crust spirals out in its original longitude into two inclined belts.
 float t0=max(0.,p-11.81);
 vec2 longitude=normalize(normal.xz);
 vec2 orbit=spin(t0*(.39+k*.52))*longitude*(1.51+.81*k+.17*sin(p+tau*k));
 float lat=normal.y*(.75+.33*k)+.11*sin(p*1.83+k*tau);
 vec3 belt=vec3(orbit.x,lat,orbit.y);
 belt.xy=spin(.41*sign(normal.y))*belt.xy;
 center=mix(center,belt,freeFlight);
 vec3 q=globe()*(center+b*(1.-(.42+.49*k)*freeFlight));
 q.xz=spin(.149*p+.26*well()+1.2*recall())*q.xz;
 pos=turn(q);
 `, `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 vec3 dir=normalize(point3-vec3(0.,axisY(),0.));
 vec3 eye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
 float rim=pow(1.-sat(abs(dot(dir,eye))),3.2);
 float coarse=fbm(crust.xy*5.8+crust.z*3.4);
 float grit=fbm(crust.yz*36.+crust.x*14.+coarse);
 float vein=bell(grit+.22*coarse-.61,.029)*smoothstep(.49,.72,coarse);
 float rough=sq(.26+grit)*(.48+.65*coarse);
 float facing=sat(dot(n,normalize(vec3(-.64,.69,.22))));
 float edge=smoothstep(.78,1.,st.x);
 float seam=bell(1.-st.x,.033);
 float depth=st.y;
 float molten=(.28+.78*well()+.71*intake()+.53*strike())*(1.-shattered());
 float band=.5+.5*sin(tau*variation+2.8*p+crust.y*3.);
 vec3 ore=mix(tint*1.93,ice,.5+.5*sin(variation*6.+p*.47));
 ore=mix(ore,mix(ember,sun,variation),shattered()*pow(sat(dot(-dir,n)),2.));
 vec3 color=mix(rose,sun,.04+.83*band);
 vec3 obsidian=vec3(.001,.0006,.006)+ore*(.003+.041*sq(facing)*rough+.033*vein+.029*edge);
 vec3 face=obsidian+ore*rim*(.41-.34*shattered())+whiteHot*sq(rim)*.042;
 face+=ore*seam*(.16+.08*band)+color*molten*(.044*edge+.11*seam+.063*vein);
 // Align the engravings to the plate before any orbital motion.
 vec3 local=crust-plate;
 vec3 east=normalize(vec3(plate.z,0.,-plate.x));
 vec2 coord=vec2(dot(local,east),dot(local,cross(plate,east)));
 float signet=abs(coord.x)+.59*abs(coord.y);
 float spark=bell(signet-.046,.007)+.41*bell(coord.x,.006)*bell(coord.y,.13);
 float inlay=bell(st.x-.807,.024)+.67*bell(st.x-.744,.013);
 float etching=step(.42,variation)*spark*(1.-edge)+.48*inlay;
 float facet=sat(dot(n,normalize(vec3(.74,-.14,.86))));
 face+=ore*(.029+.14*rough)*pow(facet,7.);
 face+=mix(ice,sun,.75*well())*etching*(.02+.21*sq(band)+.33*intake());
 float wall=smoothstep(.0,.12,depth);
 float spill=(.016+.48*smoothstep(.08,.84,depth))*(.34+.92*rough);
 vec3 inner=ore*(.047+.18*sq(facing))+color*spill*molten+sun*sq(depth)*molten*.69;
 col=mix(face,inner,wall);
 col+=seam*mix(color,ice,shattered())*bell(depth,.046)*(.25+.73*molten);
 col+=mix(ice,ember,shattered())*(.34+.47*rough)*pow(facing,8.)*(.38+.53*shattered());
 `, "solid", 1, night + `
    varying vec3 crust, plate;
     varying float variation;
  `);
  fx.layer(new T.SphereGeometry(1,72,48), `
    pos*=globe()*(.681+.153*shattered());
      pos.y+=axisY();
  `, `
    float fres=pow(sat(1.-abs(normalize(faceN).z)),4.);
      vec3 v=normalize(point3-vec3(0.,axisY(),0.));
      float n=fbm(v.xy*7.+v.z*4.+p*.66);
      col=(ember*(.61+1.62*n)+sun*2.65*pow(n,3.)+whiteHot*fres)*(.82+.94*flash());
      col=mix(col,vec3(.0003,.0001,.0021)+fres*(sun*.67+rose)+tint*.009*sq(n),shattered());
  `, "solid", 1, night);
  fx.disk(`
    pos=turn(pos*globe()*(2.42+.22*intake()+.23*shattered()));
  `, `
    float a=angle-p*.51;
     vec2 z=polar(a+r*3.1);
     float neb=fbm(z*3.4+fbm(z*6.+r*8.)+r*18.-p*.23);
     float n=fbm(vec2(r*132.+neb*1.6,z.x*4.+z.y*2.-p));
     float d=r-(.566-.153*shattered())+.011*(neb-.5);
     float arc=bell(d,.108+.045*shattered())*sq(n+.016)*(.59+.77*neb);
     float trails=bell(d+.035,.004)+.72*bell(d-.065,.003)+.42*bell(d-.131,.0021);
     float streak=bell(d+.023,.011)*(.66+.31*sin(a*3.));
     float hot=.32+.48*sin(angle+1.3)+.21*shattered();
     vec3 c=mix(sacred(angle+.49*p),mix(ember,sun,n),sat(hot+shattered()*.67));
     col=c*(.86*trails+arc*2.46+streak*1.25)+tint*arc*1.36+whiteHot*streak*.52;
     col+=c*flash()*.85*bell(d-.24,.013);
     opacity=pulse(.03,1.1,16.59,17.48)*(1.-smoothstep(.75,.99,r));
  `, 1, "glow", night);
  fx.flare(`
    pos.y=axisY();
     radius=vec2(globe()*2.62);
    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float u=atan(q.y,q.x);
     float x=r*2.62;
     float edge=mix(1.+.122*well(),.833,shattered());
     float d=x-edge;
     vec2 dir=polar(u-.45*p+1.26*d);
     float whirl=fbm(dir*4.5+d*2.-p*.36);
     float fil=fbm(dir*16.1+whirl*5.-p*.89+d*5.3);
     float strand=grain2(dir*77.+whirl*7.+p*.58);
     float wisps=pow(sat(1.13-.92*abs(d)+.78*(fil-.72)+.31*(strand-.5)),4.);
     float spur=pow(sat(.52+.54*sin(31.*u+whirl*11.)),3.);
     float wind=wisps*(.17+.78*spur+.67*strand);
     float rim=bell(d,.031)+.52*bell(d,.092);
     float corona=bell(d-.035,.26)*(.18+.91*sq(fil));
     vec3 hot=mix(rose,ember,.09+.78*fil);
     vec3 outer=mix(sacred(2.*u+p*.55),hot,well()*.46+.53*shattered());
     col=outer*(corona+.31*wind)+rim*mix(ice*.44,sun*1.29,shattered());
     col+=(hot*(.44*wind+.23*corona)+sun*.71*pow(fil,3.)*rim)*(well()+shattered());
     col+=whiteHot*bell(d,.014)*1.7*shattered();
     opacity=pulse(.21,1.19,16.54,17.34)*(.36+.31*well()+.67*flash()+.46*shattered());
  `, 1, night);
  const diadem = fx.strip(1, 1, `
    vec2 d=uv*2.-1.;
     pos=vec3(d*globe()*(1.94+.23*well()),-.68*globe());
     pos.xz=spin(-.29)*pos.xz;
     pos.y+=axisY();
  `, `
    vec2 d=st*2.-1.;
     float r=length(d);
     if(r>.993 || r<.415)discard;
     float u=atan(d.y,d.x)-1.570796;
     float a=u+.053*sin(p)*intake();
     float b=mod(a+tau/32.,tau/16.)-tau/32.;
     vec2 k=polar(b)*r;
     float n=floor(a*16./tau+.5);
     float longRay=mod(n,4.)==0.?1.:0.;
     float h=.164+.054*cos(n*3.14159)+.084*longRay;
     float diamond=abs(k.x-.697)*.37+abs(k.y)-.044;
     float fillet=abs(k.y)-.102*(.636+h-k.x);
     float spike=stroke(fillet,.0022)*step(.641,k.x)*step(k.x,.636+h);
     float cut=stroke(diamond,.0026)*step(.638,k.x);
     float inset=step(.71,k.x)*(1.-smoothstep(-.002,.001,fillet))*step(k.x,.636+h);
     float ring=stroke(r-.64,.0021)+.61*stroke(r-.608,.0016)+.67*stroke(r-.544,.0016);
     float ticks=stroke(sin(88.*(u-.11*p))*.019,.004)*step(.551,r)*step(r,.593);
     float mark=glint((k-vec2(.743,0.))*6.5)*(.42+1.6*longRay);
     vec3 c=mix(tint*2.,sun,.46+.39*cos(2.*u-.7*p));
     col=c*(.51*ring+.42*ticks+.53*cut+.93*spike+.11*inset)+sun*mark;
     opacity=pulse(.58,1.62,11.81,12.48)*(.67+.33*cos(u))*(.7+.84*intake()+.28*well());
  `, "glow", 1, engraving);
  const ringFlares = fx.flare(`
    float a=id*3.14159-p*.72;
     float d=globe()*(1.33-.27*shattered());
     pos=turn(vec3(d*cos(a),0.,d*sin(a)));
     radius=vec2(1.48,.94)*(.69+.23*sin(p*4.)+.48*flash())*pulse(.43,1.27,16.1,17.1);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=mix(sun,ice,id)*(glint(q)*1.92+.61*bell(r,.27));
  `, 2, night);
  fx.strip(1, 108, `
    float u=uv.y,a=tau*uv.x;
      float r=funnel(u)*(.99+.016*sin(a*7.-u*10.+p*2.)+.023*sin(a*4.+u*17.-p*2.38));
      vec2 b=polar(a)*r;
      pos=vec3(b.x,.018+axisY()*u,b.y);
  `, `
    float h=st.y;
      vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
      float facing=abs(dot(vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z),n));
      float rim=pow(1.-sat(facing),3.11);
      float a=st.x*tau+h*.74;
      vec2 wind=vec2(h*4.-p*2.11,0.);
      vec2 z=polar(a)*5.+wind;
      float m=fbm(z);
      float smoke=fbm(z*2.3+polar(a)*5.+m*3.-wind*.8);
      float current=fbm(polar(a+m*.037)*42.+smoke*1.4+wind*3.7);
      float flow=bell(current-.53,.045);
      float g=bell(h-elapsed()*1.54+.11,.148)*strike();
      float rip=bell(smoke-.45,.046)*sq(m+.21);
      vec3 c=mix(sacred(h*3.9+p*.83+cos(a)*.38),rose*1.78,well()*.18);
      col=vec3(.001,.0003,.004)+tint*(.009*sq(m)+.024*flow*g);
      col+=c*(rim*(1.18+1.59*smoke+.84*flow)+rip*(.012+.3*rim))+.41*whiteHot*sq(rim);
      col+=c*(.11*flow+.84*rip+.12*smoke)*pow(sat(1.-facing),1.5);
      col+=mix(ice,sun,well())*(bell(h,.022)*.63+(.1+rim)*g*(.7+flow)+.53*bell(h-.79,.052)*shattered()*m);
      float junction=bell(h-.765,.18)*well()+bell(h-.1,.13);
      float stream=pow(sat(.8*n.x*n.x+.6*m+.6*smoke-.43),4.);
      col+=mix(c,sun,well()*.52)*stream*(.016+.51*junction)*(.21+flow);
      col+=whiteHot*bell(p-1.24,.061);
  `, "solid", 56, pillar);
  const mantle = fx.strip(1, 82, `
    float u=uv.y,a=tau*uv.x;
      float r=funnel(u)*(1.16+.13*sin(a*4.+u*11.-p*2.1)+.037*sin(a*11.-p*4.));
      vec2 b=polar(a)*r;
      pos=vec3(b.x,u*axisY(),b.y);
  `, `
    vec2 az=polar(tau*st.x);
      float v=st.y;
      vec2 s=vec2(az.x*5.8+v*.4,az.y*5.8-v*1.4);
      float n=fbm(s+v*4.-p*1.9);
      float h=fbm(s*2.7+v*7.+n*2.-p*3.1);
      float w=bell(h-.59,.068)*sq(n);
      vec3 nrm=normalize(cross(dFdx(point3),dFdy(point3)));
      float rim=1.-sat(abs(dot(nrm,vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z))));
      col=mix(tint*2.47,ice,.5+.5*az.x)*(.28+1.63*w)+whiteHot*sq(w)*.49;
      opacity=(.0024+.28*rim*rim+.019*strike())*smoothstep(.25,.71,n+h*.33)*pulse(1.18,1.55,16.45,17.28);
  `, "glow", 32, pillar);
  const wind = fx.strip(44, 2, `
    float u=uv.y,a=seed.z*tau+.11*sin(u*9.-p*2.+id)+u*seed.x*1.62+p*.41;
      float r=funnel(u)*(1.02+seed.y*seed.y*.57);
      vec2 b=polar(a)*r;
      pos=vec3(b.x,.05+u*axisY(),b.y);
      pos+=vec3((uv.x-.5)*(.023+.21*pow(seed.x,4.)),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float u=st.y,v=st.x*2.-1.;
      float life=fract(p*(.51+.56*seed.z)+seed.x);
      float jet=bell(u-life,.117)*sin(life*3.14159);
      col=sacred(seed.x*tau+u*2.)*(.44+1.36*jet)+whiteHot*.33*bell(v,.21);
      opacity=bell(v,.54)*pulse(1.07,1.53,16.21,17.34)*(.027+.28*jet)*(.23+seed.y)*smoothstep(.0,.12,u);
  `, "glow", 34, pillar);
  const funnelWisps = fx.strip(56, 38, `
    float u=uv.x;
      float t0=mix(openGate(),1.-recall(),step(9.,p));
      float phase=fract(seed.x+p*.83);
      float h=u*(.44+.53*phase)+phase*.03;
      float r=sealRadius*(.28+.62*seed.x)*(1.-h)*(.82+.31*sin(h*4.21))*(1.-.9*sq(t0));
      float a=id*2.39996+p*1.37+h*3.48;
      vec2 b=polar(a)*r;
      pos=vec3(b.x,.04+h*axisY(),b.y)+vec3((uv.y-.5)*.084*phase,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float phase=fract(seed.x+p*.83);
      col=mix(sacred(id),sun,seed.z)*(.84+1.14*phase)+whiteHot*bell(st.x-.97,.046);
      opacity=(pulse(.04,.53,1.04,1.32)+pulse(16.23,16.95,17.27,17.52))*sin(st.y*3.14159)*sq(st.x)*sin(phase*3.14159);
  `, "glow", 1, pillar);
  fx.strip(2, 148, `
    float u=uv.x,v=uv.y-.5;
      pos=helix(u,id,.36*v);
      pos.y+=v*(.29+1.73*sq(sin(3.14159*u))+.58*strike());
  `, `
    float w=st.y*2.-1.;
      float u=st.x;
      float speed=p*1.38+well()*1.52+id*1.37;
      float n=fbm(vec2(u*17.-speed*3.,w*2.7+id*.72));
      float grain=fbm(vec2(u*31.-speed*5.,w*9.+n*3.));
      float energy=.54+.46*cos(u*13.-speed*2.);
      float ridge=bell(w+.33+.16*n,.058);
      float body=bell(w+.23,.62)*pow(.11+n,2.)*grain;
      vec3 c=mix(sacred(id*3.14+p*.67+u*4.),rose,well()*.33);
      col=c*(body*2.1+ridge+bell(w+.31,.18)*.82)+whiteHot*ridge*.74;
      col+=mix(ice,sun,well())*bell(w-.37-n*.26,.024)*energy;
      opacity=pulse(1.13,1.91,16.29,17.16)*(.38+.57*energy)*pow(max(0.,sin(u*3.14159)),.58)*(.86+.47*strike());
  `, "glow", 6, pillar);
  fx.flare(`
    float life=fract(seed.x+.31*p);
     pos=helix(life,mod(id,2.),.48*seed.y);
     pos.y+=.93*(seed.z-.5);
     radius=vec2(.041+.148*pow(seed.z,9.))*sin(life*3.14159)*pulse(1.19,2.01,16.2,17.2);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=(mix(ice,sun,seed.z)+whiteHot*.48)*(glint(q)+.71*bell(r,.23));
  `, 264, pillar);
  fx.disk(`
    pos*=sealRadius*openGate()*(1.-recall());pos.y=.028;
  `, `
    float a=angle+p*.154+.28*well()-.13*intake();
      float w=mod(a+tau/16.,tau/8.)-tau/16.;
      vec2 v=polar(w)*r;
      float node=glint((v-vec2(.853,0.))*8.3);
      float kite=stroke(abs(v.y)+.45*abs(v.x-.852)-.039,.0018);
      float rose0=stroke(length(v-vec2(.436,0.))-.331,.002);
      float disc=stroke(r-.936,.002)+stroke(r-.856,.003)+.59*stroke(r-.697,.002);
      float ticks=stroke(sin(104.*a)*.018,.004)*step(.867,r)*step(r,.92);
      float code=zodiac(angle-p*.26,r,.77,48.);
      float spoke=stroke(abs(v.y)-abs(v.x-.785)*.237,.0018)*step(.29,r)*step(r,.785);
      float n=fbm(q*9.);
      float j=sin(angle*14.+2.*n+.86*fbm(q*57.));
      float cracks=bell(j,.073)+.12*bell(j,.24);
      vec3 c=sacred(angle+p*.45);
      col=c*(.73*rose0+.65*spoke+.67*disc+.5*ticks+1.26*code+.088*bell(r-.83,.091))
        +vec3(1.9,.78,.58)*(kite+node*2.47)+ice*(.34+strike())*cracks*bell(r-.26,.33)
        +c*(.095+strike()*.16)*bell(r,.29);
      opacity=pulse(.0,.75,16.61,17.78)*(1.-smoothstep(.94,1.,r));
  `, 1, "glow", engraving);
  const seals = fx.disk(`
    float u=.223+id*.347;
      pos*=sealRadius*(.63-.164*id)*(.94+.13*strike()-.32*intake())*smoothstep(1.25,2.36,p)*(1.-recall());
      pos.y=u*axisY()+sin(p*1.64+id)*.33+(.5-id)*3.2*intake();
  `, `
    float a=angle+(.625-1.17*id)*p;
      float gate=.57+.56*sq(sin(a*3.+id));
      float hoop=stroke(r-.963,.003)+.57*stroke(r-.823,.003);
      col=mix(ice,tint*3.,id)*(hoop+zodiac(a,r,.895,35.)+bell(r-.916,.044)*.27);
      opacity=gate*(.64+.33*intake())*pulse(1.35,2.91,11.72,12.48);
  `, 2, "glow", engraving);
  fx.strip(16, 94, `
    float u=uv.x;
      pos=bolt(id,u);
      pos+=vec3((uv.y-.5)*(.056+.063*seed.z+.064*strike())*step(id+.5,bolts),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float age=fract(cycle(id));
      col=sacred(id*.73)*1.45+whiteHot*bell(st.y-.5,.19);
      opacity=pulse(1.04,1.57,16.25,16.92)*(.093+.864*strike()+.066*shattered())*sin(age*3.14159)*sin(st.y*3.14159);
  `, "glow", 1, voltage);
  fx.strip(32, 16, `
    float j=floor(id*.5);
      float u0=floor(94.*(.18+.53*seed.z))/94.;
      pos=bolt(j,u0);
      pos.xz+=polar(id+floor(cycle(j)))*uv.x*(1.49+.72*grain2(vec2(uv.x*11.,id)));
      pos.y-=uv.x*.143*axisY();
      pos+=vec3((uv.y-.5)*.057*step(j+.5,bolts)*(1.-uv.x),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=ice+whiteHot*.5;
     float age=fract(cycle(floor(id*.5)));
     opacity=sin(st.y*3.14159)*pulse(1.14,1.44,16.24,16.86)*(.11+.67*strike())*sin(age*3.14159);
  `, "glow", 1, voltage);
  const shockwaves = fx.disk(`
    float a=max(0.,elapsed()-id*.134);
     pos*=sealRadius*1.244*(1.-exp(-a*3.21));
     pos.y=.096+id*.019;
  `, `
    float t0=elapsed()-id*.134;
     float n=fbm(q*14.-t0*3.);
     float d=r-.872-.068*(n-.5);
     vec3 c=mix(sacred(angle+.82*p),sun,well()*.47*id);
     col=c*(.19*bell(d,.114)+1.35*bell(d,.018))+.84*whiteHot*bell(d,.005);
     opacity=smoothstep(.0,.16,t0)*(1.-smoothstep(.24,1.17,t0))*(1.-smoothstep(.92,1.,r));
  `, 3, "glow", night);
  const shockMist = fx.strip(1, 154, `
    float a=uv.x*tau;
      float age=max(0.,elapsed()-.054);
      float d=sealRadius*(.15+.98*(1.-exp(-age*3.26)));
      float level=uv.y;
      vec2 direction=polar(a);
      float n=fbm(direction*6.44-p*.64);
      float h=(.29+.79*n+.54*sq(sin(12.*a+p))) * (1.+.43*shattered());
      vec2 b=direction*(d+.62*level+.23*n);
      pos=vec3(b.x,.076+h*level,b.y);
  `, `
    float v=st.y,a=st.x*tau;
      float n=fbm(polar(a)*15.+v*3.-p*3.);
      float b=fbm(polar(a)*32.-n*4.+v*1.6-p*1.54);
      vec3 c=mix(tint*2.64,ice,sat(.42+.53*sin(a+p*1.47)));
      col=c*sq(n+b*.81)+sun*well()*bell(b-v,.092)*.41;
      opacity=sq(1.-v)*smoothstep(.1,.32,elapsed())*(1.-smoothstep(.48,1.29,elapsed()))*smoothstep(.27,.74,b+n*.4);
  `, "glow", 3, night);
  fx.strip(61, 3, `
    float a=id*2.39996+p*.42;
     float u=uv.y;
     float force=.93*strike()+.26*well();
     float h=(.93+force*3.65)*(.27+.81*seed.y)*(.92+.21*sin(id*5.+p*3.));
     float r=radiusAt(0.)*(.89+.29*u)+.59*seed.y+(1.1+force*1.43)*u;
     vec2 b=polar(a+.47*u)*r+polar(a+tau*.25)*(uv.x-.5)*(1.45-u);
     pos=vec3(b.x,.056+h*u*(1.-.29*u),b.y);
  `, `
    float f=fbm(vec2(st.x*2.+id,st.y*3.-p*3.18));
     float trail=bell(st.x-.5+.36*(f-.5),.163);
     col=mix(sacred(id*.23+st.y),sun,well()*sq(seed.x))*(.57*f+1.16*trail);
     opacity=(1.-st.y)*sin(3.14159*st.x)*pulse(1.06,1.39,16.34,17.28)*smoothstep(.27,.71,f+.23*trail);
  `, "glow", 8, night);
  fx.strip(59, 4, `
    float a=tau*(id+.28*seed.x)/59.;
     float h=uv.y;
     float life=pulse(1.15,1.52,16.27,17.34);
     float flareUp=.34+.28*well()+.77*strike()+.15*sin(p*3.17+id);
     float size=life*(.27+pow(seed.y,2.)*1.96);
     float width=.16+.27*seed.z;
     float r=radiusAt(0.)*(.91+seed.x*.44)+h*size*(.48+seed.z*.56);
     vec2 offset=polar(tau*uv.x)*width*(1.-h)*life;
     vec2 b=polar(a)*(r+offset.y)+polar(a+tau*.25)*(offset.x+.34*h);
     pos=vec3(b.x,.03+(size*flareUp)*h,b.y);
  `, `
    float h=st.y;
     float plane=fract(st.x*4.);
     float hot=bell(plane-.98,.095)+.49*bell(plane,.11);
     vec3 c=mix(sacred(id),sun,well()*seed.z);
     float stria=grain2(vec2(plane*11.+id,h*4.2-p*2.56));
     col=vec3(.006,.003,.018)+c*(.05*floor(st.x*4.)*stria+.39*hot+.32*pow(h,4.)+.46*bell(h,.09));
  `, "solid", 1, night);
  fx.disk(`
    pos*=radiusAt(0.)*1.97;pos.y=.066;
  `, `
    float n=fbm(q*9.+p*.71);
     float d=r-.531-.13*(n-.5);
     vec3 c=mix(sacred(angle+p),ember,well()*.39);
     col=c*(bell(d,.108)*(.54+n)+.54*bell(d,.21)*sq(n))+whiteHot*bell(d,.016)*.76;
  `, 1, "glow", night);
  const sparks = fx.strip(283, 8, `
    float e=max(0.,elapsed()-.21*seed.x-.087*(1.-uv.x));
     float life=.51+.86*seed.z;
     float u=sat(e/life);
     float a=id*2.39996+.22*u;
     float d=sealRadius*(.19+(.33+.74*seed.y)*(1.-sq(1.-u)));
     float h=(1.04+7.62*seed.z)*(1.-.52*seed.y)*sin(u*3.14159);
     vec2 b=polar(a)*d;
     pos=vec3(b.x,.04+h,b.y)+vec3((uv.y-.5)*(.068+.06*seed.y)*uv.x,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float u=(elapsed()-.21*seed.x)/(.51+.86*seed.z);
     col=mix(sacred(id),sun,seed.x)*1.06+whiteHot*.89*pow(st.x,6.);
     opacity=st.x*pulse(1.14,1.3,15.,16.)*smoothstep(0.,.14,u)*(1.-smoothstep(.57,1.,u));
  `, "glow", 1, night);
  const ejecta = fx.layer(new T.DodecahedronGeometry(1,0), `
    float e=max(0.,elapsed()-.31*seed.x);
      float y=e*(4.21+seed.y*12.3)-9.84*e*e;
      vec2 d=polar(id*2.39996+.3*e)*sealRadius*(.23+.91*seed.z)*(1.-exp(-e*2.87));
      vec3 b=position*vec3(.099,.29,.14);b.xy=spin(e*6.+id)*b.xy;b.yz=spin(id*.82+e*11.)*b.yz;
      pos=vec3(d.x,y,d.y)+b*(.23+1.24*sq(seed.z))*smoothstep(.0,.29,y);
      if(y<=.0)pos=vec3(0.);
  `, `
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
     col=vec3(.013,.007,.035)+sacred(id)*(.35*pow(sat(-n.y),4.)+.34*pow(abs(n.x),6.));
  `, "solid", 168, night);
  fx.flare(`
    pos.y=.29; radius=vec2(9.56,3.72)*pulse(1.04,1.22,17.34,17.81)*(.14+1.04*flash()+.66*bell(p-17.49,.116));

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=whiteHot*2.16*glint(q)+ice*.71*bell(r,.32);
  `, 1, night);
  fx.flare(`
    float life=fract(p*(.14+.34*seed.y)+seed.x);
      float a=id*2.39996+.75*p+life*.34;
      float d=globe()*(.82+1.28*life);
      pos=turn(vec3(d*cos(a),(.41+shattered()*2.46)*sin(id),d*sin(a)));
      radius=vec2(.068+.179*pow(seed.z,5.))*sin(3.14159*life)*pulse(.39,1.16,16.29,16.97);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=(whiteHot*.72+mix(sacred(id),sun,well()))*(glint(q)+.74*bell(r,.23));
  `, 368, night);
  fx.flare(`
    float life=fract(seed.y+p*(.094+.12*seed.x));
      float a=id*2.39996+p*.16+life;
      vec2 b=polar(a)*sealRadius*(.21+.83*seed.z)*(1.-.34*life);
      pos=vec3(b.x,life*axisY()*1.04,b.y);
      radius=vec2(.077+.189*pow(seed.x,8.))*sin(life*3.14159)*pulse(.0,.84,16.1,17.76);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=mix(ice,vec3(3.,1.13,.52),seed.y)*(glint(q)+.43*bell(r,.24));
  `, 690, night);
  const returnWave = fx.strip(4, 130, `
    float v=uv.y,u=uv.x;
      float phase=mod(id,2.);
      float span=sat((elapsed()-.097-.048*id)*1.04);
      float h=1.-span;
      float band=sin(span*3.14159);
      float a=u*3.92+phase*3.14159-id*.16-3.37*span;
      float r=mix(sealRadius*.907,starSize*.51,h)+1.27*band+.34*(v-.5);
      float y=axisY()*h*1.009+band*(1.46*sin(a+span*3.72)+u*1.36+(v-.5)*(1.83-1.38*u));
      vec2 b=polar(a)*r;
      pos=vec3(b.x,y+.06,b.y);
  `, `
    float t0=(elapsed()-.097-.048*id)*1.04;
      float n=fbm(vec2(st.x*7.+id+p*1.47,st.y*3.-p*.86));
      float d=st.y-.26-.16*n;
      float lin=bell(d,.029)*smoothstep(.12,.74,n);
      float fire=bell(d,.28)*.82*smoothstep(.29,.81,n);
      vec3 c=mix(sacred(id+st.x*2.64),rose,.41*well());
      col=c*(lin+fire)+.75*whiteHot*lin;
      opacity=sq(sin(st.x*3.14159))*sin(st.y*3.14159)*smoothstep(.0,.26,t0)*(1.-smoothstep(.76,1.,t0))*(.65+.48*st.x);
  `, "glow", 5, night);
  const ejectedDust = fx.strip(180, 6, `
    float dt=max(0.,elapsed()-.15-.278*seed.z-(1.-uv.x)*.064);
      float a=id*2.39996-.49*p+.36*dt;
      float h=sin(a*4.+id*.74)*(.31+1.42*dt);
      float reach=starSize*.87+sealRadius*(.33+.57*seed.x)*(1.-exp(-dt*3.6));
      vec3 arm=vec3(reach*cos(a),h,reach*sin(a));
      pos=turn(arm)+vec3((uv.y-.5)*(.024+.061*seed.y)*uv.x,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float u=(elapsed()-.15-.278*seed.z)/(.32+.81*seed.y);
      col=mix(sun,rose,seed.z)+whiteHot*pow(st.x,5.);
      opacity=st.x*smoothstep(.0,.14,u)*(1.-smoothstep(.32,1.,u))*smoothstep(5.77,5.93,p);
  `, "glow", 1, night);
  fx.strip(331, 5, `
    float life=fract(seed.z+p*(.234+.37*seed.x));
      float u=max(0.,life-(1.-uv.x)*(.024+.063*seed.y));
      float a=id*2.39996-u*2.97-p*.37;
      float r=sealRadius*mix(.54+.58*seed.y,.136+.17*seed.x,u);
      vec2 b=polar(a)*r;
      float y=(axisY()*(.13+.53*seed.z+.32*shattered()))*u;
      pos=vec3(b.x,.06+y,b.y)+vec3((uv.y-.5)*(.021+.066*seed.y)*uv.x,0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float life=fract(seed.z+p*(.234+.37*seed.x));
      col=mix(sacred(id),sun,.32*well()+.61*shattered())+whiteHot*pow(st.x,8.);
      opacity=pulse(1.25,2.21,16.12,17.16)*sin(life*3.14159)*st.x*(.43+.56*intake()+.54*shattered());
  `, "glow", 1, night);
  fx.strip(32, 40, `
    float n=floor(id*.25),side=mod(id,4.);
     float h=uv.x;
     float a=bearing(n)+.47*h;
     vec2 f=mix(polar(side*tau/4.),polar((side+1.)*tau/4.),uv.y);
     float wide=(.37+.14*mod(n,2.))*pow(sat(sin(3.14159*h)),.91)*(.94-.75*h+.54*bell(h-.211,.094));
     pos=claw(n,h);
     vec2 t=spin(a)*(f*vec2(1.07,1.09))*wide*pulse(1.22,2.58,16.13,17.19);
     pos.xz+=t;
     pos.y-=launch(n)*dot(t,polar(a));
  `, `
    float u=st.x,v=st.y,j=floor(id+.5);
     float edge=bell(v,.049)+bell(v-1.,.057);
     float band=bell(u-.192-.057*v,.011)+.71*bell(u-.167-.062*v,.005);
     float rune=bell(abs(u-.369)+abs(v-.5)*.297-.119,.009);
     float sliver=bell(v-.18-u*.5,.041)*smoothstep(.48,.57,u);
     vec3 c=sacred(j*1.53+p*.47);
     float n=fbm(vec2(v*3.+u*6.,u*4.+id));
     vec3 ink=(.016+.062*mod(j,2.))*sq(1.-v)*(.14+1.06*n)*c;
     float shimmer=bell(u-fract(.78*p+.04*j),.124);
     col=vec3(.002,.0006,.008)+ink+c*(.46*edge+.24*sliver)*(1.+shimmer*2.1);
     col+=mix(ember,sun,n)*(.72*band+.19*bell(u,.119)+.54*rune+.72*shimmer*edge+pow(u,9.));
  `, "solid", 6, claws);
  fx.strip(16, 38, `
    float n=floor(id*.5),sign0=mod(id,2.)*2.-1.;
     float u=uv.x,v=uv.y;
     float a=bearing(n);
     float s=(.38+.62*well()+.62*strike())*pulse(1.72,2.71,16.13,17.1);
     float h=mix(.192,.77,u);
     vec3 origin=claw(n,h);
     vec2 offset=polar(a+1.57*sign0)*(.31+.57*u+.21*sin(u*3.14159)+(.32*v-.16)*sin(u*3.14159));
     offset+=polar(a)*(.22+.64*u);
     pos=origin+vec3(offset.x,v*sin(u*3.14159)*.27,offset.y)*s;
  `, `
    float u=st.x, v=st.y;
     float edge=bell(v-.84,.071)+.61*bell(v-.14,.033);
     col=sacred(id*.77)*(.17+edge)+sun*edge*pow(u,3.);
     opacity=sin(u*3.14159)*pulse(1.72,2.71,16.12,17.12)*(.46+.46*strike());
  `, "glow", 3, claws);
  fx.flare(`
    pos=claw(id,1.);radius=vec2(.62,1.13)*pulse(1.53,2.54,16.14,17.04)*(.51+.82*strike()+.64*intake());
    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=mix(sacred(id+p),sun,well())*(.39*bell(r,.29)+glint(q)*1.68)+whiteHot*glint(q)*.79;
  `, 8, claws);
  const conduits = fx.strip(8, 74, `
    float u=uv.x;
     vec3 base=claw(id,1.);
     vec3 aim=vec3(base.x*.17,axisY()-.33*globe(),base.z*.17);
     float arc=sin(3.14159*u);
     pos=mix(base,aim,u);
     pos.xz=spin(.38*arc)*pos.xz;
     pos.xz*=1.+(.66-.69*intake())*arc;
     pos+=vec3((uv.y-.5)*(.036+.016*sin(u*16.-p*6.)+.068*intake()),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    float wave=bell(st.x-fract(p*.6+seed.x),.041);
     col=mix(sacred(id+p*.6),sun,intake())*(.38+1.91*wave+.33*intake());
     opacity=pulse(2.1,3.2,11.79,12.41)*sin(st.y*3.14159);
  `, "glow", 1, claws);
  fx.flare(`
    float life=fract(seed.z+p*.37);
     float a=id*2.39996+.73*p;
     float d=(.19+.54*seed.x+.17*life)*sealRadius;
     float size=.58+.68*seed.x;
     vec2 b=polar(a)*d;
     pos=vec3(b.x,.29+.72*life,b.y);
     radius=vec2(1.59,.56)*size*sin(3.14159*life)*pulse(.24,1.77,15.94,17.25);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    if(point3.y<.025)discard;
     float n=fbm(q*3.14+vec2(id,p*.64));
     float f=fbm(q*6.+n*3.2-id);
     col=mix(tint,ice*.53,seed.x)*(.046+.26*strike());
     opacity=smoothstep(.23,.77,n+.47*f-.61*r);
  `, 105, night);
  const orbitJets = fx.strip(92, 18, `
    float h=uv.x,v=uv.y;
     float a=id*2.39996+.54*p;
     float dist=(.93+.19*seed.x+1.82*h)*starSize;
     vec3 b=vec3(dist*cos(a),sin(h*4.+p+id)*(.04+.31*h),dist*sin(a));
     pos=turn(b)+vec3((v-.5)*(.018+.16*seed.x)*(1.-h),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=mix(sacred(id),whiteHot,seed.z);
     opacity=sin(st.y*3.14159)*sq(1.-st.x)*(.25+.63*seed.x)*(pulse(5.75,6.02,6.31,7.13)+pulse(11.72,12.08,12.51,13.7));
  `, "glow", 1, night);
  const orbitTails = fx.strip(118, 15, `
    float u=uv.x;
     float d=starSize*(1.06+seed.x*1.42);
     float a=id*2.39996+(.57+.47*seed.x)*(p-11.8)-.45*u;
     pos=turn(vec3(d*cos(a),sin(id)*starSize*.66,d*sin(a)));
     pos+=vec3((uv.y-.5)*.057*(1.-u),0.,0.)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    col=sacred(id)+whiteHot*bell(st.x,.037);
     opacity=pulse(11.83,12.9,16.04,16.7)*sin(st.y*3.14159)*(1.-st.x);
  `, "glow", 1, night);
  const demo = fx.finish();
  const step = demo.update;
  demo.update = (seconds: number) => {
    const time = seconds % demo.timeline.duration;
    diadem.visible = time > .58 && time < 12.48;
    ringFlares.visible = time > .43 && time < 17.1;
    mantle.visible = time > 1.18 && time < 17.28;
    wind.visible = time > 1.07 && time < 17.34;
    funnelWisps.visible = time < 1.32 || time > 16.23;
    seals.visible = time > 1.35 && time < 12.48;
    shockwaves.visible = (time >= 1.15 && time < 2.610) || (time >= 5.8 && time < 7.260) || (time >= 11.8 && time < 13.260);
    shockMist.visible = (time >= 1.15 && time < 2.460) || (time >= 5.8 && time < 7.110) || (time >= 11.8 && time < 13.110);
    sparks.visible = (time >= 1.15 && time < 2.760) || (time >= 5.8 && time < 7.410) || (time >= 11.8 && time < 13.410);
    ejecta.visible = (time >= 1.15 && time < 3.190) || (time >= 5.8 && time < 7.840) || (time >= 11.8 && time < 13.840);
    returnWave.visible = (time >= 1.15 && time < 2.470) || (time >= 5.8 && time < 7.120) || (time >= 11.8 && time < 13.120);
    ejectedDust.visible = (time >= 5.8 && time < 7.390) || (time >= 11.8 && time < 13.390);
    conduits.visible = time > 2.1 && time < 12.41;
    orbitJets.visible = (time > 5.75 && time < 7.13) || (time > 11.72 && time < 13.7);
    orbitTails.visible = time > 11.83 && time < 16.7;
    return step(seconds);
  };
  const framing = new T.Box3().setFromCenterAndSize(
    new T.Vector3(0, 7.38, 0), new T.Vector3(16.7, 16.5, 16.7),
  );
  const motion = framing.clone().expandByScalar(5.77);
  const layout = { kind: "grounded" as const, motion, framing, supportY: 0 };
  return { ...demo, layout, studioBounds: framing };
}
