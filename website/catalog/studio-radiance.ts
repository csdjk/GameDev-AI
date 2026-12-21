import * as T from "three";

// Diffusion scrims and narrow kickers. The visible sky, the Unity reflection
// probes and Three's GGX convolution all see the same linear radiance.
export const studioRadiance = /* glsl */ `
float scrim(vec3 ray, vec3 center, vec2 size, float feather, float blur) {
  vec3 axis = normalize(center);
  vec3 right = normalize(cross(vec3(0., 1., 0.), axis));
  vec3 up = cross(axis, right);
  float facing = dot(ray, axis);
  vec2 st = vec2(dot(ray, right), dot(ray, up)) / max(.01, facing);
  vec2 edge = abs(st) - size;
  float d = max(edge.x, edge.y);
  float aa = feather + blur + min(.04, fwidth(d)) * .6;
  // A feathered cut on one side and a gradient on the other side of a flag.
  float falloff = smoothstep(-size.x-aa, size.x+aa, st.x);
  float fade = 1. - smoothstep(.2*size.y, size.y+aa, abs(st.y));
  return (1. - smoothstep(-aa,aa,d)) * (.1+.9*falloff) * (.35+.65*fade) * step(.01,facing);
}
vec3 defaultSky(vec3 ray, float blur) {
  vec3 c = mix(vec3(.022,.026,.045), vec3(.17,.21,.32), smoothstep(-.22,.9,ray.y));
  float horizon = ray.y + .24;
  c += vec3(.32,.27,.21) * exp(-horizon*horizon*26.) * (.54+.46*ray.x);
  c += vec3(6.4,5.9,5.4)*scrim(ray,vec3(-.79,.65,.55),vec2(.69,.86),.095,blur);
  c += vec3(3.1,4.4,6.9)*scrim(ray,vec3(.95,.18,-.04),vec2(.28,1.24),.052,blur);
  c += vec3(5.6,6.8,8.4)*scrim(ray,vec3(.79,.23,.38),vec2(.026,.97),.014,blur);
  c += vec3(7.,7.5,9.)*scrim(ray,vec3(-.16,.58,-1.),vec2(1.52,.19),.04,blur);
  c += vec3(5.7,3.5,2.1)*scrim(ray,vec3(-.72,.09,-.76),vec2(.105,.96),.024,blur);
  c += vec3(.51,.65,.94)*scrim(ray,vec3(-.44,-.54,1.),vec2(1.1,.32),.2,blur);
  return c;
}
`;

// GPU render targets lose their contents on a context reset. Refill the same
// textures so the scene, materials and cached environment still share them.
export function bakeStudioLighting(renderer: T.WebGLRenderer, source: T.Texture,
  owner: T.Texture | T.WebGLRenderTarget = source, prepare?: () => void) {
  function bake(previous?: T.WebGLCubeRenderTarget) {
    prepare?.();
    const generator = new T.PMREMGenerator(renderer);
    try { return generator.fromEquirectangular(source, previous); }
    finally { generator.dispose(); }
  }
  const target = bake();
  const release = () => { target.dispose(); owner.dispose(); };
  const restore = () => { bake(target); };
  const canvas = renderer.domElement;
  canvas.addEventListener("webglcontextlost", release);
  canvas.addEventListener("webglcontextrestored", restore);
  return { source, target, dispose() {
    canvas.removeEventListener("webglcontextlost", release);
    canvas.removeEventListener("webglcontextrestored", restore);
    release();
  } };
}

/** Bake once per GPU context. No CPU panorama loop or readback. */
export function createSoftboxEnvironment(renderer: T.WebGLRenderer) {
  const panorama = new T.WebGLRenderTarget(512, 256, {
    type: T.HalfFloatType, colorSpace: T.LinearSRGBColorSpace,
    wrapS: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true, depthBuffer: false,
  });
  const source = panorama.texture;
  source.name = "Default studio lighting panorama";
  source.mapping = T.EquirectangularReflectionMapping;
  try {
    return bakeStudioLighting(renderer, source, panorama, () => drawSoftbox(renderer, panorama));
  } catch (error) {
    panorama.dispose();
    throw error;
  }
}

function drawSoftbox(renderer: T.WebGLRenderer, panorama: T.WebGLRenderTarget) {
  const geometry = new T.PlaneGeometry(2, 2);
  const material = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 vUv;
      void main() { vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      ${studioRadiance}
      void main() {
        vec2 angle = (vUv-.5) * vec2(6.28318530718,3.14159265359);
        vec3 ray = vec3(cos(angle.x)*cos(angle.y),sin(angle.y),sin(angle.x)*cos(angle.y));
        gl_FragColor = vec4(defaultSky(ray,0.),1.);
      }`,
  });
  const quad = new T.Mesh(geometry, material);
  quad.frustumCulled = false;
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(panorama);
    renderer.render(quad, new T.Camera());
  } finally {
    renderer.setRenderTarget(previous);
    geometry.dispose();
    material.dispose();
  }
}
