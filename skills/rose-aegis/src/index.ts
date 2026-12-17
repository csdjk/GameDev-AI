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
export function createDemo(host: Host) {
  return glass(host, false).finish();
}
