import * as T from "three";
import { createStudioWhiteBalance, studioWhiteBalanceGLSL } from "./studio-white-balance";
import { createStudioLut, studioLutGLSL } from "./studio-lut";
import { createStudioBloom } from "./studio-bloom";
import { createStudioFloorSettings } from "./studio-floor";
import { createStudioLens, studioLensGLSL } from "./studio-lens";
import { createAntialias } from "./antialias";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
const vertexShader = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const snapshotFragment = `
varying vec2 v;
uniform sampler2D source;
uniform vec2 pixel;
void main() {
 vec3 c=(texture2D(source,v+pixel).rgb+texture2D(source,v-pixel).rgb
      +texture2D(source,v+vec2(pixel.x,-pixel.y)).rgb+texture2D(source,v+vec2(-pixel.x,pixel.y)).rgb)*.25;
 gl_FragColor=vec4(c,1.);
}`;
const finish = `
varying vec2 v;
uniform sampler2D scene,bloomMap,previous;
uniform float blend,contrastBeat;
uniform vec2 userGrade; // saturation and contrast
uniform float unmappedExposure;
uniform vec2 center;
uniform vec2 wake,anchor;
uniform float flow,phase;
uniform float aspect,age,strength,bloom,saturation,warmth,flash;
${studioLensGLSL}
${studioLutGLSL}
${studioWhiteBalanceGLSL}
vec3 studioLensSource(vec2 uv) { return texture2D(scene,uv).rgb; }
void main(){
 vec2 screenUV=studioLensUV(v);
 vec2 d=screenUV-center;d.x*=aspect;
 float r=length(d),wave=r-(.035+.84*age);
 vec2 local=screenUV-wake;local.x*=aspect;
 vec2 turbulence=sin(vec2(d.y,d.x)*43.+phase*vec2(15.,-19.)+sin(d*24.-phase*8.));
 wave+=.009*turbulence.x;
 float ripple=wave*exp(-wave*wave*460.)*strength;
 float air=max(0.,1.-dot(local,local)*19.);
 float haze=flow*air*air+strength*max(0.,1.-r*2.4);
 vec2 axis=(anchor-wake)*vec2(aspect,1.);
 float along=clamp(dot(local,axis)/max(.00001,dot(axis,axis)),0.,1.);
 vec2 nearest=local-axis*along;
 float clear=smoothstep(.001,.008,dot(nearest,nearest));
 vec2 shift=(d/max(.025,r)*ripple*.62+turbulence*haze*.0045)*clear;
 vec2 uv=clamp(screenUV-shift/vec2(aspect,1.),0.,1.);
 vec3 c=studioLensFilter(uv,studioLensSource(uv));
 if(bloom>0.)c+=bloom*1.45*texture2D(bloomMap,uv).rgb;
 if(blend>0.)c=mix(c,texture2D(previous,screenUV).rgb,blend);
 c*=vec3(1.+warmth,1.,1.-warmth)*(1.+flash);
 c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,saturation);
 float highlight=smoothstep(.19,1.2,max(c.r,max(c.g,c.b)));
 c*=mix(1.,.13+1.48*highlight,contrastBeat);
 c=max(vec3(0.),c)*studioVignette(v);
 c=studioWhiteBalance(c);
 gl_FragColor=vec4(studioGradeLut(c*unmappedExposure),1.);
 #include <tonemapping_fragment>
 vec3 displayLinear=(gl_FragColor.rgb-.18)*1.035+.187;
 float luminance=dot(displayLinear,vec3(.2126,.7152,.0722));
 displayLinear=mix(vec3(luminance),displayLinear,userGrade.x);
 gl_FragColor.rgb=clamp((displayLinear-.18)*userGrade.y+.18,0.,1.);
 #include <colorspace_fragment>
 gl_FragColor.rgb=studioFilmGrain(gl_FragColor.rgb,gl_FragCoord.xy);
 gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.54)-.5)/255.;
}`;
export function pipeline(renderer: T.WebGLRenderer, mobile: boolean) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const hdr =
    !!gl.getExtension("EXT_color_buffer_float") ||
    !!gl.getExtension("EXT_color_buffer_half_float");
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const depth = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const target = new T.WebGLRenderTarget(1, 1, { type, depthTexture: depth, colorSpace: T.LinearSRGBColorSpace });
  const aa = createAntialias(renderer, type, target);
  const bloom = createStudioBloom(type, hdr ? 1.02 : .68, mobile);
  const lens = createStudioLens(.38);
  const lut = createStudioLut();
  const whiteBalance = createStudioWhiteBalance();
  const filter = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: snapshotFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      source: { value: target.texture },
      pixel: { value: new T.Vector2() },
    },
  });
  const previous = new T.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const u = {
    previous: { value: previous.texture },
    blend: { value: 0 },
    contrastBeat:{value:0},
    userGrade: { value: new T.Vector2(1, 1) },
    unmappedExposure: { value: 1 },
    scene: { value: target.texture },
    bloomMap: { value: null as T.Texture | null },
    ...lens.uniforms,
    ...lut.uniforms,
    ...whiteBalance.uniforms,
    center: { value: new T.Vector2() },
    anchor: { value: new T.Vector2() },
    wake: { value: new T.Vector2() },
    flow: { value: 0 },
    phase: { value: 0 },
    aspect: { value: 1 },
    age: { value: 0 },
    strength: { value: 0 },
    bloom: { value: 0.7 },
    saturation: { value: 1 },
    warmth: { value: 0 },
    flash: { value: 0 },
  };
  const output = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: finish,
    depthTest: false,
    depthWrite: false,
    uniforms: u,
  });
  const quad = new FullScreenQuad(output);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.outputColorSpace = T.SRGBColorSpace;
  const quality = {
    hdr,
    get samples() { return aa.samples; },
    mobile,
    width: 0,
    height: 0,
  };
  if (!hdr)
    console.warn(
      "Half-float render targets unavailable. Using RGBA8 with a lower bloom threshold.",
    );
  function resize(w: number, h: number) {
    const ratio = Math.min(
      devicePixelRatio,
      mobile ? 1.5 : 2,
      Math.sqrt((mobile ? 1400000 : 4200000) / (w * h)),
    );
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    const width = renderer.domElement.width,
      height = renderer.domElement.height;
    Object.assign(quality, { width, height });
    target.setSize(width, height);
    u.aspect.value = w / h;
    lens.uniforms.lensTexel.value.set(1 / width, 1 / height);
  }
  function snapshot() {
    previous.setSize(
      Math.max(1, target.width >> 1),
      Math.max(1, target.height >> 1),
    );
    filter.uniforms.source.value = target.texture;
    filter.uniforms.pixel.value.set(0.5 / target.width, 0.5 / target.height);
    quad.material = filter;
    renderer.setRenderTarget(previous);
    quad.render(renderer);
    renderer.setRenderTarget(null);
  }
  function bloomPass(material: T.ShaderMaterial, target: T.WebGLRenderTarget) {
    quad.material = material;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }
  function draw(world: T.Scene, camera: T.Camera, paused = false) {
    u.unmappedExposure.value = renderer.toneMappingExposure;
    aa.capture(camera, target.width, target.height, () => {
      renderer.setRenderTarget(target);
      renderer.render(world, camera);
    }, paused);
    const color = aa.resolve(target.texture, depth);
    u.scene.value = color;
    lens.uniforms.lensTime.value = u.phase.value;
    if (u.bloom.value > 0) u.bloomMap.value = bloom.render(color, target.width, target.height, false, bloomPass);
    renderer.setRenderTarget(null);
    quad.material = output;
    const exposure = renderer.toneMappingExposure;
    renderer.toneMappingExposure = 1;
    try { quad.render(renderer); }
    finally { renderer.toneMappingExposure = exposure; }
  }
  function dispose() {
    aa.dispose();
    previous.dispose();
    target.dispose();
    bloom.dispose();
    lut.dispose();
    filter.dispose();
    output.dispose();
    quad.dispose();
  }
  const toneMaps = [T.NoToneMapping, T.NeutralToneMapping, T.ACESFilmicToneMapping, T.ReinhardToneMapping] as const;
  const controls = {
    ...bloom.controls,
    ...lens.controls,
    ...lut.controls,
    ...whiteBalance.controls,
    aa: aa.binding,
    toneMapping: { initial: 2, apply(index: number) { renderer.toneMapping = toneMaps[index] ?? T.ACESFilmicToneMapping; } },
    saturation: { initial: 1, apply(value: number) { u.userGrade.value.x = value; } },
    contrast: { initial: 1, apply(value: number) { u.userGrade.value.y = value; } },

  };
  return { quality, u, controls, resize, draw, snapshot, dispose, resetHistory: aa.resetHistory, needsSamples: () => aa.needsSamples };
}
export function createInkStudio(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  hdr: boolean,
  mobile: boolean,
) {
  // A continuous circular sweep keeps the transition from floor to wall smooth
  // at every orbit angle. Keep the bend outside the widest camera position.
  const floorSettings = createStudioFloorSettings();
  const profile = [new T.Vector2(0, 0), new T.Vector2(20, 0)];
  for (let i = 0; i <= 20; i++) {
    const angle = (Math.PI * i) / 40;
    profile.push(new T.Vector2(26 + 7 * Math.sin(angle), 7 * (1 - Math.cos(angle))));
  }
  profile.push(new T.Vector2(33, 56));
  const material = new T.MeshStandardMaterial({
    roughness: 0.87,
    metalness: 0.025,
    envMapIntensity: 0.24,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, floorSettings.uniforms);
    shader.vertexShader = "varying vec3 studioPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nstudioPoint = position;",
    );
    shader.fragmentShader = `varying vec3 studioPoint;
uniform float checkerOpacity, stageBrightness;
// Box-filter the parity of filled world-space squares over the pixel footprint.
float tileCoverage(vec2 uv) {
  vec2 width = max(fwidth(uv), vec2(.001));
  vec2 left = abs(mod(uv - .5 * width, 2.) - 1.);
  vec2 right = abs(mod(uv + .5 * width, 2.) - 1.);
  vec2 parity = clamp((left - right) / width, -1., 1.);
  return .5 + .5 * parity.x * parity.y;
}
` + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `
      #include <color_fragment>
      vec2 p = studioPoint.xz;
      vec2 key = vec2(.91*p.x-.41*p.y-1.1, .41*p.x+.91*p.y+1.8) / vec2(8.8,5.2);
      vec2 fill = (p - vec2(-4., -6.)) / vec2(8.,7.);
      float wall = smoothstep(1.2, 18., studioPoint.y);
      vec3 graphite = mix(vec3(.011,.016,.029), vec3(.005,.007,.014), wall);
      graphite += vec3(.054,.047,.037)*exp(-dot(key,key)*1.8)
        + vec3(.009,.022,.044)*exp(-dot(fill,fill));
      // Keep the path and landing legible without an extra translucent layer.
      float radius = length(p*vec2(.88,1.));
      float angle = atan(p.y,p.x+.00001);
      float cut = .87+.08*sin(11.*angle)+.05*cos(17.*angle);
      float bristle = sin(98.*radius+2.48*sin(angle*7.));
      float stroke = abs(radius-(3.062+.035*sin(5.*angle))+.012*bristle);
      float ring = (1.-smoothstep(.012,.084,stroke))*smoothstep(-.84,.4,sin(angle+.54));
      ring*=smoothstep(.01,.38,cut+.32*bristle-.66)*(1.-smoothstep(.02,.08,fwidth(radius)));
      vec3 lightPool = mix(vec3(.12,.144,.189),vec3(.218,.195,.171),.5+.5*sin(p.x*.51));
      graphite+=lightPool*exp(-radius*radius*.055)*(1.-wall);
      graphite*=1.-.58*ring;
      float coverage = tileCoverage(p / .74 + vec2(.28, -.21));
      float viewY = abs(normalize(cameraPosition - studioPoint).y);
      float visible = (1. - smoothstep(3., 13., length(p)))
        * smoothstep(.025,.24,viewY);
      vec3 film = graphite * mix(.62, 1.38, coverage);
      diffuseColor.rgb = mix(graphite, film, checkerOpacity * visible);`,
    ).replace(
      "#include <opaque_fragment>",
      "outgoingLight *= stageBrightness;\n#include <opaque_fragment>",
    );
  };
  const floor = new T.Mesh(new T.LatheGeometry(profile.reverse(), 96), material);
  floor.receiveShadow = true;
  scene.add(floor);
  const previousBackground = scene.background;
  const previousFog = scene.fog;
  scene.background = new T.Color(0x171c2b);
  scene.fog = new T.FogExp2(0x171c2b, 0.024);

  const key = new T.DirectionalLight(0xffe9d5, 1.9);
  key.position.set(-3.2, 7.2, 4.4);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(mobile ? 512 : 1024);
  key.shadow.normalBias = 0.014;
  key.shadow.radius = mobile ? 3.4 : 6.8;
  key.shadow.intensity = 0.73;
  const rim = new T.DirectionalLight(0xd6e6ff, 2.4);
  rim.position.set(2.8, 3.7, -4.7);
  const fill = new T.HemisphereLight(0xe8edf4, 0x665c59, 0.95);
  scene.add(key, rim, fill);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const previousEnvironment = scene.environment;
  const previousIntensity = scene.environmentIntensity;
  let environment: T.WebGLRenderTarget | undefined;
  if (hdr) {
    const room = new RoomEnvironment();
    const generator = new T.PMREMGenerator(renderer);
    try {
      environment = generator.fromScene(room, 0.04, 0.1, 100, { size: 64 });
      scene.environment = environment.texture;
      scene.environmentIntensity = 0.46;
    } finally {
      generator.dispose();
      room.dispose();
    }
  }
  return {
    controls: floorSettings.controls,
    dispose() {
      scene.remove(floor, key, rim, fill);
      floor.geometry.dispose();
      material.dispose();
      key.shadow.dispose();
      scene.background = previousBackground;
      scene.fog = previousFog;
      scene.environment = previousEnvironment;
      scene.environmentIntensity = previousIntensity;
      environment?.dispose();
    },
  };
}
