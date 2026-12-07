# Unity scene archive

The archive recreates the original Unity scenes through the real editor import pipeline, including nested prefabs, model scaling, transforms, layers, submesh material slots, UVs, vertex colors, sprite atlases, cameras, lights and scene environments. Source assets are keyed by their Unity GUID and local file ID.

## Reuse an existing archive

A standard checkout includes the public resources in `website/public/unity-assets`. Start the website with `npm ci` and `npm run dev`. The published edition uses these checked-in resources.

To reuse a complete private export on the same machine, copy its `scenes/`, `meshes/`, `textures/`, `skins/`, `animations/`, `particles/`, `references/`, `index.json` and `export-report.json` into this checkout's ignored `Temp/unity-assets/`. Reusing that directory preserves the original game assets locally. The public subset can be rebuilt independently from it:

```powershell
.\tools\unity-assets\export.ps1 -Source 'I:\LiChangLong\LearnUnityShader' -ReuseArchive
```

Pass `-Archive <path>` to reuse the files directly from another checkout. With a separately hosted asset directory, pass its trailing-slash URL as `baseUrl` to `loadUnityScene`.

## Re-export from Unity

The source project uses Unity 2021.3.11f1. The Windows runner discovers the exact editor in the Unity Hub installation list. It needs Python 3 with Pillow, Git, a licensed editor, and the original project and its package dependencies. Capture requires a working graphics device.

```powershell
python -m pip install Pillow
.\tools\unity-assets\export.ps1 -Source 'I:\LiChangLong\LearnUnityShader' -CopyImportCache
```

Override `-UnityEditor` if Unity Hub does not list the executable. The runner makes a disposable project under `Temp/`; the Unity editor opens that copy. The snapshot's obsolete editor toolbar is moved outside its staged Assets directory. Exported scene behaviours and imported assets remain intact. A reusable complete archive is written to `Temp/unity-assets/`, then `prepare_archive.py` regenerates the separately distributable subset. It retains per-asset source records and strips the original files and images affected by identified third-party restrictions. `-Public <path>` selects another staging directory for the distributable subset.

The validator checks gallery/scene links, the hierarchy, every referenced asset, binary mesh layouts and the reference image dimensions.

~~~powershell
python tools/unity-assets/verify_archive.py Temp/unity-assets
python tools/unity-assets/verify_archive.py website/public/unity-assets
~~~

## Runtime

```ts
const study = await loadUnityScene(sceneGuid, { baseUrl, materialFactory })
const camera = study.camera
if (camera) {
  study.update(seconds, renderer)
  renderer.render(study.scene, camera)
}
// During teardown
study.dispose()
```

The result includes `nodes`, `materials`, `textures`, `geometries`, all scene cameras, the raw `manifest`, and asset load warnings. Each original object stores its descriptor under `userData.unity`. The raw manifest uses the original Unity coordinate system. The Three.js objects, geometry and sampled animation use +X/+Y/−Z, reflected tangents and reversed triangle winding. Blocks of vertices and skinning weights are little-endian typed arrays. Geometry is shared between instances. The loader leaves the main camera null if the source has no active on-screen camera.

Source MonoBehaviour properties retain scalars, arrays and asset/node references. Where an active default clip exists, the converter evaluates the original playable in Unity at up to 24 samples/s; the viewer interpolates sampled transforms and deforms the actual source mesh. A renderer with no playable controller uses its original edit pose. The two authored water particle systems are simulated with Unity and exported with the original particle renderer's mesh, UVs and vertex colors over six seconds. Their continuous previews replay settled emission after the initial interval. Camera targets use their authored culling masks. Lightmaps use UV2 and per-renderer scale/offset, with baked spherical-harmonic samples and reflection probe references when present.

Unity and Three.js have different Standard lighting and shadow implementations. The site provides the original camera image for direct comparison. Check `manifest.issues`, `manifest.withheld`, the actual runtime adapter state and camera/reference metadata when assessing a case. The HTML, shader catalogue, play-mode references and behaviour adapters are maintained separately from these resources.

## Reviewing restricted-scene previews

A scene can reference an asset that its authored camera never displays. To audit an edit-mode frame, run the following in the repository root (Windows). The final argument is the original editor executable.

~~~powershell
python tools/unity-assets/audit_public_references.py Temp/unity-archive-editor Temp/unity-assets website/public/unity-assets Temp/unity-reference-review "D:/Program Files/Unity 2021.3.11f1/Editor/Unity.exe"
~~~

The command makes a separate project and moves held files and their metadata out of its Assets tree. The editor first verifies that the removed GUIDs no longer resolve, then captures the authored cameras. The audit accepts only frames whose encoded bytes and decoded pixels match the full archive exactly. The recorded image digest and held-resource signature bind the result to that frame and policy. The public pack reads accepted frames from the independently generated filtered images or previously verified public copies. Play-mode captures are assessed separately.

For a new source revision, review the audit output, place the accepted JPEGs from its references folder in the local archive's filtered-references folder, update audited-references.json, and rebuild the public subset. An asset change or a changed list of held inputs invalidates earlier evidence automatically.

For other studies, capture the public Three.js canvas from a static build. Pass a server-root folder containing GameDev-AI/unity/index.html, the checked-in public directory, and a temporary review directory. The capture tool verifies the compiled resource pool against the public source, serves only the isolated static directory, and blocks native reference image requests.

~~~powershell
python tools/unity-assets/capture_public_thumbnails.py Temp/static-site website/public Temp/thumb-review
~~~

Review the candidate JPEGs at gallery size. Publish frames showing the study's effect in website/public/unity-thumbs, and store their scene IDs in that folder's index.json. Keep text cards when the remaining public assets show only a background, an unreadable subject, or a missing-effect placeholder.