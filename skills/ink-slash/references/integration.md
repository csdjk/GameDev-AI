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

The duel lasts 5.2 seconds at speed 1. Start in an empty stance with weight on the rear leg and the free hand's index and middle fingers extended together. Circle the sword horizontally above the head, step into a horizontal sweep and cut upward from low beside the body. Draw the sword back while raising one knee, land in a bow stance for a straight thrust, then turn and recover.

| Strike | Motion time | Hold on hit | Playback time if all strikes hit |
| --- | ---: | ---: | ---: |
| Horizontal sweep | 1.22 s | 0.055 s | 1.22 s |
| Rising cut | 1.88 s | 0.075 s | 1.935 s |
| Straight thrust | 3.36 s | 0.17 s | 3.49 s |

Use `eventTime(index, points)` to include only the holds from earlier confirmed hits. Supply a three-entry array of local points or nulls, or call `impact(point, index)` at contact. Replace predictions with `setContacts(points)`. Preserve the same contacts when seeking backward.

Sample `travel(animationTime, outVector, fx.settings.radius)` for actor position relative to the fixed effect origin. Short reaches reduce the forward step to keep the actor behind the brush tip. Keep the effect origin fixed while the actor moves.

For parent-space contact P, subtract the trigger origin and rotate around +Y by atan2(forward.z, forward.x). Local +X points forward, Y is height above the ground. Pass origin and direction in parent coordinates. A new trigger replaces the current stroke.

For one strike use `trigger(origin, forward, index)` with index 0, 1 or 2. The two-argument form selects the sweep. Call `impact(localPoint)` near the exported single-strike contact time of 0.36 seconds. The host controls single-strike hit holds.

Call `update(dt)` with elapsed seconds or `seek(seconds)` with absolute playback time. Seeking reconstructs the brush, deterministic particles and ground marks. Speed applies to update only.

## Appearance

Keep the two ImageGen grayscale maps beside the source under `assets/`. The shader reads raw pigment density and spreads the lighter wash using paper noise and blurred mip levels. Await `fx.ready` and surface texture loading errors before playback. Frame the duel against a faint ink wash on warm white paper. Keep the center clear of the distant mountains, pines, birds and vermilion sun so the sword remains easy to follow.

- Ink & Vermilion (ink) combines dense black washes, broken dry patches and vermilion spray.
- Moonlit Ink (moon) uses broad pale washes, drifting mist and a soft expanding ring.
- Astral Ink (astral) adds cyan washes and violet sparks.

Start with radius 2.5 scene units, width 1, dry 0.29, count 145 and speed 1. Color accepts sRGB hex. Dry ranges from 0 to 1. The optional second argument to createInkSlash caps particles per strike (default 240). Legacy dry and red settings remain available in presets.

The optional pipeline owns its offscreen targets. Call resize with CSS dimensions, draw once per frame and dispose when finished. It applies bloom in linear space, then ACES and sRGB output. Inspect quality for the chosen target format, sample count and resolution. Camera motion, actor reactions and audio belong to the host.

## Impact and refraction

The final thrust emits a directional ink fan, delayed droplets, mist and ground stains on contact. The burst follows playback time through the hold. In the duel, the background flashes paper white once while both silhouettes remain visible. A missed thrust skips the burst and flash. Disable the flash for reduced motion.

For local air distortion with the optional pipeline, project the sword guard and tip into normalized screen UV (bottom left origin) and assign anchor and wake. Animate phase in seconds and flow from 0 to 1. For a confirmed impact, set center to its projected position, age to elapsed seconds and fade strength from 1 to 0 over about half a second. Set flow and strength to zero for reduced motion.

The included duel uses two independently posed Quinn instances. See `examples/main.ts` for loading and `src/fighters.ts` for the sword socket, foot placement and recoil. Add the fighters and slash to the same scene. Pass the unmodified playback clock to `fighters.sample` after advancing or seeking the effect. The pose solver applies hit holds internally. Dispose the fighters separately from the reusable brush. The packaged model and attribution are in `examples/public/models/`.
