import * as T from "three";
import {
  MeshStandardNodeMaterial,
  PMREMGenerator,
  RenderPipeline,
  type WebGPURenderer,
} from "three/webgpu";
import {
  cameraPosition,
  uniform,
  toneMapping,
  cross,
  dot,
  dFdx,
  dFdy,
  float,
  fwidth,
  length,
  max,
  mix,
  output,
  pass,
  positionWorld,
  positionLocal,
  reflector,
  rtt,
  materialColor,
  materialRoughness,
  uv,
  screenUV,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { Node, TextureNode } from "three/webgpu";
import { createStudioFloorSettings } from "../../skills/ink-slash/src/studio-floor";
import {
  acquireGraphiteFinish,
  finishOffset,
  finishTiles,
  createStageLights,
  stagePlacement,
  applyStagePlacement,
  stageSurface,
  reflectionSize,
} from "./stage";
import { retainRendererResource } from "./resources";
import { visibleSubjectBounds } from "../catalog/subject-framing";
import { defaultBloomIntensity } from "../catalog/bloom";
import {
  registerStudioControls,
  clearStudioCanvas,
} from "../catalog/studio-panel";

function nodeSettings() {
  const floor = createStudioFloorSettings().uniforms;
  return {
    grid: uniform(floor.checkerOpacity.value),
    brightness: uniform(floor.stageBrightness.value),
    environment: uniform(1),
    key: uniform(1),
    fill: uniform(1),
    bloom: uniform(defaultBloomIntensity),
    exposure: uniform(1.02),
    ao: uniform(0.78),
    contrast: uniform(1),
    saturation: uniform(1),
    ranges: uniform(new T.Vector3()),
  };
}

export function createNodePbr() {
  const material = new MeshStandardNodeMaterial();
  pbrFinish(material);
  return material;
}

export function pbrFinish(mat: MeshStandardNodeMaterial) {
  const latitude = uv().y;
  const offset = latitude.sub(0.5);
  const row = offset.mul(6).add(1.5).clamp(0, 2.999).floor();
  const joint = offset
    .abs()
    .sub(1 / 12)
    .abs();
  const groove = smoothstep(
    0.002,
    fwidth(latitude).add(0.004),
    joint,
  ).oneMinus();
  mat.colorNode = materialColor.rgb.mul(groove.mul(0.79).oneMinus());
  mat.roughnessNode = materialRoughness
    .add(row.oneMinus().mul(0.31))
    .clamp(0.025, 1);
}

const ray = positionWorld.sub(cameraPosition).normalize();
function graphiteWall(rayDirection = ray) {
  const ray = rayDirection;
  const yaw = ray.xz.div(length(ray.xz).max(0.001));
  const altitude = ray.y.add(0.055).div(0.29);
  const wash = vec3(0.01, 0.014, 0.024)
    .add(
      vec3(0.054, 0.03, 0.022).mul(
        dot(yaw, vec2(-0.935, -0.355)).max(0).pow(4),
      ),
    )
    .add(
      vec3(0.013, 0.032, 0.068).mul(dot(yaw, vec2(0.18, -0.984)).max(0).pow(5)),
    );
  return vec3(0.0038, 0.0058, 0.011).add(
    wash.mul(altitude.mul(altitude).negate().exp()),
  );
}

// Mirror the studio scrims in the native PMREM bake. Each backend generates
// its own map. No readback or texture transfer from the WebGL baseline.
function softboxes(renderer: WebGPURenderer) {
  const ray = positionLocal.normalize();
  function scrim(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    feather: number,
  ) {
    const axis = vec3(x, y, z).normalize();
    const right = cross(vec3(0, 1, 0), axis).normalize(),
      up = cross(axis, right);
    const facing = dot(ray, axis);
    const st = vec2(dot(ray, right), dot(ray, up)).div(facing.max(0.01));
    const edge = st.abs().sub(vec2(w, h)),
      d = max(edge.x, edge.y);
    const aa = fwidth(d).min(0.04).mul(0.6).add(feather);
    const falloff = smoothstep(aa.add(w).negate(), aa.add(w), st.x);
    const fade = smoothstep(h * 0.2, aa.add(h), st.y.abs()).oneMinus();
    return smoothstep(aa.negate(), aa, d)
      .oneMinus()
      .mul(falloff.mul(0.9).add(0.1))
      .mul(fade.mul(0.65).add(0.35))
      .mul(step(0.01, facing));
  }
  const sky = new T.Scene(),
    horizon = ray.y.add(0.24);
  sky.backgroundNode = mix(
    vec3(0.022, 0.026, 0.045),
    vec3(0.17, 0.21, 0.32),
    smoothstep(-0.22, 0.9, ray.y),
  )
    .add(
      vec3(0.32, 0.27, 0.21)
        .mul(horizon.mul(horizon).mul(-26).exp())
        .mul(ray.x.mul(0.46).add(0.54)),
    )
    .add(vec3(6.4, 5.9, 5.4).mul(scrim(-0.79, 0.65, 0.55, 0.69, 0.86, 0.095)))
    .add(vec3(3.1, 4.4, 6.9).mul(scrim(0.95, 0.18, -0.04, 0.28, 1.24, 0.052)))
    .add(vec3(5.6, 6.8, 8.4).mul(scrim(0.79, 0.23, 0.38, 0.026, 0.97, 0.014)))
    .add(vec3(7, 7.5, 9).mul(scrim(-0.16, 0.58, -1, 1.52, 0.19, 0.04)))
    .add(vec3(5.7, 3.5, 2.1).mul(scrim(-0.72, 0.09, -0.76, 0.105, 0.96, 0.024)))
    .add(vec3(0.51, 0.65, 0.94).mul(scrim(-0.44, -0.54, 1, 1.1, 0.32, 0.2)));
  const pmrem = new PMREMGenerator(renderer);
  try {
    return pmrem.fromScene(sky, 0, 0.1, 100, { size: 128 });
  } finally {
    sky.backgroundNode.dispose();
    pmrem.dispose();
  }
}

// Match the studio's Dual Kawase kernels and default radius on native RTTs.
function studioGlow(source: TextureNode, w: number, h: number) {
  function downsample(map: TextureNode, dx: number, dy: number, bright: boolean) {
    function tap(x: number, y: number) {
      const c = map.sample(screenUV.add(vec2(x, y))).rgb.max(0);
      if (!bright) return c;
      const peak = max(c.r, max(c.g, c.b));
      const soft = peak.sub(0.475).clamp(0, 0.95);
      const excess = peak.sub(0.95).max(soft.mul(soft).div(1.9));
      return c.mul(excess.min(8).div(peak.max(0.00001)));
    }
    return tap(0, 0).mul(4)
      .add(tap(dx, dy))
      .add(tap(-dx, -dy))
      .add(tap(dx, -dy))
      .add(tap(-dx, dy))
      .mul(0.125);
  }
  const targets: ReturnType<typeof rtt>[] = [];
  function store(rgb: Node<"vec3">, width: number, height: number) {
    const level = rtt(vec4(rgb, 1), width, height, {
      type: T.HalfFloatType,
      depthBuffer: false,
    });
    targets.push(level);
    return level;
  }
  let map = source;
  for (let i = 0; i < 4; i++) {
    const offset = i === 0 ? 0.5 : 1;
    const down = downsample(map, offset / w, offset / h, i === 0);
    w = Math.ceil(w / 2);
    h = Math.ceil(h / 2);
    map = store(down, w, h);
  }
  for (let i = targets.length - 2; i >= 0; i--) {
    const fine = targets[i], coarse = map;
    const tap = (x: number, y: number) =>
      coarse.sample(screenUV.add(vec2(0.5 * x / w, 0.5 * y / h))).rgb;
    const axes = tap(2, 0).add(tap(-2, 0)).add(tap(0, 2)).add(tap(0, -2));
    const corners = tap(1, 1).add(tap(-1, 1)).add(tap(1, -1)).add(tap(-1, -1));
    const halo = axes.add(corners.mul(2)).div(12);
    w = fine.width!;
    h = fine.height!;
    map = store(mix(fine.sample(screenUV).rgb, halo, 0.56), w, h);
  }
  return {
    texture: map,
    dispose() {
      for (const target of targets) target.dispose();
    },
  };
}

// Reconstruct in view space from the same camera depth, using the top-left
// convention of screenUV. Keep the sample pattern and radius in world units.
function occlusion(
  depth: TextureNode,
  camera: T.PerspectiveCamera,
  scale: number,
  strength: ReturnType<typeof nodeSettings>["ao"],
) {
  const r = T.MathUtils.clamp(scale * 0.15, 0.16, 0.48);
  const tan = Math.tan(T.MathUtils.degToRad(camera.fov) * 0.5);
  const frustum = vec2(tan * camera.aspect, tan);
  function point(uv: Node<"vec2">) {
    const z = depth.sample(uv).x;
    const distance = float(camera.near * camera.far).div(
      z.mul(camera.near - camera.far).add(camera.far),
    );
    return vec3(
      uv.mul(2).sub(1).mul(vec2(1, -1)).mul(frustum).mul(distance),
      distance.negate(),
    );
  }
  const center = point(screenUV);
  const normal = cross(dFdx(center), dFdy(center));
  const square = dot(normal, normal);
  const n = normal.div(square.max(1e-12).sqrt());
  const face = dot(n, center).greaterThan(0).select(n.negate(), n);
  const radius = vec2(0.5 * r)
    .div(frustum.mul(center.z.negate().max(0.01)))
    .min(0.09);
  let sum: Node<"float"> = float(0);
  for (let i = 0; i < 8; i++) {
    const angle = ((i + 0.35) * Math.PI) / 4,
      extent = 0.42 + 0.48 * (i % 2);
    const uv = screenUV
      .add(
        vec2(Math.cos(angle) * extent, -Math.sin(angle) * extent).mul(radius),
      )
      .clamp(0.001, 0.999);
    const delta = point(uv).sub(center);
    const d = length(delta);
    sum = sum.add(
      dot(delta, face)
        .div(d.max(0.0001))
        .sub(0.135)
        .max(0)
        .mul(smoothstep(0.03 * r, r, d).oneMinus()),
    );
  }
  return square
    .lessThan(1e-12)
    .or(center.z.lessThan(-35))
    .select(float(1), sum.mul(strength.div(8)).oneMinus());
}

export function nodeStage(
  renderer: WebGPURenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  placement: ReturnType<typeof stagePlacement>,
  w: number,
  h: number,
  settings = nodeSettings(),
) {
  const env = retainRendererResource(renderer, "studio-node-softboxes", () =>
    softboxes(renderer),
  );
  scene.environment = env.resource.texture;
  scene.environmentIntensity = 0.78 * settings.environment.value;
  const fade = settings.brightness.min(1);
  const wallTint = mix(vec3(0.61, 0.76, 1.2), vec3(1), fade).mul(
    settings.brightness.sqrt(),
  );
  const sky = graphiteWall(positionLocal.normalize()).mul(wallTint);
  renderer.setClearColor(0, 0);
  scene.backgroundNode = sky;
  scene.onBeforeRender = (_renderer, _scene, view) => {
    scene.backgroundNode = view === camera ? sky : null;
  };
  scene.onAfterRender = () => {
    scene.backgroundNode = sky;
  };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  renderer.toneMapping = T.NoToneMapping;
  renderer.toneMappingExposure = 1.02;
  const { key, fill, rim } = createStageLights({ slug: "stage", hdr: true });
  // Three's reflector renders a second camera. Both cameras see the same
  // casters and light-space projection, including an animated subject.
  key.shadow.autoUpdate = false;
  const keyPower = key.intensity,
    fillPower = fill.intensity;
  const root = new T.Group();
  const mat = new MeshStandardNodeMaterial(stageSurface);
  const floor = new T.Mesh(new T.PlaneGeometry(320, 320), mat);
  floor.receiveShadow = true;
  floor.rotation.x = -Math.PI / 2;
  const mirror = reflector({
    resolutionScale: reflectionSize(w, h)[0] / w,
    generateMipmaps: true,
    bounces: false,
    samples: 0,
  });
  floor.add(mirror.target);
  // A hemisphere uses a world direction. A translated root can place it at
  // (0,0,0), so keep the direction independent of the local floor origin.
  root.add(key, key.target, rim, floor);
  // Match WebGLRenderer's CPU normalization of a zero-length light vector:
  // both hemispheres contribute equally when the direction is undefined.
  const direction = fill.position
    .clone()
    .multiplyScalar(placement.unit)
    .add(placement.origin);
  if (direction.lengthSq() === 0) {
    fill.color.lerp(fill.groundColor, 0.5);
    fill.groundColor.copy(fill.color);
  } else fill.position.copy(direction);
  scene.add(root, fill);
  applyStagePlacement(root, key, floor, placement);
  const xy = positionWorld.xz.sub(vec2(placement.origin.x, placement.origin.z));
  const p = xy.div(placement.sweepScale),
    pool = p.add(vec2(0.23, 0.08));
  const s = vec2(
    dot(pool, vec2(0.853, 0.522)),
    dot(pool, vec2(-0.522, 0.853)),
  ).mul(vec2(0.77, 1.32));
  const b = p.sub(vec2(1.35, -1.4)).mul(vec2(0.59, 0.7));
  const graphite = vec3(0.005, 0.007, 0.012)
    .add(vec3(0.036, 0.038, 0.044).mul(dot(s, s).negate().exp()))
    .add(vec3(0.009, 0.02, 0.042).mul(dot(b, b).negate().exp()));
  const q = xy.div(placement.tileSize).add(vec2(0.28, -0.21)),
    width = fwidth(q).max(0.001);
  const parity = q
    .sub(width.mul(0.5))
    .mod(2)
    .sub(1)
    .abs()
    .sub(q.add(width.mul(0.5)).mod(2).sub(1).abs())
    .div(width)
    .clamp(-1, 1);
  const distance = length(p),
    viewY = ray.y.abs();
  const visible = smoothstep(1, 3.2, distance)
    .oneMinus()
    .mul(smoothstep(0.025, 0.24, viewY));
  const finishMap = acquireGraphiteFinish(renderer);
  const finish = texture(finishMap.resource, q.div(finishTiles).add(finishOffset)).rg;
  const tileWeight = settings.grid.mul(visible);
  const finishWeight = tileWeight.mul(float(1.2).sub(settings.grid.mul(0.4)));
  mat.colorNode = graphite
    .mul(parity.x.mul(parity.y).mul(0.38).mul(tileWeight).add(1))
    .mul(finish.r.sub(0.5).mul(finishWeight).add(1));
  mat.roughnessNode = materialRoughness.sub(finish.g.mul(finishWeight).mul(0.34));
  const glaze = viewY
    .oneMinus()
    .pow(3)
    .mul(0.16)
    .add(mix(0.19, 0.135, settings.brightness.min(1)))
    .mul(dot(p, p).mul(-0.95).exp())
    .mul(finish.g.sub(0.5).mul(finishWeight).add(1));
  const [mw, mh] = reflectionSize(w, h);
  const blur = smoothstep(0.04, 1.4, distance).mul(mh * 0.0027)
    .mul(finish.g.oneMinus().mul(finishWeight).add(1));
  const lod = blur.add(1).log2();
  function reflection(x: number, y: number) {
    return mirror
      .sample(screenUV.flipX().add(vec2(x / mw, y / mh).mul(blur)))
      .level(lod);
  }
  const reflected = reflection(0.85, 0.4)
    .add(reflection(-0.85, -0.4))
    .add(reflection(-0.4, 0.85))
    .add(reflection(0.4, -0.85))
    .mul(0.25);
  const peak = max(reflected.r, max(reflected.g, reflected.b));
  const { x: strength, y: wide, z: tight } = placement.contact;
  const radius2 = dot(p, p);
  const contact = radius2
    .mul(-wide)
    .exp()
    .mul(0.49)
    .add(radius2.mul(-tight).exp().mul(0.48))
    .mul(strength);
  const tint = mix(vec3(0.59, 0.74, 1.15), vec3(1), settings.brightness.min(1));
  const lit = output.rgb
    .mul(tint)
    .mul(settings.brightness)
    .mul(contact.oneMinus())
    .mul(glaze.mul(reflected.a.clamp()).oneMinus())
    .add(reflected.rgb.mul(glaze.div(peak.mul(0.26).add(1))));
  mat.outputNode = vec4(
    mix(
      lit,
      graphiteWall().mul(wallTint),
      smoothstep(mix(0.55, 1.2, fade), mix(3.5, 4.8, fade), distance),
    ),
    1,
  );
  const beauty = pass(scene, camera, { samples: 4 });
  const source = beauty.getTextureNode();
  const glow = studioGlow(source, w, h);
  const vignette = smoothstep(
    0.13,
    0.72,
    length(screenUV.sub(0.5).mul(vec2(1.08, 0.94))),
  )
    .mul(0.105)
    .oneMinus();
  const ao = occlusion(
    beauty.getTextureNode("depth"),
    camera,
    placement.scale,
    settings.ao,
  );
  const hdr = source.rgb
    .mul(ao)
    .add(glow.texture.rgb.mul(settings.bloom))
    .mul(vignette);
  const mapped = toneMapping(
    T.ACESFilmicToneMapping,
    settings.exposure,
    vec4(hdr, 1),
  ).rgb;
  const luma = vec3(0.2126, 0.7152, 0.0722);
  const level = dot(mapped, luma);
  const dark = smoothstep(0, 0.22, level).oneMinus(),
    light = smoothstep(0.18, 0.85, level);
  const weights = vec3(dark, dark.oneMinus().sub(light), light);
  const graded = mapped.mul(dot(weights, settings.ranges).mul(1.5).exp2());
  const y = dot(graded, luma);
  const color = mix(vec3(y), graded, settings.saturation)
    .max(0)
    .mul(y.max(0.00001).div(0.18).pow(settings.contrast.sub(1)));
  const pipeline = new RenderPipeline(renderer, vec4(color, 1));
  return {
    owns(object: T.Object3D) {
      return object === root || object === fill;
    },
    render() {
      key.shadow.needsUpdate = true;
      key.intensity = keyPower * settings.key.value;
      fill.intensity = fillPower * settings.fill.value;
      scene.environmentIntensity = 0.78 * settings.environment.value;
      pipeline.render();
    },
    dispose() {
      pipeline.dispose();
      glow.dispose();
      beauty.dispose();
      mirror.dispose();
      // WebGPU registers its VSM targets on the light's dispose event.
      key.dispose();
      fill.dispose();
      rim.dispose();
      sky.dispose();
      floor.geometry.dispose();
      mat.dispose();
      finishMap.release();
      env.release();
      root.removeFromParent();
      fill.removeFromParent();
      scene.backgroundNode = null;
      scene.environment = null;
      scene.onBeforeRender = T.Scene.prototype.onBeforeRender;
      scene.onAfterRender = T.Scene.prototype.onAfterRender;
    },
  };
}

// The host attaches the actual subject after model and preset restoration.
// Build size-dependent passes only once the final drawing buffer is known.
export function createNodeStudio(
  renderer: WebGPURenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  slug: string,
  rotateEnvironment: boolean,
) {
  const settings = nodeSettings();
  const originalRotation = scene.environmentRotation.clone();
  const binding = (node: typeof settings.key, scale = 1) => ({
    initial: node.value / scale,
    apply(value: number) {
      node.value = value * scale;
    },
  });
  registerStudioControls(renderer.domElement, {
    grid: binding(settings.grid, 0.01),
    stageBrightness: binding(settings.brightness),
    environmentIntensity: binding(settings.environment),
    // Rotate the sampled radiance, not the camera or the shared PMREM.
    environmentRotation: rotateEnvironment ? {
      initial: 0,
      apply(degrees) {
        scene.environmentRotation.set(0, T.MathUtils.degToRad(degrees), 0);
      },
    } : undefined,
    key: binding(settings.key),
    fill: binding(settings.fill),
    bloom: binding(settings.bloom),
    ao: binding(settings.ao),
    saturation: binding(settings.saturation),
    contrast: binding(settings.contrast),
    exposure: {
      initial: 0,
      apply(ev) {
        settings.exposure.value = 1.02 * 2 ** ev;
      },
    },
  });
  let placement: ReturnType<typeof stagePlacement> | undefined;
  let stage: ReturnType<typeof nodeStage> | undefined;
  let width = 0,
    height = 0;
  function invalidate() {
    stage?.dispose();
    stage = undefined;
  }
  return {
    get floorY() {
      return placement?.floorY ?? -1;
    },
    tonalRanges: settings.ranges.value,
    attachSubject(objects?: T.Object3D[], framing?: T.Box3, groundY?: number) {
      const items =
        objects ?? scene.children.filter((item) => !stage?.owns(item));
      scene.updateMatrixWorld(true);
      const bounds = framing ?? visibleSubjectBounds(items);
      if (bounds.isEmpty()) return;
      const next = stagePlacement(bounds, !!framing, groundY, {
        slug,
        hdr: true,
        model: scene.userData.previewModel?.model,
      });
      // A material preset only swaps the visible swatch. Its bounds and the
      // camera projection stay unchanged, so keep the render targets and lights.
      if (
        !placement ||
        !placement.origin.equals(next.origin) ||
        !placement.contact.equals(next.contact) ||
        placement.unit !== next.unit ||
        placement.floorY !== next.floorY ||
        placement.tileSize !== next.tileSize ||
        placement.sweepScale !== next.sweepScale ||
        placement.scale !== next.scale ||
        placement.shadowExtent !== next.shadowExtent ||
        placement.shadowRadius !== next.shadowRadius
      ) {
        invalidate();
        placement = next;
      }
      for (const item of items)
        item.traverse((node) => {
          if (!(node instanceof T.Mesh)) return;
          const mat = Array.isArray(node.material)
            ? node.material[0]
            : node.material;
          if (!mat || mat.transparent) return;
          node.castShadow = true;
          node.receiveShadow = !!mat.isMeshStandardMaterial;
        });
    },
    resize(w: number, h: number, dpr: number) {
      const x = Math.max(1, Math.floor(w * dpr)),
        y = Math.max(1, Math.floor(h * dpr));
      if (x === width && y === height) return;
      width = x;
      height = y;
      invalidate();
    },
    // Single-frame spatial sampling. There is no temporal history to invalidate.
    resetHistory() {},
    hasTemporalEffects: () => false,
    needsSamples: () => false,
    render() {
      if (!placement || !width || !height)
        throw Error("Missing studio placement or drawing buffer");
      stage ??= nodeStage(
        renderer,
        scene,
        camera,
        placement,
        width,
        height,
        settings,
      );
      stage.render();
    },
    dispose() {
      invalidate();
      if (rotateEnvironment) scene.environmentRotation.copy(originalRotation);
      clearStudioCanvas(renderer.domElement);
    },
  };
}
