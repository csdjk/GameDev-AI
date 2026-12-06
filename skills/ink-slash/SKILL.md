---
name: ink-slash
description: Add or customize a directional ink brush slash in a Three.js game. Use for 水墨挥斩, dry-brush arcs, vermilion streaks, impact splashes, and character animation timing.
---

# Ink Slash

Inspect the host's Three.js version, render loop, world scale, up axis, animation events and hit detection. Use the host renderer. Copy the two TypeScript modules in `src/` together into its effects directory. They require Three.js and a browser canvas. See [integration](references/integration.md) and the [minimal example](examples/main.ts).

1. Create one effect per concurrent stroke under a stable Y-up parent. Reuse it for successive attacks. Trigger at the planted foot position with a horizontal forward direction in parent space.
2. Align the animation contact frame with `contact`. Call `impact` once on a confirmed hit, passing the point in slash-local space. Keep misses clean.
3. Advance with elapsed seconds, applying playback speed once. Dispose on scene teardown.
4. Choose a preset and tune reach, ink and dry streaks against the actual camera. Preserve the taper at both ends. For a different brush silhouette edit the seeded bristle distribution in `brush.ts`.
5. Verify a hit, a miss, reversed direction, rapid retrigger and teardown. Inspect peak overlapping effects and frame times on the target device. Report tested versions and gaps.

For a standalone preview serve this directory with Vite and open `/examples/`. Tap to replay.
