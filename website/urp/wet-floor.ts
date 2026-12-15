import * as T from "three";
import { TGALoader } from "three/addons/loaders/TGALoader.js";
import { bindCanvasTap } from "../ui/canvas-tap";
import { waterContactField, waterImpulses } from "../water-impulses";
import { createSurfacePresets } from "../catalog/surface-presets";
import type { Values } from "../catalog/data";

/** LearnURP RainRipple. FloorWater2 was the upper-right sample in the original view. */
export const wetFloorSource = [
  { name:"FloorWater2", blocks:false, advanced:false,
    preset:{id:"paving",en:"Dark paving",zh:"深色石砖",thumbnail:new URL("./assets/wet-floor/preset-paving.webp",import.meta.url).href},
    bump:2, colorPower:1, smoothness:2.6, smoothnessAdd:.116, height:1, blend:.202,
    waterPower:1.712, metallic:.202, ripple:6, rippleSpeed:15, weight:5,
    frequency:9, frequencyMax:3, flow:.481, flowSpeed:20, flowTiling:[10,10] },
  { name:"FloorWaterAdvanced", blocks:false, advanced:true,
    preset:{id:"rings",en:"Rain rings",zh:"雨滴涟漪",thumbnail:new URL("./assets/wet-floor/preset-rings.webp",import.meta.url).href},
    bump:2, colorPower:1, smoothness:2.6, smoothnessAdd:0, height:.943, blend:.137,
    waterPower:1.209, metallic:.269, ripple:7.72, rippleSpeed:20.76, weight:2.07,
    frequency:7.38, frequencyMax:3, flow:.67, flowSpeed:20, flowTiling:[10,20] },
  { name:"FloorWater1", blocks:true, advanced:false,
    preset:{id:"blocks",en:"Cobblestone",zh:"浅色石块",thumbnail:new URL("./assets/wet-floor/preset-blocks.webp",import.meta.url).href},
    bump:1, colorPower:1, smoothness:1.11, smoothnessAdd:-.23, height:.178, blend:.242,
    waterPower:1.38, metallic:0, ripple:5, rippleSpeed:10, weight:5,
    frequency:9, frequencyMax:3, flow:1.125, flowSpeed:10, flowTiling:[10,20] },
] as const;

const urls = {
  blocksAlbedo: new URL("./assets/wet-floor/blocks-albedo.png",import.meta.url).href,
  blocksNormal: new URL("./assets/wet-floor/blocks-normal.png",import.meta.url).href,
  blocksHeight: new URL("./assets/wet-floor/blocks-height.png",import.meta.url).href,
  blocksAO: new URL("./assets/wet-floor/blocks-ao.png",import.meta.url).href,
  floorAlbedo: new URL("./assets/wet-floor/floor-albedo.png",import.meta.url).href,
  floorNormal: new URL("./assets/wet-floor/floor-normal.png",import.meta.url).href,
  floorHeight: new URL("./assets/wet-floor/floor-height.png",import.meta.url).href,
  atlas: new URL("./assets/wet-floor/water-normal.tga",import.meta.url).href,
  advanced: new URL("./assets/wet-floor/water-ripple.tga",import.meta.url).href,
};
// Keep a tap local to a few stones at macro scale; both the hit test
// and the shader use the same coordinate system across the whole tile.
const contactScale = 3.2;
const wetGLSL = /* glsl */ `
varying vec2 vWetUV;
uniform sampler2D wetHeightMap, wetRippleMap, wetAdvancedMap;
uniform float wetClock, wetStrength, wetLevel, wetFlowAmount, wetNormalAmount, wetSmoothness, wetRainEnabled, wetFlowEnabled;
uniform vec4 wetSurface; // height, blend, color power, water color power
uniform vec4 wetMaterial; // dry smoothness, wet metallic, normal scale, ripple intensity
uniform vec4 wetMotion; // ripple speed, flow speed, flow intensity, advanced flag
uniform vec3 wetAdvanced; // weight, frequency, frequencyMax
uniform vec2 wetFlowTiling;
${waterContactField}

// Translate the paving without rotating the courses or their tangent-space normals.
vec2 pavingOffset(vec2 id) {
  vec3 p=fract(id.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.xx+p.yz)*p.zy);
}
struct Paving {
  vec2 a,b,c,dx,dy;
  vec3 weights;
  float height;
};
Paving pavingAt(vec2 uv) {
  // Map the plane to equilateral triangles, with the unshifted patch at its centre.
  vec2 grid=mat2(1.,0.,-.57735027,1.15470054)*(uv-1.)*1.28;
  vec2 cell=floor(grid), f=fract(grid);
  float upper=step(1.,f.x+f.y);
  vec2 d=mix(f,1.-f,upper);
  vec3 bary=vec3(1.-d.x-d.y,d);
  vec2 a=pavingOffset(cell+upper);
  vec2 b=pavingOffset(cell+vec2(1.-upper,upper));
  vec2 c=pavingOffset(cell+vec2(upper,1.-upper));

  // Use the continuous gradients across grid edges for all material maps.
  Paving p;
  p.dx=dFdx(uv); p.dy=dFdy(uv);
  p.a=uv+a; p.b=uv+b; p.c=uv+c;
  vec3 h=vec3(textureGrad(wetHeightMap,p.a,p.dx,p.dy).r,
              textureGrad(wetHeightMap,p.b,p.dx,p.dy).r,
              textureGrad(wetHeightMap,p.c,p.dx,p.dy).r);
  // Favour raised stones and keep the transition narrow enough to preserve joints.
  vec3 score=bary*(1.+h);
  float peak=max(score.x,max(score.y,score.z));
  vec3 w=smoothstep(.72*peak,peak,score);
  p.weights=w/dot(w,vec3(1.));
  // The broader slope varies the waterline continuously across several stones.
  float relief=dot(bary,vec3(a.x-a.y,b.x-b.y,c.x-c.y));
  p.height=dot(p.weights,h)+.22*relief;
  return p;
}
vec4 pavingSample(sampler2D tex,Paving p) {
  // Outside overlaps the other two weights are exactly zero.
  if(max(p.weights.x,max(p.weights.y,p.weights.z))==1.) {
    vec2 uv=p.a*p.weights.x+p.b*p.weights.y+p.c*p.weights.z;
    return textureGrad(tex,uv,p.dx,p.dy);
  }
  return textureGrad(tex,p.a,p.dx,p.dy)*p.weights.x
        +textureGrad(tex,p.b,p.dx,p.dy)*p.weights.y
        +textureGrad(tex,p.c,p.dx,p.dy)*p.weights.z;
}

float wetMask(float height) {
  float level=clamp(wetSurface.x+wetLevel,0.,1.);
  float lo=clamp(level-wetSurface.y,0.,1.),hi=clamp(level+wetSurface.y,0.,1.);
  return 1.-smoothstep(lo,max(hi,lo+.00001),height);
}
vec3 wetUnpack(vec2 packedNormal,float power) {
  vec2 xy=(packedNormal*2.-1.)*power;
  return vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
}
vec4 wetAtlas(vec2 uv,float speed) {
  // Node.hlsl Flipbook(frac(uv),8,8,round(_Time.y*speed),(0,1)).
  float tile=mod(floor(wetClock*speed+.5),64.);
  vec2 cell=vec2(mod(tile,8.),7.-floor(tile/8.));
  vec2 within=clamp(fract(uv),vec2(.5/128.),vec2(1.-.5/128.));
  return textureGrad(wetRippleMap,(within+cell)/8.,dFdx(uv)/8.,dFdy(uv)/8.);
}
vec3 wetBlendNormal(vec3 a,vec3 b) {
  vec3 r=vec3(a.xy+b.xy,a.z*b.z);
  return r*inversesqrt(max(dot(r,r),1.e-8));
}
vec3 wetRain(vec2 uv,vec2 contact) {
  vec3 n=vec3(0.,0.,1.);
  if(wetRainEnabled>.5) {
    if(wetMotion.w>.5) {
      // Advanced packed texture: R reversed distance, GB direction, A phase.
      // _Time.x is seconds/20. The source multiplies the two intensity channels.
      vec4 ripple=texture2D(wetAdvancedMap,uv*4.);
      float drop=fract(ripple.a+wetClock*wetMotion.x/20.);
      float phase=drop-1.+ripple.r;
      float factor=clamp(.2+wetAdvanced.x*.8-drop,0.,1.);
      float wave=factor*ripple.r*sin(clamp(phase*wetAdvanced.y,0.,wetAdvanced.z)*3.141592653589793);
      n=vec3((ripple.gb*2.-1.)*wave*.35*vec2(wetMaterial.w*wetStrength,wetMotion.z*wetFlowAmount),1.);
    } else {
      n=wetUnpack(wetAtlas(uv*2.15,wetMotion.x).rg,wetMaterial.w*wetStrength);
    }
  }
  if(wetFlowEnabled>.5) {
    vec3 flow=wetUnpack(wetAtlas(uv*wetFlowTiling,wetMotion.y).ba,wetMotion.z*wetFlowAmount);
    n=wetBlendNormal(flow,n);
  }
  // Optional interactive disturbance, confined to this plane and to its wet mask.
  return wetBlendNormal(n,vec3(contact*.32*wetStrength,1.));
}
`;

async function loadMaps() {
  const images=new T.TextureLoader(), tga=new TGALoader();
  const loaded:T.Texture[]=[];
  try {
    const results=await Promise.allSettled(Object.entries(urls).map(async ([key,url])=>{
      const texture=await (url.endsWith(".tga")?tga:images).loadAsync(url);
      loaded.push(texture);
      texture.name=url.split("/").pop()!;
      texture.colorSpace=key.endsWith("Albedo")?T.SRGBColorSpace:T.NoColorSpace;
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
      texture.magFilter=T.LinearFilter;
      texture.minFilter=T.LinearMipmapLinearFilter;
      texture.generateMipmaps=true;
      texture.anisotropy=4;
      // FloorWater.vert applies the BaseMap_ST to the common material UV.
      texture.repeat.set(2,2);
      texture.needsUpdate=true;
      return [key,texture] as const;
    }));
    const error=results.find(r=>r.status==="rejected");
    if(error?.status==="rejected")throw error.reason;
    return Object.fromEntries(results.map(r=>(r as PromiseFulfilledResult<readonly [string,T.Texture]>).value)) as Record<keyof typeof urls,T.Texture>;
  } catch(error) { loaded.forEach(t=>t.dispose());throw error; }
}

type WetMaterial = T.MeshStandardMaterial & {wetHeightMap:T.Texture;wetRippleMap:T.Texture;wetAdvancedMap?:T.Texture};
const finite=(value:unknown,fallback:number,min:number,max:number)=>typeof value==="number"&&Number.isFinite(value)?T.MathUtils.clamp(value,min,max):fallback;
export async function createWetFloor(root:T.Group,camera:T.Camera,canvas:HTMLCanvasElement,clock:{value:number}) {
  const maps=await loadMaps();
  const common = {
    wetClock:clock, wetStrength:{value:1}, wetLevel:{value:0}, wetFlowAmount:{value:1},
    wetNormalAmount:{value:1}, wetSmoothness:{value:1}, wetRainEnabled:{value:1}, wetFlowEnabled:{value:1},
  };
  const impulses=waterImpulses();
  // Unwrapped UVs preserve the source tile's stone, rain and contact scale.
  // Only the texture samplers repeat, so one tap never echoes across tiles.
  const tiles=25, side=1.15*tiles;
  const geometry=new T.PlaneGeometry(side,side);
  geometry.rotateX(-Math.PI/2);
  const uv=geometry.getAttribute("uv");
  for(let i=0;i<uv.count;i++) {
    uv.setXY(i,(uv.getX(i)-.5)*tiles+.5,(uv.getY(i)-.5)*tiles+.5);
  }
  const materials=wetFloorSource.map(source=>{
    const floor = new T.MeshStandardMaterial({
      name:source.name,color:0xffffff,map:source.blocks?maps.blocksAlbedo:maps.floorAlbedo,
      normalMap:source.blocks?maps.blocksNormal:maps.floorNormal,
      aoMap:source.blocks?maps.blocksAO:null,
      roughness:1,metalness:0,
    }) as WetMaterial;
    floor.wetHeightMap=source.blocks?maps.blocksHeight:maps.floorHeight;
    floor.wetRippleMap=maps.atlas;
    if(source.advanced)floor.wetAdvancedMap=maps.advanced;
    // Keep map replacement bindings live even when Three reuses a program.
    floor.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,common,{
        wetSurface:{value:new T.Vector4(source.height,source.blend,source.colorPower,source.waterPower)},
        wetMaterial:{value:new T.Vector4(T.MathUtils.clamp(source.smoothness+source.smoothnessAdd,0,1),source.metallic,source.bump,source.ripple)},
        wetMotion:{value:new T.Vector4(source.rippleSpeed,source.flowSpeed,source.flow,Number(source.advanced))},
        wetAdvanced:{value:new T.Vector3(source.weight,source.frequency,source.frequencyMax)},
        wetFlowTiling:{value:new T.Vector2(...source.flowTiling)},
        contactPoints:impulses.uniform,
        wetHeightMap:{get value(){return floor.wetHeightMap;}},
        wetRippleMap:{get value(){return floor.wetRippleMap;}},
        wetAdvancedMap:{get value(){return floor.wetAdvancedMap??maps.advanced;}},
      });
      shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 vWetUV;")
        .replace("#include <uv_vertex>","#include <uv_vertex>\nvWetUV=uv;");
      shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\n"+wetGLSL)
        .replace("#include <map_fragment>",`
          Paving paving=pavingAt(vMapUv);
          diffuseColor*=pavingSample(map,paving);
          vec2 pool=(vWetUV-.5)*vec2(.77,1.08);
          float basin=1.-smoothstep(.19,.74,length(pool));
          float wetness=wetMask(max(0.,paving.height-.32*basin));
          // A drop briefly wets exposed peaks as well as deeper puddles.
          // Otherwise the hit can appear to jump across a dry ridge.
          vec3 impact=contactField(vWetUV*${contactScale},wetClock);
          float film=smoothstep(0.,.4,wetSurface.x+wetLevel)*wetStrength;
          wetness=max(wetness,clamp(-impact.z*film,0.,1.));
          vec3 baseColor=max(diffuseColor.rgb,vec3(0.));
          diffuseColor.rgb=mix(pow(baseColor,vec3(wetSurface.z)),pow(baseColor,vec3(wetSurface.w)),wetness);
        `)
        .replace("#include <roughnessmap_fragment>",`
          #include <roughnessmap_fragment>
          roughnessFactor=1.-mix(wetMaterial.x,wetSmoothness,wetness);
        `)
        .replace("#include <metalnessmap_fragment>",`
          #include <metalnessmap_fragment>
          metalnessFactor=wetMaterial.y*wetness;
        `)
        .replace("#include <normal_fragment_maps>",`
          vec3 dryNormal=wetUnpack(pavingSample(normalMap,paving).rg,wetMaterial.z*wetNormalAmount);
          vec3 rainNormal=wetRain(vMapUv,impact.xy);
          rainNormal.xy*=1.-.6*basin;
          vec3 normalTS=mix(dryNormal,rainNormal,wetness);
          normalTS=dot(normalTS,normalTS)<1.e-8?vec3(0.,0.,1.):normalTS;
          normal=normalize(tbn*normalTS);
        `)
        .replace("#include <opaque_fragment>",`
          vec3 reflected=reflect(-normalize(vViewPosition),normal);
          float window=1.-smoothstep(.012,.044,abs(reflected.x+.27*reflected.y-.14));
          outgoingLight+=vec3(.35,.44,.57)*window*wetness*wetSmoothness;
          #include <opaque_fragment>`)
        .replace("#include <aomap_fragment>",T.ShaderChunk.aomap_fragment.replace(
          /texture2D\(\s*aoMap,\s*vAoMapUv\s*\)/,"pavingSample(aoMap,paving)"));
    };
    floor.customProgramCacheKey=()=>"learnurp-rain-floor-v3";
    return floor;
  });
  // One draw group keeps all nine texture bindings available to the editor.
  geometry.addGroup(0,geometry.index!.count,0);
  const plane=new T.Mesh(geometry,materials);
  plane.name="RainRipple";
  plane.position.y=-.55;
  plane.receiveShadow=true;
  root.add(plane);
  const presets=createSurfacePresets(wetFloorSource.map(source=>source.preset),index=>{
    geometry.groups[0].materialIndex=index;
  });
  const ray=new T.Raycaster(),pointer=new T.Vector2();
  const unbind=bindCanvasTap(canvas,point=>{
    camera.updateMatrixWorld();root.updateWorldMatrix(true,true);
    ray.setFromCamera(pointer.set(point.x*2-1,point.y*2-1),camera);
    const hit=ray.intersectObject(plane,false)[0];
    if(hit?.uv)impulses.add(hit.uv.x*contactScale,hit.uv.y*contactScale,clock.value);
  });
  // Frame a patch independently of the ground extent.
  const focus=new T.Vector3(-.05,-.55,-.04);
  const focusBounds=new T.Box3(focus.clone().add(new T.Vector3(-.11,0,-.11)),focus.clone().add(new T.Vector3(.11,0,.11)));
  return {
    presets,
    previewBounds:()=>focusBounds.clone(),
    set(values:Values) {
      common.wetStrength.value=finite(values.strength,1,0,2);
      common.wetLevel.value=finite(values.wetLevel,0,-1,1);
      common.wetFlowAmount.value=finite(values.wetFlow,1,0,2);
      common.wetNormalAmount.value=finite(values.wetNormal,1,0,2);
      common.wetSmoothness.value=finite(values.wetSmoothness,1,0,1);
      common.wetRainEnabled.value=values.wetRain===false?0:1;
      common.wetFlowEnabled.value=values.wetFlowEnabled===false?0:1;
    },
    snapshot:impulses.snapshot,
    dispose() {unbind();Object.values(maps).forEach(t=>t.dispose());},
  };
}
