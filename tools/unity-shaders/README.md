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
