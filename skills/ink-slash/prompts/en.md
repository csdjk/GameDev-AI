## Effect goal
The sword leaves a ragged ink stroke with dry streaks that reveal the background. Droplets scatter from the point where the blade meets its target.

## Preview setup
Give the ground a faint ink wash on warm white paper. Use a fixed seed for distant mountains, pines and birds. Add a vermilion sun and leave the center open. Frame the figures and blade with a perspective camera, soft key and fill lights and contact shadows. Support drag to orbit, wheel or pinch to zoom, and camera reset.

## Implementation
Trace the blade path with a ribbon tapered at both ends. Use procedural noise to vary brush coverage as the stroke appears behind the blade and fades. Rotate the path around the Y axis to face the attack direction and advance by elapsed seconds. Emit droplets only on a confirmed hit. Let them fall under gravity and spread on the ground. Reuse the particles across replays.

## Current settings
Reach {{radius}} scene units, playback speed {{speed}}×, sRGB ink {{color}}, dry-brush amount {{dry}} [0,1], {{count}} droplets on impact.

## Acceptance checks
Replay a hit, a miss and a reverse-direction slash. Only confirmed hits spawn droplets. Reversing changes the stroke heading and slow motion reveals the sweep continuously.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
