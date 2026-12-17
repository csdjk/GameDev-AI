import { readFileSync, writeFileSync } from "node:fs";
const root = "docs/rendering/results/";
const read = (key) => JSON.parse(readFileSync(root + key + ".json", "utf8"));
const perf = read("performance"),
  visual = read("visual"),
  cycle = read("cycle"),
  gallery = read("gallery");
const names = {
  stage: "展台",
  fresnel: "菲涅尔",
  dissolve: "消融",
  particles: "网格粒子",
  rainbow: "彩虹黑洞",
};
const median = (a) => {
  a = [...a].sort((a, b) => a - b);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
};
const format = (a) => a.map((v) => Number(v.toFixed(4))).join(" / ");
const percentile = (o) => [o.p50, o.p95, o.p99];
const stats = (o) => (o ? format(percentile(o)) : "不可用");
const summary = [],
  rows = [],
  stages = [];
for (const [id, name] of Object.entries(names)) {
  const matches = Object.entries(visual).filter(([key]) =>
    key.startsWith(id + "-"),
  );
  for (const r of "BC") {
    const min = (fn, i = 0, field = r) =>
      Math.min(
        ...matches
          .filter(([k, v]) => fn(k) && v[field])
          .map(([, v]) => v[field][i]),
      );
    const hdr = (k) => !k.endsWith("-direct"),
      direct = (k) => !hdr(k);
    const image = id + "-960-default-";
    summary.push(
      "| " +
        [
          name,
          r,
          min(hdr),
          min(hdr, 1),
          min(direct),
          min(direct, 1),
          min(hdr, 0, r + "-graph-vs-quad"),
          "[A](" +
            image +
            "A.png) · [" +
            r +
            "](" +
            image +
            r +
            ".png) · [差分](" +
            image +
            "diff-" +
            r +
            ".png)",
        ].join(" | ") +
        " |",
    );
  }
  for (const r of "ABC") {
    const data = perf[id + "-" + r];
    if (!data) throw Error("Incomplete measurement: " + id + "-" + r);
    const { coldMs, hot, runs, gpuMs, variants } = data;
    const mid = (key) =>
      format(
        [0, 1, 2].map((i) =>
          median(runs.map((run) => percentile(run[key])[i])),
        ),
      );
    const { calls, triangles, textures, geometries, bytes } = runs[0];
    rows.push(
      "| " +
        [
          name,
          r,
          format([
            median(coldMs),
            median(hot.map((h) => h.first)),
            median(hot.map((h) => h.compile)),
          ]),
          mid("frame"),
          mid("cpu"),
          stats(gpuMs),
          gpuMs?.n ?? 0,
          calls,
          triangles,
          geometries + " / " + textures,
          bytes == null ? "—" : (bytes / 1048576).toFixed(2),
        ].join(" | ") +
        " |",
    );
    const variant = (k) =>
      variants[k] ? variants[k].calls + " / " + variants[k].cpu.p95 : "—";
    stages.push(
      "| " +
        [name, r, ...["direct", "hdr", "mirror", "graph"].map(variant)].join(
          " | ",
        ) +
        " |",
    );
  }
}
const first = Object.values(perf)[0];
const doc = [
  "# 实测结果",
  "",
  "运行条件、采样限制和结论见[架构报告](../README.md)。[设备](device.json) · [性能原始分组](performance.json) · [逐视角差异](visual.json) · [恢复与切换](recovery.json)。",
  "",
  "## 画面",
  "",
  "与 A 的最小相似度，单位为 %。中心区取水平中间三分之一、垂直中间二分之一的 RGB。Graph 列比较同一后端的 RenderPipeline 和显式合成，覆盖正常与深度显示。图片为 960 × 540 默认画面，差分增益为 8 倍。",
  "",
  "| 原型 | 路径 | HDR 全图 | HDR 中心 | 直出全图 | 直出中心 | Graph 全图 | 对照 |",
  "|---|---|---:|---:|---:|---:|---:|---|",
  ...summary,
  "",
  "[黑洞原型](cycle.json)共 " +
    cycle.length +
    " 个时间点，最低全图 " +
    Math.min(...cycle.flatMap((row) => [row[1][0], row[2][0]])) +
    "%。[在馆原版与升级后](gallery.json)共 " +
    gallery.scores.length +
    " 帧，最低全图 " +
    Math.min(...gallery.scores.map((row) => row[2])) +
    "%。",
  "",
  "## 帧与资源",
  "",
  "时间单位为 ms。每格分位数依次为 P50 / P95 / P99，帧和 CPU 取 " +
    first.runs.length +
    " 轮各 " +
    first.runs[0].frame.n +
    " 帧对应分位数的中位数。冷页面 " +
    first.coldMs.length +
    " 次、热重建 " +
    first.hot.length +
    " 次，显示中位数。显存栏只报 Three.js 可估计字节量。",
  "",
  "| 原型 | 路径 | 冷页面 / 热首帧 / 热编译 | 帧间隔 | CPU | GPU 读数 | GPU n | 绘制 | 三角形 | 几何 / 纹理 | 估算 MiB |",
  "|---|---|---|---|---|---|---:|---:|---:|---:|---:|",
  ...rows,
  "",
  "## 通道消融",
  "",
  "每格为绘制次数 / CPU P95 毫秒。每项先预热 15 帧，记录 90 帧。HDR 为单独颜色与深度合成，镜面增加半宽半高反射，Graph 在镜面基础上切换最终合成。",
  "",
  "| 原型 | 路径 | 直出 | HDR | HDR + 镜面 | Graph |",
  "|---|---|---|---|---|---|",
  ...stages,
  "",
];
writeFileSync(root + "README.md", doc.join("\n"));
