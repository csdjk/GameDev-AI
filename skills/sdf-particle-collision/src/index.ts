import type * as Three from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { fieldInput, type FieldHost } from "../../../website/rendering/field-input";
import { ParticleWorld, FLOOR_Y, STEP_HZ, REPLAY_TICKS, type Settings } from "./physics";

type Host = FieldHost & { THREE: typeof Three; scene: Three.Scene; camera: Three.PerspectiveCamera; renderer?: Three.WebGLRenderer; lang?: "zh" | "en" };
type Values = Record<string, string | number | boolean>;
const finite = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

// Keep the studio material, IBL, direct lights and shadows. Add the painted
// traces and contact waves in local space so a hit follows a dragged object.
const waves = /* glsl */ `
  uniform vec4 impacts[16];
  uniform vec3 uColor;
  uniform float stamp;
  varying vec3 site;
  float lobe(float x, float w){x/=w;return exp(-x*x);}
  float echoes(vec3 q){
    float sum=0.;
    for(int i=0;i<16;i++){
      float age=stamp-impacts[i].w;
      float d=length(q-impacts[i].xyz);
      float ring=lobe(d-age*1.24,.012+.054*age);
      float rebound=lobe(d-age*.87,.021+.036*age)*smoothstep(.038,.15,age);
      sum+=(.71*ring+.43*rebound+.27*lobe(d,.192)+1.5*lobe(d,.074))*exp(-8.1*age);
    }
    return min(sum,2.);
  }
`;
const reactor = /* glsl */ `
  float flash=echoes(site);
  float grid=abs(fract(site.y*6.+.5)-.5);
  float line=lobe(grid,.045+.46*fwidth(grid));
  float edge=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),2.75);
  float scan=lobe(site.y-.93*sin(stamp*1.93),.053);
  totalEmissiveRadiance+=uColor*(.013+.065*line+.63*edge+.153*scan+.41*scan*line);
  float latitude=abs(fract(atan(site.z,site.x+.00001)*3.81972+.5)-.5);
  float ticks=lobe(latitude,.076)*lobe(grid,.106);
  totalEmissiveRadiance+=uColor*ticks*(.46+.96*scan);
  totalEmissiveRadiance+=vec3(2.47,.34,.026)*flash+vec3(1.21,.84,.3)*flash*flash;
`;
const landing = /* glsl */ `
  float r=length(site.xz);
  float a=atan(site.z,site.x);
  float flash=echoes(site);
  float teeth=smoothstep(.21,.42,cos(88.*a))*lobe(r-1.79,.033);
  float track=lobe(r-1.688,.008)+lobe(r-1.91,.014)+.58*lobe(r-1.254,.005);
  float broken=.58+.42*smoothstep(.64,.72,sin(6.*a+stamp*2.36));
  float insulator=smoothstep(.14,.23,cos(12.*a))*lobe(r-1.49,.021);
  totalEmissiveRadiance+=uColor*(.79*teeth+.49*track*broken+.147*lobe(r-.16,.62)+.35*flash);
  totalEmissiveRadiance+=vec3(.93,.21,.025)*(insulator+.62*flash);
`;

export function createDemo(host: Host) {
  const { THREE: T, scene, lang = "zh" } = host;
  const root = new T.Group();
  scene.add(root);
  const settings: Settings = { shape: "torus", colliderX: 0, angle: Math.PI / 9, bounce: .65, gravity: 3.5, collision: true };
  const world = new ParticleWorld();
  const geometries = {
    sphere: new T.SphereGeometry(.85, 48, 32),
    box: new RoundedBoxGeometry(1.5, 1.3, 1.1, 4, .14),
    torus: new T.TorusGeometry(.72, .24, 20, 80),
  };
  const uniforms = {
    uColor: { value: new T.Color("#67e4ff") },
    uHeight: { value: 360 }, stamp: { value: 0 },
  };
  const impacts = () => Array.from({ length:16 }, () => new T.Vector4(0,0,0,-10));
  const strikes = impacts(), ripples = impacts();
  function lightMaterial(material: Three.MeshStandardMaterial, hits: Three.Vector4[], code: string) {
    material.customProgramCacheKey = () => code;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms, { impacts:{value:hits} });
      shader.vertexShader = "varying vec3 site;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\nsite=position;",
      );
      shader.fragmentShader = waves + shader.fragmentShader.replace(
        "#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + code,
      );
    };
  }
  const solid = new T.MeshStandardMaterial({ color: 0x0a213c, metalness: .78, roughness: .29 });
  lightMaterial(solid, strikes, reactor);
  const collider = new T.Mesh<Three.BufferGeometry, Three.MeshStandardMaterial>(geometries.torus, solid);
  collider.rotation.y = settings.angle;
  root.add(collider);
  const wireMaterial = new T.MeshBasicMaterial({color:0x71edff,wireframe:true,transparent:true,opacity:.029,depthWrite:false});
  const wire = new T.Mesh<Three.BufferGeometry, Three.MeshBasicMaterial>(geometries.torus,wireMaterial);
  wire.scale.setScalar(1.001);
  collider.add(wire);

  // A slotted induction head spans the actual 1.7 × 0.9 birth aperture.
  const graphite = new T.MeshStandardMaterial({color:0x172d4a,metalness:.84,roughness:.28});
  const copper = new T.MeshStandardMaterial({color:0xaf5931,metalness:.72,roughness:.26});
  const strip = new T.MeshBasicMaterial({color:0x70efff});
  const emitterGeo = new T.BoxGeometry();
  const head = new T.InstancedMesh(emitterGeo,graphite,3);
  const vents = new T.InstancedMesh(emitterGeo,strip,13);
  const fittings = new T.InstancedMesh(emitterGeo,copper,4);
  const transform = new T.Matrix4();
  const place = (batch:Three.InstancedMesh,i:number,x:number,y:number,z:number,w:number,h:number,d:number) =>
    batch.setMatrixAt(i,transform.makeScale(w,h,d).setPosition(x,y,z));
  place(head,0,0,2.13,0,1.98,.092,1.02);
  for (let i=0;i<2;i++) {
    const s=2*i-1;
    place(head,i+1,s*.94,2.11,0,.19,.178,1.121);
    place(vents,i,s*.942,2.108,0,.024,.187,1.13);
    place(vents,i+2,0,2.061,s*.483,1.76,.041,.033);
    place(fittings,i,s*.836,2.126,0,.04,.144,1.074);
    place(fittings,i+2,s*1.041,2.121,0,.036,.165,1.067);
  }
  for (let i=0;i<9;i++) place(vents,i+4,(i-4)*.184,2.072,0,.022,.032,.86);
  root.add(head,vents,fittings);

  const floorGeo = new T.CylinderGeometry(2,2,.116,128);
  const floorMat = new T.MeshStandardMaterial({color:0x0b1525,roughness:.59,metalness:.63});
  lightMaterial(floorMat,ripples,landing);
  const floor = new T.Mesh(floorGeo,floorMat);
  floor.position.y = FLOOR_Y-.058;
  root.add(floor);
  const ringsGeo = new T.TorusGeometry(1.995,.015,8,128);
  const rim = new T.Mesh(ringsGeo,strip);
  rim.rotation.x = -Math.PI/2;
  rim.position.y = FLOOR_Y-.047;
  root.add(rim);
  const pedestal = new T.Mesh(floorGeo,graphite);
  pedestal.position.y = FLOOR_Y-.15;
  pedestal.scale.set(.935,.76,.935);
  root.add(pedestal);

  let onBody = 0, onDeck = 0;
  world.onImpact = (p,ground) => {
    const now=world.tick/STEP_HZ;
    // Keep the newest signal from each two-step interval. Avoid hundreds
    // of full-surface lights when a cloud lands simultaneously.
    if (ground) {
      if (now-ripples[onDeck].w < .016) return;
      onDeck=(onDeck+1)%ripples.length;
      ripples[onDeck].set(p.x,.058,p.z,now);
    } else {
      if (now-strikes[onBody].w < .016) return;
      const c=Math.cos(settings.angle),s=Math.sin(settings.angle);
      const x=p.x-settings.colliderX;
      onBody=(onBody+1)%strikes.length;
      strikes[onBody].set(c*x-s*p.z,p.y,s*x+c*p.z,now);
    }
  };
  const particleGeo = new T.BufferGeometry();
  const attribute = new T.BufferAttribute(world.positions, 3).setUsage(T.DynamicDrawUsage);
  particleGeo.setAttribute("position", attribute);
  const motion = new T.BufferAttribute(world.motion, 4).setUsage(T.DynamicDrawUsage);
  particleGeo.setAttribute("motion", motion);
  particleGeo.setDrawRange(0, world.count);
  const particleMat = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec4 motion;
      uniform float uHeight;
      varying vec2 axis;
      varying float stretch, hit, height, seed;
      void main() {
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vec3 velocity=mat3(modelViewMatrix)*motion.xyz;
        vec2 flow=velocity.xy+mv.xy*velocity.z/max(.5,-mv.z);
        float speed=length(flow);
        axis=speed>.001 ? flow/speed : vec2(0.,1.);
        hit=motion.w;
        height=position.y;
        seed=fract(float(gl_VertexID)*.618034);
        stretch=1.+min(5.48,speed*1.62)*(1.-.56*hit);
        gl_Position=projectionMatrix*mv;
        #ifdef WIREFRAME_VIEW
          gl_PointSize=1.;
        #else
          gl_PointSize=clamp((.026+.025*seed+.041*hit)*stretch*.5*uHeight*projectionMatrix[1][1]/max(.5,-mv.z),2.,80.);
        #endif
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 axis;
      varying float stretch, hit, height, seed;
      void main() {
        vec2 p=(gl_PointCoord-.5)*vec2(2.,-2.);
        vec2 q=vec2(dot(p,vec2(-axis.y,axis.x))*stretch,dot(p,axis));
        // Velocity-aligned streak, with a gold star at each real contact.
        float line=exp2(-13.6*q.x*q.x)*(1.-smoothstep(.18,.95,abs(q.y)))*(.59+.38*q.y);
        float core=exp2(-13.*dot(q-vec2(0.,.24),q-vec2(0.,.24)));
        float halo=exp2(-4.5*dot(q,q));
        float flare=max(0.,1.-abs(p.x)-abs(p.y)-15.*abs(p.x*p.y));
        float alpha=.83*line+.51*core+.184*halo+.74*hit*flare*flare;
        alpha*=smoothstep(-1.61,-1.42,height)*(.23+.77*smoothstep(-1.55,-.64,height));
        alpha*=1.-smoothstep(2.015,2.11,height);
        if(alpha<.005)discard;
        vec3 c=mix(uColor*.38,uColor*1.34,seed)+vec3(.004,.009,.238)*halo;
        c=mix(c,vec3(1.97,.205,.014),smoothstep(.08,.63,hit));
        float cooling=smoothstep(.016,.23,hit)*(1.-smoothstep(.21,.52,hit));
        c+=core*vec3(.28,.26,.16)*seed+vec3(.82,.37,.09)*cooling*halo;
        c+=vec3(1.46,.72,.27)*flare*flare*hit;
        gl_FragColor=vec4(c,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  particleMat.userData.previewDeformation = true;
  const particles = new T.Points(particleGeo, particleMat);
  const viewport = new T.Vector4();
  particles.onBeforeRender = renderer => {
    uniforms.uHeight.value = renderer.getCurrentViewport(viewport).w;
  };
  particles.frustumCulled = false;
  root.add(particles);
  const input=fieldInput(host,(point,local)=>{
    local.set(point.x/.92, point.y/1.09);
    return Math.abs(local.x)<1.44 && Math.abs(local.y)<1.06;
  },0,2.2);
  let restX=settings.colliderX, restAngle=settings.angle;
  // The most recent impulses can have come from a previous drag. A ring of
  // collider poses suffices to replay them, even when a second drag is paused.
  // Zero denotes the resting collider. Quantize live and saved poses alike.
  const poses=new Uint32Array(REPLAY_TICKS);
  const axisRange=.75, xResolution=20000, angleResolution=10000;
  const quarterTurn=Math.round(Math.PI/2*angleResolution);
  // Two unsigned 15-bit coordinates fit in six base-36 characters.
  const mask=0x7fff;
  let savedPath="";
  function applyPose(pose:number){
    settings.colliderX=pose ? ((pose-1)>>>15)/xResolution-axisRange : restX;
    settings.angle=pose ? (((pose-1)&mask)-quarterTurn)/angleResolution : restAngle;
  }
  function snapshot(){
    const contact=input.state.interactionState.snapshot();
    let path="",last=0;
    for(let age=Math.min(world.tick,REPLAY_TICKS);age>0;age--){
      const pose=poses[(world.tick-age)%REPLAY_TICKS];
      if(last===pose)continue;
      path+=age.toString(36).padStart(2,"0")+pose.toString(36).padStart(6,"0");
      last=pose;
    }
    return path ? contact+"~"+path : contact;
  }
  function restore(value:string){
    const [contact,path]=value.split("~");
    if(contact)input.state.interactionState.restore(contact);
    if(path && path.length<=REPLAY_TICKS*8 && !(path.length%8) && /^[0-9a-z]+$/.test(path))savedPath=path;
  }
  function positionCollider(){
    const {x,y,w}=input.field;
    const dx=T.MathUtils.lerp(restX,T.MathUtils.clamp(.92*x,-axisRange,axisRange),w);
    const yaw=T.MathUtils.lerp(restAngle,T.MathUtils.clamp(restAngle-y*1.29,-Math.PI/2,Math.PI/2),w);
    const column=Math.round((dx+axisRange)*xResolution);
    const rotation=Math.round(yaw*angleResolution)+quarterTurn;
    const pose=w ? 1+(column<<15)+rotation : 0;
    applyPose(pose);
    collider.position.x=settings.colliderX;
    collider.rotation.y=settings.angle;
    return pose;
  }
  const preroll=211;
  function replay(tick:number){
    // A paused drag is a preview, so replay the rain against the resting
    // collider first. Project the displayed frame onto the dragged shape below.
    settings.angle=restAngle;
    settings.colliderX=restX;
    onBody=onDeck=0;
    for(const hit of strikes)hit.w=-10;
    for(const hit of ripples)hit.w=-10;
    poses.fill(0);
    let end=0;
    for(let i=savedPath.length-8;i>=0;i-=8){
      const age=parseInt(savedPath.slice(i,i+2),36), pose=parseInt(savedPath.slice(i+2,i+8),36);
      if(age<=end || age>Math.min(tick,REPLAY_TICKS))break;
      if(pose && ((pose-1)>>>15 > 2*axisRange*xResolution || ((pose-1)&mask)>2*quarterTurn))break;
      for(;end<age;end++)poses[(tick-end-1)%REPLAY_TICKS]=pose;
    }
    savedPath="";
    world.replay(tick,settings,t=>applyPose(poses[t%REPLAY_TICKS]));
  }
  let loaded=false;
  return {
    ...input.state,
    interactionState:{snapshot,restore},
    homeOffset: new T.Vector3(2.18, 1.76, 7.85),
    groundY: FLOOR_Y - .195,
    set(values: Values) {
      const previousShape=settings.shape;
      if (values.shape === "sphere" || values.shape === "box" || values.shape === "torus") settings.shape = values.shape;
      collider.geometry = wire.geometry = geometries[settings.shape];
      if ("count" in values) world.count = Math.round(finite(values.count, world.count, 100, world.capacity));
      particleGeo.setDrawRange(0, world.count);
      if ("bounce" in values) settings.bounce = finite(values.bounce, settings.bounce, 0, 1);
      if ("gravity" in values) settings.gravity = finite(values.gravity, settings.gravity, .5, 8);
      if ("colliderX" in values) restX = finite(values.colliderX, restX, -.75, .75);
      if ("angle" in values) restAngle = finite(values.angle, restAngle * 180 / Math.PI, -90, 90) * Math.PI / 180;
      if (typeof values.collision === "boolean") settings.collision = values.collision;
      if (typeof values.showCollider === "boolean") collider.visible = values.showCollider;
      if(previousShape!==settings.shape || !settings.collision)for(const hit of strikes)hit.w=-10;
      positionCollider();
      if (typeof values.color === "string" && /^#[\da-f]{6}$/i.test(values.color)) uniforms.uColor.value.set(values.color);
      strip.color.copy(uniforms.uColor.value).multiplyScalar(1.43);
      if(!loaded){replay(preroll);loaded=true;}
      else world.project(settings);
      attribute.needsUpdate = motion.needsUpdate = true;
    },
    update(time: number, delta?: number) {
      if(!Number.isFinite(time))return;
      input.advance(time);
      const target=preroll+Math.floor(Math.max(0,time)*STEP_HZ+.0001);
      const still=target===world.tick || delta===0;
      if(savedPath || target<world.tick || target-world.tick>STEP_HZ || (delta===0 && world.tick!==target))replay(target);
      const pose=positionCollider();
      while(world.tick<target){
        poses[world.tick%REPLAY_TICKS]=pose;
        world.step(1/STEP_HZ,settings);
      }
      uniforms.stamp.value=world.tick/STEP_HZ;
      world.copyPositions(still && input.field.w>0 ? settings : undefined);
      attribute.needsUpdate = motion.needsUpdate = true;
    },
    metrics() {
      return lang === "zh"
        ? world.count + " 粒子 · " + (settings.collision ? "距离场碰撞" : "自由穿透")
        : world.count + " particles · " + (settings.collision ? "distance-field collision" : "pass-through");
    },
    dispose() {
      input.dispose();
      scene.remove(root);
      for (const geometry of Object.values(geometries)) geometry.dispose();
      solid.dispose(); wireMaterial.dispose(); emitterGeo.dispose();
      strip.dispose(); copper.dispose(); graphite.dispose();
      head.dispose(); vents.dispose(); fittings.dispose();
      floorGeo.dispose(); floorMat.dispose(); ringsGeo.dispose(); particleGeo.dispose(); particleMat.dispose();
    },
  };
}
