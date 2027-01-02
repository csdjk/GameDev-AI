import type * as Three from "three";

import { fieldInput, type FieldHost } from "../../../website/rendering/field-input.ts";
import { attachQuinnOutline, bindQuinnMaterial, quinnMaterial, type QuinnMaps } from "../../instanced-grass/src/quinn-npr.ts";

// A host may provide its shared animated surface or use the deforming knot.
type PreviewModel = {
  geometry: Three.BufferGeometry; bounds: Three.Box3; version: number; animated?: boolean;
  state?: { phase: number; duration: number };
  restorePhase?(seconds: number): boolean;
  update(time: number, attributes?: "surface" | "full"): boolean; dispose(): void;
  readonly quinnMaps?: QuinnMaps;
};
type Host = FieldHost & {
  THREE: typeof Three; scene: Three.Scene; camera: Three.PerspectiveCamera; renderer?: Three.WebGLRenderer;
  lang?: "zh" | "en"; previewModel?: PreviewModel;
};
type Values = Record<string, string | number | boolean>;
const finite = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

// The release band sweeps the surface on its own. The pointer adds a local
// screen-space opening on top of it: the NPR surface and outline are erased
// there, the wire grid shows through and nearby grains curl around the point.
const spotUniforms = /* glsl */ `
uniform vec2 uSpot, uViewport;
uniform float uAspect, uSpotR, uSpotW;
`;
const spotFunctions = /* glsl */ `
float spotHash(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float spotNoise(vec2 q){
  vec2 i=floor(q), f=fract(q); f=f*f*(3.-2.*f);
  return mix(mix(spotHash(i),spotHash(i+vec2(1,0)),f.x),mix(spotHash(i+vec2(0,1)),spotHash(i+vec2(1,1)),f.x),f.y);
}
float spotField(vec2 frag, float time){
  vec2 p=(frag/max(uViewport,vec2(1.))-uSpot)*vec2(uAspect,1.);
  float n=spotNoise(p*15.+time*.4)*.6+spotNoise(p*37.-time*.55)*.4;
  float d=length(p)+(n-.5)*.42*uSpotR;
  return (1.-smoothstep(uSpotR*.55,uSpotR*1.02,d))*clamp(uSpotW,0.,1.);
}
`;

const releaseBandGLSL = /* glsl */ `
float releaseBand(vec3 p) {
  float height=mix(p.y/2.4,p.y*.4+.5,uModelDeform);
  height+=.068*sin(p.x*6.1+p.y*3.2)+.039*sin(p.z*9.-p.x*13.2);
  return smoothstep(height-.092,height+.092,uRelease);
}
`;

const deformation = /* glsl */ `
uniform float uModelDeform, uRelease;
uniform vec4 uPull;
${spotUniforms}
${releaseBandGLSL}
float spotReach(vec3 p) {
  vec4 clip=projectionMatrix*modelViewMatrix*vec4(p,1.);
  vec2 uv=clip.xy/max(clip.w,1e-4)*.5+.5;
  float d=length((uv-uSpot)*vec2(uAspect,1.));
  return (1.-smoothstep(uSpotR*.45,uSpotR,d))*clamp(uSpotW,0.,1.);
}
float released(vec3 p) {
  return max(releaseBand(p), spotReach(p));
}
vec3 deform(vec3 p,float t) {
  if (uModelDeform < .5) return p;
  float a=.27*sin(t*1.1+p.y*2.4);
  float c=cos(a),s=sin(a);
  p.xz=mat2(c,-s,s,c)*p.xz;
  p.x+=.14*sin(p.y*2.8+t*1.3);
  p.y+=.07*sin(p.z*3.+t*1.5);
  return p;
}
vec3 drift(vec3 p,vec3 n,float seed,float birth,float age,float spread) {
  vec3 origin=deform(p,birth);
  vec3 direction=normalize(n+vec3(.15*sin(seed*29.),.3,.15*cos(seed*17.)));
  vec3 wind=vec3(.24*sin(birth+seed*12.),.2,.24*cos(birth*.7+seed*9.));
  float scatter=fract(seed*213.07);
  float charge=released(p);
  float a=p.y*5.89+.77*seed+age*1.93+birth*1.61+p.z*.83;
  float side=step(.5,seed)*2.-1.;
  vec3 orbit=vec3((.61+.39*cos(a))*side,.29+.36*sin(a),sin(a)*side*.67);
  vec3 travel=direction*age*.24+wind*age*age*.12+orbit*(1.-exp(-age*1.37))*.84;
  float distance=spread*(.036+1.32*charge)*(.122+1.16*scatter*scatter);
  vec3 q=origin+travel*distance;
  // A fraction of the released grains describe a helix along the moving
  // fracture. Start with the same birth position and blend out with age.
  float turn=seed*19.+age*3.62+birth*1.1;
  float band=1.-smoothstep(.0,.25,abs(mix(p.y/2.4,p.y*.4+.5,uModelDeform)-uRelease));
  float wake=smoothstep(.14,.72,age)*smoothstep(.62,.8,scatter)*band;
  vec3 arc=vec3(cos(turn)*1.17,.215*sin(turn*2.)+.032,sin(turn)*.72);
  q=mix(q,origin+arc*spread*1.39,wake);
  // The pointer curls released grains into a spiral around itself. Earlier
  // builds collapsed every grain onto the pointer point, which read as a
  // smeared blob instead of orbiting arcs.
  float engage=uPull.w*charge*smoothstep(.0,.34,age);
  if (engage > .001) {
    vec2 offset=q.xy-uPull.xy;
    float dist=length(offset);
    float turnIn=engage*(.72+1.08*scatter)*side;
    float radial=mix(dist,.16+.5*scatter,min(1.,.62*engage));
    vec2 dir=dist > 1e-4 ? offset/dist : vec2(1.,0.);
    float cs=cos(turnIn),sn=sin(turnIn);
    vec2 curled=vec2(dir.x*cs-dir.y*sn,dir.x*sn+dir.y*cs);
    q=vec3(uPull.xy+curled*radial,mix(q.z,.16+.22*sin(turnIn*1.6),.42*engage));
  }
  return q;
}
`;

// Shared by the live effect and the native compute parity probe. The emitter
// owns its arrays independently of the character's replaceable geometry.
export function createEmissionSamples(T: typeof Three, source: Three.BufferGeometry, maxCount: number) {
  const points = new Float32Array(maxCount * 3);
  const normals = new Float32Array(maxCount * 3);
  const seeds = new Float32Array(maxCount);
  const triangleVertices = new Uint32Array(maxCount * 3);
  const barycentric = new Float32Array(maxCount * 3);
  const births = new Float64Array(maxCount).fill(NaN);
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  const ab = new T.Vector3(), ac = new T.Vector3();
  function sampleBirth(i: number) {
    const position = source.getAttribute("position"), normal = source.getAttribute("normal");
    a.set(0, 0, 0); b.set(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      const vertex = triangleVertices[i * 3 + k], weight = barycentric[i * 3 + k];
      a.addScaledVector(c.fromBufferAttribute(position, vertex), weight);
      b.addScaledVector(c.fromBufferAttribute(normal, vertex), weight);
    }
    a.toArray(points, i * 3);
    b.normalize().toArray(normals, i * 3);
  }
  function rebuildSamples() {
    const position = source.getAttribute("position"), indices = source.index;
    const triangles = Math.floor((indices?.count ?? position.count) / 3);
    const cumulative = new Float64Array(triangles);
    const vertex = (index: number) => indices?.getX(index) ?? index;
    let area = 0, seed = 93716;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let tri = 0; tri < triangles; tri++) {
      a.fromBufferAttribute(position, vertex(tri * 3));
      b.fromBufferAttribute(position, vertex(tri * 3 + 1));
      c.fromBufferAttribute(position, vertex(tri * 3 + 2));
      area += ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() * .5;
      cumulative[tri] = area;
    }
    for (let i = 0; i < maxCount; i++) {
      const pick = rnd() * area;
      let low = 0, high = triangles - 1;
      while (low < high) { const mid = (low + high) >>> 1; if (cumulative[mid] < pick) low = mid + 1; else high = mid; }
      const u = Math.sqrt(rnd()), v = rnd();
      const weights = [1 - u, u * (1 - v), u * v];
      for (let k = 0; k < 3; k++) {
        triangleVertices[i * 3 + k] = vertex(low * 3 + k);
        barycentric[i * 3 + k] = weights[k];
      }
      seeds[i] = rnd();
      sampleBirth(i);
    }
    births.fill(NaN);
  }
  rebuildSamples();
  return { points, normals, seeds, triangleVertices, barycentric, births, rebuildSamples, sampleBirth };
}

function particleUniforms(T: typeof Three, animated: boolean) {
  return {
    uModelDeform: { value: animated ? 0 : 1 }, uRelease: { value: .46 },
    uTime: { value: 0 }, uLife: { value: 1.8 }, uSpread: { value: .8 },
    uColor: { value: new T.Color("#58deff") }, uPull: { value: new T.Vector4(0, 0, 0, 0) },
    uSpotMode: { value: 0 }, uSpot: { value: new T.Vector2(.5, .5) },
    uViewport: { value: new T.Vector2(1, 1) }, uAspect: { value: 1 },
    uSpotR: { value: .18 }, uSpotW: { value: 0 },
  };
}

export type ParticleInputs = {
  T: typeof Three;
  uniforms: ReturnType<typeof particleUniforms>;
  samples: ReturnType<typeof createEmissionSamples>;
};

export type ParticleLayers = {
  surfaceMaterial: Three.Material;
  trailMat: Three.Material;
  particles: Three.Mesh | Three.Points;
  positions: Three.BufferAttribute;
  directions: Three.BufferAttribute;
  setCount(count: number): void;
  sync?(): void;
  // The surface material can show the wire grid only inside the pointer spot.
  // A layer that has not been ported to the screen-space mask leaves this off
  // so the demo keeps its original continuous wire surface.
  spots?: boolean;
};

function glslLayers({ T, uniforms, samples: { points, normals, seeds } }: ParticleInputs): ParticleLayers {
  const spectrum = /* glsl */ `
    uniform vec3 uColor;
    vec3 light(float hue,float energy){
      vec3 cool=mix(uColor*1.7,vec3(.29,.085,1.71),smoothstep(.49,.82,hue));
      return mix(cool,vec3(2.94,.76,.093),smoothstep(.857,.944,hue))+.35*energy;
    }
  `;
  const surfaceMaterial = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.FrontSide,
    vertexShader: deformation + `
      uniform float uTime;
      varying vec3 vNormal,vView;
      #ifdef DEFORMED_VIEW
        varying vec3 viewPoint;
      #endif
      varying float vRelease;
      varying vec2 vUv;
      void main() {
        vec3 p=deform(position,uTime);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        vView=-mv.xyz;
        #ifdef DEFORMED_VIEW
          viewPoint=mv.xyz;
        #endif
        vRelease=released(position);
        vNormal=normalize(normalMatrix*normal);
        vUv=uv;
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime, uSpotMode;
      varying float vRelease;
      varying vec3 vNormal,vView;
      varying vec2 vUv;
      ${spotUniforms}
      ${spotFunctions}
      void main() {
        if (uSpotMode > .5) {
          // Pointer opening: only the wire grid remains, drawn in the particle color.
          float m=spotField(gl_FragCoord.xy,uTime);
          if (m < .5) discard;
          float rim=pow(max(0.,1.-abs(dot(normalize(vNormal),normalize(vView)))),2.3);
          vec2 st=vUv*vec2(67.,36.);
          vec2 edge=abs(fract(st)-.5)/max(fwidth(st),vec2(.001));
          float wire=1.-smoothstep(.16,1.1,min(edge.x,edge.y));
          float side=max(0.,dot(normalize(vNormal),normalize(vec3(-.48,.62,.59))));
          vec3 color=uColor*(1.1*wire+.32*rim+.1*side);
          gl_FragColor=vec4(color,clamp(wire*.76+.3*rim,0.,1.)*smoothstep(.5,.72,m));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        float rim=pow(max(0.,1.-abs(dot(normalize(vNormal),normalize(vView)))),2.3);
        vec2 st=vUv*vec2(67.,36.);
        vec2 edge=abs(fract(st)-.5)/max(fwidth(st),vec2(.001));
        float wire=1.-smoothstep(.16,1.1,min(edge.x,edge.y));
        float wave=.5+.5*cos(vView.y*8.+uTime*2.);
        float diffuse=.12+.78*max(0.,dot(normalize(vNormal),normalize(vec3(-.48,.62,.59))));
        vec3 solid=mix(uColor,vec3(.048,.065,.21),.86)*diffuse;
        float glow=4.*vRelease*(1.-vRelease);
        vec3 coating=uColor*(1.24*rim+.115*wire+.14*pow(wave,24.));
        vec3 lineColor=mix(uColor*1.73,vec3(2.63,.64,.148),vRelease);
        vec3 color=solid+coating+lineColor*glow*glow+vec3(1.22,.72,.31)*pow(glow,17.);
        gl_FragColor=vec4(color,mix(.994,.022,vRelease*vRelease));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const drawingArea = new T.Vector4();
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(points, 3));
  geo.setAttribute("aNormal", new T.BufferAttribute(normals, 3));
  geo.setAttribute("aSeed", new T.BufferAttribute(seeds, 1));
  geo.setDrawRange(0, 4200);
  const particleVertex = deformation + `
    uniform float uTime,uLife,uSpread,uResolution;
    attribute vec3 aNormal;
    attribute float aSeed;
    varying float vFade,vSpark,vHue;
    void main() {
      float age=fract(uTime/uLife+aSeed)*uLife;
      float birth=uTime-age;
      vec3 p=drift(position,aNormal,aSeed,birth,age,uSpread);
      vFade=smoothstep(0.,.08,age/uLife)*(1.-smoothstep(.45,1.,age/uLife));
      // Only grains on the release front are visible; the intact surface stays clean.
      vFade*=.96*released(position);
      vHue=fract(aSeed*47.1);
      vSpark=pow(fract(127.*aSeed),4.)*(.64+.36*sin(uTime*4.+aSeed*813.));
      vec4 mv=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      #ifdef WIREFRAME_VIEW
        gl_PointSize=1.;
      #else
        gl_PointSize=clamp((3.22+vSpark*11.8)*uResolution/max(.5,-mv.z),1.5,23.);
      #endif
    }
  `;
  const particleMat = new T.ShaderMaterial({
    uniforms: { ...uniforms, uResolution: { value: 6 } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: particleVertex,
    fragmentShader: spectrum + `
      varying float vFade,vSpark,vHue;
      void main() {
        float d=length(gl_PointCoord-.5)*2.;
        float alpha=(exp(-d*d*9.1)+.22*exp(-d*d*2.6))*(1.-smoothstep(.71,1.,d))*vFade;
        if(alpha<.005) discard;
        gl_FragColor=vec4(light(vHue,vSpark)+vec3(1.36,1.22,1.07)*vSpark*exp(-d*d*38.),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const particles = new T.Points(geo, particleMat);
  particles.onBeforeRender = renderer => {
    particleMat.uniforms.uResolution.value = Math.max(3.2, renderer.getCurrentViewport(drawingArea).w*.008);
  };
  const trailMat = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: deformation + `
      uniform float uTime,uLife,uSpread;
      attribute vec3 aNormal;
      attribute vec3 aBirth;
      attribute float aSeed;
      varying float vFade,vHue;
      void main() {
        float age=fract(uTime/uLife+aSeed)*uLife;
        float birth=uTime-age;
        float aLag=position.x;
        float sampleAge=max(0.,age-aLag*min(.28,uLife*.18));
        vec3 p=drift(aBirth,aNormal,aSeed,birth,sampleAge,uSpread);
        vHue=fract(aSeed*47.1);
        vFade=(1.-aLag*.98)*smoothstep(0.,.12,age/uLife)*(1.-smoothstep(.5,1.,age/uLife))*(.58*released(aBirth));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: spectrum + `
      varying float vFade,vHue;
      void main() {
        gl_FragColor=vec4(light(vHue,.0),vFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  for (const material of [surfaceMaterial, particleMat, trailMat]) material.userData.previewDeformation = true;
  return {
    surfaceMaterial, trailMat, particles, spots: true,
    positions: geo.getAttribute("position") as Three.BufferAttribute,
    directions: geo.getAttribute("aNormal") as Three.BufferAttribute,
    setCount: count => geo.setDrawRange(0, count),
  };
}

export function createDemo(host: Host,
  layers: (input: ParticleInputs) => ParticleLayers = glslLayers) {
  const { THREE: T, scene, lang = "zh", previewModel } = host;
  const root = new T.Group();
  const input = fieldInput(host, (point, local) => {
    root.worldToLocal(point);
    const oy = previewModel ? 1.2 : 0;
    local.set(point.x / 1.54, (point.y - oy) / 1.26);
    // Keep the grab area on the subject silhouette; the old fixed margin was
    // wider than the character, so presses on empty background stole the orbit.
    if (!previewModel) return Math.abs(local.x) < .81 && Math.abs(local.y) < 1.06;
    const b = previewModel.bounds;
    const halfX = Math.max(Math.abs(b.min.x), Math.abs(b.max.x)) + .08;
    return Math.abs(point.x) < Math.max(.36, halfX) && point.y > b.min.y - .06 && point.y < b.max.y + .06;
  }, 0, 1.2);
  scene.add(root);
  const source = previewModel?.geometry ?? new T.TorusKnotGeometry(.72, .22, 192, 12, 2, 3);
  if (!previewModel) source.rotateZ(Math.PI / 2);
  const uniforms = particleUniforms(T, !!previewModel);
  const maxCount = 8000, maxTrails = 1200;
  const samples = createEmissionSamples(T, source, maxCount);
  const { points, normals, seeds, births, rebuildSamples, sampleBirth } = samples;
  const { surfaceMaterial, trailMat, particles, positions, directions, setCount, sync, spots } = layers({ T, uniforms, samples });
  // The site preview shows the shared Quinn NPR surface while the release band
  // keeps sweeping the mesh into particles. The wire shell only appears inside
  // the pointer opening; the standalone example keeps its original wire surface.
  const useSpot = !!previewModel && !!spots && !!host.camera && !!host.canvas;
  const spotPoint = new T.Vector3();
  uniforms.uSpotMode.value = useSpot ? 1 : 0;
  const wire = new T.Mesh(source, surfaceMaterial);
  let npr: Three.MeshStandardMaterial | undefined;
  let hull: Three.Mesh | undefined;
  if (useSpot) {
    const shared = {
      uSpot: uniforms.uSpot, uViewport: uniforms.uViewport, uAspect: uniforms.uAspect,
      uSpotR: uniforms.uSpotR, uSpotW: uniforms.uSpotW, uTime: uniforms.uTime,
      uRelease: uniforms.uRelease, uModelDeform: uniforms.uModelDeform,
    };
    npr = quinnMaterial({
      uniforms: shared,
      declarations: "uniform float uTime;\nvarying float vMpRelease;\n" + spotUniforms + spotFunctions,
      vertexDeclarations: "uniform float uModelDeform, uRelease;\nvarying float vMpRelease;\n" + releaseBandGLSL,
      vertex: "vMpRelease = releaseBand(position);",
      fragment: /* glsl */ `
        float mpErase = vMpRelease;
        float mpSpot = spotField(gl_FragCoord.xy, uTime);
        if (mpErase > .84 || mpSpot > .84) discard;
        float mpEdge = smoothstep(.12, .5, mpErase) * (1. - smoothstep(.55, .84, mpErase));
        float mpRim = smoothstep(.3, .62, mpSpot) * (1. - smoothstep(.72, .92, mpSpot));
        outgoingLight = mix(outgoingLight, outgoingLight * vec3(2.3, 1.33, .82) + vec3(.78, .24, .02), max(mpEdge, mpRim) * .85);
      `,
    });
    npr.name = "Quinn NPR";
    bindQuinnMaterial(npr, previewModel.quinnMaps);
    surfaceMaterial.blending = T.AdditiveBlending;
  }
  const mesh = new T.Mesh(source, npr ?? surfaceMaterial);
  if (npr) {
    hull = attachQuinnOutline(mesh, {
      uniforms: {
        uSpot: uniforms.uSpot, uViewport: uniforms.uViewport, uAspect: uniforms.uAspect,
        uSpotR: uniforms.uSpotR, uSpotW: uniforms.uSpotW, uTime: uniforms.uTime,
        uRelease: uniforms.uRelease, uModelDeform: uniforms.uModelDeform,
      },
      vertex: "uniform float uModelDeform, uRelease;\nvarying float vMpRelease;\n" + releaseBandGLSL + /* glsl */ `
        void maskVertex() { vMpRelease = releaseBand(position); }
      `,
      fragment: "uniform float uTime;\nvarying float vMpRelease;\n" + spotUniforms + spotFunctions + /* glsl */ `
        void maskFragment() {
          if (vMpRelease > .84 || spotField(gl_FragCoord.xy, uTime) > .85) discard;
        }
      `,
    });
  }
  const geo = particles.geometry;
  particles.frustumCulled = false;
  root.add(mesh, particles);
  if (npr) root.add(wire);
  // Subdivide each wake along the same trajectory as its moving head.
  const trailGeo = new T.InstancedBufferGeometry();
  const segments = 14;
  const ages = new Float32Array((segments + 1) * 3);
  const links = new Uint16Array(2 * segments);
  for (let i = 0; i < segments; i++) {
    ages[3 * (i + 1)] = (i + 1) / segments;
    links[2 * i] = i;
    links[2 * i + 1] = i + 1;
  }
  trailGeo.setAttribute("position", new T.BufferAttribute(ages, 3));
  trailGeo.setIndex(new T.BufferAttribute(links, 1));
  // Node particles and trails are both instanced and can use one GPU buffer.
  // WebGL points still need an independent instanced view of the same samples.
  const shared = positions instanceof T.InstancedBufferAttribute;
  trailGeo.setAttribute("aBirth", shared ? positions : new T.InstancedBufferAttribute(points.subarray(0, maxTrails * 3), 3));
  trailGeo.setAttribute("aNormal", shared ? directions : new T.InstancedBufferAttribute(normals.subarray(0, maxTrails * 3), 3));
  trailGeo.setAttribute("aSeed", shared ? geo.getAttribute("aSeed") : new T.InstancedBufferAttribute(seeds.subarray(0, maxTrails), 1));
  trailGeo.instanceCount = maxTrails;
  const trailBirth = trailGeo.getAttribute("aBirth") as Three.BufferAttribute;
  const trailDirection = trailGeo.getAttribute("aNormal") as Three.BufferAttribute;
  if (previewModel && !shared) {
    for (const attr of [positions, directions, trailBirth, trailDirection]) attr.setUsage(T.DynamicDrawUsage);
  }
  function upload(attr: Three.BufferAttribute, first: number, end: number) {
    // Merge edits while a layer is hidden. One contiguous upload avoids a call
    // per birth. The node renderer also respects the version for static poses.
    const previous = attr.updateRanges[0];
    const start = Math.min(first * 3, previous?.start ?? Infinity);
    const limit = Math.max(end * 3, previous ? previous.start + previous.count : 0);
    attr.clearUpdateRanges();
    attr.addUpdateRange(start, limit - start);
    attr.needsUpdate = true;
  }
  const trails = new T.LineSegments(trailGeo, trailMat);
  // The line vertices describe age, not world positions. The emitter
  // already contributes every live birth point to the studio framing bounds.
  trails.userData.previewFraming = false;
  trailGeo.boundingSphere = new T.Box3().setFromBufferAttribute(trailBirth).getBoundingSphere(new T.Sphere());
  trails.frustumCulled = false;
  root.add(trails);
  let count = 4200, speed = 1, last = 0, modelVersion = previewModel?.version;
  // A grain stays at its birth pose as the rig moves away. Adjacent seeds
  // usually emit together, so a paused link needs just one pose per batch,
  // not thousands of positions. Bound both link size and work on restore.
  const birthPose = new Uint16Array(maxCount);
  const maxBatches = 192, clipSteps = 36 ** 3 - 1;
  let order = new Uint16Array(0);
  let replay: { clock: number; batches: string } | undefined;
  function seedOrder() {
    if (order.length !== count) order = Uint16Array.from({length: count}, (_, i) => i).sort((a,b) => seeds[a] - seeds[b]);
    return order;
  }
  function snapshot() {
    const contact = input.state.interactionState.snapshot();
    if (!last) return contact;
    let batches = "";
    if (previewModel?.animated && previewModel.state) {
      const indices = seedOrder();
      // For unusually slow emitters, coalesce runs into equal seed intervals.
      const word = (n: number) => n.toString(36).padStart(3,"0");
      for (let i = 0; i < count;) {
        const pose = birthPose[indices[i++]];
        while (i < count && birthPose[indices[i]] === pose) i++;
        batches += word(i) + word(pose);
        if (batches.length > maxBatches * 6) {
          batches = "";
          const stride = Math.ceil(count / maxBatches);
          for (let start = 0; start < count; start += stride) {
            const end = Math.min(start + stride, count);
            batches += word(end) + word(birthPose[indices[(start + end) >> 1]]);
          }
          break;
        }
      }
    }
    return contact + "~" + uniforms.uTime.value.toFixed(7) + "~" + batches;
  }
  function restore(value: string) {
    const [contact, clock, batches] = value.split("~");
    if (contact) input.state.interactionState.restore(contact);
    if (!clock || !Number.isFinite(+clock) || +clock < 0 || +clock > 172800 || batches === undefined ||
        batches.length > maxBatches * 6 || batches.length % 6 || /[^0-9a-z]/.test(batches)) return;
    replay = { clock: +clock, batches };
  }
  function restoreSamples(batches: string) {
    if (!batches || !previewModel?.animated || !previewModel.state || !previewModel.restorePhase) return;
    const { phase, duration } = previewModel.state;
    const indices = seedOrder();
    let first = 0;
    for (let j = 0; j < batches.length; j += 6) {
      const end = parseInt(batches.slice(j,j+3),36), pose = parseInt(batches.slice(j+3,j+6),36);
      if (end <= first || end > count) break;
      previewModel.restorePhase(pose / clipSteps * duration);
      for (; first < end; first++) {
        const i = indices[first];
        birthPose[i] = pose;
        sampleBirth(i);
      }
    }
    previewModel.restorePhase(phase);
  }
  const previewBounds = new T.Box3();
  const motion = new T.Box3();
  function measureEmitter() {
    if (!previewModel) return;
    previewBounds.copy(previewModel.bounds).expandByScalar(.38);
    // Bound the outward drift, the curved path and the manual attractor.
    const life = uniforms.uLife.value;
    const extent = Math.max(1.66, uniforms.uSpread.value * Math.max(1.71, 1.356 * 1.282 * (.24 * life + .24 * .12 * life * life + .84)));
    motion.copy(previewModel.bounds).expandByScalar(Math.max(.38, extent));
  }
  measureEmitter();
  return {
    ...input.state,
    interactionState: { snapshot, restore },
    homeOffset: new T.Vector3(.75, .55, 4.5),
    layout: previewModel ? { kind: "floating" as const, motion, framing: previewBounds, supportY: 0 } : undefined,
    groundY: previewModel ? undefined : -1.58,
    previewModel,
    previewBounds: previewModel ? () => previewBounds : undefined,
    set(values: Values) {
      if ("count" in values) count = Math.round(finite(values.count, count, 400, maxCount));
      setCount(count);
      trailGeo.instanceCount = Math.min(maxTrails, count);
      if ("lifetime" in values) uniforms.uLife.value = finite(values.lifetime, uniforms.uLife.value, .3, 4);
      if ("spread" in values) uniforms.uSpread.value = finite(values.spread, uniforms.uSpread.value, 0, 2);
      measureEmitter();
      if ("speed" in values) speed = finite(values.speed, speed, 0, 2);
      if (typeof values.showMesh === "boolean") {
        mesh.visible = values.showMesh;
        if (npr) wire.visible = values.showMesh;
      }
      if (typeof values.trails === "boolean") trails.visible = values.trails;
      if (typeof values.color === "string" && /^#[\da-f]{6}$/i.test(values.color)) uniforms.uColor.value.set(values.color);
    },
    update(time: number, delta?: number) {
      previewModel?.update(time, npr ? "full" : "surface");
      if (previewModel && previewModel.version !== modelVersion) {
        modelVersion = previewModel.version;
        if (npr) bindQuinnMaterial(npr, previewModel.quinnMaps);
        measureEmitter();
        rebuildSamples();
        order = new Uint16Array(0);
        geo.getAttribute("aSeed").needsUpdate = true;
        if (!shared) trailGeo.getAttribute("aSeed").needsUpdate = true;
        if (previewModel.animated === false) {
          for (const attr of [positions, directions]) upload(attr, 0, maxCount);
          if (!shared) for (const attr of [trailBirth, trailDirection]) upload(attr, 0, maxTrails);
        }
      }
      const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.1, delta!)) : Math.max(0, Math.min(.1, time - last));
      if (time < last) { uniforms.uTime.value = 0; births.fill(NaN); }
      // A paused link opens on its saved clock, with no live frame delta.
      if (replay) uniforms.uTime.value = replay.clock;
      else if (!dt && time !== last) uniforms.uTime.value = time * speed;
      else uniforms.uTime.value += dt * speed;
      // A complete release and return fits one loop. Keep each particle's
      // sampled birth pose and its lifetime independent from the moving front.
      input.advance(time);
      const field = input.field;
      uniforms.uPull.value.set(1.54 * field.x, 1.26 * field.y + (previewModel ? 1.2 : 0), 0, field.w);
      // The web preview keeps the automatic sweep while a drag only adds the
      // local opening; the standalone example still ties the band to field.y.
      uniforms.uRelease.value = T.MathUtils.lerp(
        .5 + .68 * Math.sin(uniforms.uTime.value*1.65+.21), .57 + .56*field.y, useSpot ? 0 : field.w,
      );
      if (useSpot) {
        // Project the pointer plane point back to the screen so the opening
        // stays locked to the model while the camera or the subject turns.
        const canvas = host.canvas!;
        if (canvas.width !== uniforms.uViewport.value.x || canvas.height !== uniforms.uViewport.value.y) {
          uniforms.uViewport.value.set(canvas.width, canvas.height);
          uniforms.uAspect.value = canvas.width / Math.max(1, canvas.height);
        }
        uniforms.uSpotW.value = field.w;
        spotPoint.set(1.54 * field.x, 1.26 * field.y + 1.2, 0);
        root.updateWorldMatrix(true, false);
        root.localToWorld(spotPoint);
        host.camera!.updateMatrixWorld();
        spotPoint.project(host.camera!);
        uniforms.uSpot.value.set(spotPoint.x * .5 + .5, spotPoint.y * .5 + .5);
      }
      last = time;
      sync?.();
      // Freeze the posed sample at birth; emitted particles must not be pulled
      // around by the character's later animation frames.
      if (previewModel && previewModel.animated !== false) {
        let first = count, end = 0, trailEnd = 0;
        const phase = uniforms.uTime.value / uniforms.uLife.value;
        const pose = previewModel.state;
        const clip = pose ? Math.round(clipSteps * pose.phase / pose.duration) : 0;
        for (let i = 0; i < count; i++) {
          const birth = Math.floor(phase + seeds[i]);
          if (birth === births[i]) continue;
          births[i] = birth; birthPose[i] = clip; sampleBirth(i);
          first = Math.min(first, i);
          end = i + 1;
          if (i < maxTrails) trailEnd = end;
        }
        if (replay?.batches) {
          restoreSamples(replay.batches);
          first = 0; end = count; trailEnd = Math.min(count, maxTrails);
        }
        if (end) {
          upload(positions, first, end);
          upload(directions, first, end);
        }
        if (!shared && trailEnd) {
          upload(trailBirth, first, trailEnd);
          upload(trailDirection, first, trailEnd);
        }
      }
      replay = undefined;
    },
    metrics() { return lang === "zh" ? count + " 粒子 · 三角形面积采样" : count + " particles · area-weighted surface sampling"; },
    dispose() {
      input.dispose();
      scene.remove(root);
      if (previewModel) previewModel.dispose(); else source.dispose();
      if (npr) npr.dispose();
      (hull?.material as Three.Material | undefined)?.dispose();
      surfaceMaterial.dispose(); geo.dispose();
      const mats = particles.material;
      for (const mat of Array.isArray(mats) ? mats : [mats]) mat.dispose();
      trailGeo.dispose(); trailMat.dispose();
    },
  };
}
