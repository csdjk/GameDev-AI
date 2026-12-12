# Quinn material preview model

## Source and scope

The project owner selected `I:\LiChangLong\LearnURP\Assets\CommonRaw\Models\Actor\FBX\SKM_Quinn_Simple.FBX` as the default model for material previews. The 4,154,976-byte FBX is not edited. The web asset is `website/public/models/Quinn.glb`, with source information in `website/public/models/Quinn-SOURCE.md`.

The FBX provides a Humanoid skeleton. The four actions come from separate Unity `.anim` files in the same Actor folder; they are not embedded FBX clips. Unity 2021.3.11f1 evaluates the clips through the model's valid Humanoid Avatar before export. Exporting muscle curves directly to glTF would not reproduce that retargeting.

| Action | Source under Actor/Anim | Duration (seconds) |
| --- | --- | ---: |
| Running | `UE/MF_Run_Fwd.anim` | 1.7666667699813843 |
| Walking | `UE/MF_Walk_Fwd.anim` | 1.8666667938232422 |
| Dance | `Mixamo/Rumba Dancing.anim` | 2.366666793823242 |
| Idle | `UE/MF_Idle.anim` | 4.333333492279053 |

Idle is the default preview action and loops at normal speed. The other three actions remain selectable; the runtime IDs stay unchanged for existing shared URLs.

Source terms continue to apply to the model and animations. The conversion does not relicense these assets under the repository's code license.

## Web export

The source contains three LODs. LOD0 has 46,037 vertices and 87,280 triangles; LOD1 has 15,035 vertices and 26,998 triangles; LOD2 has 7,683 vertices and 12,998 triangles. The preview uses LOD2 to keep CPU pose evaluation practical when one pose feeds multiple material views.

The GLB contains one skinned mesh, one neutral material and 70 weighted joints. Unused LODs, unweighted helper joints and their unused animation channels are removed, while the ancestors needed for the skin remain. Material parts are combined into one primitive; UV coordinates, normals, tangents and four skin weights per vertex are retained. Source character textures are not needed because the gallery supplies the material under study.

The asset has +Y up, faces +Z and has an A-pose height of 2.4 units with its baseline minimum Y at zero. Forward orientation is derived from the left/right foot-to-ball joint direction. Runtime animation bounds can extend below the baseline or be shorter/wider, so framing and grounding should use the current clip envelope rather than only the bind pose.

The file is **920,064 bytes**, includes all four animations and has no external buffers, images or runtime resource URLs. No Draco/Meshopt decoder is needed. Its SHA-256 is `0641e5cd590803f8c3a097db4d5946e98270213eb68e6825ab29952dfbdb3bfc`.

## Validation and reproduction

Local reproduction files are in `Temp/quinn-preview/`:

1. `GameDevQuinnPreviewExport.cs` evaluates the imported model in a separate Unity preview scene. It samples the four Humanoid actions at approximately 30 Hz, exports geometry, weights, bind matrices and local joint transforms, and destroys the temporary instance and preview scene afterward.
2. `package-quinn.py` converts Unity's handedness, prunes unused geometry/joints/channels, normalizes the character and writes the GLB.
3. `validate-quinn.mjs` loads the final asset through the project's actual Three.js `GLTFLoader` and `AnimationMixer`. It compares 19 skinned vertices at four times in each of the four actions with independently baked Unity reference positions.

The maximum reference error is **0.0000015902 normalized world units**. Every clip has moving joint tracks, all exported numeric buffers are finite, weights are normalized and 16 sampled poses per clip have finite bounds. Reports are `asset-report.json`, `asset-validation.json` and `skin-reference.json`.

The one-time Editor helper and its generated `.meta` were removed from LearnURP after export. Source FBX, animation files and user scenes were not edited.
