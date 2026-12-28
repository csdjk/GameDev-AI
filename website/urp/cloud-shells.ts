import * as T from "three";
import meshData from "./assets/cloud-shell.json";
import type { Controls } from "./surfaces";
import type { UrpEntry } from "./catalog";

const LAYERS = 30;

function cloudGeometry() {
  const g = new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(meshData.position,3));
  g.setAttribute("normal",new T.Int8BufferAttribute(meshData.normal,3,true));
  g.setIndex(meshData.index);
  return g.scale(.01,.01,.01);
}

function layered(geometry: T.BufferGeometry, u: Controls, noise: T.Data3DTexture, stylized: boolean) {
  const material = new T.ShaderMaterial({
    uniforms: { ...u, noiseField: { value: noise } },
    defines: { STYLIZED: stylized ? 1 : 0 },
    transparent: true,
    depthWrite: false,
    glslVersion: T.GLSL3,
    vertexShader: `out float layer;out vec3 norm,world;
      uniform float amount;
      void main(){
        layer=float(gl_InstanceID)/30.;
        vec3 p=position+normal*(STYLIZED==1?.098:.1)*layer*(amount/.7);
        world=(modelMatrix*vec4(p,1.)).xyz;
        norm=normalize(transpose(inverse(mat3(modelMatrix)))*normal);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `in float layer;in vec3 norm,world;
      uniform highp sampler3D noiseField;uniform float clock,amount,scatterGain,silverLining;out vec4 result;
      const float bayer[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
      void main(){
        vec3 n=normalize(norm),v=normalize(cameraPosition-world),l=normalize(vec3(-.81,.59,.12));
        float nv=max(0.,dot(n,v)),nl=dot(n,l),ao=layer*layer;
        float grain=texture(noiseField,world*(STYLIZED==1?1.15:1.67)+clock*(STYLIZED==1?.15:.25)).r;
        float dither=bayer[(int(gl_FragCoord.y)&3)*4+(int(gl_FragCoord.x)&3)]/16.;
        float alpha;vec3 illumination;
        if(STYLIZED==1){
          float ndl=smoothstep(0.,1.,nl);
          alpha=step(mix(.103,1.,ao),grain)*nv*mix(1.,dither,pow(1.-nv,2.));
          float halo=pow(1.-nv,2.-ao);
          vec3 rim=mix(vec3(.16,.46,.95),vec3(1.85,1.07,.36),smoothstep(-.14,.76,nl));
          float bounce=smoothstep(-.72,.84,n.y+grain*.36);
          vec3 shade=mix(vec3(.105,.146,.324),vec3(.28,.41,.66),bounce);
          illumination=mix(shade,vec3(1.35,1.07,.79),pow(ndl,2.-ao))
            + rim*halo*silverLining + vec3(.17,.23,.27)*layer*.49;
        }else{
          // Its serialized 3D-noise GUID is absent from the pinned tree. The
          // native regular shell shows the smooth alpha-base fallback.
          float mask=.072;
          alpha=max(0.,1.-ao+nv-.95)*mask*mix(1.,dither,pow(1.-nv,4.));
          float direct=clamp(nl-.206+layer,0.,1.);
          illumination=vec3(.92,.80,.62)*direct+mix(vec3(.12,.18,.35),vec3(.34),ao)
            +vec3(.12)*pow((1.-nv)*ao,2.);
        }
        alpha=clamp(alpha,0.,1.);
        if(alpha<.002)discard;
        result=vec4(illumination*scatterGain,alpha);
      }`,
  });
  const mesh=new T.InstancedMesh(geometry,material,LAYERS);
  // Procedural layers use gl_InstanceID. Initialize the bounding volumes for
  // frustum culling instead of applying thirty separate transforms.
  const identity=new T.Matrix4();
  for(let i=0;i<LAYERS;i++)mesh.setMatrixAt(i,identity);
  mesh.computeBoundingSphere();
  return mesh;
}

export async function cloudShells(item: UrpEntry,u:Controls) {
  const url=new URL("./assets/cloud-shell-noise.bin",import.meta.url);
  const response=await fetch(url);
  if(!response.ok)throw new Error("Could not load the cloud noise volume.");
  const texture=new T.Data3DTexture(new Uint8Array(await response.arrayBuffer()),32,32,32);
  texture.format=T.RedFormat;
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.wrapS=texture.wrapT=texture.wrapR=T.RepeatWrapping;
  texture.unpackAlignment=1;
  texture.needsUpdate=true;
  u.dataMap.value=texture;
  const group=new T.Group(),cloud=cloudGeometry();
  if(item.kind==="scene"){
    const sphere=layered(new T.SphereGeometry(.5,40,28),u,texture,false);
    sphere.position.set(-1.18,.04,.08);
    const normal=layered(cloud,u,texture,false);
    const stepped=layered(cloud,u,texture,true);
    stepped.position.set(1.22,0,.001);
    group.add(sphere,normal,stepped);
    group.scale.setScalar(.85);
    group.rotation.y=.42;
  }else{
    group.add(layered(cloud,u,texture,item.variant===1));
    group.scale.setScalar(1.65);
  }
  return group;
}
