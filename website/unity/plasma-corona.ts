import * as T from "three";

const dynamics = /* glsl */ `
  uniform vec4 _Time, contact;
  uniform float _Speed, shock, impulse;
  mat2 spin(float angle) {
    float c=cos(angle),s=sin(angle);
    return mat2(c,s,-s,c);
  }
  // Rotate the actual orbit plane on narrow screens, keeping the long
  // axis inside the frame. The projection also works in a reflected view.
  vec3 orbit(vec3 p) {
    float aspect = projectionMatrix[1][1]/projectionMatrix[0][0];
    float roll = .32+.92*(1.-smoothstep(.61,1.46,aspect));
    p.yz=spin(.26+.05*sin(_Time.y*_Speed*3.))*p.yz;
    p.xy=spin(roll)*p.xy;
    return p;
  }
`;
const emission = /* glsl */ `
  uniform vec4 _Color;
  uniform float _Area, impulse;
  vec3 spectrum(float x) {
    vec3 blue = vec3(.1,.85,1.8)*_Color.rgb;
    vec3 amber = vec3(1.64,.4,.065)*_Color.bgr;
    return mix(blue,amber,x);
  }
  float visibility() { return 1.-smoothstep(.91,1.,_Area); }
`;

// The first strip carries the broad current. Thinner, differently pitched
// orbits cross over it. They share one indexed buffer and one draw call.
function strips(count: number, segments: number) {
  const geometry=new T.BufferGeometry();
  const vertices: number[] = [], indices: number[] = [];
  for (let i=0;i<count;i++) {
    for (let j=0;j<=segments;j++) {
      const k=vertices.length/3;
      vertices.push(j/segments,i,-1,j/segments,i,1);
      if (j<segments) indices.push(k,k+1,k+2,k+1,k+3,k+2);
    }
  }
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  return geometry;
}

const orbitVertex = /* glsl */ `
  ${dynamics}
  varying vec4 path;
  varying vec4 arc;
  void main(){
    float s=position.x, id=position.y, side=position.z;
    float t=_Time.y*_Speed;
    float a=6.2831853*s+id*4.3+t*(4.3+.26*id);
    vec2 q=vec2(cos(a),sin(a));
    float seed=fract(id*.618);
    float braid=sin(3.*a+id+6.*t);
    float height=.04*braid+.022*sin(a*5.+11.*t);
    float width=.064+.042*seed;
    float radius=1.37+.52*seed+.08*braid;
    if(id<.5) {
      radius=1.37+.048*braid;
      width=.4;
    } else {
      height+=.19*sin(a+id*4.+t*2.);
      if(id>5.5) {
        height+=.55*sin(a-id);
        radius=1.06+.16*seed;
      }
    }
    vec3 p=orbit(vec3(q.x*radius,height,q.y*radius));
    float pull=exp(-2.*length(normalize(p)-contact.xyz))*contact.w;
    p*=1.-.17*contact.w+.12*impulse;
    p+=contact.xyz*.63*pull;
    vec3 normal=orbit(vec3(q.x,0.,q.y));
    vec4 eye=modelViewMatrix*vec4(.5*p,1.);
    vec3 radial=mat3(modelViewMatrix)*normal;
    if (id>.5) {
      // Face thin ribbons toward the camera, even across the near side.
      vec2 tangent=(mat3(modelViewMatrix)*orbit(vec3(-q.y,0.,q.x))).xy;
      radial=vec3(normalize(vec2(tangent.y,-tangent.x)+.00001),0.)*length(radial);
    }
    eye.xyz+=.5*side*width*radial;
    gl_Position=projectionMatrix*eye;
    vec3 offset=mat3(modelViewMatrix)*p;
    float separation=length(cross(normalize(modelViewMatrix[3].xyz),offset))/length(modelViewMatrix[0].xyz);
    path=vec4(side,s,id,seed);
    arc=vec4(q.x,q.y,pull,separation);
  }
`;
const orbitFragment = /* glsl */ `
  ${emission}
  uniform sampler2D _NoiseTex;
  uniform vec4 _Time;
  uniform float _Speed;
  varying vec4 path;
  varying vec4 arc;
  void main(){
    float x=path.x, id=path.z;
    float t=_Time.y*_Speed;
    float hot=smoothstep(-.46,.48,arc.x+.12*arc.y);
    vec3 color=spectrum(hot);
    float alpha;
    if (id<.5) {
      // Periodic angular coordinates eliminate the UV cut across the ring.
      vec2 q=vec2(cos(path.y*6.2831853),sin(path.y*6.2831853));
      float cloud=texture2D(_NoiseTex,q*.62+x*.75+t*.5).r;
      float fine=texture2D(_NoiseTex,q*1.8+x*3.+cloud*.21-t).r;
      float thread=texture2D(_NoiseTex,q*4.2+x*6.+fine*.17+2.*t).r;
      float y=x+.24*(cloud-.5)+.068*(fine-.5);
      float flame=exp(-4.2*abs(y))*(.03+cloud*.58+fine*.48)*(.18+1.37*thread);
      float laces=sin(52.*y+fine*2.+cloud*3.);
      flame*=.78+.41*laces;
      float line=exp(-32.*abs(y));
      alpha=(flame+.79*line)*(.17+.79*abs(arc.x))*(1.-smoothstep(.6,1.,abs(x)));
      color+=vec3(.88,.76,.65)*line*max(.3,thread+.4);
    } else {
      float head=smoothstep(.07,.63,path.y)*(1.-smoothstep(.83,.99,path.y));
      float spark=exp(-96.*abs(path.y-.84));
      float d=abs(x);
      float aa=clamp(.56*fwidth(x),.012,.43);
      float edge=exp(-d/(.03+aa))*.047/(.03+aa)+.096*exp(-4.*d);
      alpha=(edge+.3*spark*exp(-d*3.))*head*(.68+.59*path.w);
      color+=spark*vec3(1.1,1.14,.91);
    }
    gl_FragColor=vec4(color*alpha*visibility()*smoothstep(.24,.56,arc.w)*(1.3+.56*impulse+arc.z),1.);
    #include <colorspace_fragment>
  }
`;


// Local light scattered by the plasma. Size the halo in world units so
// it follows focus, camera zoom and off-centre compositions.
const hazeVertex = /* glsl */ `
  varying vec2 cell;
  void main() {
    vec4 origin=modelViewMatrix[3];
    cell=position.xy*3.35;
    origin.xy+=cell*length(modelViewMatrix[0].xyz)*.5;
    gl_Position=projectionMatrix*origin;
  }
`;
const hazeFragment = /* glsl */ `
  ${emission}
  uniform sampler2D _NoiseTex;
  uniform vec4 _Time;
  uniform float _Speed, shock;
  varying vec2 cell;
  void main() {
    float r=length(cell);
    vec2 n=cell/max(.01,r);
    float t=_Time.y*_Speed;
    float a=texture2D(_NoiseTex,.54*cell+.21*n+vec2(.1*t,.15*t)).r;
    float b=texture2D(_NoiseTex,1.16*cell+.57*n+.18*a-.13*t).r;
    float spoke=texture2D(_NoiseTex,1.6*n+.035*a+vec2(.17*t,0.)).r;
    float mist=(.38+a)*(b+.19);
    float fade=1.-smoothstep(1.53,3.34,r);
    float side=smoothstep(-.47,.62,n.x-.38*n.y);
    vec3 light=spectrum(side);
    float beam=pow(max(0.,spoke-.27),3.)*(.068+.32*impulse);
    float air=exp(-2.8*abs(r-.98))*(mist*.105+.033)+.008;
    float glare=exp(-13.*abs(r-1.))*mist*.4;
    vec3 color=light*(air+glare+beam)*(.66+.34*impulse);
    color+=vec3(.023,.006,.052)*mist*exp(-1.32*abs(r-1.3));
    float edge=abs(r-1.-1.52*shock*(2.-shock));
    float wave=exp(-36.*edge)+.52*exp(-12.*edge);
    color+=light*wave*pow(1.-shock,2.)*smoothstep(.0,.14,shock)*(.15+.52*mist);
    gl_FragColor=vec4(color*fade*visibility(),1.);
    #include <colorspace_fragment>
  }
`;


// Pair each bolt with a fork. Both sample the same displacement until
// the fork point. The arc lives on the sphere, not in screen coordinates.
const dischargeVertex = /* glsl */ `
  ${dynamics}
  varying vec4 bolt;
  float hash(float x) { return fract(sin(x*97.31)*8643.83); }
  float rough(float x) {
    float i=floor(x);
    return mix(hash(i),hash(i+1.),fract(x))-.5;
  }
  void main(){
    float id=floor(position.y*.5), fork=mod(position.y,2.);
    float seed=fract((id+1.)*.618);
    float t=_Time.y*_Speed;
    float cycle=-t*(1.6+seed)+id*.34+.12;
    float life=fract(cycle);
    float phase=id*17.+floor(cycle)*5.+life;
    float s=mix(position.x,.38+.62*position.x,fork);
    float envelope=sin(s*3.14159);
    float noise=rough(s*7.+phase)+.42*rough(s*21.-phase)+.21*rough(s*64.+phase);
    float forkLift=fork*position.x;
    float theta=id*2.4+t*1.2+(.85+seed*.72)*(s-.5)+.09*noise+.27*forkLift;
    float h=.91+(.22+seed*.24+.17*impulse)*envelope;
    h+=noise*.21*envelope+forkLift*(.13+.15*rough(s*22.));
    vec3 n=normalize(vec3(cos(theta),sin(theta),.37*sin(id*1.52+4.*s+t)));
    float energy=smoothstep(0.,.12,life)*(1.-smoothstep(.62,1.,life));
    n.xy=spin(.32)*n.xy;
    if (id>=7.) {
      // During a drag, several lightning leaders terminate at the contact.
      n=normalize(mix(n,contact.xyz,s)+.12*noise*envelope);
      h=1.02+envelope*(.15+.21*noise)+.27*forkLift;
      energy=contact.w;
    }
    float width=(.021+.039*seed)*(1.-.64*fork);
    vec4 eye=modelViewMatrix*vec4(.5*h*n,1.);
    vec2 radial=(modelViewMatrix*vec4(n,0.)).xy;
    eye.xy+=.5*width*normalize(radial+.0001)*position.z;
    gl_Position=projectionMatrix*eye;
    float fade=sin(position.x*3.14159);
    bolt=vec4(position.z,energy*fade*(1.-.46*fork),n.x-.52*n.y,seed);
  }
`;
const dischargeFragment = /* glsl */ `
  ${emission}
  varying vec4 bolt;
  void main() {
    float d=abs(bolt.x);
    float aa=clamp(fwidth(bolt.x)*.45,.014,.56);
    float thread=exp(-d/(.05+aa))*.105/(.05+aa);
    vec3 tint=spectrum(smoothstep(-.28,.38,bolt.z));
    vec3 light=(.75+tint)*thread+tint*.64*exp(-4.5*d);
    gl_FragColor=vec4(light*visibility()*bolt.y*(.86+1.24*impulse),1.);
    #include <colorspace_fragment>
  }
`;


// Compact flares sit on the two luminous knots and the pointer's contact.
const glintVertex = /* glsl */ `
  ${dynamics}
  varying vec2 flare;
  varying vec2 knot;
  void main() {
    float id=position.y;
    float t=_Time.y*_Speed;
    float a=3.14159*id+.18*sin(6.*t+id)-.075;
    vec3 origin=orbit(vec3(cos(a)*1.09,.018,sin(a)*1.09));
    float brightness=.55+.41*sin(id*2.2+12.*t)+.46*impulse;
    if (id>1.5) {
      origin=contact.xyz*1.035;
      brightness=1.8*contact.w;
    }
    vec4 eye=modelViewMatrix*vec4(.5*origin,1.);
    flare=vec2(position.x*2.-1.,position.z);
    eye.xy+=.5*flare*vec2(.98,.34);
    gl_Position=projectionMatrix*eye;
    knot=vec2(1.-id*.76,brightness);
  }
`;
const glintFragment = /* glsl */ `
  ${emission}
  varying vec2 flare, knot;
  void main() {
    vec2 p=abs(flare*vec2(1.,.35));
    float r=length(p);
    float beam=exp(-180.*p.y-3.2*p.x)+.45*exp(-140.*p.x-15.*p.y);
    float glow=exp(-13.*r)+.41*beam;
    float hot=2.1*exp(-46.*r)+.4*beam;
    vec3 c=spectrum(max(.0,knot.x))*glow*2.+hot;
    float fade=1.-smoothstep(.61,1.,max(abs(flare.x),abs(flare.y)));
    gl_FragColor=vec4(c*fade*visibility()*knot.y,1.);
    #include <colorspace_fragment>
  }
`;


// Radial ejecta and orbiting sparks are camera-facing quads. Advect both
// ends of each spark so its direction follows the same curve as its head.
const sparksVertex = /* glsl */ `
  ${dynamics}
  uniform vec2 viewport;
  varying vec4 dust;
  varying vec2 shape;
  void main() {
    float id=position.y+1.;
    vec3 seed=fract(id*vec3(.754878,.56984,.324718));
    float t=_Time.y*_Speed;
    float life=fract(seed.x-t*(1.1+seed.y*2.));
    float a=id*2.4-t*(1.1+seed.z);
    float h=(seed.y-.5)*1.7;
    float kick=shock*(2.-shock);
    bool eject=id<360.;
    bool burst=id<210.;
    if(burst) life=kick*(.66+.47*seed.x);
    float r=1.02+life*(.5+1.29*seed.z);
    float width=.004+.009*pow(seed.z,4.);
    float tail=width*(.5+life*3.7);
    vec3 p, motion;
    if(eject) {
      float dir=2.*seed.y-1.;
      p=vec3(cos(a),sin(a),dir);
      if (burst) {
        p+=contact.xyz*.42;
        tail+=.12*impulse*seed.x;
      }
      motion=normalize(p);
      p=motion*(r+tail*(position.x-1.));
    } else {
      a-=tail*(1.-position.x);
      p=vec3(r*cos(a),h*(.2+seed.x*.72),r*sin(a));
      motion=vec3(-sin(a),0.,cos(a));
    }
    float hot=smoothstep(-.52,.52,p.x+seed.z-.5);
    p=orbit(p);
    p=mix(p,contact.xyz,contact.w*(.27+.53*seed.y));
    vec4 eye=modelViewMatrix*vec4(.5*p,1.);
    motion=orbit(motion);
    vec2 dir=(modelViewMatrix*vec4(motion,0.)).xy;
    vec2 crossDir=normalize(vec2(-dir.y,dir.x)+.00001);
    float pixel=2.*abs(eye.z)/(projectionMatrix[1][1]*max(viewport.y,1.));
    float amplitude=width/max(width,pixel);
    width=max(width,pixel);
    eye.xy+=width*(position.z*crossDir+(position.x-.5)*normalize(dir+.00001));
    gl_Position=projectionMatrix*eye;
    float fade=16.*life*life*(1.-life)*(1.-life);
    if (burst) fade=sin(shock*3.14159)*(2.-shock);
    dust=vec4(hot,amplitude*fade,seed.z,seed.x);
    shape=vec2(position.x,position.z);
  }
`;
const sparksFragment = /* glsl */ `
  ${emission}
  varying vec4 dust;
  varying vec2 shape;
  void main() {
    vec3 color=spectrum(dust.x)+vec3(.28,.24,.14)*dust.z;
    float fade=smoothstep(.0,.77,shape.x)*(1.-smoothstep(.72,1.,shape.x));
    float alpha=fade*exp(-6.*shape.y*shape.y)*dust.y*(.4+1.7*dust.w);
    gl_FragColor=vec4(color*alpha*visibility()*(1.+impulse),1.);
    #include <colorspace_fragment>
  }
`;


export function makeCorona(surface:T.Mesh, u:T.ShaderMaterial["uniforms"]) {
  const viewport={ value:new T.Vector2() };
  const parts: T.Mesh<T.BufferGeometry,T.ShaderMaterial>[]=[];
  function layer(geometry:T.BufferGeometry, vertexShader:string, fragmentShader:string, order:number) {
    const material=new T.ShaderMaterial({
      uniforms: { viewport, _Time:u._Time, _Speed:u._Speed, _Color:u._Color, _Area:u._Area,
        _NoiseTex:u._NoiseTex, contact:u.contact, shock:u.shock, impulse:u.impulse },
      transparent:true, depthWrite:false, side:T.DoubleSide, forceSinglePass:true,
      blending:T.AdditiveBlending, vertexShader, fragmentShader
    });
    const mesh=new T.Mesh(geometry,material);
    geometry.boundingSphere=new T.Sphere(new T.Vector3(),1.68);
    mesh.userData.studyBackdrop=true;
    mesh.renderOrder=order;
    surface.add(mesh);
    parts.push(mesh);
    return mesh;
  }
  layer(new T.PlaneGeometry(2,2),hazeVertex,hazeFragment,-5);
  layer(strips(9,176),orbitVertex,orbitFragment,4000);
  const sparks=layer(strips(1250,1),sparksVertex,sparksFragment,4001);
  sparks.onBeforeRender=renderer=>{ renderer.getDrawingBufferSize(viewport.value); };
  layer(strips(24,104),dischargeVertex,dischargeFragment,4002);
  layer(strips(3,1),glintVertex,glintFragment,4003);
  return {
    dispose() {
      for(const mesh of parts) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
