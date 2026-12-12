## Effect goal
Auto Exposure (Eye Adaptation). Switch a metering booth between dark and bright illumination and watch middle gray recover over time.

## Preview setup
Build a neutral booth with a gray step wedge and reflective balls. Switch the broad floor and walls between light levels every three seconds or hold a selected level.

## Implementation
Meter center-weighted log luminance in scene-linear HDR and target 18% middle gray. Clamp compensation to ±4 EV. Ping-pong two 1×1 textures, smooth the exposure exponentially using elapsed frame time and adaptation speed, then apply exposure and tone mapping.

## Current settings
Enable effect {{enabled}}, Booth lighting {{lighting}} [Cycle bright / dim, Hold bright, Hold dim], Adaptation speed (s⁻¹) {{speed}} [0.25, 8].

## Acceptance checks
Switch between fixed bright and dim lighting. Verify an immediate luminance change followed by gradual recovery. A lower speed should take longer. Bypass retains the original difference between the two light levels.

## Deliverables
Deliver a runnable Three.js example, setup steps, the controls above and a bypass comparison. Resize targets with the canvas and release GPU resources on teardown.
