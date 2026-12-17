import { WebGLRenderer, type WebGLRendererParameters } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { enableRendererCache, releaseRendererCache } from "./resources.ts";

export type Route = "A" | "B" | "C";
export type Device =
  | { route: "A"; renderer: WebGLRenderer }
  | { route: "B" | "C"; renderer: WebGPURenderer };

// The caller supplies only routes tested for its effect and output contract.
export function selectRoute(
  verified: readonly Route[],
  mobile: boolean,
  gpu: boolean,
): Route {
  if (mobile) return "A";
  if (gpu && verified.includes("C")) return "C";
  return verified.includes("B") ? "B" : "A";
}
export function createBaseline(parameters: WebGLRendererParameters) {
  return new WebGLRenderer(parameters);
}
export async function openDevice(
  route: Route,
  timed: boolean,
): Promise<Device> {
  const canvas = document.createElement("canvas");
  const options = { canvas, antialias: false, alpha: false };
  if (route === "A") {
    const renderer = createBaseline(options);
    enableRendererCache(renderer);
    return { route, renderer };
  }
  if (route === "C" && !navigator.gpu) throw Error("WebGPU unavailable");
  const { WebGPURenderer } = await import("three/webgpu");
  const renderer = new WebGPURenderer({
    ...options,
    forceWebGL: route === "B",
    trackTimestamp: timed,
  });
  try {
    await renderer.init();
    const backend = renderer.backend;
    if (
      !(route === "C"
        ? "isWebGPUBackend" in backend
        : "isWebGLBackend" in backend)
    )
      throw Error("Three.js backend mismatch (" + route + ")");
    enableRendererCache(renderer);
    return { route, renderer };
  } catch (error) {
    await renderer.dispose();
    throw error;
  }
}
export async function closeDevice(device: Device) {
  device.renderer.domElement.remove();
  releaseRendererCache(device.renderer);
  await device.renderer.dispose();
  if (device.route === "A") device.renderer.forceContextLoss();
  else if (device.route === "B")
    (device.renderer.getContext() as WebGL2RenderingContext)
      .getExtension("WEBGL_lose_context")
      ?.loseContext();
}
