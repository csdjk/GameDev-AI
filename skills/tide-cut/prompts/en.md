## Effect goal
Water Breathing · Tenth Form: Constant Flux 2. A swordfighter spins into a sweep and ducks into a low return cut. Two blue and white waves curl past each other, their foaming tips edged in dark blue. The third cut lifts the crest into a water dragon. Its head arcs overhead, dives with jaws open and breaks into foam as the jaws snap shut.

## Preview setup
Look down at a charcoal checkerboard stage through a perspective camera. Use a warm key on the fighter and a cool rim on the blade. Cast the full figure’s shadow on the floor and reflect the scene as the view changes. Leave room for the horns overhead in landscape and portrait. Support drag to orbit, zoom and reset.

## Implementation
Use a redistributable pale grey humanoid rig with three bands of shading and a thin outline. Put a gently curved sword in the right hand. Plant the supporting foot and turn the hips, shoulders and wrist in sequence. Loop 126 frames at 30 frames per second for 4.2 seconds, counting from frame 0. Crouch to gather momentum, sweep on frames 38–44, cut back low on 51–58 and lift on 78–85. Return to the opening stance.

Connect successive samples of the cutting edge into a curling sheet. The inner stream turns with the blade while the outer layer rolls on in its original direction. Use dark blue strokes to separate saturated ultramarine bands from thin, bright cyan edges. Keep the clusters of white foam crisp along the ridge. Draw the trailing water into threads that fall away as droplets.

Trace a wet arc on the floor along the low return cut. As the third cut rises, lift a diagonal line of whitewater off the ground, starting just in front of the fighter and running outward. When the dragon’s head strikes the floor, send spray to both sides and ripples outward from the point of impact. Let the water subside as the fighter returns to guard.

On the third cut, turn the dragon’s head along the tangent of the crest and blend its neck into the arc of water. Shape the profile with forked horns, long whiskers, a pronounced brow and fangs. Curl white foam back from its cheeks into a mane. Lower the jaw during the dive and let the silhouette break into spray as it closes. Use a fixed seed for the spray and one clock for the fighter, waves and dragon.

## Current settings
- Show waves (water) = {{water}} [true, false]
- Wave width (width) = {{width}} [0.6, 1.31]
- Crest height (foam) = {{foam}} [0.48, 1.25]
- Spray speed (spray) = {{spray}} [0.38, 1.32]
- Trail duration (linger) = {{linger}} [0.73, 1.18]
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
At quarter speed, check that the two layers part as the blade turns back. Pause on the rising cut, orbit to the side and step through the dive. The neck should stay connected to the head and the whiskers should leave the open jaws visible. Hiding the waves should hide the dragon, spray and wet trails on the floor without moving the sword tip. Restore the waves and seek back and forth to verify that the same frame reproduces the pose and spray.

## Deliverables
Deliver a runnable Three.js, TypeScript and Vite example with source files, redistributable assets, dependencies and launch commands. Support pause, frame stepping, speed changes and replay. Release event listeners and graphics resources on exit.
