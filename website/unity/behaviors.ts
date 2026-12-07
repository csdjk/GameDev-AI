import settings from "./behaviors/settings.json";
import { installRaytracing } from "./behaviors/raytracing";
import { installCommand } from "./behaviors/multipass";
import { installSourceRuntime } from "./behaviors/source-runtime";
import { installNativeRay } from "./behaviors/native-ray";
import { installMeshCommand } from "./behaviors/commands";
import { installShadow } from "./behaviors/shadow";
import { installSnow } from "./behaviors/snow";
import { installSDFFromScene } from "./behaviors/sdf";
import { installSphereMask } from "./behaviors/sphere-mask";
import { installCompute } from "./behaviors/compute";
import { installGraphics, installInstances } from "./behaviors/procedural";
import { installScreen } from "./behaviors/screen";
import type {
  SerializedBehavior,
  UnityBehavior,
  UnityBehaviorContext,
} from "./behaviors/types";
export type { UnityBehavior, UnityBehaviorContext } from "./behaviors/types";

const saved = settings as Record<string, SerializedBehavior[]>;

export function installUnityBehavior(
  ctx: UnityBehaviorContext,
): UnityBehavior | null {
  const source = ctx.sourcePath
    .replace(/\\/g, "/")
    .replace(/^.*?(Assets\/)/, "$1");
  if (source === "Assets/Scenes/Mask/SphereMask/SphereMask.unity")
    return installSphereMask(ctx);
  const tutorial = source.match(
    /^Assets\/Scenes\/RayTracing\/Tutorial\/part([123])\/(?:part\1\.unity|RayTracingShaderPart\1\.compute)$/,
  );
  if (tutorial) {
    const part = Number(tutorial[1]);
    const config =
      saved["RayTracing/Tutorial/part" + part + "/part" + part + ".unity"][0];
    return installRaytracing(ctx, part, config);
  }
  const compute = installCompute(ctx, source);
  if (compute) return compute;
  const entries = saved[source.replace(/^Assets\/Scenes\//, "")] || [];
  const sdf = installSDFFromScene(ctx, entries);
  if (sdf) return sdf;
  for (const entry of entries) {
    if (!entry.enabled) continue;
    const script = entry.script.slice(entry.script.lastIndexOf("/") + 1, -3);
    const adapter =
      installSnow(ctx, script, entry) ||
      (script === "ShadowMap" ? installShadow(ctx, entry) : null) ||
      installMeshCommand(ctx, script, entry, entries) ||
      installNativeRay(ctx, script, entry, entries) ||
      installSourceRuntime(ctx, script, entry) ||
      installCommand(ctx, script, entry, entries) ||
      installScreen(ctx, script, entry) ||
      installInstances(ctx, script, entry) ||
      installGraphics(ctx, script, entry);
    if (adapter) return adapter;
  }
  return null;
}
