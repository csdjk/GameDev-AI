import { localized, type Locale } from "../language";
import type { Item } from "./index-types";

type Copy = [what: string, use: string, principle: string];
interface Lesson {
  paths: string[];
  zh: Copy;
  en: Copy;
}

const lessons: Lesson[] = [
  {
    paths: [
      "Stencil/3DCardMask/MaskCard.shader"
    ],
    zh: [
      "卡片形状给屏幕上的一片区域写入模板编号，写入动作本身看不见。",
      "为卡框、窗口或传送门划定允许显示内部模型的范围。",
      "绘制卡片时关闭颜色和深度写入，通过深度测试的片元将指定编号写入模板。后续模型可以用同一编号筛选像素。"
    ],
    en: [
      "The card stamps an invisible stencil ID over the pixels inside its shape.",
      "Define the opening in a card, window or portal through which another model can appear.",
      "Color and depth writes are disabled. Card fragments passing the depth test replace the stencil value with the chosen ID, which a later draw can test."
    ]
  },
  {
    paths: [
      "Stencil/3DCardMask/MaskObject.shader"
    ],
    zh: [
      "三维物体只在指定卡片写过模板的屏幕区域显现。",
      "适合制作卡内立体场景，物体转动到卡框外的像素会被裁掉。",
      "物体使用与写入端相同的模板编号，每个片元只有通过相等测试才输出受光颜色。多个卡片可用不同编号隔开。"
    ],
    en: [
      "A 3D object is visible through the part of the screen marked by its card.",
      "Confine an animated miniature scene to a card-shaped aperture.",
      "The object's fragments compare stencil against their assigned card ID. Only matching pixels output shaded color. Separate IDs can identify separate cards."
    ]
  },
  {
    paths: [
      "Stencil/Outline/ShieldOutline.unity"
    ],
    zh: [
      "被前景遮挡的目标区域会被单独标记，并在相机输出上显示醒目的颜色。",
      "适合做遮挡提示，让墙后的目标在指定遮挡物上显现。",
      "障碍物先写模板值 1。目标背面在深度更远且模板等于 1 的位置把值递增到 2，最后的全屏通道只在值为 2 的像素着红色。"
    ],
    en: [
      "The portion of a target behind a foreground obstacle is marked and recolored in the camera output.",
      "Reveal a hidden target through selected obstacles to keep it readable.",
      "The obstacle stamps stencil 1. Occluded target back faces increment matching pixels to 2, and a final fullscreen pass paints only stencil-2 pixels red."
    ]
  },
  {
    paths: [
      "Stencil/Outline/Obstacle.shader"
    ],
    zh: [
      "障碍物以自身纹理和颜色正常显示，同时在覆盖区域留下模板标记。",
      "用于限定哪些墙面能显出后方目标，避免整个场景都参与穿透提示。",
      "着色时模板比较始终通过，通过深度测试的障碍物片元把模板替换为 1，后续目标和后处理据此找出重叠区域。"
    ],
    en: [
      "The obstacle displays its regular tinted texture and marks the pixels it covers in stencil.",
      "Limit which walls can reveal a target behind them.",
      "The stencil comparison always passes. Depth-tested obstacle fragments replace stencil with 1, preparing coverage for the target and final composite."
    ]
  },
  {
    paths: [
      "Stencil/Outline/OutlineObject.shader"
    ],
    zh: [
      "目标先画可见表面，再找出恰好被指定障碍物挡住的背面区域。",
      "用作选择性透视高亮的中间步骤，把被遮挡的目标轮廓交给相机合成。",
      "第二遍剔除正面、关闭深度写入，并要求目标比已存深度更远且模板等于 1。命中的片元输出绿色并将模板递增至 2。"
    ],
    en: [
      "The target draws its visible surface and marks back faces hidden behind a designated obstacle.",
      "Prepare hidden target coverage for a selective through-wall highlight.",
      "A back-face pass disables depth writes and requires both greater depth and stencil 1. Passing fragments draw green and increment stencil to 2."
    ]
  },
  {
    paths: [
      "Stencil/Outline/StencilPost.shader"
    ],
    zh: [
      "最后的相机通道把已标记的遮挡重叠区域变成红色。",
      "将模板写入端和目标遮挡判断的结果显示出来，便于检查对应的屏幕范围。",
      "全屏绘制时只允许模板等于 2 的像素通过。当前片元返回固定红色，因此颜色来自筛选后的覆盖区域。"
    ],
    en: [
      "The final camera pass paints the marked overlap red.",
      "Display and debug the intersection marked by the obstacle and target.",
      "A fullscreen draw accepts only pixels with stencil 2. Its fragment output is solid red, making the selected coverage directly visible."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferStencil/CommandBufferStencil.unity"
    ],
    zh: [
      "只对指定物体覆盖的屏幕区域执行全屏着色，其余场景保持原画面。",
      "适合局部滤镜、选中物体着色，以及验证相机通道能否继承场景模板。",
      "物体绘制时把模板写为 1，命令缓冲在图像特效前复制相机颜色并回写。合成材质只在模板等于 1 的位置输出红色。"
    ],
    en: [
      "A screen effect selectively recolors the pixels occupied by a marked object.",
      "Restrict a filter to selected objects or check that a camera pass can read scene stencil.",
      "The object stamps stencil 1. Before image effects a command buffer copies camera color and draws back to the camera. The composite outputs red only at stencil-1 pixels."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferStencil/StencilWriter.shader"
    ],
    zh: [
      "标记材质一边正常绘制物体，一边把覆盖它的像素登记到模板缓冲。",
      "为后续局部相机特效提供遮罩，即使写入物体自身也需要可见。",
      "它采样主纹理并乘染色，片元通过深度测试时用 Replace 写入模板值 1。这个通道负责标记，后处理负责着色。"
    ],
    en: [
      "A marking material renders the object normally while registering its pixels in stencil.",
      "Create a mask for a later camera effect while keeping the writer itself visible.",
      "The shader samples and tints the main texture. Fragments passing depth replace stencil with 1, leaving the later post pass to recolor the marked region."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferStencil/CommandPostShader.shader"
    ],
    zh: [
      "读取模板的屏幕通道仅在写入器标记过的位置产生一块红色。",
      "适合验证写入器形状、模板编号和通道顺序是否匹配。",
      "全屏片元受模板相等测试约束，参考值为 1。通过测试时直接输出常量红色，其余位置保留相机颜色。"
    ],
    en: [
      "A stencil-reading screen pass colors only the writer's marked pixels red.",
      "Check agreement between the writer's shape, its reference value and camera pass ordering.",
      "The fullscreen pass tests stencil against reference 1. Matching fragments output constant red while unmarked camera pixels retain their color."
    ]
  },
  {
    paths: [
      "CommandBuffer/BlurryRefraction/_BlurryRefraction.unity"
    ],
    zh: [
      "半透明玻璃里的背景既模糊又随表面纹理扭曲，玻璃外的物体保持清楚。",
      "适合磨砂玻璃、冰片或多块共享同一背景抓图的折射表面。",
      "先在天空盒之后复制并降采样背景，交替做水平和垂直模糊。玻璃在自身覆盖区域用法线偏移屏幕坐标，采样这张共享模糊图并染色。"
    ],
    en: [
      "The background viewed through glass becomes blurred and distorted by its surface detail.",
      "Render frosted glass or ice, or reuse one background capture across several refractive surfaces.",
      "After the skybox the background is copied, downsampled and blurred along alternating axes. Glass offsets its screen lookup with a normal map, samples the shared blurred image and tints it."
    ]
  },
  {
    paths: [
      "CommandBuffer/BlurryRefraction/GlassWithoutGrab.shader"
    ],
    zh: [
      "玻璃表面从外部提供的模糊背景图中取色，让背后的纹理看似隔着不平整的介质。",
      "多件磨砂物体可复用一次背景模糊，分别控制各自的扭曲和染色。",
      "法线贴图的横纵分量偏移投影采样坐标，读取命令缓冲提供的背景纹理，再按染色比例与玻璃纹理混合。"
    ],
    en: [
      "The glass samples a supplied blurred background, making the image behind it appear distorted by uneven glass.",
      "Let multiple frosted objects share one blurred background while tuning distortion and tint separately.",
      "The horizontal and vertical normal-map components displace the projected lookup into the command buffer's blurred texture. The sampled color is blended with the glass tint."
    ]
  },
  {
    paths: [
      "CommandBuffer/BlurryRefraction/SeparableBlur.shader"
    ],
    zh: [
      "这是玻璃效果的背景滤波步骤，输入图像会沿一条指定方向变软。",
      "用于给折射、磨砂表面等效果生成可反复采样的低频背景。",
      "每个像素加权采样中心和两侧的邻点，权重随距离减小。调用端依次切换水平与垂直偏移，得到二维模糊。"
    ],
    en: [
      "This filter softens the glass background along one chosen axis per pass.",
      "Prepare a reusable, low-frequency background for refraction or frosted surfaces.",
      "Each pixel gathers the center and symmetrically offset neighbors with decreasing weights. The caller alternates horizontal and vertical offsets to create a two-dimensional blur."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBuffer1/CommandBuffer1.unity",
      "CommandBuffer/CommandBuffer1/CommandBuffer1.shader"
    ],
    zh: [
      "在常规不透明绘制后，用替换材质再画一次目标，使它额外显出纯红色。",
      "适合验证绘制发生在哪个相机阶段，也可作为选中物体着色的基础。",
      "命令缓冲记录 DrawRenderer，并在不透明阶段之后执行。这个额外通道使用固定红色输出，原模型仍由正常流程提交。"
    ],
    en: [
      "A second draw overlays the target in solid red after normal opaque rendering.",
      "Inspect camera draw ordering or build a simple selected-object recolor.",
      "A command buffer records DrawRenderer after the opaque pass. The added draw uses a constant-red material alongside the model's ordinary draw."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBuffer2/CommandBuffer2.unity"
    ],
    zh: [
      "将另一个物体的独立渲染结果实时显示在当前模型的材质上。",
      "适合物体展示屏、图鉴缩略图或需要独立替换材质的画面。",
      "命令缓冲切换到一张离屏纹理，清空后单独提交目标渲染器，再把生成纹理作为展示模型的主贴图。"
    ],
    en: [
      "An isolated rendering of one object becomes a live texture on another model.",
      "Create object monitors, previews or captures that need an optional replacement material.",
      "The command buffer clears an offscreen texture and submits only the designated renderer into it. The display mesh samples that render target as its main texture."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferDepthFiled/CommandBufferDepthFiled.unity"
    ],
    zh: [
      "背景被相机后处理模糊，指定主体保持清晰。",
      "适合需要始终清楚读出角色或展示品的选择性背景虚化。",
      "先将主体排除在普通渲染之外，让背景完成高斯模糊。主体随后在图像特效完成后单独绘制，因此清晰与否由对象选择决定。"
    ],
    en: [
      "The camera blurs the background while a designated foreground subject remains sharp.",
      "Keep a character or featured prop clear against a softened background.",
      "The subject is excluded from the initial draw while the background receives Gaussian blur. A later draw restores that subject after image effects, so focus is determined by object selection."
    ]
  },
  {
    paths: [
      "CommandBuffer/DrawMesh/DrawMesh.unity"
    ],
    zh: [
      "通过一条明确的绘制指令，按给定变换和材质把网格加入相机画面。",
      "适合临时调试几何、程序化标记，或验证无需常规渲染器提交的绘制流程。",
      "用位置、旋转和缩放生成变换矩阵，命令缓冲记录 DrawMesh 并在不透明绘制之后执行。"
    ],
    en: [
      "An explicit draw command inserts a mesh into the camera image using a supplied transform and material.",
      "Draw debug geometry or procedural markers directly at a chosen camera stage.",
      "Position, rotation and scale form the transform matrix. The command buffer records DrawMesh and executes it after opaque rendering."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferBakeTexture/CommandBufferBakeTexture.unity",
      "CommandBuffer/CommandBufferBakeTexture/CommandBufferBakeTexture.shader"
    ],
    zh: [
      "模型图案按 UV 岛展开，像素化采样后的颜色被写到一张独立贴图。",
      "适合导出静态材质效果，或查看 UV 岛边界处是否有漏色。",
      "顶点直接按 UV 排到烘焙图平面，片元将采样坐标量化到方格并乘染色。场景还会对空白边缘进行后续填充。"
    ],
    en: [
      "The mesh pattern is unfolded into UV islands and its pixelated colors are baked to a separate texture.",
      "Bake a material appearance or inspect missing padding around UV island edges.",
      "Vertices place each triangle in its UV layout. Fragments quantize texture coordinates to a grid and apply tint. The scene follows the bake with an edge-padding pass."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferBakeTexture/FixIlsandEdges.shader"
    ],
    zh: [
      "用一张独立 UV 岛遮罩区分已烘焙的有效颜色和岛外空白，为边缘补色。",
      "用于减少双线性过滤或缩小纹理时，岛外背景渗入模型接缝的现象。",
      "判断中心是否位于岛外，再在邻域内仅累计遮罩有效的颜色，以有效样本数归一化后填入空白。"
    ],
    en: [
      "A separate island mask identifies valid baked texels and empty border pixels that need padding.",
      "Reduce background bleeding into seams during bilinear filtering or minification.",
      "For a texel outside an island, the shader accumulates only valid masked neighbors and divides by their count to supply a border color."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferBakeTexture/FixIlsandEdges2.shader"
    ],
    zh: [
      "按背景色识别烘焙图的空白像素，并把附近岛内颜色向外延伸。",
      "适合背景色已知、没有额外 UV 岛遮罩的边缘修补。",
      "只处理接近背景色的中心像素，在 7×7 邻域比较颜色与背景色的距离，用差异最大的邻点填充。岛内原色保留。"
    ],
    en: [
      "Background-colored texels in a bake are padded outward from nearby island colors.",
      "Pad UV islands when the background color is known and no auxiliary island mask is available.",
      "Only texels close to the background value are processed. A 7×7 search chooses the neighbor with the largest color difference from the background, preserving the filled islands."
    ]
  },
  {
    paths: [
      "CommandBuffer/CommandBufferOutline/CommandBufferOutline.unity",
      "CommandBuffer/CommandBufferOutline/CommandBufferOutline.shader"
    ],
    zh: [
      "给指定的一组物体加柔和外轮廓。物体的纹理和光照仍然可见，轮廓只沿外缘延伸。",
      "适合高亮鼠标选中的物体或可交互道具。一起选中的部件会在遮罩中合成一个形状。",
      "命令缓冲用纯色材质把选中的渲染器画入一张遮罩，横向和纵向各做一次模糊。用模糊结果减去原遮罩，给外侧多出的部分着色，再叠加到相机画面上。"
    ],
    en: [
      "A soft contour surrounds a chosen set of renderers while their original textures and lighting remain visible.",
      "Highlight a hovered object or several parts of an interactable prop. Parts that touch in the mask share an outer contour.",
      "A command buffer draws selected renderers into a solid mask. Horizontal and vertical blur spread the mask outward. Subtracting the original silhouette isolates a band that is tinted and added to the camera image."
    ]
  },
  {
    paths: [
      "OutLine/Fresnel/OutLine_Fresnel.unity",
      "OutLine/Fresnel/Outline_Fresnel.shader"
    ],
    zh: [
      "模型表面朝向视线侧面的地方会出现亮边。转动镜头时，亮边沿曲面移动，轮廓的范围仍由原网格决定。",
      "适合让能量护盾、球体或角色的曲面在暗背景上更容易辨认。指数越高，亮带越集中在掠视角。",
      "取视线方向和表面法线的点积，用一减去点积的结果计算幂函数。按这个权重把表面的光照颜色过渡到亮边色。"
    ],
    en: [
      "A rim appears where the surface turns away from the viewer. As the camera moves, the rim travels across the curved surface within the mesh silhouette.",
      "Make the curvature of a shield, sphere or character legible against a dark background. A higher exponent concentrates the rim at grazing angles.",
      "The shader takes the dot product of the view direction and surface normal. A power of one minus that value controls how the lit surface blends toward the rim color."
    ]
  },
  {
    paths: [
      "OutLine/Fresnel_Shield/Fresnel_Shield.unity",
      "OutLine/Fresnel_Shield/Outline_Fresnel_Shield.shader"
    ],
    zh: [
      "被墙遮住的物体会露出一圈随视角变化的亮边，直接看得见的部分保留正常光照。",
      "适合在第三人称游戏里指出墙后角色的位置，同时保留能直接看见的服装和表面细节。",
      "首先正常绘制主体并在可见像素写入模板值 1。第二遍选择深度测试落在遮挡物后面、且模板值不等于 1 的像素，按法线和视线的夹角叠加边缘光。"
    ],
    en: [
      "A view-dependent rim reveals the part of an object hidden behind an obstacle. The visible surface retains its normal lighting.",
      "Keep a character readable behind cover while preserving the clothing and surface detail of any exposed parts.",
      "The lit pass stamps a stencil value of 1 wherever the target is visible. A second pass selects fragments behind existing depth whose stencil differs from 1, then adds rim light using the angle between the normal and view direction."
    ]
  },
  {
    paths: [
      "OutLine/Fresnel_Shield/XRay.unity",
      "OutLine/Fresnel_Shield/XRay.shader"
    ],
    zh: [
      "墙后目标以透视亮边显现，露在墙外的部分显示原来的纹理。",
      "用于隔墙提示队友或目标。被遮住的轮廓可以从场景中辨认，墙面仍然可见。",
      "第一遍用反向深度比较挑出比已有表面更远的片元，再按视线与法线的夹角叠加颜色。随后按普通深度测试绘制带纹理的主体。"
    ],
    en: [
      "A target behind cover shows a glowing X-ray rim. Its exposed parts retain their ordinary texture.",
      "Locate a teammate or objective through a wall while keeping the wall itself visible.",
      "The first pass accepts fragments farther away than the stored scene depth and adds color weighted by the angle between the surface and the viewer. The following textured pass draws normally wherever the target is visible."
    ]
  },
  {
    paths: [
      "OutLine/NormalExpansion/Outline_NormalExpansion.unity"
    ],
    zh: [
      "这个场景对照两种外壳描边的绘制顺序。两者都在模型的外轮廓之外留出一圈实色线。",
      "适合比较硬表面接缝和角色外轮廓，观察扩大网格后，哪些部位会露出或断开。",
      "复制轮廓的绘制遍次，沿顶点法线或预存的平滑方向向外推顶点，仅绘制外壳背面。一种顺序先画主体，用深度挡住外壳内部，另一种先画外壳，再用主体覆盖内部。"
    ],
    en: [
      "The scene compares two draw orders for inverted-hull outlines. Both produce a solid line beyond the original mesh silhouette.",
      "Compare hard surface seams and character contours to see where an expanded shell becomes visible or splits apart.",
      "An extra pass pushes vertices along their normals or stored smooth directions and draws the shell’s back faces. One order uses the previously drawn body’s depth to hide the interior. The other draws the shell first and covers its interior with the body."
    ]
  },
  {
    paths: [
      "OutLine/NormalExpansion/Outline_NormalExpansion.shader"
    ],
    zh: [
      "先画模型，再在它的轮廓外露出放大的背面，从而得到贴着模型的实色描边。",
      "适用于卡通角色和道具。沿平滑方向外扩可减轻几何硬边处因顶点朝不同方向移动而产生的裂缝。",
      "主体先写入深度。第二遍膨胀顶点、剔除正面并关闭深度写入，壳体落在主体后面的片元被遮住，轮廓外侧的背面则显示描边色。"
    ],
    en: [
      "The material draws the body first, then exposes an expanded back-face shell around its silhouette as a solid outline.",
      "Outline a toon character or prop. Expanding along smooth directions can reduce cracks where vertices on a hard edge would otherwise move apart.",
      "The body establishes depth. A second pass expands the vertices, culls front faces and disables depth writes. Existing depth hides the shell behind the body, leaving its colored back faces visible around the silhouette."
    ]
  },
  {
    paths: [
      "OutLine/NormalExpansion/Outline_NormalExpansion2.shader"
    ],
    zh: [
      "先画放大外壳，然后用原始网格盖住中间，只留下边缘的一圈线。",
      "适合比较同一模型在不同绘制顺序下的卡通描边，以及轮廓宽度对细小部件的影响。",
      "第一遍沿顶点方向撑开网格并剔除正面，以描边色绘制背面。第二遍使用原始顶点位置和材质光照绘制主体，盖住外壳与主体重合的区域。"
    ],
    en: [
      "An enlarged shell is drawn before the original body. The body covers its center and leaves a border around the silhouette.",
      "Compare draw orders for toon outlines on the same mesh, or see how outline width changes the readability of small parts.",
      "The first pass expands the mesh and draws its back faces in the outline color. The second pass draws the unexpanded, lit mesh, covering the shell wherever the original body projects."
    ]
  },
  {
    paths: [
      "OutLine/NormalExpansion_Shield/NormalExpansion_Shield.unity",
      "OutLine/NormalExpansion_Shield/Outline_NormalExpansion_Shield.shader"
    ],
    zh: [
      "只在被遮挡的模型外侧显示实色描边。线条的位置来自扩大的几何外壳。",
      "可给掩体后的角色留下清晰剪影。适合想控制线宽、又希望墙面纹理透过剪影内部看见的场景。",
      "主体先把自身投影范围写成模板值 1，深度测试失败处也写入。第二遍画外扩背面，只保留位于遮挡物后面、模板值又不等于 1 的片元，因而只剩原剪影外的一圈。"
    ],
    en: [
      "A solid contour appears around the hidden part of a mesh. Its position comes from an expanded geometric shell.",
      "Trace a character behind cover with a controllable line width while leaving the wall texture visible inside the silhouette.",
      "The body marks its projected footprint with stencil 1 even when its depth test fails. The expanded back-face pass keeps fragments behind the obstacle whose stencil differs from 1, leaving a band just outside the original silhouette."
    ]
  },
  {
    paths: [
      "OutLine/PostProcess/OutLine.unity",
      "OutLine/PostProcess/OutLine_PostProcess.unity",
      "OutLine/PostProcess/OutLine.shader"
    ],
    zh: [
      "按图层给物体画屏幕空间外轮廓。共用一张遮罩的物体投影互相接触时，描边沿组合后的外形延伸。",
      "用一套参数标出同组可拾取物或任务目标。改变模糊半径会改变屏幕上轮廓的宽度。",
      "辅助相机只绘制指定图层，用统一的纯色材质生成剪影。横向和纵向模糊使剪影向外扩展，减去原剪影后给剩余亮带着色，并与场景颜色相加。"
    ],
    en: [
      "A screen-space outline follows objects on selected layers. Objects that touch in the same mask acquire a shared outer contour.",
      "Give a group of pickups or objectives the same highlight. Adjust the blur radius to change the outline width on screen.",
      "An auxiliary camera draws the selected layers with a solid replacement material. Horizontal and vertical blur expand the silhouette. Subtracting its original shape produces a band that is tinted and added to the scene color."
    ]
  },
  {
    paths: [
      "OutLine/PostProcess/OutLine_c.shader"
    ],
    zh: [
      "这个屏幕空间描边变体用一套可改变方向的采样来柔化物体剪影，最后只保留剪影外侧的颜色。",
      "适合学习如何在同一个着色器遍次里切换采样方向，控制选中物体外缘的软硬与宽度。",
      "着色器按传入的方向采样中心及两侧各两个点。两次调用分别水平和垂直模糊，再从模糊图减去清晰遮罩，将差值染色后叠回原图。"
    ],
    en: [
      "This screen-space outline reuses one directional blur to soften a silhouette and color the band that spreads outside it.",
      "Explore how changing the sample direction in a single shader pass controls the softness and width of a selection outline.",
      "A direction parameter places five weighted samples along one line. Running the pass horizontally and vertically softens the mask. The composite subtracts the sharp mask from the blur, tints the excess and adds it to the image."
    ]
  },
  {
    paths: [
      "OutLine/PostProcess_DepthShield/OutLine_DepthShield.unity",
      "OutLine/PostProcess_DepthShield/OutlineShader.shader"
    ],
    zh: [
      "被遮挡的目标会在墙面上显出外轮廓，露在外面的部分保留场景本身的外观。",
      "用于第三人称镜头经过柱子、墙角时指示角色位置。随着遮挡范围改变，描边只跟随仍藏在后方的部分。",
      "单独绘制目标的深度图，按像素与相机的线性深度比较，得到目标落在遮挡物后面的遮罩。模糊该遮罩，再减去目标完整剪影，沿外缘合成描边色。"
    ],
    en: [
      "An outline reveals the hidden portion of a target through a wall. Its exposed portion retains the appearance of the original scene.",
      "Indicate a character behind a pillar or wall corner. The outline follows the changing area of occlusion as the camera moves.",
      "A separate pass records target depth. Comparing it with linear scene depth produces a mask of hidden target pixels. Blurring this mask and subtracting the full target silhouette leaves an outer band to composite over the scene."
    ]
  },
  {
    paths: [
      "OutLine/PostProcess_DepthShield/ObjectDepth.shader"
    ],
    zh: [
      "这张辅助灰度图记录目标可见表面沿相机观察方向的深度。它为后续判断目标被挡住的位置提供依据。",
      "用于遮挡描边的中间计算。查看灰度变化也能判断辅助相机和主相机的深度是否对应。",
      "只渲染目标，把观察空间中的前向深度按远裁剪距离归一化，并写入纹理。相同屏幕位置的场景深度更小时，就有其他表面位于目标前方。"
    ],
    en: [
      "An auxiliary grayscale map records the target surface’s depth along the camera’s viewing axis. Later passes use it to locate hidden portions of the target.",
      "Supply the target-depth input to an occlusion outline. Inspecting the grayscale values helps check whether target and camera depths line up.",
      "The target is rendered in isolation. Its forward eye-space depth is normalized by the far distance and written to a texture. A smaller scene depth at the same pixel means that another surface lies in front of it."
    ]
  },
  {
    paths: [
      "OutLine/EdgeDetection/OutLine_EdgeDetection.unity"
    ],
    zh: [
      "画面中亮度变化大的位置会显出线条。模型轮廓、阴影边界和纹理里的条纹都可能被检测到。",
      "适合做素描风格的全屏效果，或检查哪些明暗边界在当前光照下最醒目。",
      "对每个像素周围的 3×3 区域取亮度，使用 Sobel 算子分别计算水平和竖直梯度。梯度越强，输出颜色越接近设定的描边色。"
    ],
    en: [
      "Lines follow strong changes in image brightness. They can appear on object silhouettes, shadow boundaries and patterns inside textures.",
      "Stylize the frame as a drawing or identify which light-to-dark transitions stand out under the current lighting.",
      "The shader samples a 3×3 luminance neighborhood and applies horizontal and vertical Sobel kernels. Stronger gradients move the output toward the chosen edge color."
    ]
  },
  {
    paths: [
      "Projection/Decal/Decal.unity",
      "Projection/Decal/ProjectorEffect.shader"
    ],
    zh: [
      "把一张图案像投影灯一样铺到接收表面上。移动投影器可以让图案在物体上滑动，接收模型可沿用原有 UV。",
      "适合给地面或道具添加可移动的徽记、指示范围或光斑。一幅图案可以连续跨过不同朝向的面。",
      "对接收网格的顶点计算投影器的观察与投影变换，用透视除法得到取图坐标。按纹理透明度把图案混合到表面上，轻微深度偏移减少重叠闪烁。"
    ],
    en: [
      "A pattern is projected onto receiving surfaces like an image from a slide projector. Moving the projector slides the pattern across the geometry independently of its material UVs.",
      "Place movable emblems, targeting marks or pools of light on a prop or floor. A single pattern can span surfaces with different orientations.",
      "The projector’s view-projection matrix maps each receiver vertex into projector space. Projective texture sampling accounts for perspective, then alpha blending overlays the pattern. A depth offset helps prevent flicker against the receiver."
    ]
  },
  {
    paths: [
      "Projection/ProjectionMatrix/ProjectionMatrix.unity",
      "Projection/ProjectionMatrix/ProjectionMatrix.shader"
    ],
    zh: [
      "使用显式传入的相机矩阵决定整个网格投到屏幕上的位置。模型自身的 UV 和表面图案随几何体一起移动。",
      "可用来核对自定义相机的变换顺序，或观察更改观察方向和投影参数如何影响模型在画面里的形状与位置。",
      "脚本把投影矩阵与观察矩阵的乘积传给材质。顶点先从模型空间变到世界空间，再由这个乘积变到裁剪空间。片元阶段按模型 UV 读取原有纹理。"
    ],
    en: [
      "An explicitly supplied camera matrix determines where the entire mesh projects on screen. Its UVs and surface pattern remain attached to the geometry.",
      "Verify the transform order for a custom camera or see how changes to its view and projection alter the mesh’s position and shape on screen.",
      "A script supplies the product of the projection and view matrices. Each vertex moves from model space to world space and then to clip space using that product. The fragment shader samples the existing texture with the mesh UVs."
    ]
  },
  {
    paths: [
      "Shader2D/OutLine/outLine.unity",
      "Shader2D/OutLine/outline.shader"
    ],
    zh: [
      "给透明背景上的精灵加内描边。线条绘制在图像已有的可见像素上，精灵的透明轮廓和外部尺寸保持一致。",
      "适合给图标、角色立绘或图集里的精灵加选中反馈，避免描边挤出原图边界。",
      "沿上下左右四个方向按设定宽度采样透明度，把四个值相乘。邻近透明区域时乘积变小，当前像素的 RGB 转向描边色，原始透明度继续用于混合。"
    ],
    en: [
      "An inner outline colors existing sprite pixels along a transparent border. The sprite retains its original alpha silhouette and dimensions.",
      "Mark a selected icon, portrait or atlas sprite when the border needs to fit inside its existing footprint.",
      "Four alpha samples are taken at the chosen distance above, below, left and right. Their product drops near transparency, blending the current pixel’s RGB toward the line color while preserving its original alpha."
    ]
  },
  {
    paths: [
      "OtherShader/Mirror/MirrorGroundStencil.shader"
    ],
    zh: [
      "地面同时显示漫反射与立方体贴图反射，并把自身可见范围标记在模板缓冲里。",
      "可用作镜面区域的底材。反射比例控制地面本身的受光与环境倒影之间的平衡，模板值可供后续绘制限定范围。",
      "根据观察方向和世界空间法线得到反射方向，采样立方体贴图，再与带纹理的漫反射混合。通过深度测试的地面片元同时将模板写为 1。"
    ],
    en: [
      "The ground combines diffuse shading with a cubemap reflection and marks its visible footprint in the stencil buffer.",
      "Use it as a base for a mirror surface. The reflection amount balances the lit ground against the environment, and later passes can use its stencil footprint.",
      "The world-space normal reflects the viewing ray into a cubemap. The sampled environment is mixed with textured diffuse lighting. Ground fragments that pass depth testing also replace stencil with 1."
    ]
  }
];

const byPath = new Map<string, Lesson>();
for (const lesson of lessons) {
  for (const path of lesson.paths) {
    byPath.set(`Assets/Scenes/${path}`, lesson);
  }
}

export function maskExplanation(item: Pick<Item, "path">, lang: Locale) {
  const lesson = byPath.get(item.path);
  if (!lesson) return undefined;
  const [what, use, principle] = localized(lesson, lang);
  return { what, use, principle };
}
