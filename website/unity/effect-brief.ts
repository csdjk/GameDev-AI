import { materialLabel, outputLabel, parameterChoices, settingNameValue } from "./inspector-labels";
import { formatEffectBrief, meadowStage } from "../catalog/effect-brief";
import { translate, localized, type Locale } from "../language";
import type { Item, Program, Study } from "./index-types";
import type { View, Edit } from "./viewer";
import { describeStudy } from "./effect-recipes";
import { usesAnimatedGeometryCharacter, usesMaterialPreview } from "./material-preview-policy";
import { clothSetup, previewModelOptions, localPreviewModelOption } from "../catalog/preview-model-options";
import { defaultUnityPreviewModel } from "../catalog/preview-model-policy";
import { glazeFinishes } from "./glaze-finishes";
import { coverDissolveCopy, coverDissolveControls, coverDissolveSceneKey } from "./cover-dissolve-description";
import facts from "./prompt-passes.json";
import { compositionChildren } from "../catalog/visibility";

const passInfo: Record<string, { passes: string[]; needs: string[] }> = facts;
const featureNames: Record<string, [string, string]> = {
  "cpu-tessellation": [
    "Subdivide input geometry before drawing.",
    "绘制前为输入网格生成细分拓扑。",
  ],
  "mesh-topology": [
    "Build the additional points, lines or triangles in a geometry buffer.",
    "将额外生成的点、线或三角形写入几何缓冲。",
  ],
  "grab-pass": [
    "Capture the preceding color pass and sample that texture in screen UV.",
    "捕获上一通道的颜色，以屏幕 UV 采样。",
  ],
  "structured-buffer": [
    "Represent indexed buffer data as typed arrays or floating-point data textures in WebGL2.",
    "在 WebGL2 中用类型化数组或浮点数据纹理存储索引缓冲数据。",
  ],
  stencil: [
    "Request a stencil-enabled target and preserve stencil values across the listed passes.",
    "使用带模板附件的目标，在下列通道之间保留模板值。",
  ],
  "shadow-map": [
    "Produce the light's shadow map before shading receiving surfaces.",
    "先生成灯光阴影图，再对接收表面着色。",
  ],
  "camera-texture": [
    "Expose camera depth and color as textures at a matching resolution.",
    "在匹配分辨率下把相机深度及颜色作为纹理输入。",
  ],
};
const distinct = (items: string[]) => [...new Set(items.filter(Boolean))];
const cleanName = (value: string) =>
  value
    .split(/[\\/]/)
    .pop()!
    .replace(/\s*·\s*[\da-f]{6,}\b/gi, "")
    .replace(/\b[\da-f]{32}(?:_-?\d+)?\b/gi, "")
    .replace(/\.(mat|shader|fbx|asset|png|jpg|exr|tga|cs)$/i, "")
    .trim();
const round = (value: number) => Number(value.toPrecision(6));
const referenceSamples: Record<string, [string, string]> = {
  PBR_SSS: ["Give the left wax sample a scatter radius of 0.0001 in each channel. Let red spread farther into shadow on the right.", "左侧红蜡各通道散射半径固定为 0.0001，右侧让红光比绿光和蓝光更深入暗部。"],
  PBR_Custom: ["Keep the left copper sample at roughness 0.13. Vary roughness on the right.", "左侧铜材粗糙度固定为 0.13，右侧可调粗糙度。"],
  LcLStandardPBR: ["Keep metallic at zero on the left and vary it on the right.", "左侧金属度固定为 0，右侧可调金属度。"],
  BumpedSpecular: ["Use flat normals on the left. On the right, generate wavy ridges in a tangent-space normal map.", "左侧使用平坦法线，右侧用切线空间法线贴图生成波纹浮雕。"],
  SkyCubemapBlur: ["Use the sharp panorama on the left and the adjustable blur on the right.", "左侧展示清晰全景图，右侧可调模糊强度。"],
};
const lampSetup: [string,string] = [
  "Set a warm spiral filament in a clear bulb on a dark plinth, next to two cyan luminous bars, a brass sphere and a matte white vase. The vase reflects light but emits none. Keep the filament visible with glow off.",
  "在深色底座的透明灯泡内放暖色螺旋灯丝，旁边摆两条青色灯带、黄铜球和白瓷瓶。瓷瓶只受光，不自发光。关闭泛光后仍能看见灯丝。",
];
const studySetup: Record<string, [string, string]> = {
  DissolveEdgeColorBlendFromPoint: [
    "Keep Quinn’s base color and three bands of cel shading. Expand a back-face shell along smoothed normals after skinning. Adjust the outline color and pixel width, or set the width to zero to hide it. Use the same dissolve mask for the shell and body, mixing distance from the origin in posed model space with five scales of tileable UV noise. Tap the posed surface to set the origin. Vary both edge colors, the glow, the ember density and the travel distance. Scatter fading sparks from newly clipped vertices so reversing the sweep retraces their paths.",
    "保留 Quinn 的原始底色和三段明暗。沿蒙皮后的平滑法线外扩网格，只绘制背面形成描边。可以调整描边颜色和像素宽度，宽度为零时关闭描边。将变形后模型空间内到起点的距离与五层可平铺的 UV 噪声混合，让描边和主体共用溶解遮罩。点按模型设置起点。调节切口内外两层颜色、亮度、火星密度和飘散距离，让刚被裁去的顶点沿法线散成逐渐熄灭的火星。反向拖动进度时，火星沿原路径收回。",
  ],
  Bloom: lampSetup, BloomMobile: lampSetup, ACES: lampSetup, MobileACES: lampSetup,
  WaterBottle: ["Add a cork, brass collar and curved graduation marks to a spherical flask. Counter its roll with a local liquid plane, then add a small damped wave on tap.", "给球形瓶加软木塞、黄铜箍和贴合瓶壁的刻度。用瓶内液面抵消倾斜角，点按后叠加逐渐衰减的晃动。"],
  _BlurryRefraction: [
    "Place one idle Quinn character behind a moving pane of honeycomb glass. Use the two nonmetallic armor slots and blue and amber side lighting. If Quinn is unavailable, use a redistributable rigged humanoid with a similar silhouette. Keep the head in clear view while the pane sweeps slowly up and down across the torso. Capture the unobstructed view, blur it horizontally and vertically twice, then refract the blurred texture. Slide the pane with the pointer and reveal a clear lens surrounded by ripples. Ease the pane home as the waves fade on release.",
    "让一名 Quinn 角色在蜂窝玻璃后播放待机动作，用蓝色和琥珀色侧光勾勒两组非金属护甲。缺少 Quinn 时选用轮廓相近、可分发的带骨骼人形。玻璃沿躯干缓慢上下移动，头部保持清晰。先捕获不含玻璃的画面，做两轮横纵模糊后再折射。拖动时玻璃跟手平移，触点用同帧原图形成清晰的透镜，松手后玻璃回弹，波纹消退。",
  ],
  Particle: [
    "Launch ten staggered shells from a small glowing sphere with moving amber veins. Wind cyan and gold particles into four braided spiral arms against a deep navy backdrop. Use the same indexed particle buffer for tapered trails, fine dust and soft halos. Project each tip and its earlier position, fade before recycling, and tilt the disc diagonally in portrait views. Drag to curl nearby particles around the pointer. On release, send a wave through the arms and ease them back into orbit.",
    "从表面流动着金色亮纹的球芯错峰发射十层粒子。在深蓝背景上，让青蓝与琥珀色的粒子交织成四条旋臂。用同一份粒子缓冲绘制渐细的拖尾、星尘和柔光。按粒子当前和此前的位置投影出拖尾，回收前淡出。竖屏时让旋涡斜向展开。拖动时让附近粒子围绕触点卷起，松手后让一道波纹沿粒子群向外扩散，旋臂逐渐回到原轨迹。",
  ],
  MotionBlur: [
    "Build a hovering drone with a rounded white hull, dark visor, cyan lights and two orange ducted fans. Spin the rotors in opposite directions. Fly across the stage and bank into each turn. Sample the projected path during the shutter interval using the drone depth silhouette, then blend with the preceding exposure according to elapsed time. Let the viewer drag the drone and ease it back into flight on release. At zero blur show only the current frame.",
    "用圆角白色机身、深色面罩、青色灯带和两侧的橙色涵道组成一架无人机。两组桨叶反向旋转，机身横向飞过展台，折返时侧倾。根据无人机的深度轮廓，沿快门开启期间的投影路径取样，再按帧间隔与前次曝光累积。拖动无人机后松手，让它带着惯性回到航线。模糊量为零时只显示当前帧。",
  ],
  EnergyBall: [
    "Frame a star inside a dark pupil with a white-hot vortex, ice blue on the left and molten gold on the right. Warp two tileable noise fields in opposite directions on an opaque core and a translucent shell. Switch each layer independently. Tilt a band of plasma around the sphere, hide its far side behind the core and steepen the tilt in portrait. Add branching arcs and short spark trails. Hold for 0.68 seconds to draw the band inward, drag to steer the arcs, then release to send a wave across the surface and eject sparks over 0.87 seconds. Keep the central star legible throughout.",
    "在暗心中央留一点星芒，周围是左侧冰蓝、右侧熔金的白热旋涡。用两张可平铺的噪声纹理驱动内核与半透明外壳反向流动，两层可独立开关。让光带倾斜绕球，远端受内核遮挡，竖屏时增大倾角。球面周围有分叉电弧和短尾火星。按住 0.68 秒让光带内收，拖动时电弧跟随触点。松手后用 0.87 秒让冲击波扫过球面并向外抛出火星。全程保持中央星芒清晰。",
  ],
  FlipBook: [
    "Open a twelve-page illustrated field journal on alpine ridges and amber cliffs. Turn through six spreads to the northern lights and an observatory, then turn back. Hinge each subdivided leaf at the binding. Keep the printed faces upright, curl the free corner and soften its shadow as it rises. Transfer the paper thickness between stacks. Tap right to advance, tap left to go back or drag a leaf. When paused, retain the spread and angle.",
    "翻开一本十二页的插画游记，从雪山和峡谷开始，逐页翻到极光和天文台，再往回翻。每张双面纸绕书脊弯曲，纸角抬起时投影变柔，图文始终正向。纸张落下后，两侧纸叠的厚度随之变化。点右页往后翻，点左页往回翻，也可以拖动纸张。暂停时保留当前页和翻页角度。",
  ],
  airflow: ["Wrap tapered alpha streaks around a torus using the long direction as U. Show the direction of travel by fading the tail.", "沿环形风道的长轴展开 U 坐标，铺设前亮后淡的透明流线，让拖尾标明流动方向。"],
  SnowFall: ["Start with footprints of different depths. Erode the accumulated mask with sparse, time-varying samples so that new brush marks gradually fill with snow.", "雪地上预留深浅不同的脚印，用随时间变化的稀疏采样逐步减弱累积遮罩，使新增笔迹被积雪慢慢填平。"],
  Mirror: ["Stand the built-in lotus bowl and a faceted amber crystal before a framed 4.6 × 2.5 mirror. Reflect the eye across the plane and fit an asymmetric frustum to its four corners each frame. Exclude the mirror from the capture.", "在带框的 4.6 × 2.5 镜子前摆放内置莲瓣盏和琥珀色切面晶体。逐帧将视点沿镜面翻转，用镜面四角确定非对称视锥，反射相机排除镜面自身。"],
  PBR_Anisotropy: ["Light teal satin from the side. Rotate its tangent toward the bitangent from −90° to 90° to steer the highlight.", "侧光照亮青色缎面。在 −90° 到 90° 间将切线朝副切线旋转，改变高光方向。"],
  ReflectionLocal: ["Center the probe in a 7.2 × 3.6 × 7.2 room. Move the sample along the wall and toggle box projection to compare window reflections.", "探针位于 7.2 × 3.6 × 7.2 房间中央。沿墙移动样件，开关盒投影校正，对照窗格倒影。"],
  InteriorMappingCubeMap: ["Frame a plane with a deep window sill. Project a study with bookshelves, a lamp and a wood floor. Allow a switch to six numbered cube faces.", "给平面加窗框和有厚度的窗台，投影带书架、吊灯和木地板的书房，支持切换到六面编号图。"],
  InteriorMapping2DAtlas: ["Build a physical window frame with a deep sill around the atlas plane. Check wall and floor parallax from an oblique angle.", "在图集平面外搭出实体窗框与窗台，从斜侧检查墙面和地板的视差。"],
  FastSubfaceScattering3: ["Add a warm point light behind the jade. Expose its horizontal position and intensity. Attenuate by 1 / (1 + 3.6 × distance²).", "玉器后方加一盏暖色点光，开放横向位置与强度。按 1 / (1 + 3.6 × 距离²) 衰减。"],
  Glass: ["Stand a striped ruler behind the glass. Intersect each refracted ray with the ruler plane and sample the marks there. The ticks should bend only inside the silhouette.", "在玻璃后设置条纹刻度尺。求折射光线与尺面交点，在交点采样刻度。只有玻璃轮廓内的刻度发生弯曲。"],
  WaterRing2: ["Scroll fine diagonal ripples below the expanding ring. A click relocates its center without changing the background wave direction.", "在扩散的波环下铺一层斜向流动的细波。点击可移动波源，底层细波保持原方向。"],
  CartoonWater: ["Trace a broken foam band around the moving objects where they cross the displaced water surface.", "沿漂浮物与起伏水面的交线生成断续的泡沫带，让泡沫随物体移动。"],
};

export function makeStudyPrompt(
  item: Item,
  study: Study | undefined,
  programs: ReadonlyMap<string, Program>,
  lang: Locale,
  view?: Pick<View, "manifest" | "parameters" | "activeMaterials" | "previewModel" | "surfacePresets">,
  output = "",
) {
  const t = (en: string, cn: string) => translate(en, cn, lang);
  const materialPreview = usesMaterialPreview(item);
  const primitiveComparison = usesAnimatedGeometryCharacter(item);
  const modelId = view?.previewModel?.model ?? defaultUnityPreviewModel(item);
  const modelName = localized([...previewModelOptions, localPreviewModelOption].find(option => option.id === modelId) ?? { en: "Quinn", zh: "Quinn" }, lang);
  // Describe the actual 2D camera preview, rather than its unused scene
  // geometry and the separately retained occlusion shader.
  if (item.kind + "/" + item.group + "/" + item.name === coverDissolveSceneKey) {
    const fields = [...(view?.parameters.values() ?? [])].flat();
    const settings = coverDissolveControls.flatMap(key => {
      const field = fields.find(field => field.label === key);
      return field ? [settingNameValue(key, round(field.read?.() ?? field.value), lang)] : [];
    });
    return formatEffectBrief(lang, {
      goal: t("Soft circular screen transition", "柔边圆形画面转场") + " — " + localized(coverDissolveCopy.what, lang),
      stage: localized(coverDissolveCopy.stage, lang),
      method: [localized(coverDissolveCopy.principle, lang), localized(coverDissolveCopy.playback, lang)],
      parameters: settings.length ? settings : t(
        "Expose size (window radius) and edgeBlurLength (feather width), both in normalized screen-height units.",
        "开放 size（窗口半径）与 edgeBlurLength（边缘过渡宽度），均以屏幕高度归一化后的单位表示。",
      ),
      checks: localized(coverDissolveCopy.checks, lang),
    });
  }
  const selected: Program[] =
    item.kind === "scene"
      ? item.programs
          .flatMap((id) => programs.get(id) ?? [])
          .sort(
            (a, b) =>
              Number(b.group === item.group) - Number(a.group === item.group),
          )
      : [item];
  const descriptor = describeStudy(item, lang);
  if (!descriptor) throw new Error("Missing effect description: " + item.name);
  if (item.kind === "shader" && (item.name === "energyBallCenter" || item.name === "energyBallBack" ||
      (item.group === "Shader2D" && item.name === "fire"))) {
    // Standalone orb and flame presets differ from the raw ShaderLab defaults.
    const fields = view?.parameters.get(item.name) ?? [];
    const active = fields.filter(field => !field.hidden).map(field =>
      settingNameValue(field.label.split(" · ")[0], round(field.read?.() ?? field.value), lang, field.hint));
    const defaults = item.name === "fire"
      ? "_Color=(1,0.07747,0,1), _scale=0.51, _speed=10, _len=2"
      : item.name === "energyBallBack"
        ? "_Color=(0.14,0.62,1), _Area=0.27, _Speed=1"
        : "_Color=(0.07,0.21,0.57), _Color1=(0.52,0.97,1), _Area=0.449, _Speed=1.21, _GlowRange=0.334, _GlowColor=(0.649,1.126,1.721), _Strength=5";
    return formatEffectBrief(lang, {
      goal: descriptor.goal,
      stage: item.name === "fire" ? t(
        "Stand a double-sided 1.55 × 1.7 sprite above a dark reflective floor. Start facing it from 3.4° above horizontal. Keep the sprite fixed during orbit.",
        "在深色反射地面上竖放一张 1.55 × 1.7 的双面精灵。初始镜头从正面俯视 3.4°，手动环绕时面片保持固定。")
        : t("Center a sphere of radius 0.85 in a dark studio with a softly reflecting floor.",
          "在深色展台中央摆放半径 0.85 的球体，地面保留柔和倒影。"),
      method: [descriptor.method, t("Support orbit, zoom, pause, resume and reset.", "支持环绕、缩放、暂停、继续和重置。")],
      parameters: active.length ? active : defaults,
      checks: descriptor.checks,
    });
  }
  if (item.name === "DepthScan") {
    const radial = item.kind === "scene";
    const fields = [...(view?.parameters.values() ?? [])].flat();
    const current = fields.filter(f => !f.hidden).map(f => settingNameValue(f.label, round(f.read?.() ?? f.value), lang));
    return formatEffectBrief(lang, {
      goal: descriptor.goal,
      stage: t(
        "Use a 48° perspective camera at (9, 13.6, 16) facing (0, 1.1, 0). Build a night district on a 6-unit street grid with instanced towers, blue and amber windows, two elevated roads at different heights and a floating crystal above a circular pad. Keep nearby roofs low and fade distant blocks into blue haze.",
        "用 48° 透视镜头从 (9, 13.6, 16) 看向 (0, 1.1, 0)。按 6 个单位的街距布置夜间街区，用实例化楼群、蓝橙窗灯、两条高度不同的高架桥和圆台上的悬浮晶体构图。压低近处屋顶，远楼融入蓝雾。"),
      method: [
        descriptor.method,
        radial ? t(
          "Radius = 18 × scanValue. Set glow width to 100 × scanLineWidth, fade the grid over scanTrail units and use scanGrid cells per unit. Pulse a light shaft above the crystal as each wave launches.",
          "半径为 18 × scanValue，光晕宽度为 100 × scanLineWidth。网格每单位有 scanGrid 个格子，在波后 scanTrail 个单位内淡出。每次发射时增强晶体上方的光柱。")
          : t("Multiply the visible depth span by scanWidthRatio for band width.", "扫描带宽等于可见深度跨度乘以 scanWidthRatio。"),
        t("Loop every 3.5 seconds starting at 1.45 seconds. Support orbit, zoom, pause, resume, manual scan position and reset.",
          "每 3.5 秒循环，默认从第 1.45 秒开始。支持环绕、缩放、暂停、继续、手动定位和重置。"),
      ],
      parameters: current.length ? current : radial
        ? "scanValue=0.4143, scanLineWidth=0.0036, scanLightStrength=2.4, scanLineColor=(0.055,0.83,1), scanTrail=4.5, scanGrid=2.4"
        : "_ScanValue=lerp(nearDepth,farDepth,1.45/3.5), scanWidthRatio=0.075, scanLightStrength=6, scanLineColor=(0.2,0.91,1)",
      checks: descriptor.checks,
    });
  }
  const methods: string[] = [descriptor.method],
    checks: string[] = [descriptor.checks],
    settings: string[] = [];
  const manifest = view?.manifest;
  const groups = [...(view?.parameters ?? [])];
  if (item.group === "FilmInterference" && item.name === "SimpleColorRamp") {
    const selected = view?.surfacePresets?.current ?? glazeFinishes[0];
    settings.push(t("Glaze", "釉色") + " = " + localized(selected, lang));
    if (!view) settings.push("_Tile=0.77, _RampOffset=0.1, _Glaze=1, _Roughness=0.27, _Relief=0.28");
    methods.push(t(
      "Interpolate these eight evenly spaced sRGB stops cyclically. Sample at dot(N,V) × _Tile + _RampOffset. Switch ramps and sheen in place while retaining the camera and slider values.",
      "将八个等距 sRGB 色标首尾循环插值，在 dot(N,V) × _Tile + _RampOffset 处查色。切换色带和柔光强度时保持镜头与滑杆数值。"
    ));
    for (const finish of glazeFinishes)
      methods.push(localized(finish, lang) + " (" + t("sheen", "柔光") + " " + finish.sheen + ") " +
        finish.colors.map(hex => "#" + hex).join(" → "));
  }
  const reference = referenceSamples[item.name];
  const setup = studySetup[item.name];
  if (item.kind === "scene" && item.name === "Ghost") methods.push(t(
    "Model a white fox with gold eyes, red markings and three jointed tails. Animate a gallop along an oval, matching the body lean to the turn. Give each fading copy its own sampled gait. Pull the leap toward a pointer drag and let the paws cast ripples on a dark floor.",
    "制作一只金眼、红纹的白狐，三条尾巴各自分节摆动。沿椭圆轨迹奔跑，转向时身体随之倾斜。每层残影保留采样时的步态。拖动时让灵狐跃向触点，在深色地面上留下足尖波纹。"
  ));
  else if (item.kind === "scene" && item.name === "WaterBottle") methods.push(t(
    "Suspend a round flask with brass filigree, curved graduation marks and a faceted turquoise stopper. Grade the potion from deep blue to turquoise. Tilt the bottle on drag and use damped oscillation after release. Project the glow onto the floor below.",
    "悬起一只带有黄铜花丝、弧形刻度和青色切面瓶塞的球形药剂瓶。药液从底部的深蓝过渡到液面的青绿。拖动时倾斜瓶身，松开时逐渐减小振幅，在下方地面投出随瓶身移动的光斑。"
  ));
  else if (setup) methods.push(t(...setup));
  if (item.path.endsWith("/SnowGround/SnowGround.unity")) methods.push(t(
    "Follow a rigged humanoid across a broad snowy clearing bordered by pines, boulders and timber fences. Use Quinn.glb when available. Preserve both armor slots and their authorized color, normal, smoothness and occlusion maps. Walk with WASD, arrows or the stick and sprint with Shift or full stick deflection. Blend idle, walk and run by distance travelled. Cast the animated mesh into the directional light’s shadow map and sample it at displaced snow vertices. Keep the shadow camera centered on the character. Track each ankle and ball of the foot in world space. Sweep both soles between poses in a persistent pressure mask. Collapse the loose snow between them into a continuous, irregular trough, deepest where the feet plant. Keep it connected on turns and retain the deeper channel at crossings. Scatter fine powder and heavier grains outward from each landing and toe-off. Scale the burst by actual speed and available snow. Let drag and gravity disperse it, with no new bursts at rest. Shape deep powder into gentle wind drifts. Sample the same height field for the surface and the walker so the undisturbed snow reaches the ankles. Refine the mesh around the feet, limit compression to the local depth and raise a soft rim. Use side lighting to reveal fine crystals, cool hollows and packed snow. On the first movement key or a canvas click, lock and hide the cursor. Turn the camera on mouse motion without dragging. Release on Esc, pause or focus loss. Click to resume. Support touch drag, wheel and pinch zoom.",
    "用带骨骼的人形角色穿越开阔雪原，松林、岩石和木栅栏分布在外围。有 Quinn.glb 时复用其双槽护甲材质及已授权的颜色、法线、平滑度和环境遮蔽贴图。用 WASD、方向键或摇杆移动，按住 Shift 或推满摇杆奔跑。按实际移动距离推进步态，混合待机、行走和奔跑。让骨骼动画网格向平行光的阴影贴图投影，用雪面位移后的坐标接收阴影，阴影相机跟随角色。跟踪两脚脚踝与前脚掌的世界坐标，在持久遮罩中逐帧扫过两脚运动轨迹。让脚间的松雪连续塌陷成沟，落脚处更深，转弯不断开，交叉处保留较深的压痕。每只脚落地和脚尖离雪时，按实际速度与局部雪量向外扬起细粉和雪粒，让它们在阻力和重力下散落，停步后不再扬雪。用风吹堆积的缓坡表现厚雪，雪面和角色共用同一张高度图，让脚边的松雪没到脚踝。加密脚边网格，按局部雪厚限制下陷量，让坑沿松软隆起，用侧光照出细小冰晶、偏冷的凹面与压实的沟底。首次按移动键或点击画面时锁定并隐藏光标，直接移动鼠标环视，按 Esc、暂停或失焦时释放，点击画面恢复。保留触屏拖动、滚轮和双指缩放。"
  ));
  if (/^energyColumn/.test(item.name)) methods.push(t(
    "Align three concentric open tubes between two metal collars. Scroll their noise along the axis and isolate the selected layer on demand. Use a dark outer sheath, a narrow luminous core and thin white filaments.",
    "在两个金属束口之间对齐三层同轴圆筒，让噪声沿轴向滚动。外层吸光、中间亮芯较窄，另有一层白色细丝。允许单独查看选中层。",
  ));
  if (item.name === "UI-Disolve") methods.push(item.kind === "scene" ? t(
    "Dissolve a complete blue and gold emblem card from the edges, including the frame and its backing.",
    "从边缘开始溶解整张蓝金徽章卡，边框和底板一起消散。",
  ) : t(
    "Show the enlarged cutout emblem. Apply the noise threshold to opaque pixels only and preserve transparent gaps.",
    "单独放大镂空徽章，让噪声阈值只作用在可见像素上，保留透明空隙。",
  ));
  if (/^(PBR_Custom_Reflect_Cube|ReflectionLocal|003_reflection|004_refraction)$/.test(item.name))
    methods.push(t("Generate an environment panorama with an amber window frame, bright panes and a tiled floor.", "用橙色窗框、明亮的窗格和方砖地面生成环境全景图。"));
  if (item.name === "FastSSSTutorial" || item.name === "FastSubfaceScattering" && item.kind === "scene")
    methods.push(t("Paint high transmission near the thin lip and low transmission at the thick foot into the red channel of the thickness map.", "厚度贴图红通道存储透光权重，薄口亮、厚底暗。"));
  else if (item.name === "FastSubfaceScattering")
    methods.push(t("Use vertex colors for wax transmission. Give the thin lip a higher weight than the foot.", "用顶点色记录红蜡的透光权重，薄口的权重高于厚底。"));
  if (study && manifest && item.kind === "scene" && !materialPreview) {
    const objects = distinct(
      manifest.nodes
        .filter(
          (n) =>
            n.active &&
            ((n.enabled && n.mesh) || n.image?.enabled || n.particles),
        )
        .map((n) => cleanName(n.name)),
    ).filter(
      (name) => !/^(?:skybox|skydome|camera|directional light)$/i.test(name),
    );
    if (objects.length)
      methods.push(
        t(
          "Build representative geometry for ",
          "用可程序生成的几何体搭出这些可见主体：",
        ) +
          objects.slice(0, 16).join(", ") +
          ".",
      );
    for (const node of manifest.nodes.filter((node) => node.active)) {
      for (const behavior of node.behaviours.filter(
        (behavior) => behavior.enabled,
      )) {
        const inputs = behavior.properties.filter(
          ({ name, value }) =>
            !name.startsWith("m_") &&
            (typeof value === "number" ||
              typeof value === "boolean" ||
              (Array.isArray(value) &&
                value.length > 0 &&
                value.length <= 4 &&
                value.every((v) => typeof v === "number"))),
        );
        if (inputs.length)
          settings.push(
            cleanName(node.name) +
              " · " +
              cleanName(behavior.type) +
              " — " +
              inputs
                .map(({ name, value }) => settingNameValue(name, JSON.stringify(value), lang))
                .join(", "),
          );
      }
    }
  }
  for (const p of selected) {
    const description = describeStudy(p, lang);
    if (
      item.kind === "scene" &&
      description &&
      p.group === item.group &&
      description.method !== descriptor.method
    )
      methods.push(cleanName(p.name) + " — " + description.method);
    const info = passInfo[p.id];
    if (info) {
      for (const need of info.needs)
        if (featureNames[need]) methods.push(t(...featureNames[need]));
      if (info.passes.length > 1 || info.passes.some((s) => s.includes("="))) {
        methods.push(
          cleanName(p.name) +
            " · " +
            t("draw passes in order", "按序绘制各通道") +
            " — " +
            info.passes.join(" → "),
        );
      }
    }
    if (p.kernels.length)
      methods.push(
        t("Processing stages", "计算阶段") + " — " + p.kernels.join(" → "),
      );
    const instances = manifest?.materials.filter((material) =>
      material.shaderGuid === p.id && (!view?.activeMaterials || view.activeMaterials.has(material.id))
    ) ?? [];
    const describeParams = (mat?: (typeof instances)[number]) => {
      const liveKey = mat ? mat.name + " · " + mat.id.slice(0, 6) : p.name;
      const fields = view?.parameters.get(liveKey) ?? view?.parameters.get(p.name) ?? [];
      if (setup) for (const field of fields) {
        if (!field.hidden && !field.label.startsWith("_") && !p.properties.some(property => property.key === field.label))
          settings.push(settingNameValue(field.label, round(field.read?.() ?? field.value), lang, field.hint));
      }
      if (p.group === "FilmInterference" && fields.length) {
        // The studio exposes the active shader uniforms plus its own ramp controls.
        // Archived ShaderLab property sheets also contain values unused by the pass.
        const live = fields.filter(field => !field.hidden).map(field =>
          settingNameValue(field.label.split(" · ")[0], round(field.value), lang, field.hint));
        settings.push(materialLabel(cleanName(mat?.name || p.name), lang) + " — " + live.join(", "));
        return;
      }
      const properties = p.group === "FilmInterference" && (p.name === "LaserMatcap" || p.name === "SimpleFilmInterference")
        ? p.properties.filter(property => !["_FilmDepth", "_IOR", "_Amount"].includes(property.key))
        : p.properties;
      const values = properties.map((property) => {
        const live = fields.filter((field) => {
          const key = field.label.split(" · ")[0];
          return key === property.key || key.startsWith(property.key + ".");
        });
        if (live.length)
          return live
            .map(
              (field) => settingNameValue(field.label.split(" · ")[0], round(field.value), lang, property.label),
            )
            .join(", ");
        if (mat) {
          const value = [...mat.floats, ...mat.colors, ...mat.vectors].find(
            (field) => field.name === property.key,
          );
          if (value) return settingNameValue(property.key, JSON.stringify(value.value), lang, property.label);
          const texture = mat.textures.find(
            (slot) => slot.name === property.key && slot.id,
          );
          if (texture) {
            const role = texture.normal
              ? t("tangent normal", "切线法线")
              : texture.sRGB
                ? t("sRGB color", "sRGB 色彩")
                : t("linear data", "线性数据");
            const label = cleanName(
              texture.source ||
                manifest?.textures.find((tex) => tex.id === texture.id)?.name ||
                property.label,
            );
            return (
              settingNameValue(property.key, role, lang, property.label) +
              (label ? " (" + label + ")" : "") +
              ", UV × " +
              texture.scale.join(",") +
              " + " +
              texture.offset.join(",")
            );
          }
        }
        return settingNameValue(property.key, property.default, lang, property.label);
      });
      if (values.length)
        settings.push(
          materialLabel(cleanName(mat?.name || p.name), lang) + " — " + values.join("; "),
        );
    };
    if (instances.length) instances.forEach(describeParams);
    else if (!view?.activeMaterials || item.kind !== "scene" ||
      !manifest?.materials.some((mat) => mat.shaderGuid === p.id)) describeParams();
  }
  if (!view && item.name === "cloth") {
    settings.push(t("Weave density 1, fiber roughness 0.63, fabric sheen 1, texture tiling 1.",
      "织纹密度 1，纤维粗糙度 0.63，绒面光泽 1，纹理平铺倍数 1。"));
  }
  if (materialPreview && modelId === "quinn") {
    // Preview animation belongs to the shared input, not to an individual material slot.
    const fields: Edit[] = [...(view?.previewModel?.controls ?? []), ...groups.flatMap(([, fields]) => fields)];
    for (const key of ["PreviewAnimation", "AnimationSpeed"]) {
      const field = fields.find(field => field.label === key);
      if (!field) continue;
      const value = round(field.read?.() ?? field.value);
      const option = Number.isInteger(value) ? parameterChoices(key, lang)?.[value] : undefined;
      settings.push(settingNameValue(key, value, lang) + (option ? " · " + option : ""));
    }
  }
  // Runtime effects can expose their own controls in addition to material uniforms.
  for (const [name, fields] of groups) {
    const belongs = selected.some(
      (p) =>
        name === p.name ||
        manifest?.materials.some(
          (m) =>
            m.shaderGuid === p.id && name === m.name + " · " + m.id.slice(0, 6),
        ),
    );
    if (!belongs && fields.length)
      settings.push(
        materialLabel(cleanName(name), lang) +
          " — " +
          fields
            .map((f) => settingNameValue(f.label.split(" · ")[0], round(f.value), lang))
            .join("; "),
      );
  }
  if (output)
    settings.push(t("Preview output", "预览输出") + " = " + outputLabel(cleanName(output), lang));
  if (!settings.length)
    settings.push(
      t(
        "Use a fixed input and the procedure above; expose pause and reset for time-based effects.",
        "使用固定输入及以上计算方式；时间驱动效果提供暂停和复位。",
      ),
    );
  return formatEffectBrief(lang, {
    goal: cleanName(item.name) + " — " + descriptor.goal,
    stage: materialPreview ? [
      modelId === "quinn" ? t(
        "Use Quinn.glb if available or a redistributable rigged humanoid. Include Running, Walking, Dance and Idle skeletal clips. Present it in a charcoal studio with soft lighting and a low-contrast checker floor.",
        "优先使用 Quinn.glb，缺少时选用可分发的带骨骼人形，提供 Running、Walking、Dance、Idle 四种骨骼动作。在深灰展台中配置柔光和低对比度棋盘格地面。",
      ) : modelId === "vessel" ? t(
        "Revolve a hollow bowl profile with a thick foot, rounded lip and twelve fluted petals. Set UVs by angle and profile distance. Use side lighting for scattering.",
        "旋转截面生成带厚圈足和圆唇的空心盏，沿周向塑造十二瓣浮雕。按周向角度和截面进度展开 UV。演示散射时从侧面打光。",
      ) : modelId === "cloth" ? localized(clothSetup, lang) : t("Use the selected preview surface: ", "使用当前选择的预览模型：") + modelName + ".",
      reference ? t(
        "Place two identical samples side by side. Share lighting and all parameters except the one under comparison. ",
        "将两个相同样件并排摆放，共用灯光和除对照项之外的全部参数。",
      ) + t(...reference) : primitiveComparison && item.kind === "scene" ? t(
        "Place three views side by side: surface points, triangle edges and displaced faces. Feed all three from the same surface and animated pose. Points and lines must remain open primitives with no filled or depth-only shell.",
        "从左到右并排展示表面采样点、三角形边线和逐面位移，三种视图共用相同表面与动画姿态。点和线保持通透，不添加实体或仅写深度的衬底。",
      ) : compositionChildren("unity:" + item.id).length <= 1 ? t(
        "Show only one material subject at a time. Apply the active material and its companion passes to the selected model; preserve the parameter values and allow switching material presets.",
        "每次只展示一个材质主体，将当前材质及配套渲染遍应用到所选模型，保留参数值并支持预设切换。",
      ) : t(
        "Apply the current material and every companion pass to the selected model; preserve the parameter values and any material-preset comparisons.",
        "将当前材质及其所有配套渲染遍应用到所选模型，保留参数值与材质预设对照。",
      ),
      t(
        "Offer the humanoid, sphere, cube, capsule, plane, cylinder, draped cloth, faceted crystal and local mesh as preview inputs. Switching inputs preserves material settings and refits the camera. Keep the camera fixed during animation; support pause, orbit, zoom and reset.",
        "预览模型提供人形角色、球体、立方体、胶囊体、平面、圆柱体、褶皱布料、切面晶体与本地网格。切换模型时保留材质参数并重新取景；动作播放期间镜头固定，支持暂停、环绕、缩放与复位。",
      ),
    ].join(" ") : item.kind === "scene" && (item.name === "Grass" || item.name === "Owerdraw")
      ? localized(meadowStage, lang) : undefined,
    method: distinct(methods),
    parameters: distinct(settings),
    checks: distinct(checks),
  });
}
