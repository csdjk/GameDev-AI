import type { Language } from "../language";
import type { Item } from "./index-types";
import { coverDissolveCopy, coverDissolveSceneKey } from "./cover-dissolve-description";

type Wording = Record<Language, string>;
type Variant = { what?: Wording; use?: Wording; principle: Wording };

// A scene and its shader can share a technique. Use a qualified name or an
// archive ID when identical asset names refer to different implementations.
const variants: Record<string, Variant> = {
  [coverDissolveSceneKey]: coverDissolveCopy,
  "Debugger": {
    what: { en: "The debug material can display a single texture channel or a mesh attribute directly as color.", zh: "调试材质把单独的纹理通道、法线或切线直接显示成颜色。" },
    use: { en: "Diagnose a missing channel, reversed normals or unexpected UVs before inspecting the lighting.", zh: "便于定位通道缺失、法线方向错误、UV 对应异常等问题。" },
    principle: { en: "The Unity source routes a selected surface attribute or texture channel into the pixel color. The web preview exposes Gamma to change how midrange values appear in the compiled output.", zh: "Unity 源码将指定的表面属性或纹理通道送入像素颜色。网页预览开放伽马参数，用来调整中间亮度的显示。" },
  },
  "LcLShaderGUI": {
    what: { en: "This material demonstrates a custom inspector with nested panels, direction controls and dependent parameters.", zh: "这个材质演示可折叠分组、方向输入以及跟随开关显示的参数。" },
    use: { en: "Keep seldom-used controls out of the way while editing materials with many options.", zh: "适合把复杂材质中的低频控件收拢，编辑时只展开当前功能。" },
    principle: { en: "Property attributes mark foldout boundaries, choose a slider or direction widget and tie visibility to a toggle. The demonstration pass samples the base texture.", zh: "属性标记定义分组的起止位置、滑杆或方向控件及条件显示关系，示例的绘制通道负责采样底图。" },
  },
  "LcLShaderGUI2": {
    what: { en: "A larger inspector organizes back-face, shading, outline and multiple material-region controls.", zh: "这个较大型的检查器分组呈现背面、光照、描边和不同材质区域的控件。" },
    use: { en: "Make a character material with many regional settings practical to author and review.", zh: "适合整理角色不同材质区域的高光、发光和阴影控件，方便制作与复查。" },
    principle: { en: "Switches and property attributes show or hide groups and constrain numeric ranges. The sample shader reads the base texture while the editor organizes the declared features.", zh: "控件依据开关和属性标记选择显示组，并限制数值范围。示例绘制通道读取基础纹理，编辑器负责组织声明的功能项。" },
  },
  "ShaderLcLGUI": {
    what: { en: "A sample material uses nested foldouts, a power slider and a light-direction control in its custom editor.", zh: "示例材质在自定义面板中演示嵌套折叠组、非线性滑杆和灯光方向控件。" },
    use: { en: "Design a readable inspector for an effect with several related sets of controls.", zh: "适合为一项包含多个参数组的特效设计易读的材质面板。" },
    principle: { en: "The custom editor reads the attributes on each shader property. Group markers establish nesting, while control-specific drawers edit the corresponding stored values.", zh: "自定义编辑器读取着色器属性标记，由开始与结束标记建立层级，再为方向、区间和纹理调用对应的控件。" },
  },
  "ShaderGUI_Built-in": {
    what: { en: "Unity’s built-in property drawers turn a shader’s parameters into material inspector controls.", zh: "Unity 内置属性控件把着色器里的参数声明呈现为材质检查器。" },
    use: { en: "Expose enumerations, switches, texture fields or render states using standard editor controls.", zh: "可直接用标准控件编辑枚举、功能开关、贴图以及深度、混合等绘制状态。" },
    principle: { en: "Attributes choose the control type. Material properties supply numeric render states and keyword choices, while the example shader samples its main texture.", zh: "属性标记决定控件种类，材质中保存的数值和关键词关联绘制状态或变体，示例着色通道采样主纹理。" },
  },
  "OutlineTools": {
    what: { en: "A compute tool traces changes in a texture’s alpha and colors the resulting border with a vertical gradient.", zh: "计算工具沿纹理透明度的变化生成轮廓线，再为轮廓施加垂直渐变。" },
    use: { en: "Bake colored outlines into icons or sprites with an existing alpha silhouette.", zh: "适合给有透明剪影的图标、精灵图烘焙带渐变的描边。" },
    principle: { en: "Each thread scans neighboring alpha values with horizontal and vertical weights. Their combined gradient controls the blend, and color and opacity keys are interpolated at the current height.", zh: "每个线程对周围像素的透明度按横、纵方向加权，合并两个方向的变化决定描边覆盖，再沿高度插值颜色与透明度关键点。" },
  },
  "OtherShader/ScreenCapture": {
    what: { en: "A rippling mesh displays a copy of the scene that was already drawn behind it.", zh: "起伏的网格显示已绘制的场景画面。" },
    use: { en: "Study framebuffer capture for screens, projections and stylized surfaces that reuse the current view.", zh: "可用于理解如何给投影面、屏幕和风格化表面复用当前画面。" },
    principle: { en: "A grab pass copies the current framebuffer. The vertices oscillate with radial distance and time, while the fragment stage reads the copy in the mesh’s UV coordinates.", zh: "先捕获当前帧缓冲，再按顶点到原点的距离和时间计算高度起伏，最后以网格自身的纹理坐标采样捕获的画面。" },
  },
  "002_EdgeDetection": {
    what: { en: "A screen-space edge filter can show the outlines alone or over the original image.", zh: "屏幕空间边缘检测可以把轮廓覆在原图上，也可以切换为纯色背景上的线稿。" },
    use: { en: "Inspect silhouettes and image contrast or produce a graphic line-art view.", zh: "可检查剪影和画面对比度，也适合制作线稿化的场景表现。" },
    principle: { en: "Sample a 3×3 pixel neighborhood, convert colors to luminance, then apply horizontal and vertical Sobel weights. Edge strength mixes the line color into either the scene or a flat background.", zh: "采样周围 3×3 像素，转换为亮度后分别按水平和垂直 Sobel 核加权。边缘强度决定线色覆盖，背景可在原图和纯色间混合。" },
  },
  "002_EdgeDetectionAdd": {
    what: { en: "The overlay variant places colored lines at luminance edges while retaining the underlying scene image.", zh: "叠加版在亮度剧烈变化处画出彩色边线，边线之间仍保留原图。" },
    use: { en: "Accent details in an existing frame and adjust how strongly the lines show through.", zh: "可为现有画面强调轮廓和纹理交界，再单独控制描线的可见程度。" },
    principle: { en: "Two Sobel gradients over nine luminance samples determine the line mask. The pass mixes line color into the source and blends that composite back according to the effect strength.", zh: "对九个亮度采样计算横纵 Sobel 梯度作为边线遮罩，将线色混入原图，再由强度控制叠加结果。" },
  },
  "Test/InterleavedGradientNoise": {
    what: { en: "Interleaved gradient noise assigns a stable gray value to each screen pixel in a fine interleaved pattern.", zh: "交错梯度噪声给每个屏幕像素分配稳定的灰度，近邻之间呈细小交错图案。" },
    use: { en: "Use the values as dither thresholds or sampling offsets to break up coherent bands.", zh: "可作为抖动阈值或采样偏移，帮助把规则条带分散为细粒度误差。" },
    principle: { en: "A fixed linear combination of pixel coordinates and fractional arithmetic yields repeatable thresholds without a noise texture.", zh: "对像素坐标做固定线性组合并取小数部分，在无需噪声纹理的情况下获得可复现的阈值。" },
  },
  "Test/rand": {
    what: { en: "This noise view maps a coordinate hash to a speckled pattern of brightness.", zh: "随机值视图将坐标散列映射成细碎的明暗变化。" },
    use: { en: "Inspect the scale, repetition and spatial correlation of a procedural noise source.", zh: "便于检查程序噪声的尺度、重复纹理和坐标相关性。" },
    principle: { en: "Scaled coordinates feed a deterministic hash. Each position produces a repeatable pseudorandom value that is displayed as color.", zh: "坐标经缩放后输入确定性的散列函数，相同位置始终给出同一个伪随机数，再将数值显示为颜色。" },
  },
  "Shader2D/Fog": {
    what: { en: "A two-dimensional fog layer varies the apparent density over a sprite over time.", zh: "二维雾层把随时间变化的密度覆盖在一张精灵图上。" },
    use: { en: "Add a mist overlay to a 2D scene, backdrop or interface.", zh: "适合二维场景的雾幕、背景薄雾或 UI 气氛层。" },
    principle: { en: "Animated noise sets the local fog amount. Density controls its contribution within the original sprite footprint.", zh: "用随时间变化的噪声求局部雾量，以雾密度控制颜色混合，仍然使用原图的二维覆盖范围。" },
  },
  "OtherShader/airflow": {
    what: { en: "Scrolling texture detail on a card creates a narrow streak that reads as moving air.", zh: "气流材质让细长纹理沿面片流过，形成运动方向明确的速度线。" },
    use: { en: "Add directional streaks to dashes, beam shells and vortices.", zh: "可给冲刺、能量束外围或旋转气流增加方向提示。" },
    principle: { en: "Time and speed advance the texture coordinates. The tinted sample is alpha-blended with the scene.", zh: "用时间和速度移动纹理坐标，以纹理颜色、染色与透明混合叠到场景中。" },
  },
  "ScreenEffect/Zoom": {
    what: { en: "A patch of the screen magnifies the background around a chosen center with a soft boundary.", zh: "镜头中出现一块局部放大区，放大中心附近的背景细节，边缘平滑过渡。" },
    use: { en: "Build a magnifier, targeting aid or localized visual accent.", zh: "可做放大镜、瞄准辅助或强调某个屏幕位置。" },
    principle: { en: "Aspect-corrected distance gives a soft circular weight. Inside that region the lookup coordinates move toward the center, enlarging the source image.", zh: "按宽高比修正像素到中心的距离，计算半径内的软遮罩，遮罩越强就让 UV 越向中心靠近，然后读取原图。" },
  },
  "OtherShader/PerlinNoiseMirror": {
    what: { en: "A mirror band breaks up and fades at its edge as scrolling noise deforms its appearance.", zh: "镜面条带受滚动噪声扰动，反射边缘随时间破碎并淡出。" },
    use: { en: "Shape wet-ground highlights and stylized reflection boundaries.", zh: "适合潮湿地面和风格化的倒影边缘。" },
    principle: { en: "Scaled noise coordinates scroll over time. Noise brightness and distance falloff control the reflection region and its opacity.", zh: "分别缩放、滚动噪声坐标，再用其亮度和距离衰减控制反射区域及混合透明度。" },
  },
  "Matcap/MatcapReflection": {
    what: { en: "This reflection material indexes a MatCap with directions relative to a chosen center.", zh: "这张反射材质按像素相对指定中心的方向采样 MatCap，形成围绕中心变化的外观。" },
    use: { en: "Create a curved-looking window or reflection whose apparent center can be placed by the artist.", zh: "适合制作中心位置可控的玻璃窗或弧面反光假象。" },
    principle: { en: "Subtract the center from the position, normalize and transform the direction into view space. Its horizontal and vertical components index the capture texture.", zh: "由位置减去中心得到方向，归一化并转入观察空间，将其水平、垂直分量映射为材质捕捉纹理的坐标。" },
  },
  "LearnShader/004_refraction": {
    what: { en: "Environment refraction looks up a cubemap in a bent viewing direction to imitate transmission through a curved surface.", zh: "环境折射用改变后的视线方向读取立方体贴图，使曲面仿佛透出弯折的环境。" },
    use: { en: "Shade crystals, lenses and transparent decorations in a mostly static environment.", zh: "适合静态环境中的水晶、透镜或透明装饰。" },
    principle: { en: "The incident view vector, normal and refraction ratio determine the refracted direction. A cubemap lookup supplies the transmitted environmental color.", zh: "用入射方向、法线和折射比求折射方向，沿该方向采样环境立方体，再按透射权重与材质受光合成。" },
  },
  "TessellShader/Player": {
    what: { en: "This is the lit material of the object interacting with the snow surface.", zh: "这是接触雪地的物体材质，用常规受光表面呈现留下足迹的主体。" },
    use: { en: "Inspect the object that makes a track separately from the deforming snow receiver.", zh: "用于分清压痕的发出者与接受形变的雪地，也可独立检视接触物的反光。" },
    principle: { en: "Texture and tint set the object's base color. Metallic and smoothness control lighting, while the ground records impacts in a separate mask pass.", zh: "底图与颜色形成表面底色，金属度和光滑度控制光照响应。足迹记录在地面的独立遮罩通道。" },
  },
  "TessellShader/SnowFall": {
    what: { en: "The snowfall pass gradually replenishes the accumulation stored in a snow-track texture.", zh: "降雪通道让已经记录的积雪痕迹逐渐恢复，形成重新积雪的过程。" },
    use: { en: "Let old tracks fade as fresh snow covers the surface.", zh: "适合让旧轨迹随时间消退，模拟落雪覆盖。" },
    principle: { en: "The pass samples the previous mask and changes its stored value according to time and snowfall, feeding the result back to snow shading.", zh: "采样原有遮罩，按时间与降雪量改变储存值，将结果反馈到后续雪面着色。" },
  },
  "scene/SDF/SDF": {
    what: { en: "This scene generates a distance texture from an input silhouette.", zh: "距离场生成示例将一张图像转为描述轮廓内外距离的纹理。" },
    use: { en: "Compare binary contours with continuously sampled distances for outlines and feathered edges.", zh: "可对比原始二值轮廓与可连续采样的距离结果，制作描边或软边。" },
    principle: { en: "The source shape defines a boundary. Distances to that boundary are computed on the image grid, signed and encoded for display.", zh: "由输入形状确定边界，沿纹理网格求到边界的最近距离，将符号和距离编码后再显示。" },
  },
  "DepthIntersectionHighlight": {
    what: { en: "A thin colored band appears where a surface approaches the opaque geometry behind it.", zh: "物体与背景几何相接近时显出一条窄色带，接触位置因而更明显。" },
    use: { en: "Mark shield contacts, shorelines or particles approaching the ground.", zh: "常用于护盾碰墙、水岸或特效粒子与地面的接触提示。" },
    principle: { en: "Compare the linear depth of the current fragment with the scene behind it. A small gap blends an intersection color into the surface.", zh: "分别求当前片元和其后场景的线性深度，深度差小于指定宽度时把交界颜色混入表面。" },
  },
  "CoverDissolve": {
    what: { en: "An occluding surface dissolves locally to reveal a target that would otherwise be hidden.", zh: "当物体挡住关注目标时，一片区域逐渐溶解，为镜头打开观看窗口。" },
    use: { en: "Keep a character visible through foliage or nearby foreground architecture.", zh: "用于第三人称摄像机穿过树冠或建筑前景时维持目标的可见性。" },
    principle: { en: "A distance or occlusion weight modulates a noise threshold. Obstructing fragments are clipped and a narrow band near the threshold colors the cut edge.", zh: "将遮挡判定或距离权重与噪声阈值结合，在需要让出的像素上裁剪颜色，并给阈值附近的轮廓着色。" },
  },
  "ColorGradation": {
    what: { en: "Continuous lighting is quantized into a small set of bright, intermediate and dark bands.", zh: "连续的明暗被分成一组有限色阶，使表面出现边界清晰的亮面、半影和暗面。" },
    use: { en: "Art-direct a small set of shadow shapes for cartoon characters and props.", zh: "适合需要固定明暗形状的卡通角色或道具。" },
    principle: { en: "Two thresholds partition the normal-to-light response into three chosen colors. Transition softness determines how sharply the bands meet.", zh: "将法线与灯光的角度值和两个阈值比较，在三个预设颜色间过渡，平滑度控制色阶交界的软硬。" },
  },
  "WaterRing": {
    what: { en: "The ripple normal pass describes the local slope of a wave for use by another water material.", zh: "独立的水波法线环只描述水面倾斜的方向，可作为其他水面材质的扰动输入。" },
    use: { en: "Drive pool reflections and refraction with a localized low-cost ripple source.", zh: "适合用低成本的局部波源驱动池面反光与折射。" },
    principle: { en: "Radial distance from the contact point is compared with an expanding crest radius. Soft slopes on either side produce a normal disturbance.", zh: "计算纹素到接触中心的径向距离，用随生命周期向外增大的峰值半径和柔和边带生成环形法线扰动。" },
  },
  "WaterRing2": {
    what: { en: "The second ripple material shades the wave itself, revealing the changing reflection at grazing angles.", zh: "第二种水波环同时显示水体颜色和局部波纹，能直接看到掠射方向的反光变化。" },
    use: { en: "Overlay a visibly shaded ripple on a separate water surface.", zh: "适合将涟漪作为透明叠层放在现有水面上。" },
    principle: { en: "Combine the radial crest slope with scrolling normals, sample the refracted scene and environment with the perturbed normal, then blend the result.", zh: "将径向环的坡度与流动法线叠加，按所得法线取样折射背景与环境反射，再以透明混合写出。" },
  },
  "ViewSampleTexture": {
    what: { en: "View-space sampling anchors a texture lookup to the view rather than the mesh's ordinary surface coordinates.", zh: "视图采样让纹理与观察空间关联，移动相机时图案在表面呈现投影般的变化。" },
    use: { en: "Inspect camera-space projection, scale and distortion independently of the mesh UV layout.", zh: "适合观察镜头空间投影、缩放和扰动对屏幕图案的影响。" },
    principle: { en: "View-space position provides the lookup coordinates. Tiling, offset and distortion modify them before the texture is sampled.", zh: "由观察空间的位置形成取样坐标，再施加平铺、偏移与扰动，从二维纹理读取最终颜色。" },
  },
  "Shader2D/UI-Disolve": {
    what: { en: "A UI image dissolves outward from a chosen center with a noisy colored transition.", zh: "界面图片以指定中心为起点分解，边缘有受噪声扰动的彩色过渡。" },
    use: { en: "Animate card removal, panel reveals and transitions inside a UI mask.", zh: "适合卡牌消失、弹窗揭示和受 UI 裁切约束的转场。" },
    principle: { en: "Distance from the center and noise determine the threshold. A layered tint marks the edge while the UI stencil test restricts coverage.", zh: "用像素到中心的距离和噪声构造溶解阈值，给边带分层着色，并遵守 UI 的模板测试。" },
  },
  "FastVolumeLight-ObjectSpace": {
    what: { en: "This light volume is evaluated in object space, giving a transformed proxy mesh a soft luminous interior.", zh: "在物体局部空间计算的光体积会随代理网格变换，截面内明亮、边缘柔和。" },
    use: { en: "Attach a luminous volume to a moving or scaled object.", zh: "用于将光团绑定在可移动、可缩放的模型上。" },
    principle: { en: "Transform the camera ray into object space and find its visible segment within the volume. The midpoint's radial distance sets the falloff, and scene depth limits the segment.", zh: "把相机射线变到局部空间求出光体积内的可见线段，以线段中点到中心的距离计算径向衰减，并按场景深度限制可见段。" },
  },
  "FastVolumeLight-WorldSpace": {
    what: { en: "This soft light volume measures distance and falloff in world space.", zh: "世界空间的光团按场景距离计算衰减，亮度集中在光体积中心。" },
    use: { en: "Place light volumes using scene units and compare their behavior with locally scaled volumes.", zh: "适合按场景单位对齐光团半径，并比较局部空间与世界空间缩放的差别。" },
    principle: { en: "Intersect the view ray with the world-space volume, limit it by scene depth, then shade by the midpoint's distance to the light center and the chosen edge softness.", zh: "在世界坐标中求视线穿过光体积的区段，利用场景深度截断，按区段中点到光心的距离和边缘软度调节亮度。" },
  },
  "OtherShader/wave": {
    what: { en: "A series of concentric ripples changes a flat image, exposing the relation between amplitude and wavelength.", zh: "图案从中心向外出现环形起伏，可在固定纹理上观察振幅与波长。" },
    use: { en: "Use it for a water drop, an impact or a concentric lens distortion.", zh: "适合水滴、冲击和镜头扰动等环形纹理效果。" },
    principle: { en: "Use distance from the UV center as the sine phase, scale by amplitude and radial falloff, then offset the vertical coordinate before sampling.", zh: "由 UV 到中心的距离计算正弦，乘上摆幅和范围衰减，将结果加到竖向取样坐标后读取原图。" },
  },
  "Shader/FrameTest": {
    what: { en: "The frame test supplies a lit, normal-mapped surface for comparing a draw with other frame events.", zh: "帧测试材质使用带法线和高光的表面，便于把一次绘制与帧中的其他事件对照。" },
    use: { en: "Inspect bound surface, normal and specular inputs during a captured draw.", zh: "用于帧调试时检查纹理、法线和高光输入是否在目标绘制中生效。" },
    principle: { en: "The base sample is tinted and the perturbed normal changes diffuse and specular lighting, exposing input differences on a fixed object.", zh: "底图乘染色得到底色，扰动法线改变漫反射与高光贡献，使输入差异可以在一个固定物体上观察。" },
  },
  "DepthSelf": {
    principle: { en: "Interpolate the surface's camera-space depth across its triangles and display it in grayscale. Only the mesh being drawn contributes to this pass.", zh: "在顶点阶段求表面沿相机前向的距离，插值到片元并显示为灰度。颜色只来自正在绘制的对象。" },
  },
  "DepthTexture": {
    principle: { en: "Sample the camera depth texture in screen coordinates and linearize it with the camera parameters before displaying it as grayscale.", zh: "在屏幕坐标采样相机深度纹理，以相机的近远裁剪参数线性化深度，再把结果写为灰度。" },
  },
  "DepthScan": {
    principle: { en: "Linearize scene depth and compare it with a moving scan distance. Tint only the pixels that fall within the chosen band.", zh: "将屏幕深度线性化，取它与随时间移动的扫描距离之差。只对差值落入指定宽度的像素叠加颜色。" },
  },
  "ReconstructPositionInvMatrix": {
    principle: { en: "Combine screen UV and depth into homogeneous clip coordinates. Apply the inverse view-projection matrix and divide by w to recover the world position.", zh: "重建时把屏幕 UV 与深度补成齐次裁剪坐标，乘逆观察投影矩阵，再除以 w 回到三维世界位置。" },
  },
  "ReconstructPositionViewPortRay": {
    principle: { en: "Interpolate the camera ray passing through the pixel, scale it to the linear eye depth, then add the camera's world position to recover the surface point.", zh: "先插值出穿过当前像素的相机射线，再按线性眼空间深度缩放，最后加上相机世界位置。这样无需为每个片元重复通用矩阵求逆。" },
  },
  "LearnShader/learnShader1": {
    principle: { en: "The materials evaluate diffuse response, specular reflection or opacity under the same lighting. Matching subjects and camera isolate the differences between shading models.", zh: "各材质在相同光照下分别计算法线点积、镜面反射或透明度。保持主体和相机一致，画面差异便来自着色模型。" },
  },
  "001_Diffuse_vertex": {
    principle: { en: "Calculate a clamped normal–light dot product at each vertex, then interpolate the resulting lighting across the triangle. Coarse meshes can show broad or misplaced transitions.", zh: "在顶点处计算归一化法线与光线的点积并夹到非负，再插值得到面内亮度。较少的顶点会使明暗边界偏粗。" },
  },
  "002_Diffuse_fargment": {
    principle: { en: "Interpolate normals first, then normalize and evaluate the light dot product for each fragment, allowing detail finer than the vertex spacing.", zh: "先将法线插值到每个片元，再归一化并计算与光线的点积。明暗变化可以比网格的顶点间距更细。" },
  },
  "003_Diffuse_fargment_half": {
    principle: { en: "Remap the per-pixel normal–light dot product with 0.5 × N·L + 0.5. The backlit side retains a broad gradient.", zh: "逐像素计算 N·L 后用 0.5 × N·L + 0.5 重映射到零至一，使背光侧仍保留缓和的亮度变化。" },
  },
  "004_Specular_vertex": {
    principle: { en: "Evaluate a powered reflection–view dot product at each vertex and interpolate the intensity. A tight highlight can fall between all three vertices.", zh: "在顶点求反射光方向与视线的点积并取光泽次幂，最后插值亮度。亮斑小于三角形时可能完全错过顶点。" },
  },
  "005_Specular_fargment": {
    principle: { en: "For each fragment, reflect the light around the interpolated normal and raise its alignment with the view direction to the gloss exponent.", zh: "每个片元用插值法线求光线反射方向，再与视线点积并取幂。移动镜头时亮斑可平滑穿过三角形内部。" },
  },
  "006_Specular_fargment_BlinnPhong": {
    principle: { en: "Normalize the sum of the light and view directions to obtain the half vector, then exponentiate its dot product with the normal to set the highlight width.", zh: "将光线与视线相加并归一化得到半角向量，对法线与半角向量的点积取幂来控制高光宽度。" },
  },
  "BumpedDiffuse": {
    principle: { en: "Decode the normal map in tangent space and use the perturbed normal for diffuse lighting. The original geometry still determines the silhouette.", zh: "从法线贴图解码切线空间法线，用它计算漫反射。凹凸改变明暗，模型外轮廓仍由原网格决定。" },
  },
  "BumpedSpecular": {
    principle: { en: "The sampled normal enters both diffuse and specular lighting. Fine grooves in the map can break up or shift the highlight.", zh: "采样凹凸法线后同时参与漫反射与镜面项计算，细小沟纹因此会切割或移动高光。" },
  },
  "NormalMapTangentSpace": {
    principle: { en: "Decode the tangent-space normal and express lighting and view vectors in the tangent frame before evaluating shading.", zh: "解码法线纹理，在每个顶点的切线基中表达光线与视线，再在同一切线空间计算受光。" },
  },
  "NormalMapWorldSpace": {
    principle: { en: "Transform the sampled tangent-space normal into world space using the tangent, bitangent and geometric normal, then shade with world-space lighting vectors.", zh: "将法线贴图读出的切线法线经切线、副切线、法线组成的基变到世界空间，再与世界光向量求光照。" },
  },
  "CalculateNormal": {
    principle: { en: "Cross the horizontal and vertical screen derivatives of world position and normalize the result to recover the geometric face normal.", zh: "取世界位置在屏幕横向和纵向的导数，做叉积并归一化，得到与三角面一致的几何法线。" },
  },
  "Dissolve": {
    principle: { en: "Compare noise against the dissolve threshold and discard fragments below it. Raising the threshold enlarges the gaps and advances the surviving boundary.", zh: "把噪声样本与溶解进度比较，低于阈值的片元被裁掉。连续调整进度会扩大缺口并移动留下的边界。" },
  },
  "DissolveEdgeColor": {
    principle: { en: "Clip noise values below the threshold and tint a narrow interval immediately above it. Edge width and overall dissolve progress are independent.", zh: "裁掉噪声低于阈值的片元，再将刚超过阈值的一段涂成边缘色，边缘宽度独立于溶解进度。" },
  },
  "DissolveEdgeColorBlend": {
    principle: { en: "Normalize surviving noise by the edge width. Interpolate two edge colors inside the band and use the original texture outside it.", zh: "将噪声超过阈值的量除以边带宽度，带内在两种边缘色之间插值，带外直接取原始贴图。" },
  },
  "DissolveEdgeColorBlend1": {
    principle: { en: "A normalized noise difference first mixes two edge tints, then blends that edge result back into the base texture for a continuous transition.", zh: "先用归一化的噪声差混合两种边色，再将边带逐渐混回底图，使边缘至表面的过渡连续。" },
  },
  "DissolveEdgeColorBlendAlphaParticle": {
    principle: { en: "Extra vertex data supplies each particle's dissolve threshold and edge tint. Surviving fragments keep the source opacity and particle color so individual particles can fade independently.", zh: "从粒子的附加顶点数据读取各自的溶解阈值和边缘颜色。片元裁剪后保留原图透明度与粒子颜色，所以粒子可独立退场。" },
  },
  "DissolveEdgeColorBlendFromPoint": {
    principle: { en: "Combine normalized distance from an origin with a noise threshold. Color the surviving boundary from a ramp so erosion radiates outward from the chosen point.", zh: "把表面到起始点的距离归一化，与噪声阈值共同控制裁剪。保留边缘通过色带查色，于是烧蚀从一点向外推进。" },
  },
  "008_alphaTestBothSided": {
    principle: { en: "Disable backface culling and apply the same alpha cutoff on both sides, preserving holes when the card turns over.", zh: "关闭背面剔除并在两面执行相同 alpha 阈值，薄片翻到背面仍保留镂空轮廓。" },
  },
  "002_AlphaTestWithShadow": {
    principle: { en: "Apply the same alpha cutoff to the visible pass and the shadow caster so holes in the leaf also read as holes in its shadow.", zh: "可见表面与投影通道使用相同的 alpha 阈值，裁掉的叶片间隙在阴影图中也会透光。" },
  },
  "008_alphaBlendBothSided": {
    principle: { en: "Blend the translucent sheet's back and front faces so both sides contribute when viewed through one another.", zh: "分别处理透明薄片的背面和正面，以相同透明度混合，可从两侧看见半透明表面。" },
  },
  "008_alphaBlendZWriteMat": {
    principle: { en: "Write mesh depth before the color pass, then alpha-blend the surface to reduce unwanted self-overlap on a transparent object.", zh: "先只写网格深度，再用透明度混合表面颜色，限制同一物体前后表面的错误叠加。" },
  },
  "007_rampTexture": {
    principle: { en: "Use the normal–light angle to index a one-dimensional ramp that supplies diffuse color, then add the specular response.", zh: "用法线与光方向的夹角作为一维纹理坐标，让查到的色带决定漫反射明暗，再叠加镜面高光。" },
  },
  "LearnShader/003_reflection": {
    principle: { en: "Reflect the view direction around the normal to sample an environment cubemap, then blend it with surface diffuse according to reflectivity.", zh: "以视线对法线的反射方向采样立方体环境贴图，使用反射系数混合环境色与表面漫反射。" },
  },
  "LearnShader/005_Fresnel": {
    principle: { en: "Weight surface color against cubemap reflection with the normal–view angle, increasing the reflected contribution at grazing angles.", zh: "按法线与视线的夹角调节表面色和环境反射之间的权重，掠射区域的反射贡献变大。" },
  },
  "LearnShader/Refraction_Reflection_Fresnel": {
    principle: { en: "The samples look up the same environment along reflected and refracted directions. A third material weights reflection by viewing angle, so the surfaces respond differently as the camera moves.", zh: "分别用反射和折射方向读取环境立方体，另一种材质用法线与视线的夹角调节反射强度。三个表面随相机移动产生不同响应。" },
  },
  "ReflectionLocalCubemap": {
    principle: { en: "Intersect the reflected ray with a local bounding box and sample the cubemap from its capture center toward that hit point to improve reflection parallax inside a room.", zh: "让反射射线与局部环境的包围盒求交，从立方体贴图的捕获中心朝交点取样，以减轻室内墙面反射随位置漂移。" },
  },
  "ReflectionUnity": {
    principle: { en: "Sample the scene reflection probe along the reflected direction. Roughness selects a blurrier environment level and the mask limits the affected surface.", zh: "按反射方向采样场景提供的反射探针，粗糙度选择较模糊的环境层级，遮罩限制受影响的表面区域。" },
  },
  "InteriorMapping2DAtlas": {
    principle: { en: "Intersect the view ray with a virtual room, then remap the hit into a room atlas cell. Room count and maximum depth control the apparent layout.", zh: "用视线在虚拟房间盒中求交，将命中的位置映射到房间图集单元。房间数量和最大深度决定可见布局。" },
  },
  "InteriorMappingCubeMap": {
    principle: { en: "Treat the window as a room entrance, intersect the view ray with its walls and sample a room cubemap in the resulting direction. Rotation and tiling orient the pattern.", zh: "以窗面为虚拟房间入口，根据观察方向求盒壁交点，沿对应方向采样房间立方体贴图，可旋转或平铺房间朝向。" },
  },
  "008_Scrolling": {
    principle: { en: "Offset horizontal UVs at different rates for the base and detail layers. Combining their samples creates relative movement on stationary geometry.", zh: "以两种速度分别移动底层和细节层的水平 UV，再合成两次采样。在没有移动模型的情况下，两层产生相对运动。" },
  },
  "OtherShader/Rotation": {
    principle: { en: "Rotate vertices around the chosen axis before projection. The silhouette changes while the original UVs stay attached to those vertices.", zh: "顶点在投影前绕指定轴按角度旋转，轮廓随之改变，表面的 UV 仍跟随原顶点。" },
  },
  "RotateUV": {
    principle: { en: "Translate UVs to the pivot, apply a 2D rotation, translate back and sample. The mesh vertices and its outer border remain fixed.", zh: "先将 UV 移到旋转中心，应用二维旋转后移回，再在新坐标读取纹理。网格顶点与外边框保持固定。" },
  },
  "uvScaleShader": {
    principle: { en: "Modify the base texture's lookup coordinates with a distortion amount, changing pattern density and shape on a stationary surface.", zh: "依据扰动量改变底图的取样坐标，使固定表面上图案的密度和形状发生变化。" },
  },
  "uvShader": {
    principle: { en: "Read the base map at fixed UVs and the ripple layer at time-offset UVs, then add the samples to create drifting detail.", zh: "底图使用固定 UV，波纹叠层使用随时间平移的另一组 UV，两次采样相加形成漂移的细节。" },
  },
  "vertexAnim": {
    principle: { en: "Displace vertices with time and position before projection and retain the original texture coordinates, allowing the silhouette itself to animate.", zh: "顶点在投影前按时间和自身位置偏移，着色仍使用原纹理坐标，因而轮廓会跟着运动。" },
  },
  "vertexAndUvAnim": {
    principle: { en: "Time drives both vertex offset and texture-coordinate changes, combining a moving silhouette with texture flow.", zh: "将时间同时用于顶点偏移和纹理坐标变化，使轮廓变形与表面图案流动共同出现。" },
  },
  "BoxMask": {
    principle: { en: "Subtract the box half-size from absolute local coordinates, measure the outside distance and use the falloff width to soften the boundary.", zh: "由局部坐标到盒体半尺寸的各轴差值求出盒外距离，衰减宽度将硬边变成连续遮罩。" },
  },
  "SphereMask": {
    principle: { en: "Compare the distance to the sphere center with its radius and apply a hardness transition. The visible cross-section changes as the volume intersects the mesh.", zh: "计算采样点到球心的距离，与半径比较后应用硬度过渡，因此截面会随球与模型的相对位置改变。" },
  },
  "UniversalMask2D": {
    principle: { en: "Raise absolute centered coordinates to a roundness-dependent power, varying the shape between round and rounded-square, then shape the edge softness.", zh: "在中心两侧分别计算坐标的绝对值与幂次，用圆度参数在近圆形与圆角方形之间过渡，再控制边缘软度。" },
  },
  "Water_InteractionParticle": {
    principle: { en: "Store surface coordinates and time at each contact, then perturb the scrolling normals with the expanding wave slope. This version also samples a separate ripple texture, bending the view of the pool floor.", zh: "在接触处记录水面坐标与发生时间，由扩散波的坡度扰动流动法线。第一种方案还采样单独的波纹纹理，折射的池底随波峰改变。" },
  },
  "Water_InteractionParticle2": {
    principle: { en: "The surface and contact rings are shaded in separate layers. The water samples scrolling normals and the refracted background while the overlay introduces an expanding local normal disturbance.", zh: "水面着色与交互环分开叠绘。水面采样流动法线和折射背景，环形叠层在接触附近产生随半径扩张的法线变化。" },
  },
  "CartoonWater": {
    principle: { en: "The difference between scene and surface depth separates shallow water, deeper water and shorelines. Scrolling noise breaks the foam into patches before composition.", zh: "用相机深度与水面深度之差区分浅水、深水和岸边区域，利用滚动噪声裁出断续泡沫，再合成浅深水色。" },
  },
  "StylizedWater": {
    principle: { en: "Displace surface vertices with waves of different amplitudes, frequencies and phases. Derivatives recover the deformed normals for depth- and view-dependent shading.", zh: "用多组振幅、频率和相位累加波形来移动水面顶点，利用导数求形变后的法线，并依深度与观察方向着色。" },
  },
  "shader/Water/Water": {
    principle: { en: "Scroll wave normals at different rates to perturb the screen refraction lookup and reflected direction, then combine the background, environment and water tint.", zh: "以不同速度滚动波纹法线贴图，扰动屏幕折射坐标与反射方向，随后混合背景、环境和水面颜色。" },
  },
  "Water2": {
    principle: { en: "Directional waves with controllable amplitude and wavelength displace the vertices. Moving bump normals add finer variation to the reflections.", zh: "用方向、振幅和波长参数移动水面顶点，再叠加流动凹凸法线，使波峰轮廓与细尺度反射都在变化。" },
  },
  "MaskEffect": {
    principle: { en: "Correct radial distance for aspect ratio and turn radius and edge width into a circular weight. Multiply the original color by this weight to darken the exterior.", zh: "先按画面宽高比校正到中心的距离，再以半径和边缘宽度求圆形权重。将它乘在原图颜色上，圆外逐渐压暗。" },
  },
  "MaskEffect1": {
    principle: { en: "Center, radius and feathering define a soft circular mask that composites the camera image with a base texture.", zh: "由屏幕中心、半径和羽化宽度计算软圆遮罩，在原相机画面和底图之间按此权重合成。" },
  },
  "MaskEffect2": {
    principle: { en: "Compute a radial transition around a chosen center, then combine a mask texture with a base texture so content and influence area can be controlled separately.", zh: "先计算指定中心周围的距离渐变，再在遮罩纹理和底图之间合成，纹理内容与作用范围可分别设置。" },
  },
  "MaskEffect3": {
    principle: { en: "Read alpha from a mask texture and multiply the source image by it. Painted transparency defines arbitrary silhouettes and suppresses the output.", zh: "直接读取遮罩贴图的 alpha 通道并乘原图颜色。复杂轮廓由贴图决定，透明区域抑制输出。" },
  },
  "ScreenEffect/clickWave": {
    principle: { en: "Use the click as the wave origin, correct radial distance for aspect ratio and apply a time-varying sinusoidal offset to nearby color lookups.", zh: "以点击位置为波心，按屏幕宽高比修正径向距离，把随时间变化的正弦扰动施加到附近的颜色采样坐标。" },
  },
  "ScreenEffect/waterWave_L": {
    principle: { en: "Limit a sine-driven horizontal image offset to the narrow band between the current crest radius and its width. Increasing the radius propagates the band outward.", zh: "只扰动当前波峰半径与波宽界定的窄区间，以正弦波在水平方向偏移原图取样。半径递增，波带向外传播。" },
  },
  "Shader2D/Distortion": {
    principle: { en: "Scroll a noise texture and scale its components into horizontal and vertical offsets for the sprite's own UV coordinates.", zh: "滚动噪声纹理，从其分量取得水平和竖直方向的偏移，仅改变精灵自身的取样坐标。" },
  },
  "GeometryShader3": {
    principle: { en: "Compute a face normal and translate all three vertices of the triangle along it. A per-face random factor separates the surface into irregular fragments.", zh: "为每个三角面计算统一的面法线，再沿它移动该面的三个顶点。逐面的随机系数使模型表面像碎片一样散开。" },
  },
  "GeometryShader4": {
    principle: { en: "Generate a tip above each triangle center along the face normal. Join the three edges to that tip to form a pyramid whose height responds to length and strength.", zh: "求三角面的中心，沿面法线生成一个尖端，将三条原边分别连接到尖端形成三角锥。长度和强度决定突起的高度。" },
  },
  "Geometry_hair": {
    principle: { en: "Create a tip from the face center and extend the new faces along the normal, retaining root UVs for the hair texture. Each input triangle provides a strand base.", zh: "从输入面心生出尖端，沿面法线拉长新面，保留根部 UV 以采样毛发颜色。每个原三角形都成为一簇短毛的基底。" },
  },
  "Geometry_particl": {
    principle: { en: "Use triangle centers as particle positions, retaining averaged UVs and per-face variation. Draw textured primitives scaled by the particle size.", zh: "取三角面的中心作为粒子位置，并为其保留平均 UV 与逐面变化值，按粒子尺寸显示纹理图元。" },
  },
  "InteriorMapping": {
    principle: { en: "A view ray passing through the window intersects a virtual room box. The hit selects a wall and lookup position. The scene compares atlas and cubemap representations.", zh: "穿过窗面的观察射线与虚拟房间盒求交，交点决定可见的墙和取样位置。本场景并列演示二维房间图集和立方体贴图两种储存方式。" },
  },
  "ScreenEffect/BoxBlur": {
    principle: { en: "Read the center plus eight surrounding colors in texel-sized steps and average all nine equally. A broader footprint softens small edges.", zh: "以一个像素步长读取中心及周围八个方向的颜色，将九个样本等权混合。取样半径越大，小尺度边缘越软。" },
  },
  "003_GaussianBlur": {
    principle: { en: "Split the 2D Gaussian into two 1D passes. In each direction, combine the center and two symmetric sample pairs with decreasing weights.", zh: "把二维高斯拆成两个一维通道，沿水平和竖直各读取中心与两对邻点，按对称权重相加。" },
  },
  "ScreenEffect/gaussBlur": {
    principle: { en: "Weight the center and two neighboring sample pairs along a selected direction. Repeating the pass or changing its axis expands the filter footprint.", zh: "沿指定方向取中心和两对相邻纹素并加权求和，重复或改变采样方向即可扩展模糊范围。" },
  },
  "ScreenEffect/Bloom": {
    principle: { en: "Extract highlights using a luminance threshold, filter the extracted image and add the tinted halo back to the source. Dark inputs contribute little to the halo.", zh: "先按亮度阈值从源图提取亮点，再对提取结果滤波。最终将着色后的光晕加回原图，暗区不会直接成为光源。" },
  },
  "BloomMobile": {
    principle: { en: "Filter four neighboring samples for bright content, broaden the halo with lower-resolution filter passes and add it back to the image at the chosen strength.", zh: "从四个邻近位置取样并进行亮部筛选，用后续低分辨率滤波扩大光斑，最后按强度把结果与原图相加。" },
  },
  "RadialBlur": {
    principle: { en: "Accumulate image samples along the line between a pixel and the blur center. The shorter displacement near the center keeps it sharper than the periphery.", zh: "沿像素与模糊中心之间的方向多次读取原图并合成。中心附近的采样位移小，画面外侧拉伸更明显。" },
  },
  "LearnShader/001_BrightnessSaturationAndContrast": {
    principle: { en: "Scale source brightness, interpolate between luminance and color to set saturation, then adjust contrast around middle gray while preserving coverage.", zh: "对原图乘亮度系数，由亮度标量与原色之间的插值控制饱和度，再围绕中灰调整对比，最后保留原图覆盖度。" },
  },
  "ColorSpace": {
    principle: { en: "Transform sampled values according to the selected encoding. Midtones differ between nonlinear display codes and linear light, making an incorrect conversion visible.", zh: "根据所选颜色编码转换纹理采样的数值。中间灰在非线性显示值和线性光强之间并非一比一，对照图可直接看出差别。" },
  },
  "FastVolumeLight": {
    principle: { en: "Intersect the camera ray with the light volume and limit the visible segment using scene depth. Distance from the light center and falloff parameters produce a soft volume with few samples.", zh: "让相机视线与光体积相交，以场景深度限制可见范围，并根据到光心的距离与衰减参数生成软亮度。该近似可用较少采样表现体积感。" },
  },
  "PBR_Custom_Reflect_Cube": {
    principle: { en: "Read a custom environment cubemap along the reflected direction. Roughness sets the clarity of the environment reflection, which is combined with direct PBR lighting.", zh: "用反射方向读取自定义环境立方体，粗糙度控制环境反光的清晰程度，再与材质的直接光照合成。" },
  },
  "SimpleMatcap": {
    principle: { en: "Transform the unit normal into view space and remap its XY components to zero-to-one coordinates. The sampled MatCap supplies the captured shading.", zh: "把单位法线变到视空间，将 XY 分量映射到零至一的坐标范围。用这对坐标读取材质捕捉图并乘染色。" },
  },
  "Lighting/PointLight": {
    principle: { en: "These swatches derive the incoming direction from a light position and show its direct contribution. The paired materials expose differing highlight responses under the same light.", zh: "这些样片以光源位置计算入射方向，在灯的覆盖范围内显示直接受光。两个材质的高光响应可在同一光源下对照。" },
  },
  "shader/Lighting/PointLight": {
    principle: { en: "Derive local illumination from the world position and point light, then combine the base texture with light attenuation and surface orientation.", zh: "按世界位置和光源的位置计算局部光照，采样底图并结合光源距离衰减与表面朝向。" },
  },
  "PointLight2": {
    principle: { en: "Derive light and view vectors at the fragment and shape the specular lobe with a shininess exponent. Moving the camera or light shifts the highlight.", zh: "从片元位置求光向量与视向量，用光泽指数调整镜面亮斑。移动光源或镜头会改变亮斑位置。" },
  },
  "PointLight3": {
    principle: { en: "A base pass supplies the main lighting. An additive pass contributes an additional light with its distance attenuation.", zh: "基础通道给出主要光照，附加通道用加法叠入额外灯光，并读取它的距离衰减。" },
  },
  "JFAVisualize": {
    principle: { en: "Read the propagated seed or distance texture and use the distance threshold to reveal contours at equal distance from the boundary.", zh: "从已经传播好的最近种子或距离纹理取样，用距离阈值将等距轮廓显示出来，从而检验跳跃传播结果。" },
  },
  "TextureSDF": {
    principle: { en: "Read a previously generated distance texture and locate the shape at its zero contour. A narrow transition around the contour softens the boundary.", zh: "读取预先生成的距离纹理，以零等值线确定图形边界，并在边界两侧用一个窄区间柔化过渡。" },
  },
  "shader/SDF/SDF": {
    principle: { en: "Evaluate 2D analytic distance functions from center and size, combine the distance values for several shapes, and shade their zero contours with a controlled edge width.", zh: "中心、尺寸等参数进入二维解析距离函数，组合不同形状的距离值，再以零等值线和边缘宽度对轮廓着色。" },
  },
  "OtherShader/RayMarching": {
    principle: { en: "Generate a view ray per pixel and advance through the 3D field by the estimated distance to its nearest surface. At a hit, nearby distance differences estimate the normal.", zh: "逐像素建立观察射线，在三维距离场中以当前位置到最近表面的估计距离作为步长；命中后由邻近距离的变化估算法线。" },
  },
  "PainterBaseUV": {
    principle: { en: "Use the mesh UV at the pointer hit to define brush radius and falloff in UV space, then composite pigment into the previous paint texture.", zh: "从指针射线命中点取得模型 UV，以 UV 距离计算笔刷半径和软硬度，将笔色与之前保存的颜色混合回纹理。" },
  },
  "PainterBaseWorldPos": {
    principle: { en: "Rasterize the mesh into its UV atlas while interpolating world position. Each texel uses distance to the world-space brush center as its contribution.", zh: "把模型绘制到 UV 图集时仍插值世界位置。每个纹素按它到世界空间笔心的距离决定权重，再写回颜色。" },
  },
  "DistanceBasedTessell": {
    principle: { en: "Choose edge subdivision density from camera distance. Nearby surfaces gain vertices, distant surfaces lose them, and adjacent patches use compatible edge counts.", zh: "根据相机到表面的距离选择每条边的细分密度。近处提供更多顶点，远处逐步减少，共享边采用兼容的分段数。" },
  },
  "TessellDemo1": {
    principle: { en: "Barycentrically subdivide input triangles with the chosen tessellation factor. Higher factors produce more vertices and smaller faces.", zh: "使用设定的细分因子对输入三角形进行重心插值，生成小面后再进行绘制，因子越高生成的顶点越多。" },
  },
  "FloorShader": {
    principle: { en: "Sample the track mask to mix snow and ground textures and govern vertex displacement. Deeper impressions reveal more of the substrate.", zh: "采样受压遮罩，在雪与地面两种颜色、纹理之间混合，同时用遮罩控制顶点位移。压得越深，底层材质越明显。" },
  },
  "DrawTexture": {
    principle: { en: "Map contact points into snow-mask UVs and accumulate soft stamps over the previous texture. The ground shader reads this mask as depression strength.", zh: "将接触位置映射到积雪遮罩的 UV，将柔和笔印累积到原有纹理。地面着色器随后按遮罩读取深浅。" },
  },
  "PathDrawing": {
    principle: { en: "Combine the current stamp with the previous track texture, then feed the result into the next update. Repeated contacts build continuous tracks.", zh: "用当前接触笔印与上一帧的轨迹纹理合成新的遮罩，再在下次更新时读取这份结果，得到连续压痕。" },
  },
  "626f74928aede7549953dc6119b9aefa": {
    principle: { en: "Wheel contact points stamp a dynamic texture along their paths. The ground reads the track depth to blend snow with soil and displace its subdivided surface into ruts.", zh: "车轮接触点沿路径在动态纹理中盖章。地面读取压痕深度来混合雪和底土，并通过细分与位移塑造凹槽。" },
  },
  "4b449c130700e5342a37535330c60f2c": {
    principle: { en: "Draw moving contact regions into a track mask and combine with the previous frame. Mask depth, snow height noise and neighboring gradients control ground displacement and shading.", zh: "将移动物体的接触区域绘入轨迹遮罩，并与上一帧合成。地表把遮罩、积雪高度噪声和附近纹素的梯度用于位移和明暗。" },
  },
  "energyBallCenter": {
    principle: { en: "Time-varying noise mixes the central and glow colors. Separate draw layers let the luminous core read at a different intensity from the outer pattern.", zh: "内核按时间采样噪声并混合中心色和辉光色。独立的绘制层使亮核与周围流纹具有不同强度。" },
  },
  "energyBallSurface": {
    principle: { en: "Moving noise controls the shell's tint and transparent coverage. With the core visible behind it, the surface pattern travels over the brighter center.", zh: "流动噪声控制球壳的颜色和半透明覆盖率；与内核同时显示时，表面的纹路会绕亮核滑动。" },
  },
  "energyBallBack": {
    principle: { en: "Blend an animated transparent color layer behind the orb, adjusting the covered region and speed to frame its outer edge.", zh: "在能量球后方叠加随时间变化的透明色层，控制区域大小和速度以衬托球体外沿。" },
  },
  "energyColumn": {
    principle: { en: "Advance phase along the beam coordinates and vary alpha with a repeating pattern or noise so the outer column appears to flow along its axis.", zh: "沿柱体纹理坐标推进相位，用重复纹路或噪声改变透明度，使光柱外层看起来沿轴向流动。" },
  },
  "energyColumnCenter": {
    principle: { en: "Shape the beam core with center and edge colors. Scrolling noise modulates its brightness and the glow range controls the surrounding halo.", zh: "以中心色和边缘色构建柱内发光部分，同时滚动噪声调制亮度并控制包围它的光晕宽度。" },
  },
  "energyColumnWhite": {
    principle: { en: "Map animated noise into multiple bright tints, shape the glowing transition by extent and intensity, then blend it with the other energy layers.", zh: "将随时间变化的噪声映射到多级亮色，再用范围、辉光颜色和强度塑造发光过渡，以透明通道与其他能量层合成。" },
  },
  "GuiPaiQiGong": {
    principle: { en: "Render the orb core, shell, beam and airflow cards as separate layers. Independent scrolling, colors and opacity define the charged center and forward burst.", zh: "将球心、球壳、柱形光束和气流面片分别绘制，用各层的时间滚动、颜色和透明度塑造蓄力核心与向前喷射的轮廓。" },
  },
  "ShadowMapCreator": {
    principle: { en: "Render casters from the light's viewpoint into a shadow target, recording nearest depth information for later receiver visibility tests.", zh: "将投影物从光源视角绘制到阴影目标，记录对后续接收表面可见性测试有用的最近深度信息。" },
  },
  "ShadowReceiver": {
    principle: { en: "Transform each receiving fragment to light projection coordinates, compare against the shadow data and attenuate surface lighting by the resulting visibility.", zh: "将片元变换到光源的投影坐标，与阴影目标中的信息比较，并用可见性对表面光照进行衰减。" },
  },
  "6e08e332e9a872449a04844f85f821ec": {
    principle: { en: "Intersect rays with the crystal surfaces and change direction according to the normal and refractive index. Absorption and reflection shape the color within the gems.", zh: "在晶体形状的表面求交后，依据法线和折射比改变追踪方向，并用材质吸收与反射参数塑造宝石内部的颜色。" },
  },
  "0bf59114febadc7488648a168cb02e84": {
    principle: { en: "Pack vertices, indices and transforms from several meshes into ray-query data. Compare hit distances, shade the nearest triangle and continue with reflected rays.", zh: "将多个模型的顶点、索引与变换组织为射线可查询的数据。比较命中距离后为最近三角面着色并继续反射查询。" },
  },
  "b318e34212d8e6948a27be05c9cdfbd6": {
    principle: { en: "A plane and capsule provide fixed geometric references. Their surface colors and projected silhouette reveal the depth and projection relationship as the camera moves.", zh: "平面与胶囊体提供稳定的几何参照，平面上的模型剪影和表面颜色随观察方向呈现可比较的深度与投影关系。" },
  },
  "cc2ecf57ff3098041a2d27f3892a376d": {
    principle: { en: "Project the sphere into the view and shade its visible fragments with the bound material. Its continuous curvature reveals changes in surface color and lighting.", zh: "将球面顶点投影到屏幕，在可见片元处应用物体材质。球形的连续曲率便于辨认表面颜色和受光转折。" },
  },
};

const shared: Record<string, string> = {
  "OtherShader/screenCaptrue": "OtherShader/ScreenCapture",
  "Shader2D/fog": "Shader2D/Fog",
  "Matcap/SimpleWindow": "Matcap/MatcapReflection",
  "OcclusionDissolve": "CoverDissolve",
  "SimpleColorGradation": "ColorGradation",
  "ObjectDepth": "DepthSelf",
  "ReconstructPositionViewPortRay2": "ReconstructPositionViewPortRay",
  "DepthReconstructWorldCoordinates2": "ReconstructPositionViewPortRay",
  "Depth/Test": "ReconstructPositionViewPortRay",
  "ReflectionLocal": "ReflectionUnity",
  "LearnShader/uvAnimation": "008_Scrolling",
  "OtherShader/RotationVertex": "OtherShader/Rotation",
  "SpaceWarps": "uvScaleShader",
  "scene/Water/Water": "Water2",
  "ScreenEffect/Mask": "MaskEffect",
  "DistortionSelf": "Shader2D/Distortion",
  "LearnShader/GaussBlur": "003_GaussianBlur",
  "ScreenEffect/GaussianBlur": "ScreenEffect/gaussBlur",
  "LearnShader/BrightnessSaturationAndContrast": "LearnShader/001_BrightnessSaturationAndContrast",
  "ConvertColorSpace": "ColorSpace",
  "DrawShaderUV": "PainterBaseUV",
  "DrawShaderWorldPos": "PainterBaseWorldPos",
  "energyColumnBlack": "energyColumn",
  "halfSphere": "energyColumnWhite",
  "ShadowCaster": "ShadowMapCreator",
};

export function studyVariant(item: Item) {
  for (const key of [item.id, item.kind + "/" + item.group + "/" + item.name, item.group + "/" + item.name, item.name]) {
    const entry = variants[key] ?? variants[shared[key]];
    if (entry) return entry;
  }
}
