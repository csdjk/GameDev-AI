import type * as Three from "three";

// The standalone Skill needs no website import. A host may provide its shared animated surface.
type PreviewModel = {
  geometry: Three.BufferGeometry; bounds: Three.Box3; version: number; animated?: boolean;
  update(time: number, attributes?: "surface"): boolean; dispose(): void;
};
type Host = { THREE: typeof Three; scene: Three.Scene; camera: Three.PerspectiveCamera; renderer?: Three.WebGLRenderer; lang?: "zh" | "en"; previewModel?: PreviewModel };
type Values = Record<string, string | number | boolean>;
const finite = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const deformation = /* glsl */ `
uniform float uModelDeform, uRelease;
float released(vec3 p) {
  float height=mix(p.y/2.4,p.y*.4+.5,uModelDeform);
  return smoothstep(height-.13,height+.13,uRelease);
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
  return origin+spread*(.04+1.33*released(p))*(.13+1.06*scatter*scatter)*(direction*age*.32+wind*age*age*.24);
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
    uColor: { value: new T.Color("#58deff") },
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
};

function glslLayers({ T, uniforms, samples: { points, normals, seeds } }: ParticleInputs): ParticleLayers {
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
      uniform float uTime;
      varying float vRelease;
      varying vec3 vNormal,vView;
      varying vec2 vUv;
      void main() {
        float rim=pow(max(0.,1.-abs(dot(normalize(vNormal),normalize(vView)))),2.3);
        vec2 st=vUv*vec2(48.,18.);
        vec2 edge=abs(fract(st)-.5)/max(fwidth(st),vec2(.001));
        float wire=1.-smoothstep(.16,1.1,min(edge.x,edge.y));
        float wave=.5+.5*cos(vView.y*8.+uTime*2.);
        float diffuse=.19+.69*max(0.,dot(normalize(vNormal),normalize(vec3(-.48,.62,.59))));
        vec3 solid=mix(uColor,vec3(.67,.84,.9),.49)*diffuse;
        vec3 coating=uColor*(.84*rim+.17*wire+.18*pow(wave,12.));
        vec3 color=solid+coating+uColor*3.5*vRelease*(1.-vRelease);
        gl_FragColor=vec4(color,mix(.98,.07,vRelease));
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
    varying float vFade,vSpark;
    void main() {
      float age=fract(uTime/uLife+aSeed)*uLife;
      float birth=uTime-age;
      vec3 p=drift(position,aNormal,aSeed,birth,age,uSpread);
      vFade=smoothstep(0.,.08,age/uLife)*(1.-smoothstep(.45,1.,age/uLife));
      vFade*=.39+.76*released(position);
      vSpark=pow(fract(127.*aSeed),7.)*(.64+.36*sin(uTime*4.+aSeed*813.));
      vec4 mv=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      #ifdef WIREFRAME_VIEW
        gl_PointSize=1.;
      #else
        gl_PointSize=clamp((2.3+vSpark*5.5)*uResolution/max(.5,-mv.z),1.5,14.);
      #endif
    }
  `;
  const particleMat = new T.ShaderMaterial({
    uniforms: { ...uniforms, uResolution: { value: 6 } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: particleVertex,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vFade,vSpark;
      void main() {
        float d=length(gl_PointCoord-.5)*2.;
        float alpha=exp(-d*d*3.8)*(1.-smoothstep(.7,1.,d))*vFade;
        if(alpha<.005) discard;
        gl_FragColor=vec4(mix(uColor*1.85,vec3(3.1,3.45,3.85),vSpark),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const particles = new T.Points(geo, particleMat);
  particles.onBeforeRender = renderer => {
    particleMat.uniforms.uResolution.value = Math.max(3.2, renderer.getCurrentViewport(drawingArea).w*.009);
  };
  const trailMat = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: deformation + `
      uniform float uTime,uLife,uSpread;
      attribute vec3 aNormal;
      attribute vec3 aBirth;
      attribute float aSeed;
      varying float vFade;
      void main() {
        float age=fract(uTime/uLife+aSeed)*uLife;
        float birth=uTime-age;
        float aLag=position.x;
        float sampleAge=max(0.,age-aLag*min(.24,uLife*.18));
        vec3 p=drift(aBirth,aNormal,aSeed,birth,sampleAge,uSpread);
        vFade=(1.-aLag*.9)*smoothstep(0.,.12,age/uLife)*(1.-smoothstep(.5,1.,age/uLife))*.42;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vFade;
      void main() {
        gl_FragColor=vec4(uColor,vFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  for (const material of [surfaceMaterial, particleMat, trailMat]) material.userData.previewDeformation = true;
  return {
    surfaceMaterial, trailMat, particles,
    positions: geo.getAttribute("position") as Three.BufferAttribute,
    directions: geo.getAttribute("aNormal") as Three.BufferAttribute,
    setCount: count => geo.setDrawRange(0, count),
  };
}

export function createDemo({ THREE: T, scene, lang = "zh", previewModel }: Host,
  layers: (input: ParticleInputs) => ParticleLayers = glslLayers) {
  const root = new T.Group();
  scene.add(root);
  const source = previewModel?.geometry ?? new T.TorusKnotGeometry(.72, .22, 192, 12, 2, 3);
  if (!previewModel) source.rotateZ(Math.PI / 2);
  const uniforms = particleUniforms(T, !!previewModel);
  const maxCount = 8000, maxTrails = 1200;
  const samples = createEmissionSamples(T, source, maxCount);
  const { points, normals, seeds, births, rebuildSamples, sampleBirth } = samples;
  const { surfaceMaterial, trailMat, particles, positions, directions, setCount, sync } = layers({ T, uniforms, samples });
  const mesh = new T.Mesh(source, surfaceMaterial);
  const geo = particles.geometry;
  particles.frustumCulled = false;
  root.add(mesh, particles);
  // One line per particle. Both vertices sample the same frozen birth pose.
  const trailGeo = new T.InstancedBufferGeometry();
  trailGeo.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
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
  // The two unit-line vertices describe age, not world positions. The emitter
  // already contributes every live birth point to the studio framing bounds.
  trails.userData.previewFraming = false;
  trailGeo.boundingSphere = new T.Box3().setFromBufferAttribute(trailBirth).getBoundingSphere(new T.Sphere());
  trails.frustumCulled = false;
  root.add(trails);
  let count = 4200, speed = 1, last = 0, modelVersion = previewModel?.version;
  const previewBounds = new T.Box3();
  const motion = new T.Box3();
  function measureEmitter() {
    if (!previewModel) return;
    previewBounds.copy(previewModel.bounds).expandByScalar(.38);
    // drift() is bounded by a unit direction and wind <= .24 per component.
    // The oldest trail sample cannot exceed the particle lifetime.
    const life = uniforms.uLife.value;
    const extent = uniforms.uSpread.value * 1.37 * 1.19 * (.32 * life + .24 * .24 * life * life);
    motion.copy(previewModel.bounds).expandByScalar(Math.max(.38, extent));
  }
  measureEmitter();
  return {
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
      if (typeof values.showMesh === "boolean") mesh.visible = values.showMesh;
      if (typeof values.trails === "boolean") trails.visible = values.trails;
      if (typeof values.color === "string" && /^#[\da-f]{6}$/i.test(values.color)) uniforms.uColor.value.set(values.color);
    },
    update(time: number, delta?: number) {
      previewModel?.update(time, "surface");
      if (previewModel && previewModel.version !== modelVersion) {
        modelVersion = previewModel.version;
        measureEmitter();
        rebuildSamples();
        geo.getAttribute("aSeed").needsUpdate = true;
        if (!shared) trailGeo.getAttribute("aSeed").needsUpdate = true;
        if (previewModel.animated === false) {
          for (const attr of [positions, directions]) upload(attr, 0, maxCount);
          if (!shared) for (const attr of [trailBirth, trailDirection]) upload(attr, 0, maxTrails);
        }
      }
      const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.1, delta!)) : Math.max(0, Math.min(.1, time - last));
      if (time < last) { uniforms.uTime.value = 0; births.fill(NaN); }
      uniforms.uTime.value += dt * speed;
      // A complete release and return fits one loop. Keep each particle's
      // sampled birth pose and its lifetime independent from the moving front.
      uniforms.uRelease.value = .5 + .68 * Math.sin(uniforms.uTime.value*1.65-.06);
      last = time;
      sync?.();
      // Freeze the posed sample at birth; emitted particles must not be pulled
      // around by the character's later animation frames.
      if (previewModel && previewModel.animated !== false) {
        let first = count, end = 0, trailEnd = 0;
        const phase = uniforms.uTime.value / uniforms.uLife.value;
        for (let i = 0; i < count; i++) {
          const birth = Math.floor(phase + seeds[i]);
          if (birth === births[i]) continue;
          births[i] = birth; sampleBirth(i);
          first = Math.min(first, i);
          end = i + 1;
          if (i < maxTrails) trailEnd = end;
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
    },
    metrics() { return lang === "zh" ? count + " 粒子 · 三角形面积采样" : count + " particles · area-weighted surface sampling"; },
    dispose() {
      scene.remove(root);
      if (previewModel) previewModel.dispose(); else source.dispose();
      surfaceMaterial.dispose(); geo.dispose();
      const mats = particles.material;
      for (const mat of Array.isArray(mats) ? mats : [mats]) mat.dispose();
      trailGeo.dispose(); trailMat.dispose();
    },
  };
}
