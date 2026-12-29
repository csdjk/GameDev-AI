import * as T from "three";

export type StageOptions = {
  slug: string;
  hdr: boolean;
  filmStudio?: boolean;
  geometryStudio?: boolean;
  poolStudio?: boolean;
  model?: string;
  paired?: boolean;
};

export const stageSurface = {
  roughness: 0.9,
  metalness: 0,
  envMapIntensity: 0.12,
};

export function createStudioCamera() {
  return new T.PerspectiveCamera(38, 1, 0.05, 180);
}

export function stageProfile(options: StageOptions) {
  const { slug } = options;
  return {
    benchmark: slug === "instanced-grass",
    orbitalField: slug === "GpuInstanceExample",
    rainFloor: slug === "urp-401f0a5809e790340a852c9f1388956e",
    ssprCourtyard: [
      "urp-a62cebadf619f404ba9cb38b4f852d03",
      "urp-d266159a58a21cd47bc749136d9ecc91",
      "urp-a0d45f0e9cb93114f8d293fca5b16c91",
    ].includes(slug),
  };
}

export function createStageLights(options: StageOptions) {
  const { hdr, filmStudio } = options;
  const { benchmark, ssprCourtyard, rainFloor } = stageProfile(options);
  const key = new T.DirectionalLight(0xfff2e5, 2.14);
  key.position.set(-2.6, 7.8, 3.0);
  key.castShadow = !benchmark;
  key.shadow.mapSize.set(512, 512);
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.012;
  key.shadow.intensity = 0.74;
  key.shadow.blurSamples = 12;
  key.shadow.radius = hdr ? 13 : 4;
  const fill = new T.HemisphereLight(
    0xf0f2ff,
    0x645d58,
    filmStudio ? 0.78 : 1.12,
  );
  const rim = new T.DirectionalLight(0xdbe6fb, 1.24);
  rim.position.set(2.3, 3.8, -3.2);
  if (options.slug === "_BlurryRefraction") {
    key.position.set(-3.6,4.3,4.9);
    key.color.set(0x79caff);
    key.intensity = 1.64;
    fill.color.set(0x788cff);
    fill.intensity = .22;
    rim.position.set(1.6,1.6,-4.3);
    rim.color.set(0xff7041);
    rim.intensity = 2.05;
  }
  if (ssprCourtyard) {
    key.position.set(-3.3, 5.3, 2.6);
    key.color.set(0xffe3c3);
    key.intensity = 2.35;
    fill.intensity = 0.62;
    rim.intensity = 1.4;
  }
  if (rainFloor) {
    // Raking evening light: the two lobes straddle the reflected camera ray.
    // Surface normals, wetness and water roughness still drive both highlights.
    key.position.set(3.9, 3.15, -1.2);
    key.color.set(0xffa355);
    key.intensity = 3.1;
    fill.color.set(0x93baff);
    fill.intensity = 0.82;
    rim.position.set(3.6, 2.38, 0.96);
    rim.color.set(0x54bbff);
    rim.intensity = 3.8;
  }
  return { key, fill, rim };
}

/** World-space support plane and local-space studio rig. Never transform the effect. */
export function stagePlacement(
  bounds: T.Box3,
  framed: boolean,
  groundY: number | undefined,
  options: StageOptions,
) {
  const { slug, model, paired, geometryStudio, poolStudio, hdr } = options;
  const { ssprCourtyard, rainFloor } = stageProfile(options);
  const size = bounds.getSize(new T.Vector3());
  const span = Math.max(size.x, size.z);
  const scale = T.MathUtils.clamp(Math.max(size.y, span * 0.65), 0.75, 4);
  const coverage =
    slug === "ink-slash"
      ? 6
      : Math.max(
          1.6,
          Math.min(12, span * 0.94 + 0.7, Math.max(size.y, span) * 1.85),
        );
  const unit = framed ? Math.max(0.05, Math.max(span, size.y) * 0.5) : 1;
  const origin = framed ? bounds.getCenter(new T.Vector3()) : new T.Vector3();
  if (framed) origin.y = bounds.min.y;
  const sweepScale = framed
    ? geometryStudio
      ? Math.max(0.75, size.y * 0.85)
      : unit * 2
    : scale;
  const tileSize =
    framed && geometryStudio
      ? sweepScale / 3.1
      : Math.max(0.001, Math.max(Math.min(size.x, size.z), size.y * 0.65) / 8);
  const offset = ssprCourtyard ? 0.14 : rainFloor ? 0.045 : 0.0005 * scale;
  let floorY: number;
  if (groundY !== undefined) floorY = groundY - offset;
  else if (framed)
    floorY =
      bounds.min.y - (poolStudio || model === "cloth" ? 0.0005 : 0.018) * unit;
  else if (slug === "ink-slash") floorY = -0.018;
  else floorY = bounds.min.y - (slug === "coyote-time" ? 0.34 : 0.018 * scale);
  const falloff = (sweepScale / Math.max(0.0001, 0.5 * span)) ** 2;
  const round =
    !paired && (model === "sphere" || model === "gem" || model === "capsule");
  const contact =
    model === "cloth"
      ? new T.Vector3(1, 0.8 * falloff, 2.6 * falloff)
      : new T.Vector3(round ? 1 : 0, 10, 85);
  const shadowExtent = framed ? unit * 2.2 : coverage;
  // The blade is only a few shadow texels wide across the two full sweeps.
  const shadowRadius = slug === "tide-cut" ? 2.35 : hdr
    ? T.MathUtils.clamp((22 * scale) / coverage, 13, 29)
    : 4;
  return {
    origin,
    unit,
    floorY,
    tileSize,
    sweepScale,
    contact,
    shadowExtent,
    shadowRadius,
    scale,
  };
}

export function applyStagePlacement(
  root: T.Group,
  key: T.DirectionalLight,
  floor: T.Mesh,
  placement: ReturnType<typeof stagePlacement>,
) {
  const { origin, unit, floorY, shadowExtent, shadowRadius } = placement;
  root.position.copy(origin);
  root.scale.setScalar(unit);
  floor.position.y = (floorY - origin.y) / unit;
  key.shadow.radius = shadowRadius;
  const camera = key.shadow.camera;
  camera.left = camera.bottom = -shadowExtent;
  camera.right = camera.top = shadowExtent;
  camera.near = 0.1 * unit;
  camera.far = 32 * unit;
  camera.updateProjectionMatrix();
  root.updateMatrixWorld(true);
}

export function reflectionSize(width: number, height: number) {
  const ratio = Math.min(0.75, 1024 / Math.max(width, height));
  return [
    Math.max(1, Math.round(width * ratio)),
    Math.max(1, Math.round(height * ratio)),
  ] as const;
}
