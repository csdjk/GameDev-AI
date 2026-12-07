## Effect goal
Compare triplanar projection, mesh UVs and directional blend weights on an irregular faceted gemstone.

## Preview setup
Use a charcoal studio with a perspective camera, a soft key and fill, contact shadows and a subtle filled checker floor. Frame the entire subject. Support drag to orbit, wheel or pinch to zoom, and camera reset. For image-space work, render the studio first and apply the effect to that color/depth buffer. Keep UI overlays and data displays legible.

## Implementation
Generate tileable teal stone with pale veins. Sample world position on ZY, XZ and XY. Raise the absolute components of the normalized world normal to the sharpness power, normalize by their sum and blend the three samples.

## Current settings
Mode {{mode}} (triplanar/uv/weights), sharpness {{sharpness}} [1,24], sampling scale {{scale}} [0.4,4].

## Acceptance checks
Hold geometry and camera fixed when switching modes. Show X/Y/Z weights in RGB. A larger sharpness narrows axis transitions.

## Deliverables
Deliver a runnable TypeScript, Three.js and Vite example including source files, dependencies and launch commands. Generate the sample assets locally or include redistributable assets. Expose the effect as a reusable function, support resize, and release its listeners and GPU resources on teardown.
