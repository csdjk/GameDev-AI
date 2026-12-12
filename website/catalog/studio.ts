import * as T from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createStudioPipeline } from "./studio-post";
import { createStudioLightRig, registerStudioLights } from "./studio-lights";
import { compareStudio } from "./studio-comparison";
import { visibleSubjectBounds } from "./subject-framing";
import { clearStudioCanvas, registerStudioControls, registerStudioEnvironmentControl, type StudioBindings } from "./studio-panel";
import { retainRendererResource } from "../ui/preview-runtime";
import { createStudioEnvironment, createStudioBackdropUniforms, type StudioBackdropUniforms } from "./studio-environment";
import { createStudioEnvironmentResources } from "./studio-environment-resources";
import { previewEnvironmentFromQuery, previewEnvironmentQueryKey, type PreviewEnvironmentId } from "./studio-environment-presets";
import { captureReflectionGeometry } from "./reflection-capture";

// One description drives the 128px lighting bake and the analytical default
// sky, so the visible softboxes do not sample a low-resolution PMREM atlas.
const studioSoftboxPanels = [
  [-3.6, 4.8, 3.0, 3.8, 5.2, 0xfff5e9, 4.8],
  [3.8, 2.8, 1.7, 1.05, 4.6, 0xe3ecff, 2.9],
  [0.2, 3.5, -4, 4.6, 1.8, 0xecf1ff, 3.9],
  [1.6, -1.3, 4.8, 3.6, 1.8, 0xe3e9f4, 1.55],
] as const;
const glNumber = (value: number) => value.toFixed(8);
const softboxRays = studioSoftboxPanels.map(([x,y,z,w,h,tint,power]) => {
  const c = new T.Color(tint).multiplyScalar(power);
  const v = (values: number[]) => values.map(glNumber).join(",");
  return `softboxRay(ray,vec3(${v([x,y,z])}),vec2(${v([w/2,h/2])}),vec3(${v([c.r,c.g,c.b])}),result,nearest);`;
}).join("\n");

// The floor and background converge on the same world-direction radiance.
// An orbit sees the same distant softboxes from a different angle.
const backdrop = /* glsl */ `
uniform highp sampler2D studioBackdropPanorama;
uniform bool studioBackdropEquirect;
uniform mat3 studioBackdropRotation;
uniform bool studioBackdropEnvironment;
uniform float studioBackdropBlur;
void softboxRay(vec3 ray,vec3 center,vec2 halfSize,vec3 radiance,inout vec3 result,inout float nearest) {
  vec3 axis=normalize(center);
  float denom=dot(ray,axis);
  float t=length(center)/max(denom,.0001);
  vec3 offset=ray*t-center;
  vec3 right=normalize(cross(vec3(0.,1.,0.),-axis));
  vec3 up=cross(-axis,right);
  vec2 edge=abs(vec2(dot(offset,right),dot(offset,up)))-halfSize;
  float d=max(edge.x,edge.y);
  float aa=max(.002,min(.1,fwidth(d)))+studioBackdropBlur*.8;
  float coverage=(1.-smoothstep(-aa,aa,d))*step(.0001,denom);
  if(t<nearest && coverage>0.) { result=mix(result,radiance,coverage);nearest=t; }
}
vec3 defaultSky(vec3 ray) {
  vec3 result=vec3(.1,.105,.115);float nearest=1.e9;
  ${softboxRays}
  return result;
}
vec3 backdropLight(vec3 ray) {
  if (studioBackdropEnvironment) {
    vec3 d = normalize(studioBackdropRotation * ray);
    if (studioBackdropEquirect) {
      vec2 uv = vec2(atan(d.z,d.x) / 6.28318530718 + .5, asin(clamp(d.y,-1.,1.)) / 3.14159265359 + .5);
      // Match the texture footprint to the actual viewport and remove the
      // equirectangular longitude seam from the derivatives. Zero blur means
      // no extra mip bias; planar reflections still minify normally.
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      dx.x-=round(dx.x);dy.x-=round(dy.x);
      float blur=exp2(studioBackdropBlur*6.);
      return textureGrad(studioBackdropPanorama,uv,dx*blur,dy*blur).rgb;
    }
    return defaultSky(d);
  }
  vec2 yaw = ray.xz / max(length(ray.xz), .001);
  float altitude = (ray.y - .015) / .34;
  float wall = exp(-altitude * altitude);
  float wide = max(0., dot(yaw, vec2(-.935, -.355)));
  float edge = max(0., dot(yaw, vec2(.18, -.984)));
  vec3 graphite = vec3(.013, .014, .017);
  vec3 wash = vec3(.021, .023, .027)
    + vec3(.028, .026, .024)*pow(wide, 4.)
    + vec3(.009, .014, .020)*pow(edge, 5.);
  return graphite + wall * wash;
}
`;

function reflectionCourtyard(slug:string) { return ["urp-a62cebadf619f404ba9cb38b4f852d03","urp-d266159a58a21cd47bc749136d9ecc91","urp-a0d45f0e9cb93114f8d293fca5b16c91"].includes(slug); }

function makeFloor(slug: string, filmStudio: boolean, reflections: boolean, geometryStudio: boolean, environmentUniforms: StudioBackdropUniforms, poolStudio = false) {
  const ink = slug === "ink-slash";
  const benchmark = slug === "instanced-grass";
  const occlusionStudy = slug === "hbao";
  const scale = { value: 2 };
  const tileSize = { value: .25 };
  const origin = { value: new T.Vector2() };
  const checkerOpacity = { value: reflectionCourtyard(slug) ? .012 : poolStudio ? .018 : geometryStudio ? .04 : occlusionStudy ? .025 : filmStudio ? .065 : ink ? .13 : .16 };
  const geometry = new T.PlaneGeometry(320, 320);
  const floorMaterial = new T.MeshStandardMaterial({
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
  const floor = new T.Mesh(geometry, floorMaterial);
  floor.name = "Satin graphite floor";
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  // A small, mip-filtered reflection catches the color of the actual subject,
  // its cutouts and animation. The performance comparison retains a single scene pass.
  const reflector = reflections && !poolStudio && !geometryStudio && !benchmark && !occlusionStudy
    ? new Reflector(geometry, {
        textureWidth: 256,
        textureHeight: 256,
        multisample: 0,
        clipBias: 0.001,
      })
    : undefined;
  if (reflector) {
    const target = reflector.getRenderTarget();
    target.texture.colorSpace = T.LinearSRGBColorSpace;
    target.texture.generateMipmaps = true;
    target.texture.minFilter = T.LinearMipmapLinearFilter;
    floor.onBeforeRender = (renderer, scene, camera, geo, mat, group) => {
      reflector.matrixWorld.copy(floor.matrixWorld);
      floor.visible = false;
      try {
        captureReflectionGeometry(renderer, scene, () =>
          reflector.onBeforeRender(renderer, scene, camera, geo, mat, group));
      } finally {
        floor.visible = true;
      }
    };
  }

  floorMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, environmentUniforms);
    shader.uniforms.stageScale = scale;
    shader.uniforms.stageTileSize = tileSize;
    shader.uniforms.stageOrigin = origin;
    shader.uniforms.checkerOpacity = checkerOpacity;
    shader.uniforms.keyExposure = { value: occlusionStudy ? 3.1 : ink ? 1.36 : 1 };
    if (reflector) {
      const mirrorUniforms = (reflector.material as T.ShaderMaterial).uniforms;
      shader.uniforms.mirrorMap = mirrorUniforms.tDiffuse;
      shader.uniforms.mirrorMatrix = mirrorUniforms.textureMatrix;
    }
    shader.vertexShader =
      (reflector
        ? "uniform mat4 mirrorMatrix; varying vec4 mirrorCoord;\n"
        : "") +
      "varying vec3 stagePoint;\n" +
      shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nstagePoint = (modelMatrix * vec4(transformed,1.)).xyz;\n" +
          (reflector
            ? "mirrorCoord = mirrorMatrix * vec4(transformed,1.);\n"
            : ""),
      );
    shader.fragmentShader =
      (reflector
        ? "uniform sampler2D mirrorMap; varying vec4 mirrorCoord;\n"
        : "") +
      "uniform float stageScale, stageTileSize, keyExposure, checkerOpacity; uniform vec2 stageOrigin; varying vec3 stagePoint;\n" +
      /* glsl */ `
// Box-filter the parity of filled world-space squares over the pixel footprint.
float tileCoverage(vec2 uv) {
  vec2 width = max(fwidth(uv), vec2(.001));
  vec2 left = abs(mod(uv - .5 * width, 2.) - 1.);
  vec2 right = abs(mod(uv + .5 * width, 2.) - 1.);
  vec2 parity = clamp((left - right) / width, -1., 1.);
  return .5 + .5 * parity.x * parity.y;
}
` +
      backdrop +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
        #include <color_fragment>
        vec2 p = (stagePoint.xz - stageOrigin) / stageScale;
        vec2 pool = p - vec2(-.48, -.31);
        vec2 along = vec2(dot(pool, vec2(.853, .522)), dot(pool, vec2(-.522,.853)));
        float wash = exp(-dot(along*vec2(.42,.73), along*vec2(.42,.73)));
        vec2 bounce = (p - vec2(1.65,-1.9))*vec2(.35,.48);
        vec3 graphite = vec3(.012, .0135, .016)
          + vec3(.027, .026, .024)*wash
          + vec3(.004, .006, .009)*exp(-dot(bounce,bounce));
        vec2 tileUV = (stagePoint.xz - stageOrigin) / stageTileSize + vec2(.28, -.21);
        float coverage = tileCoverage(tileUV);
        float viewY = abs(normalize(cameraPosition - stagePoint).y);
        float visible = (1. - smoothstep(1.2, 5.8, length(p)))
          * smoothstep(.025, .24, viewY);
        vec3 film = mix(vec3(.007,.008,.010), vec3(.110,.118,.128), coverage);
        diffuseColor.rgb = mix(graphite, film, checkerOpacity * visible) * keyExposure;
      `,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
        float distanceOnSweep = length(p);
        ${benchmark ? "outgoingLight *= 1. - .35*exp(-dot(p,p)*5.8);" : ""}
        ${
          reflector
            ? /* glsl */ `
          vec2 reflectedUV = mirrorCoord.xy / mirrorCoord.w;
          vec2 uv = clamp(reflectedUV, 0., 1.);
          vec2 blur = vec2(.012, .016);
          vec4 reflected = .25 * (
            textureLod(mirrorMap, uv + blur, 2.45) +
            textureLod(mirrorMap, uv - blur, 2.45) +
            textureLod(mirrorMap, uv + vec2(blur.x, -blur.y), 2.45) +
            textureLod(mirrorMap, uv - vec2(blur.x, -blur.y), 2.45));
          float glaze = .075 * exp(-distanceOnSweep*distanceOnSweep*.40);
          outgoingLight = outgoingLight * (1. - glaze * clamp(reflected.a, 0., 1.))
                        + min(reflected.rgb, vec3(1.2)) * glaze;
        `
            : ""
        }
        vec3 ray = normalize(stagePoint - cameraPosition);
        float curve = smoothstep(2.1, 9., distanceOnSweep);
        outgoingLight = mix(outgoingLight, backdropLight(ray), curve);
        #include <opaque_fragment>
      `,
        );
  };
  return {
    floor,
    scale,
    tileSize,
    origin,
    checkerOpacity,
    dispose() {
      reflector?.dispose();
      geometry.dispose();
      floorMaterial.dispose();
    },
  };
}

function makeSky(environmentUniforms: StudioBackdropUniforms) {
  const material = new T.ShaderMaterial({
    uniforms: { ...environmentUniforms, inverseProjection: { value: new T.Matrix4() } },
    depthWrite: false,
    depthTest: false,
    vertexShader: /* glsl */ `
      uniform mat4 inverseProjection;
      varying vec3 worldRay;
      void main(){
        vec3 viewRay = (inverseProjection * vec4(position.xy, 1., 1.)).xyz;
        worldRay = viewRay * mat3(viewMatrix);
        gl_Position=vec4(position.xy,.99999,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 worldRay;
      ${backdrop}
      void main(){
        gl_FragColor=vec4(backdropLight(normalize(worldRay)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  sky.name = "Studio sweep";
  sky.frustumCulled = false;
  sky.renderOrder = -10000;
  sky.onBeforeRender = (_renderer, _scene, camera) => {
    material.uniforms.inverseProjection.value
      .copy(camera.projectionMatrix)
      .invert();
  };
  return sky;
}

function createSoftboxEnvironment(renderer: T.WebGLRenderer) {
  // Build one procedural panorama from the display softbox description.
  // The same source feeds both Three's PMREM and custom shader reflections.
  const width = 512, height = 256;
  const pixels = new Uint16Array(width * height * 4);
  const panels = studioSoftboxPanels.map(([x,y,z,w,h,tint,power]) => {
    const center = new T.Vector3(x,y,z), distance = center.length();
    const axis = center.clone().normalize();
    const right = new T.Vector3().crossVectors(new T.Vector3(0,1,0), axis.clone().negate()).normalize();
    const up = new T.Vector3().crossVectors(axis.clone().negate(), right);
    return { center, distance, axis, right, up, w:w*.5, h:h*.5, color:new T.Color(tint).multiplyScalar(power) };
  });
  const ray = new T.Vector3(), offset = new T.Vector3(), rgb = new T.Color();
  for (let y=0; y<height; y++) {
    const lat = ((y+.5)/height-.5)*Math.PI, cosLat = Math.cos(lat);
    for (let x=0; x<width; x++) {
      const lon = ((x+.5)/width-.5)*Math.PI*2;
      ray.set(cosLat*Math.cos(lon), Math.sin(lat), cosLat*Math.sin(lon));
      rgb.setRGB(.1,.105,.115);
      let nearest = Infinity;
      for (const panel of panels) {
        const denom = ray.dot(panel.axis);
        if (denom <= 0) continue;
        const t = panel.distance / denom;
        if (t >= nearest) continue;
        offset.copy(ray).multiplyScalar(t).sub(panel.center);
        if (Math.abs(offset.dot(panel.right)) > panel.w || Math.abs(offset.dot(panel.up)) > panel.h) continue;
        nearest = t; rgb.copy(panel.color);
      }
      const i=(y*width+x)*4;
      pixels[i]=T.DataUtils.toHalfFloat(rgb.r); pixels[i+1]=T.DataUtils.toHalfFloat(rgb.g);
      pixels[i+2]=T.DataUtils.toHalfFloat(rgb.b); pixels[i+3]=T.DataUtils.toHalfFloat(1);
    }
  }
  const source = new T.DataTexture(pixels,width,height,T.RGBAFormat,T.HalfFloatType);
  source.name = "Default studio lighting panorama";
  source.mapping = T.EquirectangularReflectionMapping;
  source.colorSpace = T.LinearSRGBColorSpace;
  source.wrapS = T.RepeatWrapping;
  source.wrapT = T.ClampToEdgeWrapping;
  source.generateMipmaps = true;
  source.minFilter = T.LinearMipmapLinearFilter;
  source.magFilter = T.LinearFilter;
  source.needsUpdate = true;
  const generator = new T.PMREMGenerator(renderer);
  try {
    const target = generator.fromEquirectangular(source);
    return { source, target, dispose() { target.dispose(); source.dispose(); } };
  } catch (error) { source.dispose(); throw error; }
  finally { generator.dispose(); }
}

// The cutout's own uniforms are reused. Holes and the fully dissolved endpoint
// must also go through the shadow pass, including after a settings reset.
function makeCutoutDepth(source: T.ShaderMaterial) {
  const material = new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (program) => {
    for (const key of ["uNoise", "uThreshold", "uBase", "uMaskView"])
      program.uniforms[key] = source.uniforms[key];
    program.vertexShader =
      "varying vec2 studioUV;\n" +
      program.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\nstudioUV = uv;",
      );
    program.fragmentShader =
      "varying vec2 studioUV; uniform sampler2D uNoise; uniform float uThreshold; uniform bool uBase, uMaskView;\n" +
      program.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `
        #include <alphatest_fragment>
        if (!uBase && !uMaskView && (uThreshold >= 1. || texture2D(uNoise,studioUV).r < uThreshold)) discard;
      `,
      );
  };
  return material;
}

export function createStudioCamera() {
  return new T.PerspectiveCamera(38, 1, 0.05, 180);
}
function preventMiddleButtonScroll(event: MouseEvent) {
  if (event.button === 1) event.preventDefault();
}

export function configureStudioOrbit(orbit: OrbitControls, min: number, max: number) {
  orbit.enablePan = true;
  orbit.screenSpacePanning = true;
  orbit.mouseButtons.MIDDLE = T.MOUSE.PAN;
  orbit.mouseButtons.RIGHT = T.MOUSE.PAN;
  if (orbit.domElement instanceof HTMLElement) orbit.domElement.addEventListener("mousedown", preventMiddleButtonScroll);
  orbit.enableDamping = true;
  orbit.dampingFactor = .11;
  orbit.rotateSpeed = .82;
  orbit.zoomSpeed = 1;
  orbit.minDistance = min;
  orbit.maxDistance = max;
  orbit.minPolarAngle = Math.PI * .025;
  orbit.maxPolarAngle = Math.PI * .477;
  orbit.touches.TWO = T.TOUCH.DOLLY_ROTATE;
}
/** Recenter without changing the current viewing direction or orbit distance. */
export function focusStudioOrbit(orbit: OrbitControls, center: T.Vector3) {
  const offset = orbit.object.position.clone().sub(orbit.target);
  const damping = orbit.enableDamping, rotating = orbit.autoRotate;
  orbit.enableDamping = false;
  orbit.autoRotate = false;
  orbit.update(); // Finish pending drag inertia before setting the requested view.
  orbit.target.copy(center);
  orbit.object.position.copy(center).add(offset);
  orbit.update();
  orbit.enableDamping = damping;
  orbit.autoRotate = rotating;
}

export function createStudio(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  slug: string,
  sharedOutput = true,
  filmStudio = slug === "thin-film",
) {
  const root = new T.Group();
  root.name = "Preview studio";
  const old = {
    tone: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
    shadow: renderer.shadowMap.enabled,
    shadowType: renderer.shadowMap.type,
  };
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  const imageReference = scene.userData.studioReferenceImage === true;
  const geometryStudio = !!scene.userData.geometryAnimation;
  const poolStudio = !!scene.userData.waterShowcase;
  const rainFloor = slug === "urp-401f0a5809e790340a852c9f1388956e";
  const ssprCourtyard = reflectionCourtyard(slug);
  let invalidateEnvironment = () => {};
  const softbox = hdr && !imageReference
    ? retainRendererResource(renderer, "studio-softbox-v2", () => createSoftboxEnvironment(renderer)) : undefined;
  const environmentResources = softbox
    ? retainRendererResource(renderer, "studio-environment-resources-v2", () => createStudioEnvironmentResources(renderer)) : undefined;
  const environment = softbox && environmentResources
    ? createStudioEnvironment(renderer, scene, softbox.resource.target, filmStudio ? .68 : .78,
        () => invalidateEnvironment(), environmentResources.resource.loadLighting,
        () => { environmentResources.release(); softbox.release(); }, environmentResources.resource.loadSky, softbox.resource.source)
    : undefined;
  const backdropUniforms = environment?.backdropUniforms ?? createStudioBackdropUniforms();
  renderer.toneMapping = imageReference ? T.NoToneMapping : filmStudio ? T.NeutralToneMapping : T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = imageReference ? 1 : filmStudio ? 1.16 : 1.02;
  const benchmark = slug === "instanced-grass";
  renderer.shadowMap.enabled = !benchmark && !imageReference;
  renderer.shadowMap.type = hdr ? T.VSMShadowMap : T.PCFShadowMap;
  const key = new T.DirectionalLight(0xfff2e5, 2.14);
  key.position.set(-2.6, 7.8, 3.0);
  key.castShadow = !benchmark;
  key.shadow.mapSize.set(512, 512);
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.012;
  key.shadow.intensity = 0.74;
  key.shadow.blurSamples = 12;
  key.shadow.radius = hdr ? 13 : 4;
  const fill = new T.HemisphereLight(0xf0f2ff, 0x645d58, filmStudio ? .78 : 1.12);
  const rim = new T.DirectionalLight(0xdbe6fb, 1.24);
  rim.position.set(2.3, 3.8, -3.2);
  if (ssprCourtyard) {
    key.position.set(-3.3,5.3,2.6);key.color.set(0xffe3c3);key.intensity=2.35;
    fill.intensity=.62;rim.intensity=1.4;
  }
  if (rainFloor) {
    // LearnURP Rain.unity: one warm directional light, source Euler 52.289/-88.549.
    const forward = new T.Vector3(0,0,1).applyQuaternion(new T.Quaternion(.31549188,-.6266732,.30761775,.6427417));
    key.position.set(-forward.x,-forward.y,forward.z).multiplyScalar(5);
    key.color.setRGB(1,.95686275,.8392157,T.SRGBColorSpace);
    key.intensity = 1;
    fill.intensity = .18;
    rim.intensity = 0;
  }
  const coarse =
    typeof matchMedia !== "undefined" && matchMedia("(pointer:coarse)").matches;
  const surface = makeFloor(slug, filmStudio, hdr && !coarse && !imageReference && !ssprCourtyard, geometryStudio, backdropUniforms, poolStudio);
  const floor = surface.floor;
  const sky = makeSky(backdropUniforms);
  scene.userData.studioBackdrop = [floor, sky];
  root.add(key, key.target, fill, rim, floor, sky);
  root.visible = !imageReference;
  scene.add(root);
  const mainPipeline = createStudioPipeline(
    renderer,
    scene,
    camera,
    hdr,
    benchmark,
    !sharedOutput,
    filmStudio,
    slug,
  );
  const pipeline = compareStudio(renderer, mainPipeline, () =>
    createStudioPipeline(renderer, scene, camera, hdr, benchmark, !sharedOutput, filmStudio, slug, true));
  invalidateEnvironment = () => pipeline.resetHistory();
  const lightRig = !imageReference ? createStudioLightRig(renderer, camera, root, [
    { id: "key", light: key, en: "Key light", zh: "主光 · 平行光" },
    { id: "fill", light: fill, en: "Fill light", zh: "补光 · 半球光" },
    { id: "rim", light: rim, en: "Rim light", zh: "轮廓光 · 平行光" },
  ], () => { pipeline.resetHistory(); renderer.domElement.dispatchEvent(new Event("studiolightchange",{bubbles:true})); }) : undefined;
  let unregisterLights: (()=>void)|undefined;
  function exposeLights(){if(lightRig&&!unregisterLights)unregisterLights=registerStudioLights(renderer.domElement,lightRig);}
  const keyPower = key.intensity;
  const fillPower = fill.intensity;
  const lighting: StudioBindings = {
    key: { initial: 1, apply(value) { key.intensity = keyPower * value; } },
    fill: { initial: 1, apply(value) { fill.intensity = fillPower * value; } },
    grid: { initial: Math.round(surface.checkerOpacity.value * 1000) / 10, apply(value) { surface.checkerOpacity.value = value / 100; } },
  };
  const environmentControls: StudioBindings = environment ? {
    environmentIntensity: { initial: 1, apply: environment.setIntensity },
    environmentRotation: { initial: 0, apply: environment.setRotation },
    environmentBackground: { initial: 0, apply: environment.setBackground },
    skyboxResolution: { initial: 0, apply: environment.setSkyboxResolution,
      options: [0,1,...(renderer.capabilities.maxTextureSize>=2048?[2]:[]),...(renderer.capabilities.maxTextureSize>=4096?[3]:[])] },
    skyboxBlur: { initial: 0, apply: environment.setSkyboxBlur },
  } : {};
  const displayControls = pipeline.displayControls;
  let unregisterEnvironment: (() => void) | undefined;
  function exposeEnvironment() {
    if (environment && !unregisterEnvironment) {
      const authored: PreviewEnvironmentId = rainFloor ? "rain-night" : ssprCourtyard ? "studio-strip" : "default";
      unregisterEnvironment = registerStudioEnvironmentControl(renderer.domElement, {
        initial: authored, apply: environment.select, retry: environment.retry,
      });
      const query = new URL(location.href).searchParams;
      // Defaults have already been merged into the URL. Start the correct
      // request while geometry and textures are being restored.
      void environment.select(query.has(previewEnvironmentQueryKey) ? previewEnvironmentFromQuery(query) : authored);
    }
  }
  registerStudioControls(renderer.domElement, sharedOutput ? { ...displayControls, ...lighting, ...environmentControls } : displayControls);
  if (sharedOutput) { exposeEnvironment(); exposeLights(); }
  let y = -1;
  floor.position.y = y;
  const originalShadows = new Map<
    T.Mesh,
    { cast: boolean; receive: boolean; depth: T.Mesh["customDepthMaterial"] }
  >();
  const depthMaterials: T.Material[] = [];
  function attachSubject(objects?: T.Object3D[], framing?: T.Box3, groundY?: number) {
    if (imageReference) return;
    const items =
      objects ??
      scene.children.filter(
        (item) => item !== root && !(item as T.Light).isLight,
      );
    scene.updateMatrixWorld(true);
    const bounds = framing?.clone() ?? visibleSubjectBounds(items);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new T.Vector3());
    const span = Math.max(size.x, size.z);
    const scale = T.MathUtils.clamp(Math.max(size.y, span * 0.65), 0.75, 4);
    if (groundY !== undefined) y = groundY - (ssprCourtyard ? .14 : .0005 * scale);
    else if (slug === "ink-slash") y = -.018;
    else if (slug === "coyote-time") y = bounds.min.y - .34;
    else y = bounds.min.y - .018 * scale;
    floor.position.y = y;
    surface.scale.value = scale;
    // Keep the floor a scale reference: long comparison rows and broad water
    // should not make each square grow to the full width of the subject.
    surface.tileSize.value = Math.max(.001, Math.max(Math.min(size.x, size.z), size.y * .65) / 8);
    const coverage =
      slug === "ink-slash"
        ? 6
        : Math.max(
            1.6,
            Math.min(12, span * 0.94 + 0.7, Math.max(size.y, span) * 1.85),
          );
    // Imported examples can use centimetres, large terrains or an off-origin pivot.
    // Move and size the studio around them; authored physics and shader coordinates stay intact.
    let shadowExtent = coverage;
    if (framing) {
      const pivot = bounds.getCenter(new T.Vector3());
      const unit = Math.max(.05, Math.max(size.x, size.z, size.y) * .5);
      root.position.set(pivot.x, bounds.min.y, pivot.z);
      root.scale.setScalar(unit);
      floor.position.y = poolStudio ? -.0005 : -.018;
      y = bounds.min.y + floor.position.y * unit;
      surface.origin.value.set(pivot.x, pivot.z);
      // A comparison row should not turn its floor into oversized chess squares.
      surface.scale.value = geometryStudio ? Math.max(.75, size.y * .85) : unit * 2;
      if (geometryStudio) surface.tileSize.value = surface.scale.value / 3.1;
      shadowExtent = unit * 2.2;
      root.updateMatrixWorld(true);
    }
    key.shadow.radius = hdr
      ? T.MathUtils.clamp((22 * scale) / coverage, 13, 29)
      : 4;
    const shadowCam = key.shadow.camera;
    shadowCam.left = shadowCam.bottom = -shadowExtent;
    shadowCam.right = shadowCam.top = shadowExtent;
    shadowCam.near = .1 * root.scale.x;
    shadowCam.far = 32 * root.scale.x;
    shadowCam.updateProjectionMatrix();
    for (const object of items)
      object.traverse((node) => {
        const mesh = node as T.Mesh;
        if (!mesh.isMesh || originalShadows.has(mesh) || benchmark) return;
        const mat = Array.isArray(mesh.material)
          ? mesh.material[0]
          : mesh.material;
        if (
          !mat ||
          mat.transparent ||
          (slug === "matcap-lookdev" &&
            mesh.geometry?.type === "CircleGeometry")
        )
          return;
        originalShadows.set(mesh, {
          cast: mesh.castShadow,
          receive: mesh.receiveShadow,
          depth: mesh.customDepthMaterial,
        });
        mesh.castShadow = true;
        if ((mat as T.MeshStandardMaterial).isMeshStandardMaterial)
          mesh.receiveShadow = true;
        const effect = mat as T.ShaderMaterial;
        if (
          slug === "noise-dissolve" &&
          effect.uniforms?.uNoise &&
          effect.uniforms?.uThreshold
        ) {
          const depth = makeCutoutDepth(effect);
          mesh.customDepthMaterial = depth;
          depthMaterials.push(depth);
        }
      });
    if(lightRig){
      let standard=false, legacy=false, fixed=false;
      for(const item of items)item.traverseVisible(node=>{
        if(!(node instanceof T.Mesh))return;
        for(const mat of Array.isArray(node.material)?node.material:[node.material]){
          if(mat instanceof T.MeshStandardMaterial||mat instanceof T.MeshPhongMaterial||mat instanceof T.MeshLambertMaterial)standard=true;
          else if(mat instanceof T.ShaderMaterial&&(mat.uniforms._WorldSpaceLightPos0||mat.uniforms._LightColor0))legacy=true;
          else fixed=true;
        }
      });
      lightRig.setCapability(standard&&!legacy&&!fixed?"full":legacy&&!standard&&!fixed?"legacy":!standard&&!legacy?"unlit":"mixed");
    }
    environment?.syncMaterials();
    lightRig?.updateScale();
    pipeline.setScale(scale);
  }
  return {
    get floorY() {
      return y;
    },
    attachSubject,
    async settleEnvironment() {
      await environment?.whenSettled();
      environment?.syncMaterials();
      pipeline.resetHistory();
    },
    bindVisibleControls(materials: ReadonlySet<T.Material>) {
      // Some original camera effects own the final framebuffer but still render
      // the studio floor. Only expose the controls that feed that render path.
      if (!sharedOutput && materials.has(floor.material)) {
        registerStudioControls(renderer.domElement, { ...displayControls, ...lighting, ...environmentControls });
        exposeEnvironment(); exposeLights();
      }
    },
    setPostEffect: pipeline.setPostEffect,
    hasPostEffect: () => sharedOutput && pipeline.hasPostEffect(),
    diagnosticBuffers: pipeline.diagnosticBuffers,
    setComparison: pipeline.setComparison,
    resize(
      width: number,
      height: number,
      pixelRatio = renderer.getPixelRatio(),
    ) {
      pipeline.resize(
        Math.max(1, Math.floor(width * pixelRatio)),
        Math.max(1, Math.floor(height * pixelRatio)),
      );
    },
    setLightOrbit(orbit: OrbitControls) { lightRig?.setOrbit(orbit); },
    render(...args: Parameters<typeof pipeline.render>) { pipeline.render(...args); lightRig?.drawGizmos(); },
    resetHistory: pipeline.resetHistory,
    needsSamples: pipeline.needsSamples,
    dispose() {
      unregisterLights?.(); lightRig?.dispose();
      pipeline.dispose();
      scene.remove(root);
      delete scene.userData.studioBackdrop;
      for (const [mesh, s] of originalShadows) {
        mesh.castShadow = s.cast;
        mesh.receiveShadow = s.receive;
        mesh.customDepthMaterial = s.depth;
      }
      for (const mat of depthMaterials) mat.dispose();
      key.shadow.dispose();
      surface.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      unregisterEnvironment?.();
      environment?.dispose();
      clearStudioCanvas(renderer.domElement);
      renderer.toneMapping = old.tone;
      renderer.toneMappingExposure = old.exposure;
      renderer.shadowMap.enabled = old.shadow;
      renderer.shadowMap.type = old.shadowType;
    },
  };
}
