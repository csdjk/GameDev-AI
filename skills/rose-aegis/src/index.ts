import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

// Both the windows and the panes use the same leadwork in unit disk space.
export const rose = /* glsl */ `
vec3 jewel(float n){
 return .035+.96*sq(.5+.5*cos(n))*vec3(1.,.18,.04)
  +vec3(.01,.45,1.)*sq(.5+.5*cos(n+2.1))
  +vec3(.39,.015,.69)*sq(.5+.5*cos(n-2.1));
}
vec3 rosette(vec2 v) {
 float r=length(v),a=atan(v.y,v.x);
 float h=abs(fract(a*1.909859+.5)-.5)*.523599;
 vec2 f=r*polar(h);
 float petal=length((f-vec2(.506,0.))*vec2(2.98,8.4));
 float eye=length(f-vec2(.869,0.));
 float lobes=r-.34-.085*cos(12.*a);
 float lead=min(min(abs(petal-1.)*.134,abs(eye-.074)),min(abs(lobes),abs(r-.19)));
 lead=min(lead,min(abs(r-.947),abs(r-.989)));
 lead=min(lead,abs(r-.716-.052*cos(a*12.)));
 float n=floor(a*1.909859+.5)*2.094;
 vec3 c=jewel(n+step(1.,petal)*2.1+step(.76,r)*1.6);
 c=mix(c,vec3(.008,.04,.23),step(1.,petal)*.62);
 if(eye<.071||r<.188)c=mix(vec3(.7,.01,.055),vec3(1.,.52,.05),sq(cos(r*29.)));
 if(r>.95)c=mix(vec3(.1,.025,.009),vec3(.99,.64,.17),pow(abs(cos(a*36.)),6.));
 float shine=.68+.32*cos(a*6.-r*9.);
 c=pow(c,vec3(1.52))*(.34+.48*shine+.31*grain2(v*62.));
 c=mix(c,vec3(.024,.008,.014),1.-smoothstep(.005,.015,lead));
 return c+vec3(1.8,1.05,.25)*bell(lead,.0045)*(.65+shine)+vec3(1.,.48,.08)*bell(r-.19,.03);
}
`;

// A polar lattice unfolds into a regular blade grid. Keep both centroids so
// rotation never tears a triangle apart, even halfway through the flight.
function panes() {
  const data: number[] = [],
    target: number[] = [],
    pivot: number[] = [],
    bary: number[] = [];
  const sectors = 48,
    bands = 4;

  function disc(i: number, j: number) {
    const a = ((i + 0.21 * (j % 2)) * Math.PI * 2) / sectors;
    return new T.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(j / bands);
  }
  function blade(i: number, j: number) {
    const y = j / 24;
    return new T.Vector2(
      (i / 8 - 0.5) * 0.495 * (1 - 0.21 * y) * Math.min(1, (1 - y) * 5),
      -0.85 + 2.44 * y,
    );
  }
  for (let j = 0; j < bands; j++)
    for (let i = 0; i < sectors; i++) {
      const index = i + j * sectors;
      for (const ids of [
        [0, 1, 2],
        [2, 1, 3],
      ]) {
        const from = ids.map((k) => disc(i + (k % 2), j + (k >> 1)));
        const to = ids.map((k) =>
          blade((index % 8) + (k % 2), Math.floor(index / 8) + (k >> 1)),
        );
        const center = (pts: T.Vector2[]) =>
          pts.reduce((c, v) => c.add(v), new T.Vector2()).divideScalar(3);
        const a = center(from),
          b = center(to);
        for (let k = 0; k < 3; k++) {
          data.push(from[k].x, from[k].y, index * 2 + ids[0] * 0.5);
          target.push(to[k].x, to[k].y);
          pivot.push(a.x, a.y, b.x, b.y);
          bary.push(+(k === 0), +(k === 1), +(k === 2));
        }
      }
    }
  const geo = new T.BufferGeometry();
  for (const [name, values, n] of [
    ["position", data, 3],
    ["uv", target, 2],
    ["pivot", pivot, 4],
    ["bary", bary, 3],
  ] as const)
    geo.setAttribute(name, new T.Float32BufferAttribute(values, n));
  return geo;
}
export function glass(host: Host, forge: boolean) {
  const fx = sequence(host, {
    duration: forge ? 5.6 : 4.8,
    view: [0.22, 0.14, 1],
    frame: forge ? [3, 3.58, 1] : [3.05, 3.24, 1],
    extent: 5,
    fields: forge
      ? ["whirl", "twist", "bladeWidth", "lean"]
      : ["shieldSize", "impact", "cracks", "scatter"],
  });
  const code =
    rose +
    `
 #ifdef IS_VERTEX
 attribute vec4 pivot;
 attribute vec3 bary;
 #endif
 varying vec3 edge;
 varying vec2 rest;
 varying float flight,lock;
 const vec2 A=vec2(-.41,.21),B=vec2(.34,-.32),C=vec2(.17,.39);
 float wave(float t0,vec2 v){return bell(p-t0-.42*length(v),.095);}
 float crack(float t0,vec2 v){
 float d=length(v),a=atan(v.y,v.x);
 float s=abs(sin(a*3.5+grain2(v*13.)*1.57+grain2(v*31.)*.56));
 return smoothstep(t0,t0+.055,p)*bell(s*d,.007)*(1.-smoothstep(.05,.65,d));}
 `;
  fx.layer(
    panes(),
    `
 id=position.z;
 edge=bary;rest=position.xy;
 float rnd=hash(vec2(id,5.)),ang=hash(vec2(id,13.))*tau;
 vec2 home=pivot.xy;
 float rr=length(home);
 float hit=wave(1.36,home-A)+wave(2.13,home-B)+wave(2.96,home-C);

 ` +
      (forge
        ? `
 float u=smoothstep(.38+.65*rnd,1.83+(pivot.w+.85)*.61+.32*rnd,p);
 flight=sin(3.141593*u);
 lock=smoothstep(.72,1.,u);
 float a=radians(lean);
 vec2 dst=spin(a)*(pivot.zw*vec2(bladeWidth,1.));
 vec2 h=mix(home*1.22,dst,u);
 float theta=(mod(id,2.)-.5)*3.14159+u*tau*twist+ang*.14;
 vec2 curl=polar(theta)*flight*whirl*(.59+.65*rnd);
 h+=vec2(curl.x,flight*(.29+.38*sin(theta)));
 vec2 d=mix((position.xy-home)*1.22,spin(a)*((uv-pivot.zw)*vec2(bladeWidth,1.)),u);
 d=spin(u*tau*(1.+step(.58,rnd)))*d;
 pos=vec3(h+d,curl.y);
 pos.xz=spin(flight*(ang+2.))*vec2(d.x,0.)+vec2(h.x,curl.y);
 float depart=smoothstep(4.73+rnd*.24,5.59,p);
 pos.xy+=polar(ang)*depart*(.51+rnd);
 pos.y+=depart*(1.+rnd);
 pos.z+=depart*sin(ang);
 pos.xy-=(spin(a)*((uv-pivot.zw)*vec2(bladeWidth,1.)))*depart;
 `
        : `
 lock=0.;
 float birth=smoothstep(.05+.44*rnd,.6+.44*rnd,p);
 float loose=step(.87,rnd)*smoothstep(1.34+1.57*rr,3.25,p);
 float burst=smoothstep(3.24+.26*rnd,4.74,p);
 flight=1.-birth+burst+loose*.26;
 vec2 d=spin(flight*ang*2.)*(position.xy-home);
 vec2 h=home*(1.33*shieldSize+flight*scatter*(1.1+1.73*rnd)+.117*hit*impact);
 h=spin((1.-birth)*1.37+burst*(rnd-.5))*h;
 pos=vec3(h+d*1.33*shieldSize*(1.-smoothstep(.58,1.,burst))*birth,.15*(1.-rr*rr)-.34*hit*impact+flight*(rnd-.5)*3.);
 pos.y-=burst*burst*2.4;
 `) +
      `
 pos.y+=1.68;
 `,
    `
 vec3 c=rosette(rest);
 float seam=min(edge.x,min(edge.y,edge.z));
 float hit=wave(1.36,rest-A)+wave(2.13,rest-B)+wave(2.96,rest-C);
 ` +
      (forge
        ? `
 float gem=abs(st.x)+abs(fract((st.y+.85)*3.8)-.5)*.38;
 vec3 sword=mix(vec3(.025,.068,.34),tint*.66,sq(cos(st.x*19.)));
 sword=mix(sword,vec3(1.,.05,.14),1.-smoothstep(.068,.09,gem));
 sword+=vec3(2.,1.25,.45)*bell(gem-.086,.009)+tint*1.4*bell(st.x,.009);
 c=mix(c,sword,lock);
 c+=tint*bell(lock-.65,.25)*2.;
 `
        : `
 c+=tint*(hit*.53+cracks*2.2*(crack(1.36,rest-A)+crack(2.13,rest-B)+crack(2.96,rest-C)));
 `) +
      `
 float trim=1.-smoothstep(.004,.023,seam);
 col=mix(c,vec3(.075,.037,.018)+vec3(1.,.64,.19)*(.18+flight),trim);
 col+=tint*(.33+flight)*bell(rest.y-.48*rest.x+1.2-mod(t*.83,2.6),.06);
 `,
    "solid",
    1,
    code,
  );
  fx.flare(
    `
 float a=id*2.39996;
 float spread=.27+seed.y*1.52;
 pos=vec3(polar(a+t*(.09+.12*seed.x))*spread,seed.z-.36);
 pos.y+=1.68;
 radius=vec2(.019+.078*pow(seed.x,5.));
 `,
    `col=mix(tint,vec3(2.,1.11,.4),seed.x);opacity=glint(q)*sq(sin(t*3.+id));`,
    190,
  );
  if (!forge)
    fx.disk(
      `pos*=1.85;pos.y=.02;`,
      `
 col=mix(tint,vec3(1.,.46,.12),.45);
 opacity=.14*bell(r,.49)+.43*bell(r-.62,.006)*sq(sin(24.*angle+t))+.22*bell(r-.68,.004);`,
    );
  if (!forge) {
    fx.flare(
      `
 vec2 at=id<.5?A:id<1.5?B:C;
 pos=vec3(at*shieldSize*1.33+vec2(0.,1.68),.24);
 radius=vec2(.92,.58);
 `,
      `
 float d=p-(id<.5?1.36:id<1.5?2.13:2.96);
 col=tint+vec3(1.65,1.15,.63);
 opacity=(glint(q)*2.2+.14*bell(r,.43)+.75*bell(r-d*1.85,.019))*bell(d-.06,.18);
 `,
      3,
      code,
    );
  }
  return fx;
}
// The duel cuts straight from this lattice to the matching forge geometry.
export function createDuelGuard(host: Host) {
  return glass(host, false).finish();
}

// The standalone shield has its own fracture mesh and impact sequence.
// Shared boundaries keep the dome watertight during the first two deflections.
// Each cell has its own back, cut edges and pivot for the final break.
function cutGlass() {
  const tau = Math.PI * 2;
  const count = 36;
  const point = (a: number, r: number) =>
    new T.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  const rows = [0.162, 0.365, 0.606, 0.831, 1].map((r, j) =>
    Array.from({ length: count }, (_, i) => {
      const k = i + j * count;
      const a =
        ((i + (j === 4 ? 0 : 0.27 * Math.sin(71.113 * k))) * tau) / count;
      return point(a, r + (j === 4 ? 0 : 0.058 * Math.sin(56.71 * k)));
    }),
  );
  const positions: number[] = [],
    uv: number[] = [],
    pivot: number[] = [];
  let index = 0;
  function cut(poly: T.Vector2[]) {
    const center = poly
      .reduce((s, v) => s.add(v), new T.Vector2())
      .divideScalar(poly.length);
    function emit(v: T.Vector2, z: number, d: number, wall: number) {
      positions.push(v.x, v.y, z);
      uv.push(d, wall);
      pivot.push(center.x, center.y, index);
    }
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const edge = b.clone().sub(a);
      const h = Math.abs(edge.cross(center.clone().sub(a))) / edge.length();
      for (const z of [0, -0.044]) {
        emit(center, z, h, 0);
        emit(a, z, 0, 0);
        emit(b, z, 0, 0);
      }
      emit(a, 0, 0, 1);
      emit(a, -0.044, 1, 1);
      emit(b, -0.044, 1, 1);
      emit(a, 0, 0, 1);
      emit(b, -0.044, 1, 1);
      emit(b, 0, 0, 1);
    });
    index++;
  }
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    cut([new T.Vector2(), rows[0][i], rows[0][j]]);
    for (let k = 1; k < rows.length; k++) {
      const a = rows[k - 1][i],
        b = rows[k][i],
        c = rows[k][j],
        d = rows[k - 1][j];
      const arc: T.Vector2[] = [];
      if (k === 4) {
        for (let n = 1; n < 5; n++)
          arc.push(point((tau * (i + n / 5)) / count, 1));
      }
      if (k < 4 && (i * 7 + 11 * k) % 5 < 2) {
        cut([a, b, c]);
        cut([a, c, d]);
      } else cut([a, b, ...arc, c, d]);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("pivot", new T.Float32BufferAttribute(pivot, 3));
  return geo;
}

const contact = /* glsl */ `
float moment(float i){return i<.5?1.36:i<1.5?2.13:2.96;}
vec2 mark(float i){return i<.5?vec2(-.41,.21):i<1.5?vec2(.34,-.32):vec2(.17,.39);}
float strength(float i){return i<.5?.76:i<1.5?1.:1.48;}
float loadAt(float i,float clock){
 float age=clock-moment(i);
 float press=smoothstep(0.,i>1.5?.047:.031,age);
 float release=i>1.5?.192:.042+.017*i;
 float u=max(0.,age-release);
 return strength(i)*press*exp(-8.7*u)*cos(22.*u);
}
float shock(float i,vec2 x,float clock){
 float d=length(x-mark(i));
 // A tight dimple outruns the slower tilt of the entire shield.
 return loadAt(i,clock-.114*d)*(.19+.81*bell(d,.4));
}
float dome(vec2 x){
 float r=length(x);
 return .285*(1.-r*r)+.081*bell(r,.21)+.046*smoothstep(.91,.97,r);
}
vec3 surfaceAt(vec2 x,float clock){
 float hit=shock(0.,x,clock)+shock(1.,x,clock)+shock(2.,x,clock);
 float first=loadAt(0.,clock),second=loadAt(1.,clock),last=loadAt(2.,clock);
 float strike=first+second+last;
 float force=smoothstep(.048,.192,clock-2.96)*(1.-smoothstep(3.185,3.38,clock));
 vec2 lever=first*mark(0.)+second*mark(1.)+last*mark(2.);
 float braced=smoothstep(.06,.78,clock);
 float sink=smoothstep(2.98,3.126,clock)*(1.-smoothstep(3.19,3.37,clock));
 vec3 v=vec3(x*1.25,dome(x))*shieldSize;
 v.xy=spin((braced-1.)*.44+.061*impact*(first-second)+.043*sin(4.*clock))*v.xy;
 v.xz=spin(.32*(1.-braced)-.48*impact*lever.x)*v.xz;
 v.yz=spin(-.42*impact*lever.y)*v.yz;
 v.xy+=vec2(-.14*impact*lever.x,1.78-.076*impact*strike-.128*sink-.13*(1.-braced)+.18*max(shieldSize-1.,0.));
 v.z+=.079*sin(clock*4.)-.24*impact*strike-.21*impact*hit-.14*force;
 return v;
}
vec3 surface(vec2 x){return surfaceAt(x,p);}
vec3 target(float i){return surface(mark(i));}
vec3 approach(float i){
 return normalize(i<.5?vec3(-1.58,.72,1.52):i<1.5?vec3(1.53,.75,1.29):vec3(-1.53,1.16,1.61));
}
float launch(float i){return p-moment(i);}
vec3 outgoing(float i){
 return normalize(i<.5?vec3(-1.32,-.51,.84):vec3(1.63,-.786,.71));
}
vec3 head(float i,float age){
 float release=i<.5?.046:.068;
 vec3 at=surfaceAt(mark(i),moment(i)+(i>1.5?max(0.,age):clamp(age,0.,release)));
 if(age<=0.){
   float f=min(-age,.35);
   float range=i>1.5?min(3.94,2.58*(1.-exp(-12.*f))+3.1*f):15.5*f;
   return at+approach(i)*range;
 }
 if(i>1.5)return at;
 float b=sat((age-release)/.32);
 return at+outgoing(i)*(1.-sq(1.-b))*3.47;
}
float visibleShield(){return pulse(.06,.745,3.19,4.19);}
float surcharge(){return pulse(2.966,3.119,3.167,3.257);}
`;

const enamel = /* glsl */ `
const vec3 gilt=vec3(1.,.48,.092);
const vec3 ruby=vec3(.94,.011,.082);
float trace(float d,float w){
 float aa=clamp(fwidth(d)*.61,.0009,.007);
 return 1.-smoothstep(w-aa,w+aa,abs(d));
}
// Gothic lancets, paired arcs and a spiral rose share a raised gold setting.
vec3 windowColor(vec2 x,vec3 reflected,float light,out float metalMask){
 float r=length(x),a=atan(x.y,x.x);
 float petalAngle=abs(fract(12.*a/tau+.5)-.5)*tau/12.;
 vec2 q=r*polar(petalAngle);
 float vein=abs(q.y);
 float leaf=length((q-vec2(.535,0.))*vec2(.45,1.))-.123;
 float inner=length((q-vec2(.51,0.))*vec2(.41,1.))-.088;
 float cusp=abs(q.x-.828)*.84+vein-.087;
 float scroll=length(q-vec2(.796,.136))-.086;
 float arch=r-.68-.073*cos(12.*a);
 float goldLine=min(min(abs(leaf),abs(cusp)),min(abs(arch),abs(r-.337)));
 goldLine=min(goldLine,min(abs(scroll),abs(r-.925)));
 float fine=min(abs(inner),min(abs(vein),abs(r-.898)));
 float cut=abs(fract(a*12./tau+.5)-.5);
 vec2 strata=x*10.+reflected.xy*.91;
 float silk=fbm(strata);
 float fleck=grain2(x*84.+silk*6.);
 float textureLight=.18+.66*silk+.31*fleck;
 float iridescence=sin(reflected.x*18.+q.x*23.-q.y*9.+3.2*silk);
 vec3 blue=mix(vec3(.003,.003,.061),vec3(.012,.126,.7),silk);
 vec3 red=mix(vec3(.16,.001,.035),ruby,sq(sin(3.*a))*.48+.48*silk);
 vec3 c=blue*(.38+.62*sq(cos(a*6.)));
 if(leaf<0.)c=mix(red,vec3(.47,.014,.24),smoothstep(.0,.11,vein)*.78);
 if(inner<0.)c=mix(c,ruby*1.28,.38+.42*cos(20.*q.x+silk));
 if(arch>0.)c=mix(blue,tint*.53,sq(sin(a*6.))*.88);
 if(scroll<0.)c=mix(vec3(.012,.02,.26),tint,.24+silk*.33);
 if(cusp<0.)c=ruby*(.56+.82*step(.828,q.x))+.18*gilt;
 if(r<.337){
 float h=a+3.8*r;
 float bud=r-.24-.045*cos(h*6.);
 float petal=r-.146-.041*sin(h*6.+.76);
 float core=r-.068-.013*cos(h*5.);
 goldLine=min(abs(r-.333),min(abs(bud),min(abs(petal),abs(core))));
 fine=abs(r-.306);
 c=mix(vec3(.14,.002,.03),ruby*1.41,.5+.5*cos(h*6.+2.));
 if(petal<0.)c=ruby*(1.2+.68*sin(5.*h))+.07*gilt;
 if(core<0.)c=gilt*(1.4+.62*cos(a*6.))+vec3(1.,.36,.075)*bell(r,.046);
 }
 if(r>.925){
 float teeth=abs(fract(72.*a/tau+.5)-.5);
 goldLine=min(abs(r-.984),abs(r-.938));
 fine=min(abs(r-.965),teeth*.068);
 c=mix(vec3(.047,.006,.02),ruby*.67,step(.32,teeth));
 }
 float sheen=dot(reflected,normalize(vec3(.78,.61,.16)))+dot(x,vec2(.47,-.29))+.045*(silk-.5);
 float spec=bell(sheen-.32,.068)+.46*bell(sheen+.11,.029)+.34*bell(sheen-.458,.014);
 float shine=.5+.5*cos(5.*a-2.6*r+reflected.x*6.);
 float metal=.14+.62*shine+spec;
 float stria=sin(28.*r+5.*sin(5.*a)+10.*silk);
 float fire=bell(stria-.41,.19)*(.24+.76*silk);
 textureLight+=fire*.43;
 c*=textureLight*(.57+.29*cos(18.*r+cut*3.14)+light*.38);
 c+=tint*(.23*spec+.012*fleck+.038*fire)+vec3(.81,.27,.38)*bell(sheen+.24,.052);
 c+=tint*.16*bell(iridescence,.14)*(.28+silk)+.35*vec3(.87,.29,.48)*bell(iridescence+.23,.074)*silk;
 c+=.12*gilt*bell(goldLine,.022);
 metalMask=max(trace(goldLine,.012),trace(fine,.003));
 c=mix(c,vec3(.062,.012,.007),trace(goldLine,.013));
 c=mix(c,gilt*metal+vec3(.87,.68,.36)*sq(shine)*trace(goldLine,.003),trace(goldLine,.0072));
 c+=gilt*.54*trace(fine,.0024)*metal;
 return c;
}
`;
const damage = /* glsl */ `
float fissures(float i,vec2 x){
 vec2 v=x-mark(i);
 float d=length(v);
 float time=launch(i)-d*.171;
 float a=atan(v.y,v.x)+i*1.37;
 float rough=(grain2(v*16.)-.5)*.83+(grain2(v*37.)-.5)*.51;
 float line=abs(sin(a*3.5+rough))*d*.27;
 float branch=abs(sin(a*3.5+rough*1.2+4.8*max(0.,d-.16)))*d*.27;
 float reach=.42+.24*sq(cos(3.*a))+.31*step(1.5,i);
 return smoothstep(0.,.021,time)*(1.-smoothstep(reach*.53,reach,d))*
 (trace(line,.005)+.61*trace(branch,.002)*smoothstep(.16,.23,d))*(.44+.94*bell(time,.11));
}
 // No facets are open before the last hit. A moving network of dark
 // fissures with hot lips links the two dents to the final contact.
float seam(vec2 x){
 vec2 a=mark(0.),b=mark(1.),c=mark(2.);
 vec2 ab=b-a,ac=c-a,bc=c-b;
 float j=(grain2(x*19.)-.5)*.061+(grain2(x*53.)-.5)*.025;
 float u=clamp(dot(x-a,ab)/dot(ab,ab),0.,1.);
 float v=clamp(dot(x-a,ac)/dot(ac,ac),0.,1.);
 float w=clamp(dot(x-b,bc)/dot(bc,bc),0.,1.);
 float d=length(x-a-u*ab+j);
 float h=min(length(x-a-v*ac-j),length(x-b-w*bc+j));
 float growth=smoothstep(2.16,2.32,p-.27*(1.-u));
 float finish=smoothstep(2.965,3.015,p-.107*length(x-c));
 return max(trace(d,.005)*growth,trace(h,.009)*finish);
}
float ripple(float i,vec2 x){
 float t0=launch(i);
 float d=length(x-mark(i));
 float wave=d-3.22*t0;
 return strength(i)*smoothstep(0.,.036,t0)*(1.-smoothstep(.06,.41,t0))*
 (.94*bell(wave,.024)+.32*bell(wave+.044,.079)+.21*bell(wave+.135,.012));
}
`;

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 4.8,
    view: [0.27, 0.099, 1],
    frame: [5.04, 3.5, 1.16],
    extent: 6,
    fields: ["shieldSize", "impact", "cracks", "scatter"],
  });
  const glassMesh = fx.layer(
    cutGlass(),
    `
 id=pivot.z;
 seed=vec3(hash(vec2(id,8.)),hash(vec2(id,15.)),hash(vec2(id,33.)));
 vec2 h=pivot.xy;
 float r=length(h);
 rest=position.xy;
 float birth=smoothstep(.021+.206*r+.052*seed.x,.4+.371*r+.09*seed.x,p);
 float delay=.102*distance(h,mark(2.))+.042*seed.x;
 float release=3.155+delay;
 float age=max(0.,p-release);
 float blast=1.-exp(-6.6*age);
 float end=1.-smoothstep(.58+.19*seed.y,1.23+.075*seed.y,age);
 flight=1.-birth+blast;
 float clock=min(release,p);
 vec3 base=surfaceAt(h,clock);
 vec3 d=surfaceAt(rest,clock)-base;
 face=position.z;
 d.z+=position.z*shieldSize;
 d*=birth*end;
 d.xy=spin(flight*(seed.z-.5)*3.4)*d.xy;
 d.yz=spin((seed.y-.48)*(flight*5.4+age*6.))*d.yz;
 d.xz=spin((seed.x-.4)*(flight*4.+age*5.4))*d.xz;
 vec2 dir=normalize(h-mark(2.)+vec2(.002,.03));
 vec2 gather=(1.-birth)*spin(1.91*(1.-birth))*normalize(h);
 base.xy+=scatter*gather*(.19+.59*seed.z)-h*(1.-birth)*.79;
 base.z+=(1.-birth)*(seed.y-.52)*2.;
 base.xy+=blast*scatter*(dir*(.35+.93*seed.y)+vec2(.28*(seed.z-.5),.21+.58*seed.x));
 base.z+=blast*scatter*(seed.z-.52)*2.35;
 // A short secondary bounce keeps the last fragments above the stage.
 float bound=.167*end*shieldSize;
 float floorTime=sqrt(max(.0,base.y-bound)/3.74);
 float bounce=max(0.,age-floorTime);
 float lift=3.74*bounce*(.38*floorTime-bounce);
 base.y=max(bound+max(0.,lift),base.y-3.74*age*age);
 pos=base+d;
 `,
    `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 vec3 ray=reflect(normalize(point3-cameraPosition),n);
 float response=ripple(0.,rest)+ripple(1.,rest)+ripple(2.,rest);
 float chip=fissures(0.,rest)+fissures(1.,rest)+fissures(2.,rest)+seam(rest);
 float hot=bell(p-3.196,.047);
 float metalMask;
 vec3 glass=windowColor(rest,ray,response,metalMask);
 float assembled=pulse(.83,.92,3.151,3.19);
 if(assembled>.99 && (st.y>.5 || face<-.01))discard;
 opacity=mix(1.,mix(.69+.15*sq(ray.y),1.,metalMask),assembled);
 glass*=1.-.27*(bell(p-1.398,.074)+bell(p-2.17,.076));
 glass*=1.-.83*surcharge();
 glass+=cracks*vec3(2.8,.47,.047)*chip*surcharge();
 glass+=tint*(.76*response+.22*hot);
 glass+=gilt*.67*bell(length(rest)-.978,.027)*(1.+response);
 glass+=cracks*chip*(tint+vec3(.69,.51,.59))*(.83+hot)*(1.-surcharge());
 glass+=(.25*tint+.14)*bell(length(rest)-1.69*(p-.238),.072);
 col=glass+flight*(.43*tint+.63*gilt)*bell(st.x,.008);
 if(st.y>.5)col=mix(vec3(.034,.004,.043),tint,.024+.28*sq(n.y))+gilt*(bell(st.x,.13)+bell(st.x-1.,.14));
 `,
    "glass",
    1,
    contact +
      `
 varying vec2 rest;
 varying float flight,face;
 #ifdef IS_VERTEX
 attribute vec3 pivot;
 #else
 ` +
      enamel +
      damage +
      `
 #endif
 `,
  );

  glassMesh.material.depthWrite = true;
  // Gilt leaves open in pairs and fan out on the struck side.
  fx.strip(
    18,
    28,
    `
 float bank=mod(id,2.)*2.-1.;
 float k=floor(id*.5)/8.;
 float birth=smoothstep(.26+.19*k,.819+.175*k,p);
 float block=loadAt(bank<0.?0.:1.,p-.137*k-.023);
 float flex=sin(5.96*p-4.1*k)*.036-.132*block*impact;
 float fold=smoothstep(2.78,3.112,p);
 float age=max(0.,p-3.261-.12*k);
 float split=1.-exp(-5.*age);
 float u=birth*(1.-smoothstep(.41,.96,age));
 float x=uv.x,y=uv.y*2.-1.;
 float spread=(.95-.145*block*impact-.39*surcharge()+.32*bell(p-3.265,.082))*u;
 float rise=1.17-1.31*k;
 vec2 base=vec2(bank*(.821-.099*k),.069-.57*k);
 float bend=.047-.16*k;
 float width=(.163-.055*k)*sin(pow(x,1.24)*3.14159);
 float lengthJitter=.984+.049*cos(k*25.133)-.27*k;
 vec2 h=lengthJitter*vec2((1.52-.31*k)*x,x*rise+.191*x*x-.109*sin(3.14*x));
 h+=width*y*normalize(vec2(-rise*.7,1.));
 h=spin(-.63*(1.-birth)+.16*bend+flex+.28*fold+split*(seed.y-.5)*4.4)*h;
 pos=surface(base)+vec3(h*vec2(bank,1.)*spread*min(1.094,shieldSize),-.17-.113*x+.68*width*sq(y)*u);
 pos.xy+=split*vec2(bank*(.31+seed.y),.47*seed.x)*scatter;
 pos.y=max(.025,pos.y-age*age*4.1);
 pos.z+=split*(seed.z-.5)*2.+x*(.16*sin(8.*k+p*5.)-.37*block);
 `,
    `
 float y=abs(st.y*2.-1.);
 float t0=st.x;
 float k=floor(id*.5+.01)/8.;
 float glimmer=bell(t0-1.69*(p-.41)+k*.32,.09)+bell(t0-2.2*(p-2.107)+.3*k,.12);
 float spine=bell(y,.078);
 float edge=bell(y-.931,.087);
 float ribs=pow(.5+.5*cos(34.*t0-3.9*y),7.);
 vec3 c=mix(vec3(.008,.005,.036),tint,.27*sq(y)+.107*ribs+.16*t0);
 c=mix(c,vec3(.82,.026,.102)*(.4+.49*y),smoothstep(.47,.92,k));
 col=c+vec3(1.39,.71,.17)*(.38*spine+.88*edge+.18*glimmer);
 float gleam=bell(t0-.39*k+.17*sin(4.12*p)-.46,.081);
 col+=tint*(.51*glimmer+.19*bell(y-.63,.041)+.29*bell(t0-.86,.091)*y);
 col+=vec3(.79,.56,.291)*gleam*(.27+.68*ribs)*y;
 col*=.75+.25*step(.5,st.y);
 opacity=(.64+.36*edge)*(1.-smoothstep(.56,.92,launch(2.)));
 `,
    "glass",
    5,
    contact,
  ).renderOrder = 1;
  // Two staggered whorls of cupped garnet petals open above the center.
  fx.strip(
    12,
    16,
    `
 float row=step(5.5,id);
 float a=(id+row*.5)*tau/6.;
 float u=smoothstep(.026+.013*id,.47+.013*id,p);
 float age=max(0.,p-3.205-seed.x*.084);
 float burst=1.-exp(-6.*age);
 float bloom=u*(1.-smoothstep(.61,1.176,age));
 float x=uv.x*2.-1.,y=uv.y;
 float curl=.17*(1.-u)+.061+.046*row;
 float width=sin(pow(y,.79)*3.14159)*(.171-.052*row);
 vec2 v=vec2(.016+y*(.322-.124*row),x*width);
 v=spin(a+.68*y-.82*u)*v;
 pos=surfaceAt(v*bloom,min(p,3.205+seed.x*.084));
 pos.z+=(curl*(.55+y)+x*x*width*.29-.052*y*y+.058*row)*bloom*shieldSize;
 float turn=burst*(seed.z-.5)*4.;
 vec3 anchor=surfaceAt(vec2(0.),min(p,3.205+seed.x*.084));
 pos.yz=anchor.yz+spin(turn)*(pos.yz-anchor.yz);
 pos.xy+=polar(a+age)*scatter*burst*(.43+.96*seed.z);
 pos.z+=burst*(.3+1.06*seed.y);
 pos.y=max(.087*bloom,pos.y-age*age*3.82);
 `,
    `
 vec2 v=vec2(st.x*2.-1.,st.y);
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 float ray=dot(reflect(normalize(point3-cameraPosition),n),normalize(vec3(.61,.74,.32)));
 float edge=min(1.-abs(v.x),1.-v.y);
 float facet=.5+.5*cos(v.x*4.1-2.13*v.y+id*1.07);
 vec3 wine=mix(vec3(.061,.001,.019),vec3(.96,.006,.081),(.31+.69*facet)*(.19+.81*v.y));
 col=wine+vec3(1.26,.35,.28)*(.75*bell(ray-.42,.056)+.18*bell(v.x-.36,.051));
 col+=vec3(1.44,.57,.14)*(.59+facet)*bell(edge,.068);
 col*=1.-.68*surcharge();
 `,
    "solid",
    10,
    contact,
  );
  fx.layer(
    new T.IcosahedronGeometry(0.113, 0),
    `
 float bloom=pulse(.038,.29,3.168,3.32);
 pos=surface(vec2(0.))+vec3(0.,0.,.182*shieldSize)+position*bloom*shieldSize*.81;
 `,
    `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 col=mix(vec3(.39,.012,.019),vec3(2.4,1.39,.28),sq(n.y))*(1.+2.*surcharge());
 `,
    "solid",
    1,
    contact,
  );
  // An openwork crown stands proud of the glass. The settings peel away
  // in the same order as the rim behind them.
  fx.strip(
    12,
    28,
    `
 float a=id*tau/12.;
 float x=uv.x*2.-1.;
 vec2 h=polar(a);
 float birth=smoothstep(.067+.12*seed.y,.675+.12*seed.y,p);
 float age=max(0.,p-3.21-.137*distance(h,mark(2.)));
 float b=1.-exp(-4.9*age);
 float u=1.-birth+b;
 float scale=birth*(1.-smoothstep(.52,1.18,age));
 vec2 local=vec2(mix(.846,1.155-.23*abs(x),uv.y),x*.223);
 vec2 v=spin(a)*local;
 vec3 off=surface(v)-surface(h);
 off.z+=.047+.024*sin(uv.y*tau*.5);
 off.yz=spin(u*(seed.x-.5)*8.)*off.yz;
 pos=surface(h)+off*scale;
 pos.xy+=h*u*scatter*(.58+.68*seed.x);
 pos.z+=u*scatter*(seed.z-.34)*1.59;
 pos.y=max(.14*scale,pos.y-age*age*3.39);
 `,
    `
 float x=abs(st.x*2.-1.),y=st.y;
 float d=abs(x-.19)*1.96+abs(y-.47);
 float edge=min(min(x,abs(y-.91)),abs(d-.43));
 float gem=1.97*x+abs(y-.57);
 float wing=abs(y-.33-.174*sin(x*4.8));
 float trim=min(edge,wing);
 if(trim>.042&&gem>.334)discard;
 float s=sq(.5+.5*cos(x*11.+y*4.+id*1.46-p*2.));
 col=vec3(1.,.47,.084)*(.29+1.17*s)+.76*bell(trim,.019);
 if(gem<.29)col=mix(vec3(.17,.001,.016),vec3(1.9,.067,.18),.16+.84*s)+tint*bell(gem-.223,.032);
 `,
    "solid",
    8,
    contact,
  );
  // Two glancing bolts are repelled. The last one lodges and overloads the shield.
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
    contact,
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
    contact,
  );
  fx.flare(
    `
 float age=launch(id);
 pos=head(id,age);
 radius=vec2(.27,.21)*pulse(moment(id)-.274,moment(id)-.12,moment(id)+.099,moment(id)+.257);
 `,
    `col=vec3(1.72,.54,.084);opacity=.71*glint(q)+.38*bell(r,.48);`,
    3,
    contact,
  );
  fx.flare(
    `
 pos=target(id)+vec3(0.,0.,.105);
 radius=vec2(1.34,.66)*min(1.04,strength(id))*pulse(moment(id)-.008,moment(id)+.015,moment(id)+.049,moment(id)+.247);
 `,
    `
 col=mix(tint+.61,vec3(2.1,1.23,.56),.64);
 opacity=(1.15*glint(spin(.29+id*.54)*q)+.21*bell(r,.24))*(1.-surcharge());
 `,
    3,
    contact,
  );

  // The last shot is held in the glass while the four helical vanes
  // close around its shaft. Their contraction times the break.
  fx.strip(
    4,
    36,
    `
 float age=launch(2.);
 vec3 axis=approach(2.);
 vec3 side=normalize(vec3(-axis.y,axis.x,0.));
 float x=uv.x;
 float twist=id*tau*.25+3.7*x-age*11.;
 vec3 radial=cos(twist)*side+sin(twist)*cross(side,axis);
 float lock=smoothstep(-.024,.113,age);
 float span=pulse(2.632,2.811,3.137,3.204);
 float fin=(.177+.143*lock)*pow(sin(3.14159*x),.84)*(.49+.51*uv.y);
 pos=head(2.,age)+span*(axis*(.14+x*(1.32-.36*lock))+radial*fin);
 `,
    `
 float edge=abs(st.y-.5)*2.;
 float gleam=bell(st.x-.39-.28*sin(id+p*9.),.053);
 col=mix(vec3(.094,.003,.082),vec3(1.48,.054,.08),st.y);
 col+=vec3(2.,.92,.25)*(bell(edge-.86,.14)+gleam);
 `,
    "solid",
    3,
    contact,
  );
  fx.strip(
    43,
    14,
    `
 float u=sat((p-2.732-.186*seed.z)/(.155+.12*seed.x));
 float lead=max(0.,u-.14*(1.-uv.x));
 float a=seed.x*tau+lead*.74;
 vec2 dir=polar(a);
 float size=.013*sat(u*26.)*(1.-u)*sin(uv.x*3.14159);
 vec2 tail=vec2(-dir.y,dir.x)*size*(2.*uv.y-1.);
 pos=target(2.)+vec3(dir*(1.-lead)*(.36+seed.y*.95)+tail,.16+(1.-lead)*seed.y);
 `,
    `col=vec3(2.,.53,.121);opacity=st.x;`,
    "glow",
    1,
    contact,
  );
  // The wavefront follows the deformed surface instead of a billboard.
  fx.strip(
    33,
    48,
    `
 float i=mod(id,3.);
 float age=launch(i);
 float f=sat(age/.39);
 float a=seed.x*tau+uv.x*(.48+1.38*seed.y);
 float r=(1.-pow(1.-f,2.))*(.46+.41*seed.z);
 r+=(uv.y-.5)*(.006+.026*seed.x)*sin(uv.x*tau*.5)*sin(f*tau*.5);
 vec2 v=mark(i)+r*polar(a);
 pos=surface(v)+vec3(0.,0.,.078+.093*f);
 dist=length(v);
 `,
    `
 col=tint+vec3(.81,.59,.37);
 opacity=(1.-smoothstep(.91,1.19,dist))*sq(sin(st.x*tau*.5))*(1.-surcharge());
 `,
    "glow",
    1,
    contact + "varying float dist;",
  );

  fx.strip(
    213,
    7,
    `
 float i=mod(id,3.);
 float age=launch(i)-.046*seed.z;
 float f=sat(age/(.23+.44*seed.x));
 float tail=max(0.,f-(1.-uv.x)*(.046+.163*seed.z));
 float angle=.9*id+seed.x*3.;
 vec2 dir=polar(angle);
 float radius=tail*(2.-tail)*(.33+seed.y*1.19)*strength(i);
 vec2 side=vec2(-dir.y,dir.x)*(.003+.013*seed.x)*sin(uv.x*tau*.5)*(2.*uv.y-1.);
 pos=target(i)+vec3(radius*dir+side,.125+tail*(.65+1.51*seed.z))*scatter;
 pos.y-=.74*tail*tail;
 fade=(1.-sq(f))*smoothstep(0.,.019,age);
 `,
    `
 col=mix(tint+.34,vec3(2.13,.74,.164),seed.y);
 opacity=fade*st.x*smoothstep(.0,.1,point3.y);
 `,
    "glow",
    1,
    contact + "varying float fade;",
  );
  fx.flare(
    `
 float a=id*2.4+.69*p;
 float r=(1.08+.58*seed.x)*shieldSize;
 pos=vec3(polar(a)*r+vec2(0.,1.69),.13+seed.y*.76);
 radius=vec2(.016+.117*pow(seed.z,6.))*visibleShield();
 `,
    `col=mix(tint,vec3(1.64,.78,.22),seed.y)+.31;opacity=glint(spin(id)*q)*sq(sin(4.*p+id));`,
    132,
    contact,
  );
  // Cupped petals catch the same blast, then drift while the glass falls.
  fx.strip(
    68,
    10,
    `
 float i=id<12.?0.:id<24.?1.:2.;
 float age=max(0.,launch(i)-.043-.113*step(1.5,i)-.074*seed.z);
 float u=1.-exp(-5.3*age);
 float scale=smoothstep(0.,.083,age)*(1.-smoothstep(.63,1.26+.17*seed.z,age));
 float angle=id*2.399963+.47*seed.x;
 float phase=seed.y*tau+age*4.1;
 vec2 dir=polar(angle);
 float range=u*(.44+.94*seed.y)*strength(i)*scatter;
 vec3 center=surfaceAt(mark(i),moment(i)+.035);
 center.xy+=dir*range+vec2(.19*sin(phase)*age,age*(.58+seed.z*.71)-1.85*age*age);
 center.z+=u*(seed.z-.16)*1.43+.22*sin(phase);
 center.y=max(.052,center.y);
 vec2 q=uv*2.-1.;
 float span=pow(max(.0,1.-q.y*q.y),.48)*(.65+.24*q.y);
 vec3 local=vec3(q.x*span,q.y-.18*bell(q.x,.25)*smoothstep(.31,1.,q.y),.34*sq(q.x)*span+.35*sq(q.y));
 local.yz=spin(phase*1.41)*local.yz;
 local.xz=spin(phase*.61)*local.xz;
 local.xy=spin(angle+.67*phase)*local.xy;
 pos=center+local*scale*(.043+.094*seed.x);
 `,
    `
 vec2 q=st*2.-1.;
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 float spec=abs(dot(n,normalize(vec3(.44,.7,.36))));
 vec3 wine=mix(vec3(.21,.001,.022),vec3(1.19,.012,.139),.36+.64*spec);
 col=wine*mix(.48,1.24,st.y)+vec3(1.41,.38,.28)*(.52*bell(st.y-1.,.14)+.66*pow(spec,9.));
 col+=vec3(.41,.031,.082)*bell(q.x,.076);
 `,
    "solid",
    8,
    contact,
  );
  // Project the rosette through a slanted pool of refracted light.
  fx.disk(
    `pos*=2.24*shieldSize;pos.y=.021;`,
    `
 vec2 v=spin(-.43)*vec2(q.x*.93,q.y*1.39);
 v+=.072*vec2(fbm(10.*q+p*.43),fbm(q*13.-p*.35))-.036;
 float metalMask;
 vec3 through=windowColor(v*1.46,vec3(.92,.23,.29),0.,metalMask);
 float d=length(v);
 float power=bell(p-1.44,.14)+bell(p-2.21,.14)+bell(p-3.175,.18);
 float mottling=fbm(v*8.+sin(p*2.));
 vec3 pool=mix(tint,vec3(1.,.03,.14),.44+.42*sin(5.*v.x+p));
 col=through*.71+pool*.31+tint*power*.27;
 opacity=visibleShield()*(.18+.37*power)*(.23+1.2*mottling)*(1.-smoothstep(.38,.87,d));
 `,
    1,
    "glow",
    contact + "\n#ifndef IS_VERTEX\n" + enamel + "\n#endif\n",
  );

  // The third strike blows a rose of light out through the breach.
  fx.disk(
    `vec3 origin=target(2.);pos=origin+vec3(q*2.24,.23);`,
    `
 float age=p-3.154;
 float u=sat(age/.52);
 float d=r-.83*(1.-pow(1.-u,3.));
 float mist=fbm(q*6.+p);
 float ring=d+.056*(mist-.52);
 float petals=pow(abs(cos(6.*angle+r*2.4)),7.);
 col=mix(vec3(1.61,.138,.19),tint+.61,mist);
 opacity=pulse(3.145,3.204,3.26,3.57)*smoothstep(.025,.24,point3.y)*
 (bell(ring,.005)*smoothstep(.27,.74,mist)+.32*bell(ring+.04,.032)*mist+
 .29*bell(r-.31,.24)*petals+.24*bell(r,.26));
 `,
    1,
    "glow",
    contact,
  );
  fx.flare(
    `
 pos=target(2.);pos.z+=.32;radius=vec2(2.97,1.37)*pulse(3.154,3.184,3.229,3.44);
 `,
    `col=vec3(1.84,.82,.38);opacity=1.17*glint(q)+.21*bell(r,.34);`,
    1,
    contact,
  );
  return fx.finish();
}
