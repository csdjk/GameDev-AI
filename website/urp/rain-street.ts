import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Reflector } from "three/addons/objects/Reflector.js";

// All dimensions are relative to the paving, including the mirrored pass.
export function rainStreet(root:T.Group, plane:T.Mesh, rain:T.LineSegments) {
  const street=new T.Group();
  street.position.y=plane.position.y;
  street.add(rain);
  root.add(street);
  let seed=231;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const pose=new T.Object3D();
  const masonry=new T.MeshStandardMaterial({roughness:.74,envMapIntensity:.32});
  masonry.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 vStone;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nvStone=(instanceMatrix*vec4(position,1.)).xyz;");
    shader.fragmentShader="varying vec3 vStone;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      float grain=fract(52.982*fract(dot(floor(vStone*680.),vec3(.0671,.00584,.0317))));
      float gutter=smoothstep(.0,.045,vStone.y);
      outgoingLight*=mix(.78,1.06,grain)*mix(.24,.66,gutter);
      #include <opaque_fragment>`);
  };
  const light=new T.MeshBasicMaterial();
  light.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 vGlass;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nvGlass=uv;");
    shader.fragmentShader="varying vec2 vGlass;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec2 d=vGlass-vec2(.54,.72);
      outgoingLight*=.12+.98*exp(-4.*dot(d,d));
      #include <opaque_fragment>`);
  };
  function batch(geometry:T.BufferGeometry,material:T.Material) {
    const parts:{matrix:T.Matrix4;color:T.Color}[]=[];
    function add(x:number,y:number,z:number,w:number,h:number,d:number,color:number,
      yaw=0,tilt=0,power=1) {
      pose.position.set(x,y,z);
      pose.rotation.set(tilt,yaw,0,"YXZ");
      pose.scale.set(w,h,d);
      pose.updateMatrix();
      parts.push({matrix:pose.matrix.clone(),color:new T.Color(color).multiplyScalar(power)});
    }
    function build() {
      const mesh=new T.InstancedMesh(geometry,material,parts.length);
      parts.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
      street.add(mesh);
    }
    return {add,build};
  }
  const box=batch(new T.BoxGeometry(),masonry);
  const stone=batch(new RoundedBoxGeometry(1,1,1,1,.045),masonry);
  const post=batch(new T.CylinderGeometry(.5,.5,1,16),masonry);
  const panes=batch(new T.BoxGeometry(),light);
  const leaves=batch(new T.OctahedronGeometry(.5),masonry);
  const shadow=batch(new T.PlaneGeometry(),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 vUv;
      void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 vUv;
      void main(){ gl_FragColor=vec4(0.,0.,0.,.92*(1.-smoothstep(.19,.5,length(vUv-.5)))); }`,
  }));
  const iron=0x192330, trim=0x354454;
  // Broken curb, recessed drain and paving slabs along the raised pavement.
  box.add(0,.018,-.99,6,.036,.82,iron);
  for(let i=-14;i<=14;i++){
    stone.add(i*.21,.021,-.55,.208,.042,.074,0x767d88,0,0,.65+random()*.4);
    for(let j=0;j<3;j++)
      stone.add((i+j%2*.5)*.21,.038,-.665-j*.155,.209,.007,.154,0x555d67,0,0,.6+random()*.4);
  }
  box.add(.27,.0005,-.456,.174,.001,.093,0x05080c);
  for(let i=0;i<13;i++)box.add(.19+i*.013,.001,-.456,.005,.002,.09,trim);
  for(const z of [-.5,-.456,-.412])box.add(.27,.0015,z,.175,.002,.005,iron);

  // Shopfronts flank a narrow lane. Recessed panes, rails and slatted blinds
  // give the ripples edges to refract even well below the camera's horizon.
  function shop(x:number,z:number,w:number,warm:boolean) {
    const wall=warm?0x493836:0x273647;
    box.add(x,.68,z-.43,w,1.36,.86,wall);
    box.add(x,.093,z,w,.104,.05,trim);
    box.add(x,.15,z,w,.014,.073,iron);
    const bays=Math.round(w/.21),span=w/bays;
    for(let i=0;i<bays;i++) {
      const u=x-w/2+(i+.5)*span;
      const tint=warm?(i%3?0xffb667:0xffd795):(i%3?0x7db9db:0x5597be);
      const power=(.38+random()*.62)*(warm?2.15:1.45);
      panes.add(u,.326,z+.007,span-.018,.337,.012,tint,0,0,power);
      for(let j=0;j<4;j++)
        box.add(u+(j-1.5)*span/4,.327,z+.017,.003,.34,.006,iron);
      for(let j=0;j<5;j++)
        box.add(u,.47-j*.014,z+.023,span,.007,.012,wall,-.001,.32);
      box.add(u,.242,z+.022,span,.009,.012,iron);
      box.add(u-span/2,.34,z+.026,.016,.6,.053,iron);
      for(let j=0;j<3;j++) {
        const h=.025+.076*random();
        box.add(u+(random()-.5)*span*.75,.16+h/2,z+.018,.017+random()*.023,h,.007,wall);
      }
      for(let j=0;j<2;j++)
        panes.add(u,.74+j*.38,z+.003,span*.64,.18,.008,tint,0,0,random()>.45?.35:.035);
    }
    box.add(x,.533,z+.087,w+.018,.029,.212,warm?0x6a3027:iron,0,.24);
    box.add(x,.49,z+.184,w+.018,.049,.016,warm?0x6a3027:iron);
  }
  shop(-.76,-.94,1.4,true);
  box.add(-2.23,.65,-1.13,1.54,1.3,.62,0x25202a);
  shop(1.03,-1.18,1.45,false);
  shop(.14,-2.54,1.24,false);
  const lampX=-.51,lampZ=-.615;
  function lamp(x:number,z:number) {
    shadow.add(x,.0422,z,.16,.16,1,0,0,-Math.PI/2);
    for (const [y,r,h] of [[.052,.071,.022],[.084,.05,.046],[.116,.036,.024],
      [.265,.019,.29],[.41,.045,.022],[.428,.079,.014],[.535,.085,.013],[.552,.046,.02]])
      post.add(x,y,z,r,h,r,iron);
    panes.add(x,.483,z,.052,.094,.052,0xffbf64,0,0,6);
    for(const i of [-1,1])for(const j of [-1,1])
      post.add(x+i*.027,.483,z+j*.027,.005,.1,.005,iron);
  }
  lamp(lampX,lampZ);
  lamp(.242,-1.49);
  const glow=new T.PointLight(0xffac57,.86,1.1,2);
  glow.position.set(lampX,.47,lampZ+.052);
  street.add(glow);
  // Planters and a few leaves caught along the gutter.
  for(const x of [-.89,-.13,.51]){
    shadow.add(x,.042,-.76,.26,.26,1,0,0,-Math.PI/2);
    post.add(x,.101,-.76,.122,.12,.122,0x62392a);
    post.add(x,.154,-.76,.137,.024,.137,0x91513c);
    for(let i=0;i<80;i++){
      const a=random()*Math.PI*2,r=random()*.105;
      leaves.add(x+r*Math.sin(a),.255-r+random()*.058,-.76+r*Math.cos(a),
        .022,.009,.11,i%3?0x326448:0x64814b,a,.35+random()*1.25);
    }
  }
  for(let i=0;i<54;i++){
    const x=random()*1.38-.69,z=-.503+random()**4*.82;
    leaves.add(x,.001,z,.011,.002,.027,i%3?0xc97622:0xfdb33e,random()*6,.06);
  }
  for(const group of [box,stone,post,panes,leaves,shadow])group.build();

  // Only the water moves. Cache the planar view while the camera and lighting
  // stay still and warp it with the current rain normals in the main pass.
  const mirror=new Reflector(plane.geometry,{textureWidth:1024,textureHeight:640,multisample:0});
  const reflection=mirror.getRenderTarget().texture;
  reflection.generateMipmaps=true;
  reflection.minFilter=T.LinearMipmapLinearFilter;
  mirror.rotation.x=-Math.PI/2;
  mirror.position.copy(plane.position);
  mirror.updateMatrixWorld();
  const lastView=new T.Matrix4(),lastProjection=new T.Matrix4();
  let environment:T.Texture|null|undefined;
  plane.onBeforeRender=(renderer,scene,camera,geometry,material,group)=>{
    if(lastView.equals(camera.matrixWorld)&&lastProjection.equals(camera.projectionMatrix)
      &&environment===scene.environment)return;
    plane.visible=false;
    rain.visible=false;
    try {
      mirror.onBeforeRender(renderer,scene,camera,geometry,material,group);
      lastView.copy(camera.matrixWorld);
      lastProjection.copy(camera.projectionMatrix);
      environment=scene.environment;
    } finally {plane.visible=true;rain.visible=true;}
  };
  return {
    uniforms:{
      wetMirror:{value:reflection},
      wetProjection:(mirror.material as T.ShaderMaterial).uniforms.textureMatrix,
    },
    dispose:()=>mirror.dispose(),
  };
}
