# Unity shader programs

The viewer loads one source shader at a time. Each bundle contains GLES3 vertex and fragment programs, Unity material defaults, ShaderLab render states, and the keyword variants used by source materials. The index records pass order and which GPU stages need a WebGL2 adapter.

## Rebuild

Use Python 3.9 or later and the Unity Editor version in the source project's `ProjectSettings/ProjectVersion.txt`. Run these commands from the atlas repository.

```sh
python tools/unity-shaders/extract.py --project /path/to/LearnUnityShader --editor /path/to/Unity --work Temp/unity-shader-work
python tools/unity-shaders/prepare.py --project /path/to/LearnUnityShader --work Temp/unity-shader-work
```

The extractor copies shader inputs into a temporary Unity project. Unity compiles the default GLES3 pass and the material keyword variants. The preparer preserves the first authored SubShader, including its `UsePass` and `GrabPass` entries. The browser binds original matrix, camera, texture, time, light and material uniforms at draw time.

- Read-only structured buffers use RGBA32UI data textures with the original bit layout.
- Geometry-stage lessons expand the original primitives. Tessellation lessons subdivide source triangles on the CPU, with a uniform triangular approximation and a budget of 240,000 subdivided triangles per draw. Their original fragment programs still run.
- A source error in `UnityShadow/ShadowReceiver.shader` refers to an undeclared `shadow` variable. Its adapter multiplies the original tint by Three's shadow-map attenuation. The source compiler message is retained in the index.
- Per-camera effects, compute dispatch, animation and editor tools are implemented by the respective scene behaviors.

## Check

Install Playwright's Python package and its Chromium runtime. Use a Vite development URL for the material-factory draw check.

```sh
python tools/unity-shaders/verify.py --out Temp/unity-shader-work/webgl2.json
python tools/unity-shaders/draw.py http://localhost:5173/GameDev-AI/
```

The first check compiles and links every stored program. The second creates every shader's Three.js material and draws it under WebGL2. Both checks exit with an error when a program fails.


## Source comparison and credits

The verified catalogue contains 260 drawable shader entries and 339 ShaderLab passes. Six are named or per-draw framebuffer copies. One uses the documented ShadowReceiver source correction. The 332 remaining vertex/fragment pairs yield 397 GPU programs after keyword variants. All 397 compiled and linked in Chromium WebGL2. All 260 default cards completed a real Three.js draw and pixel readback with zero GL or browser errors.

Comparisons used matching authored cameras, frozen browser time, and locally available source assets. Pixel MAE is the mean absolute RGB difference on a 0–1 scale. It depends on source assets, frame timing and the renderer.

| Scene | Observed result |
| --- | --- |
| Anisotropy | MAE 0.0034 after matching the original light transform. Unity D3D11 and WebGL agreed on sampled positions, UVs, view and light directions, and the tangent frame. |
| DepthReconstructWorldCoordinates, Function1 | MAE 0.0133 after matching the original camera's missing depth input under OpenGL's depth convention. |
| ShaderToy/sun and ShaderToy/sea | MAE 0.0114 and 0.0263 after rendering the procedural background at the viewport aspect ratio. |
| OtherShader/Mirror | MAE 0.0402 after matching the source material's unassigned reflection cubemap. |
| Shader2D/Fog and Test/DepthBuffer/DepthBufferTest | MAE 0.0549 and 0.0974 in the focused comparison. The orthographic sky and the dark ground still have tone differences. |
| ShaderToy/fog | The live volumetric shader remains visibly darker than the archived Unity frame. A fresh standalone Unity Editor draw with the source sky material at shader time zero also showed a dark volume. The archive does not record the complete global shader state of that reference frame. |
| LearnShader2/Mirror and OtherShader/ScreenCapture | Reflection, objects using Standard materials, and cast shadows can differ from the reference render. Public previews with withheld third-party texture or mesh files can show larger differences. |

[Shader source and third-party credits](../../website/public/unity-shader-notices.md)
