## Effect goal
Water Breathing · Water Surface Slash. Sweep a black blade sideways, roll the wrist and cut back in the same shot. The outer crest surges ahead while the inner current follows the blade. The water separates into spray as the hand draws back.

## Preview setup
Use a deep blue studio gradient and a satin graphite checkerboard floor. Frame both cuts with a single perspective camera slightly above the blade, leaving room for the full sweep. Light the steel, guard and crests with a warm key, cool rim and soft environment light. Project soft shadows and render a view-dependent planar reflection on the floor. Support orbit, zoom, pause, stepping and reset.

## Implementation
Build a curved steel blade, metal guard and wrapped grip. Move a narrow highlight along the edge. Loop over six seconds. Drive the first sweep at about 1.3 seconds, roll the wrist at 2.2 and strike back around 2.6. Start the recovery around 3.4. Keep the cutting edge above the surface.

Sample successive positions along the cutting edge to form a curved mesh. Let the outer layer carry its tangential momentum while the inner stream follows the new direction. Stagger the blue folds, translucent cyan rims and torn whitecaps around the corner. Stretch the thinning water into strands. Release clusters of beads with local velocity and let gravity pull them down. Place small rings where drops meet the floor. Use seeded particles and one clock for the blade and water.

## Current settings
- Wave width (width) = {{width}} [0.6, 1.31]
- Crest height (foam) = {{foam}} [0.48, 1.25]
- Spray speed (spray) = {{spray}} [0.38, 1.32]
- Trail duration (linger) = {{linger}} [0.73, 1.18]
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
Watch the turn in slow motion. The crest should roll past the edge as the hand slows. Change wave width on a paused frame and check the blade stays on its path. Step back to locate each spray cluster and orbit to check the reflection and clearance above the floor.

## Deliverables
Supply a runnable Three.js, TypeScript and Vite example with dependencies and setup instructions. Support portrait and landscape, reduced motion and disposal of graphics resources.
