# Shared material and geometry preview

The supported Unity and URP surface-material previews use **Quinn** as their default subject. The geometry-shader comparison uses the same model controller, evaluated once for its point, edge and face views. The asset is bundled locally and requires no third-party runtime URL.

## Model source

- The input file is `Assets/CommonRaw/Models/Actor/FBX/SKM_Quinn_Simple.FBX` in the LearnURP project.
- Runtime asset: `website/public/models/Quinn.glb`.
- Selected mesh: source LOD2, **7,683 vertices / 12,998 triangles**, with 70 exported joints.
- Source UVs, normals, tangents and four skin weights per vertex are retained.
- The GLB has +Y up, +Z forward, a bottom origin and a bind-pose height of 2.4 units.
- The model and separate Humanoid animation clips were evaluated through the source project's real Unity Avatar. The four runtime clips are baked glTF joint tracks; they are not claimed to be animations embedded in the original FBX.

See [quinn-preview-model.md](quinn-preview-model.md) for the exact source clips, conversion procedure, hashes, normalization and independent Unity-to-glTF validation. The previous RobotExpressive asset and its attribution remain in the repository for any existing references; it is no longer the default for these previews.

## Shared surface controller

`website/catalog/preview-model.ts` owns the model, pose and animation state. Supported previews expose five inputs: **Quinn, sphere, cube, capsule and plane**. Changing input preserves the effect's material objects, texture bindings and parameter uniforms.

The controller keeps one stable geometry object. Model changes replace its indexed attributes; animation changes its existing position, normal and tangent arrays. This lets point, line, face, outline and other dependent passes track the selected surface without retaining indices from the previous model. Normals and tangents stay finite, normalized and orthogonal, including primitive poles.

Each controller owns its cloned rig and render buffers. The shared GLB cache retains its original geometry and materials; disposing one preview cannot invalidate another. Primitive selections pause the character's phase. Switching back to Quinn resumes that phase with the same action and playback speed.

## Animation

| Runtime clip | Source clip | Duration (seconds) |
| --- | --- | ---: |
| Running | UE / MF_Run_Fwd.anim | 1.7666667699813843 |
| Walking | UE / MF_Walk_Fwd.anim | 1.8666667938232422 |
| Dance | Mixamo / Rumba Dancing.anim | 2.366666793823242 |
| Idle | UE / MF_Idle.anim | 4.333333492279053 |

Idle is the default and repeats continuously, with playback speed from 0.25 to 2. All geometry-comparison views use the same pose and remain synchronized. Existing action IDs remain Running=0, Walking=1, Dance=2 and Idle=3, so explicit shared selections retain their meaning. Share URLs omit the Idle default and retain an explicit Running=0 selection. Playback reset restarts the selected action; resetting scene settings returns the action to Idle.

The controller samples each action at 16 times to determine its motion envelope, fits the combined animation range to the preview scale, and pads each action's bounds. The preview uses this envelope for floor placement, subject spacing and camera fitting. Playback does not continuously refit the camera. Model or action changes update the reference bounds, while ordinary orbit and zoom remain available.

## Geometry presentation

- **Surface points (cyan):** deterministic area-weighted barycentric samples follow the currently selected surface. The sample budget adapts to the geometry. Sample locations stay fixed during animation and are rebuilt when the model changes.
- **Triangle edges (violet):** each triangle contributes its actual three edges; undirected duplicates are removed by vertex index. Coincident vertices from separate parts are not welded.
- **Displaced faces (warm gold):** face normals provide directional shading and a subtle triangle boundary. The default `_Power` is 0.02; the per-face displacement remains editable.

Point and edge views contain **no filled or depth-only character shell**. The background and rear points or edges can be seen through gaps; there is no hidden solid body masking them. The actual scene geometry still participates in depth testing.

The main GeometryShader scene and the GeometryShader1/2/3 details share this presentation. They use a low-contrast checker floor and omit floor reflections. Screen-image effects, volume proxies and algorithms that require coordinated scene geometry retain their dedicated subjects. The eligibility rules live in `website/unity/material-preview-policy.ts` and `website/urp/preview-model.ts`.

## Cover capture

The main geometry comparison's hover clip spans one real Quinn Idle cycle: **4.333333492279053 seconds of animation time**. The capture loop samples the half-open interval `[0, duration)`, so it does not append a duplicate final pose. The video is encoded at the existing 18 FPS; rounding its frame count can make the encoded duration differ slightly from the sampled animation span.

The public cover revision remains the hash of the generated Unity WebP files, matching the gallery checker's existing contract. For this migration, `Temp/quinn-preview/prepare-cover-targets.mjs` derives the affected Unity and URP IDs from the actual runtime eligibility functions and records model/runtime input hashes in `cover-targets.json`. Regenerate that manifest against the finalized source before capture. This separate input fingerprint does not alter the public image-revision format.

## Verification

- `tests/properties/preview-model.test.mjs` loads the real Quinn GLB, compares its poses with an independently evaluated glTF rig, checks all five model round trips, material and geometry identity, attributes and indices, pause/reset behavior, and cached-asset ownership.
- `tests/properties/animated-topology.test.mjs` checks actual triangle-edge extraction, reordering and winding, animated attribute updates and disposal.
- `tests/properties/geometry-surface-points.test.mjs` checks deterministic area sampling, deformation, normalized normals, finite degenerate output and resource ownership.
- `tests/integrations/geometry-animation-browser.py` exercises the live geometry previews, action changes, camera behavior, color, displacement, pause, reset and mobile framing.
