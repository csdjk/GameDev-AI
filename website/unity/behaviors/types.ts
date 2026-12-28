import type * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { UnitySceneManifest } from "../../unity-assets/types";
import type { Edit } from "../material-inputs";

export function slider(en: string, zh: string, value: number, min: number, max: number, step: number,
  apply: (v:number)=>void): Edit {
  return {label:document.documentElement.lang.startsWith("zh") ? zh : en, value,min,max,step,
    set(v) {this.value = v; apply(v);},
  };
}

export interface UnityBehaviorContext {
  id: string;
  sourcePath: string;
  galleryPreview?: boolean;
  onCameraCapture?(color: THREE.Texture, depth: THREE.DepthTexture | null, displayEncoded: boolean): void;
  invalidateHistory?(): void;
  requestDraw?(): void;
  scene: THREE.Scene;
  camera: THREE.Camera;
  orbit?: OrbitControls;
  renderer: THREE.WebGLRenderer;
  manifest?: UnitySceneManifest;
  textures?: Map<string, THREE.Texture>;
  materials?: Map<string, THREE.Material>;
  geometries?: Map<string, THREE.BufferGeometry>;
  nodes?: THREE.Object3D[];
  element: HTMLElement;
  imageView: THREE.Vector3; // Screen-space center offset in UV units, followed by zoom.
}

export interface UnityBehavior {
  studioShadow?: { type: THREE.ShadowMapType; position: THREE.Vector3 };
  mountWalker?(orbit: OrbitControls, light: THREE.DirectionalLight): Promise<THREE.Vector3>;
  implemented: string[];
  controls?: Edit[];
  controlsLabel?: { zh: string; en: string };
  playbackField?: Edit;
  resumePlayback?(): void;
  reset?(): void;
  timeDependent?: boolean;
  interactionHint?: { en: string; zh: string };
  flatOutput?(): boolean;
  outputs?: string[];
  setOutput?(name: string | null): void;
  setPaused?(value: boolean): void;
  update?(time: number, dt: number): void;
  prepareRender?(time: number, dirty: boolean, paused: boolean): void;
  render?(): void;
  drawOriginal?(): void;
  resize?(width: number, height: number): void;
  dispose(): void;
}

export interface SerializedBehavior {
  script: string;
  node: string;
  enabled: boolean;
  values: Record<string, unknown>;
}

export function numberValue(
  source: SerializedBehavior,
  name: string,
  fallback: number,
) {
  const value = source.values[name];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function vectorValue(source: SerializedBehavior, name: string) {
  return (source.values[name] || {}) as Record<string, number>;
}
