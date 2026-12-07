import * as T from "three";

const screenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// A malformed channel must not propagate through FXAA or the bloom pyramid.
// Ordered comparisons also reject NaNs on WebGL2 without sampler readback.
const sceneColor = /* glsl */ `
  vec3 studioFiniteRGB(vec3 c) {
    c = mix(c, vec3(0.), isinf(c));
    return mix(vec3(0.), min(c, vec3(65504.)), greaterThanEqual(c, vec3(0.)));
  }
  vec3 studioSample(sampler2D map, vec2 uv) {
    return studioFiniteRGB(texture2D(map, uv).rgb);
  }
`;

const brightFragment = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 texel;
  uniform float threshold;
  ${sceneColor}
  vec3 highlight(vec2 p) {
    vec3 c = studioSample(source, p);
    float peak = max(c.r, max(c.g, c.b));
    float soft = clamp(peak - threshold + .22, 0., .44);
    float excess = max(peak - threshold, soft * soft / .88);
    // Isolated sky/refraction texels may contain solar radiance. Bound the
    // scattered energy in channel ratios; direct radiance still reaches ACES.
    return c * (min(excess, 8.) / max(peak,.0001));
  }
  void main() {
    vec2 d = texel * 1.45;
    vec3 c = highlight(vUv + d) + highlight(vUv - d)
      + highlight(vUv + vec2(d.x,-d.y)) + highlight(vUv + vec2(-d.x,d.y));
    gl_FragColor = vec4(c * .25, 1.);
  }
`;

const blurFragment = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 texel;
  void main() {
    vec3 c = texture2D(source,vUv).rgb * .20;
    for (int i=0; i<8; ++i) {
      float a = float(i)*.7853982;
      vec2 delta = vec2(cos(a),sin(a))*texel;
      c += texture2D(source, vUv+delta*2.15).rgb * .066;
      c += texture2D(source, vUv+delta*4.65).rgb * .034;
    }
    gl_FragColor = vec4(c,1.);
  }
`;

// FXAA resolves luminance discontinuities without blurring analysis textures
// wholesale. View-space AO reads the *real* depth from the original material
// pass, including discard and displacement. No normals override or extra mesh pass.
const resolveFragment = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source, sourceDepth, bloomTex;
  uniform vec2 texel, cameraRange, tanHalfFov;
  uniform float aoRadius, aoStrength, bloomStrength;

  ${sceneColor}
  float luma(vec3 c) {return sqrt(max(dot(c,vec3(.299,.587,.114)),0.));}
  vec3 antialias(vec2 p) {
    vec3 mid = studioSample(source,p);
    float m = luma(mid);
    float nw = luma(studioSample(source,p + vec2(-1.,1.)*texel));
    float ne = luma(studioSample(source,p + texel));
    float sw = luma(studioSample(source,p - texel));
    float se = luma(studioSample(source,p + vec2(1.,-1.)*texel));
    float lo=min(m,min(min(nw,ne),min(sw,se))), hi=max(m,max(max(nw,ne),max(sw,se)));
    if (hi-lo < max(.013, hi*.09)) return mid;
    vec2 dir=vec2(sw+se-nw-ne, nw+sw-ne-se);
    float reduce=max((nw+ne+sw+se)*.03125,.0078125);
    dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+reduce),-6.,6.)*texel;
    vec3 a=(studioSample(source,p-dir/6.)+studioSample(source,p+dir/6.))*.5;
    vec3 b=a*.5+(studioSample(source,p-dir*.5)+studioSample(source,p+dir*.5))*.25;
    float lb=luma(b);
    return lb<lo || lb>hi ? a : b;
  }
  vec3 viewPoint(vec2 p) {
    float z=texture2D(sourceDepth,p).x;
    float depth=cameraRange.x*cameraRange.y / (cameraRange.y - z*(cameraRange.y-cameraRange.x));
    return vec3((2.*p-1.)*tanHalfFov*depth,-depth);
  }
  float ambientOcclusion(vec2 p) {
    vec3 center=viewPoint(p);
    vec3 crossN=cross(dFdx(center),dFdy(center));
    float normSq=dot(crossN,crossN);
    if(normSq<1.e-12 || center.z < -35.) return 0.;
    vec3 n=crossN*inversesqrt(normSq);
    if(dot(n,-center)<0.) n=-n;
    vec2 radiusUV=min(vec2(.09), .5*aoRadius/(tanHalfFov*max(-center.z,.01)));
    float sum=0.;
    #ifdef STUDIO_MOBILE
      const int sampleCount=4;
    #else
      const int sampleCount=8;
    #endif
    for(int i=0;i<sampleCount;i++) {
      float f=float(i);
      float angle=(f+.35)*6.2831853/float(sampleCount);
      float radius=.42+.48*mod(f,2.);
      vec2 uv=clamp(p+vec2(cos(angle),sin(angle))*radiusUV*radius,0.001,.999);
      vec3 delta=viewPoint(uv)-center;
      float distanceToSample=length(delta);
      float falloff=1.-smoothstep(.03*aoRadius,aoRadius,distanceToSample);
      sum += max(dot(delta,n) / max(distanceToSample,.0001) - .135,0.)*falloff;
    }
    return sum/float(sampleCount);
  }
  void main() {
    vec3 color=antialias(vUv);
    if(aoStrength>0.) color *= 1. - aoStrength*ambientOcclusion(vUv);
    if(bloomStrength>0.) color += texture2D(bloomTex,vUv).rgb*bloomStrength;
    vec2 corner=(vUv-.5)*vec2(1.08,.94);
    color*=1.-smoothstep(.13,.72,length(corner))*.105;
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Static sub-LSB triangular dither keeps the graphite gradient smooth.
    vec2 q=gl_FragCoord.xy;
    float a=fract(52.9829189*fract(dot(q,vec2(.06711056,.00583715))));
    float b=fract(52.9829189*fract(dot(q+19.17,vec2(.06711056,.00583715))));
    gl_FragColor.rgb+=vec3((a-b)/380.);
  }
`;

export type StudioPostEffect = (color: T.Texture, depth: T.DepthTexture, width: number, height: number) => T.Texture;

export function createStudioPipeline(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  hdr: boolean,
  benchmark: boolean,
) {
  const mobile =
    typeof matchMedia === "function" && matchMedia("(pointer:coarse)").matches;
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const stencil = !!renderer.getContext().getContextAttributes()?.stencil;
  const depthTexture = stencil
    ? new T.DepthTexture(1, 1, T.UnsignedInt248Type, undefined, undefined, undefined, undefined, undefined, undefined, T.DepthStencilFormat)
    : new T.DepthTexture(1, 1, T.UnsignedIntType);
  const beauty = new T.WebGLRenderTarget(1, 1, {
    type,
    depthTexture,
    depthBuffer: true,
    stencilBuffer: stencil,
  });
  const bright = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const blurred = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  beauty.texture.name = "Studio scene color";
  beauty.texture.colorSpace = T.LinearSRGBColorSpace;
  depthTexture.name = "Studio scene depth";
  const texel = { value: new T.Vector2(1, 1) };
  const bloomTexel = { value: new T.Vector2(1, 1) };
  const material = (
    fragmentShader: string,
    uniforms: Record<string, T.IUniform>,
    toneMapped = false,
  ) =>
    new T.ShaderMaterial({
      vertexShader: screenVertex,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped,
    });
  const highPass = material(brightFragment, {
    source: { value: beauty.texture },
    texel,
    threshold: { value: hdr ? 0.95 : 0.78 },
  });
  const blurPass = material(blurFragment, {
    source: { value: bright.texture },
    texel: bloomTexel,
  });
  const resolve = material(
    resolveFragment,
    {
      source: { value: beauty.texture },
      sourceDepth: { value: depthTexture },
      bloomTex: { value: blurred.texture },
      texel,
      cameraRange: { value: new T.Vector2() },
      tanHalfFov: { value: new T.Vector2() },
      aoRadius: { value: 0.28 },
      aoStrength: { value: benchmark ? 0 : 0.78 },
      bloomStrength: { value: benchmark ? 0 : 0.18 },
    },
    true,
  );
  if (mobile) resolve.defines.STUDIO_MOBILE = 1;
  const screen = new T.Scene(),
    quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  geometry.setAttribute(
    "uv",
    new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2),
  );
  const tri = new T.Mesh(geometry, resolve);
  tri.frustumCulled = false;
  screen.add(tri);
  function pass(shader: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    tri.material = shader;
    renderer.setRenderTarget(target);
    renderer.render(screen, quadCam);
  }
  const scaled = new T.Vector2(1, 1);
  let postEffect: StudioPostEffect | undefined;
  return {
    controls: benchmark ? {} : {
      bloom: { initial: resolve.uniforms.bloomStrength.value as number, apply(value: number) { resolve.uniforms.bloomStrength.value = value; } },
      threshold: { initial: highPass.uniforms.threshold.value as number, apply(value: number) { highPass.uniforms.threshold.value = value; } },
      ao: { initial: resolve.uniforms.aoStrength.value as number, apply(value: number) { resolve.uniforms.aoStrength.value = value; } },
    },
    setPostEffect(effect?: StudioPostEffect) { postEffect = effect; },
    setScale(s: number) {
      resolve.uniforms.aoRadius.value = T.MathUtils.clamp(s * 0.15, 0.16, 0.48);
    },
    resize(w: number, h: number) {
      const factor = Math.min(
        1,
        Math.sqrt((mobile ? 1300000 : 3200000) / (w * h)),
      );
      const width = Math.max(1, Math.round(w * factor)),
        height = Math.max(1, Math.round(h * factor));
      scaled.set(width, height);
      if (width !== beauty.width || height !== beauty.height) {
        beauty.setSize(width, height);
        const smallW = Math.max(1, Math.floor(width / 4)),
          smallH = Math.max(1, Math.floor(height / 4));
        if (!benchmark) {
          bright.setSize(smallW, smallH);
          blurred.setSize(smallW, smallH);
        }
        texel.value.set(1 / width, 1 / height);
        bloomTexel.value.set(1 / smallW, 1 / smallH);
      }
      return scaled;
    },
    render() {
      const previousTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(beauty);
      renderer.render(scene, camera);
      const stats = renderer.info.render;
      const calls = stats.calls,
        triangles = stats.triangles,
        points = stats.points,
        lines = stats.lines;
      const color = postEffect?.(beauty.texture, depthTexture, beauty.width, beauty.height) ?? beauty.texture;
      resolve.uniforms.source.value = highPass.uniforms.source.value = color;
      if (!benchmark && resolve.uniforms.bloomStrength.value > 0) {
        pass(highPass, bright);
        pass(blurPass, blurred);
      }
      const t = 1 / camera.projectionMatrix.elements[5];
      resolve.uniforms.tanHalfFov.value.set(t * camera.aspect, t);
      resolve.uniforms.cameraRange.value.set(camera.near, camera.far);
      pass(resolve, previousTarget);
      // Keep mesh counts meaningful to the host benchmark. Fullscreen passes
      // do not represent grass batches; the frame ID still belongs to Three.
      stats.calls = calls;
      stats.triangles = triangles;
      stats.points = points;
      stats.lines = lines;
    },
    dispose() {
      beauty.dispose();
      depthTexture.dispose();
      bright.dispose();
      blurred.dispose();
      highPass.dispose();
      blurPass.dispose();
      resolve.dispose();
      geometry.dispose();
    },
  };
}
