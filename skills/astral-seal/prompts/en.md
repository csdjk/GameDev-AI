## Effect goal
Astral Seal — Star polygons, ticks and arc glyphs counter-rotate on separate planes beneath a golden pillar.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Draw three horizontal polar distance fields over an indigo disc about 1.8 units in radius. Place 36 glyphs and 144 ticks around the gold rim. Reflect a half-sector to form a blue star on the middle layer. Add petals and diamonds to the inner dial. Antialias strokes with screen derivatives. Light the markings in sequence around each circle and lift adjacent layers in opposite spins. Build a floating eight-point star from triangular facets on both faces. Send comets along two tilted tracks inside a broken halo of connected stars.

Contract the tracks from 1.55 seconds. Stretch the star into a lance and accelerate it down from about 1.98 seconds to ground contact at 2.13 seconds. Compress the layers and let them rebound. Flash a narrow gold pillar, send a blue-white wave across the markings and raise one diamond window per star point at the rim. Throw gold and blue sparks along ballistic arcs. Sample earlier positions for their short tails and allow one small bounce before they fade. Close the layers from the inside out.

Use a 4 second loop starting at 1.24 seconds. Tap to restart and drag to orbit. Support pause and playback rate. Seed particles for repeatable frames.

## Current settings
- Star points (points) = {{points}} [5, 10]
- Layer spacing (separation) = {{separation}} [0.06, 0.38]
- Glyph speed (spinRate) = {{spinRate}} [0.05, 1.5]
- Beam radius (column) = {{column}} [0.04, 0.36]
- Main color (tint) = {{tint}}
- Playback rate (playRate) = {{playRate}} [0.1, 1.5]

## Acceptance checks
Change the star from five to ten points. Check that a light and a raised window align with each tip. Orbit low to inspect the layer spacing. In slow motion the star should touch down before the wave reaches the rim. Check for stray light at the loop boundary.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
