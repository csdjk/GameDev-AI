import type { UnityAnimator, UnitySkin } from "./animation";
import type { UnityBaked, UnityReflection, UnityLighting } from "./baked";
import type { UnityParticleStream } from "./particles";
/** Unity component descriptors retain source left-handed coordinates and original property names. */
export interface UnityValue {
  name: string;
  value: number;
}
export interface UnityVector {
  name: string;
  value: number[];
}
export interface UnityTextureSlot {
  name: string;
  id: string;
  source: string;
  normal: boolean;
  sRGB: boolean;
  scale: number[];
  offset: number[];
}
export interface UnityMaterial {
  id: string;
  name: string;
  source: string;
  shader: string;
  shaderGuid: string;
  shaderPath: string;
  queue: number;
  keywords: string[];
  floats: UnityValue[];
  colors: UnityVector[];
  vectors: UnityVector[];
  textures: UnityTextureSlot[];
}
export interface UnityTexture {
  id: string;
  name: string;
  source: string;
  file: string;
  original: boolean;
  normal: boolean;
  sRGB: boolean;
  shape: string;
  wrapU: string;
  wrapV: string;
  filter: string;
  aniso: number;
  width: number;
  height: number;
}
export interface UnityCamera {
  target?: string;
  depthTextureMode?: string;
  hdr?: boolean;
  msaa?: boolean;
  projectionMatrix?: number[];
  worldToCameraMatrix?: number[];
  enabled: boolean;
  orthographic: boolean;
  size: number;
  fov: number;
  near: number;
  far: number;
  depth: number;
  clear: string;
  background: number[];
  mask: number;
  rect: number[];
}
export interface UnityLight {
  enabled: boolean;
  type: string;
  color: number[];
  intensity: number;
  range: number;
  spot: number;
  inner: number;
  shadows: string;
  mask: number;
}
export interface UnityBehaviour {
  runInEditMode?: boolean;
  type: string;
  source: string;
  enabled: boolean;
  properties: { name: string; value: unknown }[];
}
export interface UnityTerrain {
  size: number[];
  heightmapResolution: number;
  control: string[];
  layers: ({
    source: string;
    diffuse: string;
    normal: string;
    size: number[];
    offset: number[];
  } | null)[];
}
export interface UnityNode {
  skin?: UnitySkin | null;
  animation?: UnityAnimator | null;
  baked?: UnityBaked | null;
  reflectionProbe?: UnityReflection | null;
  particles?: UnityParticleStream | null;
  parent: number;
  name: string;
  path: string;
  active: boolean;
  layer: number;
  tag: string;
  position: number[];
  rotation: number[];
  scale: number[];
  components: string[];
  behaviours: UnityBehaviour[];
  mesh: string;
  meshSource: string;
  pose: string;
  skeleton: number | null;
  bones: number[] | null;
  enabled: boolean;
  materials: string[];
  castShadow: boolean;
  receiveShadow: boolean;
  terrain: UnityTerrain | null;
  rect?: {
    anchorMin: number[];
    anchorMax: number[];
    pivot: number[];
    anchoredPosition: number[];
    sizeDelta: number[];
    offsetMin: number[];
    offsetMax: number[];
    rect: number[];
  } | null;
  image?: {
    type: string;
    enabled: boolean;
    spriteTexture: string;
    spriteSource: string;
    uv: number[];
    color: number[];
    preserveAspect: boolean;
    pixelsPerUnit: number;
    spriteSize: number[];
    border: number[];
    fill: number;
  } | null;
  canvas?: {
    mode: string;
    enabled: boolean;
    worldCamera: number;
    sortingOrder: number;
    planeDistance: number;
    scaleFactor: number;
    scaler: {
      mode: string;
      referenceResolution: number[];
      match: number;
      screenMatchMode: string;
    } | null;
  } | null;
  camera: UnityCamera | null;
  light: UnityLight | null;
  sprite: {
    texture: string;
    color: number[];
    order: number;
    layer: number;
    drawMode: string;
  } | null;
}
export interface UnitySceneManifest {
  version: 1;
  id: string;
  name: string;
  source: string;
  colorSpace: string;
  camera: number;
  environment: {
    skyTexture?: string;
    ambientProbe?: number[];
    ambientMode: string;
    ambient: number[];
    sky: number[];
    equator: number[];
    ground: number[];
    ambientIntensity: number;
    fog: boolean;
    fogMode: string;
    fogColor: number[];
    fogStart: number;
    fogEnd: number;
    fogDensity: number;
    skybox: string;
    reflection: string;
    reflectionIntensity: number;
    sun: number;
  };
  lighting?: UnityLighting;
  meshAssets?: { id: string; source: string }[];
  nodes: UnityNode[];
  materials: UnityMaterial[];
  textures: UnityTexture[];
  dependencies: string[];
  scripts: string[];
  reference: {
    file: string;
    mode: "authored" | "framed" | "unavailable";
    cameraPath: string;
    warnings: string[];
  };
  issues: string[];
  withheld?: { id: string; source: string; reason: string }[];
}
