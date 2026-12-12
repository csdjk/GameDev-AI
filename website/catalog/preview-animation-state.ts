import { defaultPreviewAnimation } from "./preview-model-options.ts";
import { savedPreviewQuery } from "./preview-default-state.ts";
import type { PreviewModelController } from "./preview-model.ts";

// Snapshot only when producing a share/reload URL, never on animation frames.
export function writePreviewAnimationSnapshot(query: URLSearchParams, model?: PreviewModelController) {
  query.delete("preview.phase");
  if (!model?.animated) return;
  for (const [key, label, fallback] of [
    ["preview.animation", "PreviewAnimation", defaultPreviewAnimation],
    ["preview.speed", "AnimationSpeed", 1],
  ] as const) {
    const value = model.controls.find(field => field.label === label)?.value ?? fallback;
    if (value === fallback && !savedPreviewQuery().has(key)) query.delete(key);
    else query.set(key, String(value));
  }
  query.set("preview.phase", String(model.state.phase));
}

export function restorePreviewAnimationSnapshot(
  query: URLSearchParams, model: PreviewModelController | undefined, hostTime: number,
) {
  if (!model) return;
  const time = Number.isFinite(hostTime) ? Math.max(0, hostTime) : 0;
  // Bring the host clock up to date before seeking, otherwise the next render
  // would add the entire saved t/time to the restored clip phase a second time.
  model.update(time);
  if (!model.animated) return;
  const saved = query.get("preview.phase");
  const speed = model.controls.find(field => field.label === "AnimationSpeed")?.value ?? 1;
  // Older links only carry a host clock. Evaluate their chosen clip and speed
  // at that time rather than leaving the newly selected action at frame zero.
  const phase = saved !== null && saved.trim() && Number.isFinite(Number(saved))
    ? Math.max(0, Number(saved)) : time * speed;
  model.restorePhase(phase);
}
