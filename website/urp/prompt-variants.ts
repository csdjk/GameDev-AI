import type { Text } from "../catalog/data";

type Variant = [
  methodEn: string,
  methodZh: string,
  checkEn: string,
  checkZh: string,
];
const furDragEn = " On a draped cloth, raycast a left mouse press onto the base mesh. Pull a soft patch in the view plane. Use fixed steps to constrain edges and both diagonals, separate folds and keep the fabric above the floor and outside its support. On release let gravity, damping and a weak restoring force settle the folds. Share positions and updated normals across all shells, anchor markings in rest space and reserve background drag for rotation.";
const furDragZh = "若使用悬垂绒布，鼠标左键以射线拾取底布，在视平面内牵动一小片布面，影响随距离衰减。用固定步长约束网格边长和两条对角线，分离相碰的褶皱并处理地面和支撑球碰撞。松手后靠重力、阻尼和弱回复力回落。各层共享形变后的顶点和法线，斑纹固定在原始布面，拖动空白处旋转模型。";
// A scene and its matching material can share the same visual algorithm.
const variants: Record<string, Variant> = {
  "stocking:0": [
    "On an upright capsule leave the top quarter bare and add a dark ribbed welt just below it. Cross two diagonal thread patterns in UV space, filtering each with screen derivatives. Attenuate a warm base by exp(−fiber density / (0.12 + 0.86 × abs(N·V))) and light the yarn with a soft highlight.",
    "直立胶囊上方约四分之一留出暖色底材，下接深色罗纹收边。用两组斜向 UV 纹交织成纱网，逐组用屏幕导数滤波。底材透过率取 exp(−纱线密度 / (0.12 + 0.86 × abs(N·V)))，纱线带柔和高光。",
    "The base shows through the front and darkens at the sides. With zero coverage the weave and welt disappear together.",
    "正面透出底色，两侧变深。覆盖率为零时，纱网和收边同时消失。",
  ],
  "hex:0": [
    "Choose the nearest center in two staggered lattices with a 1 to √3 period. Use the hexagon edge distance to cut a cyan channel and an inset groove around each dark steel plate. Tilt the normal along the nearest edge for a bevel and filter the boundaries with screen derivatives.",
    "在周期比为 1 比 √3 的交错双格网中选择最近格心。按六边形边距在深色钢板之间绘制青色发光缝，在板内压一圈细槽。将法线沿最近边的外法向偏转形成倒角，用屏幕导数平滑边界。",
    "Increasing the effect widens the lit seams without opening gaps at three-way junctions. The bevel catches light as the camera moves.",
    "提高强度会拓宽发光缝，三边交点保持连通。移动镜头能看到倒角上的高光变化。",
  ],
  "shafts:0": [
    "Place a warm luminous sphere behind narrow slats and project its center and radius to the screen. Integrate 18 jittered brightness samples along each ray inside that disc. Reject depths in front of the sphere, apply decay and fade the rays with distance. On tap, move the light along a camera-facing plane at its current depth.",
    "把暖色发光球放在窄栅条后，将球心和半径投影到屏幕。每条射线只在光盘范围内做 18 次带固定抖动的亮度采样，剔除球体前方的深度，按距离衰减后叠加。点按时让光源在原深度的朝向相机平面上移动。",
    "The slats cut dark gaps in continuous shafts. Moving the source changes their direction without repeated rings around the light.",
    "栅条在连续光束间切出暗缝，移动光源时射线方向随之改变，光源周围没有成圈的重影。",
  ],
  "green:0": [
    "Read the rendered color texture at the current pixel and write (0,G,0).",
    "同坐标读取场景颜色，写出 (0,G,0)。",
    "A red input square becomes black; a green square retains its original brightness.",
    "纯红色块变黑，纯绿色块保持原亮度。",
  ],
  "green:1": [
    "Apply the channel mask to the completed HDR scene color before the final display transform.",
    "在最终显示变换前，对合成完毕的 HDR 场景执行通道遮罩。",
    "The entire rendered frame shares one green response, including shaded objects and the floor.",
    "包括主体暗面与地板在内的整幅画面都只保留绿色响应。",
  ],
  "lookdev:0": [
    "Use one fixed rig and arrange material samples with clearly distinct roughness values.",
    "固定灯组，陈列不同粗糙度的材质样本。",
    "The reflected softbox widens continuously across the roughness series.",
    "软箱反射沿粗糙度样本序列逐渐展宽。",
  ],
  "lookdev:1": [
    "Arrange reflective samples facing the same environment and give the camera room to travel around them.",
    "在同一环境光下布置反射样本，为环绕镜头留出空间。",
    "A reflected light panel moves consistently across the curved samples as the camera orbits.",
    "环绕时，灯板在各个曲面上的反射随视角一致移动。",
  ],
  "lookdev:2": [
    "Use a key and fill to expose diffuse falloff and keep each sample's lighting direction consistent.",
    "用主光、补光展示漫反射衰减，保持各样本受光方向一致。",
    "Lit and shadow sides stay recognizable when comparing the samples from the side.",
    "从侧面比较时，各样本的亮面和暗面仍可区分。",
  ],
  "cloudshell:0": [
    "Render 30 transparent copies of a sphere or a cloud mesh, displacing along its normals by up to one tenth of a model unit. As the shells expand, reduce opacity by layer depth, the view-normal angle and moving 3D noise.",
    "沿球体或云模型的法线向外偏移约 0.1 个模型单位，共绘制 30 个透明壳层。通过层深、视线与法线的夹角和流动的三维噪声衰减外层透明度。",
    "The bright edge fades into a broad blue-grey shadow through the middle of each lobe.",
    "每个云瓣的亮边经过连续过渡进入宽阔的蓝灰阴影。",
  ],
  "cloudshell:1": [
    "Render 30 normal-offset shells from a cloud mesh. Threshold volume noise against a cutoff rising from 0.103 to 1 with squared layer depth; add a blue rim and a stepped lighting boundary.",
    "沿云模型法线绘制 30 层。用壳层深度平方将三维噪声阈值从 0.103 提高到 1，叠加蓝色轮廓和阈值化受光。",
    "A broken, stippled shell extends beyond the bright core. Orbiting reveals a blue rim on the shaded side.",
    "亮云心外侧可见断续壳层，环绕时能在背光边缘看到蓝色轮廓。",
  ],
  "cloudshell:2": [
    "Group rounded lobes at different heights and use two filtered thresholds for bands of light. Add a view-dependent silver lining.",
    "将大小不同的云瓣按高低错开，用两条平滑阈值划分明暗色阶，沿掠射角加一圈可调节的亮边。",
    "A crisp divide follows the lobe curvature and stays attached to it during orbit.",
    "明暗分界清晰并沿云瓣曲率弯折，环绕时附着在云体上。",
  ],
  "volume:0": [
    "Intersect a view ray with the cloud bounds, march density front to back and composite scattering using remaining transmittance.",
    "求视线和云体边界的交段，沿该段从前往后积分密度，用剩余透射率累加散射。",
    "Dense centers occlude rear samples, while edges stay translucent through camera movement.",
    "移动镜头时云心遮住后侧采样，边缘保持半透。",
  ],
  "volume:1": [
    "Use a 64³ texture with distance in red, density in green and light transmission in blue. Integrate front to back, skip empty space by the red distance and shade with the precomputed blue channel.",
    "用 64³ 体纹理的红、绿、蓝通道分别存距离、密度和光照透射率。沿视线前向积分，用距离跳过空区，用预烘焙透射率计算云体明暗。",
    "Rotate around the opaque sphere and the cloud. Check the cloud silhouette from multiple sides and vary density to see the sphere through its edges.",
    "环绕云体和实心球检查各方向的轮廓，降低密度时可透过云缘看到球体。",
  ],
  "volume:2": [
    "Bake density into a 32³ volume, sample the bounded view ray and sum density times step length; show the optical-depth integral as grayscale.",
    "将密度烘入 32³ 体纹理，在射线与边界交段内按步长积分密度，将光学深度总量显示为灰度。",
    "Longer paths in dense cloud yield larger gray values and empty rays return zero.",
    "浓云内路径越长灰度越大，没经过云体的射线返回零。",
  ],
  "coords:0": [
    "Unproject the sampled depth into world space, then multiply by the selected mesh's inverse model matrix before encoding XYZ.",
    "从深度反投影到世界空间，再乘主体的逆模型矩阵，把物体空间 XYZ 编码为颜色。",
    "The same point on a rotated or translated mesh retains its object-space color.",
    "移动或旋转模型后，同一模型点保留其物体空间颜色。",
  ],
  "coords:1": [
    "Unproject UV and depth with the inverse projection matrix and divide by W; visualize camera-space XYZ.",
    "用逆投影矩阵反投影 UV 与深度，除以 W，再可视化视空间 XYZ。",
    "Moving the camera changes the encoded depth of a fixed mesh point.",
    "相机前后移动时，固定网格点编码出来的深度随之变化。",
  ],
  "coords:2": [
    "Assemble the clip-space vector from UV and depth, multiply by inverse view-projection and divide by W.",
    "从 UV 和深度组成裁剪空间向量，乘逆视图投影矩阵，除以 W 得到世界坐标。",
    "Orbiting leaves the RGB pattern anchored to the world-space geometry.",
    "环绕镜头时坐标颜色固定在世界几何体上。",
  ],
  "coords:3": [
    "Unproject the four far-plane corners, interpolate their view rays across the screen and scale each by linear eye depth before transforming to world space.",
    "反投影远平面四角，在屏幕上插值视线，按线性眼空间深度缩放后变换到世界空间。",
    "Coordinates agree at screen center and corners without a visible seam along the diagonal.",
    "屏幕中心与四角重建一致，两三角形对角线上无接缝。",
  ],
  "coords:4": [
    "Construct the viewing direction for each pixel from camera geometry. Scale linear eye depth by the inverse cosine to the forward axis before adding the camera position.",
    "由相机几何求逐像素视线，线性眼深除以视线与前向点积，再沿视线偏移相机位置。",
    "A flat wall remains planar at wide field of view, including the side edges.",
    "宽视场下，侧边与中心重建的墙体仍在同一平面上。",
  ],
  "coords:5": [
    "Reconstruct the world point from sampled depth and the homogeneous view ray, explicitly handling its normalization and the far background.",
    "由深度和齐次视线求世界点，显式处理射线归一化以及远平面背景。",
    "Near and distant surfaces have consistent XYZ color channels under zoom, and empty pixels retain the background.",
    "缩放时远近表面的世界坐标色带连续，空像素保留背景。",
  ],
  "glint:0": [
    "Tile tangent-space micro-normals, combine them with the geometric normal, derive hue from 1−N·V and gate the spectrum using a Blinn–Phong exponent of 46 and a per-cell sparkle radius.",
    "平铺切线空间微法线，与几何法线叠加，由 1−N·V 得到色相，并以 46 次幂的半程向量高光和每格不同的闪点半径控制光谱亮度。",
    "The dark surface shows angular flashes whose hue changes with view direction.",
    "深色表面出现由视角决定的闪光，色相随镜头移动而变化。",
  ],
  "glint:1": [
    "Evaluate the four nearest cells on a 104×72 UV grid; weight each disk with a hashed GGX lobe. Show view-dependent rainbow and fixed random color on the two specimens.",
    "在 104×72 UV 网格中评估相邻四格的圆点和哈希 GGX 高光，分别展示随视角变化的彩虹色与单元固定随机色。",
    "Different colored specks coexist in one frame; freezing animation preserves their hue.",
    "一帧内可以同时看到多色闪点，暂停后各自色相稳定。",
  ],
  "fur:0": [
    "Start with an opaque undercoat. Draw 22 shells from roots to tips with depth writes. Give each hair a stable jittered UV center, length and tint. Project a comb direction onto the local tangent plane, curve neighboring tips into locks with a warped UV field and apply gravity and wind. Shorten and darken the pile in creases. Taper the cross sections, filter their edges using screen derivatives and blend the tips. Light the dyed fibers with a directional sheen and cool rim. Stripe intensity blends from a solid dye to amber and cream markings." + furDragEn,
    "先绘制不透明底绒，再从毛根到毛尖逐层绘制 22 层壳体并写入深度。用固定的 UV 随机种子确定每根毛的位置、长度和色差。将梳理方向投影到局部切平面，用扭曲的 UV 场让相邻毛尖聚成小束，叠加重力和风。褶皱深处的绒毛更短、更暗。向毛尖收细截面，用屏幕导数柔化边缘，按覆盖率混合。根据毛丝方向计算光泽，叠加冷色轮廓光。斑纹强度从纯色绒面过渡到琥珀与奶白相间的斑纹。" + furDragZh,
    "The dense base fully covers the object while the outer layers reveal the silhouette of individual hairs.",
    "根部完整覆盖主体，外层轮廓能看到分散毛丝。",
  ],
  "fur:1": [
    "Draw an opaque undercoat and batch 22 shells as instances of one mesh. Set height to (instance index + 1) / 22. Share jittered UV roots, lengths and tints. Comb the pile along the surface, gather tips into locks with a warped UV field and add wind and gravity. Blend tapered cross sections from roots to tips with depth writes. Apply the base tint, adjustable amber stripes, root shadows and grazing sheen." + furDragEn,
    "绘制不透明底绒，再将 22 层外壳作为同网格实例批量绘制。以（实例序号 + 1）/ 22 计算高度。各层共享随机偏移的 UV 毛根、长度和色差。让绒毛顺着表面倒伏，用扭曲的 UV 场让毛尖聚成小束，叠加重力和风。从根到梢收细截面，按覆盖率混合并写入深度。底色上叠加可调的琥珀斑纹、毛根遮蔽和掠射光泽。" + furDragZh,
    "Changing the coat length separates the shells while keeping the roots attached.",
    "增加毛长会拉开壳层间距，毛根仍然贴附表面。",
  ],
  "skin:0": [
    "Bake planar joint poses across texture rows. Fetch adjacent frames by joint index, then deform a flat skinned mesh in its local plane.",
    "将二维关节姿态逐帧写到纹理行，按关节索引读取相邻帧，在网格局部平面内蒙皮。",
    "The silhouette bends laterally and all vertices stay in the same plane.",
    "轮廓横向弯折，所有顶点都保存在同一平面。",
  ],
  "skin:1": [
    "Pack each bone's pose into texels and reconstruct its transform in the vertex shader before applying its skin weight.",
    "把每根骨骼的姿态写入纹素，顶点阶段读取并还原变换，再按权重蒙皮。",
    "Vertices assigned to one rigid bone segment keep their pairwise spacing during playback.",
    "同一刚性骨段上的顶点在播放中保持彼此间距。",
  ],
  "skin:2": [
    "Bake a deterministic planar deformation into a float texture indexed by vertex ID and animation frame; interpolate consecutive frame rows.",
    "将确定性的平面形变烘焙成按顶点和帧寻址的浮点纹理，对相邻两帧取样插值。",
    "The planar wave can change within a bone-length span while its out-of-plane displacement remains zero.",
    "波形能在一段骨长内连续变化，垂直平面的偏移始终为零。",
  ],
  "skin:3": [
    "Store per-vertex XYZ offsets in frame rows; interpolate adjacent frames, including depth displacement, before projection.",
    "按帧逐行保存每个顶点的 XYZ 偏移，在投影前插值相邻帧，并应用深度方向形变。",
    "Orbit to the side: individual vertices move towards and away from the camera.",
    "转到侧面，每个顶点的前后起伏都能辨认。",
  ],
  "skin:4": [
    "Sample bone transforms from a frame-indexed texture, apply them to the 3D geometry, and transform its normals with the pose.",
    "从逐帧纹理采样骨骼变换，驱动三维几何，并用相同姿态变换法线。",
    "Rotating limb segments keep consistent shading throughout a complete loop.",
    "完整循环中骨段转动连续，法线明暗与姿态一致。",
  ],
  "tree:0": [
    "Use the instance transform to phase the gust by world position, bend vertices proportionally to height and keep trunk roots anchored.",
    "由实例世界坐标分配阵风相位，按顶点高度弯曲并固定树根。",
    "Neighboring tree crowns have a phase offset while their roots remain stationary.",
    "邻树树冠的摇动有相位差，根部保持不动。",
  ],
  "tree:1": [
    "Use a slower sinusoidal trunk bend with one per-instance phase and a secondary harmonic for the crown.",
    "用较慢的正弦驱动树干，每实例错开相位，并为树冠叠加次谐波。",
    "At the same playback speed the crown sway is slow and continuous across the stand.",
    "相同播放速度下整片树冠缓慢、连续摆动。",
  ],
  "ice:0": [
    "Sample a cracked cellular field at several interior depths, slide each layer with the view ray and attenuate deeper cracks.",
    "分层取样冰内细胞裂纹，按视线与各层深度偏移取样位置，并衰减深层裂纹。",
    "When orbiting, near cracks slide farther against the deep cracks.",
    "环绕观察时，浅层与深层裂纹产生可辨别的相对位移。",
  ],
  "ice:1": [
    "Sample one crack mask twice using a tangent-space reflected view vector. Use UV scales 1 and 5 and shift the inner samples farther than the outer samples.",
    "用切线空间视线反射方向分别偏移内、外两次裂纹采样，内层使用一倍 UV、外层使用五倍 UV，内层的视差位移更大。",
    "The reflection intensifies at a grazing angle while interior structure remains visible closer to front view.",
    "掠射角时表面反射增强，接近正视时仍能看到内部结构。",
  ],
  "lightning:0": [
    "Recursively displace bolt midpoints and draw a narrow bright core with a blue glow along the branching path.",
    "递归扰动闪电线段中点，在分支路径上绘制明亮细芯与蓝色辉光。",
    "The bright core and outer glow share the same branching path and endpoints.",
    "明亮细芯与外围辉光沿同一套分岔路径与端点延伸。",
  ],
  "lightning:1": [
    "Use the displaced segments to form the pale stroke silhouette, emphasizing the angular outline.",
    "用扰动后的线段形成浅色电弧主体，突出折线轮廓。",
    "A frozen frame has continuous, angular strokes without breaks between segments.",
    "冻结任意一帧，折线笔画首尾相接，拐点无断缝。",
  ],
  "oit:0": [
    "Keep a previous-depth texture, peel successively deeper transparent layers, then composite them far to near.",
    "保存上一层深度，逐次剥离更远的透明片层，再由远到近合成。",
    "Swapping mesh submission order does not swap the visible layers.",
    "交换透明网格提交顺序，画面前后关系保持一致。",
  ],
  "oit:1": [
    "Reject fragments in front of or equal to the last peel; expose the closest surviving color and depth as the current layer.",
    "剔除位于上一层之前或深度相同的片元，将最近的剩余颜色与深度作为当前层。",
    "The first output contains only the nearest transparent surface at each covered pixel.",
    "第一层输出在每个覆盖像素仅保留最靠近镜头的透明表面。",
  ],
  "oit:2": [
    "Accumulate RGB multiplied by both opacity and a depth weight in one buffer, adding each contribution.",
    "把 RGB 同时乘透明度与深度权重后，加法写入累积缓冲。",
    "Overlapping colors add smoothly without suddenly changing order under orbit.",
    "环绕时交叠颜色平滑相加，不会因绘制顺序突变。",
  ],
  "oit:3": [
    "Accumulate transmittance as a product of (1−alpha); visualize the revealage in grayscale.",
    "将各层 (1−alpha) 连乘得到剩余透射率，以灰阶显示。",
    "One 50% layer transmits 0.5; two overlapping 50% layers transmit 0.25.",
    "一层 50% 透明面保留 0.5 透射率，两层重叠保留 0.25。",
  ],
  "oit:4": [
    "Divide accumulated weighted color by accumulated weight with a small epsilon, then composite according to revealage.",
    "累积权重使用极小值防除零，累积颜色除以该权重后，按剩余透射率合成。",
    "Empty pixels recover the background and dense intersections remain finite.",
    "空像素还原背景，密集交叠区数值有限且无黑点。",
  ],
  "outline:0": [
    "Render the back faces of a normal-expanded copy behind the shaded subject.",
    "在受光主体后方绘制沿法线外扩网格的背面。",
    "The non-metallic body retains its lit surfaces, with a red-orange border outside the silhouette.",
    "非金属主体保持原有受光，橙红色边线出现在轮廓外。",
  ],
  "outline:1": [
    "Write the narrower expanded back faces into stencil with color writes disabled. Draw the black outer shell only at pixels outside that mask; convert both projected normal offsets to pixel widths using the viewport height.",
    "用较窄的背面外壳写模板并关闭颜色输出。外层只在模板以外绘制黑线，两层都沿投影法线偏移，用视口高度换算像素宽度。",
    "A narrow dark contour can separate from the lit surface as the expansion grows. The inner mask remains invisible.",
    "增加外扩距离时，细黑线会向外与受光表面分离，内层模板保持透明。",
  ],
  "parallax:0": [
    "March the tangent-space view ray through 9 to 24 layers of beveled brick relief. Refine the crossing between the last two samples, then shade the clay and recessed mortar at the hit UV.",
    "根据视角沿切线空间视线追踪 9 到 24 层带倒角的砖面，在交点前后两次采样间插值，再按命中的 UV 渲染陶土和下凹的灰缝。",
    "At oblique angles joints occlude the back walls of adjacent bricks.",
    "在斜视角下，砖缝会遮住相邻砖面的后壁。",
  ],
  "parallax:1": [
    "Sample height once and offset UV by tangent view XY divided by view Z, scaled by relief depth.",
    "采样一次高度，用切线视线 XY 除 Z 后乘深度控制量，得到 UV 偏移。",
    "The texture moves relative to the surface with viewing angle and returns to its base UV at zero depth.",
    "视角改变时纹理相对表面位移，深度为零时回到原 UV。",
  ],
  "parallax:2": [
    "Express the height traversal as reusable sampling nodes, with a bounded ten-step search and a guarded view-Z divisor.",
    "把高度穿行拆成可复用取样节点，最多十步，对接近零的视线 Z 限幅。",
    "At grazing angles offsets remain finite and masonry retains stable front edges.",
    "掠射角下偏移不发散，砖块前缘稳定。",
  ],
  "polar:0": [
    "Map centered UV with atan2 for angle and radial length for radius; repeat a procedural band in angular space.",
    "将中心化 UV 用 atan2 转成角度、用向量长度转成半径，在角向重复程序色带。",
    "Moving through one turn repeats the pattern seamlessly at the angular boundary.",
    "转满一圈后图案首尾相接，角度边界不产生接缝。",
  ],
  "polar:1": [
    "Compose the polar mapping from subtract, length and atan2 nodes, then use radius to phase denser angular bands.",
    "用减法、长度与 atan2 节点组成极坐标映射，再用半径调制较密的角向色带。",
    "Changing the repeat count changes the spoke count without shifting the center.",
    "改变重复数会改变辐条数量，其中心不偏移。",
  ],
  "probe:0": [
    "Sample the lit environment in deterministic directions and project radiance onto nine real spherical harmonic basis functions per color channel.",
    "沿确定性方向采样照明环境，把辐亮度投影到每个颜色通道的九个实球谐基函数。",
    "A constant environment produces a dominant constant coefficient and spatially uniform diffuse response.",
    "恒定环境以常数项为主，所重建的漫反射响应均匀。",
  ],
  "probe:1": [
    "Place small probe spheres across the volume, reconstruct diffuse irradiance using each sphere's normal and its local SH coefficients.",
    "在空间排布探针小球，按其法线和该位置的球谐系数还原漫反射照度。",
    "Neighboring probes shift gradually between the two colored illumination regions.",
    "相邻探针在两种色光区域之间平滑过渡。",
  ],
  "probe:2": [
    "Interpolate probe coefficients at each shaded position, convolve with the diffuse kernel and add the result to the direct-light term.",
    "逐着色点插值探针系数，与漫反射核卷积，再和直接光项相加。",
    "Shaded sides acquire the local indirect color without a jump between probe locations.",
    "暗侧能呈现局部反弹色，在探针交界处无突跳。",
  ],
  "probe:3": [
    "Use a reference direct-light material on the same test geometry to establish the baseline for the probe-lit result.",
    "在同一展示几何体上绘制直接光基线，供探针补光结果对照。",
    "The shadow side loses the local probe tint when displaying the baseline.",
    "基线视图的暗面不出现局部探针补色。",
  ],
  "probe:4": [
    "Evaluate one nine-coefficient irradiance field over surface normals, using separate convolution weights for each SH band.",
    "对表面法线计算九系数球谐照度，各阶使用对应的卷积权重。",
    "Identically oriented normals respond alike across sample positions in the uniform field.",
    "均匀场中，不同位置方向相同的法线产生一致响应。",
  ],
  "wet:1": [
    "Use two-axis finite differences of the ripple height, normalize the resulting tangent normal and encode it as RGB.",
    "对波纹高度做双轴有限差分，将求得的切线法线归一化并编码为 RGB。",
    "The normal colors oscillate around the flat normal as each wave crosses a pixel.",
    "波环经过一个像素时，其法线颜色围绕平面法线值振荡。",
  ],
  "flow:0": [
    "Advect a warped noise field through the surface UV and map the resulting value to the emissive color ramp.",
    "让扰动噪声沿表面 UV 连续流动，并把噪声值映射到自发光色带。",
    "A paused frame retains an intact silhouette and freezing time stops the flow.",
    "冻结后轮廓完整，时间暂停时流纹也停止。",
  ],
  "flow:1": [
    "Shade draped red cloth with a fixed, filtered UV weave and darker folds. Warp scrolling noise with a slower field, add fine ash noise and clip below the dissolve threshold (0.24 by default). Divide the signed distance by the ember width to adjust the band independently. Keep the stitched hem in fabric UVs. On the surviving side grade the edge from yellow-hot embers through orange glow and a dark char band into the cloth.",
    "红色垂布的经纬纹固定在网格 UV 上，用屏幕导数滤除过密织纹，并压暗褶皱深处。以慢速噪声扭曲滚动噪声，加入细碎灰烬纹理，低于溶解阈值（默认 0.24）时裁剪。用灼边宽度缩放相对阈值的距离，针脚沿布面边线排布。在保留侧从缺口向外依次绘制亮黄余烬、橙色热晕、焦黑带和布面。",
    "Holes travel through the cloth with a bright rim on the remaining side.",
    "孔洞随噪声在布面移动，亮边紧贴保留下来的那一侧。",
  ],
  "rim:0": [
    "Compare a pixel's view depth with a neighbor offset by the view-space normal XY; color only sufficiently large outward depth discontinuities.",
    "将像素的视深与沿视空间法线 XY 偏移后的邻点比较，仅为足够大的向外深度差上色。",
    "A flat surface interior stays clear while an occluding silhouette displays a rim.",
    "平面内部不被染色，遮挡轮廓出现边缘光。",
  ],
  "rim:1": [
    "Offset the depth tap along a screen-space angle. Gate positive depth differences by the normal facing that angle and overlay a warm rim. Provide a separate grayscale mask view.",
    "沿指定的屏幕方向偏移深度采样点，根据法线朝向筛选正深度差，给表面叠加暖色亮边。另提供灰度遮罩视图。",
    "The rim changes sides as the angle rotates. The white area in mask view matches the highlight.",
    "转动光照方向时亮边换侧，单看遮罩时白色区域与亮边一致。",
  ],
  "sdf:0": [
    "Read the red channel of the authored signed-distance texture, compare it with 0.5−dilate/2, and divide the difference by the screen derivative to blend a white alpha edge.",
    "取预计算距离图的红通道，与 0.5−膨胀量/2 比较，用该距离的屏幕导数平滑白色遮罩的透明边缘。",
    "Sweeping the threshold offsets the mask boundary without jagged single-texel steps.",
    "拖动阈值时遮罩边界连续内缩或外扩，无逐纹素锯齿。",
  ],
  "sdf:1": [
    "Seed binary-mask boundaries, propagate nearest seeds with successively smaller jump-flood steps and visualize the signed distance as contour bands.",
    "在二值遮罩边界布种子，用递减步长跳跃泛洪传播最近种子，将带符号距离画成等距带。",
    "Inside and outside receive opposite signs and all distance bands wrap the same source contour.",
    "内外符号相反，各距离带围绕同一原始轮廓。",
  ],
  "aniso:0": [
    "Rotate the UV tangent by the local flow plus fiber angle. Use roughness to broaden the lobe, soften recessed folds and fade each yarn direction independently with screen derivatives. Layer wide and narrow powers of max(sin(T,L)sin(T,V)−dot(T,L)dot(T,V),0) over indigo silk with a filtered weave.",
    "按流向与纤维角度旋转 UV 切线，用粗糙度控制亮带宽度，压暗褶皱凹处，按屏幕导数分别过滤经纬纹。对 max(sin(T,L)sin(T,V)−dot(T,L)dot(T,V),0) 取不同次幂，在带抗锯齿织纹的靛蓝丝绸上叠加宽窄两层高光。",
    "The highlight bends with the flow field and moves along it as the camera orbits.",
    "环绕镜头时亮带沿改变方向的纤维切线移动。",
  ],
  "aniso:1": [
    "Evaluate Kajiya–Kay specular from the sine of the angle between the shifted tangent and half vector; raise it to a sharp exponent.",
    "从偏移切线与半程向量夹角的正弦计算 Kajiya–Kay 镜面响应，再取高次幂收窄。",
    "A single coherent streak slides along the tangent field under camera motion.",
    "镜头移动时一条连贯高光沿切线场滑动。",
  ],
  "sspr:0": [
    "Reconstruct visible world positions from depth, mirror across the floor plane and scatter source color into a projected reflection target.",
    "从深度还原可见世界点，绕地板平面镜像，将源颜色散射写入投影反射目标。",
    "A raw projection can expose undersampled holes, with the reflected contact point anchored at the plane.",
    "原投影允许出现欠采样孔洞，倒影接触点仍固定在平面上。",
  ],
  "sspr:1": [
    "Read the projected reflection target, fill small gaps from valid nearby samples and composite only onto the reflective plane.",
    "读取平面投影反射目标，用邻域有效样本修复小孔洞，只在反射平面上合成。",
    "Small gaps shrink after resolve while nonreflective foreground geometry keeps its original color.",
    "合成后小孔洞减少，前景非反射几何仍是原色。",
  ],
  "ssr:0": [
    "Reconstruct the receiver position, reflect the view ray about the floor normal, walk its projected line with perspective-correct depth interpolation, refine depth crossings by binary search, and validate hit thickness and distance. Keep environment reflection on misses.",
    "重建接收面位置，按地面法线反射视线，沿屏幕投影线进行透视正确的深度步进，二分细化深度交点并验证厚度与距离，未命中时保留环境反射。",
    "Valid ray hits produce registered reflected colors; leaving the viewport fades the hit.",
    "射线命中后反射色和命中点对齐，离开视口时贡献淡出。",
  ],
  "ssr:1": [
    "Reconstruct neighboring view positions from depth and take the cross product of their derivatives; encode unit normals in RGB.",
    "从深度重建邻近视空间位置，取位置差分的叉积，归一化后把法线编码成 RGB。",
    "Flat facets have nearly uniform colors and adjacent normal directions differ across hard edges.",
    "平面各处颜色近似一致，硬边两侧的法线颜色有区分。",
  ],
  "ssr:2": [
    "Apply the ray-traced reflection only to eligible receiving surfaces, blending with base color using screen-edge confidence.",
    "只在允许反射的接收面上采样光线追踪结果，按屏幕边缘置信度和基色混合。",
    "The floor receives reflections while vertical blockers retain their base shading.",
    "地板收到反射，竖直遮挡物保持原有着色。",
  ],
  "ripple:0": [
    "Use distance from UV center to phase one expanding wavefront and attenuate both sides of the crest.",
    "用 UV 中心距离推动单条向外扩张的波前，衰减波峰两侧的振幅。",
    "A single center remains fixed while its crest grows outward.",
    "单一波源保持固定，波峰沿半径扩展。",
  ],
  "ripple:1": [
    "Tile a centered UV cell, evaluate radial distance and threshold it to repeat a circular mask.",
    "平铺中心化 UV 单元，计算径向距离并按阈值生成重复的圆形遮罩。",
    "Each tile contains one stationary filled circle of equal size.",
    "每格含一个大小相同且位置固定的实心圆。",
  ],
  "ripple:2": [
    "Create an expanding radial wave in each repeated UV cell and offset its phase using a stable hash of the cell ID.",
    "在每个重复 UV 格内生成径向扩散波，用单元编号的稳定散列错开相位。",
    "Adjacent cells show crests at different radii at the same instant.",
    "同一时刻相邻单元的波峰半径不同。",
  ],
  "bands:0": [
    "Map the half-Lambert term to discrete evenly spaced bands; clamp the brightest index to the last band.",
    "将半兰伯特项量化为等距色阶，将最亮索引限制在最后一阶。",
    "The chosen level count matches the number of possible diffuse values.",
    "选择的阶数与可能出现的漫反射亮度级数相符。",
  ],
  "bands:1": [
    "Visualize the stepped ramp on a curved test surface with a warm bright endpoint so adjacent levels can be read.",
    "在曲面上以暖色亮端显示阶梯色带，使各档亮度容易区分。",
    "The illuminated side splits into stable warm bands rather than a continuous gradient.",
    "受光侧分出稳定的暖色色带，各级可辨。",
  ],
  "bands:2": [
    "Map the diffuse term into a stepped shadow ramp. Threshold the specular response into a shaped highlight and combine the material's internal line mask with the lit output.",
    "把漫反射映射为阶梯阴影，将镜面响应按阈值收成卡通高光，再用内线遮罩合成材质细节。",
    "The highlight remains distinct from the diffuse bands, internal lines stay legible and adjusting the level count changes the number of shadow steps.",
    "高光可与漫反射色带分辨，内线保持清楚，调节阶数会增减阴影分层。",
  ],
  "vat:0": [
    "Decode XYZ pivot from vertex color. Index animation rows by frame and columns by rigid piece, rotate each resting vertex around its piece pivot and add the sampled translation.",
    "由顶点 RGB 解码三轴枢轴，按帧寻址纹理行、按刚片寻址列；静止顶点绕片段枢轴旋转，再叠加采样位移。",
    "Fragments separate but each retains its original edge lengths during the loop.",
    "碎块可以散开，但循环中每个碎块内部的边长保持不变。",
  ],
  "vat:1": [
    "Use a different texel column for every vertex, storing three displacement components per frame and interpolating adjacent rows.",
    "每个顶点独占纹理列，每帧存三轴位移，读取相邻行后连续插值。",
    "The mesh can flex within a patch, with no rigid-pivot snapping.",
    "同一块表面内可以连续弯曲，顶点不会跳到刚片枢轴。",
  ],
  "vat:2": [
    "Decode the piece pivot from packed UV attributes with the encoded sign and axis conventions, apply the stored rotation and then translate it into the animated pose.",
    "从打包 UV 属性中按编码的符号和轴向还原每个刚片枢轴，先围绕该点使用存储旋转，再平移到动画姿态。",
    "Pieces spin about their own centers without orbiting the scene origin.",
    "每块碎片绕自身中心旋转，不会绕场景原点公转。",
  ],
  "vat:3": [
    "Store three quaternion components and the index of the omitted largest component. Recover its magnitude with sqrt(max(0,1−dot(q,q))), reinsert it in the correct slot and rotate around each piece pivot.",
    "存储四元数的三个分量和被省略的最大分量索引，以 sqrt(max(0,1−dot(q,q))) 还原其幅值后放回对应位置，再绕每个刚片的枢轴旋转。",
    "Two meshes with the same animation data can share the texture and replay matching poses.",
    "共用动画数据的两个网格能够共享纹理，并复现一致姿态。",
  ],
  "vat:4": [
    "Implement the minimal rigid playback path with rest position, piece index, pivot and one frame texture; interpolate the two current rows.",
    "只用静止位置、片索引、枢轴和逐帧纹理构建精简刚体播放路径，对当前两行插值。",
    "Zero amplitude recovers the rest mesh exactly and frame wrap is continuous.",
    "振幅为零时精确恢复静止网格，跨尾帧循环连续。",
  ],
  "blur:0": [
    "Normalize a one-dimensional Gaussian kernel and apply horizontal then vertical filtering into separate render targets.",
    "将一维高斯核权重归一化，依次经过水平与垂直两个独立渲染目标。",
    "A point spreads evenly along both axes and a uniform image keeps the same brightness.",
    "单点沿两轴均匀扩散，常量图像保持原亮度。",
  ],
  "blur:1": [
    "Weight the five taps by the source Gaussian coefficients and luminance similarity. Renormalize each directional pass.",
    "五点高斯系数乘以亮度相似度，分别将水平和垂直通道的权重归一化。",
    "Fine texture within a region softens while the silhouette against the background remains sharp.",
    "同区域的细碎纹理被柔化，主体与背景交界仍锐利。",
  ],
  "graph:0": [
    "Evaluate dot(worldNormal,viewDirection), clamp to [0,1] and raise it to an adjustable exponent. Use that result as the horizontal UV of a color ramp and sample at vertical UV 0.5.",
    "将世界法线与视线的点积限制在 [0,1] 后按参数取幂。以结果为横向 UV，纵向固定 0.5 采样色带。",
    "Front-facing and grazing pixels sample different parts of the ramp. Raising the exponent shifts the transition on the curved surface.",
    "正面和掠射角取到不同色带位置，增大指数会在曲面上移动过渡带。",
  ],
  "graph:1": [
    "Generate a teal mineral grain with pale veins from layered UV noise and a copper stripe pattern from a warped cosine. Blend from grain to stripes with an adjustable power of 1 − abs(N·V). Use periodic longitude at the sphere seam and a faint environment reflection for the glaze.",
    "用多层 UV 噪声生成青绿矿纹和浅色细脉，用扭曲余弦生成铜金条纹。以 1 − abs(N·V) 的可调幂次从矿纹过渡到条纹。将球面经度映射为周期坐标消除接缝，叠加轻微的环境反射表现釉面。",
    "The dominant texture shifts between front view and the silhouette without sliding across UVs.",
    "正面到轮廓处主导纹理切换，纹理在 UV 上不漂移。",
  ],
  "pbr:0": [
    "Evaluate diffuse energy and the GGX, Smith and Schlick terms explicitly; compare the result across metallic and dielectric settings.",
    "显式计算漫反射能量、GGX 分布、Smith 遮蔽与 Schlick Fresnel，比较金属和电介质。",
    "At high metalness the base color tints specular reflection and reduces diffuse response.",
    "金属度增大时基色染入镜面反射，漫反射贡献降低。",
  ],
  "pbr:1": [
    "Configure a reusable physically lit material with base color, roughness, metalness and image-based studio lighting.",
    "构建可复用的物理受光材质，接入基色、粗糙度、金属度与展台环境光。",
    "Broader reflections develop with higher roughness without changing the object's geometry.",
    "提高粗糙度后反射变宽，主体几何不改变。",
  ],
  "paintcan:0": [
    "Build an open paint can from concentric cylinders, metal lips and a liquid disk. Rotate centered disk UVs with time, tile a stripe/noise pattern, and use it to mix two pigment colors. Map the side label separately.",
    "用同心圆柱、金属桶沿和液面圆盘搭建开口漆桶。随时间旋转中心化液面 UV，平铺条纹噪声以混合两种颜料，为桶身标签单独映射 UV。",
    "The paint visibly swirls while the metal rim and printed label stay fixed.",
    "液面颜色旋动，金属边沿和桶身标签稳定不转。",
  ],
  "workshop:0": [
    "Make a plank bench, hammer, cans and a frame from boxes and cylinders. Assign rough timber and smoother metal, then light them using environment reflections and an adjustable warm local lamp.",
    "用盒体与圆柱搭出木板台、锤子、漆桶和框架。分别设置粗糙木料与较光滑的金属，在环境反射上加入可调暖色局部灯。",
    "Changing lamp intensity visibly shifts local highlights and shadows while all staged objects stay registered.",
    "调节灯光强度会改变局部高光与暗面，布景物体保持固定。",
  ],
  "worley:0": [
    "Generate a deterministic feature point in each 3D lattice cell. At each voxel search the 27 neighboring cells for the nearest two Euclidean distances F1 and F2. Display movable slices shaded by F1 and use F2−F1 to mark the cell boundaries.",
    "给三维晶格每格生成确定性特征点。逐点搜索邻域 27 格，求最近与次近欧氏距离 F1、F2。用 F1 着色，以 F2−F1 标示边界，在展台面板显示可移动深度切片。",
    "Cells expand, contract and exchange neighbors continuously as the slice moves; returning to the same depth gives the same pattern.",
    "移动切片时单元连续扩张、收缩并更换邻居；回到同一深度时纹理一致。",
  ],
};

export function variantInstructions(
  row: { kernel: string; variant: number; kind: string },
  recipe: { method: Text; summary: Text; checks?: Text },
  label: Text,
) {
  const details = variants[row.kernel + ":" + row.variant];
  const method = { ...recipe.method };
  const checks = { ...(recipe.checks ?? recipe.summary) };
  if (details) {
    method.en = details[0];
    method.zh = details[1];
    checks.en = details[2];
    checks.zh = details[3];
  }
  if (row.kind === "compute") {
    method.en +=
      " Separate input generation, dispatch and result visualization. For WebGL2, use a texture pass or a deterministic typed-array implementation and visualize the resulting buffer.";
    method.zh +=
      " 将输入生成、并行计算和结果显示拆开。在 WebGL2 中可用纹理通道或确定性的类型化数组执行计算，把结果缓冲可视化。";
  } else if (row.kind === "shadergraph") {
    method.en +=
      " Expose the graph inputs as uniforms and organize the calculation into named GLSL functions corresponding to the graph's operations.";
    method.zh +=
      " 将图输入公开为 uniform，按节点操作将计算拆为具名 GLSL 函数。";
  }
  checks.en +=
    " Compare the minimum and maximum " + label.en.toLowerCase() + " settings.";
  checks.zh += "分别检查「" + label.zh + "」的最低值与最高值。";
  return { method, checks };
}
