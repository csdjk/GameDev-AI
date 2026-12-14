import * as T from "three";
import { treeFade, treeLighting } from "./tree-light";
import { field } from "./wind";

// A square parameterises the upper half of an octahedron. The perimeter
// samples the horizon, the centre looks straight down. Pack three species
// in a single RGBA8 texture (14 x 11 tiles); reserve a gutter on each side.
const grid = 7,
  views = grid * grid,
  columns = 14,
  rows = Math.ceil((3 * views) / columns);
const projection = /* glsl */ `
const vec2 atlasSize=vec2(${columns}.,${rows}.);
const float last=${grid - 1}.;
const float span=1.48;
vec2 origin(float frame){
  return vec2(mod(frame,atlasSize.x),floor(frame/atlasSize.x));
}
vec3 viewAt(vec2 frame){
  vec2 uv=frame*(2./last)-1.;
  vec2 p=vec2(uv.x+uv.y,uv.x-uv.y)*.5;
  return normalize(vec3(p.x,1.-abs(p.x)-abs(p.y),p.y));
}
vec3 rightOf(vec3 eye){
  return abs(eye.y)>.99999 ? vec3(1.,0.,0.) : normalize(vec3(eye.z,0.,-eye.x));
}
`;

const bakeVertex =
  projection +
  /* glsl */ `
attribute vec4 traits;
attribute vec4 leafUV;
uniform float first;
varying vec4 surface;
varying vec3 localNormal;
void main(){
  float i=float(gl_InstanceID);
  vec3 eye=viewAt(vec2(mod(i,last+1.),floor(i/(last+1.))));
  vec3 right=rightOf(eye), up=cross(eye,right);
  vec3 p=position;
  p.y-=.55;
  vec2 st=vec2(dot(p,right),dot(p,up))/span+.5;
  gl_Position=vec4((origin(first+i)+st)*2./atlasSize-1.,-dot(p,eye),1.);
  localNormal=normal;
  surface=vec4(leafUV.w,leafUV.y,traits.xy);
}`;

const bakeFragment = /* glsl */ `
varying vec4 surface;
varying vec3 localNormal;
void main(){
  bool leaf=surface.z>1.5;
  float pigment=surface.z<.5 && abs(surface.w-1.)<.25 ? .083 : .018;
  if(leaf) pigment=clamp((.34+.48*surface.w)*(.34+.8*surface.x)*(.79+.29*surface.y),.18,1.);
  vec3 n=normalize(localNormal);
  vec2 oct=n.xz/(abs(n.x)+abs(n.y)+abs(n.z));
  if(n.y<0.)oct=(1.-abs(oct.yx))*sign(oct+.000001);
  gl_FragColor=vec4(oct*.5+.5,pigment,1.);
}`;

// All views of a species are drawn in one call, without CPU readback.
// Only local normals, leaf pigment and coverage are stored, never lighting.
function bake(
  renderer: T.WebGLRenderer,
  shapes: T.BufferGeometry[],
  atlas: T.FramebufferTexture,
) {
  const { width, height } = atlas.image;
  const target = new T.WebGLRenderTarget(width, height);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  const meshes = shapes.map((shape, i) => {
    const material = new T.ShaderMaterial({
      uniforms: { first: { value: i * views } },
      vertexShader: bakeVertex,
      fragmentShader: bakeFragment,
      side: T.DoubleSide,
    });
    const mesh = new T.InstancedMesh(shape, material, views);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const previous = renderer.getRenderTarget(),
    face = renderer.getActiveCubeFace(),
    mip = renderer.getActiveMipmapLevel();
  const clear = renderer.getClearColor(new T.Color()),
    alpha = renderer.getClearAlpha();
  try {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.copyTextureToTexture(target.texture, atlas);
  } finally {
    renderer.setRenderTarget(previous, face, mip);
    renderer.setClearColor(clear, alpha);
    for (const mesh of meshes) {
      mesh.material.dispose();
      mesh.dispose();
    }
    target.dispose();
  }
}

// Rotate the card into each capture basis around the shortest arc. Using a
// single unrotated UV for all views would flip crowns at the zenith.
const vertex =
  field +
  projection +
  /* glsl */ `
attribute vec4 life;
uniform float canopyFill,treeSway;
varying vec3 weights, fogColor;
varying vec2 uvA,uvB,uvC;
varying vec4 info, lighting;
vec2 lookup(vec3 eye,vec3 offset,vec2 frame){
  vec3 face=viewAt(frame);
  vec3 k=cross(eye,face);
  vec3 q=offset+cross(k,offset)+cross(k,cross(k,offset))/(1.+dot(eye,face));
  vec3 x=rightOf(face);
  vec2 st=vec2(dot(q,x),dot(q,cross(face,x)))/span+.5;
  float idx=life.w*${views}.+frame.y*(last+1.)+frame.x;
  return (origin(idx)+clamp(st,.012,.988))/atlasSize;
}
void main(){
  vec3 root=instanceMatrix[3].xyz;
  float size=instanceMatrix[1].y;
  vec3 centre=root+vec3(0.,.55*size,0.);
  mat3 basis=mat3(instanceMatrix);
  basis[0]=normalize(basis[0]);
  basis[1]=vec3(0.,1.,0.);
  basis[2]=normalize(basis[2]);
  vec3 eye=normalize((cameraPosition-centre)*basis);
  vec3 right=rightOf(eye);
  vec3 offset=span*(right*position.x+cross(eye,right)*position.y);
  vec2 oct=eye.xz/(abs(eye.x)+abs(eye.z)+max(.00001,eye.y));
  vec2 cell=clamp((vec2(oct.x+oct.y,oct.x-oct.y)*.5+.5)*last,vec2(0.),vec2(last-.0001));
  vec2 a=floor(cell),f=cell-a;
  vec2 mid=f.x>f.y?vec2(1.,0.):vec2(0.,1.);
  weights=vec3(1.-max(f.x,f.y),abs(f.x-f.y),min(f.x,f.y));
  uvA=lookup(eye,offset,a);
  uvB=lookup(eye,offset,a+mid);
  uvC=lookup(eye,offset,a+1.);
  float h=offset.y+.55;
  offset.xz*=mix(1.,canopyFill,.65);
  offset.y*=mix(1.,canopyFill,.16);
  vec3 world=centre+mat3(instanceMatrix)*offset;
  float gust=textureLod(landscapeNoise,root.xz*.022-flow*clock*.051,1.).g;
  float sway=.29+.54*sin(clock*1.74-life.y*8.)+(gust-.5)*3.4;
  world.xz+=flow*sway*.048*strength*size*max(h,0.)*treeSway;
  vec3 v=centre-cameraPosition;
  float d=length(v);
  float haze=smoothstep(31.,153.,d);
  fogColor=aerial(vec3(0.),centre);
  lighting=vec4(sun*basis,pow(max(0.,dot(normalize(v),sun)),3.));
  info=vec4(h,life.y,life.z,(1.-haze)*exp(-.005*d*mist));
  projectField(world);
}`;

const fragment = /* glsl */ `
uniform sampler2D treeAtlas;
uniform vec3 solarTint;
uniform vec2 daylight;
uniform float seasonMix;
${treeLighting}
${treeFade}
varying vec3 weights, fogColor;
varying vec2 uvA,uvB,uvC;
varying vec4 info, lighting;
void main(){
  // Clamp the footprint before neighbouring atlas tiles merge at tiny
  // projected sizes. The same LOD applies to all three rotated samples.
  vec2 texels=uvA*vec2(textureSize(treeAtlas,0));
  float lod=clamp(.5*log2(max(dot(dFdx(texels),dFdx(texels)),dot(dFdy(texels),dFdy(texels)))),0.,3.);
  if(coveragePattern()>=info.z)discard;
  vec4 sampleA=textureLod(treeAtlas,uvA,lod);
  vec4 sampleB=textureLod(treeAtlas,uvB,lod);
  vec4 sampleC=textureLod(treeAtlas,uvC,lod);
  vec4 s=sampleA*weights.x+sampleB*weights.y+sampleC*weights.z;
  if(s.a<.46)discard;
  // The cleared atlas is transparent black: undo coverage filtering before
  // decoding the material, or the outline darkens as the tree recedes.
  s.rgb/=s.a;
  vec2 oct=s.rg*2.-1.;
  vec3 n=vec3(oct.x,1.-abs(oct.x)-abs(oct.y),oct.y);
  if(n.y<0.)n.xz=(1.-abs(n.zx))*sign(n.xz+.000001);
  n=normalize(n);
  float h=clamp(info.x,0.,1.);
  float sky=clamp(.49+.46*n.y,0.,1.);
  float side=clamp(.49+.45*dot(n,lighting.xyz)+.15*n.y,0.,1.);
  float tint=clamp((s.b-.34)*2.08,0.,1.);
  float bark=s.b<.12 ? (s.b>.06?2.:1.) : 0.;
  vec3 rgb=treeLight(h,sky,side,lighting.w,info.y,tint,bark);
  if(bark==0.)rgb*=1.1;
  gl_FragColor=vec4(rgb*info.w+fogColor,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function canopyImpostor(
  renderer: T.WebGLRenderer,
  shapes: T.BufferGeometry[],
  uniforms: Record<string, T.IUniform>,
) {
  const tile = renderer.domElement.clientWidth <= 720 ? 96 : 128;
  const atlas = new T.FramebufferTexture(columns * tile, rows * tile);
  atlas.generateMipmaps = true;
  atlas.minFilter = T.LinearMipmapLinearFilter;
  atlas.magFilter = T.LinearFilter;
  const restore = () => bake(renderer, shapes, atlas);
  restore();
  renderer.domElement.addEventListener("webglcontextrestored", restore);
  const material = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { ...uniforms, treeAtlas: { value: atlas } },
  });
  material.userData.previewDeformation = true;
  return {
    material,
    dispose() {
      renderer.domElement.removeEventListener("webglcontextrestored", restore);
      atlas.dispose();
    },
  };
}
