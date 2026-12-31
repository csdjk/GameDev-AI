import { landscapeTexture } from "./landscape";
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
uniform float blend,contrastBeat,paperBeat;
uniform sampler2D contactDepth;
uniform mat4 clipToWorld;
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
 // A short focal length can put the sun inside the shockwave on a phone.
 // Resolve the displacement in the duel only, leaving the scroll still.
 if(strength>0. || flow>0.){
   float z=texture2D(contactDepth,screenUV).r;
   vec4 surface=clipToWorld*vec4(screenUV*2.-1.,z*2.-1.,1.);
   shift*=1.-smoothstep(6.4,10.,length(surface.xz/surface.w));
 }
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
 // One short exposure around a confirmed thrust. Preserve dark ink and
 // contours instead of cutting to a blank white frame.
 if(paperBeat>0.){
   float depth=texture2D(contactDepth,uv).r;
   vec4 world=clipToWorld*vec4(uv*2.-1.,depth*2.-1.,1.);
   vec3 pos=world.xyz/world.w;
   float figures=smoothstep(.005,.052,pos.y)*(1.-smoothstep(6.,12.,length(pos.xz)));
   float pigment=max(figures,(1.-smoothstep(.045,.24,luminance))*(1.-smoothstep(.19,.68,r)));
   vec3 keyframe=mix(vec3(1.,.986,.94),vec3(.016,.012,.019),pigment);
   vec2 pointAxis=axis/max(.001,length(axis));
   float across=abs(dot(d,vec2(-pointAxis.y,pointAxis.x)));
   float hair=(1.-smoothstep(.0005,.0028,across))*(1.-smoothstep(.045,.27,r));
   keyframe=mix(keyframe,vec3(.87,.046,.012),hair*.87);
   keyframe+=vec3(.84,.087,.018)*exp(-r*41.);
   gl_FragColor.rgb=mix(gl_FragColor.rgb,keyframe,paperBeat);
 }
 #include <colorspace_fragment>
 gl_FragColor.rgb=studioFilmGrain(gl_FragColor.rgb,gl_FragCoord.xy);
 gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.54)-.5)/255.;
}`;
export function paperFlash(age:number,level:number,reduced:boolean){
  if(reduced||age<0||age>=.139) return 0;
  return Math.min(1,level)*.96*(1-T.MathUtils.smoothstep(age,.046,.139));
}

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
    paperBeat:{value:0},
    contactDepth:{value:depth},
    clipToWorld:{value:new T.Matrix4()},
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
    if(u.paperBeat.value>0||u.strength.value>0||u.flow.value>0)
      u.clipToWorld.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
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
  const painting=landscapeTexture();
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
    shader.uniforms.scrollPainting={value:painting};
    shader.vertexShader = "varying vec3 studioPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nstudioPoint = position;",
    );
    shader.fragmentShader = `varying vec3 studioPoint;
uniform float checkerOpacity, stageBrightness;
uniform sampler2D scrollPainting;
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
      vec2 p=studioPoint.xz;
      vec3 sight=studioPoint-cameraPosition;
      float rangeXZ=max(.01,length(sight.xz));
      float elevation=sight.y/rangeXZ;
      float azimuth=atan(sight.x,-sight.z)+.124;
      float y=.288-1.88*elevation;
      vec2 uv=vec2(.5+azimuth/3.14159265,1.-y);
      vec4 hills=texture2D(scrollPainting,uv);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      vec3 paper=vec3(.96,.889,.738)*(.97+.058*grain);
      float sky=smoothstep(10.6,16.,rangeXZ);
      float r=length(p*vec2(.85,1.));
      float angle=atan(p.y,p.x+.00001);
      vec2 grainUV=vec2(.35+.05*p.x,.51+.23*p.y);
      float dry=texture2D(scrollPainting,grainUV).a;
      float stroke=r-3.14+.068*sin(angle*3.)+.21*dry;
      float thin=sin(stroke*111.+sin(angle*13.)+dry*9.)*(1.-smoothstep(.01,.04,fwidth(stroke)));
      float pressure=smoothstep(.05,.95,sin(2.*angle+.62)+.28*grain);
      float mark=(1.-smoothstep(.0,.04+.14*pressure,abs(stroke)))*pressure;
      mark*=.38+.31*thin+.3*grain;
      mark+=.2*(1.-smoothstep(.01,.03,abs(stroke+.21)))*pressure;
      mark*=1.-smoothstep(.028,.12,fwidth(r));
      float square=tileCoverage(p/.74+vec2(.28,-.21));
      float floorTone=(.37+.14*exp(-r*r*.16))*(1.-.84*mark);
      diffuseColor.rgb=paper*floorTone*mix(1.,mix(.68,1.32,square),checkerOpacity*(1.-sky));`,
    ).replace(
      "#include <opaque_fragment>",
      `      // A world-oriented scroll on the cyc, with the sun behind the distant mist.
      vec2 sun=vec2(azimuth+.046,elevation+.04);
      float solar=length(sun);
      float haze=smoothstep(.0,.028,-sun.y+.002*sin(sun.x*89.))*(.46+.12*sin(sun.y*586.+sun.x*16.));
      vec3 skyColor=mix(paper,vec3(.72,.061,.025),(1.-haze)*(1.-smoothstep(.029,.0305,solar+grain*.001)));
      skyColor=mix(skyColor,hills.rgb,hills.a*.98);
      outgoingLight=mix(outgoingLight,skyColor,sky)*stageBrightness;
      #include <opaque_fragment>`,
    );
  };
  const floor = new T.Mesh(new T.LatheGeometry(profile.reverse(), 96), material);
  floor.receiveShadow = true;
  scene.add(floor);
  const previousBackground = scene.background;
  const previousFog = scene.fog;
  scene.background = new T.Color(0xd9cfb9);
  scene.fog = null;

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
      painting.dispose();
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
