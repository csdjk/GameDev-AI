import type { Edit, View } from "./viewer";
import { editGroup, editKey, savedPreviewQuery } from "../catalog/preview-default-state.ts";
import { writePreviewAnimationSnapshot } from "../catalog/preview-animation-state.ts";

const perPreview = ["camera", "angle", "edit", "material", "contextMaterial", "output", "preview.phase", "preview.interaction", "compareAt"] as const;

export function clearPreviewSettings(query: URLSearchParams) {
  for (const key of perPreview) query.delete(key);
}

function groupKey(group: string) {
  if (group === "弹簧动力学") return "Spring dynamics";
  if (group === "明暗层次") return "Tonal range";
  if (group === "播放") return "Playback";
  if (group === "草海") return "Meadow";
  return editGroup(group);
}

// Preserve links made before the spring controls had language-independent keys.
const springKeys = new Map([
  ["重力 (m/s²)", "Gravity (m/s²)"],
  ["弹性刚度", "Spring stiffness"],
  ["侧风加速度 (m/s²)", "Crosswind (m/s²)"],
  ["空气阻力倍率", "Drag multiplier"],
  ["抗弯刚度", "Bending stiffness"],
]);

function localizedKey(group: string, key: string) {
  if (group === "Spring dynamics") return springKeys.get(key) ?? key;
  return editKey(group, key);
}

function fieldKey(group: string, field: Edit, index: number) {
  if (["Spring dynamics", "Water appearance", "Energy layers", "Motion"].includes(groupKey(group))) return localizedKey(groupKey(group), field.label);
  if (["Meadow","Playback","Tonal range"].includes(groupKey(group))) return String(index);
  if (groupKey(group) === "Draw submission") return "instancing";
  if ((groupKey(group) === "Camera effect" || group === "Mobile Bloom") && !field.label.startsWith("_")) return String(index);
  return field.label.split(" · ")[0];
}

export function previewLink(view: View, query: URLSearchParams) {
  const edits = new Set<Edit>();
  const fields = new Map<string, Map<string, Edit>>();
  for (const [group, values] of view.parameters) {
    fields.set(groupKey(group), new Map(values.map((field, i) => [fieldKey(group, field, i), field])));
  }
  const baseline = new Map<Edit, number>();
  const savedFields = new Set<Edit>();
  function applyEdits(source: URLSearchParams, saved: boolean) {
  for (const raw of source.getAll("edit")) {
    let entry: unknown;
    try { entry = JSON.parse(raw); } catch { continue; }
    if (!Array.isArray(entry) || entry.length !== 3) continue;
    const [group, key, value] = entry;
    if (typeof group !== "string" || typeof key !== "string") continue;
    // Before consolidation both Bloom shaders stored their sliders under
    // "Camera effect". Resolve old mobile shares against the mobile pass.
    const id = groupKey(group) === "Camera effect" && fields.has("Mobile Bloom") &&
      source.get("studio.surfacePreset") === "mobile" ? "Mobile Bloom" : groupKey(group);
    const field = fields.get(id)?.get(localizedKey(id, key));
    if (!field || typeof value !== "number" || !Number.isFinite(value)) continue;
    let next = Math.max(field.min, Math.min(field.max, value));
    if (field.integer) next = Math.round(next);
    field.set(next);
    view.manualEdit(field);
    if (saved) savedFields.add(field);
    else if (!savedFields.has(field) || next !== baseline.get(field)) edits.add(field);
    else edits.delete(field);
  }
  }
  applyEdits(savedPreviewQuery(), true);
  for (const values of view.parameters.values()) for (const field of values) baseline.set(field, field.value);
  applyEdits(query, false);
  if ((edits.size || savedFields.size) && view.playable && !query.has("t")) view.pause(false);
  view.restoreCamera(query.get("camera"));
  view.modelRotation?.restore(query.get("angle"));
  const interaction = query.get("preview.interaction");
  if (query.has("t") && interaction) view.interactionState?.restore(interaction);
  return {
    defaults: baseline,
    isSaved(field: Edit) { return savedFields.has(field); },
    has(field: Edit) { return edits.has(field); },
    edited(field: Edit, active = true) { if (active) edits.add(field); else edits.delete(field); },
    write(url: URL) {
      clearPreviewSettings(url.searchParams);
      url.searchParams.set("camera", view.cameraState());
      const angle = view.modelRotation?.snapshot();
      if (angle) url.searchParams.set("angle", angle);
      const time = view.pausedTime();
      const contact = time !== null && view.interactionState?.snapshot();
      if (contact) url.searchParams.set("preview.interaction", contact);
      if (view.playable && time !== null) url.searchParams.set("t", String(time));
      else url.searchParams.delete("t");
      writePreviewAnimationSnapshot(url.searchParams, view.previewModel);
      view.writeComparison?.(url.searchParams);
      // A paused pose can span more than one value (leaf and angle). Save
      // both together, leaving uninterrupted autoplay free of overrides.
      const pose = [view.pausedPose, view.pageSpread].filter((field):field is Edit=>!!field);
      const keepPose = time !== null || pose.some(field=>edits.has(field) || savedFields.has(field));
      const bloom = fields.has("Mobile Bloom") ? view.surfacePresets : undefined;
      for (const [group, values] of fields) {
        if (bloom && (group === "Camera effect" || group === "Mobile Bloom")
          && group !== groupKey(bloom.current.group!)) continue;
        for (const [key, field] of values) {
          if (edits.has(field) || savedFields.has(field) || (keepPose && pose.includes(field))) {
            url.searchParams.append("edit", JSON.stringify([group, key, field.value]));
          }
        }
      }
      const output = document.getElementById("render-output") as HTMLSelectElement | null;
      if (output && (output.selectedIndex > 0 || savedPreviewQuery().has("output"))) url.searchParams.set("output", output.value);
      return url;
    },
  };
}

export function restoreChoice(select: HTMLSelectElement, requested: string | null) {
  if (!requested) return;
  const match = [...select.options].find(option => groupKey(option.value) === requested);
  if (match) select.value = match.value;
}
