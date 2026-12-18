## Effect goal
Tidal Lance — The caster launches a jet of water. A red capsule rocks back and slides as spray splits around its curved surface.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Frame the caster and capsule from a slightly elevated angle on the caster’s side. Leave room for the capsule to slide back. Use a pale nonmetallic humanoid with a matte finish. Build a segmented rig procedurally or use a redistributable rigged figure. Body proportions, clothing and fingers may differ. Plant the caster’s ankles with two-bone inverse kinematics. Sink into a lunge, draw the hands in, then turn and thrust from 0.44 s. Add a brief recoil through the shoulders and elbow. Anchor the jet between the wrist and the middle knuckle and cast a pressure-dependent cyan bounce light on the suit. Hiding the caster must preserve the animated origin.

At 0.515 s stretch the sphere into one continuous stream. Sweep cross sections along a curved axis. Advect noise, bubbles and two pressure pulses downstream. Calculate reflection and refraction using the view ray and perturbed normals. Use a water index of 1.33 to offset the inner flow pattern for apparent depth. Keep the center translucent and brighten the grazing edges. Swirl the internal caustics and bubbles while keeping a continuous outer surface.

Place a red capsule on the right with radius 0.345 and a straight section 1.13 units long. Rotate around the lower sphere center to maintain floor contact. Fit the leading edge of the stream to the tilt and curvature of the near wall. At 0.8 s compress the jet on contact and flash a brief pressure ring. Tip the capsule back by about 33 degrees before it starts sliding. Let it rock forward and take a second hit at 1.6 s. At 2.06 s cut the jet at the palm. Let the tail travel forward and the capsule spring back as pressure drops.

Roll water and foam back from the contact point, split the spray around the sides and darken the wet surface with narrow highlights. Preserve each drop’s position at emission. Use the same velocity and gravity to compute its flight, landing time and ripple center. Add a small wake and beads at the sliding base. Allow the caster and capsule to be hidden independently. Hiding the capsule keeps the jet and airborne spray but removes the wake.

Use a 3.2 second loop starting at 1.12 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Show caster (caster) = {{caster}}
- Show target capsule (receiver) = {{receiver}}
- Jet radius (jet) = {{jet}} [0.09, 0.36]
- Internal swirl turns (twists) = {{twists}} [0.5, 5]
- Spray range (spray) = {{spray}} [0.2, 1.4]
- Reservoir radius (poolSize) = {{poolSize}} [0.25, 0.65]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Keep the caster’s feet planted. A single coherent stream follows the palm. More swirl turns change internal flow and bubble density without dividing the jet. Spray starts on impact. Ripples align with the landing points. Hiding the caster leaves the stream in place at the same time. Recoil begins only at contact. The base stays on the floor. Existing ripples stay planted as the jet tracks the curved surface.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
