# Source mapping

Repository: https://github.com/csdjk/LcL-URP-Render
Revision: a325b296f98b330c8daf5f0082b0af0e575039e0
Visibility: private at the time of integration. Links require repository access.

| Source | Adaptation |
| --- | --- |
| `APP/Assets/Scripts/Render/FogOfWar/FogOfWarManager.cs` | Viewer radius, bounded map, periodic updates, normal/explored modes and lifecycle |
| `APP/Assets/Scripts/Render/FogOfWar/CPU/FogOfWarMapCPU.cs` | Current visibility (red) and persistent explored state (green), obstacle-aware line of sight |
| `APP/Assets/Scripts/Render/FogOfWar/Common/FogOfWarMap.cs` | World/grid coordinates and explicit map boundaries |
| `APP/Assets/Scripts/Render/FogOfWar/FogOfWarStalker.cs` | Entity visibility uses current visibility, never explored memory |

## Deliberate browser choices

- CPU 96 × 96 grid at up to 20 visibility updates/second.
- Symmetric supercover sight lines additionally close diagonal corner leaks.
- Procedural terrain and scouts replace private game assets.
- Four-neighbour pathfinding is added so clicking across a wall demonstrates an actual traversable route.
- Visual edge smoothing does not alter the logical enemy-visibility mask.
- Long wall fragments are independently fogged so one visible corner does not reveal the whole wall.
- Unity GPU compute mode, URP renderer features and project-specific reflection/hot-update hooks are not executed by this preview.
