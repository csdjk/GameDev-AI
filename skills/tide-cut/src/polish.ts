import * as T from "three";
import { sweeps, releaseFrame, section, type Blade } from "../../water-strike/src/currents";
import { clamp, ease, length, random } from "./motion";
import { profile } from "./blade";
import type { Options } from "./torrent";

const V=T.Vector3;

// A thin blue reflection follows the cutting edge, including the upturned
// point. Give it a view-space width so a turn edge-on doesn't erase the cut.
export function edgeGlint(sword: T.Object3D) {
  const geometry = new T.PlaneGeometry(1, 1, 48, 1);
  const { position, uv } = geometry.attributes;
  for (let j = 0; j < position.count; j++) {
    const t = uv.getX(j), { back, width } = profile(t);
    position.setXYZ(j, length * t, back - width, 0);
  }
  const power = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { power }, transparent: true, depthWrite: false,
    side: T.DoubleSide, forceSinglePass: true, blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 st;
      void main() {
        st = uv;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        vec2 axis = modelViewMatrix[0].xy;
        vec2 side = vec2(-axis.y, axis.x) * inversesqrt(max(.00001, dot(axis,axis)));
        p.xy += side * (uv.y - .5) * .155;
        p.z += .014;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform float power;
      void main() {
        float d = abs(st.y - .5);
        float falloff = smoothstep(.02,.26,st.x) * (1.-smoothstep(.945,1.,st.x));
        vec3 c = vec3(.03,.55,1.94) * exp(-8.*d) + vec3(.81,1.14,1.28) * (1.-smoothstep(.038,.104,d));
        gl_FragColor = vec4(c, falloff * power);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.matrixAutoUpdate = mesh.frustumCulled = false;
  mesh.renderOrder = 22;
  function draw(f: number) {
    power.value = 0;
    for (const s of sweeps) {
      power.value += ease(s.start - 6, s.launch, f) * (1 - ease(s.stop, s.dissolve + 4, f));
    }
    mesh.visible = power.value > 0;
    mesh.matrix.copy(sword.matrixWorld);
    mesh.matrixWorldNeedsUpdate = true;
  }
  return { mesh, draw };
}

const shaderVert=`
  varying vec2 st;
  void main(){
    st=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;
// A short, wet steel-edge film follows the exact baked cutter from the lift
// through its release. It ends before the recovery pose, never a floating arc.
export function edgeFilm(blade: Blade, params: Options){
  const count=48,rows=10,geo=new T.PlaneGeometry(1,1,count,rows);
  const pos=geo.attributes.position as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const uniforms={strength:{value:0},phase:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms,vertexShader:shaderVert,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    fragmentShader:`
      varying vec2 st;
      uniform float strength,phase;
      void main(){
        float x=st.x,y=st.y;
        float tail=smoothstep(0.,.36,x);
        float hull=smoothstep(.30,.68,y)*(1.-smoothstep(.95,1.,y));
        float silver=exp(-pow((y-.933-.018*sin(x*12.-phase))*24.,2.));
        float veins=pow(max(0.,sin(46.*x-22.*y-phase*1.4+sin(y*10.))),6.);
        float blue=exp(-pow((y-.79)*7.,2.));
        vec3 c=vec3(.015,.23,.57)+blue*vec3(.02,.25,.36)+silver*vec3(.55,.76,.86)+veins*.13;
        float edgeFade=1.-smoothstep(.79,1.,x);
        float feather=smoothstep(.12,.66,x+(.036*sin(y*18.-phase)))*(.48+.52*edgeFade);
        float a=strength*feather*(.24*hull+.45*silver+.10*veins*hull);
        gl_FragColor=vec4(c,a);
      }`
  });
  const mesh=new T.Mesh(geo,mat);mesh.name="Blade-bound water ligament";mesh.frustumCulled=false;mesh.renderOrder=21;
  const p=new V();
  function draw(f:number){
    const i=sweeps.findIndex(s=>f>=s.start-.18&&f<s.stop+.8);
    mesh.visible=i!==-1;if(!mesh.visible)return;
    const s=sweeps[i], lift=ease(s.start-.18,s.launch+.1,f), detach=1-ease(s.stop-.4,s.stop+.8,f);
    uniforms.strength.value=lift*detach*(i===2?1:.83);uniforms.phase.value=f-s.start;
    for(let k=0;k<=count;k++){
      const x=k/count,t=Math.min(s.stop+.55,Math.max(s.start-.18,f-(1-x)*(i===2?2.1:1.6)));
      for(let j=0;j<=rows;j++){
        const y=1-j/rows;
        const heel=.46+.18*(1-x);
        blade(t, heel+(1-heel)*y, p);
        p.y+=.025*Math.sin(Math.PI*y)*params.width;
        pos.setXYZ(k+j*(count+1),p.x,p.y,p.z);
      }
    }
    pos.needsUpdate=true;
  }
  return{mesh,draw};
}

// Deposit the wake at the low edge of the moving sheet. Keep the release
// positions fixed on the floor while the wave itself continues to turn.
export function sweepWake(blade: Blade, index: number, params: Options) {
  const s = sweeps[index], columns = 112;
  const geometry = new T.PlaneGeometry(1, 1, columns, 1);
  const positions = geometry.getAttribute("position");
  const events = new T.BufferAttribute(new Float32Array(positions.count * 2), 2);
  geometry.setAttribute("contact", events);
  const p = new V(), outward = new V();
  for (let k = 0; k <= columns; k++) {
    const u = k / columns;
    const stamp = releaseFrame(index, u) + 1.15;
    section(blade, index, u, stamp, p, outward);
    const low = p.y - Math.max(0, outward.y) * (index === 0 ? 1.45 : 1.1);
    const strength = (1 - ease(.15, 1.16, low)) * ease(0, .1, u) * (1 - ease(.88, 1, u));
    outward.setY(0).normalize();
    p.addScaledVector(outward, -.58);
    for (let row = 0; row < 2; row++) {
      const j = k + row * (columns + 1), offset = row ? -1 : 1;
      positions.setXYZ(j, p.x + offset * outward.x, .028, p.z + offset * outward.z);
      events.setXY(j, stamp, strength);
    }
  }
  const uniforms = { frame: { value: 0 }, width: { value: 1 }, life: { value: 1 } };
  const material = new T.ShaderMaterial({
    uniforms, side: T.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3,
    vertexShader: `
      attribute vec2 contact;
      uniform float frame, life;
      varying vec4 wake;
      void main() {
        float age = (frame-contact.x) / life;
        wake = vec4(uv.x, uv.y*2.-1., age, contact.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float width;
      varying vec4 wake;
      void main() {
        float age = wake.z;
        float alive = wake.w * smoothstep(0.,.13,age) * (1.-smoothstep(.33,1.,age));
        float x = wake.x*32.-age*5.;
        float wave = sin(x*1.7+sin(3.1*x)) + .44*cos(4.3*x+age*9.);
        float v = (wake.y - .042*wave - .24*age) / width;
        float front = (.092 + age*.28 + .017*wave) * (.34 + .66*wake.w);
        float d = abs(v)-front;
        float film = 1.-smoothstep(-.045,.065,d);
        float edge = 1.-smoothstep(.009,.042,abs(d));
        float rip = 1.-smoothstep(.012,.042,abs(v+.11-.064*wave));
        float glint = smoothstep(-.36,.67,wave) * (edge + .47*rip);
        vec3 c = mix(vec3(.002,.039,.29), vec3(.003,.45,1.3), smoothstep(-front,front,v));
        float broken = smoothstep(-.8,.36,sin(2.5*x + wave) + .44*cos(x*5.-v*9.));
        gl_FragColor = vec4(c+glint*vec3(.78,1.1,1.2), alive*(.43*film+(.23+.24*broken)*edge+.16*glint));
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Tide sweep wake " + (index + 1);
  mesh.renderOrder = -1;
  function draw(f: number) {
    const life = (s.end - s.stop) * params.linger;
    mesh.visible = f > s.launch + 1.15 && f < s.stop + 1.15 + life;
    uniforms.frame.value = f;
    uniforms.width.value = params.width;
    uniforms.life.value = life;
  }
  return { mesh, draw };
}

// The grazing sweeps leave narrow streaks. A pair of broader fronts spreads
// out beneath the descending muzzle, fading before the recovery pose.
export function groundWake(blade: Blade, params: Options, impact: T.Vector3){
  const contacts:{center:T.Vector3,at:number,angle:number,size:number,life:number}[]=[];
  const p=new V(),n=new V(),next=new V(),radial=new V();
  const rng=random(24873);
  contacts.push(
    { center: impact, at: sweeps[2].dissolve, angle: .17, size: 1.68, life: 16 },
    { center: impact, at: sweeps[2].dissolve + 2, angle: -.32, size: 1.09, life: 17 },
  );
  for(const [i,s] of sweeps.entries()){
    for(let k=0;k<32;k++){
      const u=(k+.5)/32;const birth=releaseFrame(i,u);
      for(let j=0;j<12;j++){
        const f=birth+j*.9;
        if(f>=s.end-2)break;
        section(blade,i,u,f,p,n);
        p.addScaledVector(n,-(i===1?1.1:1.6));
        if(p.y>.18)continue;
        section(blade,i,clamp(u+.012),f,next,radial);
        const size=(i===2?.6:.34)*(.6+.55*rng());
        contacts.push({center:new V(p.x,.048,p.z),at:f,angle:Math.atan2(next.z-p.z,next.x-p.x),size,life:(i===2?12:9)+rng()*5});
        break;
      }
    }
  }
  const geometry=new T.PlaneGeometry(2,2);
  const opacity = new T.InstancedBufferAttribute(new Float32Array(contacts.length), 1);
  geometry.setAttribute("opacityScale", opacity.setUsage(T.DynamicDrawUsage));
  const mat=new T.ShaderMaterial({vertexShader:`
    attribute float opacityScale;
    varying vec2 st;
    varying float strength;
    void main(){st=uv;strength=opacityScale;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
  `,fragmentShader:`
    varying vec2 st; varying float strength;
    void main(){
      vec2 p=st*2.-1.;
      float r=length(p);
      float a=atan(p.y,p.x);
      float f=sin(a*5.+r*11.)*.055+sin(a*11.-r*17.)*.028;
      float outer=(r-.72-f)*27., inside=(r-.49+f)*33.;
      float ridge=exp(-outer*outer);
      float inner=exp(-inside*inside);
      float cut=smoothstep(-.32,.38,cos(a*2.+.4));
      gl_FragColor=vec4(vec3(.035,.38,.63)+ridge*vec3(.38,.5,.5),(.63*ridge+.23*inner)*(.24+.76*cut)*strength);
    }
  `,transparent:true,forceSinglePass:true,depthWrite:false,side:T.DoubleSide});
  const mesh=new T.InstancedMesh(geometry,mat,contacts.length);mesh.frustumCulled=false;mesh.renderOrder=1;mesh.name="Tide glancing wet contact";
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const dummy=new T.Object3D();
  function draw(f:number){
    let count=0;
    for(const d of contacts){
      const age=(f-d.at)/d.life;if(age<=0||age>=1)continue;
      dummy.position.copy(d.center);
      dummy.rotation.set(-Math.PI/2,0,-d.angle);
      const radius = d.size * (.43 + age * 1.8);
      const breadth = d.center === impact ? radius * .84 : d.size * (.13 + .17 * age) * params.spray;
      dummy.scale.set(radius, breadth, 1);
      opacity.setX(count, ease(0, .16, age) * (1 - ease(.32, 1, age)));
      dummy.updateMatrix();mesh.setMatrixAt(count++,dummy.matrix);
    }
    mesh.count=count;mesh.visible=count>0;
    if (count) opacity.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
  }
  return {mesh,draw};
}
