---
name: fog-of-war
description: Build bounded grid-based fog of war with line-of-sight blockers, explored memory and hidden entities. Use for RTS visibility, tactical exploration, 战争迷雾 or 视野遮挡.
---

# Fog of War

1. Start the interactive preview with `npm install` and `npm run dev`, then open `examples/`. A scout patrols automatically; click or tap the ground to take over. The reset icon clears exploration and restarts the selected patrol policy.
2. Reuse the pure `src/visibility.ts` grid functions. Current visibility resets each tick; explored memory only gains cells until an explicit reset. Validate map bounds before indexing typed arrays.
3. Separate visual fog from entity visibility. Enemy meshes and their effects must be absent outside current visibility, including on remembered terrain. Blur is for display only.
4. Walls block sight using a symmetric supercover traversal, including touching corners. Scout movement uses a separate four-neighbour BFS; disabling sight occlusion does not remove physical collision.
5. The host passes Three.js, scene, camera, renderer, canvas, a positioned container and optional requestDraw. Call `set`, `update(seconds, deltaSeconds)`, and `dispose`. A host that manages the camera should honor `homeOffset`, call `setInputEnabled` when changing between interaction and orbit, and retain control of its animation clock.
6. Run `npm test` (or `node scripts/test-visibility.mjs`) from this folder (Node 22.18+). The downloaded Skill includes this test script. Check radius limits, negative/out-of-map positions, wall occlusion, corner blocking, accumulated memory, reset, path connectivity and random-map sight symmetry.
7. Test the actual browser preview after changes: click a free cell beyond a wall, confirm the scout routes around it, compare mask/terrain and memory modes, and verify that hidden hostiles never remain visible.

## Source and adaptation

The original design is [LcL-URP-Render](https://github.com/csdjk/LcL-URP-Render), revision `a325b296f98b330c8daf5f0082b0af0e575039e0`. The source repository is private; a source link requires repository access.

Read [source mapping](references/source.md) for the inspected files. This browser implementation preserves the visibility/exploration separation and hidden-entity behavior. It replaces Unity components, compute dispatch and the project-specific Stalker callbacks with a small standalone TypeScript grid and Three.js presentation. No original project assets or unrelated private code are bundled.
