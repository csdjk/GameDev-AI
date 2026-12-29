import type * as Three from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Values } from "../catalog/data";
import type { PreviewModelController } from "../catalog/preview-model";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { SurfacePresetController } from "../catalog/surface-presets";
import type { EffectLayout } from "./layout";

export type WebGLContext = {
  THREE: typeof Three;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  orbit?: OrbitControls;
  renderer: Three.WebGLRenderer;
  canvas: HTMLCanvasElement;
  container: HTMLDivElement;
  cameraManagedByHost: boolean;
  requestDraw(): void;
  setPostEffect(effect?: StudioPostEffect): void;
  lang: "zh" | "en";
  localize?(en: string, zh: string): string;
  previewModel?: PreviewModelController;
};
// Typed Unity edit records and ordinary value maps share the same ownership
// boundary. Unity returns whether an edit took control of its animation.
export type EffectLifecycle<Input = Values, Result = void> = {
  set: (params: Input) => Result;
  update: (time: number, delta?: number) => void;
  dispose: () => void;
};
export type PreviewEffect = EffectLifecycle & {
  layout?: EffectLayout;
  metrics?: () => string;
  staticPreview?: boolean;
  timeline?: { duration: number; advance(time: number, dt: number): number; modelTime?(time: number): number };
  setInputEnabled?: (enabled: boolean) => void;
  orbitAnchor?: Three.Object3D;
  rotationTarget?: Three.Object3D;
  homeOffset?: Three.Vector3;
  /** Fit a fixed play field on resize and when leaving orbit inspection. */
  interactionView?(aspect: number): { target: Three.Vector3; eye: Three.Vector3; fov: number };
  /** Apply a temporary shot over the user's orbit for one render only. */
  renderShot?(camera: Three.PerspectiveCamera, target: Three.Vector3, render: (draw?: () => void) => void): void;
  groundY?: number;
  studioBounds?: Three.Box3;
  resetInteraction?: () => () => void;
  /** Paused simulations whose state depends on the user's path, not just time. */
  interactionState?: { snapshot(): string; restore(value: string): void };
  previewModel?: PreviewModelController;
  previewBounds?: () => Three.Box3;
  surfacePresets?: SurfacePresetController;
};
