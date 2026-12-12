import { translate, type Locale } from "../language";
import type { LearningCopy } from "../ui/learning-note";
import type { Item } from "./index-types";

type Pair = readonly [zh: string, en: string];
type Lesson = { what: Pair; use: Pair; principle: Pair };

// A scene and its matching program usually illustrate the same operation.
// A full filename takes precedence when the standalone swatch teaches a different part.
const lessons: Record<string, Lesson | undefined> = {
  "GPUInstance/Example/GpuInstanceExample": {
    what: [
      "许多大小和位置不同的网格可以由一次间接实例化命令提交。这个示例再按尺寸改变绕轴运动的角度。",
      "One indirect draw can place many copies with different sizes and positions. This study also makes their orbital rotation depend on size.",
    ],
    use: [
      "适合共享网格的大量物体，也适合作为以后把可见数量写入 GPU 参数缓冲的起点。本例的数量由脚本提供。",
      "Use this arrangement for large sets sharing one mesh, or as a starting point for GPU-generated draw counts. The source script supplies the count in this example.",
    ],
    principle: [
      "Unity 脚本把每个实例的中心 XYZ 和尺寸 W 写进 positionBuffer，并在间接参数中指定子网格索引范围和实例数。顶点着色器按 SV_InstanceID 读出自己的记录，旋转中心、缩放顶点后投影。",
      "The Unity script packs XYZ position and W size into positionBuffer and supplies the index range and instance count in indirect arguments. The vertex shader fetches its record by SV_InstanceID, rotates the center, scales the vertex and projects it.",
    ],
  },
  "GPUInstance/Example2/GpuInstanceExample2": {
    what: [
      "多个对象共用同一份材质，每个对象却可以呈现自己的颜色。",
      "Many objects share one material while each object can show a different color.",
    ],
    use: [
      "用于角色队伍色、随机道具配色等外形，只需改变实例参数就能复用材质资源。",
      "Give props random colors or actors team colors while reusing the same material asset.",
    ],
    principle: [
      "脚本通过 MaterialPropertyBlock 给每个 MeshRenderer 设置 _Color。着色器把 _Color 声明为实例属性，传递实例编号，再从当前实例读取颜色。能否合批仍取决于材质与渲染状态。",
      "The script sets _Color per MeshRenderer through a MaterialPropertyBlock. The shader declares _Color as instanced data, carries the instance ID and reads the corresponding color. Batching also depends on compatible material and render state.",
    ],
  },
  "GPUInstance/Example3/GpuInstanceExample3": {
    what: [
      "一组 CPU 生成的变换矩阵把同一网格放到不同位置，原场景在球壳上分布实例。",
      "A CPU-generated array of transforms places copies of one mesh at different positions. The source scene distributes them over a spherical shell.",
    ],
    use: [
      "适合已经在 CPU 上管理位置的有限批量对象，如同一区块的道具。可以直接提交矩阵，省去为每件道具维护独立渲染器。",
      "Draw a batch of props whose placements already live on the CPU, such as all decorations in one region. An array of transforms can replace a separate renderer for every placement.",
    ],
    principle: [
      "脚本在球面上选择位置并保存每个 localToWorldMatrix，将矩阵数组和实例数量交给 Graphics.DrawMeshInstanced。这里绘制的是同一子网格，顶点随各自矩阵进入世界空间。",
      "The script chooses sphere-surface positions and saves each localToWorldMatrix. Graphics.DrawMeshInstanced receives the matrix array and count. All instances draw the same submesh, with its vertices transformed separately for each placement.",
    ],
  },
  "GPUInstance/Example3/GpuInstanceExample3.shader": {
    what: [
      "矩阵决定实例出现的位置，逐实例颜色决定它以什么颜色绘制。独立预览把这两种变化放在同一组样片上。",
      "Transforms place the instances and an instanced color determines each copy’s tint. The standalone study puts both variations on a single group of samples.",
    ],
    use: [
      "检查一个材质能否同时接收实例变换和独立配色，例如用同一网格绘制不同颜色的收集物。",
      "Check that one material can consume per-instance transforms and tints together, as for a group of differently colored collectibles.",
    ],
    principle: [
      "顶点阶段选中当前实例的变换，并向片元阶段传递实例标识。Unity 的 UNITY_ACCESS_INSTANCED_PROP 读取当前 _Color，网页样片用实例矩阵和颜色属性呈现对应的读数。",
      "The vertex stage selects the instance transform and passes the instance identity onward. UNITY_ACCESS_INSTANCED_PROP reads that instance’s _Color in Unity. The web swatches supply corresponding matrix and color attributes.",
    ],
  },
  "GPUInstance/Example4/GpuInstanceExample4": {
    what: [
      "把完整变换矩阵存入缓冲区，绘制时按编号摆放大量网格。该示例用半径控制位置分布。",
      "A buffer of complete transforms places many copies of a mesh by index. The source study controls their spatial distribution with a radius.",
    ],
    use: [
      "适合变换能重复使用的大批场景装饰。实例数量已知时，可直接把数量传给绘制调用，矩阵留在缓冲中。",
      "Use it for large sets of decorations with reusable transforms. A known instance count can go directly into the draw command while transforms stay in the buffer.",
    ],
    principle: [
      "脚本写入每实例一个 4×4 localToWorld 矩阵，再调用 DrawMeshInstancedProcedural 并显式传入数量。顶点着色器用 SV_InstanceID 索引矩阵，把局部顶点转换到世界空间。",
      "The source writes a 4×4 local-to-world matrix per instance and calls DrawMeshInstancedProcedural with an explicit count. SV_InstanceID indexes the transform buffer in the vertex shader to place each vertex in world space.",
    ],
  },
  "GPUInstance/ViewFrustumCulling/ViewFrustumCulling": {
    what: [
      "在绘制前筛掉相机视锥外的实例。移动镜头时，可能进入画面的实例集合也随之变化。",
      "Filter the instance set before drawing so that only candidates inside the camera frustum are submitted.",
    ],
    use: [
      "大面积散布的物件常有许多在镜头外。先筛选可减少无效的实例和顶点工作，视锥边缘要为有体积的物件预留余量。",
      "Reduce instance and vertex work when a field extends beyond the view. Leave a margin near the frustum boundary for objects with nonzero size.",
    ],
    principle: [
      "此例在 CPU 上将实例中心与六个视锥平面比较，使用偏移提供边界余量。将通过测试的变换紧密排入缓冲区，并用实际保留的数量绘制。网页预览会随相机矩阵变化更新筛选。",
      "This study checks instance centers against six frustum planes on the CPU with a configurable margin. It compacts surviving transforms and draws the surviving count. The web preview repeats the test when the camera matrix changes.",
    ],
  },
  "GPUInstance/GrassSimulation/Grass": {
    what: [
      "把草片群落贴合到地形三角形上，再驱动草尖随风弯曲。主场景所用材质还会响应目标附近的局部扰动。",
      "Scatter a field of grass cards over terrain triangles and bend their tips in the wind. The main scene’s material also responds to a local influence near its target.",
    ],
    use: [
      "在坡地快速铺草，并保持草根贴地。共享草片几何，再用每株变换和局部风场建立变化。",
      "Dress a slope with grounded vegetation using shared blade geometry, per-blade placement and a varying wind field.",
    ],
    principle: [
      "脚本在地形三角形中取点，按表面法线定向，将变换及形状数据写入实例缓冲。顶点按高度受到不同弯曲量，所用的 Grass3 材质依目标距离混合风向和推力。",
      "The script samples terrain triangles, aligns placements to their normals and writes per-instance transforms and size data. Vertex height controls bending, while the scene’s Grass3 material blends wind direction and push strength by target distance.",
    ],
  },
  "GPUInstance/GrassSimulation/Grass.shader": {
    what: [
      "带明暗和阴影衰减的风动草片。半透明外形来自草叶图案的裁剪。",
      "Wind-bent grass cards with diffuse lighting and light attenuation. Alpha cutouts give the cards their blade silhouettes.",
    ],
    use: [
      "让同一片草既保留统一的风向，也能随着光照和阴影融入场景地形。",
      "Use shared wind motion while letting the grass inherit the scene’s light and shadow patterns.",
    ],
    principle: [
      "顶点读取每株变换，按草叶高度叠加随时间变化的噪声风。片元按 Alpha 阈值裁出草叶，用半兰伯特明暗、材质色和 Unity 的光照衰减因子调制纹理。",
      "The vertex stage reads the blade transform and applies height-dependent wind modulated by moving noise. The fragment stage clips by alpha and modulates the texture by wrapped diffuse lighting, tint and Unity light attenuation.",
    ],
  },
  "GPUInstance/GrassSimulation/Grass2": {
    what: [
      "同样的草叶摆动和裁剪轮廓，着色保留柔和的方向光明暗。这个版本省去了草片上的阴影衰减项。",
      "This grass material keeps the swaying cutout silhouette and wrapped diffuse lighting, with the shadow attenuation term omitted.",
    ],
    use: [
      "对照带阴影版本，判断细草是否需要接收阴影，以及明暗信息对草丛层次的贡献。",
      "Compare grass with and without received shadows to judge how much that lighting detail contributes to a dense patch.",
    ],
    principle: [
      "仍用实例变换、噪声风和高度权重更新顶点，片元仍裁掉透明区。最终颜色乘以半兰伯特漫反射和材质色，省略第一版使用的光照衰减乘数。",
      "Instance transforms, noise-driven wind and height weighting deform the same cards, and alpha clipping retains the blade shape. The final color uses wrapped diffuse and tint, omitting the first version’s attenuation multiplier.",
    ],
  },
  "GPUInstance/GrassSimulation/Grass3": {
    what: [
      "有局部接触响应的风动草。目标靠近时，草叶的弯曲方向和幅度会偏离远处的风浪。",
      "Wind-driven grass with a local response around a target. Nearby blades bend differently from the undisturbed field.",
    ],
    use: [
      "让角色或移动物体穿过草地时产生局部扰动，远处草片仍按环境风运动。",
      "Give a character a visible influence on nearby vegetation while distant grass continues following ambient wind.",
    ],
    principle: [
      "根据草叶到目标的距离和作用半径计算平滑权重，再混合目标方向与风向，增加近处的弯曲强度。位移按草叶高度分配，片元保留经过阈值裁剪的草纹与材质色。",
      "Compute a smooth influence from target distance and radius, blend the target direction with the wind and increase nearby bend strength. Displacement is weighted by blade height. The fragment keeps the alpha-clipped grass texture and tint.",
    ],
  },
  "RenderDoc/RenderDoc": {
    what: [
      "用简单纹理绘制学习读懂一次渲染事件。原场景里的球体和立方体提供了容易辨认的网格与纹理坐标。",
      "A simple textured draw makes a captured rendering event easy to follow. The source scene uses a sphere and a cube with readily identifiable geometry and UVs.",
    ],
    use: [
      "排查纹理绑错、UV 偏移或顶点位置异常时，可先对照一个已知输入的小通道，再追查复杂材质。",
      "Use a controlled pass to trace a wrong texture binding, shifted UVs or unexpected vertex position before investigating a complex material.",
    ],
    principle: [
      "顶点程序将位置投影到裁剪空间，并用材质的缩放与偏移变换 UV。片元直接输出主纹理样本。源程序启用 D3D11 调试符号，抓帧时可在 RenderDoc 中逐项核对输入、绑定与输出。",
      "The vertex stage projects positions to clip space and applies the material’s UV scale and offset. The fragment stage outputs the main texture sample. The source enables D3D11 debug symbols so a RenderDoc capture can be followed from inputs and bindings through to output.",
    ],
  },
  "ShaderOptimization/ShaderOptimization": {
    what: [
      "一块材质样片用输入向量做乘法分组实验。不同的运算顺序可以产生相同的数学颜色，同时改变编译器看到的中间计算。",
      "A material swatch illustrates regrouping vector arithmetic. Different evaluation orders can yield the same mathematical color through different intermediate calculations.",
    ],
    use: [
      "检查代数改写是否影响画面，并作为对照样例在目标硬件上测量指令与耗时。",
      "Check that an algebraic rewrite preserves the image, then profile the compiled variants on the target hardware.",
    ],
    principle: [
      "源片元着色器把四个分量先乘成公共标量，再乘逐通道向量积，避免在每个向量分量中重复表达同一串标量乘法。最终指令数由编译器决定，重排还可能产生细小浮点误差。",
      "The active fragment expression first multiplies four components into one common scalar, then scales a component-wise vector product. Instruction selection depends on the compiler and target, and reassociation can change floating-point rounding.",
    ],
  },
  "Test/DrawcallTest/Test": {
    what: [
      "一排使用相同网格的立方体提供了检查动态批处理条件的简单场景。",
      "A row of cubes with matching geometry provides a controlled scene for studying draw submission.",
    ],
    use: [
      "用于在 Unity 的帧调试器中检查重复小网格是否能合批，以及状态或变换更改后批次数如何变化。",
      "Inspect repeated small meshes in the Unity Frame Debugger and see how state or transform changes affect batching.",
    ],
    principle: [
      "原脚本创建 100 个立方体并按等距排列。Unity 动态批处理是否生效取决于网格和渲染状态等条件。网页使用 InstancedMesh 复现相同排列，两端采用的提交机制分别计算。",
      "The source script creates 100 cubes at equal spacing. Unity’s dynamic batching depends on mesh and render-state compatibility. The web preview reproduces the row with an InstancedMesh, so the two submission paths have their own draw counts.",
    ],
  },
  "Test/Owerdraw/DrawCall": {
    what: [
      "同一组 42 个小网格可以逐个提交，也可以一次实例化提交。切换后位置、形状和材质保持一致。",
      "The same 42 small meshes can be submitted separately or as one instanced draw. Placement, shapes and material are identical across the switch.",
    ],
    use: [
      "把提交次数和物体数量分开观察。适合解释许多重复道具为什么会增加 CPU 提交开销，以及实例化究竟减少了哪一部分。",
      "Separate object count from draw count and see where instancing saves CPU submission work for repeated props.",
    ],
    principle: [
      "网页用 42 个独立 Mesh 和一个带有 42 个变换的 InstancedMesh 表示同一阵列，开关只选择其中一组参加绘制。这里的 42 对 1 统计的是这组主体的一次通道，其他场景通道另计。",
      "The web study builds 42 individual meshes and one InstancedMesh with 42 matching transforms, then draws one representation at a time. The 42-to-one comparison applies to this group in one pass. Other scene passes add their own draws.",
    ],
  },
  "Test/Owerdraw/Owerdraw": {
    what: [
      "用草片等可能相互遮叠的场景对象理解过度绘制。越多表面投影到同一像素，潜在的片元工作通常越多。",
      "A scene containing potentially overlapping geometry, including grass cards, illustrates overdraw. More layers over one pixel can mean more fragment work.",
    ],
    use: [
      "适合分析草丛与透明特效的填充开销，即使已经合批，每像素仍可能反复执行着色。",
      "Investigate the fill cost of foliage and layered effects. Batching can reduce submissions while leaving their screen-space overlap intact.",
    ],
    principle: [
      "前后表面可能覆盖同一屏幕位置，实际执行量取决于深度测试、绘制顺序、混合和 Alpha 裁剪等状态。可以在 GPU 调试器的 Overdraw 视图中检查覆盖层数，普通材质颜色本身不代表计数。",
      "Several surfaces can cover the same screen position. Depth testing, draw order, blending and alpha clipping affect the work that survives. Inspect overlap in an overdraw view or GPU capture, since ordinary material colors do not encode layer counts.",
    ],
  },
  "ComputeShader/First/FirstComputeShader": {
    what: [
      "计算着色器并行写一幅坐标图案，也把线程组编号与组内索引写入结构化记录。",
      "A compute kernel writes a coordinate pattern and records thread-group and local indices in structured data.",
    ],
    use: [
      "适合作为计算任务的入门练习，核对写图坐标、组内线程编号与一维缓冲索引的对应关系。",
      "Use it to verify how texture coordinates, local thread numbers and flat buffer indices relate in a small compute workload.",
    ],
    principle: [
      "Unity 内核每组有 8×8 个线程，使用全局 XY 的按位与运算写红色通道。另一项写入以组号与组内索引定位记录，保存工作组和局部坐标。网页把这些输出可视化为图像。",
      "The Unity kernel uses 8×8 thread groups and writes the bitwise AND of global X and Y into red. It also addresses records by group and local index to store group and local coordinates. The web study visualizes those outputs.",
    ],
  },
  "ComputeShader/Particle/Particle": {
    what: [
      "点粒子分组陆续展开，同一份逐粒子位置与颜色数据用于更新和绘制。",
      "Groups of point particles expand in succession, with per-particle positions and colors shared between updating and drawing.",
    ],
    use: [
      "观察粒子状态如何从计算阶段进入绘制阶段。可作为粒子场、群体或程序化点云的数据组织示例。",
      "Study the handoff from simulation to drawing, a useful pattern for particle fields, swarms and procedural point clouds.",
    ],
    principle: [
      "Unity 脚本建立含 float3 位置和 float4 颜色的缓冲，计算核按组号控制起动时间并更新记录。绘制阶段按顶点编号读取同一缓冲并提交点图元。网页循环各组的展开以便观察。",
      "Unity allocates a buffer containing a float3 position and float4 color per particle. The kernel starts groups at different times and updates their records. A point draw fetches that same buffer by vertex index. The web study cycles the expansion for inspection.",
    ],
  },
  "ComputeShader/Particle/ParticleCS": {
    what: [
      "逐粒子更新核按线程组分批启动，给每个粒子更新方向相关的颜色和位移。",
      "A particle-update kernel staggers its groups and writes direction-dependent color and position for each point.",
    ],
    use: [
      "检查每个线程如何找到自己的粒子，以及同一个更新核如何通过组号造成波次。",
      "Inspect how each thread locates its particle and how a group index can stagger the timing of a wave.",
    ],
    principle: [
      "源内核的每组含 10×10×10 个线程，把组号乘以 1000 再加组内索引得到粒子编号。方向与颜色由组内索引生成，时间超过该组起动值后才累加位置。",
      "Each 10×10×10 group covers 1,000 local indices. Group index times 1,000 plus local index selects the particle. Local index determines its direction and color, and position advances once the group’s start time is reached.",
    ],
  },
  "ComputeShader/Particle/ParticleShader": {
    what: [
      "从粒子缓冲直接绘制一组着色点。此程序负责把已有的位置和颜色变成可见像素。",
      "This material turns an existing particle buffer into colored points on screen.",
    ],
    use: [
      "检查模拟结果传给渲染阶段时，顶点顺序、位置和颜色是否对应同一粒子。",
      "Check that each point’s position and color use the same record when simulation data reaches the rendering stage.",
    ],
    principle: [
      "顶点入口用 SV_VertexID 索引 _particleDataBuffer，读取位置并投影，同时把同一记录的颜色传给片元着色器。点的位置变化来自写入该缓冲的更新阶段。",
      "The vertex stage uses SV_VertexID to fetch a position from _particleDataBuffer and project it. The same record supplies the color passed to the fragment shader. The earlier update stage produces the changing positions.",
    ],
  },
};

export function performanceExplanation(item: Item, lang: Locale): LearningCopy | undefined {
  const path = item.path.replace(/^Assets\/Scenes\//, "");
  const lesson = lessons[path] ?? lessons[path.replace(/\.(unity|shader|compute)$/, "")];
  if (!lesson) return;
  const text = ([zh, en]: Pair) => translate(en, zh, lang);
  return { what: text(lesson.what), use: text(lesson.use), principle: text(lesson.principle) };
}
