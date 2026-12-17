import type { Box3 } from "three";

/** World space. Replace the descriptor when a parameter changes its envelope. */
export type EffectLayout =
  | {
      kind: "grounded" | "floating" | "surface";
      motion: Box3;
      framing?: Box3;
      clearance?: number;
      /** An authored contact plane keeps the studio fitted to the visible mesh.
       * Motion (e.g. fur or emitted particles) remains the camera clip envelope. */
      supportY?: number;
    }
  | { kind: "fullscreen" | "independent" };

// Explicit world bounds win. Older lessons keep their authored camera/ground
// and the studio's visible-subject fit until a measured sweep is available.
export function presentationKind(
  key: string,
  flags: { layout?: EffectLayout; fullscreen?: boolean; independent?: boolean; surface?: boolean },
): EffectLayout["kind"] {
  if (flags.layout) return flags.layout.kind;
  if (flags.fullscreen) return "fullscreen";
  if (flags.independent || ["ink-slash", "grass", "tree", "instanced-grass"].includes(key))
    return "independent";
  if (flags.surface || ["fog-of-war", "ripple", "wet", "decal", "rain", "planar"].includes(key))
    return "surface";
  if (["vfx-portal", "mesh-particles", "sdf-particle-collision", "fire", "lightning",
    "crack", "cloudshell", "volume", "rainbow-black-hole"].includes(key))
    return "floating";
  return "grounded";
}

export function resolveLayout(layout: EffectLayout) {
  if (!("motion" in layout)) return { standard: false } as const;
  const { motion, framing = motion, clearance = 0 } = layout;
  for (const box of [motion, framing]) {
    if (
      box.isEmpty() ||
      ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)
    )
      throw new RangeError("Invalid effect bounds");
  }
  if (!Number.isFinite(clearance) || clearance < 0)
    throw new RangeError("Invalid floor clearance");
  if (layout.supportY !== undefined && (!Number.isFinite(layout.supportY) || layout.clearance !== undefined))
    throw new RangeError("Specify either a finite support plane or a clearance");
  return {
    standard: true,
    studioBounds: layout.supportY === undefined ? motion : undefined,
    motion,
    framing,
    // An omitted floating gap inherits the studio's scale-relative sweep.
    groundY: layout.supportY ?? (layout.kind === "floating" && layout.clearance === undefined
      ? undefined : motion.min.y - clearance),
  } as const;
}
