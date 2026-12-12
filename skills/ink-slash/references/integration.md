# Ink Slash integration

Use a browser canvas and Three.js r187. The optional renderer needs WebGL 2. Install `three@0.187.0` in the host project. To run the example in an extracted skill directory, install Vite there, run `npx vite` and open `/examples/`.

```ts
import * as THREE from 'three'
import { createInkSlash, preset, motionTime } from './ink-slash/src'

const fx = createInkSlash(scene)
await fx.ready
Object.assign(fx.settings, preset('astral'))
const points = [new THREE.Vector3(2.45, .82, 0), null, new THREE.Vector3(2.45, .84, 0)]
fx.combo(origin, forward, points)

// Inside the game loop
fx.update(deltaSeconds)
const animationTime = motionTime(fx.time, points)

// When the actor leaves
fx.dispose()
```

## Timing and coordinates

The combo lasts 3.75 seconds at speed 1. Sweep, rising return and descending finish contact at motion times 0.25, 0.56 and 2.04 seconds. Confirmed hits add holds of 0.035, 0.055 and 0.120 seconds. Use `eventTime(index, points)` for the corresponding playback time. Supply a three-entry array of local points or nulls, or call `impact(point, index)` at contact. Replace predictions with `setContacts(points)`. Preserve the same contacts when seeking backward.

For the aerial combo, sample `travel(animationTime, outVector)` for actor position relative to the fixed effect origin and `airTurn(animationTime)` for roll in radians. Keep the effect origin fixed while the actor moves.

For parent-space contact P, subtract the trigger origin and rotate around +Y by atan2(forward.z, forward.x). Local +X points forward, Y is height above the ground. Pass origin and direction in parent coordinates. A new trigger replaces the current stroke.

For one strike use `trigger(origin, forward, index)` with index 0, 1 or 2. The two-argument form selects the sweep. Call `impact(localPoint)` near the exported single-strike contact time of 0.36 seconds. The host controls single-strike hit holds.

Call `update(dt)` with elapsed seconds or `seek(seconds)` with absolute playback time. Seeking reconstructs the brush, deterministic particles and ground marks. Speed applies to update only.

## Appearance

Keep the two ImageGen grayscale maps beside the source under `assets/`. The shader reads raw pigment density and spreads the lighter wash using paper noise and blurred mip levels. Await `fx.ready` and surface texture loading errors before playback. The gallery and example use perspective projection with a matte graphite cyclorama lit by a warm key and a cool rim. Translucent, edge-to-edge checker tiles fade into the far floor.

- Ink & Vermilion (ink) combines dense black washes, broken dry patches and vermilion spray.
- Moonlit Ink (moon) uses broad pale washes, drifting mist and a soft expanding ring.
- Astral Ink (astral) adds cyan washes and violet sparks.

Start with radius 2.5 scene units, width 1, dry 0.29, count 145 and speed 1. Color accepts sRGB hex. Dry ranges from 0 to 1. The optional second argument to createInkSlash caps particles per strike (default 240). Legacy dry and red settings remain available in presets.

The optional pipeline owns its offscreen targets. Call resize with CSS dimensions, draw once per frame and dispose when finished. It applies bloom in linear space, then ACES and sRGB output. Inspect quality for the chosen target format, sample count and resolution. Camera motion, actor reactions and audio belong to the host.

## Impact and refraction

The finishing hit emits a directional ink fan, delayed droplets, mist and ground stains. It follows playback time through the contact hold. A null final contact suppresses the burst.

For local air distortion with the optional pipeline, project the moving prop base and tip into normalized screen UV (bottom left origin) and assign anchor and wake. Animate phase in seconds and flow from 0 to 1. For a confirmed impact, set center to its projected position, age to elapsed seconds and fade strength from 1 to 0 over about half a second. Set flow and strength to zero for reduced motion. The capsule and floating sword belong to the gallery scene.
