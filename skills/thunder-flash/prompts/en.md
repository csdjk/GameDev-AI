## Effect goal
Thunder Breathing · First Form: Thunderclap and Flash. Sink into a low stance, loosen the sword guard and cross the stage from right to left in one draw. The front foot brakes under the body. A fine gold incision hangs above blue-white arcs that skip along the ground. As the dust settles the tip finds the scabbard and a final click closes the action.

## Preview setup
Stage a pale, jointed swordsman with a steel blade and a dark lacquered scabbard on a subdued checked floor. Use a slightly elevated side view with perspective, grounded shadows and reflections. Hold on the swordsman during the charge. Cut on the push-off flash to a fixed wide view for the entire dash. Ease toward the landing once and settle by frame 86. Keep the swordsman and target together and the floor grid still from the blade lift until the top half comes to rest. Allow orbit, zoom, reset and a fixed wide view.

## Implementation
Use a nonmetallic rigged character with stepped shading and a fine outline. Plant the leading toe, lift the rear heel and fold the torso forward. Counter-pull the sheath with the left hand as the right hand draws. Fit the curved blade through the sheath mouth, then solve both wrists and elbows from the grips. Let the motion play independently.

Run 4.8 seconds at 30 frames per second starting at frame zero. Crouch by frame 16 and exhale. Release the guard at frame 35 and push off at frame 58. Lower the hips and shoulders so the tip meets the middle of the white target at frame 60. Hold the pose for about a frame while sparks and arcs keep moving. Accelerate past it at frame 62. Kick up dust on landing, roll the wrist, guide the tip back in, click the guard shut at frame 112 and rise.

Use a plain white, untextured cel-shaded capsule with a fine outline. Center it on the line of travel, about four stage units from both takeoff and landing. Fit a least-squares plane through the initial contact using subframe samples of the actual cutting edge inside the target. Use it for the mark, light streak and both sealed faces. Keep the capsule planted as the fighter passes, leaving a cut rising to the left through the middle and dividing the volume nearly equally. Separate only at the click of the guard. Project gravity onto the cut to slide the upper half down to the right. Once unsupported, it tips around its center of mass and lands rim first, settling on the flat face. The base stays put. Synchronize the split, friction and both landing sounds.

Emit sparks at contact and discharge arcs to the floor. Center a brief white flash on the contact point. Use depth to preserve dark silhouettes and streak the background along the dash. Hiding the target removes its sparks, flash and split sounds. Hiding the effects keeps the physical separation and fall. Reduced motion disables camera travel, flash and blur.

Build the sweep from dense samples of the heel and tip. Take brief gold echoes from the moving skeleton. Taper broken speed streaks behind the fighter and keep the silhouette clear. Send blue-white branches down angular spatial paths attached to their trunks. Stretch sparks with their velocity and let grit fall on ballistic paths. Time the footfall, breath, charge, draw, thunder and latch to the motion. Start autoplay silently, enable sound on deliberate playback and respect manual mute.

Default to Original (original) with a wide gold wake and blue arcs discharging outward. In Advanced (refined), draw the arcs into the guard and dim them briefly before push-off. Keep the blade silhouette readable on contact. Spread a white-gold slash out from the incision in both directions with torn, angular edges. As the fighter passes the target, trail five bolts with yellow-white cores and golden edges back toward the takeoff foot. Make the central bolt thickest. Fan shorter, forked bolts above and below it as the dash lengthens, keeping the cut clear. Delay the main blue bolt, let its fine branches die back in sequence and carry ground current through the rising dust in the direction of travel. Use depth to confine refraction to the wake in the background and disable it for reduced motion. Keep pose, camera and audio in sync when switching styles.

Use the single draw as the base. For Sixfold and Eightfold connect six elevated rebounds or eight crossing dashes and cut only on the last pass. Godspeed coils low in the far lane before accelerating diagonally. Rice Spirit fans five blade strokes out in one breath. In Thunder Swarm circle the target with inward strokes, seen from above. Distant Thunder charges at range before an airborne diagonal cut. Heat Lightning brings the blade overhead and leaves branching crimson fissures. Rumble and Flash spreads violet and blue blades outward from a horizontal cut. In Flaming Thunder God a horned, whiskered lightning dragon with a scaled spine dives with the fighter, shedding its blue tail. Keep contact and latch timing common, and preserve the rig, playhead and camera controls on changes. Art style applies to the single draw.

In Lightning beam (beam), briefly lower the light before push-off and silhouette the blade and target at contact. Gather the golden wake into one white-hot streak with a pointed leading edge and uneven slivers. Leave a hairline that follows the actual cut on the shell and extends nearly horizontally on either side. Blue current skips along the ground as a delayed dust plume rolls to the right behind the braking heel. Keep the same motion and contact height.

All ten techniques default to Coiled draw (loaded) and can switch back to Original (classic). Load the front knee, brace the rear toes and counter-rotate the hips and shoulders. Raise the scabbard tail and look toward the target. Hold briefly, then pull the sheath back as the sword comes out. Reload at each rebound. Forms two through six draw around the outside before the first stroke. Tuck the front knee and extend the feet in the aerial dive. Keep the weight transfer visible with effects off and retain the impact, latch and split timing.

## Current settings
- Technique (form) = {{form}} [first, six, eight, godspeed, rice, swarm, distant, heat, burst, dragon]
- Draw stance (stance) = {{stance}} [classic, loaded]
- Art style (style) = {{style}} [original, refined, beam]
- Training target (target) = {{target}} [true, false]
- Show effects (lightning) = {{lightning}} [true, false]
- Flash and motion blur (impact) = {{impact}} [0, 1.5]
- Bolt width (boltWidth) = {{boltWidth}} [0.45, 1.5]
- Arc branching (branches) = {{branches}} [0, 1.6]
- Spark count (sparks) = {{sparks}} [0, 1.6]
- Dust spread (dust) = {{dust}} [0, 1.45]
- Follow camera (shot) = {{shot}} [true, false]
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
At quarter speed, turn off Follow camera and Show effects. Step through the push, flight, planted stop and return of the blade. Restore effects. The thin gold cut breaks behind the stopped fighter while ground arcs and dust linger. Jumping back to the same instant must restore the same pose and discharge. Scrubbing, pausing and muting must not retrigger audio.

## Deliverables
Provide a runnable Three.js, TypeScript and Vite example with bilingual controls, redistributable assets, complete source, dependencies and launch instructions. Support portrait and landscape, replay, pause, frame stepping, speed changes and reduced motion. Release owned scene objects, GPU resources and audio nodes on exit.
