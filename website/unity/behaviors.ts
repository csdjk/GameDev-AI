import settings from "./behaviors/settings.json";
import { installRaytracing } from "./behaviors/raytracing";
import { installCommand } from "./behaviors/multipass";
import { installSourceRuntime } from "./behaviors/source-runtime";
import { installNativeRay } from "./behaviors/native-ray";
import { installMeshCommand } from "./behaviors/commands";
import { installShadow } from "./behaviors/shadow";
import { installSnow } from "./behaviors/snow";
import { installWaterContact } from "./behaviors/water-contact";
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
  editMode = false,
): UnityBehavior | null {
  const source = ctx.sourcePath
    .replace(/\\/g, "/")
    .replace(/^.*?(Assets\/)/, "$1");
  const sceneEntries = saved[source.replace(/^Assets\/Scenes\//, "")] || [];
  const entries = editMode ? sceneEntries.filter(entry => ctx.manifest?.nodes.some(node =>
    node.name === entry.node && node.behaviours.some(b => b.enabled && b.source === entry.script))) : sceneEntries;
  if (editMode && !entries.length) return null;
  if (!editMode && /^Assets\/Scenes\/Water\/Water_InteractionParticle2?\//.test(source))
    return installWaterContact(ctx);
  if (!editMode && source === "Assets/Scenes/Mask/SphereMask/SphereMask.unity")
    return installSphereMask(ctx);
  const tutorial = source.match(
    /^Assets\/Scenes\/RayTracing\/Tutorial\/part([123])\/(?:part\1\.unity|RayTracingShaderPart\1\.compute)$/,
  );
  if (tutorial) {
    const part = Number(tutorial[1]);
    const config =
      saved["RayTracing/Tutorial/part" + part + "/part" + part + ".unity"][0];
    if (!editMode || entries.includes(config)) return installRaytracing(ctx, part, config);
  }
  const compute = installCompute(ctx, source);
  if (compute) return compute;
  const sdf = installSDFFromScene(ctx, entries);
  if (sdf) return sdf;
  for (const entry of entries) {
    if (!entry.enabled) continue;
    const script = entry.script.slice(entry.script.lastIndexOf("/") + 1, -3);
    const adapter =
      // Both snow simulations bind their transient render textures in Start, after
      // the editor exporter opens the scene and immediately calls Camera.Render.
      (!editMode && installSnow(ctx, script, entry)) ||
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
