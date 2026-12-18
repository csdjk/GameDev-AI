import * as T from "three";

// Repeated branch fans, snow caps, boulders and timber all share four
// instanced geometries. Bake their soft ground shadows once in plane UVs.
export function winterGrove(scene:T.Scene, ground:T.ShaderMaterial) {
  const root = new T.Group();
  root.name = "Winter grove";
  let seed = 7261;
  const random = () => ((seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296);
  const shapes = [new T.IcosahedronGeometry(1,0),new T.IcosahedronGeometry(1,1),
    new T.CylinderGeometry(.76,1,1,9),new T.BoxGeometry()];
  const parts = shapes.map(()=>[] as {matrix:T.Matrix4;color:T.Color;tree:T.Vector3}[]);
  const fixed = new T.Vector3();
  let tree = fixed;
  const temp = new T.Object3D();
  function add(kind:number,color:number,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0,pitch=0) {
    temp.position.set(x,y,z);
    temp.rotation.set(pitch,yaw,0,"YXZ");
    temp.scale.set(w,h,d);
    temp.updateMatrix();
    parts[kind].push({matrix:temp.matrix.clone(),color:new T.Color(color),tree});
  }
  const size=512, shade = new Uint8Array(size*size);
  const blockers:{x:number;z:number;r:number;end?:number}[]=[];
  function shadow(x:number,z:number,r:number,opacity:number) {
    const u=(.5-x/50)*size, v=(.5+z/50)*size, dx=size*r/50, dy=size*r/50;
    for(let j=Math.max(0,Math.floor(v-dy));j<=Math.min(size-1,v+dy);j++)
      for(let i=Math.max(0,Math.floor(u-dx));i<=Math.min(size-1,u+dx);i++){
        const q=(i-u)**2/(dx*dx)+(j-v)**2/(dy*dy);
        if(q<1)shade[j*size+i]=Math.max(shade[j*size+i],255*opacity*(1-q)**2);
      }
  }
  function pine(x:number,z:number,h:number) {
    tree = new T.Vector3(x,h,z);
    blockers.push({x,z,r:.5+h*.30});
    shadow(x,z,h*.57,.78);
    shadow(x+h*.24,z+h*.18,h*.5,.55);
    add(2,0x51362e,x,h*.38,z,h*.035,h*.76,h*.035);
    for(let row=0;row<7;row++) {
      const radius=h*(.205-.023*row);
      const y=h*(.22+.111*row);
      const count=10-row;
      for(let b=0;b<count;b++){
        const yaw=b*2*Math.PI/count+row*2.4+random()*.4;
        const reach=radius*(.90+random()*.32);
        const bx=x+Math.sin(yaw)*reach*.55, bz=z+Math.cos(yaw)*reach*.55;
        const by=y+random()*h*.045;
        add(0,row<3?0x123b40:0x20554c,bx,by,bz,reach*.46,h*.073,reach*.85,yaw,.36);
        add(1,random()>.5?0xe5f1ff:0xc7e1f8,bx,by+h*.04,bz,reach*.39,h*.049,reach*.76,yaw,.42);
      }
    }
    add(1,0xe9f5ff,x,h*.95,z,h*.04,h*.115,h*.04);
    tree = fixed;
  }
  function rock(x:number,z:number,r:number) {
    shadow(x,z,r*1.75,.8);
    blockers.push({x,z,r:r+.43});
    const yaw=random()*6, height=r*(.52+.35*Math.sin(x)**2);
    add(0,0x4b5e72,x,.11,z,r,height,r*.75,yaw,.16);
    add(1,0xddeaff,x,.12+height*.66,z,r*.9,height*.50,r*.67,yaw,.16);
  }
  for(const side of [-1,1]) {
    for(let i=0;i<16;i++)pine(side*(23.5+random()*2.4),-23+i*3.1,5+random()*5);
    for(let i=0;i<14;i++)pine(-20+i*3.1+random(),side*(24.6+random()*2.4),5+random()*5.8);
    // Clusters at the margins leave long, uninterrupted paths across the field.
    for (const z of [-16, 9, 16]) {
      const x=side*(12.5+random()*3);
      for(let i=0;i<3;i++)pine(x+side*i*2.6,z+random()*3,4.8+random()*4.2);
      for(let i=0;i<4;i++)rock(x+random()*5-2.5,z-random()*4,.52+random()*1.15);
    }
  }
  // A short split-rail fence with ochre trail markers at the bend.
  for(const [x,start] of [[9.8,4.2],[-10.7,9.5],[-12,-16]]){
    blockers.push({x,z:start,end:start+3*2.05,r:.64});
    for(let i=0;i<4;i++){
      const z=start+i*2.05;
      shadow(x,z,1,.72);
      add(3,0x754329,x,.97,z,.24,1.94,.25);
      add(3,0xdb4a16,x,1.69,z,.26,.24,.27);
      add(1,0xf3f9ff,x,1.98,z,.24,.12,.24);
      if(i<3)for(const y of [.83,1.42]){
        add(3,0x825638,x,y,z+1.025,.145,.20,2.05);
        add(3,0xdfedfa,x,y+.135,z+1.025,.17,.075,2.05);
      }
    }
  }
  // Continue the ground beyond the clearing with a raised bank.
  const fog = scene.fog;
  scene.fog = new T.Fog(0xcde2f7,18,54);
  const sky = new T.Mesh(new T.SphereGeometry(100, 24, 12),
    new T.MeshBasicMaterial({color:scene.fog.color, side:T.BackSide, depthWrite:false}));
  sky.renderOrder = -1;
  sky.userData.studyBackdrop = true;
  root.add(sky);
  for(let i=0;i<48;i++){
    const angle=i*Math.PI/24, distance=35+random()*7;
    const x=Math.sin(angle)*distance,z=Math.cos(angle)*distance;
    add(0,0xcfe4fb,x*1.22,-1,z*1.22,8,7+random()*9,8,angle);
    add(1,0xd7e7f8,x*.89,-.9,z*.89,6,3.35,6,angle);
  }
  for(const side of [-1,1]){
    add(3,0xcbdef6,0,-.21,side*39.98,110,.42,30);
    add(3,0xcbdef6,side*39.98,-.21,0,30,.42,50);
    // Let irregular drifts overlap the square mask edge behind the trunks.
    for(let i=0;i<21;i++) {
      const along = -25+i*2.5, edge = side*(25.6+random()*.7);
      const height=.72+random()*1.26;
      add(1,0xc8ddf4,along,-.23,edge,3.8,height,2.95,random()*.6);
      add(1,0xd2e5f8,edge,-.23,along,3.2,height,3.8,random()*.6);
    }
  }
  for(let i=0;i<66;i++){
    const x=(i%2?1:-1)*(9+random()*11), z=random()*40-20;
    const r=.08+random()*.24;
    add(1,0xe1edf8,x,.18,z,r*1.3,r,r,random()*6);
    if(i%3===0) for(let j=0;j<6;j++) {
      add(2,0xbb8843,x,.31,z,.016,.36+random()*.46,.012,random()*6,random()*.92);
    }
  }
  const material = new T.MeshStandardMaterial({roughness:.91,metalness:0,flatShading:true});
  // Lower the entire foreground pine through the snow as it crosses the
  // sightline. Use its trunk position so the branch fans stay together.
  material.onBeforeCompile = shader => {
    shader.uniforms.walker = ground.uniforms.walker;
    shader.vertexShader = `attribute vec3 tree;
      uniform vec3 walker;
      ` + shader.vertexShader.replace("#include <project_vertex>", `
      vec4 mvPosition = instanceMatrix * vec4(transformed,1.);
      if (tree.y > 0. && walker.y > 0.) {
        vec2 ray = cameraPosition.xz - walker.xz;
        vec2 delta = tree.xz - walker.xz;
        float t = clamp(dot(delta,ray) / max(.001,dot(ray,ray)),0.,1.);
        float lateral = length(delta - ray*t);
        float cover = 1. - smoothstep(.9,2.1,lateral-tree.y*.21);
        mvPosition.y -= tree.y*1.1*cover*smoothstep(.0,1.2,t*length(ray));
      }
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  const meshes = parts.map((entries,i)=>{
    const centers = new T.InstancedBufferAttribute(new Float32Array(entries.length*3),3);
    entries.forEach(({tree},k)=>centers.setXYZ(k,tree.x,tree.y,tree.z));
    shapes[i].setAttribute("tree",centers);
    const mesh=new T.InstancedMesh(shapes[i],material,entries.length);
    entries.forEach(({matrix,color},k)=>{mesh.setMatrixAt(k,matrix);mesh.setColorAt(k,color)});
    root.add(mesh);
    return mesh;
  });
  const map=new T.DataTexture(shade,size,size,T.RedFormat);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  ground.uniforms.canopy.value=map;
  const points=new T.BufferGeometry();
  points.setAttribute("position",new T.BufferAttribute(Float32Array.from({length:3900*3},()=>random()),3));
  const snow=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{elapsed:{value:0}},
    vertexShader:`
      uniform float elapsed;
      void main(){
        vec3 p = position*vec3(50.,10.,50.)-vec3(25.,0.,25.);
        p.y = mod(p.y-elapsed*(.72+position.x*.62),10.);
        p.x += .7*sin(elapsed*.68+p.z);
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(34./max(.5,-v.z),1.,7.);
      }`,
    fragmentShader:`void main(){
      float a=1.-smoothstep(.1,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(.95,.98,1.,.78*a);
    }`
  });
  const flakes=new T.Points(points,snow);
  flakes.frustumCulled=false;
  root.add(flakes);
  scene.add(root);
  return {
    constrain(p:T.Vector3) {
      p.x=T.MathUtils.clamp(p.x,-20,20);
      p.z=T.MathUtils.clamp(p.z,-21,21);
      for(const b of blockers){
        const z=b.end===undefined?b.z:T.MathUtils.clamp(p.z,b.z,b.end);
        const dx=p.x-b.x,dz=p.z-z,d2=dx*dx+dz*dz;
        if (d2>=b.r*b.r || !d2)continue;
        const factor=b.r/Math.sqrt(d2)-1;
        p.x+=dx*factor; p.z+=dz*factor;
      }
    },
    update(time:number) {snow.uniforms.elapsed.value=time;},
    dispose() {
      scene.fog=fog;
      sky.geometry.dispose();sky.material.dispose();
      root.removeFromParent();
      meshes.forEach(m=>m.dispose());
      shapes.forEach(s=>s.dispose());
      points.dispose();snow.dispose();material.dispose();map.dispose();
    },
  };
}
