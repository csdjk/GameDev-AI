---
name: ink-slash
description: Integrate or customize a Three.js ink slash, single brush arc or three-hit combo with dry brush ribbons, hit stops, splashes, and optional HDR bloom. Use for 水墨挥斩、三连击、玄墨、月白、幻彩 and related character effects.
---

# Ink Slash

Inspect the game's Three.js version, world scale, up axis, animation markers, hit detection and output pipeline. Copy `src/` and both `assets/wash-*.webp` maps together, preserving the relative paths. Await `fx.ready` before the first frame. Use the host renderer and clock. See [timing and coordinates](references/integration.md) and the [standalone example](examples/main.ts).

1. Create one effect per independently active actor under a stable Y-up parent. Convert positions and horizontal directions into that parent's coordinates. Scale the parent uniformly for a different world scale.
2. Choose a single strike or the full Chinese straight-sword sequence. The attacker circles the blade overhead, steps into a horizontal sweep, cuts upward, then raises one knee before lunging into a straight thrust. Sample `travel` on the motion clock and keep the trail parent stationary. Align movement and sound to the exported beats. Supply contact points in stroke space and use nulls for misses.
3. Apply a style with `preset`, then tune reach, width, dry patches and splatter count. Keep a connected pool of pigment with a few broken paper gaps. Inspect both sides of the arc against the game's background.
4. Update in seconds or seek to an absolute time. Use the shared motion clock for hit holds. Dispose on teardown.
5. If the game already handles HDR and bloom, render the effect in that linear scene. For a standalone preview use the optional pipeline in `render.ts`.
6. Verify hits, misses, reversal, interrupted playback and scrubbing. In the duel, check that only a successful final thrust triggers the brief paper-white flash. Keep both silhouettes readable and skip the flash for reduced motion. Profile overlapping strokes and resource release on the target device.

Serve the skill directory with Vite and open `/examples/` to compare all three styles.
