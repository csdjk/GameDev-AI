## Effect goal
Build a shader-variant rule laboratory showing retained and stripped decisions for 48 sample combinations to help configure Unity build rules.

## Preview setup
Arrange two shader groups as selectable tiles in a charcoal studio. Use cyan and muted red for the outcomes, readable counts and selected-item details. Support orbit, zoom and reset.

## Implementation
Enumerate Demo/Lit and Demo/Character, three passes (ForwardBase, ShadowCaster, Meta), and eight combinations of STEREO_INSTANCING_ON, EDITOR_VISUALIZATION and LIGHTMAP_ON. Evaluate activation, entire shader/pass exclusions, keyword exceptions, then exact keyword matching. Export a sampleOnly JSON decision report.

## Current settings
Active {{active}}; strip stereo {{stripStereo}}; strip editor visualization {{stripEditor}}; strip Meta {{stripMeta}}; character keyword exception {{reserveCharacter}}; excluded shader {{excludeShader}}; display {{view}}.

## Acceptance checks
Retained and removed variants partition all 48 combinations. Inactive policies keep everything. Keyword exceptions must not override shader or pass exclusions. Only exact keywords match. Counts describe the sample, not real project compiler work; the JSON report is not a Unity configuration asset.

## Deliverables
Deliver runnable TypeScript, Three.js and Vite source, pure rules and exhaustive verification, plus native Unity tool instructions. Support parameter edits, report export, and complete listener, texture, mesh and Blob URL cleanup.
