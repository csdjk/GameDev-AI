## Effect goal
Water Breathing · Tenth Form: Constant Flux. A swordfighter spins into a sweeping cut, bends low to cut back and drives the blade upward. The first two blue and white wakes cross briefly at the reversal. The final cut lifts a wave overhead. Its crest forms a water dragon that dives forward with its jaws open.

## Preview setup
Look down at a charcoal checkerboard stage through a perspective camera. Use a warm key, soft fill and cool rim to separate the figure, blade and whitecaps. Cast the moving figure's full shadow onto the floor and reflect the scene in it. Leave room for the tip during both turns and for the highest crest. Support drag to orbit, wheel or pinch to zoom and camera reset.

## Implementation
Use a redistributable pale grey nonmetallic humanoid rig with articulated fingers, three bands of shading and a thin outline. Curl the right hand around the wrapped grip of a gently curved sword. Plant the supporting foot and turn the hips, shoulders and wrist in sequence. Let the free hand counterbalance each turn.

Loop a 4.2 second action at 30 frames per second, counting from frame 0. Start in a low guard and gather momentum at frame 29. Sweep across on frames 38–44 and cut back low on frames 51–58. Hold the low stance for a beat. Lift the blade from the right on frames 78–85, slowing after the tip passes overhead. The dragon is still diving at frame 90. Return to the opening stance by frame 125.

Connect successive samples along the blade into curved sheets. Keep the newest water against the edge while the outer layers roll on in the direction of the cut. Trace cobalt and cyan bands with dark blue contours and scatter broken whitecaps along the ridge. Turn the dragon's head along the tangent of the rising arc. Layer its brow, whiskers, mane and moving jaw. Release clusters of drops on ballistic paths. Use a fixed seed and one clock so the pose, wake and spray can be evaluated at any instant.

Keep the floor dry through the first two cuts. The final rising cut leaves a narrow diagonal water trail along the blade path. Send successive curved crests from the base of the spray toward the far end. Fine ripples spread to both sides. Lift the water slightly at each crest so highlights follow its slope. Drain the near end first, leaving broken glints along the edges that disappear as the fighter recovers. Preserve the studio shadows and reflections.

Give each stroke a distinct blade and water sound. Pan a crisp rush to the right at frame 40 and a lower return swipe to the left at frame 54. The strongest attack lands on the lift at frame 80. Bring in a deep dragon bellow as the head appears at frame 83. Let it swell into the breaking wave at frame 90 and decay with the spray. Keep autoplay quiet. Enable audio on intentional playback or replay, respect the mute button, and follow pause, speed and restart. Keep single-frame stepping silent.

Keep the Tenth Form above. Share the skeleton and sword, but author distinct steps, torso turns and edge paths over 126 frames per technique. Water Surface Slash releases a low sheet on frame 54. Turn a high somersault inside a descending vertical Water Wheel. Spin around the upright axis for Lateral Water Wheel. Flowing Dance weaves three bending ribbons through turns at frames 39, 60 and 80. Striking Tide crosses three banked breakers on frames 44, 63 and 86.

Blessed Rain sets a soft descending stroke against rain and tiny expanding ripples. Whirlpool winds two rising helices around the hips. Its combination carries two vortices between steps and opens into a horizontal wave. Drop Ripple Thrust projects concentric rings from the tip. Its curved variant bends toward the foreground. In Waterfall Basin a vertical strike on frame 61 sends a cascade crashing outward. Splashing Water Flow lands alternate feet at frames 29, 42, 55, 68 and 81 with spray at each contact and a finishing cut. Dead Calm settles the outer wave into a mirror, with brief deflections amid suspended drops. Time water, blade and foot sounds to each technique and stop the previous track on changes.

## Current settings
- Technique (form) = {{form}} [surface, wheel, lateral, dance, tide, rain, whirlpool, combine, thrust, curve, basin, splash, flux, calm]
- Show waves (water) = {{water}} [true, false]
- Wave width (waveWidth) = {{waveWidth}} [0.55, 1.4]
- Crest height (foamHeight) = {{foamHeight}} [0.45, 1.45]
- Dragon head size (dragonScale) = {{dragonScale}} [0.7, 1.25]
- Spray amount (spray) = {{spray}} [0.2, 1.5]
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
At quarter speed, hide the waves to inspect the planted foot and grip through both turns. Pause and bring the water back. The tip should stay in place. Step through the low return to see the first wake recede. Orbit to the side and check that the dragon keeps diving after the blade stops. Seeking back to the same frame should reproduce the pose, crest and spray.

## Deliverables
Supply a runnable Three.js, TypeScript and Vite example with source files, redistributable assets, dependencies and launch commands. Support landscape, portrait, pause, frame stepping, replay and reduced motion. Release event handlers and graphics resources on exit.
