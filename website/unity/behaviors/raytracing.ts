import * as THREE from "three";
import { CameraPasses } from "./renderer";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehavior,
  type UnityBehaviorContext,
} from "./types";

type Primitive = {
  bounds: THREE.Box3;
  center: THREE.Vector3;
  values: number[];
};
function block(v: THREE.Vector3 | THREE.Color, w = 0) {
  return [...v.toArray(), w];
}
function rng(seed: number) {
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}
function hsv(random: () => number, bright: number) {
  const h = random() * 6,
    s = random(),
    v = bright,
    x = v * (1 - s * Math.abs((h % 2) - 1)),
    m = v * (1 - s),
    i = Math.floor(h);
  return [
    [v, x, m],
    [x, v, m],
    [m, v, x],
    [m, x, v],
    [x, m, v],
    [v, m, x],
  ][i];
}

function primitives(
  ctx: UnityBehaviorContext,
  data: SerializedBehavior,
  part: number,
) {
  const arr: Primitive[] = [],
    random = rng(numberValue(data, "SphereSeed", 257)),
    r = vectorValue(data, "SphereRadius");
  const placement = numberValue(data, "SpherePlacementRadius", 150),
    limit = numberValue(data, "SpheresMax", 1000);
  for (let i = 0; i < limit; i++) {
    const radius = (r.x || 3) + random() * ((r.y || 20) - (r.x || 3)),
      theta = random() * Math.PI * 2,
      dist = Math.sqrt(random()) * placement;
    const center = new THREE.Vector3(
      Math.cos(theta) * dist,
      radius,
      -Math.sin(theta) * dist,
    );
    if (
      arr.some(
        (s) => s.center.distanceToSquared(center) < (radius + s.values[3]) ** 2,
      )
    )
      continue;
    const color = hsv(random, random()),
      chance = random(),
      metal = chance < (part === 1 ? 0.5 : 0.4),
      emissive = part > 1 && chance >= 0.8;
    const diffuse = emissive || metal ? [0, 0, 0] : color,
      spec = emissive ? [0, 0, 0] : metal ? color : [0.04, 0.04, 0.04];
    const emission = emissive ? hsv(random, 3 + random() * 5) : [0, 0, 0];
    arr.push({
      center,
      bounds: new THREE.Box3(
        center.clone().addScalar(-radius),
        center.clone().addScalar(radius),
      ),
      values: [
        ...block(center, radius),
        ...diffuse,
        0,
        ...spec,
        random(),
        ...emission,
        0,
      ],
    });
  }
  if (part !== 3) return arr;
  ctx.scene.updateMatrixWorld();
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  ctx.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    let owner: THREE.Object3D | null = mesh;
    while (
      owner &&
      !owner.userData.unity?.behaviours?.some(
        (s: { type: string; enabled: boolean }) =>
          s.type?.endsWith("RayTracingObjectPart3") && s.enabled,
      )
    )
      owner = owner.parent;
    if (!owner) return;
    const p = mesh.geometry.attributes.position,
      ix = mesh.geometry.index,
      count = ix ? ix.count : p.count;
    for (let j = 0; j + 2 < count; j += 3) {
      a.fromBufferAttribute(p, ix ? ix.getX(j) : j).applyMatrix4(
        mesh.matrixWorld,
      );
      b.fromBufferAttribute(p, ix ? ix.getX(j + 1) : j + 1).applyMatrix4(
        mesh.matrixWorld,
      );
      c.fromBufferAttribute(p, ix ? ix.getX(j + 2) : j + 2).applyMatrix4(
        mesh.matrixWorld,
      );
      const bounds = new THREE.Box3()
        .setFromPoints([a, b, c])
        .expandByScalar(0.00001);
      arr.push({
        bounds,
        center: bounds.getCenter(new THREE.Vector3()),
        values: [...block(a, -1), ...block(b), ...block(c), 0, 0, 0, 0],
      });
    }
  });
  return arr;
}

function packFloats(values: number[], maxSize: number) {
  const count = Math.max(1, Math.ceil(values.length / 4)),
    width = Math.min(maxSize, 2 ** Math.ceil(Math.log2(Math.sqrt(count)))),
    height = Math.ceil(count / width);
  if (height > maxSize)
    throw new Error("Ray tracing input exceeds WebGL texture capacity");
  const floats = new Float32Array(width * height * 4);
  floats.set(values);
  const texture = new THREE.DataTexture(
    floats,
    width,
    height,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  texture.needsUpdate = true;
  return texture;
}

// Stackless binary BVH. Each internal node stores the index immediately following its subtree.
function packScene(objects: Primitive[], limit: number) {
  const geometry: number[] = [],
    nodes: number[] = [];
  function build(list: Primitive[]) {
    const start = nodes.length / 8,
      bounds = new THREE.Box3();
    for (const p of list) bounds.union(p.bounds);
    nodes.push(...block(bounds.min), ...block(bounds.max, -1));
    if (list.length === 1) {
      nodes[start * 8 + 7] = geometry.length / 16;
      geometry.push(...list[0].values);
    } else {
      const size = bounds.getSize(new THREE.Vector3()),
        axis =
          size.x >= size.y && size.x >= size.z
            ? "x"
            : size.y > size.z
              ? "y"
              : "z";
      list.sort((a, b) => a.center[axis] - b.center[axis]);
      const mid = list.length >>> 1;
      build(list.slice(0, mid));
      build(list.slice(mid));
    }
    nodes[start * 8 + 3] = nodes.length / 8;
  }
  if (objects.length) build(objects);
  return {
    objects: packFloats(geometry, limit),
    nodes: packFloats(nodes, limit),
    count: nodes.length / 8,
  };
}

const tracer = `
struct Hit { float t; vec3 n; vec3 diffuse; vec3 spec; float smoothness; vec3 emission; };
vec4 loadRecord(sampler2D bufferTex,int i) { int width=textureSize(bufferTex,0).x; return texelFetch(bufferTex,ivec2(i%width,i/width),0); }
float hash(inout float seed){seed+=.731;return fract(sin(seed*127.1)*43758.5453);}
float energy(vec3 x){return dot(x,vec3(1./3.));}
vec3 hemi(vec3 n,float alpha,inout float seed){
  float c=pow(hash(seed),1./(alpha+1.)),s=sqrt(max(0.,1.-c*c)),a=6.2831853*hash(seed);
  vec3 t=normalize(cross(abs(n.y)<.95?vec3(0,1,0):vec3(1,0,0),n));
  return normalize(t*cos(a)*s+cross(n,t)*sin(a)*s+n*c);
}
Hit trace(vec3 ro,vec3 rd){
  Hit h=Hit(1e20,vec3(0,1,0),vec3(part<1.5?.8:part<2.5?.3:.5),vec3(.03),.2,vec3(0.));
  float ground=-ro.y/rd.y; if(ground>.0001)h.t=ground;
  vec3 inv=vec3(1.)/mix(rd,vec3(.0000001),lessThan(abs(rd),vec3(.0000001)));
  for(int n=0;n<int(nodeCount);){
    vec4 lo=loadRecord(nodes,n*2),hi=loadRecord(nodes,n*2+1);
    vec3 t0=(lo.xyz-ro)*inv,t1=(hi.xyz-ro)*inv,a=min(t0,t1),b=max(t0,t1);
    float nearT=max(0.,max(max(a.x,a.y),a.z)),farT=min(min(b.x,b.y),b.z);
    if(nearT>farT||nearT>=h.t){n=int(lo.w);continue;}
    n++; int j=int(hi.w);if(j<0)continue;
    vec4 data=loadRecord(objects,j*4);
    vec4 b1=loadRecord(objects,j*4+1),b2=loadRecord(objects,j*4+2);
    if(data.w>=0.){
      vec3 oc=ro-data.xyz;float proj=dot(oc,rd),dis=proj*proj-dot(oc,oc)+data.w*data.w;
      if(dis<0.)continue;float root=sqrt(dis),s=-proj-root;if(s<=.0001)s=-proj+root;
      if(s<=.0001||s>=h.t)continue;
      h=Hit(s,normalize(ro+rd*s-data.xyz),b1.rgb,b2.rgb,b2.a,loadRecord(objects,j*4+3).rgb);
    }else{
      vec3 e1=b1.xyz-data.xyz,e2=b2.xyz-data.xyz,p=cross(rd,e2);
      float det=dot(e1,p);if(abs(det)<1e-7)continue;float invDet=1./det;
      vec3 v=ro-data.xyz;float u=dot(v,p)*invDet;if(u<0.||u>1.)continue;
      vec3 q=cross(v,e1);float w=dot(rd,q)*invDet,s=dot(e2,q)*invDet;
      if(w<0.||u+w>1.||s<=.0001||s>=h.t)continue;
      vec3 normal=normalize(cross(e1,e2));h=Hit(s,faceforward(normal,rd,normal),vec3(0.),vec3(.65),.99,vec3(0.));
    }
  }
  return h;
}
vec3 sky(vec3 d){
  if(hasSky>.5) return texture2D(skyMap,fract(vec2(-atan(d.x,d.z)/6.2831853,-acos(clamp(d.y,-1.,1.))/3.14159265))).rgb*(part<1.5?1.8:1.);
  return mix(vec3(.26,.35,.48),vec3(.58,.72,.88),clamp(d.y*.5+.5,0.,1.));
}`;
const rays = `
float seed=dot(uv*viewport,vec2(12.9898,78.233))+sampleNumber*17.7;
vec2 jitter=vec2(hash(seed),hash(seed))-.5;
vec4 ray=inverseProjection*vec4((uv+jitter*texel)*2.-1.,1.,1.);
vec3 ro=cameraWorld[3].xyz,rd=normalize(mat3(cameraWorld)*ray.xyz);
vec3 result=vec3(0.),throughput=vec3(1.);
for(int bounce=0;bounce<8;bounce++){
  Hit hit=trace(ro,rd);
  if(hit.t>1e19){result+=throughput*sky(rd);break;}
  ro+=rd*hit.t+hit.n*.001;
  if(part<1.5){
    if(trace(ro,lightDir).t>1e19)result+=throughput*max(0.,dot(hit.n,lightDir))*hit.diffuse*lightStrength;
    rd=reflect(rd,hit.n);throughput*=hit.spec;
  }else{
    result+=throughput*hit.emission;
    hit.diffuse=min(vec3(1.)-hit.spec,hit.diffuse);
    float s=energy(hit.spec),d=energy(hit.diffuse),p=hash(seed);
    if(p<s){
      float alpha=pow(1000.,hit.smoothness*hit.smoothness);
      rd=hemi(reflect(rd,hit.n),alpha,seed);throughput*=hit.spec/max(s,1e-6)*clamp(dot(hit.n,rd)*(alpha+2.)/(alpha+1.),0.,1.);
    }else if(p<s+d){rd=hemi(hit.n,1.,seed);throughput*=hit.diffuse/max(d,1e-6);}
    else break;
  }
  if(max(max(throughput.r,throughput.g),throughput.b)<.0001)break;
}
if(sampleNumber<.5) return result;
return mix(sampleInput(uv),result,1./(1.+sampleNumber));`;

export function installRaytracing(
  ctx: UnityBehaviorContext,
  part: number,
  data: SerializedBehavior,
): UnityBehavior {
  const objects = primitives(ctx, data, part);
  const usesMesh = objects.some((p) => p.values[3] === -1);
  const geometry = packScene(objects, ctx.renderer.capabilities.maxTextureSize);
  const ref = vectorValue(data, "SkyboxTexture"),
    sky = ctx.textures?.get(String(ref.guid) + "_" + ref.fileID);
  const program = new CameraPasses(ctx),
    ratio = 2;
  let history = program.buffer(ratio),
    next = program.buffer(ratio),
    samples = 0,
    advance = true;
  const sun = new THREE.Vector3(0.45, 0.85, 0.3).normalize();
  let lightIntensity = 1;
  ctx.scene.traverse((obj) => {
    if ((obj as THREE.DirectionalLight).isDirectionalLight) {
      const l = obj as THREE.DirectionalLight,
        tmp = new THREE.Vector3();
      sun
        .subVectors(l.getWorldPosition(sun), l.target.getWorldPosition(tmp))
        .normalize();
      lightIntensity = l.intensity;
    }
  });
  const sampleNumber = { value: 0 };
  const pass = program.pass(
    rays,
    {
      objects: { value: geometry.objects },
      nodes: { value: geometry.nodes },
      nodeCount: { value: geometry.count },
      skyMap: { value: sky || geometry.objects },
      hasSky: { value: sky ? 1 : 0 },
      lightDir: { value: sun },
      lightStrength: { value: lightIntensity },
      part: { value: part },
      sampleNumber,
    },
    false,
    tracer,
  );
  const display = program.pass("return sampleInput(uv);", {}, true);
  const lastView = new THREE.Matrix4(),
    lastProjection = new THREE.Matrix4();
  return {
    implemented: [
      data.script,
      ...(usesMesh
        ? ["Assets/Scenes/RayTracing/Tutorial/part3/RayTracingObjectPart3.cs"]
        : []),
      "Assets/Scenes/RayTracing/Tutorial/part" +
        part +
        "/RayTracingShaderPart" +
        part +
        ".compute",
    ],
    update(_time, dt) {
      // Pointer/UI redraws while paused must not advance the Monte Carlo sequence.
      if (dt > 0) advance = true;
    },
    render() {
      ctx.camera.updateWorldMatrix(true, false);
      if (
        !ctx.camera.matrixWorld.equals(lastView) ||
        !ctx.camera.projectionMatrix.equals(lastProjection)
      ) {
        samples = 0;
        lastView.copy(ctx.camera.matrixWorld);
        lastProjection.copy(ctx.camera.projectionMatrix);
      }
      const target = ctx.renderer.getRenderTarget();
      if (advance || samples === 0) {
        sampleNumber.value = samples++;
        program.draw(pass, history, next);
        [history, next] = [next, history];
        advance = false;
      }
      program.draw(display, history, target);
    },
    resize() {
      program.resize();
      samples = 0;
    },
    dispose() {
      geometry.objects.dispose();
      geometry.nodes.dispose();
      program.dispose();
    },
  };
}
