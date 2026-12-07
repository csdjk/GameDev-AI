# Unity shader source notices

The shader archive follows [csdjk/LearnUnityShader at ee6f596](https://github.com/csdjk/LearnUnityShader/tree/ee6f596035a68b5bb50ee94b53856f7a160e6100). The `Assets/LcL-Tools-Unity` entries come from [csdjk/LcL-Tools-Unity at 2103bcb](https://github.com/csdjk/LcL-Tools-Unity/tree/2103bcb011cba3eaa4a5d648830634e1cf37837e). Each program records its source path. The Unity ports were compiled with Unity 2021.3.11f1 and adapted for Three.js and WebGL2, including attribute remapping, browser uniforms, screen buffers and primitive expansion.

## ShaderToy works

| Unity source | Original work and credits | Reuse terms |
| --- | --- | --- |
| `Assets/Scenes/ShaderToy/sea.shader` | [Seascape](https://www.shadertoy.com/view/Ms2SD1), Alexander Alekseev (TDM), 2014. | [CC BY-NC-SA 3.0 Unported](https://creativecommons.org/licenses/by-nc-sa/3.0/). [Author's original notice](https://github.com/tdmaav/shadertoy/blob/master/Seascape.shader). |
| `Assets/Scenes/ShaderToy/fog.shader` | [Protean clouds](https://www.shadertoy.com/view/3l23Rh), nimitz (@stormoid). The color interpolation also credits the author's [Will it blend](https://www.shadertoy.com/view/lsdGzN). | [CC BY-NC-SA 3.0 Unported](https://creativecommons.org/licenses/by-nc-sa/3.0/). [Port retaining the author's notice](https://godotshaders.com/shader/protean-clouds-2/). |
| `Assets/Scenes/ShaderToy/sun.shader` | [Star](https://www.shadertoy.com/view/4dXGR4), flight404. The noise implementation credits [trisomie21's 3D noise fireball](https://www.shadertoy.com/view/lsf3RH). | Refer to the [original work](https://www.shadertoy.com/view/4dXGR4) and its [noise source](https://www.shadertoy.com/view/lsf3RH) for reuse permissions. The Unity file provides a noise credit and carries no separate license declaration. |

The sampler and time inputs in these adaptations use the source Unity material settings. The browser evaluates the screen shaders at the viewport aspect ratio and caches paused frames. Each source work retains its own reuse terms.
