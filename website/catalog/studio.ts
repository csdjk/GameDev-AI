import { acquireGraphiteFinish, applyStagePlacement, createStageLights, finishOffset, finishTiles, reflectionSize, stagePlacement, stageProfile, stageSurface } from "../rendering/stage";
export { createStudioCamera } from "../rendering/stage";
import * as T from "three";
export { includeOrbitAngle, mountOrbitFly } from "../ui/fly-camera";
export { mountModelRotation } from "../ui/model-rotation";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createStudioFloorSettings } from "../../skills/ink-slash/src/studio-floor";
import { bladeStudio } from "./blade-shots";
import { createStudioPipeline } from "./studio-post";
import { createStudioLightRig, registerStudioLights } from "./studio-lights";
import { compareStudio } from "./studio-comparison";
import { visibleSubjectBounds } from "./subject-framing";
import { clearStudioCanvas, registerStudioControls, registerStudioEnvironmentControl, type StudioBindings } from "./studio-panel";
import { retainRendererResource } from "../rendering/resources";
import { createStudioEnvironment, createStudioBackdropUniforms, type StudioBackdropUniforms } from "./studio-environment";
import { createStudioEnvironmentResources } from "./studio-environment-resources";
import { previewEnvironmentFromQuery, previewEnvironmentQueryKey, type PreviewEnvironmentId } from "./studio-environment-presets";
import { harborUniforms, harborWater } from "./flare-harbor";
import { captureReflectionGeometry } from "./reflection-capture";
import { studioSweep, sweepLighting } from "./studio-sweep";
import { createSoftboxEnvironment, studioRadiance } from "./studio-radiance";

// The floor and background converge on the same world-direction radiance.
// An orbit sees the same distant softboxes from a different angle.
const backdrop = (settings: StageUniforms) => /* glsl */ `
uniform highp sampler2D studioBackdropPanorama;
uniform bool studioBackdropEquirect;
uniform mat3 studioBackdropRotation;
uniform bool studioBackdropEnvironment;
uniform float studioBackdropBlur;
uniform float stageBrightness;
${studioRadiance}
${settings.sweepTop ? sweepLighting : ""}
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
  ${settings.sweepTop ? "return softSweep(ray);" : ""}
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
  ${settings.surfaceCloudTime ? `graphite = vec3(.0007,.0013,.004);
  wash = vec3(.0008,.003,.007) + vec3(.002,.012,.022)*pow(edge, 7.);` : ""}
  return (graphite + wall * wash) * mix(vec3(.61,.76,1.2), vec3(1.), min(stageBrightness,1.)) * sqrt(stageBrightness);
}
`;

type StageUniforms = Partial<ReturnType<typeof studioSweep>> & StudioBackdropUniforms & ReturnType<typeof createStudioFloorSettings>["uniforms"] & {
  surfaceCloudTime?: T.IUniform<number>;
};
function makeFloor(slug: string, reflections: boolean, geometryStudio: boolean, environmentUniforms: StageUniforms, poolStudio: boolean, finish?: T.Texture) {
  const ink = slug === "ink-slash";
  const benchmark = slug === "instanced-grass";
  const occlusionStudy = slug === "hbao";
  const scale = { value: 2 };
  const tileSize = { value: .25 };
  const origin = { value: new T.Vector2() };
  const contact = { value: new T.Vector3(0, 10, 85) };
  const geometry = new T.PlaneGeometry(320, 320);
  const floorMaterial = new T.MeshStandardMaterial(stageSurface);
  if (finish) floorMaterial.defines = { ...floorMaterial.defines, STUDIO_GRAPHITE: 1 };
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
      target.setSize(...reflectionSize(current.width, current.height));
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

  const harbor = slug === "lens-flare"
    ? { harborTime: {value: 0}, harborEmitter: {value: new T.Vector3()} }
    : undefined;
  if (harbor) {
    floorMaterial.customProgramCacheKey = () => "lens-flare-harbor-" + !!reflector;
    const reflect = floor.onBeforeRender;
    floor.onBeforeRender = function (renderer, scene, camera, geo, material, group) {
      harbor.harborTime.value = scene.userData.studioTime ?? 0;
      scene.userData.studioFlareSource?.getWorldPosition(harbor.harborEmitter.value);
      reflect.call(this, renderer, scene, camera, geo, material, group);
    };
  }
  if (environmentUniforms.sweepTop) floorMaterial.customProgramCacheKey = () => "studio-sweep-" + !!reflector;
  floorMaterial.onBeforeCompile = (shader) => {
    if (finish) shader.uniforms.graphiteFinish = { value: finish };
    if (harbor) Object.assign(shader.uniforms, harbor);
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
      (harbor ? harborUniforms : "") +
      (reflector
        ? "uniform sampler2D mirrorMap; varying vec4 mirrorCoord;\n"
        : "") +
      "uniform float stageScale, stageTileSize, keyExposure, checkerOpacity; uniform vec3 stageContact; uniform vec2 stageOrigin; varying vec3 stagePoint;\n" +
      /* glsl */ `
#ifdef STUDIO_GRAPHITE
uniform sampler2D graphiteFinish;
#endif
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
      backdrop(environmentUniforms) +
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
        ${environmentUniforms.sweepTop ? /* glsl */ `
          if (!studioBackdropEnvironment) {
            float area = exp(-dot(spread, spread)*1.8);
            vec3 dye = mix(sweepTop, sweepWash, .24 + .24*area);
            graphite = graphite*(.27 + .58*area) + dye*.29
                     + sweepKicker*(.04*exp(-dot(bounce,bounce)*2.));
          }
        ` : ""}
        vec2 tileUV = (stagePoint.xz - stageOrigin) / stageTileSize + vec2(.28, -.21);
        float coverage = tileCoverage(tileUV);
        float viewY = abs(normalize(cameraPosition - stagePoint).y);
        float visible = (1. - smoothstep(1., 3.2, length(p)))
          * smoothstep(.025, .24, viewY);
        vec3 film = graphite * mix(.62, 1.38, coverage);
        vec3 stageTint = mix(vec3(.59,.74,1.15),vec3(1.),min(stageBrightness,1.));
        diffuseColor.rgb = mix(graphite, film, checkerOpacity * visible) * keyExposure;
        #ifdef STUDIO_GRAPHITE
          // Keep the checker linear, but ease the grain and highlights at high opacity.
          float finishWeight = checkerOpacity * (1.2 - .4 * checkerOpacity) * visible;
          vec2 finish = vec2(.5, 0.);
          if (checkerOpacity > 0.) {
            finish = texture2D(graphiteFinish, tileUV / ${finishTiles.toFixed(1)} + ${finishOffset}).rg;
            diffuseColor.rgb *= 1. + (finish.r - .5) * finishWeight;
          }
        #endif
      `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          /* glsl */ `
        #include <roughnessmap_fragment>
        #ifdef STUDIO_GRAPHITE
          roughnessFactor -= .34 * finishWeight * finish.g;
        #endif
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
          reflector && !harbor
            ? /* glsl */ `
          vec2 uv = mirrorCoord.xy / mirrorCoord.w;
          // Use a consistent blur footprint across resolutions. Keep contact
          // detail and gradually diffuse the reflection across the sweep.
          vec2 mirrorSize = vec2(textureSize(mirrorMap, 0));
          float blur = mirrorSize.y * .0027 * smoothstep(.04, 1.4, distanceOnSweep);
          #ifdef STUDIO_GRAPHITE
            blur *= 1. + finishWeight * (1. - finish.g);
          #endif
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
          #ifdef STUDIO_GRAPHITE
            glaze *= 1. + finishWeight * (finish.g - .5);
          #endif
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
        ${harbor ? harborWater(!!reflector) : "outgoingLight = mix(outgoingLight, backdropLight(ray), curve);"}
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
    releaseReflection() { reflector?.getRenderTarget().dispose(); },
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
      ${backdrop(environmentUniforms)}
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
  shadow?: { type: T.ShadowMapType; position: T.Vector3 },
  subject = slug,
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
  const options = { slug, hdr, filmStudio, geometryStudio, poolStudio };
  const { blade, benchmark, orbitalField, rainFloor, ssprCourtyard } = stageProfile(options);
  let invalidateEnvironment = () => {};
  const softbox = hdr && !selfLit && !meadow
    ? retainRendererResource(renderer, "studio-softbox-v3", () => createSoftboxEnvironment(renderer)) : undefined;
  const environmentResources = softbox
    ? retainRendererResource(renderer, "studio-environment-resources-v2", () => createStudioEnvironmentResources(renderer)) : undefined;
  const environment = softbox && environmentResources
    ? createStudioEnvironment(renderer, scene, softbox.resource.target, slug === "_BlurryRefraction" ? .088 : filmStudio ? .68 : .78,
        () => invalidateEnvironment(), environmentResources.resource.loadLighting,
        () => { environmentResources.release(); softbox.release(); }, environmentResources.resource.loadSky, softbox.resource.source)
    : undefined;
  const floorSettings = createStudioFloorSettings();
  if (blade || slug === "lens-flare") {
    const { grid } = floorSettings.controls;
    grid.initial = blade ? bladeStudio.grid : 0;
    grid.apply(grid.initial);
  }
  if (slug === "fog-of-war") {
    const { grid, stageBrightness } = floorSettings.controls;
    grid.initial = 0;
    stageBrightness.initial = .24;
    grid.apply(grid.initial);
    stageBrightness.apply(stageBrightness.initial);
  }
  const backdropUniforms: StageUniforms = {
    ...(environment?.backdropUniforms ?? createStudioBackdropUniforms()),
    ...floorSettings.uniforms,
    ...studioSweep(subject),
    ...(scene.userData.surfaceCloudTime ? {surfaceCloudTime: scene.userData.surfaceCloudTime} : {}),
  };
  renderer.toneMapping = imageReference ? T.NoToneMapping : filmStudio ? T.NeutralToneMapping : T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = imageReference ? 1 : filmStudio ? 1.16 : 1.02;
  renderer.shadowMap.enabled = !selfLit && !orbitalField && (!benchmark || !!meadow);
  renderer.shadowMap.type = shadow?.type ?? (hdr && !meadow ? T.VSMShadowMap : T.PCFShadowMap);
  const { key, fill, rim } = createStageLights(options);
  if (shadow) key.position.copy(shadow.position);
  const coarse =
    typeof matchMedia !== "undefined" && matchMedia("(pointer:coarse)").matches;
  const standardFloor = !selfLit && !meadow && !ssprCourtyard && !rainFloor && !orbitalField;
  const finish = standardFloor && !geometryStudio && !poolStudio && !benchmark && !backdropUniforms.surfaceCloudTime
    && slug !== "lens-flare" && slug !== "hbao" ? acquireGraphiteFinish(renderer) : undefined;
  const surface = makeFloor(slug, hdr && !coarse && standardFloor, geometryStudio, backdropUniforms, poolStudio, finish?.resource);
  const floor = surface.floor;
  const sky = makeSky(backdropUniforms);
  scene.userData.studioBackdrop = [floor, sky];
  root.add(key, key.target, fill, rim, floor, sky);
  // A restored WebGLShadowMap must not delete targets from the lost context.
  function releaseStageTargets() {
    surface.releaseReflection();
    root.traverse(node => {
      if (!(node instanceof T.DirectionalLight || node instanceof T.PointLight || node instanceof T.SpotLight)) return;
      const { shadow } = node;
      shadow.dispose();
      shadow.map = shadow.mapPass = null;
    });
  }
  renderer.domElement.addEventListener("webglcontextlost", releaseStageTargets);
  root.visible = !selfLit;
  if (meadow) {
    floor.visible = sky.visible = false;
    // Only the meadow sun casts. Keep the original front fill and its
    // direction independent of the moving, character-sized shadow frustum.
    key.castShadow = false;
    rim.castShadow = true;
    root.add(rim.target);
    const shadow = rim.shadow;
    shadow.camera.left = shadow.camera.bottom = -2.8;
    shadow.camera.right = shadow.camera.top = 2.8;
    shadow.camera.near = .1;
    shadow.camera.far = 48;
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -.0003;
    shadow.radius = 2;
  }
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
      const authored: PreviewEnvironmentId = blade ? bladeStudio.environment
        : rainFloor ? "rain-night" : ssprCourtyard ? "studio-strip" : "default";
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
    { cast: boolean; receive: boolean; depth: T.Mesh["customDepthMaterial"]; cutout?: T.Material }
  >();
  // A model browser can replace many subjects in a single studio lease.
  function releaseShadow(mesh: T.Mesh) {
    const saved = originalShadows.get(mesh);
    if (!saved) return;
    mesh.castShadow = saved.cast;
    mesh.receiveShadow = saved.receive;
    mesh.customDepthMaterial = saved.depth;
    saved.cutout?.dispose();
    originalShadows.delete(mesh);
  }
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
    const placement = stagePlacement(bounds, !!framing, groundY, {
      ...options, model: scene.userData.previewModel?.model, paired: scene.userData.pairedSamples,
    });
    const { scale, floorY, sweepScale, tileSize, contact, origin } = placement;
    y = floorY;
    surface.scale.value = sweepScale;
    surface.tileSize.value = tileSize;
    surface.origin.value.set(origin.x, origin.z);
    surface.contact.value.copy(contact);
    applyStagePlacement(root, key, floor, placement);
    for (const object of items)
      object.traverse((node) => {
        const mesh = node as T.Mesh;
        if (!mesh.isMesh || mesh.userData.quinnOutline || originalShadows.has(mesh) || benchmark) return;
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
        // PlaneShadow already projects its own animated geometry onto the receiver.
        mesh.castShadow = slug !== "PlanarShadow";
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
          originalShadows.get(mesh)!.cutout = depth;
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
    shadowLight: key,
    get floorY() {
      return y;
    },
    useStandardStage(enabled: boolean) { root.visible = enabled && !selfLit; },
    attachSubject,
    detachSubject(subject: T.Object3D) {
      subject.traverse(node => {
        if (node instanceof T.Mesh) releaseShadow(node);
      });
    },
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
        const actor = scene.userData.meadowView.travelerRoot;
        rim.target.position.copy(actor.position);
        rim.target.position.y += .9;
        rim.position.copy(rim.target.position).addScaledVector(skyLight.sun.value, 8);
        rim.shadow.intensity = Math.min(.78, .86 * skyLight.daylight.value.x);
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
      renderer.domElement.removeEventListener("webglcontextlost", releaseStageTargets);
      unregisterLights?.(); lightRig?.dispose();
      pipeline.dispose();
      scene.remove(root);
      delete scene.userData.studioBackdrop;
      for (const mesh of originalShadows.keys()) releaseShadow(mesh);
      key.shadow.dispose();
      if (meadow) rim.shadow.dispose();
      surface.dispose();
      finish?.release();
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
