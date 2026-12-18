## Effect goal
Crescent Wake — A silver orb sweeps its sword low, vaults over the target and slashes back. The camera pulls out for the crescent and pushes in as crossed cuts burst.

## Preview setup
Frame the entire subject in a dark blue studio with a perspective camera, ground reflections, contact shadows and subtle bloom. Allow orbit, wheel or pinch zoom and camera reset.

## Implementation
Generate a silver orb of radius 0.212. Run a hilt through its center with a curved gold guard. Place the tip 1.68 units from the center. Give the blade a slight curve, dark spine and blue-white bevel. Put the floor at y = −1.08 and a blue-gray capsule of radius 0.347 and height 1.954 at x = 1.04.

Move the orb along piecewise cubic Bézier curves. Interpolate blade angle in the action plane and its angle into depth separately. Draw back on the left, then sweep at 0.55 s with the orb at (−0.32, −0.05, 0.114) and angles 5°, −5°. Rebound low and cut up at 1.204 s from (−0.31, 0.08, 0.09) at 5°, −4°. Launch the capsule and vault behind it to the right, turning the blade away to avoid a second contact. Raise it and cut back at 2.19 s from (2.31, 0.222, 0.11) at 188°, −4°. Slide to a stop on the left. Burst the crossed cuts and knock the target back at 2.46 s.

Sample 54 pairs of grip and tip positions over 0.196 s, extending to 0.278 s for the finisher, scaled by trail length. Add a narrow indigo wake behind the orb and sweep a luminous edge between grip and tip. Darken the capsule on contact. Add a low arc, an upright arc and a broad crescent. Bind arc height and curvature to shape, edge width and glow color to the rim.

Key the camera to the same attack clock. Push in from the left and lower the view on the sweep. Close to 72% of the starting distance before the lift. Raise the aim and pull back while orbiting right by about 30°. Frame the right side, pull back to 97% during the crossing and track left. Push to about 83% at the burst. Limit roll to about 4° and decay impact shake within 0.2 s. Keep the manual view at zero camera motion or under reduced motion. Restore the manual camera after each draw. Match the loop endpoints.

Loop every 3.6 seconds starting at 2.295 seconds. Tap to replay and drag only to orbit. Allow pause, slow motion and seeking. Use deterministic seeds and restore the same pose on rewind.

## Current settings
- Arc height (arcHeight) = {{arcHeight}} [0.55, 1.18]
- Curvature (curve) = {{curve}} [0.4, 1.5]
- Trail length (trail) = {{trail}} [0.15, 1.6]
- Edge width (edgeWidth) = {{edgeWidth}} [0.35, 1.8]
- Glow color (tint) = {{tint}}
- Camera motion (cameraMotion) = {{cameraMotion}} [0, 1.2]
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Set camera motion to zero to check the three blade contacts. Restore it and slow down to see when the view widens between the pass and the delayed burst.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
