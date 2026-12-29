## Effect goal
Prism Shockwave. Motes spiral into a bright sphere. A blue-white beam hits a floating cube. Three surges scatter particles and crack the cube. The cube blocks the beam until its pieces part and a golden streak shoots through. Rock splits beneath it. Embers rise as chips fall into the depths, revealing scattered stars between charred walls.

## Preview setup
In the gallery, reuse the shared studio and rainy night environment with faint floor reflections. Give the standalone example a plain dark blue-gray background. Place the sphere and a cube of side 0.417 on a horizontal axis 1.32 units above the ground, 5.05 units apart. Look down from the target side so the source sits on the upper left and the cube on the lower right. Leave room beyond the cube for the final streak. Allow drag to orbit, wheel or pinch to zoom, focus and reset.

## Implementation
Use one clock in seconds and deterministic seeds. Pull arcs toward a bright core wrapped in mist that fades to transparent at the edges. Gather the strands inside the mist so they flow smoothly from the core into the beam. Flash and fire at 0.95 seconds. The tip reaches the cube around 1.06. Wind ribbons of different widths around the axis and scroll noise so fine strands outrun the mist. Delay each crest by distance from the sphere. Widen the ribbons only near the passing crest, then let them snap back. Keep the ragged rings perpendicular to the beam.

While the cube is intact, stop the beam, fast streaks and rings at the face nearest the source. Taper them toward the point of contact. Spread light across that face, fading with distance from the hit and leaving the far side in shadow. Scatter strands and sparks sideways across the face and send a few back toward the source. Stretch sparks along their flight paths. Extend glowing cracks from the impact with each surge.

Draw tiny motes spiraling inward as the sphere charges. Each passing crest pushes nearby motes away from the beam axis. Let them fly out fast, then slow to a drift. Stagger the birth times and lifetimes of a few embers rising from the impact and the rift. Fade them after cutoff so they vanish before the next cycle. Drifting particle density controls the number of motes and embers. Keep the cube silhouette and cracks in the rock legible.

Before the first surge, contract a jagged blue-black rim behind the sphere. At 2.105 seconds, send rings racing toward the cube. Before the second surge, spray sparks backward. Fire forward at 3.735 seconds, keeping the source blue and grading through pink-white to orange-gold at the cube. Pull in a larger rim before the final blast at 5.73. From 5.85 to 5.94 seconds, cut to a black silhouette on white with sharp radial speed lines. As color returns, send large rocks past the camera and let a short camera shake settle. Skip the monochrome impact frames and camera shake when reduced motion is enabled.

At 7.50 seconds, split the cube along the cracks. Wait until the pieces part around 7.65 seconds before sending the last streak through the gap. Cut off the beam at the sphere at 7.90 seconds and let the remaining strands, sparks and mist drift forward and fade.

Split the ground along the beam in three stages. Vary the width and leave overhanging slabs. Use one jagged outline for the rim and inner walls, darkening the rock with depth. Send stones tumbling as the crests pass. Light a few broken seams on the charred faces, cool blue at the source and orange-gold near the target. Let the seams cool at different rates after cutoff as wisps of smoke rise from the rim.

After the third impact, reveal a few stars deep inside the wider openings. Leave most of the abyss dark. Give two layers of stars different parallax and only a subtle twinkle when the camera is still. Stagger small chips breaking off both banks. Let them tumble inward, accelerate downward and darken with depth. Occlude them behind the near rim. Start closing the rift at 9.83 seconds. Loop every 10.4 seconds, open at 6.36 and tap to replay from zero.

## Current settings
- Orb radius (orbRadius) = {{orbRadius}} [0.5, 1.28]
- Beam radius (beamRadius) = {{beamRadius}} [0.1, 0.52]
- Ribbon turns (twist) = {{twist}} [0.25, 4]
- Wave radius (waveSize) = {{waveSize}} [0.6, 2.3]
- Ground rupture (fractureScale) = {{fractureScale}} [0, 1.4]
- Drifting particle density (moteDensity) = {{moteDensity}} [0, 2]
- Charge color (tint) = {{tint}}
- Breakthrough color (hotTint) = {{hotTint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
At normal speed, the three surges should feel distinct, with the last one hitting hardest. Zoom in to check that the sphere has a soft edge and the strands flow continuously from the core into the beam. Replay at 0.25× from above and from the side. The beam and rings must stop at the intact cube. The pieces separate before any streak appears behind them. The far end still glows when the source cuts out. Pause as the rings pass. Adjust winding to change the spacing of strands, then change ring radius without widening the beam.

After cutoff, hold the camera still and watch embers rise while chips fall and the bright seams cool in patches. Pause around 8.62 seconds. From above, check that the slabs meet the inner walls. Lower the camera and watch the near rim hide the stars in the depths.

Set Drifting particle density to zero. The motes and rising embers should disappear while the fast streaks, impact sparks, debris, rift and star field remain. Restore the density and set Ground rupture to zero. The rocks, rift and ground embers should disappear while the motes around the sphere and beam, the beam itself and the shattering cube remain visible.

## Deliverables
Provide a runnable Three.js, TypeScript and Vite example with shader sources, an inspector and launch instructions. Generate the assets procedurally. Support pause, replay, zoom, reset and resizing. Release GPU resources on exit.
