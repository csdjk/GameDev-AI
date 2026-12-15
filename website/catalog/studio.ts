import * as T from "three";
export { includeOrbitAngle, mountOrbitFly } from "../ui/fly-camera";
export { mountModelRotation } from "../ui/model-rotation";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createStudioFloorSettings } from "../../skills/ink-slash/src/studio-floor";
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
import { createSoftboxEnvironment, studioRadiance } from "./studio-radiance";

// The floor and background converge on the same world-direction radiance.
// An orbit sees the same distant softboxes from a different angle.
const backdrop = (cloud: boolean) => /* glsl */ `
uniform highp sampler2D studioBackdropPanorama;
uniform bool studioBackdropEquirect;
uniform mat3 studioBackdropRotation;
uniform bool studioBackdropEnvironment;
uniform float studioBackdropBlur;
uniform float stageBrightness;
${studioRadiance}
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
    return defaultSky(d, studioBackdropBlur*.28);
  }
  vec2 yaw = ray.xz / max(length(ray.xz), .001);
  float altitude = (ray.y + .055) / .29;
  float wall = exp(-altitude * altitude);
  float wide = max(0., dot(yaw, vec2(-.935, -.355)));
  float edge = max(0., dot(yaw, vec2(.18, -.984)));
  vec3 graphite = vec3(.0038, .0058, .011);
  vec3 wash = vec3(.010, .014, .024)
    + vec3(.054, .030, .022)*pow(wide, 4.)
    + vec3(.013, .032, .068)*pow(edge, 5.);
  // Keep sky and floor continuous at the horizon, independent of the subject's exposure.
  ${cloud ? `graphite = vec3(.0007,.0013,.004);
  wash = vec3(.0008,.003,.007) + vec3(.002,.012,.022)*pow(edge, 7.);` : ""}
  return (graphite + wall * wash) * mix(vec3(.61,.76,1.2), vec3(1.), min(stageBrightness,1.)) * sqrt(stageBrightness);
}
`;

function reflectionCourtyard(slug:string) { return ["urp-a62cebadf619f404ba9cb38b4f852d03","urp-d266159a58a21cd47bc749136d9ecc91","urp-a0d45f0e9cb93114f8d293fca5b16c91"].includes(slug); }

type StageUniforms = StudioBackdropUniforms & ReturnType<typeof createStudioFloorSettings>["uniforms"] & {
  surfaceCloudTime?: T.IUniform<number>;
};
function makeFloor(slug: string, reflections: boolean, geometryStudio: boolean, environmentUniforms: StageUniforms, poolStudio = false) {
  const ink = slug === "ink-slash";
  const benchmark = slug === "instanced-grass";
  const occlusionStudy = slug === "hbao";
  const scale = { value: 2 };
  const tileSize = { value: .25 };
  const origin = { value: new T.Vector2() };
  const contact = { value: new T.Vector3(0, 10, 85) };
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

  // The mirror follows the active color buffer, including adaptive quality changes.
  // The performance comparison retains a single scene pass.
  const reflector = reflections && !poolStudio && !geometryStudio && !benchmark && !occlusionStudy
    ? new Reflector(geometry, {
        textureWidth: 1,
        textureHeight: 1,
        multisample: 0,
        clipBias: 0.001,
      })
    : undefined;
  if (reflector) {
    const target = reflector.getRenderTarget();
    const buffer = new T.Vector2();
    target.texture.colorSpace = T.LinearSRGBColorSpace;
    target.texture.generateMipmaps = true;
    target.texture.minFilter = T.LinearMipmapLinearFilter;
    floor.onBeforeRender = (renderer, scene, camera, geo, mat, group) => {
      const current = renderer.getRenderTarget() ?? renderer.getDrawingBufferSize(buffer);
      // Preserve the aspect ratio while bounding the cost on high-DPI displays.
      const ratio = Math.min(.75, 1024 / Math.max(current.width, current.height));
      target.setSize(
        Math.max(1, Math.round(current.width * ratio)),
        Math.max(1, Math.round(current.height * ratio)),
      );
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
    shader.uniforms.stageContact = contact;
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
      "uniform float stageScale, stageTileSize, keyExposure, checkerOpacity; uniform vec3 stageContact; uniform vec2 stageOrigin; varying vec3 stagePoint;\n" +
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
      (environmentUniforms.surfaceCloudTime ? "uniform float surfaceCloudTime;\n" : "") +
      backdrop(!!environmentUniforms.surfaceCloudTime) +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
        #include <color_fragment>
        vec2 p = (stagePoint.xz - stageOrigin) / stageScale;
        vec2 pool = p - vec2(-.23, -.08);
        vec2 along = vec2(dot(pool, vec2(.853, .522)), dot(pool, vec2(-.522,.853)));
        vec2 spread = along * vec2(.77,1.32);
        vec2 bounce = (p - vec2(1.35,-1.4))*vec2(.59,.7);
        vec3 graphite = vec3(.005, .007, .012)
          + vec3(.036, .038, .044)*exp(-dot(spread,spread))
          + vec3(.009, .020, .042)*exp(-dot(bounce,bounce));
        vec2 tileUV = (stagePoint.xz - stageOrigin) / stageTileSize + vec2(.28, -.21);
        float coverage = tileCoverage(tileUV);
        float viewY = abs(normalize(cameraPosition - stagePoint).y);
        float visible = (1. - smoothstep(1., 3.2, length(p)))
          * smoothstep(.025, .24, viewY);
        vec3 film = graphite * mix(.62, 1.38, coverage);
        vec3 stageTint = mix(vec3(.59,.74,1.15),vec3(1.),min(stageBrightness,1.));
        diffuseColor.rgb = mix(graphite, film, checkerOpacity * visible) * keyExposure;
      `,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
        // Scale the lit floor, including its environment specular, before adding
        // the subject reflection. Otherwise a dim sweep leaves a bright horizon.
        outgoingLight *= stageBrightness * stageTint;
        float distanceOnSweep = length(p);
        // Ambient occlusion at the base of solid swatches, not a shadow
        // under arbitrary scenes or the whole animation envelope of a rig.
        float radius2 = dot(p,p);
        outgoingLight *= 1. - stageContact.x * dot(vec2(.49,.48), exp(-radius2 * stageContact.yz));
        ${benchmark ? "outgoingLight *= 1. - .35*exp(-dot(p,p)*5.8);" : ""}
        ${
          reflector
            ? /* glsl */ `
          vec2 uv = mirrorCoord.xy / mirrorCoord.w;
          // Use a consistent blur footprint across resolutions. Keep contact
          // detail and gradually diffuse the reflection across the sweep.
          vec2 mirrorSize = vec2(textureSize(mirrorMap, 0));
          float blur = mirrorSize.y * .0027 * smoothstep(.04, 1.4, distanceOnSweep);
          float lod = log2(1. + blur);
          // Stagger samples across the mip grid to soften block boundaries.
          vec2 stepUV = blur / mirrorSize;
          vec2 dx = vec2(.85, .4) * stepUV;
          vec2 dy = vec2(-.4, .85) * stepUV;
          vec4 reflected = .25 * (textureLod(mirrorMap, uv + dx, lod)
                                + textureLod(mirrorMap, uv - dx, lod)
                                + textureLod(mirrorMap, uv + dy, lod)
                                + textureLod(mirrorMap, uv - dy, lod));
          float grazing = 1. - viewY;
          float glaze = (mix(.19,.135,min(stageBrightness,1.)) + .16*grazing*grazing*grazing)
                      * exp(-radius2*.95);
          // Compress bright emitters together to retain their hue.
          float peak = max(reflected.r, max(reflected.g, reflected.b));
          outgoingLight = outgoingLight * (1. - glaze * clamp(reflected.a, 0., 1.))
                        + reflected.rgb * (glaze / (1. + .26 * peak));
        `
            : ""
        }
        vec3 ray = normalize(stagePoint - cameraPosition);
        float curve = smoothstep(mix(.55,1.20,min(stageBrightness,1.)), mix(3.5,4.8,min(stageBrightness,1.)), distanceOnSweep);
        ${environmentUniforms.surfaceCloudTime ? /* glsl */ `
          // A radial point lattice catches the light under the cloud. Fade it
          // before the projected spacing falls below a pixel at grazing angles.
          float r = length(p);
          vec2 lattice = p*45.;
          vec2 cell = fract(lattice)-.5;
          float footprint = length(fwidth(lattice));
          float dotLight = (1.-smoothstep(.02,.18,dot(cell,cell))) * (1.-smoothstep(.45,1.5,footprint));
          float crest = .5+.5*cos(36.*r - surfaceCloudTime*2.4 + .65*sin(7.*p.x));
          vec3 poolLight = vec3(.004,.058,.11) * exp(-r*r*5.);
          outgoingLight = outgoingLight*.027 + stageBrightness * poolLight *
            (.36 + (.18 + 2.1*dotLight)*pow(crest,5.) + 1.4*exp(-r*r*21.));
        ` : ""}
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
    contact,
    dispose() {
      reflector?.dispose();
      geometry.dispose();
      floorMaterial.dispose();
    },
  };
}

function makeSky(environmentUniforms: StageUniforms) {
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
      ${backdrop(!!environmentUniforms.surfaceCloudTime)}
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
  const selfLit = imageReference || !!scene.userData.scanCity;
  const meadow: T.Vector2 | undefined = scene.userData.meadowLight;
  const geometryStudio = !!scene.userData.geometryAnimation;
  const poolStudio = !!scene.userData.waterShowcase;
  const rainFloor = slug === "urp-401f0a5809e790340a852c9f1388956e";
  const ssprCourtyard = reflectionCourtyard(slug);
  let invalidateEnvironment = () => {};
  const softbox = hdr && !selfLit && !meadow
    ? retainRendererResource(renderer, "studio-softbox-v3", () => createSoftboxEnvironment(renderer)) : undefined;
  const environmentResources = softbox
    ? retainRendererResource(renderer, "studio-environment-resources-v2", () => createStudioEnvironmentResources(renderer)) : undefined;
  const environment = softbox && environmentResources
    ? createStudioEnvironment(renderer, scene, softbox.resource.target, filmStudio ? .68 : .78,
        () => invalidateEnvironment(), environmentResources.resource.loadLighting,
        () => { environmentResources.release(); softbox.release(); }, environmentResources.resource.loadSky, softbox.resource.source)
    : undefined;
  const floorSettings = createStudioFloorSettings();
  const backdropUniforms: StageUniforms = {
    ...(environment?.backdropUniforms ?? createStudioBackdropUniforms()),
    ...floorSettings.uniforms,
    ...(scene.userData.surfaceCloudTime ? {surfaceCloudTime: scene.userData.surfaceCloudTime} : {}),
  };
  renderer.toneMapping = imageReference ? T.NoToneMapping : filmStudio ? T.NeutralToneMapping : T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = imageReference ? 1 : filmStudio ? 1.16 : 1.02;
  const benchmark = slug === "instanced-grass";
  // The 100k orbital cubes move in the vertex program. A standard depth
  // pass would cast shadows at their start positions and the floor mirror
  // would resubmit the entire field for a thin strip below the ring.
  const orbitalField = slug === "GpuInstanceExample";
  renderer.shadowMap.enabled = !benchmark && !selfLit && !meadow && !orbitalField;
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
    // Raking evening light: the two lobes straddle the reflected camera ray.
    // Surface normals, wetness and water roughness still drive both highlights.
    key.position.set(3.9, 3.15, -1.2);
    key.color.set(0xffa355);
    key.intensity = 3.1;
    fill.color.set(0x93baff);
    fill.intensity = .82;
    rim.position.set(3.6, 2.38, .96);
    rim.color.set(0x54bbff);
    rim.intensity = 3.8;
  }
  const coarse =
    typeof matchMedia !== "undefined" && matchMedia("(pointer:coarse)").matches;
  const surface = makeFloor(slug, hdr && !coarse && !selfLit && !meadow && !ssprCourtyard && !rainFloor && !orbitalField, geometryStudio, backdropUniforms, poolStudio);
  const floor = surface.floor;
  const sky = makeSky(backdropUniforms);
  scene.userData.studioBackdrop = [floor, sky];
  root.add(key, key.target, fill, rim, floor, sky);
  root.visible = !selfLit;
  if (meadow) floor.visible = sky.visible = false;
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
  const lightRig = !selfLit && !meadow ? createStudioLightRig(renderer, camera, root, [
    { id: "key", light: key, en: "Key light", zh: "主光 · 平行光" },
    { id: "fill", light: fill, en: "Fill light", zh: "补光 · 半球光" },
    { id: "rim", light: rim, en: "Rim light", zh: "轮廓光 · 平行光" },
  ], () => { pipeline.resetHistory(); renderer.domElement.dispatchEvent(new Event("studiolightchange",{bubbles:true})); }) : undefined;
  let unregisterLights: (()=>void)|undefined;
  function exposeLights(){if(lightRig&&!unregisterLights)unregisterLights=registerStudioLights(renderer.domElement,lightRig);}
  const keyPower = key.intensity;
  const fillPower = fill.intensity;
  const lighting: StudioBindings = {
    key: { initial: 1, apply(value) { key.intensity = keyPower * value; if (meadow) meadow.x = value; } },
    fill: { initial: 1, apply(value) { fill.intensity = fillPower * value; if (meadow) meadow.y = value; } },
    ...(!meadow ? floorSettings.controls : {}),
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
  registerStudioControls(renderer.domElement, sharedOutput && !scene.userData.scanCity ? { ...displayControls, ...lighting, ...environmentControls } : displayControls);
  if (sharedOutput) { exposeEnvironment(); exposeLights(); }
  let y = -1;
  floor.position.y = y;
  const originalShadows = new Map<
    T.Mesh,
    { cast: boolean; receive: boolean; depth: T.Mesh["customDepthMaterial"] }
  >();
  const depthMaterials: T.Material[] = [];
  function attachSubject(objects?: T.Object3D[], framing?: T.Box3, groundY?: number) {
    if (selfLit || meadow) return;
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
    const model = scene.userData.previewModel?.model;
    const scale = T.MathUtils.clamp(Math.max(size.y, span * 0.65), 0.75, 4);
    // Keep the sweep out of the near-coplanar rain tiles, even on close
    // grazing views where clipping the 320-unit plane loses depth precision.
    if (groundY !== undefined) y = groundY - (ssprCourtyard ? .14 : rainFloor ? .045 : .0005 * scale);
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
      floor.position.y = poolStudio || model === "cloth" ? -.0005 : -.018;
      y = bounds.min.y + floor.position.y * unit;
      surface.origin.value.set(pivot.x, pivot.z);
      // A comparison row should not turn its floor into oversized chess squares.
      surface.scale.value = geometryStudio ? Math.max(.75, size.y * .85) : unit * 2;
      if (geometryStudio) surface.tileSize.value = surface.scale.value / 3.1;
      shadowExtent = unit * 2.2;
      root.updateMatrixWorld(true);
    }
    if (model === "cloth") {
      // The hem surrounds a broad area, unlike a ball's single contact point.
      const falloff = (surface.scale.value / (.5 * span)) ** 2;
      surface.contact.value.set(1, .8 * falloff, 2.6 * falloff);
    } else {
      const round = !scene.userData.pairedSamples && (model === "sphere" || model === "gem" || model === "capsule");
      surface.contact.value.set(round ? 1 : 0, 10, 85);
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
    tonalRanges: pipeline.tonalRanges,
    setPostEffect: pipeline.setPostEffect,
    hasTemporalEffects: pipeline.hasTemporalEffects,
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
    render(...args: Parameters<typeof pipeline.render>) {
      const skyLight = scene.userData.meadowView?.characterLight;
      if (skyLight && meadow) {
        // MeshStandard companions use the same moving sun and skylight as
        // the foliage. Keep a soft front fill for the backlit starting view.
        rim.position.copy(skyLight.sun.value).multiplyScalar(6);
        rim.color.copy(skyLight.solarTint.value);
        rim.intensity = 1.4 * skyLight.daylight.value.x;
        key.intensity = keyPower * skyLight.daylight.value.y;
        fill.intensity = fillPower * skyLight.daylight.value.y;
      }
      pipeline.render(...args);
      lightRig?.drawGizmos();
    },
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
