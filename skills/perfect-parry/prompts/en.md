## Effect goal
Flash Cleave — A low lunge drives a golden cleave into a red capsule. The blade hangs for a beat, then a crescent of light sweeps past as sparks skip across the floor.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Frame a single swordsman on the left and a passive red capsule on the right, about 1.97 and 1.84 units tall. Use a redistributable rigged humanoid or build one from jointed primitives. Shade the figure in cool nonmetallic grey. Model a wrapped grip, forked guard and a tapered double-edged blade with a gold ridge. Measure 1.58 units from palm to tip. Fix the grip center and edge orientation in the right hand’s local frame. Taper the grip to a diameter of about 0.03 units inside the fist. Angle it across the palm from the little finger toward the guard beside the index finger. Curl each finger joint around it, with the thumb opposing the first two fingers. Distribute wrist rotation along the forearm. Drive the whole sword from the fist. Keep the feet, raised sword and target in view from a slight three-quarter angle.

Spend the first 0.21 seconds sinking onto the rear leg and coiling the hips and shoulders. Fold the sword arm high behind the right shoulder and reach forward with the free hand. Drive off the rear toes, lifting the heel. Lead with the hips, follow with the chest and shoulder, then unfold the elbow and finally the wrist. Plant the front foot at 0.385 seconds. Accelerate into a diagonal cut, reaching peak tip speed at 0.42 seconds. Place the left surface of the capsule and a white-gold star at that tip position. Light a slanted cut and freeze the pose, cut, trail and particles for the hit stop.

Time the follow-through from the end of hit stop. Let the front knee and elbow absorb the blow for 0.06 seconds while the shoulder drives forward and the blade rebounds slightly. Sweep low and out by 0.16 seconds, throwing the free arm back for balance. Between 0.6 and 0.95 seconds, fold the elbow and draw the hilt outside the knee toward the right hip as the lead foot steps back. Raise the tip slightly past guard, settling by 1.34 seconds. Give hips, shoulders, elbows and wrists separate cubic curves. Preserve the incoming speed at contact. Tip the capsule away from the sword, lift its base, bounce once on landing and slide it back upright.

Sample palm and tip at 120 Hz during the swing. Connect successive samples with a tapered crescent, pinning its leading edge to the live blade. Add a white-hot edge, streaky noise eroding the gold interior and flakes shed along the tangent. Send a narrow streak and a fan of sparks downrange with a few blue embers thrown back. Expand broken oblique rings from contact. Solve ground contact from gravity and launch velocity for each spark, flash the landing point and let it bounce once.

Use a 1.95 second loop starting at 0.69 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Fan angle (spread) = {{spread}} [0.25, 1.55]
- Spark range (reach) = {{reach}} [0.45, 1.3]
- Hit stop (s) (pauseTime) = {{pauseTime}} [0, 0.16]
- Ring radius (ringSize) = {{ringSize}} [0.35, 1.35]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
In slow motion, the foot plants before the tip touches the capsule. The cut and recoil must not start early. Extend hit stop to freeze both actors and delay rings and sparks. Check fan angle, spark range and ring radius independently. Orbit to check that the fingers enclose the grip, the hilt stays fixed in the fist, the trail follows the blade and the first and last poses match.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
