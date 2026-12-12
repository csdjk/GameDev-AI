# LearnURP preview assets

The gallery uses the following assets from [csdjk/LearnURP, revision 413a9334](https://github.com/csdjk/LearnURP/tree/413a9334602d54268189e95a68341bc7dedbb46a).

| Gallery asset | Unity source | Conversion |
| --- | --- | --- |
| mask-distance.png | `Assets/Scenes/SDF/SDF-Texture/Texture/SDF_PS.tga` | Original red channel, sampled with the source sRGB import setting |
| sparkle-normal.webp | `Assets/CommonRaw/Textures/Normal/sparkle_normal.tga` | Lossless WebP, sampled as linear data |
| cloud-shell.json | `Assets/CommonRaw/Models/Other/cloud.fbx` | Source geometry with shared vertices and signed normalized normals |
| cloud-shell-noise.bin | `Assets/CommonRaw/Textures/Noise3D/Noise3D.asset` | Original red channel of the first 32³ mip for the stylized shell |
| cloud-pig.webp | `Assets/Scenes/Cloud/VolumeCloud/Resources/CloudPig.tga` | Lossless 64-slice volume strip with distance, density and baked light channels |
| ice-cracks.webp | `Assets/CommonRaw/Textures/Ice/IceSurface2.jpg` | Red channel, downsampled to 512 px |
| ice-normal.webp | `Assets/CommonRaw/Models/Crystal/TranslucentCrystal01_Normal.png` | Tangent normals, downsampled to 512 px |
| ice-crystal.json | `Assets/CommonRaw/Models/Crystal/TranslucentCrystal01.fbx` | Positions, smooth normals and UVs in source centimeters |
| grass-tuft.json | `Assets/Scenes/GpuInstance/Grass/Models/grass.fbx` | Triangulated tuft with vertex positions and authored RGB paint for wind and occlusion |

`../specimen-layouts.json` records primitive types and their world transforms from the named LearnURP scenes. The gallery fits each group into its shared studio. The grass preview draws a representative patch of the authored tuft.

The fire trail uses position, normal, UV and material groups from `Assets/Scenes/Effect/Fire/tail_fire.fbx`, the two packed `fire0.png` and `fire1.png` maps, and `CommonRaw/Textures` inputs `noise_fire.tga`, `cloud_noise.tga` and `ColorRamp01.png`. The starfield crack uses `star_map3.jpg` and `cloud_noise3.tga` from the same revision. WebP textures retain their authored channel roles.

The wet-floor preview uses the original RainRipple ground textures and packed TGA ripple maps, with the three authored FloorWater materials from LearnURP (see `wet-floor/sources.json` for source paths and hashes). The missing floor AO map falls back to white. The original night sky is represented by the linearized source panorama in `public/environments`.
