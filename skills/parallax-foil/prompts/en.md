## Effect goal
Build an interactive foil card. Tilt the print to shift the background, figure, blade and shards against a fixed border. Iridescence and gold highlights follow the view angle. When the card stops, its front keeps a moving rim light and sparse twinkles. The back shows glints flowing along gold seams and a gentle pulse in the eyes.

## Preview setup
Stand a 2:3 print with an 8° backward lean above a fading checker floor in a blue-grey studio. Start at −17° yaw and 4° pitch relative to its face. Orbit continuously through 360° with a mouse or single finger. Drag vertically to adjust elevation. Zoom with the wheel or pinch. Double-click to face forward. Provide left, front, back and right views with 55° turns to either side. Keep reflections and shadows aligned.

Use a 2 × 3 × 0.024 box with polished brass edges. Project the five relief layers onto the front along the eye ray before projecting the solid in the studio. Use the tangent of the angle from the face normal up to 24°, then continue along the tangent line at that point. Ease the incoming sky into the rim, extend the blade texture along its edge and flatten the bases of the shards at grazing angles. Supersample the face up to twice its displayed dimensions. Restore a little local contrast when downsampling, excluding transparent edges. Export the front and current view as transparent images without the studio, shadow or reflection.

## Implementation
Use original or licensed artwork in aligned layers. Separate the red orb and architecture, orange-haired figure with a horned mask, foreground blade, crystal shards and metallic frame with lettering. Paint hidden areas behind the cutouts. Offset the layers in depth while preserving front registration. Subdivide the cloth and shards. Drive foil color from the view direction, normal and fine grating. Animate gold along the contours by arc length and blur a separate emission buffer for selective bloom. Preserve shadows, lettering and mask detail.

Give the reverse a black lacquer ground with faint embossed lines and a fine gold edge. Draw an ivory mask with long swept horns, black vertical markings, narrow amber eyes, a pointed jaw and finely hatched teeth. Paint a dry vermilion slash rising diagonally from lower left to upper right behind the mask. Extend its bristles across the hidden region. Shift only the slash using the viewing direction in back-face coordinates. Sweep narrow spectral highlights over the moving pigment. Send gold pulses along the arc length of the horn edges and fine cracks on a three-second cycle. Gently modulate the eye slits with a small amber halo. Use the same depth, foil, glitter, rim, bloom and speed controls for both sides.

## Current settings
- Parallax depth (depth) = {{depth}}% [0, 130]
- Holofoil (foil) = {{foil}}% [0, 160]
- Glitter (sparkle) = {{sparkle}}% [0, 150]
- Gold rim (outline) = {{outline}}% [0, 180]
- Bloom (bloom) = {{bloom}}% [0, 180]
- Light speed (speed) = {{speed}}% [25, 200]

## Acceptance checks
Orbit one full turn through the front, metallic edge and distinct reverse, returning to the front. On the reverse the slash shifts behind both horns while the mask and border remain fixed. The glints stay on the seams and the eyes glow softly. On the front, from 30° to 80° the orb, mask and blade should continue to shift against each other. The border and lettering stay fixed and no gaps open at the edges. Zero depth removes relative shifts. Turning off glitter leaves rim lighting intact. Pause lighting and drag the card. Undo and reset must restore the matching controls and appearance.

## Deliverables
Provide a working preview, layers, shaders, controls, mouse and touch input, and usage instructions.
