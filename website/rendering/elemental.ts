import * as T from "three";
import { bindQuinnUniforms, followQuinnOutline, quinnMapGLSL, quinnLighting, outlineNormals, outlineProjection, quinnOutlineMaterial, type QuinnMaps } from "../../skills/instanced-grass/src/quinn-npr";
import { quinnPreset, trackQuinnMaterial } from "../../skills/instanced-grass/src/quinn-style";

type Values = Record<string, string | number | boolean>;
type Model = {
  readonly model?: string;
  readonly quinnMaps?: QuinnMaps;
  geometry: T.BufferGeometry;
  bounds: T.Box3;
  version: number;
  update(seconds: number, attributes: "surface"): boolean;
  dispose(): void;
};
export type Host = {
  scene: T.Object3D;
  previewModel?: Model;
  camera?: T.PerspectiveCamera;
  canvas?: HTMLCanvasElement;
  orbit?: import("three/addons/controls/OrbitControls.js").OrbitControls;
  requestDraw?(): void;
};
type Config = {
  duration: number;
  view: [number, number, number];
  frame: [number, number, number];
  floor?: number;
  extent: number;
  fields: string[];
  /** Uniform scale applied to effect geometry, leaving a body model at true size. */
  scale?: number;
  /** Add light to a mirror target without masking the surface underneath. */
  glowPreservesAlpha?: boolean;
  // After release the model can move independently of ballistic particles.
  releasePose?: number;
};

const common = /* glsl */ `
uniform float t,p,fxScale;
uniform vec3 tint;
varying vec2 st;
varying vec3 point3, faceN, seed;
varying float id;
const float tau=6.2831853;
float sq(float x){return x*x;}
float sat(float x){return clamp(x,0.,1.);}
float bell(float x,float w){return exp(-sq(x/w));}
// Four narrow rays and a soft core, in billboard coordinates.
float glint(vec2 v){
  vec2 d=abs(v);
  float rays=sat(1.-d.x-d.y-32.*d.x*d.y);
  return sq(rays)+.36*bell(length(v),.21);
}
float pulse(float a,float b,float c,float d){return smoothstep(a,b,p)*(1.-smoothstep(c,d,p));}
vec2 polar(float a){return vec2(cos(a),sin(a));}
mat2 spin(float a){vec2 v=polar(a);return mat2(v.x,v.y,-v.y,v.x);}
float hash(vec2 q){
  vec3 r=fract(q.xyx*vec3(.1031,.1030,.0973));
  r+=dot(r,r.yzx+33.33);return fract((r.x+r.y)*r.z);
}
float grain2(vec2 q){
  vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 q){
  mat2 m=mat2(1.66,1.24,-1.24,1.66);
  return .55*grain2(q)+.29*grain2(m*q+3.)+.16*grain2(m*m*q);
}
`;

// The cut turns each piece separately. Derive the normal-map frame from
// the displaced surface before the mask discards either side of the seam.
const characterInputs = /* glsl */ `
  uniform bool isQuinn;
  varying float vQuinnSlot;
  varying vec3 viewPoint;
  #define USE_NORMALMAP_TANGENTSPACE
  #include <normalmap_pars_fragment>
  #undef USE_NORMALMAP_TANGENTSPACE
  ${quinnLighting}
  ${quinnMapGLSL}
`;
const characterSurface = /* glsl */ `
  vec3 surfaceNormal = normalize(faceN);
  if (isQuinn && quinnTextured) {
    vec3 albedo, normalTS;
    float gloss, ao;
    quinnInputs(st, vQuinnSlot, albedo, normalTS, gloss, ao);
    surfaceNormal = normalize(getTangentFrame(viewPoint, surfaceNormal, st) * normalTS);
    col = quinnBase(surfaceNormal, vec3(0.,0.,1.), albedo, gloss) * ao * ${quinnPreset.brightness.toFixed(1)};
  } else if(isQuinn) col=quinnBase(surfaceNormal,vec3(0.,0.,1.));
`;

// Return the gap between the two nearest sites and a stable cell ID.
export const cells = /* glsl */ `
vec2 cell(vec2 uv){
  vec2 g=floor(uv),q=fract(uv);float a=5.,b=5.,k=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 i=vec2(x,y), h=vec2(hash(g+i),hash(g+i+51.31));
    vec2 v=i+.14+.72*h-q;float d=dot(v,v);
    if(d<a){b=a;a=d;k=h.x;}else b=min(b,d);
  }
  return vec2(sqrt(b)-sqrt(a),k);
}`;

export function sequence(host: Host, config: Config) {
  const root = new T.Group();
  const uniforms: Record<string, T.IUniform> = {
    t: { value: 0 },
    p: { value: 0 },
    tint: { value: new T.Color() },
    fxScale: { value: config.scale ?? 1 },
  };
  const declarations = config.fields
    .map((k) => {
      uniforms[k] = { value: 0 };
      return "uniform float " + k + ";";
    })
    .join("\n");
  const model = host.previewModel;
  const framing = new T.Box3();
  const motion = new T.Box3();
  const size = new T.Vector3(...config.frame);
  const center = new T.Vector3();
  const layout = {
    kind: "grounded" as const,
    motion,
    framing,
    supportY: config.floor ?? 0,
  };
  const silhouettes: { hull: T.Mesh; sync: () => void }[] = [];
  const quinn = { value: false };
  let refreshNormals: (() => void) | undefined;
  let version = -1;
  function fit() {
    center.set(0, layout.supportY + size.y * 0.5, 0);
    if (model) {
      version = model.version;
      quinn.value = model.model === "quinn";
      bindQuinnUniforms(uniforms, quinn.value ? model.quinnMaps : undefined);
      refreshNormals = quinn.value ? outlineNormals(model.geometry) : undefined;
      for (const { hull, sync } of silhouettes) {
        hull.visible = quinn.value;
        sync();
      }
      model.bounds.getCenter(center);
      layout.supportY = model.bounds.min.y;
      model.bounds.getSize(size);
      // Include side effects such as the shell spires when portrait framing
      // is limited by the width of the subject rather than its height.
      size.x = Math.max(config.frame[0], 2.1, size.x + .4);
      size.z = Math.max(1.1, size.z + 0.24);
      size.y += 0.35;
      uniforms.baseY.value = layout.supportY;
      uniforms.bodyH.value = model.bounds.max.y - layout.supportY;
    }
    framing.setFromCenterAndSize(center, size);
    motion.copy(framing).expandByScalar(config.extent);
  }
  if (model) {
    uniforms.baseY = { value: 0 };
    uniforms.bodyH = { value: 0 };
  }
  fit();
  const header =
    common + declarations + (model ? "\nuniform float baseY,bodyH;" : "");
  const layers: T.Mesh<T.BufferGeometry, T.ShaderMaterial>[] = [];
  function layer(
    geometry: T.BufferGeometry,
    vertex: string,
    fragment: string,
    mode: "glow" | "solid" | "glass" = "glow",
    count = 1,
    functions = "",
    clip = "",
  ) {
    if (count > 1) {
      const batch = new T.InstancedBufferGeometry();
      batch.index = geometry.index;
      for (const [name, attr] of Object.entries(geometry.attributes))
        batch.setAttribute(name, attr);
      batch.instanceCount = count;
      geometry = batch;
    }
    // Supply the character's lit base before an effect adds frost, heat or
    // other surface detail. The same layer can also display a primitive.
    const character = mode === "solid" && model && geometry === model.geometry;
    if (character) uniforms.isQuinn = quinn;
    const vertexShader = (ink: boolean) =>
        (ink ? `
          uniform float outlineWidth;
          uniform vec2 viewportSize;
          attribute vec3 outlineNormal;
          ${outlineProjection}
        ` : "") +
        header +
        "\n#define IS_VERTEX\n" +
        (character && !ink ? "#define QUINN_SURFACE\nattribute float quinnSlot; varying float vQuinnSlot;\n" : "") +
        (model ? "\nattribute vec3 anchor;" : "") +
        functions +
        `
     #if defined(DEFORMED_VIEW) || defined(QUINN_SURFACE)
       varying vec3 viewPoint;
     #endif
     void main(){
       id=float(gl_InstanceID);
       seed=vec3(hash(vec2(id,41.)),hash(vec2(id,28.)),hash(vec2(id,91.)));
       st=uv;vec3 pos=position;
       vec3 surfaceAxis=${ink ? "outlineNormal" : "normal"};
       ${vertex}
       ${character ? "" : "pos *= fxScale;"}
       point3=pos;
       faceN=normalMatrix*surfaceAxis;
       #ifdef QUINN_SURFACE
         vQuinnSlot=quinnSlot;
       #endif
       #if defined(DEFORMED_VIEW) || defined(QUINN_SURFACE)
         viewPoint=(modelViewMatrix*vec4(pos,1.)).xyz;
       #endif
       gl_Position=${ink ? "quinnOutline(pos,surfaceAxis,outlineWidth,viewportSize.y)" : "projectionMatrix*modelViewMatrix*vec4(pos,1.)"};
     }`;
    const mat = new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      transparent: mode !== "solid",
      depthWrite: mode === "solid",
      blending: mode === "glow" ? T.AdditiveBlending : T.NormalBlending,
      vertexShader: vertexShader(false),
      fragmentShader:
        header +
        (character ? characterInputs : "") +
        functions +
        `
     void main(){
       vec3 col=vec3(1.);
       ${character ? characterSurface : ""}
       float opacity=1.;
       ${clip}
       ${fragment}
       gl_FragColor=vec4(max(col,vec3(0.)),sat(opacity));
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`,
    });
    if (mode === "glow" && config.glowPreservesAlpha) {
      mat.blending = T.CustomBlending;
      mat.blendSrc = T.SrcAlphaFactor;
      mat.blendDst = T.OneFactor;
      mat.blendSrcAlpha = T.ZeroFactor;
      mat.blendDstAlpha = T.OneFactor;
    }
    mat.userData.previewDeformation = true;
    mat.forceSinglePass = true;
    const mesh = new T.Mesh(geometry, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = mode === "solid" ? 0 : mode === "glass" ? 2 : 3;
    root.add(mesh);
    layers.push(mesh);
    if (character) {
      // The hull must share both the vertex displacement and the cut mask.
      // Keep the same uniform object: skills also bind motion after layer().
      const ink = quinnOutlineMaterial(clip ? {
        fragment: header + functions + "\nvoid maskFragment(){\n" + clip + "\n}",
      } : undefined);
      Object.assign(uniforms, ink.uniforms);
      ink.uniforms = uniforms;
      ink.vertexShader = vertexShader(true);
      ink.userData.previewDeformation = true;
      const hull = new T.Mesh(geometry, ink);
      hull.userData.quinnOutline = true;
      hull.frustumCulled = false;
      hull.visible = quinn.value;
      hull.renderOrder = 1;
      mesh.add(hull);
      layers.push(hull);
      const updateStyle = followQuinnOutline(ink, () => !!model.quinnMaps);
      const sync = () => {
        trackQuinnMaterial(mat, quinn.value && !!model.quinnMaps);
        updateStyle();
      };
      sync();
      silhouettes.push({ hull, sync });
    }
    return mesh;
  }
  function strip(
    count: number,
    segments: number,
    vertex: string,
    fragment: string,
    mode: "glow" | "solid" | "glass" = "glow",
    rows = 1,
    functions = "",
  ) {
    return layer(
      new T.PlaneGeometry(1, 1, segments, rows),
      vertex,
      fragment,
      mode,
      count,
      functions,
    );
  }
  function disk(
    vertex: string,
    fragment: string,
    count = 1,
    mode: "glow" | "glass" = "glow",
    functions = "",
  ) {
    return strip(
      count,
      1,
      "vec2 q=uv*2.-1.;pos=vec3(q.x,0.,q.y);" + vertex,
      "vec2 q=st*2.-1.;float r=length(q);if(r>1.)discard;float angle=atan(q.y,q.x);" +
        fragment,
      mode,
      1,
      functions,
    );
  }
  function flare(vertex: string, fragment: string, count = 1, functions = "") {
    return strip(
      count,
      1,
      "vec2 q=uv*2.-1.;vec2 radius=vec2(1.);pos=vec3(0.);" +
        vertex +
        "pos+=vec3(q*radius,0.)*mat3(modelViewMatrix);",
      "vec2 q=st*2.-1.;float r=length(q);if(r>1.)discard;" +
        fragment +
        "opacity*=1.-smoothstep(.5,1.,r);",
      "glow",
      1,
      functions,
    );
  }
  // Surface attachments follow the current pose, including imported geometry.
  const attachments: T.InstancedBufferAttribute[] = [];
  function attach(mesh: T.Mesh) {
    const attr = new T.InstancedBufferAttribute(
      new Float32Array(
        (mesh.geometry as T.InstancedBufferGeometry).instanceCount * 3,
      ),
      3,
    );
    attr.setUsage(T.DynamicDrawUsage);
    mesh.geometry.setAttribute("anchor", attr);
    attachments.push(attr);
  }
  function finish(modelTime?: (seconds: number) => number) {
    host.scene.add(root);
    let rate = 1;
    let lastPoseTime = 0;
    let anchorTime = -1;
    function sample(poseTime: number) {
      if (model && poseTime > 0 && poseTime < lastPoseTime)
        model.update(0, "surface");
      lastPoseTime = poseTime;
      return model?.update(poseTime, "surface");
    }
    return {
      layout,
      previewModel: model,
      homeOffset: new T.Vector3(...config.view),
      timeline: {
        duration: config.duration,
        modelTime,
        advance: (time: number, delta: number) =>
          (time + delta * rate) % config.duration,
      },
      set(values: Values) {
        rate = Number(values.playRate);
        for (const key of config.fields)
          uniforms[key].value = Number(values[key]);
        uniforms.tint.value.set(values.tint);
      },
      update(seconds: number) {
        const phase = seconds % config.duration;
        uniforms.t.value = seconds;
        uniforms.p.value = phase;
        const changed = model && version !== model.version;
        if (changed) fit();
        // The sampler resets to pose zero on rewind. Advance from zero to the
        // requested pose even when a seek skips the start of the loop.
        const poseTime = modelTime?.(seconds) ?? seconds;
        const anchorPose = Math.min(poseTime, config.releasePose ?? Infinity);
        const released = anchorPose < poseTime;
        const poseChanged =
          (!released || changed || anchorTime !== anchorPose) &&
          sample(anchorPose);
        if (model && (changed || poseChanged || anchorTime < 0)) {
          const pos = model.geometry.getAttribute("position");
          for (const attr of attachments) {
            for (let i = 0; i < attr.count; i++) {
              const j = Math.floor(
                ((i * 0.61803398875 + 0.317) % 1) * pos.count,
              );
              attr.setXYZ(i, pos.getX(j), pos.getY(j), pos.getZ(j));
            }
            attr.needsUpdate = true;
          }
        }
        anchorTime = anchorPose;
        if (released) sample(poseTime);
        refreshNormals?.();
      },
      dispose() {
        root.removeFromParent();
        for (const mesh of layers) {
          mesh.material.dispose();
          if (mesh.geometry !== model?.geometry) mesh.geometry.dispose();
        }
        model?.dispose();
      },
    };
  }
  return { layer, strip, flare, disk, attach, finish, header };
}
