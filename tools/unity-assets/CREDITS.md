# Unity study asset credits

The mesh streams, images, environment maps, scene descriptions and Unity reference frames derive from [LearnUnityShader at ee6f596](https://github.com/csdjk/LearnUnityShader/tree/ee6f596035a68b5bb50ee94b53856f7a160e6100). The scene JSON records the source path and the original Unity asset GUID/local file ID. The `provenance.json` inventory identifies individual source resources. Conversion changes include a coordinate-system reflection, texture transcodes, skeletal sampling and capture from the original cameras.

The GameDev-AI code license covers the converter and viewer. Upstream resources keep their original terms. Some files in the learning repository lack per-asset creator information. For these files, consult the recorded upstream path. Inclusion does not grant a new sublicense for using an individual asset outside these studies.

| Source resource | Attribution and terms |
| --- | --- |
| Cobblestone Floor 08 | Rob Tuytel, Poly Haven, [asset](https://polyhaven.com/a/cobblestone_floor_08), [CC0](https://polyhaven.com/license) |
| Courtyard Night | Greg Zaal, Poly Haven, [asset](https://polyhaven.com/a/courtyard_night), [CC0](https://polyhaven.com/license) |
| Damaged Helmet | theblueturtle_ created the earlier model (CC BY-NC 4.0). ctxwing rebuilt a later glTF version (CC BY 4.0). The Unity FBX variant is retained in the full local archive pending identification. [Khronos attribution](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/Models/DamagedHelmet/README.md) |
| FS-series fantasy skies | Render Knight’s [Fantasy Skybox](https://render-knight.com/). These panoramas and associated baked sky captures are retained locally. |
| Game characters and named third-party packs | The affected manifests retain their original paths and identify withheld resources, including game models, character artwork and named commercial environment packs. Original data remains available from the owner’s own source checkout. |

The Unity editor rendered each edit-mode reference at 640 × 360. Individual scene manifests identify its authored camera or bounds-framed fallback. Source and reference access are listed per scene in `index.json`.
