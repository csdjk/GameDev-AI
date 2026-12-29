import * as T from "three";
import { PI, sin, cos, ease, random } from "./motion";
import { aboveLake } from "./surface";
import { brine } from "./brine";
import type { Options } from "./torrent";

// World-space contacts. The lake compositor projects these very same
// origins, so the highlights and the expanding wavefronts stay registered.
export const impacts = [
  {
    at: 1.475,
    origin: new T.Vector3(0.048, -2.209, 4.346),
    size: 0.64,
    bias: 0.62,
  },
  {
    at: 1.509,
    origin: new T.Vector3(-1.017, -2.205, 4.45),
    size: 1.11,
    bias: 0.68,
  },
  {
    at: 1.555,
    origin: new T.Vector3(-2.97, -2.49, 4.16),
    size: 1.25,
    bias: -0.29,
  },
  {
    at: 1.597,
    origin: new T.Vector3(-4.83, -2.16, 2.86),
    size: 0.87,
    bias: -0.71,
  },
  {
    at: 3.749,
    origin: new T.Vector3(-0.012, -2.361, 5.458),
    size: 0.84,
    bias: -0.13,
  },
  {
    at: 4.548,
    origin: new T.Vector3(-3.18, -2.167, 4.03),
    size: 0.85,
    bias: -0.49,
  },
  {
    at: 4.706,
    origin: new T.Vector3(-1.05, -2.711, 8.853),
    size: 0.54,
    bias: 0.39,
  },
  {
    at: 5.121,
    origin: new T.Vector3(2.63, -2.45, 3.48),
    size: 0.48,
    bias: 0.82,
  },
  {
    at: 5.104,
    origin: new T.Vector3(4.23, -2.35, 5.65),
    size: 1.62,
    bias: -0.59,
  },
  {
    at: 5.193,
    origin: new T.Vector3(4.36, -2.36, 5.14),
    size: 1.84,
    bias: -0.53,
  },
  {
    at: 5.431,
    origin: new T.Vector3(3.29, -2.61, 5.54),
    size: 1.52,
    bias: -0.62,
  },
  {
    at: 4.562,
    kind: "glide",
    origin: new T.Vector3(-3.826, -2.154, 4.24),
    size: 0.417,
    bias: 0.51,
  },
  {
    at: 4.633,
    kind: "glide",
    origin: new T.Vector3(-2.776, -2.276, 5.02),
    size: 0.567,
    bias: 0.78,
  },
  {
    at: 4.695,
    kind: "glide",
    origin: new T.Vector3(-1.59, -2.318, 5.237),
    size: 0.521,
    bias: 0.64,
  },
  {
    at: 4.75,
    kind: "glide",
    origin: new T.Vector3(-0.612, -2.303, 5.375),
    size: 0.382,
    bias: 0.57,
  },
  {
    at: 5.117,
    origin: new T.Vector3(2.91, -2.33, 5.47),
    size: 1.12,
    bias: 0.63,
  },
  {
    at: 4.648,
    kind: "rebound",
    origin: new T.Vector3(-5.945, -2.098, 3.21),
    size: 0.237,
    bias: 0.34,
  },
  {
    at: 4.718,
    kind: "rebound",
    origin: new T.Vector3(-5.258, -2.286, 4.79),
    size: 0.363,
    bias: 0.881,
  },
  {
    at: 4.798,
    kind: "rebound",
    origin: new T.Vector3(-4.184, -2.329, 5.39),
    size: 0.319,
    bias: 0.872,
  },
  {
    at: 4.866,
    kind: "rebound",
    origin: new T.Vector3(-3.231, -2.422, 5.92),
    size: 0.217,
    bias: 0.581,
  },
];

// A water bead is pinched at its trailing end. The little rim and the
// caustic on the lower hemisphere remain readable as the spray turns.
export function beads(count: number) {
  const geometry = new T.SphereGeometry(1, 16, 12);
  const material = new T.ShaderMaterial({
    vertexShader: `
      varying vec3 N,flight;
      varying float size;
      void main(){
        vec3 p=position;
        vec3 l2=vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz));
        size=sqrt(l2.x);
        flight=normalMatrix*instanceMatrix[1].xyz*inversesqrt(max(.00000001,l2.y));
        float stretch=clamp((sqrt(l2.y)/max(.00001,size)-1.)*.482,0.,1.);
        float taper=.107+.23*stretch;
        float w=.932+taper*p.y;
        p.xz*=w;
        // Differentiate the tapered profile before applying the non-uniform stretch.
        vec3 n=vec3(normal.x,w*p.y-taper*(1.-p.y*p.y),normal.z);
        N=normalMatrix*(mat3(instanceMatrix)*(n/max(l2,vec3(.00000001))));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 N,flight;
      varying float size;
      void main(){
        vec3 n=normalize(N);
        float f=abs(n.z);
        vec3 sun=normalize(vec3(-.485+.171*flight.x,.781+.078*flight.z,.439+.118*flight.y));
        float up=dot(n,sun);
        float lead=dot(n,flight);
        float curl=flight.y*n.x-flight.x*n.y;
        float a=up+.19*curl+.227*lead*lead;
        vec3 deep=vec3(.004,.056,.168),clear=vec3(.012,.452,.812);
        vec3 bright=vec3(.757,.974,1.);
        float halfmoon=abs(f-.54-.212*lead-.169*curl);
        vec3 c=mix(clear,deep,smoothstep(-.184,.748,a));
        c=mix(c,vec3(.237,.813,.943),1.-smoothstep(-.512,-.224,a));
        c=mix(c,bright,(1.-smoothstep(.032,.23,halfmoon))*(1.-smoothstep(-.097,.314,a)));
        c=mix(c,vec3(.047,.583,.921),smoothstep(.561,.717,a));
        c=mix(c,vec3(.371,.847,1.),smoothstep(.687,.729,a));
        c=mix(c,vec3(.821,.97,1.),smoothstep(.718,.803,a));
        c=mix(c,vec3(1.),smoothstep(.807,.834,a));
        float pearl=dot(n,normalize(vec3(-.253,.316,.912)+.188*flight));
        c=mix(c,vec3(.97,1.,1.),smoothstep(.956,.979,pearl));
        float rim=1.-smoothstep(.181,.377,f);
        c=mix(c,vec3(.005,.067,.202),.843*rim*(1.-smoothstep(.125,.551,a)));
        c=mix(c,vec3(.795,.927,1.),.94*(1.-smoothstep(.08,.225,f)));
        c=mix(vec3(.818,.963,1.),c,smoothstep(.008,.045,size));
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

export function breakers(contacts = impacts) {
  const group = new T.Group();
  const sheets = contacts.map(({ origin, size, bias, kind }, i) => {
    const mat = new T.ShaderMaterial({
      defines:
        kind === "rebound"
          ? { RING: 1 }
          : kind === "glide"
            ? { GLIDE: 1 }
            : size < 0.59
              ? { SKIM: 1 }
              : {},
      side: T.DoubleSide,
      uniforms: {
        elapsed: { value: 0 },
        size: { value: size },
        wind: { value: bias },
        seed: { value: i * 0.932 },
        foam: { value: 1 },
      },
      vertexShader: `
        uniform float elapsed, size, wind, seed,foam;
        varying vec2 st;
        void main(){
          st=uv;
          float a=uv.x*6.2831853;
          float t=elapsed,b=uv.y;
          float rise=1.-exp(-t*13.);
          float jump=sin(3.14159*pow(t,.74));
          float k=a+seed;
          float f=.6+.21*sin(7.*k+1.3)+.13*sin(11.*k-2.*t)+.06*cos(22.*k);
          float heavy=smoothstep(1.25,1.52,size);
          float current=sin(3.*k+1.8)+.61*cos(5.*k-1.57)+.24*sin(9.*k+1.3);
          float radius=.09+rise*(.49+.63*t+b*(.32+.57*b+.52*f+.84*t));
          float lift=1.21*jump*foam*b;
          // The first lobe flattens out while the far side still rises.
          lift*=1.+heavy*(-.063+.152*current+.25*cos(4.*k-5.*t));
          radius+=heavy*rise*(.106+.168*b)*current;
          a+=heavy*b*b*(.079*sin(4.*k+t*3.)+.122*sin(2.*k-6.*t));
          vec3 p=vec3(cos(a)*radius+wind*(rise*b*.51+t*1.1),lift-sin(a)*radius*.143,sin(a)*radius*.88);
          #if defined(RING)
            // The furthest side only receives falling drops. A small low
            // return pulse spreads radially and levels out.
            float r=rise*(.137+.989*t+.361*b+.121*f);
            p=vec3(r*cos(a),-.105*r*sin(a)+.083*jump*b,r*sin(a));
          #elif defined(GLIDE)
            float glide=t*(1.73+.5*wind);
            p.x=1.583*p.x+glide+.416*b*b;
            p.y=-.105*p.z+.307*lift*(.127+.873*max(.0,cos(a)));
            p.z*=.651;
          #elif defined(SKIM)
            p.x=p.x*1.83-.37*rise*b;
            p.y*=.633;
          #endif
          p.x+=.079*sin(5.*k+t*3.+5.*b)*rise*b;
          p.y+=(.009+.024*b)*cos(11.*k+b*6.-4.*t)*jump;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p*size,1.);
        }`,
      fragmentShader: `
        uniform float elapsed, seed, size;
        varying vec2 st;
        ${brine}
        float join(float a,float b,float w){
          float h=max(w-abs(a-b),0.)/w;
          return min(a,b)-.25*h*h*w;
        }
        void main(){
          float t=elapsed,b=st.y;
          float heavy=smoothstep(1.25,1.52,size);
          vec2 p=vec2(st.x*17.+heavy*(.907+seed*.177),b);
          float body=noise(p*vec2(1.9,4.)+seed+t*.42);
          float lift=noise(p*vec2(5.3,9.6)+seed-t*.93);
          float ebb=smoothstep(.21,.94,t);
          float tear=heavy*smoothstep(.19,.65,t);
          p.x+=(.126-.054*heavy)*sin(b*7.5+st.x*18.8495+t*3.)+.19*(body-.5)+.082*(lift-.5);
          p.x+=heavy*(.209*(body-.5)+.187*(lift-.5)+.04*sin(b*14.+t*7.+st.x*37.6991))*b;
          float d=b-.132-.207*body+.38*ebb;
          for(int j=-1;j<=1;j++){
            float k=floor(p.x)+float(j);
            vec2 key=vec2(mod(k,17.),seed);
            float h=.172+(.644-.264*heavy)*pow(hash(key),1.53);
            float x=p.x-k-.5-.21*(hash(key+.57)-.5);
            float y=b/h;
            x+=(hash(key-.51)-.5)*.78*y;
            float w=(.086+.068*hash(key+2.71))*(1.-.153*heavy);
            float stem=abs(x)-w*(.317+.57*pow(max(0.,1.-y),.57)+1.23*pow(max(0.,1.-y),3.4));
            float bulb=.81+heavy*(.47*hash(key+4.37)-.397);
            float bud=length(vec2(x,b-h)*vec2(.96,1.52))-bulb*w;
            float hook=join(max(stem,b-h),bud,.063);
            float pearl=length(vec2(x-.05,b-h-.14)*vec2(.88,1.41))-.53*w;
            hook+=tear*smoothstep(.43,.77,y)*(1.-smoothstep(.76,1.09,y))*(.016+.107*hash(key-2.34));
            pearl+=heavy*(.14*hash(key+.29)+.004);
            d=join(d,min(hook,pearl)+.22*ebb,.112-.026*heavy);
          }
          float n=ridge(vec2(st.x*31.,b*3.31-t*2.),t*2.);
          float chip=noise(vec2(61.*st.x,6.*b)+n*2.+seed);
          d+=.05*(lift-.5)+.051*(chip-.5);
          d=max(d,.3*(.66*n+.34*chip+.51*ebb-.838));
          d=max(d,heavy*.36*(.52*chip+.48*n+.241*tear-.749)-.24*(1.-heavy));
          #ifdef RING
            d=abs(b-.42+.091*chip)-.18+.16*ebb+.103*(n-.5);
            d=max(d,(chip-.642)*.28);
          #endif
          #ifdef GLIDE
            float side=sin(st.x*6.2831853+.734);
            d=max(d,.011*side+.106*(chip-.51)+.174*ebb-.044);
          #endif
          vec3 col=mix(blue,glass,smoothstep(.13,.56,n));
          col=mix(col,ink,cut(chip-b*.28,.72));
          col=mix(col,lake,cut(chip+.33*b,.83));
          col=mix(col,rim,cut(d+.082*chip+.043*b,-.137));
          col=mix(col,pearl,cut(d+.087*n+.11*b,-.048));
          col=mix(col,glass,.77*heavy*cut(.62*chip+.38*lift+.37*(1.-b)-.51*b,.913));
          col=mix(col,mix(ink,navy,.34*heavy),cut(d,-.015+heavy*.006));
          col=mix(col,pearl,line(b-.021-.046*n,.043));
          col=mix(col,lake,.62*(1.-smoothstep(.006,.049,b)));
          if(d>.006||t<.001)discard;
          gl_FragColor=vec4(pow(col,vec3(2.2)),1.);
        }`,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 232, 12), mat);
    group.add(mesh);
    mesh.position.copy(origin);
    mesh.frustumCulled = false;
    return mesh;
  });
  const rand = random(7773),
    jets = contacts.flatMap(({ origin, size, at, bias, kind }) =>
      Array.from({ length: Math.min(176, Math.ceil(146 * size)) }, () => {
        const a = 2 * PI * rand(),
          f = 0.14 + 0.86 * rand(),
          r = 1 + rand() * 3.25;
        const p = origin
          .clone()
          .add(
            new T.Vector3(cos(a) * 0.52, 0, sin(a) * 0.52).multiplyScalar(
              size * f,
            ),
          );
        const v = new T.Vector3(
          cos(a) * r + bias * 2.17,
          1.06 + 3.84 * f + rand() * 0.67,
          sin(a) * r,
        ).multiplyScalar(Math.sqrt(size));
        const small = kind === "rebound",
          clip = kind === "glide";
        if (small || clip) {
          p.y -= aboveLake(p.y, p.z);
          v.x = clip ? v.x * 1.385 + 1.159 : v.x * 0.534;
          v.y *= clip ? 0.531 : 0.422;
          v.z *= small ? 0.718 : 1;
        }
        const birth = at + rand() * (small ? 0.191 : clip ? 0.145 : 0.108);
        return {
          p,
          v,
          birth,
          s:
            (0.006 + (0.022 + 0.031 * rand()) * rand() ** 2) *
            (small ? 0.397 : clip ? 0.731 : 1),
          life: v.y / 6.74,
        };
      }),
    );
  const drops = beads(jets.length);
  group.add(drops);
  const pellet = new T.Object3D(),
    dir = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  function draw(t: number, params: Options) {
    for (const [i, m] of sheets.entries()) {
      const dt = (t - contacts[i].at) / (0.46 * Math.sqrt(contacts[i].size));
      m.visible = dt > 0 && dt < 1;
      m.material.uniforms.elapsed.value = dt;
      m.material.uniforms.foam.value = params.foam;
    }
    let j = 0;
    for (const { p, v, birth, s, life } of jets) {
      const dt = t - birth;
      if (dt <= 0 || dt >= life) continue;
      const k = s * ease(0, 0.055, dt) * (1 - ease(life * 0.44, life, dt));
      dir.copy(v);
      dir.x *= params.spray;
      dir.z *= params.spray;
      pellet.position.copy(p).addScaledVector(dir, dt);
      pellet.position.y -= 6.74 * dt * dt;
      if (aboveLake(pellet.position.y, pellet.position.z) < -0.016) continue;
      dir.y -= 13.48 * dt;
      pellet.scale.set(k, k * (1.1 + 0.32 * dir.length()), k);
      pellet.quaternion.setFromUnitVectors(up, dir.normalize());
      pellet.updateMatrix();
      drops.setMatrixAt(j++, pellet.matrix);
    }
    drops.visible = !!j;
    drops.count = j;
    if (j) drops.instanceMatrix.needsUpdate = true;
  }
  return {
    group,
    draw,
    dispose() {
      drops.dispose();
    },
  };
}
