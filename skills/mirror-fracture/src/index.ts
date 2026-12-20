import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

const cutAngle = 0.49;
// Shared nodes keep both banks of every crack coincident when the mirror heals.
function fracturedMirror() {
  let state = 314159;
  const rng = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const spokes = 18;
  const step = (Math.PI * 2) / spokes;
  const angles = Array.from(
    { length: spokes },
    (_, i) =>
      cutAngle +
      (i + (i % (spokes / 2) === 0 ? 0 : 0.6 * (rng() - 0.5))) * step,
  );
  const node = (a: number, r: number) =>
    new T.Vector2(r * Math.cos(a), r * Math.sin(a));
  const rings = [0.14, 0.37, 0.76, 1.23].map((r, k) =>
    angles.map((a, i) =>
      node(
        a + (k === 3 || i % (spokes / 2) === 0 ? 0 : (rng() - 0.5) * 0.079),
        k === 3 ? r : r * (0.73 + 0.49 * rng()),
      ),
    ),
  );
  const position: number[] = [],
    uv: number[] = [],
    pivots: number[] = [],
    tiles: number[] = [];
  const corners: number[] = [],
    bounds: number[] = [],
    ids: number[] = [];
  let index = 0;
  function plate(poly: T.Vector2[]) {
    const center = poly
      .reduce((sum, v) => sum.add(v), new T.Vector2())
      .divideScalar(poly.length);
    const back = -0.019 - 0.019 * rng();
    const radius = Math.hypot(
      back,
      Math.max(...poly.map((v) => v.distanceTo(center))),
    );
    if (radius > 0.114) {
      const corner = poly.reduce((p, v) =>
        v.distanceToSquared(center) > p.distanceToSquared(center) ? v : p,
      );
      corners.push(corner.x, corner.y);
      bounds.push(center.x, center.y, radius);
      ids.push(index);
    }
    function add(v: T.Vector2, z: number, d: number, surface: number) {
      position.push(v.x, v.y, z);
      uv.push(d, surface);
      pivots.push(center.x, center.y, radius);
      tiles.push(index);
    }
    for (let j = 0; j < poly.length; j++) {
      const a = poly[j],
        b = poly[(j + 1) % poly.length],
        edge = b.clone().sub(a);
      const h = Math.abs(edge.cross(center.clone().sub(a))) / edge.length();
      // Distance to the true boundary, never to the internal fan diagonals.
      for (const z of [0, back]) {
        add(center, z, h, 0);
        add(a, z, 0, 0);
        add(b, z, 0, 0);
      }
      add(a, 0, 0, 1);
      add(a, back, 1, 1);
      add(b, back, 1, 1);
      add(a, 0, 0, 1);
      add(b, back, 1, 1);
      add(b, 0, 0, 1);
    }
    index++;
  }
  for (let i = 0; i < spokes; i++) {
    const j = (i + 1) % spokes;
    plate([new T.Vector2(), rings[0][i], rings[0][j]]);
    for (let k = 1; k < rings.length; k++) {
      const a = rings[k - 1][i],
        b = rings[k][i],
        c = rings[k][j],
        d = rings[k - 1][j];
      const arc: T.Vector2[] = [];
      if (k === rings.length - 1) {
        const span = angles[j] + (j === 0 ? 2 * Math.PI : 0) - angles[i];
        for (let m = 1; m < 7; m++)
          arc.push(node(angles[i] + (span * m) / 7, 1.23));
      }
      if (rng() < 0.35) {
        if (rng() < 0.5) {
          plate([a, b, ...arc, c]);
          plate([a, c, d]);
        } else {
          plate([a, b, d]);
          plate([b, ...arc, c, d]);
        }
      } else plate([a, b, ...arc, c, d]);
    }
  }
  const geometry = new T.BufferGeometry();
  for (const [name, data, n] of [
    ["position", position, 3],
    ["uv", uv, 2],
    ["plateBounds", pivots, 3],
    ["tile", tiles, 1],
  ] as const)
    geometry.setAttribute(name, new T.Float32BufferAttribute(data, n));
  geometry.computeVertexNormals();
  const highlights = new T.PlaneGeometry(1, 1);
  highlights.setAttribute(
    "corner",
    new T.InstancedBufferAttribute(new Float32Array(corners), 2),
  );
  highlights.setAttribute(
    "plateBounds",
    new T.InstancedBufferAttribute(new Float32Array(bounds), 3),
  );
  highlights.setAttribute(
    "tile",
    new T.InstancedBufferAttribute(new Float32Array(ids), 1),
  );
  return { geometry, highlights, count: ids.length };
}

const stars = /* glsl */ `
float stars(vec2 x,float cutoff){
 vec2 cell=floor(x);
 float k=hash(cell);
 vec2 offset=.18+.64*vec2(hash(cell+1.31),hash(cell+8.4));
 return smoothstep(cutoff,1.,k)*bell(length(fract(x)-offset),.067+.083*k);
}
`;
const sky =
  stars +
  /* glsl */ `
// A virtual landscape sampled with the reflected ray. All plates see the
// same horizon before release, including at oblique camera angles.
vec3 moonLake(vec2 x){
 float y=x.y+.21;
 float water=1.-smoothstep(-.012,.012,y);
 float ripple=grain2(x*vec2(13.,186.)+vec2(0.,sin(p*tau/3.6)*2.));
 vec2 s=vec2(x.x+.19*water*(ripple-.5),abs(y));
 vec2 m=s-vec2(-.18,.55);
 float d=length(m);
 float haze=fbm(s*vec2(2.5,8.)+s.y*1.35);
 vec3 c=vec3(.009,.008,.073)+vec3(.094,.09,.29)*haze;
 c+=vec3(.66,.16,.28)*bell(s.y,.22)+tint*(.52*bell(d,.55)+.56*bell(s.y,.09));
 c+=stars(s*23.,.826)*(tint+1.)+stars(s*43.,.944)*.55;
 float moon=(1.-smoothstep(.277,.287,d))*smoothstep(.24,.254,length(m-vec2(.096,.076)));
 c+=vec3(2.7,2.05,1.3)*moon + tint*(.29*bell(d-.28,.024)+.42*moon);
 float mountains=.032+.38*sq(fbm(vec2(s.x*5.,1.4)))+.12*abs(s.x);
 c=mix(c,vec3(.013,.021,.096)+tint*.21*bell(s.y,.06),1.-smoothstep(mountains-.007,mountains+.002,s.y));
 c=mix(c,c*vec3(.42,.54,.81)+tint*sq(ripple)*.18+
 vec3(1.6,1.1,.72)*smoothstep(.48,.95,ripple)*bell(m.x,.13+.23*s.y)*bell(y,.54),water);
 return c;
}
`;

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 3.6,
    frame: [4.71, 3.63, 0.88],
    floor: -1.82,
    view: [0.15, 0.07, 1],
    extent: 3.6,
    fields: ["split", "twist", "rim", "depth"],
  });
  const { geometry, highlights, count } = fracturedMirror();
  const attributes = `
 const float cutAngle=${cutAngle};
 #ifdef IS_VERTEX
 attribute vec3 plateBounds;
 attribute float tile;
 #endif
 `;
  // Both passes use identical transforms so a glint stays on its shard.
  const flight = `
 id=tile;
 seed=vec3(hash(vec2(tile,4.)),hash(vec2(tile,18.)),hash(vec2(tile,73.)));
 vec2 pivot=plateBounds.xy;
 float r=length(pivot);
 vec2 cut=spin(-cutAngle)*pivot;
 float bank=sign(cut.y);
 // The two banks first slide as continuous halves. The impulse then
 // reaches the small plates along the fault before the heavier perimeter.
 float shear=pulse(.238,.324,.448,.716);
 float start=.441+.065*abs(cut.y)+.049*r+.03*seed.y;
 float age=max(0.,p-start);
 float burst=sat(age/(.225+.133*seed.x+.12*r));
 float release=1.-pow(1.-burst,3.);
 float mass=smoothstep(.09,.37,plateBounds.z);
 float capture=smoothstep(1.1+.53*seed.y,2.74-.31*mass,p);
 float home=smoothstep(2.47-.37*mass+.24*seed.z,3.19-.14*mass,p);
 float u=release*(1.-home);
 float drift=(age*.64+.76*capture)*u;
 vec3 v=source-vec3(pivot,0.);
 float tumble=twist*(u*(2.84-1.19*mass)+drift*(3.34-1.6*mass));
 mat2 roll=spin(.64*bank*u+drift*(seed.z-.14));
 mat2 pitch=spin(tumble*(seed.x-.42));
 mat2 yaw=spin(tumble*(seed.y-.52));
 v.yz=pitch*v.yz;
 v.xz=yaw*v.xz;
 v.xy=roll*v.xy;
 // Reconstruct each flight about the breach, letting some pieces dive
 // back through the opening while the others sweep towards the viewer.
 float lean=(seed.y-.5)*1.17;
 vec2 dir=polar(atan(cut.y,cut.x)+lean);
 vec2 kick=dir*(.19+1.46*sq(seed.x))*(1.67-.95*r)+
    vec2((seed.z-.45)*.41,bank*(.16+.23*seed.y));
 vec2 path=cut+kick*split*u;
 path=spin((.16+.61*seed.y)*drift+(1.6-mass)*capture*u)*path;
 path*=1.-capture*u*(.93-.43*mass);
 vec2 flight=spin(cutAngle)*(path-cut);
 flight.y-=.08*sq(drift);
 float clearance=max(.04,1.61-plateBounds.z-abs(pivot.y));
 float span=2.16-plateBounds.z-abs(pivot.x);
 flight.y/=pow(1.+sq(sq(flight.y/clearance)),.25);
 flight.x/=pow(1.+sq(sq(flight.x/span)),.25);
 flight+=spin(cutAngle)*vec2(-.087,.016)*bank*shear;
 pos=v+vec3(pivot+flight,0.);
 float throwZ=mix(-.96,2.38,seed.z)*(.75+.45*mass);
 pos.z+=depth*(.125*bank*shear+u*(throwZ+.44*sin(age*4.+tile)-capture*1.32));
`;
  fx.layer(
    geometry,
    `
 vec3 source=position;
 ${flight}
  original=position.xy;
 `,
    `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 vec3 eye=normalize(point3-cameraPosition);
 float r=length(original);
 float a=atan(original.y,original.x);
 vec2 cut=spin(-cutAngle)*original;
 float hit=.261+.095*r+.037*abs(cut.y)+.036*cut.x;
 float fracture=smoothstep(hit,hit+.021,p)*(1.-smoothstep(3.21,3.53,p));
 float wave=bell(p-hit-.03,.038)+bell(p-.461-.066*r,.065);
 float open=pulse(.436,.761,2.55,3.16);
 float border=smoothstep(1.126,1.139,r);
 // Reconstruct a tangent pointing into the plate from edge-distance
 // derivatives, to catch a second reflection on the ground bevel.
 vec2 gradient=vec2(dFdx(st.x),dFdy(st.x));
 vec3 bevel=dFdx(point3)*gradient.x+dFdy(point3)*gradient.y;
 bevel/=max(.0000001,length(bevel));
 float bevelMask=fracture*(1.-smoothstep(.002,.027,st.x));
 vec3 normal=normalize(n-bevel*bevelMask*.58);
 vec3 ray=reflect(eye,normal);
 vec2 x=point3.xy+.98*ray.xy+.36*vec2(.15,.07);
 x=mix(x,original+ray.xy*.68,open);
 float strip=dot(ray,normalize(vec3(.81,-.51,.19)));
 vec3 silver=moonLake(x)*.65;
 float fres=pow(1.-sat(abs(dot(normal,eye))),3.);
 float band=strip+dot(point3.xy,vec2(.29,-.16));
 silver+=tint*(.19*bell(band-.38,.078)+.61*bell(band+.345,.029)+.16*fres);
 silver+=vec3(.26,.07,.56)*bell(band+.24,.10);
 vec3 rose=vec3(1.,.25,.42);
 vec3 gold=vec3(1.,.58,.186);
 vec3 prism=mix(tint,rose,smoothstep(-.45,.76,ray.x));
 // Project the hot orbit and split its reflected edge into spectral bands.
 vec2 reflected=spin(-cutAngle)*(point3.xy+.74*ray.xy+.24*ray.xy*point3.z);
 float horizon=reflected.y+.14*sin(reflected.x*3.+p*1.8);
 float light=strip+.66*dot(point3,vec3(.71,-.67,.35));
 float ring=length(reflected)-.48;
 vec3 flash=vec3(.003,.004,.026)+tint*(.027+.136*sq(ray.y)+.18*fres)
   +vec3(.12,.045,.55)*bell(light-.18,.21)
   +tint*(.32*bell(light+.23,.087)+.76*bell(light+.183,.016))
   +vec3(1.78,1.65,2.1)*(bell(light-.48,.037)+.53*bell(light-.55,.01))
   +gold*(.76*bell(horizon,.047)+1.78*bell(ring,.026))
   +rose*(.86*bell(horizon+.046,.017)+.42*bell(ring+.06,.039))
   +tint*(.78*bell(horizon-.049,.025)+.71*bell(ring-.062,.026));
 // Reflected star cloud breaks up broad faces, even away from the rim.
 vec2 samplePos=original*1.74+ray.xy*.91;
 float phase=samplePos.y+.74*samplePos.x+.12*sin(samplePos.x*5.+ray.y);
 float vapor=fbm(vec2(samplePos.x*2.6,phase*9.));
 float caustic=sin(phase*6.+vapor*1.8+point3.z);
 flash+=tint*(.41*bell(caustic,.19)+.68*bell(caustic-.25,.07))*sq(vapor+.13);
 flash+=stars(samplePos*17.,.85)*(.44+prism);
 flash+=vec3(.24,.08,.45)*sq(vapor)*bell(caustic-.18,.62);
 silver=mix(silver,flash,open*.881);
 float engraving=bell(r-1.213,.009)+.67*bell(r-1.15,.005)+
 .7*bell(r-1.18,.024)*smoothstep(.88,.986,cos(96.*a))+
 bell(abs(r-1.18)+.048*abs(sin(6.*a))-.023,.005);
 silver=mix(silver,vec3(.023,.008,.045)+gold*(.024+engraving)*(.94+.56*cos(a*3.+p*tau/1.8)),border);
 float weld=bell(p-3.14-.216*r,.051);
 float blackout=pulse(.243,.31,.439,.526);
 silver*=1.-blackout*.88;
 silver+=weld*(.21*tint+vec3(.28,.12,.04));
 float width=.003+min(.013,fwidth(st.x)*.83);
 float line=1.-smoothstep(0.,width,st.x);
 col=silver*(1.-.87*fracture*line)+fracture*rim*(
  line*(prism*(.15+.64*seed.y)+wave*2.3+weld*1.4)+
  bell(st.x-.021,.005)*prism*(.2+.21*wave)+.23*bevelMask*prism);
 if(st.y>.5){
   col=mix(vec3(.012,.01,.061),prism,.025+.16*sq(n.y)+.74*bell(strip+.35,.1));
   col+=rim*prism*(.91*bell(st.x,.115)+.41*bell(st.x-.84,.099));
 }
 `,
    "solid",
    1,
    attributes +
      `
 varying vec2 original;
 #ifndef IS_VERTEX
 ` +
      sky +
      `
 #endif
 `,
  );
  fx.layer(
    highlights,
    `
 vec3 source=vec3(corner,0.);
 ${flight}
 vec3 n=vec3(0.,0.,1.);
 n.yz=pitch*n.yz;
 n.xz=yaw*n.xz;
 n.xy=roll*n.xy;
 vec3 ray=reflect(normalize(pos-cameraPosition),n);
 float catchLight=bell(dot(ray,normalize(vec3(.83,-.41,.38)))-.28,.143);
 float size=(.079+.218*seed.x)*catchLight*rim*.82*pulse(.469,.626,2.42,2.95);
 pos+=vec3((uv*2.-1.)*size,.013)*mat3(modelViewMatrix);
 `,
    `
 vec2 q=st*2.-1.;
 col=mix(tint,vec3(1.,.66,.35),seed.y)+.83;
 opacity=glint(spin(-cutAngle)*q)+.21*bell(length(q),.38);
 `,
    "glow",
    count,
    attributes +
      `
 #ifdef IS_VERTEX
 attribute vec2 corner;
 #endif
 `,
  );
  // A recessed accretion disc with a lensed far bank and a sharp near bank.
  fx.strip(
    1,
    52,
    `
 vec2 q=uv*2.-1.;
 float u=pulse(.403,.729,2.41,3.17);
 pos=vec3(spin(cutAngle)*q*1.86*(.31+.69*u),-.18-depth*.89*bell(length(q),.37));
 `,
    `
 vec2 q=st*2.-1.;
 float r=length(q);
 if(r>.999)discard;
 float show=pulse(.397,.576,2.81,3.15);
 vec2 uv=q+.06*spin(-cutAngle)*(normalize(cameraPosition-point3).xy-vec2(.15,.07))*(1.-r*r);
 float d=length(uv);
 float phi=atan(uv.y,uv.x);
 float pull=smoothstep(.434,1.1,p)+p*.49+.84*smoothstep(1.44,2.65,p);
 float spinAngle=phi-4.3*sqrt(d)-pull;
 vec2 turbulence=polar(spinAngle)*d;
 float nebula=fbm(turbulence*5.);
 float dust=fbm(turbulence*14.+nebula);
 float stream=sq(.5+.5*sin(3.*spinAngle-3.4*d+4.28*nebula));
 float horizon=.235+.032*bell(p-.72,.29)+.012*sin(p*5.);
 float lip=d-horizon;
 vec3 purple=vec3(.27,.026,1.);
 vec3 amber=vec3(1.36,.385,.092);
 vec3 pearl=mix(tint,vec3(.79,.24,1.),smoothstep(-.4,.5,uv.x));
 vec3 haze=purple*(.47+1.25*stream)*sq(nebula+.12*dust)+.49*pearl*stream*pow(dust,3.);
 float threads=sin(13.*spinAngle-8.*d+nebula*7.);
 haze+=pearl*.23*bell(threads,.23)*stream*dust;
 haze+=stars(turbulence*37.,.95)*1.74+stars(q*23.,.915)*.83;
 float outer=1.-smoothstep(.48,.95,r+.28*(.5-nebula));
 col=vec3(.002,.001,.014)+haze*smoothstep(.0,.17,lip);
 float glare=.5+.5*cos(phi-2.1+.68*p);
 col+=(amber*glare+.36*pearl)*(.43*bell(lip,.033)+.14*bell(lip,.105));
 col+=mix(pearl,amber,glare)*2.1*bell(lip,.009)+vec3(1.8,1.6,1.4)*bell(lip,.0038);
 col+=pearl*bell(lip+.014,.003)*.51;
 // Bend the distant stream around the shadow. Its foreground arc
 // crosses the lower half, leaving a dark, readable silhouette.
 float farBank=uv.y-1.13*horizon*exp(-sq(uv.x/(1.26*horizon)));
 float nearBank=uv.y+.068*exp(-sq(uv.x/.48));
 float fog=fbm(vec2(uv.x*2.5-p*1.72,nearBank*48.));
 float lane=nearBank+.019*(fog-.5);
 float detail=.36+.64*sq(sin(lane*182.+nebula*4.));
 vec3 plasma=mix(vec3(.97,.12,.46),amber,smoothstep(-.037,.023,lane));
 plasma=mix(plasma,tint,smoothstep(.18,.68,uv.x));
 float arc=bell(lane,.009)+detail*bell(lane,.046)*fog;
 float farGlow=bell(farBank,.055)*(.46+.29*sin(212.*farBank+nebula*3.));
 vec3 farColor=plasma*(.54*farGlow+1.45*bell(farBank,.009)+.18*bell(farBank,.097));
 col+=farColor*smoothstep(-.017,.021,lip)*bell(uv.x,.51);
 col+=plasma*(1.26*arc+.24*bell(lane,.067))*bell(uv.x,.66)
     +vec3(1.56,.94,.68)*bell(nearBank,.004)*bell(uv.x,.63);
 col+=tint*.82*bell(nearBank+.039,.003)*fog;
 opacity=show*max(outer,bell(lane,.052)*(1.-smoothstep(.71,.998,r)));
 `,
    "glass",
    52,
    `const float cutAngle=${cutAngle};` + stars,
  );
  // A traveling blade, a brief held fault, then the burst.
  fx.strip(
    1,
    1,
    `
 vec2 q=uv*2.-1.;
 pos=vec3(spin(cutAngle)*(q*vec2(2.93,.7)),.156);
 `,
    `
 vec2 q=st*2.-1.;
 float front=mix(-1.16,1.26,smoothstep(.177,.318,p));
 float x=q.x;
 float y=q.y+.021*x*x;
 float gate=smoothstep(0.,.14,front-x)*(1.-smoothstep(.452,.748,p));
 float attack=pulse(.184,.273,.313,.445);
 float tear=pulse(.411,.461,.49,.676);
 float edge=1.-smoothstep(.42,1.,abs(x));
 float streak=bell(y,.009)+.35*bell(y,.045)+.081*bell(y,.152);
 float trail=grain2(vec2(x*9.-p*47.,y*51.));
 vec3 fire=mix(vec3(1.74,.52,.12),tint+.35,smoothstep(-.06,.07,y));
 col=fire*(.79+attack+tear)+.42;
 opacity=edge*gate*(streak*(1.+.58*attack)+
   (.64*attack+.67*tear)*sq(trail)*bell(y,.21)+tear*.71*bell(y,.26)*bell(x,.25));
 `,
    "glow",
    1,
    `const float cutAngle=${cutAngle};`,
  );
  fx.flare(
    `
 float x=mix(-2.4,2.4,smoothstep(.177,.318,p));
 pos=vec3(polar(${cutAngle})*x,.19);
 radius=vec2(.76,.92)*pulse(.19,.22,.285,.33);
 `,
    `col=vec3(2.9,1.7,.76);opacity=glint(spin(-${cutAngle})*q)+.46*bell(r,.33);`,
  );
  // Swept slivers leave short trails. The smallest chips outrun the plates.
  fx.strip(
    152,
    6,
    `
 float age=p-.419-.108*seed.z;
 float u=sat(age/(.38+.69*seed.y));
 float tail=max(0.,u-(1.-uv.x)*(.03+.126*seed.z));
 float travel=(1.-pow(1.-tail,3.))*(1.09+1.47*seed.y)*(.45+.76*split);
 vec2 dir=polar(id*2.4+seed.x+.24*tail);
 float thick=(.004+.017*pow(seed.x,5.))*sin(uv.x*3.14159)*sat(age*18.)*(1.-u);
 pos=vec3(dir*(.08+travel)+vec2(-dir.y,dir.x)*thick*(uv.y*2.-1.),.08+depth*travel*(seed.z-.22));
 pos.y-=.36*tail*tail;
 `,
    `
 col=mix(tint,vec3(1.,.55,.23),seed.z)*(1.2+sq(st.x)*2.);
 opacity=smoothstep(.0,.85,st.x)*smoothstep(-1.76,-1.5,point3.y);
 `,
  );
  fx.flare(
    `
 float u=sat((p-.51-seed.z*.19)/(.62+seed.y*1.18));
 float dist=(1.-pow(1.-u,4.))*(.59+1.61*seed.x)*(.33+split);
 pos=vec3(polar(id*2.4+.68*u)*dist,.09+depth*(seed.z-.28)*dist);
 pos.y-=.38*u*u;
 radius=smoothstep(-1.74,-1.57,pos.y)*vec2(.026+.157*pow(seed.y,7.))*pulse(.51,.66,1.38,2.66)*sin(u*3.14159);
 `,
    `
 col=mix(tint,vec3(1.,.66,.32),seed.z)+.64;
 opacity=glint(spin(id+p)*q)*(.37+sq(sin(p*6.+id)));
 `,
    154,
  );
  // Catch the last turning edges in the light as the cracks seal.
  fx.flare(
    `
 float u=sat((p-3.08-seed.x*.16)/.22);
 pos=vec3(polar(id*2.4)*(.13+1.07*seed.x),.054);
 radius=vec2(.058+.143*seed.y)*sq(sin(.5*tau*u));
 `,
    `col=vec3(1.7,1.28,.79);opacity=glint(spin(id)*q);`,
    36,
  );
  // Dust speeds up as its orbit contracts into the shadow.
  fx.strip(
    117,
    18,
    `
 float age=sat((p-.523-.9*seed.z)/(.91+.78*seed.x));
 float tail=max(0.,age-(1.-uv.x)*(.03+.14*seed.z));
 float r=mix(1.17+.76*seed.y,.31,sq(tail));
 float theta=id*2.4+tail*(1.73+2.4*sq(tail));
 float size=(.0028+.011*sq(seed.z))*sin(uv.x*tau*.5)*sin(age*tau*.5);
 vec2 plane=polar(theta)*(r+size*(2.*uv.y-1.));
 plane.y*=.46+.53*seed.y;
 pos=vec3(spin(${cutAngle})*plane,-.08+depth*(.71*sin(theta)+.24-.89*sq(age)));
 `,
    `
 col=mix(vec3(1.83,.42,.16),tint+.61,seed.y);
 opacity=sq(st.x)*(.28+.67*seed.x)*smoothstep(-1.81,-1.62,point3.y);
 `,
  );
  fx.disk(
    `pos=vec3(q*2.34,.061);`,
    `
 float wave=sat((p-.436)/.53);
 float noise=fbm(q*6.);
 float ring=r-.09-.85*(1.-pow(1.-wave,2.))+.047*(noise-.5);
 col=mix(tint,vec3(.72,.21,1.),wave)+.28;
 opacity=pulse(.436,.485,.534,.83)*(bell(ring,.004)+.49*bell(ring+.027,.023))*
 smoothstep(.22,.74,noise)*smoothstep(-1.75,-1.25,point3.y);
 `,
  );
  fx.flare(
    `pos.z=.23;radius=vec2(1.43,1.72);`,
    `
 float hit=pulse(.42,.453,.47,.536)+.31*pulse(3.07,3.145,3.16,3.37);
 col=tint*2.1+vec3(.6,.33,.55);
 opacity=(.12*pulse(.174,.245,.268,.36)+hit)*(1.23*glint(spin(-${cutAngle})*q)+.29*bell(length(q*vec2(2.,1.)),.45));
 `,
  );
  return fx.finish();
}
