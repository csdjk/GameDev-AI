# Unity runtime behaviors

The viewer installs these adapters after loading a scene's authored meshes, materials, textures and cameras. Matching uses the complete source path. Serialized script values come from the Unity scene YAML and exported component references. `installUnityBehavior` returns the active source files in `implemented`. A missing required resource leaves that adapter inactive.

## Rebuild the scene settings

From the project root, run the following with Python 3 and PyYAML installed.

```sh
python tools/unity-behaviors/extract.py /path/to/LearnUnityShader
```

The public settings contain numeric parameters and project-relative asset identifiers. Machine-specific output paths used by the Unity editor are discarded.

## Implemented paths

| Source area | Runtime behavior |
| --- | --- |
| ScreenEffect, LearnShader3, GaussianBlur_qianmo | Source-controlled blur taps, downsampling, iterations, luminance bloom, Sobel edges, color correction, motion accumulation, pointer lens, circular masks, timed glitch and click ripple. The camera capture preserves the original project's gamma-domain image processing. |
| Depth | Camera depth texture, linear depth scan and position reconstruction from the depth buffer and camera matrices. |
| CommandBuffer | DrawMesh and explicit draws of disabled renderers, a 512² renderer capture, four-pass half-resolution blurred glass with authored normal/tint maps, layered outline and stencil post effects. UV-space bake results and edge expansion are available as separate outputs when the referenced model is installed. |
| Outline/PostProcess | An isolated object or layer mask, iterated blur and colored compositing. DepthShield compares the selected geometry's depth against the full camera depth before blurring occluded geometry. |
| GPUInstance | Authored counts for four instance experiments, per-instance colors or transforms, original structured buffers for native shaders, triangle-sampled grass with player position, and six-plane culling. Random distributions use a repeatable browser generator. |
| Graphics | The original triangle rasterization and barycentric color calculations, discrete circle/ellipse/spiral sampling and random point placement. An already-exported ExecuteAlways point set takes precedence over regenerating that set. |
| Projection and shadows | The authored projector camera matrix, original decal and projection materials, custom light camera and shadow map with the serialized shadow filter. |
| RayTracing | Mesh buffer packing for the two original mesh ray shaders. Tutorial parts 1–3 trace spheres and a ground plane, sample diffuse/specular rays, or intersect the source mesh triangles. A stackless BVH and half-resolution accumulation keep the interactive viewer responsive. Moving the camera resets accumulation. |
| SnowGround | Accumulated UV brush strokes on the first scene's floor. The second scene accumulates a dedicated camera's player silhouettes and blurs the resulting mask. Both expose a mask view. |
| SDF and compute tools | The first compute sample's bitwise texture, thread-group and thread-local diagnostic views, indexed particle simulation, signed distance fields, jump flooding and alpha-gradient outline. The SDF editor scene generates both original input/output pairs. Standalone editor tools use procedural example masks when opened without an authored scene. |

The published texture and mesh set determines which original scenes can run in full. For example, the UV bake requires the originally referenced SciFi Fighter mesh. The `outputs` and `setOutput` interface exposes intermediate textures and restores the authored scene when the selection is cleared. The local resource pack can supply omitted dependencies.

Hold the primary pointer button to move the lens or circular mask, paint the snow, or start a water ripple in the corresponding examples. Shift-drag across a surface in SphereMask to move its mask center. Three.js orbit and zoom remain available in the viewer.

The checked-in reference frames were captured from the Unity editor. Runtime-generated instances, particles and path-tracing samples advance during playback. Procedural distributions and GPU floating-point results can differ across engines. The SDF tools use browser compute equivalents, with WebGL2 for display. The source particle kernel's undefined square roots are excluded from the drawable index range.
