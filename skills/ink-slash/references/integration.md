# Three.js integration

Tested against Three.js r187. The stroke unfurls from 0.19 s, crosses forward at 0.36 s and clears by 1.22 s at unit speed. Three curved strips sample a procedurally painted brush. Instanced droplets flatten and spread on the local ground plane.

```ts
import { createInkSlash, presets } from './ink-slash/src'
const slash = createInkSlash(scene)
Object.assign(slash.settings, presets.red)
slash.trigger(origin, forward)
// In the game's contact callback, only on hit
slash.impact(localContact)
// Once per frame
slash.update(deltaSeconds)
// When removing the effect
slash.dispose()
```

Use parent-space vectors. For a contact point in parent space, subtract the original origin and rotate around +Y by atan2(forward.z, forward.x). The resulting local +X points forward. Supply impact near the exported contact time. A new trigger replaces the previous stroke.

Presets are ink, dry and red. Radius is in scene units (demo 1–3.4), speed is a multiplier (0.4–2), color is sRGB hex, dry ranges from 0 to 1 and count is an integer from 0 to 180. For a different world scale, uniformly scale the parent and convert input positions to its coordinates.
