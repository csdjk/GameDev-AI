## 效果目标
裂隙收成一点，白光迸出，两股喷流穿过彩色吸积盘。黑核坍缩后，冲击波把星尘推向四周。

原作与代码 · 七彩黑洞 · 00GameDevs (@00vchannel) · MIT

## 预览场景
搭建石墨灰展台和低对比度棋盘地面，用偏冷的雨夜环境光和柔和倒影，展台明度为 0.48。黑核位于原点，地面高度为 -14.5 × max(1, 整体大小)，为两极喷流和爆炸弧留出空间。横屏用 38° 透视相机从 (-3.76, 18.68, 42.96) 看向 (0, -1.5, 0)。竖屏先让吸积盘和喷流完整入画，坍缩时平滑拉远以容纳爆炸外弧，星尘消散时回到原构图。保持用户环绕角度与手动缩放。支持拖动环绕、缩放、暂停、重播、重置和分享。

## 实现方法
用 Three.js 构建共用的三维几何和十秒时间轴，分别用 WebGL2 的 GLSL 和 WebGPU 的 WGSL 绘制。半径 1.36 的黑球写深度，倾斜盘面绕 X 轴转 0.27 弧度，再绕 Z 轴转指定角度。用四层可平铺噪声生成 256×256 笔触纹理。高细节时绘制 42 条向内加速的螺旋彩带、6 条喷流螺线、72 枚晶片和 240 道流星。用相机朝向对齐光环，按视角旋转远侧弯弧。将展台与各层先合成在线性 HDR 缓冲，再以投影黑核为中心做局部径向弯折、旋转和 RGB 分离。

## 当前参数
- 渲染后端 (backend) = {{backend}} / webgl2 / webgpu
- 粒子与光带细节 (quality) = {{quality}} / high / medium / low
- 循环播放 (loop) = {{loop}}
- 播放速度 (×) (speed) = {{speed}} [0.25, 2]
- 整体大小 (size) = {{size}} [0.25, 2]
- 倾角 (°) (tiltDeg) = {{tiltDeg}} [-90, 90]
- 黑核大小 (coreScale) = {{coreScale}} [0.5, 1.8]
- 喷流强度 (jetIntensity) = {{jetIntensity}} [0, 2]
- 吸积盘与彩带 (ribbonIntensity) = {{ribbonIntensity}} [0, 2]
- 星芒强度 (flareIntensity) = {{flareIntensity}} [0, 2]
- 终幕爆发强度 (finaleIntensity) = {{finaleIntensity}} [0, 2]
- 引力透镜强度 (warpStrength) = {{warpStrength}} [0, 2]
- 透镜半径 (×) (warpRadius) = {{warpRadius}} [1.35, 3.5]
- 色散强度 (chromaticStrength) = {{chromaticStrength}} [0, 1.5]
- 金黄 (gold) = {{gold}}
- 品红 (magenta) = {{magenta}}
- 青蓝 (cyan) = {{cyan}}
- 黄绿 (lime) = {{lime}}
- 蓝紫 (violet) = {{violet}}
- 橙红 (orange) = {{orange}}

## 验收标准
以正常速度从零重播。0.56 秒点火，1.85 秒进入稳定吸积，2.25 秒起每 1.8 秒一次潮汐脉冲，7.2 秒加速，8.74 秒释放超新星，10 秒收尾。暂停在 3.5 秒切换后端，核边、彩带和喷流应对齐。环绕时黑核遮住背后的碎片，透镜随核心移动，调零后远处地面保持不变。

## 交付内容
交付可独立运行的 Three.js、TypeScript 和 Vite 工程、依赖及启动命令。用程序生成几何和纹理，适配窗口大小并释放两套后端资源。
