---
name: fog-of-war
description: Build bounded grid-based fog of war with line-of-sight blockers, explored memory and hidden entities. Use for RTS visibility, tactical exploration, 战争迷雾 or 视野遮挡.
---

# Fog of War

1. Start the interactive preview with `npm install` and `npm run dev`, then open `examples/`. A scout patrols automatically; click or tap the ground to take over. The reset icon clears exploration and restarts the selected patrol policy.
2. Reuse the pure `src/visibility.ts` grid functions. Current visibility resets each tick; explored memory only gains cells until an explicit reset. Validate map bounds before indexing typed arrays.
3. Separate visual fog from entity visibility. Enemy meshes and their effects must be absent outside current visibility, including on remembered terrain. Blur is for display only.
4. Walls block sight using a symmetric supercover traversal, including touching corners. The 176 × 128 valley in `src/expedition.ts` has three bridge crossings. Open water blocks movement but passes sight. Trace a four-neighbour BFS path and shorten it only across walkable terrain. Keep solid obstacles and water impassable when sight occlusion is off.
5. The host passes Three.js, scene, camera, renderer, canvas, a positioned container and optional requestDraw. Call `set`, `update(seconds, deltaSeconds)`, and `dispose`. Use `interactionView(aspect)` to fit the fixed camera on entry, resize and return from orbit. Call `setInputEnabled` on mode changes and keep the host in control of its animation clock.
6. Run `npm test` (or `node scripts/test-visibility.mjs`) from this folder (Node 22.18+). The downloaded Skill includes this test script. Check radius limits, negative/out-of-map positions, wall occlusion, corner blocking, accumulated memory, reset, path connectivity and random-map sight symmetry.
7. Test the actual browser preview after changes: drag across the river, check that the scout uses a bridge and the dotted route stops at unknown ground, compare mask/terrain and memory modes, and verify that hidden hostiles never remain visible.

## Source and adaptation

The original design is [LcL-URP-Render](https://github.com/csdjk/LcL-URP-Render), revision `a325b296f98b330c8daf5f0082b0af0e575039e0`. The source repository is private; a source link requires repository access.

Read [source mapping](references/source.md) for the inspected files. This browser implementation preserves the visibility/exploration separation and hidden-entity behavior. It replaces Unity components, compute dispatch and the project-specific Stalker callbacks with a small standalone TypeScript grid and Three.js presentation. No original project assets or unrelated private code are bundled.
