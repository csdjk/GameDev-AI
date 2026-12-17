---
name: perfect-parry
description: Two sweeping arcs collide and hang for an instant. Golden sparks fan out along the rebound.
---

# 极限弹反

让金蓝两道弧光相撞，接触时短暂停住局部时钟。交叉闪光先亮，随后释放两扇逐渐减速的尖梭火花和倾斜的断续冲击环，弧光向两侧弹开。

用 npm install 和 npm run dev 运行独立示例。接入 Three.js 时从 src/index.ts 导入 createDemo，传入场景 scene。按 entry.json 中的默认值调用 set，使用秒为单位的场景时钟调用 update，退出时调用 dispose。

延长顿帧时长，火花起飞应推迟。缩小张角，两束火花应收紧。
