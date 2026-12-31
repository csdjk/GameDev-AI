import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";
const files = {};
for (const file of [
  "website/render-lab/index.html",
  "website/render-lab/main.ts",
  "website/render-lab/dam-break/main.ts",
  "website/render-lab/dam-break/gpu.ts",
  "website/render-lab/dam-break/common.wgsl",
  "website/render-lab/dam-break/simulate.wgsl",
  "website/render-lab/dam-break/surface.wgsl",
  "website/render-lab/dam-break/shade.wgsl",
  "website/render-lab/dam-break/style.css",
  "website/render-lab/dam-break/panel.html",
  "website/render-lab/pipeline.ts",
  "website/render-lab/effects.ts",
  "website/rendering/layout.ts",
  "website/rendering/backend.ts",
  "website/rendering/resources.ts",
  "skills/noise-dissolve/src/index.ts",
  "skills/fresnel-rim/src/index.ts",
]) {
  files[file] = readFileSync(file);
}
const version = (name) =>
  JSON.parse(readFileSync("node_modules/" + name + "/package.json", "utf8"))
    .version;
files["package.json"] = strToU8(
  JSON.stringify(
    {
      name: "three-render-lab",
      private: true,
      type: "module",
      scripts: {
        dev: "vite --open /website/render-lab/",
        build: "vite build website/render-lab --base ./",
      },
      dependencies: { three: version("three") },
      devDependencies: { vite: version("vite") },
    },
    null,
    2,
  ),
);
files["README.md"] = strToU8(`# Three.js 渲染对照

在解压目录执行 npm install 和 npm run dev。支持 npm run build。
A 使用 WebGLRenderer，B 与 C 共用 TSL，分别使用 WebGL2 和 WebGPU。
WebGPU 需要 localhost 或 HTTPS，初始化失败时页面显示实际回退结果。
五项原型用于比较渲染路径。菲涅尔和消融复用独立示例，黑洞、展台与网格粒子是最小实验。

另有独立的「溃坝实验」，需要实际的 WebGPU 设备，不支持时会给出提示。
在渲染对照页选择「溃坝实验」，或在网址后加 ?case=dam-break&mode=compare 查看同步对照。
拖动橙箱，点击水面造浪，拖动空处旋转视角，滚轮缩放。空格暂停或继续，R 重新放水。
右上角 FPS 来自页面帧间隔，GPU 耗时覆盖仿真到飞沫合成，未计入 Three.js 最后的显示变换。
`);
mkdirSync("Temp", { recursive: true });
writeFileSync("Temp/three-render-lab.zip", zipSync(files, { level: 9 }));
