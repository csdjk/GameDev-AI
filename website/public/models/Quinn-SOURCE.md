# Quinn preview model

This preview uses the model selected by the project owner from the local LearnURP project:

- `Assets/CommonRaw/Models/Actor/FBX/SKM_Quinn_Simple.FBX`
- The exported mesh is `SKM_Quinn_Simple_LOD2`.

Animation sources from the same project:

| Preview action | Source |
| --- | --- |
| Running | `Assets/CommonRaw/Models/Actor/Anim/UE/MF_Run_Fwd.anim` |
| Walking | `Assets/CommonRaw/Models/Actor/Anim/UE/MF_Walk_Fwd.anim` |
| Dance | `Assets/CommonRaw/Models/Actor/Anim/Mixamo/Rumba Dancing.anim` |
| Idle | `Assets/CommonRaw/Models/Actor/Anim/UE/MF_Idle.anim` |

The Humanoid clips were evaluated using Quinn's imported Unity Avatar, then exported as ordinary glTF skeletal animation. The website export retains the model's UVs, normals, tangents and skinning, and uses a neutral material so gallery effects can supply their own surface.

The conversion does not change or replace the source assets' licensing terms. See `docs/quinn-preview-model.md` in the project for conversion details and validation.
