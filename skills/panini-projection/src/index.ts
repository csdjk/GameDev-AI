import * as T from "three";
import { brilliantCut } from "../../../website/catalog/brilliant-cut";
import type { Values } from "../../../website/catalog/data";
import { disposeStudyGroup, mesh, surface } from "../../../website/catalog/post-study-subjects";
import { fieldInput, type FieldHost } from "../../../website/rendering/field-input";

type Context = FieldHost & { scene: T.Scene; camera: T.PerspectiveCamera };

const clockwork = /* glsl */ `
  uniform float clockTime;
  uniform vec3 shuttle;
  varying vec3 worldPoint,worldNormal;
  float bell(float d,float w){d/=w;return exp(-d*d);}
  float hash(vec2 q){
    vec3 p=fract(q.xyx*vec3(.1031,.0973,.1099));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise2(vec2 q){
    vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  // Pixel coverage of the nearest seam between parallel panels.
  float joint(float x,float width){
    float d=abs(fract(x+.5)-.5);
    return 1.-smoothstep(width,width+.71*fwidth(x),d);
  }
  const vec3 ice=vec3(.026,.73,1.22);
  const vec3 bronze=vec3(1.68,.766,.171);
`;

// Parametric star field outside the observation gallery. The meridians and
// the shadow on the gas giant share the same axis as the brass orrery.
const stars = /* glsl */ `
  vec3 ray=normalize(worldPoint-cameraPosition);
  vec2 sky=vec2(atan(ray.x,-ray.z),asin(clamp(ray.y,-1.,1.)));
  float dust=noise2(sky*5.)+.39*noise2(sky*13.)+.17*noise2(sky*32.);
  vec3 col=mix(vec3(.001,.002,.016),vec3(.043,.136,.23),pow(dust*.68,3.));
  for(int i=0;i<3;i++){
    vec2 uv=sky*(78.+float(i)*53.);
    vec2 cell=floor(uv);
    float star=hash(cell);
    vec2 pt=fract(uv)-.2-.6*vec2(hash(cell+.74),hash(cell+12.));
    col+=vec3(.63,.88,1.2)*smoothstep(.924,.994,star)*bell(length(pt),.074+.023*star);
  }
  float r=length(sky-vec2(0.,.061));
  col+=vec3(.028,.17,.34)*bell(r-.099,.036);
  if(r<.098){
    vec2 q=(sky-vec2(0.,.061))/.098;
    vec3 n=vec3(q,sqrt(max(0.,1.-dot(q,q))));
    float u=n.y+.31*n.x+.097*n.z;
    float band=noise2(vec2(n.x*4.-clockTime*.19,17.*u));
    float light=clamp(dot(n,normalize(vec3(-.63,.78,.046))),0.,1.);
    col=mix(vec3(.002,.006,.03),vec3(.27,.64,.91)*(.32+band),light);
    col+=vec3(.15,.63,1.21)*pow(1.-n.z,3.);
    col+=bronze*.61*bell(u+.48,.034)*light;
  }
`;

// Clear lacquer over copper. Reflections are evaluated on the actual
// sphere normals so all five highlights follow the camera during an orbit.
const lacquer = /* glsl */ `
  vec3 n=normalize(worldNormal);
  vec3 v=normalize(cameraPosition-worldPoint);
  vec3 r=reflect(-v,n);
  float rim=pow(1.-max(0.,dot(n,v)),3.);
  vec3 col=mix(vec3(.071,.0008,.004),vec3(.99,.027,.006),smoothstep(-.65,.87,n.y-.22*n.x));
  col+=vec3(.27,.013,.003)*bell(r.y+.74,.21);
  float key=bell(r.y-.71-.036*r.z,.072)*smoothstep(.24,.58,-r.x);
  float bevel=bell(r.x-.39*r.z-.625,.068)*smoothstep(-.57,.13,r.y)*smoothstep(-.1,.52,r.z);
  col+=vec3(.22,.033,.018)*smoothstep(.17,.61,r.y);
  col+=vec3(1.9,1.49,1.08)*key+vec3(.77,1.21,1.36)*bevel*.64;
  col+=vec3(1.,.32,.12)*rim+vec3(1.35,.57,.23)*bell(r.x+.39,.053)*bell(r.y-.84,.25);
  col+=ice*rim*.53*smoothstep(.04,.76,n.x);
  col+=vec3(.094,.009,.002)*bell(r.y-.26,.019)*smoothstep(-.17,.39,r.z);
  col+=vec3(.19,.034,.011)*bell(n.y+.77,.14);
  float equator=bell(n.y+.24,.013)+bell(n.y+.17,.006);
  col=mix(col,bronze*(.33+.37*n.y+.29*key),.65*equator);
  col+=vec3(.21,.32,.43)*bell(r.z+.47,.08)*smoothstep(.18,.8,n.y);
`;

// Leverage the identical angular arrangement for contact shadows and the
// soft mirror images in the brushed floor. No second scene render is needed.
const deck = /* glsl */ `
  vec2 q=worldPoint.xz;
  vec3 v=normalize(cameraPosition-worldPoint);
  vec3 reflected=vec3(-v.x,v.y,-v.z);
  vec3 col=mix(vec3(.008,.018,.038),vec3(.034,.076,.107),.5+.5*cos(q.x*2.12));
  float tile=hash(floor(q*vec2(1.,.77)));
  col*=.74+.31*tile+.056*noise2(q*vec2(51.,7.));
  float seam=max(joint(q.x,.0045),joint(q.y/1.3,.0045));
  col+=vec3(.021,.043,.067)*seam;
  float x=abs(q.x);
  float guide=bell(x-2.66,.018)+.76*bell(x-2.73,.008);
  float lane=bell(x-3.61,.091)+.54*bell(x-1.07,.007);
  col+=ice*(guide*.61+lane*.35+.17*bell(x-2.66,.122));
  float stripe=max(.0,cos(2.924*(q.y+.92)));
  col+=vec3(.06,.23,.37)*pow(stripe,2.)*bell(x-3.5,1.37);
  col+=bronze*.29*bell(x-.88,.017)*smoothstep(.14,.23,fract(q.y*3.49));
  for(int i=0;i<5;i++){
    float a=(float(i)-2.)*(abs(float(i)-2.)>1.5?.462512:.488692);
    vec2 center=vec2(4.*sin(a),4.4-4.*cos(a));
    float r=length(q-center);
    col*=.32+.68*smoothstep(.19,.63,r);
    col+=ice*(.49*bell(r-.426,.009)+.076*bell(r-.441,.139));
    vec3 dir=vec3(center.x,-.32,center.y)-worldPoint;
    float dist=length(cross(dir,reflected));
    col+=vec3(.109,.013,.009)*bell(dist,.34)*smoothstep(0.,1.,dot(dir,reflected));
  }
  float nearest=min(abs(x-1.88),abs(x-3.194));
  float soft=bell(nearest,.226)*(.52+.48*noise2(q*vec2(3.,27.)));
  col+=ice*.034*soft;
  float track=length(q-vec2(0.,4.4));
  col+=ice*(.21*bell(track-2.86,.018)+.24*bell(track-2.75,.008));
  float wake=length(q-shuttle.xz);
  col+=ice*.53*bell(wake,.322);
  float angle=atan(q.x,4.4-q.y);
  float pulse=.5+.5*cos(116.*angle);
  col+=bronze*(.22+.68*pulse)*bell(track-2.61,.023)*smoothstep(-.1,.23,cos(angle));
  col+=ice*(.27+.42*pulse)*bell(track-2.97,.009)*bell(wake,.69);
  col+=ice*.08*bell(wake-.33,.052);
  col+=vec3(.069,.17,.196)*pow(1.-min(1.,abs(v.y)),4.);
`;

export function createDemo(host: Context) {
  const { scene, camera } = host;
  const hall = new T.Group();
  hall.name = "Orbital observatory";
  scene.add(hall);
  const uniforms = { clockTime:{value:0}, shuttle:{value:new T.Vector3()} };
  function finish(shader:string) {
    return new T.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 worldPoint,worldNormal;
        void main(){
          vec4 local=vec4(position,1.);
          #ifdef USE_INSTANCING
            local=instanceMatrix*local;
          #endif
          vec4 p=modelMatrix*local;
          worldPoint=p.xyz;
          worldNormal=mat3(modelMatrix)*normal;
          gl_Position=projectionMatrix*viewMatrix*p;
        }
      `,
      fragmentShader: clockwork+`
        void main(){
          ${shader}
          gl_FragColor=vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }
  const sky=finish(stars);
  sky.side=T.BackSide;
  const dome=mesh(hall,new T.SphereGeometry(31,32,24),sky);
  dome.renderOrder=1;
  const floor=mesh(hall,new T.PlaneGeometry(11.42,22),finish(deck),0,-1.5,-1);
  floor.rotation.x=-Math.PI/2;

  const slate=surface(0x10233d,.64,.285);
  const pewter=surface(0x355671,.67,.315);
  const brass=surface(0xba8648,.75,.27);
  const ceramic=surface(0x6698ae,.58,.29);
  const ice=new T.MeshBasicMaterial({color:new T.Color(.038,.676,1.28)});
  const pearl=new T.MeshBasicMaterial({color:new T.Color(1.98,1.76,1.16)});
  const gold=new T.MeshBasicMaterial({color:new T.Color(1.96,.93,.27)});
  const cube=new T.BoxGeometry();
  const cylinder=new T.CylinderGeometry(1,1,1,56);
  const oblong=new T.CylinderGeometry(.86,1,1,56);
  const orb=new T.SphereGeometry(1,64,40);
  const torus=new T.TorusGeometry(1,.018,9,112);
  const batches=new Map<T.BufferGeometry,Map<T.Material,T.Matrix4[]>>();
  const part=new T.Object3D();
  function place(geometry:T.BufferGeometry, material:T.Material, x:number,y:number,z:number,
    w:number,h:number,d:number,rz=0,rx=0) {
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.rotation.set(rx,0,rz);
    part.updateMatrix();
    if (!batches.has(geometry)) batches.set(geometry,new Map());
    const materials=batches.get(geometry)!;
    if (!materials.has(material)) materials.set(material,[]);
    materials.get(material)!.push(part.matrix.clone());
  }
  const box=(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,angle=0) =>
    place(cube,mat,x,y,z,w,h,d,angle);
  const post=(mat:T.Material,x:number,y:number,z:number,r:number,h:number) =>
    place(cylinder,mat,x,y,z,r,h,r);
  const ring=(mat:T.Material,x:number,y:number,z:number,r:number,axis=0) =>
    place(torus,mat,x,y,z,r,r,r,0,axis);

  // Deep parallel ribs provide straight verticals and long horizontal
  // sight lines. Gaps in the canopy reveal the star field above the hall.
  for(const s of [-1,1]){
    box(slate,s*5.18,-1.07,-1,.54,.86,22);
    box(pewter,s*5.04,-.59,-1,.42,.09,22);
    box(ice,s*4.94,-.54,-1,.082,.036,22);
    box(slate,s*3.94,2.87,-1,2.66,.21,22);
    box(slate,s*2.92,2.54,-1,.42,.34,22);
    box(brass,s*2.63,2.46,-1,.098,.24,22);
    box(pearl,s*2.51,2.45,-1,.053,.058,22);
    box(pewter,s*1.09,2.94,-1,.17,.22,22);
    box(ice,s*.98,2.94,-1,.053,.036,22);
    for(let i=-2;i<7;i++){
      const z=2.56-i*2.15;
      box(slate,s*5.04,1.12,z,.44,3.41,.168);
      box(pewter,s*4.814,1.04,z,.046,2.94,.088);
      const x=s*3.67;
      box(slate,x,.28,z,.41,3.43,.39);
      box(pewter,x,.19,z+.213,.365,2.71,.085);
      box(ceramic,x,.22,z+.26,.17,2.52,.045);
      box(ice,x-s*.156,.24,z+.27,.032,2.42,.047);
      box(ice,x-s*.226,.24,z-.089,.019,2.24,.214);
      box(brass,x+s*.136,.21,z+.274,.047,2.23,.072);
      box(pewter,x-s*.14,-1.29,z,.79,.39,.74);
      box(slate,x,-1.06,z,.58,.32,.57);
      box(ice,x,-.901,z,.591,.03,.59);
      box(brass,x,-.817,z,.536,.115,.54);
      box(slate,x,1.69,z,.56,.47,.61);
      box(gold,x,1.534,z,.587,.027,.62);
      box(pewter,x-s*.47,2.165,z,.484,1.72,.51,s*.842);
      box(pearl,x-s*.54,2.188,z+.27,.066,1.51,.055,s*.842);
      box(slate,x-s*.38,2.41,z,.67,1.44,.4,s*.84);
      box(pewter,s*1.36,2.79,z,2.77,.264,.24);
      box(ceramic,s*1.73,2.644,z,1.48,.035,.216);
      for(let j=0;j<3;j++)box(gold,x-s*.316,-1.24+j*.069,z+.39,.16,.018,.017);
    }
  }

  // A mechanical iris around the far aperture. Its thin, interrupted
  // minutes scale stays still to make lens distortion easy to compare.
  for(const r of [1.54,1.68,1.86,2.17])ring(r===1.68?ice:brass,0,.75,-8.42,r);
  for(let j=0;j<96;j++){
    const major=j%8===0, a=j*Math.PI/48, r=major?1.984:1.96;
    box(major?pearl:pewter,-r*Math.sin(a),.75+r*Math.cos(a),-8.45,
      major?.073:.036,major?.32:.125,.092,a);
  }
  for(let j=0;j<24;j++){
    const a=j*Math.PI/12;
    box(slate,-2.38*Math.sin(a),.75+2.38*Math.cos(a),-8.68,.62,.87,.46,a);
    box(brass,-2.31*Math.sin(a),.75+2.31*Math.cos(a),-8.39,.58,.088,.097,a);
  }

  // Leave the red silhouettes uninterrupted. Each exhibit subtends the
  // same angle at the home camera, independently of its distance to center.
  const copper=finish(lacquer);
  const homeDistance=4.4;
  for (const angle of [-53,-28,0,28,53]) {
    const phi=T.MathUtils.degToRad(angle);
    const x=4*Math.sin(phi), z=homeDistance-4*Math.cos(phi);
    post(slate,x,-1.438,z,.38,.122);
    post(ice,x,-1.36,z,.366,.034);
    place(oblong,pewter,x,-1.277,z,.34,.142,.34);
    post(brass,x,-1.19,z,.31,.063);
    post(slate,x,-.956,z,.227,.435);
    for(let j=0;j<16;j++){
      const a=j*Math.PI/8;
      post(j%4===0?ice:pewter,x+.23*Math.sin(a),-.989,z+.23*Math.cos(a),.018,.31);
    }
    post(ice,x,-.794,z,.253,.064);
    post(brass,x,-.755,z,.286,.028);
    post(slate,x,-.719,z,.309,.047);
    post(pearl,x,-.681,z,.26,.029);
    ring(ice,x,-.656,z,.291,Math.PI/2);
    place(orb,copper,x,-.32,z,.33,.33,.33);
  }
  const instances:T.InstancedMesh[]=[];
  for (const [geometry,materials] of batches) for(const [material,matrices] of materials) {
    const batch=new T.InstancedMesh(geometry,material,matrices.length);
    matrices.forEach((m,i)=>batch.setMatrixAt(i,m));
    batch.computeBoundingSphere();
    instances.push(batch);
    hall.add(batch);
  }

  const trolley = new T.Group();
  hall.add(trolley);
  const bearing=mesh(trolley,torus,gold);
  bearing.scale.set(.224,.224,.519);
  const gimbal=mesh(trolley,torus,ice);
  gimbal.scale.set(.182,.182,.391);
  const gem=mesh(trolley,brilliantCut().center().scale(.099,.099,.099),new T.MeshStandardMaterial({
    color:0x0efddd,emissive:0x00454e,metalness:.77,roughness:.22,flatShading:true,
  }));
  const sled=mesh(trolley,cylinder,slate,0,-.249,0);
  sled.scale.set(.226,.049,.226);
  const track=mesh(trolley,torus,ice,0,-.28,0);
  track.rotation.x=Math.PI/2;
  track.scale.setScalar(.218);

  const collar=mesh(trolley,cylinder,brass,0,-.303,0);
  collar.scale.set(.177,.039,.177);
  const turbine=mesh(trolley,cylinder,ice,0,-.331,0);
  turbine.scale.set(.128,.028,.128);

  const parameters:T.Vector2=scene.userData.paniniParameters;
  let horizontalFov=120, animated=true;
  // Invert the same lens mapping for the rail as for the image. Clicking
  // an outer exhibit at 145 degrees still places the gimbal under the cursor.
  const input=fieldInput(host,(_world,local,screen)=>{
    const d=parameters.x;
    const half=T.MathUtils.degToRad(horizontalFov/2);
    const edge=Math.cos(half);
    const fit=(1+d)*edge/(d+edge);
    const x=screen.x*Math.tan(half)*T.MathUtils.lerp(1,fit,parameters.y)/(1+d);
    const c=(Math.sqrt(1+(1-d*d)*x*x)-d*x*x)/(1+x*x);
    local.set(Math.sign(x)*Math.acos(T.MathUtils.clamp(c,0,1)),0);
    return screen.y<-.075 && screen.y>-.956 && c>0;
  },0,2.08);
  function updateLens(){
    const vertical=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(horizontalFov)/2)/camera.aspect));
    if(camera.fov!==vertical){camera.fov=vertical;camera.updateProjectionMatrix();}
  }
  return {
    ...input.state,
    homeOffset:new T.Vector3(0,0,homeDistance),
    set(values:Values){
      horizontalFov=Number(values.fov);
      animated=values.motion!==false;
      parameters.set(values.enabled===false?0:Number(values.distance),Number(values.crop));
      updateLens();
    },
    update(time:number){
      input.advance(time);
      updateLens();
      const t=animated?time:0;
      const sweep=T.MathUtils.degToRad(Math.min(57,horizontalFov*.4));
      const phi=T.MathUtils.lerp(sweep*Math.sin(t*.72),input.field.x,input.field.w);
      trolley.position.set(2.81*Math.sin(phi),-.866+.038*Math.sin(t*2.72),homeDistance-2.81*Math.cos(phi));
      bearing.rotation.set(.31,.45+t*1.28,.4);
      gimbal.rotation.set(1.22+t*1.82,.53,-.28);
      gem.rotation.set(t*.49,t*1.51,.32);
      uniforms.shuttle.value.copy(trolley.position);
      uniforms.clockTime.value=t;
    },
    dispose(){
      input.dispose();
      for(const batch of instances)batch.dispose();
      disposeStudyGroup(hall);
    },
  };
}
