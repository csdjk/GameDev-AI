## Effect goal
A rift contracts to a point. Twin jets pierce a rainbow disk in a flash of white. As the core collapses, shockwaves sweep stardust across the scene.

Original effect and code · Rainbow Black Hole · 00GameDevs (@00vchannel) · MIT

## Preview setup
Use a graphite studio with a low-contrast checker floor, soft reflections, cool rainy-night lighting and stage brightness 0.48. Center the core at the origin and place the floor at -14.5 × max(1, overall scale) to clear both jets and the expanding arcs. In landscape, aim a 38° camera from (-3.76, 18.68, 42.96) at (0, -1.5, 0). In portrait, frame the disk and jets, ease back during collapse to fit the outer arcs, then restore the framing as the stardust fades. Preserve manual orbit and zoom. Support orbit, zoom, pause, replay, reset and sharing.

## Implementation
Share Three.js geometry and a ten-second timeline across GLSL on WebGL2 and WGSL on WebGPU. Write depth with a black sphere of radius 1.36. Pitch the disk 0.27 radians about X, then tilt about Z. Generate a 256×256 brush texture from four octaves of tiled noise. At high detail draw 42 spiraling ribbons, six jet helices, 72 crystals and 240 streaks. Face the halo toward the camera and rotate the far arcs with the view. Composite the studio and layers into a linear HDR target. Apply local radial bending, swirl and RGB separation about the projected core.

## Current settings
- Rendering backend (backend) = {{backend}} / webgl2 / webgpu
- Particle and ribbon detail (quality) = {{quality}} / high / medium / low
- Loop (loop) = {{loop}}
- Playback speed (×) (speed) = {{speed}} [0.25, 2]
- Overall scale (size) = {{size}} [0.25, 2]
- Disk tilt (°) (tiltDeg) = {{tiltDeg}} [-90, 90]
- Core scale (coreScale) = {{coreScale}} [0.5, 1.8]
- Jet intensity (jetIntensity) = {{jetIntensity}} [0, 2]
- Disk and ribbons (ribbonIntensity) = {{ribbonIntensity}} [0, 2]
- Flare intensity (flareIntensity) = {{flareIntensity}} [0, 2]
- Supernova intensity (finaleIntensity) = {{finaleIntensity}} [0, 2]
- Lens strength (warpStrength) = {{warpStrength}} [0, 2]
- Lens radius (×) (warpRadius) = {{warpRadius}} [1.35, 3.5]
- Dispersion (chromaticStrength) = {{chromaticStrength}} [0, 1.5]
- Gold (gold) = {{gold}}
- Magenta (magenta) = {{magenta}}
- Cyan (cyan) = {{cyan}}
- Lime (lime) = {{lime}}
- Violet (violet) = {{violet}}
- Orange (orange) = {{orange}}

## Acceptance checks
Replay at normal speed. Ignite at 0.56 s, settle by 1.85 s, pulse every 1.8 s from 2.25 s, accelerate at 7.2 s, erupt at 8.74 s and finish at 10 s. Pause at 3.5 s and switch backends. Check that the rim, ribbons and jets align. Orbit to verify that the sphere hides rear fragments and the lens tracks the core. Turning off lensing must leave the distant floor unchanged.

## Deliverables
Deliver a runnable Three.js, TypeScript and Vite project with dependencies and launch commands. Generate all geometry and textures procedurally, resize with the window and dispose both backends.
