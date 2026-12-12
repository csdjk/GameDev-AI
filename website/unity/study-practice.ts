import type { Item } from "./index-types";
import { translate, type Locale } from "../language";
import { parameterLabel } from "./inspector-labels";
import { coverDissolveCopy, coverDissolveControls, coverDissolveSceneKey } from "./cover-dissolve-description";

// The same source family may expose a tool in a scene and only one rendering stage as a shader.
const observations: Record<string, [zh: string, en: string]> = {
  [coverDissolveSceneKey]: [coverDissolveCopy.tryIt.zh, coverDissolveCopy.tryIt.en],
  "scene/Water/Water_InteractionParticle": [
    "按住开阔水面缓慢划动，再快速划一道弧线，观察涟漪如何沿轨迹连续产生并逐渐消退。点按球体或方块，对比物体浮动时的波纹；调节「基础细波强度」和「水色吸收」，看清交互与水深的变化。",
    "Drag slowly across open water, then trace a faster arc. Follow the ripples along your path as they spread and fade. Tap the ball or block to compare its bobbing ripples. Adjust Surface ripple strength and Water absorption to inspect the contact waves and depth tint.",
  ],
  "scene/Water/Water_InteractionParticle2": [
    "按住水面划出一条曲线，松手后追踪波峰的传播与衰减。用池底瓷砖作参照，观察波纹经过时折射的变化；从较低角度绕看，比较表面反射与水下颜色的层次。",
    "Drag a curve across the water, release, and follow the crests as they spread and fade. Use the pool tiles to track the changing refraction. Orbit to a lower angle to compare surface reflections with the underwater tint.",
  ],
  "Water/WaterRing": [
    "先点表面中心，再点边缘。沿着新圆环看一明一暗的两侧怎样向外移动，这一对变化表示波峰两侧相反的坡度。",
    "Tap the center and then the edge. Follow the two sides of the spreading ring, which encode the opposing slopes on either side of its crest.",
  ],
  "Water/WaterRing2": [
    "先点出一圈波纹，在波峰前方找一处倒影，然后等波峰经过，观察倒影的局部扭动。",
    "Start a ring with a tap, choose a reflected detail ahead of its crest and watch the reflection bend as the crest passes.",
  ],
  "scene/TexturePainter/PainterBaseUV": [
    "选「绘制」，在同一处连续画两笔，观察笔迹怎样积累。再改「笔刷大小」与「强度」，在旁边各画一笔，比较覆盖宽度和着色深浅。",
    "Choose Paint and draw twice over the same spot. Change Radius and Strength, then paint beside it to compare footprint and color buildup.",
  ],
  "scene/TexturePainter/PainterBaseWorldPos": [
    "选「绘制」横跨曲面画一笔，再切「观察」绕到另一侧。改变「笔刷大小」在不同朝向的表面落笔，比较实际覆盖范围。",
    "Choose Paint and stroke across a curved patch. Switch to Orbit and view the mark from the side. Change Radius and compare footprints on differently oriented surfaces.",
  ],
  "TexturePainter/DrawShaderUV": [
    "沿 UV 平面看一笔的中心和边缘，辨认本次笔触与之前累计颜色之间的过渡。UV 空间中的圆形笔刷在网格上可能被拉伸。",
    "Trace from the center of a stamp to its edge in UV space. Look for its blend with the accumulated color. A circular UV footprint can stretch on the mesh.",
  ],
  "TexturePainter/DrawShaderWorldPos": [
    "比较印记靠近 UV 岛边界的两侧，沿着同一处三维表面跟踪它的覆盖范围。这里用空间距离决定笔刷覆盖。",
    "Compare the footprint near either side of a UV-island boundary. Follow the coverage on the same 3D patch. Distance in space determines the brush footprint.",
  ],
  "TexturePainter/BrushShader": [
    "观察笔刷预览球的轮廓、半透明区域与底色，区分用来瞄准的指示器和写入贴图后的笔迹。",
    "Inspect the brush preview's outline, translucent region and tint. Distinguish the aiming cursor from a stroke stored in a painted texture.",
  ],
  "LcL-Tools-Unity/PaintShader": [
    "点绘图板留下一个色点，再按住并拖一小段。比较单个印章与一串重叠印章形成的连续笔触。",
    "Tap the drawing board once and then drag a short distance. Compare one stamp with the continuous trail made by overlapping stamps.",
  ],
  "TessellShader/DrawTexture": [
    "点一下绘图板，然后拖一条短线。观察落点和拖动区域累积的纹理值，下一阶段可用这张图控制地面凹陷。",
    "Tap the drawing board, then drag a short line. Inspect the texture values accumulated along the stroke, which a later ground pass can use for displacement.",
  ],
  "TessellShader/Player": [
    "绕看接触物的高光和表面纹理。这个独立材质显示留下足迹的物体，地面的凹痕需要在完整雪地场景里看。",
    "Orbit the contacting object's highlight and texture. This isolated material shows the object making the tracks. Open the snow scene to see the ground deform.",
  ],
  "TessellShader/SnowFall": [
    "看旧印记和附近没被扰动的区域，在连续更新中比较两处遮罩值怎样逐渐接近。",
    "Compare an old mark with an untouched patch over successive updates. Follow how their stored snow values converge.",
  ],
  "TessellShader/PathDrawing": [
    "沿着轨迹看遮罩亮暗边界，找出接触物经过的位置，再与周围未写入的区域对照。",
    "Trace the value boundary in the track mask to find where the object passed, and compare it with nearby unwritten pixels.",
  ],
  "ScreenEffect/waterWave": [
    "点画面中一条边线，等波纹经过，再点另一个角落。观察两个位置的波心，以及背景图案在波峰处短暂被扭弯的样子。",
    "Tap an edge in the image and wait for the wave to pass, then tap another corner. Watch each ripple originate at the new point and briefly bend the background.",
  ],
  "ScreenEffect/clickWave": [
    "点一处清晰图案，看波圈扩散时哪些像素变形。换一个落点，比较新波心和扭曲区域的移动方向。",
    "Tap a sharp image detail and follow the distortion as the ring expands. Tap elsewhere and compare the new origin with the direction of pixel movement.",
  ],
  "ScreenEffect/waterWave_L": [
    "点按一处有直边的背景，注意变形只在一圈有限宽度的波带内。波带离开后，再点另一处看它重新扩散。",
    "Tap a straight background edge and look for distortion confined to a band of finite width. After it passes, tap elsewhere to restart the wave.",
  ],
  "ScreenEffect/Zoom": [
    "先点图像中央的小细节，再点另一侧边角，观察放大区域怎样跟到新落点，以及区域外的图案是否维持原样。",
    "Tap a small feature near the center and then a corner. Follow the magnified region to the new point and compare it with the surrounding image.",
  ],
  "ScreenEffect/RadialBlur": [
    "点一下画面中心，再点到画面一侧。留意放射状拖痕指向哪里，以及拖痕在新中心附近如何变短。",
    "Tap the middle of the image and then one side. Follow the streaks toward the new center and look for shorter streaks close to it.",
  ],
  "scene/ScreenEffect/Mask": [
    "点图像的一侧，再点另一侧。看遮罩中心是否跟随落点，以及过渡边缘怎样移过原来的图案。",
    "Tap one side of the image and then the other. Follow the mask center and compare the feathered edge as it moves over the original detail.",
  ],
  "scene/ScreenEffect/Mask1": [
    "选择画面上两处不同的背景各点一次，观察圆形窗口如何移动，并对照窗口内外分别显示的图像内容。",
    "Tap two different background features. Follow the circular window and compare the images shown on each side of its edge.",
  ],
  "scene/Mask/SphereMask": [
    "点按物体表面放下遮罩，按住 Shift 拖动。看局部裁剪边缘怎样沿着模型走，并对照球形覆盖区之外的表面。",
    "Tap a surface to place the mask and Shift-drag to move it. Watch the cut boundary travel across the mesh and compare the untouched surface outside the sphere.",
  ],
  "Projection/ProjectionMatrix": [
    "选一个物体边角与背景对齐作参照，观察画面投影后的偏移和剪切。这里演示的是相机投影矩阵，不涉及贴花图案。",
    "Align a mesh corner with a background feature and inspect how their positions change under the camera projection. This is a projection-matrix study.",
  ],
  "Stencil/MaskCard": [
    "先看卡框覆盖的轮廓。这个写入步骤本身不输出颜色，卡内最后显示的图像需要随后读取同一模板编号。",
    "Locate the card aperture. Its writing pass produces no color itself. Visible content inside the card comes from a later draw testing the same stencil ID.",
  ],
  "Stencil/MaskObject": [
    "沿卡框边缘看内部物体的剪影，找到本来应露到卡外却被裁掉的部分。",
    "Follow the inner object's silhouette along the card opening and find the part cut away where it would extend outside the card.",
  ],
  "Stencil/StencilPost": [
    "沿遮挡边界找出最终被着色的像素，再回看边界外一小段，留意全屏着色所用模板条件的作用范围。",
    "Find the final color at an occlusion edge and follow it a little farther out. Identify where the full-screen pass stops accepting stencil values.",
  ],
  "OutLine/ObjectDepth": [
    "对照物体的近侧、远侧和轮廓外的背景。深度图先记录目标形状，后面的轮廓合成再使用这份输入。",
    "Compare the near and far sides of the target and the background outside its silhouette. The depth image records a shape for the later outline composite.",
  ],
  "scene/SDF/SDF": [
    "先看输入图形边缘，再沿垂直方向穿过边缘，比较轮廓内外的纹理值。距离图的变化可以用来画等距轮廓或软边。",
    "Pick a boundary on the input shape and trace across it at a right angle. Compare the distance-image values inside and outside for use in contours or feathering.",
  ],
  "SubsurfaceScattering/HeadStand": [
    "在头部找颧骨高光和阴影交界，沿同一小块绕看。用它作常规材质参照，再和散射头像比较过渡。",
    "Pick a cheek highlight and the adjacent shadow transition. Orbit around the same patch, then use this conventional material as a reference for a scattering study.",
  ],
  "Character/SimpleCharacterHair": [
    "沿一束发丝找出拉长的主高光和较弱的第二道高光，绕看时比较两道亮带沿发束怎样移动。",
    "Find the elongated primary highlight and the weaker second lobe on one lock. Orbit to compare how the two streaks move along the strands.",
  ],
  "ToonShading/ToonFace": [
    "找鼻翼旁边的明暗交界，比较它和脸颊纹理的关系；绕看时重点观察整块脸部阴影的形状。",
    "Study the shadow beside the nose and compare it with the cheek texture. Orbit and trace the shape of the complete face-shadow region.",
  ],
  "ToonShading/YuanShen_Face": [
    "沿鼻侧和脸颊追踪阴影的边界，比较面部暗区的设计形状与普通球面受光的明暗分界。",
    "Follow the shadow edge across the nose and cheek. Compare its designed face shape with the simple terminator expected on a sphere.",
  ],
  "ToonShading/ToonHair": [
    "挑一块头发上的亮斑，沿它走到发束边缘。比较遮罩允许高光出现的区域与保持基色的区域。",
    "Trace a hair highlight to the edge of a lock. Compare the regions where the mask admits the highlight with patches retaining their base color.",
  ],
  "ToonShading/YuanShen_Hair": [
    "对照发束的亮带与暗部色阶。转动视角时观察高光的强弱及边缘位置，注意固有纹理始终贴在同一束头发上。",
    "Compare a highlight streak with the hair's stepped shadows. Orbit to watch its strength and boundary while the painted strand markings stay in place.",
  ],
  "GPUInstance/GpuInstanceExample": [
    "播放时找两个尺寸不同的实例，对比它们绕轴运动的差异，再沿阵列看看哪些形状重复出现。",
    "During playback, pick instances of different sizes and compare their orbital movement. Look across the field for the same repeated shape.",
  ],
  "GPUInstance/GpuInstanceExample2": [
    "并排比较几个形状相同的实例，盯住各自的底色，判断哪部分外观是共享的，哪部分可逐个变化。",
    "Compare neighboring copies with the same shape and different tints. Identify which appearance is shared and which property varies per object.",
  ],
  "GPUInstance/Grass3": [
    "减弱风噪声强度，再缓慢提高。比较草叶摆动幅度，特别留意叶尖与根部的差异。",
    "Lower the wind noise strength and then raise it slowly. Compare the movement of the grass tips with the movement at their roots.",
  ],
  "Test/DrawCall": [
    "切换「实例化」并盯住同一组小物体，比较开关前后它们的摆放。这个开关切换主体的提交方式，完整画面的其它绘制另计。",
    "Toggle Instancing while watching the same small meshes. Compare their placement in both modes. The switch changes submissions for this group. Other draws in the frame are separate.",
  ],
  "LcL-Tools-Unity/Debugger": [
    "选一块有明暗过渡的区域，调整伽马值，观察灰色的亮度变化。同一片纯黑区域可以作为参照。",
    "Find an area with a brightness gradient and adjust Gamma. Track a mid-gray shade and use a solid black patch as a reference.",
  ],
  "LearnShader/004_refraction": [
    "从正面绕到侧面，追踪曲面中的环境图案，观察折射方向改变时取到了立方体贴图的哪一侧。",
    "Orbit from a front-facing patch to a grazing one and follow an environmental feature. Inspect which part of the cubemap the changing refracted direction samples.",
  ],
  "Shader2D/Fog": [
    "找一块较密的雾与相邻的稀薄处，播放后追踪它们在精灵平面内的流动，比较背景透出的程度。",
    "Find a dense fog patch and a thin one on the sprite. During playback, follow their movement across its plane and compare background visibility.",
  ],
  "Shader2D/fog": [
    "对照精灵较浓的雾纹和接近透明的边缘，观察图案随时间的流动以及背景透出的程度。",
    "Compare a denser pattern near the middle of the sprite with its translucent edge. During playback, follow the flowing detail and its background coverage.",
  ],
  "Graphics/BezierMesh": [
    "选一个控制点，抬高「控制点高度」，查看周围曲面如何被牵动。保持高度不变再调「细分段数」，比较轮廓从多边形到平滑过渡的过程。",
    "Choose a control point and increase Point height to lift the neighboring surface. Hold its height fixed and adjust Segments to compare a faceted outline with a smoother approximation.",
  ],
  "TessellShader/SnowGround/SnowGround.unity": [
    "点按雪地后拖出一道轨迹，停手观察压痕怎样保留，再从侧面检查凹槽怎样影响受光。",
    "Tap the snow and drag a line. After releasing, look for the lasting groove and view its shading from the side.",
  ],
  "TessellShader/SnowGround2/SnowGround.unity": [
    "点按一处雪面让球在那里压出圆形凹痕，再点另一处，比较留下的印记与球的新位置。",
    "Tap the snow to press a round mark with the ball. Tap a second location and compare the remaining print with the new ball position.",
  ],
  "Shader2D/HSVInPolarCoordinate": [
    "选定同一半径上的两种颜色，沿圆周比较色相变化，再沿半径观察色彩浓度。",
    "Pick two colors at the same radius and follow hue around the circle. Then look outward along a radius to compare color intensity.",
  ],
  "Depth/DepthScan": [
    "播放时盯住前后两个距离不同的表面，比较扫描线抵达两处的先后。暂停在交界处，可以看清亮带的宽度。",
    "During playback, follow the scanning line across surfaces at two different depths. Pause at a boundary to examine the width of the bright band.",
  ],
  "LcL-Tools-Unity/OutlineTools": [
    "在源码里沿一段精灵的透明边界追踪一次取样。相邻像素透明度相同时梯度接近零；再看顶端和底端的颜色关键点怎样给轮廓着色。",
    "In the source, follow a sample on a sprite’s transparent boundary. Equal neighboring alpha values produce nearly zero gradient. Check the top and bottom color keys to see how the outline receives its color.",
  ],
  "shader/SDF/SDF": [
    "从二维形状内沿一条直线看到背景，看看组合形状的外缘在哪里相交或融合，再比较边缘软化的宽度。",
    "Trace from inside a 2D shape into the background. Inspect where the combined outlines meet or merge and compare the softness of their edges.",
  ],
};

const controls: Record<string, string[]> = {
  [coverDissolveSceneKey]: coverDissolveControls,
  "scene/PrefabPainter/PrefabPainter": ["brush-radius", "brush-density"],
  "scene/TexturePainter/PainterBaseUV": ["brush-radius", "brush-strength"],
  "scene/TexturePainter/PainterBaseWorldPos": ["brush-radius", "brush-strength"],
  "Graphics/BezierMesh": ["bezier-height", "bezier-segments"],
  "FilmInterference/SimpleColorRamp": ["_RampOffset", "_Tile"],
  "FilmInterference/SimpleFilmInterference": ["_Distortion", "_Hue"],
  "FilmInterference/LaserMatcap": ["_Blend", "_FresnelPower"],
  "FilmInterference/LaserPBR": ["_FresnelPower", "_LaserBlend"],
  "FilmInterference/LaserPBRFilm": ["_Tile", "_Roughness"],
  "FilmInterference/LaserPBR_Reflect": ["_LaserPower", "_Roughness"],
  "Water/WaterRing": ["_RingWidth", "_BumpPower"],
  "Water/WaterRing2": ["_RingWidth", "_RingBumpScale"],
  "Water/Water_InteractionParticle": ["_RingPower", "_Distortion"],
  "shader/Water/Water_InteractionParticle2": ["_BumpScale", "_FresnelPower"],
  "scene/Water/Water_InteractionParticle2": ["_RingPower", "_FresnelPower"],
  "LcL-Tools-Unity/Debugger": ["_Gamma"],
  "shader/GPUInstance/Grass3": ["_WindNoiseStrength"],
  "OtherShader/WaterBottle": ["_FluidHeight", "_WobbleX"],
  "OtherShader/FlipBook": ["_Angle"],
  "shader/Mask/SphereMask": ["_Hardness"],
  "shader/Depth/DepthScan": ["_ScanValue"],
  "scene/Depth/DepthScan": ["scanValue", "scanLineWidth"],
  "scene/ScreenEffect/Zoom": ["zoomFactor", "size"],
  "scene/ScreenEffect/RadialBlur": ["blurFactor"],
  "ScreenEffect/Mask": ["size", "edgeBlurLength"],
  "ScreenEffect/Mask1": ["size", "edgeBlurLength"],
  "TessellShader/SnowGround": ["_Displacement"],
  "ToonShading/ToonHair": ["_SpecularPower"],
  "ToonShading/YuanShen_Hair": ["_SpecularScale"],
  "ToonShading/ToonOutline": ["_OutlinePower"],
};

const comparisons: Record<string, [zh: string, en: string]> = {
  "FilmInterference/SimpleColorRamp": [
    "这里的颜色顺序由美术渐变贴图指定。若要演示膜厚怎样改变光谱颜色，可对照「三波长薄膜干涉」。",
    "Here the gradient texture supplies the color sequence. Compare Three-Wavelength Thin-Film Interference to study how film thickness changes spectral color.",
  ],
  "FilmInterference/SimpleFilmInterference": [
    "这张材质用噪声扭曲渐变的取样位置。外观有膜厚起伏的感觉，屏幕上的颜色实际来自美术色带。",
    "Noise varies where this shader samples an authored gradient. That gives the appearance of uneven coating thickness while the gradient supplies the actual colors.",
  ],
  "FilmInterference/LaserMatcap": [
    "高光的基本形状在 MatCap 图片中已经画好。要跟随真实场景光源变化的金属粗糙度高光，可对照 PBR 菲涅尔虹彩。",
    "The MatCap image already contains the highlight shape. Compare the PBR Fresnel example for a highlight driven by scene lighting and roughness.",
  ],
  "FilmInterference/LaserPBRFilm": [
    "同系列的 PBR 菲涅尔虹彩偏重正面到侧面的过渡。这个变体用通道遮罩分区，可沿同一曲面重复出现色带。",
    "The Fresnel PBR variant emphasizes the front-to-edge transition. This version uses channel masks to repeat bands across a single curved surface.",
  ],
  "scene/TexturePainter/PainterBaseUV": [
    "UV 拉伸会改变同一个圆形笔触在模型上的宽度。可用世界坐标笔刷对照两种覆盖方式。",
    "Stretched UVs can change the apparent width of a circular stamp. Compare the world-position brush to see how the footprint differs.",
  ],
  "scene/TexturePainter/PainterBaseWorldPos": [
    "画笔半径在三维空间衡量，最终颜色仍写回 UV 纹理。UV 接缝处的扩边负责防止过滤时混入空白。",
    "Radius is measured in 3D space, while the result is still stored in UV texture space. Padding near UV seams helps keep empty texels from bleeding through filtering.",
  ],
  "Water/WaterRing": [
    "波环贴图记录坡度。交互水池的最终画面还要把坡度转换为反射或折射偏移，水下颜色才会随波摆动。",
    "The ripple map stores slope. The interactive pool translates that slope into reflection or refraction offsets, making the colors beneath the surface shift.",
  ],
};

const captions: Record<string, [zh: string, en: string]> = {
  "brush-radius": ["笔刷大小", "Radius"],
  "brush-density": ["数量", "Density"],
  "brush-strength": ["强度", "Strength"],
  "bezier-height": ["控制点高度", "Point height"],
  "bezier-segments": ["细分段数", "Segments"],
  _RampOffset: ["渐变带偏移", "Ramp offset"],
};

export function studyExercise(item: Item, lang: Locale) {
  const family = item.group + "/" + item.name;
  const keys = [item.path.replace(/^Assets\/Scenes\//, ""), item.kind + "/" + family, family];
  const first = <T>(entries: Record<string, T>): T | undefined => {
    for (const key of keys) if (entries[key]) return entries[key];
  };
  const text = (pair: readonly [zh: string, en: string] | undefined) => pair ? translate(pair[1], pair[0], lang) : undefined;
  const parameterNames = first(controls) ?? [];
  return {
    tryIt: text(first(observations)),
    comparison: text(first(comparisons)),
    controls: parameterNames.map(key => {
      const property = item.kind === "scene" ? undefined : item.properties.find(field => field.key === key);
      const label = text(captions[key]) ?? parameterLabel(key, property?.label, lang);
      return { key, label };
    }),
  };
}
