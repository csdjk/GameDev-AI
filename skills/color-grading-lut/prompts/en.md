## Effect goal
3D LUT Color Grading. Blend warm-print, cool-cyan and identity looks on a 24-patch color chart and glossy samples.

## Preview setup
Frame a 24-patch color chart, a neutral ramp and glossy color samples under a fixed light.

## Implementation
Process scene-linear sRGB before tone mapping. Shape HDR values from 0 to 16 with log2(1+c)/log2(17), trilinearly sample a 16³ RGBA8 volume at texel centers, invert the shaper, preserve highlight excess and blend in linear light.

## Current settings
Enable effect {{enabled}}, LUT look {{look}} [Warm print, Cool cyan, Identity], Blend strength {{amount}} [0, 1].

## Acceptance checks
Compare red, blue and neutral patches with each look. The identity table should reproduce bypass within quantization precision and zero strength should restore the source.

## Deliverables
Deliver a runnable Three.js example, setup steps, the controls above and a bypass comparison. Resize targets with the canvas and release GPU resources on teardown.
