## Effect goal
Flame Breathing · Rising Scorching Sun. The fighter starts with the right hand on the hilt and the left on the sheath. Tighten the fingers in sequence, press the guard loose with the thumb and sink onto the rear leg. Draw the sword during a low dash, leaving streaks of fire behind. Let the front knee absorb the landing. Drive the hips up and lead with the shoulder, then the elbow and wrist. Skim the ground with the tip before cutting upward. Fire follows the edge. A brief flare closes the arc into an upright ring. The sword stops high and slightly forward while red and orange tongues curl along a gold core. As the ring breaks apart, step back and turn the wrist as the left hand brings the sheath to meet the tip. Close the hands quickly, then relax the shoulder and elbow.

## Preview setup
Place a pale humanoid fighter on a dark gray floor with a curved sword in a dark sheath at the left hip. Use one continuous shot. Ease in toward the hands from the sheath side, let the fighter move first, then pull back and tilt up for the cut, coast sideways around the ring and return to the opening view. Use a fixed side view if following is off or reduced motion is requested. Frame the full body, the raised tip, the cast shadow and the entire ring. Keep the center clear so the fighter reads through it. Let warm light reach the body and floor. Support orbit, zoom and reset.

## Implementation
Use a redistributable rigged humanoid with separate material slots, stepped nonmetallic shading and fine outlines. Model a curved blade, guard and wrapped hilt, with a separate sheath that follows the curve. Keep the right palm on the grip and the left hand near the sheath opening. Guide the blade through the opening on both the draw and the return. Let the wrist turn with the forearm. Drive the cut from the feet through the hips and chest, then the shoulder, elbow and wrist. If the rig changes, adjust the grips, sheath position and tip reach for the new arm and blade lengths.

Loop 165 frames over 5.5 seconds at 30 frames per second. Unseat the guard on frames 18–20 and keep sinking. Lift the front foot on frame 28 as the hands pull apart. Dash about one body length on frames 32–35, land on the front foot and bend the knee. Lift the hips on frame 38. Swing the point from the floor on frame 41 to high guard on frame 47 in one continuous arc. Let the shoulder overshoot and settle. Flick the sword down on frame 87, spring back on frames 99–103 and line up the point with the sheath by frame 116. Seat the guard on frame 131. Relax back into the opening stance. Keep each supporting toe fixed until it lifts.

Draw the dormant layers once at startup with color and depth writes off to warm up their shaders. Leave fine lines of fire along the dash. Sample the blade by time on the return to show a short arc as the wrist turns. Scatter a few sparks at the sheath as the guard seats. Kick up sparks from each toe on push-off and landing. Stream a long flame behind the sword and let it curl down to the floor. Keep a faint afterimage of the last two frames of the blade. Record the tip position and the direction from guard to tip. Take extra samples between frames at the bottom of the sweep so the arc curves below the knees without cutting straight through the legs. Let the flame cling to the blade, peel off the tip and close into an upright ring. Fold a shorter layer back in depth to keep the curls visible from the side.

Draw the hooked outer flames and core with two sequences of cubic Bézier curves. Match their endpoints for tiling. Store the signed distances to the two contours in the red and green channels of one texture, repeat it along the arc and stagger the curls in time. Wrap a golden core in orange and red shapes, separate the layers with dark red lines and reserve white for the hottest edges. Skim the floor with a low streak of light. Peel thin gold and red streamers off the arc at different depths. Curl their heads, taper their tails and confine the flare to the edge to keep the center readable. Shed flakes along the tangent and shrink them as they rise. Evaluate pose, light and sparks from the same playhead so a backward seek restores the original frame.

## Current settings
- Show flames (flames) = {{flames}} [true, false]
- Ring width (flameWidth) = {{flameWidth}} [0.5, 1.5]
- Flame curl (curl) = {{curl}} [0, 1.6]
- Flame trail length (trails) = {{trails}} [0, 1.5]
- Sparks (embers) = {{embers}} [0, 1.6]
- Burst brightness (flare) = {{flare}} [0, 1.5]
- Follow camera (shot) = {{shot}} [true, false]
- Playback rate (playRate) = {{playRate}} [0.1, 2]

## Acceptance checks
At quarter speed, turn off Show flames. Step through the left thumb nudging the guard, the right hand drawing the sword and the wrist turning into the cut. On the return, check that the tip meets the sheath opening before the blade slides in smoothly. Turn the flames back on and check that the arc follows the tip. Pause at 2.1 seconds. Vary Ring width and Flame curl while keeping the fighter visible through the center. Seek back to the same frame and check the spark positions. The full ring must fit in landscape and portrait.

## Deliverables
Provide a runnable Three.js, TypeScript and Vite example with source code, redistributable models, credits, dependencies and launch instructions. Include bilingual controls, pause, replay, frame stepping and speed adjustment. Respect reduced motion and dispose of owned objects and GPU resources on exit.
