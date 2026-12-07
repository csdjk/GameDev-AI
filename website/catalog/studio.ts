import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createStudioPipeline } from "./studio-post";

const skyFunction = /* glsl */ `
vec3 studioSky(vec2 screen) {
  vec2 p = screen - vec2(.51, .56);
  float softbox = exp(-dot(p * vec2(1.55, 2.45), p * vec2(1.55, 2.45)));
  return mix(vec3(.016, .017, .019), vec3(.050, .052, .056), softbox);
}`;

// Analytic screen derivatives keep individual lines legible under perspective.
// Fine lines fade out before they become smaller than a pixel.
const floorCode = /* glsl */ `
uniform vec2 studioResolution;
uniform float studioUnit;
varying vec3 studioPosition;
${skyFunction}
float studioGrid(vec2 coord, float width) {
  vec2 footprint = max(fwidth(coord), vec2(.00001));
  vec2 toLine = abs(fract(coord + .5) - .5);
  vec2 line = 1. - smoothstep(footprint * max(.0, width - .50), footprint * (width + .60), toLine);
  line *= 1. - smoothstep(vec2(.12), vec2(.46), footprint);
  return max(line.x, line.y);
}`;

function makeFloor(resolution: T.Vector2) {
  const tile = { value: 0.46 };
  const material = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.79,
    metalness: 0.022,
    envMapIntensity: 0.30,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.studioUnit = tile;
    shader.uniforms.studioResolution = { value: resolution };
    shader.vertexShader =
      "varying vec3 studioPosition;\n" +
      shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nstudioPosition = (modelMatrix * vec4(transformed, 1.)).xyz;",
      );
    shader.fragmentShader =
      floorCode +
      "\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
        #include <color_fragment>
        vec2 tileUV = studioPosition.xz / studioUnit;
        float distanceFromCenter = length(studioPosition.xz) / studioUnit;
        float falloff = exp(-distanceFromCenter * distanceFromCenter * .0032);
        float checks = sin(3.14159265 * tileUV.x) * sin(3.14159265 * tileUV.y);
        float checker = smoothstep(-.09, .09, checks);
        float filtered = 1. - smoothstep(.15, .55, max(fwidth(tileUV.x), fwidth(tileUV.y)));
        float minor = studioGrid(tileUV, .43);
        float major = studioGrid(tileUV * .25, .62);
        float marks = max(minor * .52, major);
        vec3 graphite = mix(vec3(.014, .015, .017), vec3(.024, .025, .028), falloff);
        graphite += (checker - .5) * .0028 * filtered * falloff;
        // Smoked translucent grid ink over graphite; the floor itself writes depth.
        diffuseColor.rgb = mix(graphite, vec3(.10,.114,.128), marks * (.18 + .25 * falloff));
      `,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
        float horizon = smoothstep(10., 40., length(studioPosition.xz) / studioUnit);
        outgoingLight = mix(outgoingLight, studioSky(gl_FragCoord.xy / studioResolution), horizon);
        #include <opaque_fragment>
      `,
        );
  };
  const floor = new T.Mesh(new T.PlaneGeometry(320, 320), material);
  floor.name = "Graphite floor";
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  return { floor, tile };
}

function makeSky() {
  const material = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    vertexShader:
      "varying vec2 screen; void main(){screen=uv;gl_Position=vec4(position.xy,.99999,1.);}",
    fragmentShader: /* glsl */ `
      varying vec2 screen;
      ${skyFunction}
      void main(){
        gl_FragColor=vec4(studioSky(screen),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  sky.name = "Studio backdrop";
  sky.frustumCulled = false;
  sky.renderOrder = -10000;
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

export function createStudio(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  slug: string,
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
  let environment: T.WebGLRenderTarget | undefined;
  if (hdr) {
    const room = new RoomEnvironment();
    const generator = new T.PMREMGenerator(renderer);
    try {
      environment = generator.fromScene(room, 0.025, 0.1, 100, { size: 128 });
      scene.environment = environment.texture;
      scene.environmentIntensity = 0.56;
    } finally {
      room.dispose();
      generator.dispose();
    }
  }
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const benchmark = slug === "instanced-grass";
  renderer.shadowMap.enabled = !benchmark;
  renderer.shadowMap.type = T.PCFShadowMap;
  const key = new T.DirectionalLight(0xfff3e3, 2.25);
  key.position.set(-3.5, 5.8, 3.6);
  key.castShadow = !benchmark;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.00022;
  key.shadow.normalBias = 0.012;
  key.shadow.radius = 2.6;
  const fill = new T.HemisphereLight(0xe1ebff, 0x554c43, 1.25);
  const rim = new T.DirectionalLight(0xdce9ff, 1.65);
  rim.position.set(2.8, 3.1, -3.1);
  const resolution = new T.Vector2(1, 1);
  const { floor, tile } = makeFloor(resolution);
  const sky = makeSky();
  root.add(key, key.target, fill, rim, floor, sky);
  scene.add(root);
  const pipeline = createStudioPipeline(
    renderer,
    scene,
    camera,
    hdr,
    benchmark,
  );
  let y = -1;
  floor.position.y = y;
  const originalShadows = new Map<
    T.Mesh,
    { cast: boolean; receive: boolean; depth: T.Mesh["customDepthMaterial"] }
  >();
  const depthMaterials: T.Material[] = [];
  function attachSubject(objects?: T.Object3D[]) {
    const items =
      objects ??
      scene.children.filter(
        (item) => item !== root && !(item as T.Light).isLight,
      );
    scene.updateMatrixWorld(true);
    const bounds = new T.Box3();
    for (const object of items) bounds.expandByObject(object);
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
    tile.value =
      slug === "ink-slash" ? 0.65 : T.MathUtils.clamp(scale * 0.245, 0.32, 0.7);
    const coverage =
      slug === "ink-slash"
        ? 6
        : Math.max(
            1.6,
            Math.min(12, span * 0.94 + 0.7, Math.max(size.y, span) * 1.85),
          );
    const shadowCam = key.shadow.camera;
    shadowCam.left = shadowCam.bottom = -coverage;
    shadowCam.right = shadowCam.top = coverage;
    shadowCam.near = 0.1;
    shadowCam.far = 32;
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
    resize(
      width: number,
      height: number,
      pixelRatio = renderer.getPixelRatio(),
    ) {
      resolution.set(
        Math.max(1, Math.floor(width * pixelRatio)),
        Math.max(1, Math.floor(height * pixelRatio)),
      );
      resolution.copy(pipeline.resize(resolution.x, resolution.y));
    },
    render() {
      pipeline.render();
    },
    dispose() {
      pipeline.dispose();
      scene.remove(root);
      for (const [mesh, s] of originalShadows) {
        mesh.castShadow = s.cast;
        mesh.receiveShadow = s.receive;
        mesh.customDepthMaterial = s.depth;
      }
      for (const mat of depthMaterials) mat.dispose();
      key.shadow.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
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
