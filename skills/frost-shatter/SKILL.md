---
name: frost-shatter
description: Ice closes around a still-visible figure. Cracks flash across the shell from the chest before it breaks apart.
---

# 冰封与破冰

先绘制角色，再用七圈错落的顶点围出冰壳。让正面透光，增厚边缘的折射和背光散射。把凹坑、斜向磨痕和霜粒烘成可平铺的法线纹理，按两种尺度叠加，分别扰动折射和湿润高光。用三维 Voronoi 分区跨越网格切开冰壳，给每块冰补上带缺口的侧壁和背面。裂光从胸口传开，细屑率先高速喷出并减速。大块冰延迟脱离，缓慢翻转下坠，触地时短促回弹，溅起碎屑和冰雾。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene 和带有动态几何体、包围盒及释放方法的 previewModel。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

暂停后拉近镜头，调节冰面凹凸，观察高光怎样被霜粒打断。转到侧面检查冰壳厚度和内部视差。放慢破冰过程，观察细屑先飞出、大块冰再翻落，落点附近会溅起一小团冰雾。
