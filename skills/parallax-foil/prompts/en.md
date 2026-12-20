## Effect goal
Build an interactive foil card. Tilt the print to shift the background, figure, blade and shards against a fixed border. Iridescence and gold highlights follow the view angle. At rest only the rim light and sparse stars move.

## Preview setup
Frame a portrait 2:3 print on a dark background using perspective. Start at −17° yaw and 4° pitch. Limit drag to ±29° yaw and ±20° pitch. Support double-click to face forward, side views, composite and isolated plates, and transparent image export.

## Implementation
Use original or licensed artwork in aligned layers. Separate the red orb and architecture, orange-haired figure with a horned mask, foreground blade, crystal shards and metallic frame with lettering. Paint hidden areas behind the cutouts. Offset the layers in depth while preserving front registration. Subdivide the cloth and shards. Drive foil color from the view direction, normal and fine grating. Animate gold along the contours by arc length and blur a separate emission buffer for selective bloom. Preserve shadows, lettering and mask detail.

## Current settings
- Parallax depth (depth) = {{depth}}% [0, 130]
- Holofoil (foil) = {{foil}}% [0, 160]
- Glitter (sparkle) = {{sparkle}}% [0, 150]
- Gold rim (outline) = {{outline}}% [0, 180]
- Bloom (bloom) = {{bloom}}% [0, 180]
- Light speed (speed) = {{speed}}% [25, 200]

## Acceptance checks
Tilt to both sides. Check blade reflections, shard displacement and clean edges. Zero depth removes relative shifts. Turning off glitter leaves rim lighting intact. Pause lighting and drag the card. Undo and reset must restore the matching controls and appearance.

## Deliverables
Provide a working preview, layers, shaders, controls, mouse and touch input, and usage instructions.
