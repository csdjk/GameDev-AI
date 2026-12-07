import * as T from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createStudioPipeline } from "./studio-post";
import { registerStudioControls, type StudioBindings } from "./studio-panel";

// The floor and background converge on the same world-direction radiance.
// An orbit sees the same distant softboxes from a different angle.
const backdrop = /* glsl */ `
vec3 backdropLight(vec3 ray) {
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

function makeFloor(reflect: boolean, benchmark: boolean, ink: boolean) {
  const scale = { value: 2 };
  const origin = { value: new T.Vector2() };
  const checkerOpacity = { value: ink ? .13 : .16 };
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
  const reflector = reflect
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
        reflector.onBeforeRender(renderer, scene, camera, geo, mat, group);
      } finally {
        floor.visible = true;
      }
    };
  }

  floorMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.stageScale = scale;
    shader.uniforms.stageOrigin = origin;
    shader.uniforms.checkerOpacity = checkerOpacity;
    shader.uniforms.keyExposure = { value: ink ? 1.36 : 1 };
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
      "uniform float stageScale, keyExposure, checkerOpacity; uniform vec2 stageOrigin; varying vec3 stagePoint;\n" +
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
        vec2 tileUV = p * 3.1 + vec2(.28, -.21);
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
          vec3 reflected = .25 * (
            textureLod(mirrorMap, uv + blur, 2.45).rgb +
            textureLod(mirrorMap, uv - blur, 2.45).rgb +
            textureLod(mirrorMap, uv + vec2(blur.x, -blur.y), 2.45).rgb +
            textureLod(mirrorMap, uv - vec2(blur.x, -blur.y), 2.45).rgb);
          float glaze = .075 * exp(-distanceOnSweep*distanceOnSweep*.40);
          outgoingLight = mix(outgoingLight, min(reflected, vec3(1.2)), glaze);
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
    origin,
    checkerOpacity,
    dispose() {
      reflector?.dispose();
      geometry.dispose();
      floorMaterial.dispose();
    },
  };
}

function makeSky() {
  const material = new T.ShaderMaterial({
    uniforms: { inverseProjection: { value: new T.Matrix4() } },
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
  const room = new T.Scene();
  room.background = new T.Color().setRGB(0.1, 0.105, 0.115);
  const geometry = new T.PlaneGeometry(1, 1);
  const panels: T.MeshBasicMaterial[] = [];
  function panel(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    tint: number,
    power: number,
  ) {
    const material = new T.MeshBasicMaterial({
      color: new T.Color(tint).multiplyScalar(power),
    });
    panels.push(material);
    const card = new T.Mesh(geometry, material);
    card.position.set(x, y, z);
    card.lookAt(0, 0, 0);
    card.scale.set(width, height, 1);
    room.add(card);
  }
  // The long key and narrow kicker leave legible bands on polished surfaces.
  panel(-3.6, 4.8, 3.0, 3.8, 5.2, 0xfff5e9, 4.8);
  panel(3.8, 2.8, 1.7, 1.05, 4.6, 0xe3ecff, 2.9);
  panel(0.2, 3.5, -4, 4.6, 1.8, 0xecf1ff, 3.9);
  panel(1.6, -1.3, 4.8, 3.6, 1.8, 0xe3e9f4, 1.55);
  const generator = new T.PMREMGenerator(renderer);
  try {
    return generator.fromScene(room, 0.045, 0.1, 60, { size: 128 });
  } finally {
    generator.dispose();
    geometry.dispose();
    panels.forEach((material) => material.dispose());
  }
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
export function configureStudioOrbit(orbit: OrbitControls, min: number, max: number) {
  orbit.enablePan = false;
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
export function createStudio(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  slug: string,
  sharedOutput = true,
) {
  const root = new T.Group();
  root.name = "Preview studio";
  const old = {
    environment: scene.environment,
    environmentIntensity: scene.environmentIntensity,
    tone: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
    shadow: renderer.shadowMap.enabled,
    shadowType: renderer.shadowMap.type,
  };
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  const environment = hdr ? createSoftboxEnvironment(renderer) : undefined;
  if (environment) {
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.78;
  }
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const benchmark = slug === "instanced-grass";
  renderer.shadowMap.enabled = !benchmark;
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
  const fill = new T.HemisphereLight(0xf0f2ff, 0x645d58, 1.12);
  const rim = new T.DirectionalLight(0xdbe6fb, 1.24);
  rim.position.set(2.3, 3.8, -3.2);
  const coarse =
    typeof matchMedia !== "undefined" && matchMedia("(pointer:coarse)").matches;
  const surface = makeFloor(
    hdr && !benchmark && !coarse,
    benchmark,
    slug === "ink-slash",
  );
  const floor = surface.floor;
  const sky = makeSky();
  scene.userData.studioBackdrop = [floor, sky];
  root.add(key, key.target, fill, rim, floor, sky);
  scene.add(root);
  const pipeline = createStudioPipeline(
    renderer,
    scene,
    camera,
    hdr,
    benchmark,
  );
  const baseExposure = renderer.toneMappingExposure;
  const keyPower = key.intensity;
  const fillPower = fill.intensity;
  const lighting: StudioBindings = {
    key: { initial: 1, apply(value) { key.intensity = keyPower * value; } },
    fill: { initial: 1, apply(value) { fill.intensity = fillPower * value; } },
    grid: { initial: Math.round(surface.checkerOpacity.value * 100), apply(value) { surface.checkerOpacity.value = value / 100; } },
  };
  if (sharedOutput) registerStudioControls(renderer.domElement, {
    exposure: { initial: 0, apply(ev) { renderer.toneMappingExposure = baseExposure * 2 ** ev; } },
    ...pipeline.controls,
    ...lighting,
  });
  let y = -1;
  floor.position.y = y;
  const originalShadows = new Map<
    T.Mesh,
    { cast: boolean; receive: boolean; depth: T.Mesh["customDepthMaterial"] }
  >();
  const depthMaterials: T.Material[] = [];
  function attachSubject(objects?: T.Object3D[], framing?: T.Box3) {
    const items =
      objects ??
      scene.children.filter(
        (item) => item !== root && !(item as T.Light).isLight,
      );
    scene.updateMatrixWorld(true);
    const bounds = framing?.clone() ?? new T.Box3();
    if (!framing) for (const object of items) bounds.expandByObject(object);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new T.Vector3());
    const span = Math.max(size.x, size.z);
    const scale = T.MathUtils.clamp(Math.max(size.y, span * 0.65), 0.75, 4);
    y =
      slug === "ink-slash"
        ? -0.018
        : slug === "coyote-time"
          ? bounds.min.y - 0.34
          : bounds.min.y - 0.018 * scale;
    floor.position.y = y;
    surface.scale.value = scale;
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
      floor.position.y = -.018;
      y = bounds.min.y - .018 * unit;
      surface.origin.value.set(pivot.x, pivot.z);
      surface.scale.value = unit * 2;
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
    pipeline.setScale(scale);
  }
  return {
    get floorY() {
      return y;
    },
    attachSubject,
    bindVisibleControls(materials: ReadonlySet<T.Material>) {
      // Some original camera effects own the final framebuffer but still render
      // the studio floor. Only expose the controls that feed that render path.
      if (!sharedOutput && materials.has(floor.material)) registerStudioControls(renderer.domElement, lighting);
    },
    setPostEffect: pipeline.setPostEffect,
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
    render() {
      pipeline.render();
    },
    dispose() {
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
      if (environment) {
        scene.environment = old.environment;
        scene.environmentIntensity = old.environmentIntensity;
        environment.dispose();
      }
      renderer.toneMapping = old.tone;
      renderer.toneMappingExposure = old.exposure;
      renderer.shadowMap.enabled = old.shadow;
      renderer.shadowMap.type = old.shadowType;
    },
  };
}
