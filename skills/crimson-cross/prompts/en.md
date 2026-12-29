## Effect goal
Crimson Cross. A swordsman turns from a concealed guard, sinks into two sweeps, launches a rising cut and plunges to the ground. A white-hot crescent edged with red and gold follows the blade. Crossing cracks throw up embers and stones.

## Preview setup
Light a charcoal checker floor with a soft key, a cool rim and grounded shadows. Use a 43 degree perspective camera. Follow starts over the shoulder, pushes in low and pulls back for the jump and landing. Wide frames all four branches from above. Support orbit, wheel and pinch zoom, pause, frame stepping, replay and reset. With reduced motion, hold the second sweep and disable camera shake.

## Implementation
Use a redistributable pale nonmetallic humanoid rig with articulated shoulders, elbows, forearm twists, wrists and fingers. Fit the hilt to the palm. Measure about 1.82 units from the right palm to the tip and 0.019 for the handle radius. Turn the raised wrap edges inward. Rest the thumb over the index finger. Relax the little finger first on reversals and close all four fingers on strikes. Extend the left index and middle fingers together.

Loop in 4.2 seconds. At 0.53 s bend the lead leg and extend the rear leg low. Lead the shoulders with the hips. Strike at 0.948 s, reverse at 1.277 s, cut up at 1.997 s and land at 2.427 s. Match the recovery to the guard. Sample the grip and tip at high frequency to form a tapered ribbon attached to the live blade. Add a red halo and gold filaments around the white core. Propagate four crescent fronts, stones and cracks along diagonals from the landing point. Shed sparks along the tangent, with drag and gravity. Use a shared clock and seeded particles.

## Current settings
- Trail width (trailWidth) = {{trailWidth}} [0.5, 1.5]
- Rift reach (waveReach) = {{waveReach}} [0.6, 1.25]
- Debris height (shardHeight) = {{shardHeight}} [0.3, 1.45]
- Glow intensity (radiance) = {{radiance}} [0.35, 1.8]
- Playback rate (playRate) = {{playRate}} [0.1, 2]
- Camera (shot) = {{shot}} [follow, wide]

## Acceptance checks
In slow motion check planted feet, stable palm contact, finger clearance and the leading edge of the trail. Change the width without moving the path. Extending the rift should move the rubble out with the cracks. Switch cameras without restarting, then step backward and forward to reproduce a frame.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example with source, dependencies, startup steps and a licensed model. Support portrait and landscape, edits during pause, reset and disposal of all graphics resources.
