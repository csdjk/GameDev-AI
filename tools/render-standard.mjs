/** Build the per-card ledger from the source audit and the real gallery captures. */
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const dir = "docs/rendering/standard/";
const load = path => JSON.parse(readFileSync(path, "utf8"));
const read = name => load(dir + name + ".json");
const audit = load("docs/rendering/dependencies.json");
const programs = load("website/unity/shaders/index.json");
const gallery = read("gallery"), ownership = read("ownership");
const patterns = read("patterns/scores"), pbr = read("pbr/scores");
const replay = read("replay/scores");
const layouts = { grounded:"接地", surface:"贴地", independent:"独立", fullscreen:"全屏", floating:"悬浮" };
const cases = audit.rows.filter(r => r.listing === "public");
const strict = process.argv.includes("--strict");
assert.equal(cases.length, 199);
assert.deepEqual(audit.summary.publicFamilies, {skills:21,unity:130,urp:48});
assert.equal(Object.keys(gallery).length, audit.rows.length);
const times = new Map();
for (const route of ["A","B","C"]) {
  for (const prefix of ["gallery-", ""]) {
    const file = prefix + "candidate" + (route==="A"?"":"-"+route) + "-timings";
    if (!existsSync(dir+file+".json")) continue;
    for (const [id, row] of Object.entries(read(file))) {
      assert.equal(row.frames, 600);
      for (const k of ["cold","warm","runs"]) assert.equal(row[k].length,3);
      for (const run of row.runs) {
        assert.equal(run.route, route);
        assert.deepEqual(run.size,[960,540]);
        assert.ok(run.calls[0]>0 && run.cpu.length===3 && run.triangles.length===3);
      }
      times.set(row.key+route,{file,id,row});
    }
  }
}
// The indexed hair trial ran after the frozen gallery sweep. Keep its raw
// before/after files together and only supersede the one affected key.
const hairKey="unity:0270bc8d0e81d5343813977030af90e4";
let hairTrial;
if (existsSync(dir+"indexed/gallery-candidate-timings.json")) {
  const [old,current]=["baseline","candidate"].map(phase=>{
    const samples=read("indexed/gallery-"+phase+"-timings");
    assert.deepEqual(Object.keys(samples),[hairKey]);
    const row=samples[hairKey];
    assert.equal(row.frames,600);
    assert.equal(row.browser,times.get(hairKey+"A").row.browser);
    for (const field of ["cold","warm","runs"])assert.equal(row[field].length,3);
    for (const r of row.runs){
      assert.equal(r.route,"A");
      assert.deepEqual(r.size,[960,540]);
      assert.ok(r.calls[0]>0 && r.cpu.length===3 && r.triangles.length===3);
    }
    return row;
  });
  for(const [i,r] of current.runs.entries()){
    const b=old.runs[i];
    assert.equal(r.device,b.device);
    assert.deepEqual(r.calls,b.calls);
    assert.deepEqual(r.triangles,b.triangles);
    assert.ok(r.bufferUploadBytes[0]<b.bufferUploadBytes[0]);
  }
  hairTrial={old,current};
  times.set(hairKey+"A",{file:"indexed/gallery-candidate-timings",id:hairKey,row:current});
}
function validateImages(key) {
  const data = gallery[key];
  assert.ok(!data.errors && data.std > 0, key);
  assert.deepEqual([data.width,data.height,data.renderers,data.route], [960,540,1,"A"],key);
  assert.ok(data.layout in layouts && data.parameters.length && data.minimum>=98,key);
  assert.deepEqual(Object.keys(data.frames).sort(),["max","min","motion","orbit","start"],key);
  for (const frame of Object.values(data.frames)) {
    for (const field of ["rgb","subject","floor","tile"]) assert.ok(frame[field]>=98,key+" "+field);
  }
  const trace=ownership[key];
  assert.ok(!trace.errors && trace.layout===data.layout && trace.renderers===1 &&
    trace.retired===1 && trace.after.targets===0 && trace.route==="A", key+" lifecycle");
  // These object identities are owned by Three.js shadow/sprite internals or
  // the shared Quinn source. Never maintain a blanket residual-count allowance.
  for(const [type,count,name,shader] of trace.remaining.geometries) {
    const internal = type==="BufferGeometry" && ((count===3 && name==="Mesh" && shader==="ShaderMaterial" && trace.remaining.materials.includes("VSM"))
      || (count===4 && name==="Sprite" && shader==="SpriteMaterial"));
    const shared = name.startsWith("Poolside Quinn / ") && count===7683;
    assert.ok(internal||shared,key+" undischarged geometry "+name);
  }
  assert.ok(trace.remaining.materials.every(m=>m==="MeshDepthMaterial"||m==="VSM"),key+" undischarged material");
  if (process.argv.includes("--files")) {
    for(const part of ["baseline","candidate","diff"])
      for(const name of Object.keys(data.frames)){
        const path="Temp/standard-matrix/"+part+"/"+(name==="start"?"":name+"-")+key.replace(":","-")+".png";
        assert.ok(existsSync(path),path);
      }
  }
}
function lesson(row){
  const {owner,key,programs:ids,needs,deps} = row;
  if(row.desktopOptIn.length) {
    const id=owner==="mesh-particles"?"particles":owner;
    for(const route of row.desktopOptIn) {
      const shot=id==="particles" ? read("particles-"+route+"/cycle").scores :
        Object.entries(id==="pbr"?pbr:patterns).filter(([k])=>k.endsWith("-"+route)&&(id==="pbr"||k.startsWith(id+"-")))
          .map(([k,v])=>[k,v.whole,v.center,v.floor,v.tile]);
      assert.equal(shot.length, id==="particles"?201:id==="pbr"?5:4,key);
      for(const s of shot)assert.ok(Math.min(...s.slice(1,id==="particles"?3:5))>=98,key);
      const kit=replay[id+"-"+route];
      assert.ok(Math.min(kit.whole,kit.center)>=98,key+" replay");
      if(strict)assert.ok(times.has(key+route),key+" "+route);
    }
    return "B/C 试用 · "+({pbr:"标准物理材质",hex:"六边形导数与切线倒角",bands:"分段漫反射与高光",dither:"屏幕像素 Bayer 相位",particles:"实例四边形与共享拖尾"}[id]);
  }
  if(key.startsWith("unity:")){
    const passes=ids.flatMap(id=>programs[id]?.passes??[]);
    const names=[...new Set(passes.flatMap(p=>[p.adapter||p.mode||p.name].filter(Boolean)))];
    const detail=needs.length?needs.join("、"):names.slice(0,3).join("、");
    return "保留兼容 · "+(row.missingShaderRecords.length?"档案有缺项，保留现有回放":passes.length+" 个源通道"+(detail?" · "+detail:""));
  }
  const purpose = {
    "ink-slash":"独立时间轴、残影和输入","rainbow-black-hole":"折射深度与旧后端链接",
    "vfx-portal":"背景折射和粒子收束","sdf-particle-collision":"距离场碰撞和回弹",
    "fog-of-war":"迷雾遮罩与探索记录",grass:"实例草叶、角色足迹与火焰",
    sspr:"深度散射、空洞填补与历史",ssr:"屏幕追踪、反射历史与诊断",wet:"积水法线和接触波",
    fur:"分层毛发与蒙皮法线",taa:"历史重投影",hbao:"深度遮蔽采样",planar:"镜面相机与裁剪",
    lightning:"分支几何与落点交互",rain:"接触涟漪与降雨",ripple:"水面投射与交互",
    fire:"拖尾采样与流动贴图",crack:"裂隙与星空遮罩",flow:"流场与布料褶皱",
    cloudshell:"云层密度与叠加",outline:"法线外扩和伴随通道",
  }[owner];
  const why=purpose??(deps.includes("post")?"图像处理与对照输入":deps.includes("reflection")?"环境采样与材质响应":"专用着色与教学参数");
  return "保留专用 · "+why;
}
const controls=existsSync(dir+"controls.json")?read("controls"):{};
const sequences=existsSync(dir+"sequences.json")?read("sequences"):{};
const kits=existsSync(dir+"kits.json")?read("kits"):{};
function verification(key) {
  const kit=kits[key], seq=sequences[key];
  const label=kit?.replayed?"通过":kit?"复核":"待测";
  if (strict) assert.ok(kit?.replayed && kit.bytes>0 && kit.sources>0, key+" isolated kit");
  if (!seq || seq.errors) {
    assert.ok(!strict, key+" sequence");
    return [seq?"复核":"待测","—",label];
  }
  const fields=gallery[key].parameters;
  const expected=["t-0","t-1","t-2","t-3","t-4","t-6","t-8","t-10","t-12","t-20","t-30","t-40","drag-0","drag-1"];
  for (const [i,[id,type]] of fields.entries()) {
    if(type!=="range")continue;
    assert.ok(Object.hasOwn(seq.ranges,id),key+" "+id);
    if(seq.ranges[id]!==null){
      const [low,high,restored]=seq.ranges[id].map(Number);
      assert.ok(low<high && restored>=low && restored<=high,key+" endpoints "+id);
      expected.push("range-"+i+"-min","range-"+i+"-max");
    }
  }
  assert.equal(seq.frames,expected.length,key);
  assert.ok(seq.views>0 && seq.baselineViews>0,key+" perspective camera");
  if(strict)assert.ok(Object.values(seq.ranges).every(Boolean),key+" untested range");
  assert.ok(seq.pauseResume===true || (seq.running===null && seq.pauseResume===null),key+" resume");
  for(const part of ["whole","floor","subject","tile"]){
    assert.equal(seq.minimum[part],Math.min(100,...Object.values(seq.differences).map(s=>s[part])),key+" "+part);
    assert.ok(seq.minimum[part]>=98, key+" sequence "+part);
  }
  if(process.argv.includes("--files")){
    const root="Temp/standard-sequence/"+key.replace(":","-")+"/";
    for(const name of expected){
      for(const side of ["baseline","candidate"])assert.ok(existsSync(root+side+"/"+name+".png"),key+" "+name);
      if(seq.differences[name])assert.ok(existsSync(root+name+"-diff.png"),key+" "+name);
    }
  }
  return [seq.frames,Math.min(...Object.values(seq.minimum)),label];
}
const rows=[];
for (const r of audit.rows){
  if(r.listing==="redirect"){assert.equal(gallery[r.key].redirect,"unlisted");continue;}
  validateImages(r.key);
  if(r.listing!=="public")continue;
  const v=gallery[r.key], trace=ownership[r.key];
  const history=controls[r.key];
  if (strict) assert.ok(history && !history.errors && history.start===history.reset && history.start===history.undo
    && history.edited!==history.start && history.restored===history.edited,r.key+" history");
  const t=times.get(r.key+"A");
  if(strict)assert.ok(t,r.key+" missing timings");
  const p95=t? t.row.runs.map(q=>q.cpu[1]).sort((a,b)=>a-b)[1] : "待测";
  const title=v.title.replace(/ · GameDev-AI$/,"").replaceAll("|","／");
  const passes=Object.keys(trace.materials).sort().join(", ");
  const host=r.key.startsWith("unity:")?"Unity 适配器":r.owner==="ink-slash"?"水墨宿主":"详情宿主";
  rows.push("| "+[title,"`"+r.key+"`","L"+r.level,host,layouts[v.layout],v.parameters.length,history?(history.errors?"复核":"通过"):"待测",
    r.owner.replaceAll("|","／"),lesson(r).replaceAll("|","／"),v.minimum,...verification(r.key),p95,passes].join(" | ")+" |");
}
const header=`# 公开案例迁移清单

共 ${rows.length} 张公开卡片。[长时播放和滑杆端点](sequences.json)覆盖 40 秒采样、两次拖动及当时可编辑的滑杆。[独立包](kits.json)按键记录实际下载、解包、隔离启动和参数回读。全部默认 A。试用入口在桌面链接中指定 pipeline=B 或 pipeline=C。

按键查阅 [源依赖、程序与分级](../dependencies.json)、[参数默认值、五个画面和逐区差分](gallery.json)、[运行时实际绘制与退出记录](ownership.json)。材质列包含公共展台、阴影和后处理，计数为采集到的参数控件数。局部最低分取五帧中所有 RGB 整图、中心、底部和 4×4 分区最小值。CPU 一列为 A 的三轮 P95 中位数，单位 ms。保留项以原工作区与候选版本的实际对照为依据，未给它们虚构 TSL 比较结果。

| 案例 | 键 | 级别 | 生命周期 | 布局 | 控件 | 撤销重置重放 | 实现 | 选型依据 | 五帧最低 % | 序列帧数 | 序列最低 % | 独立包 | CPU | 实测材质 |
|---|---|---|---|---|---:|---|---|---|---:|---:|---:|---|---:|---|
`;
if (strict) {
  assert.ok(hairTrial,"missing indexed hair performance");
  const focused=read("indexed/focus");
  for (const w of [960,390]){
    const {start,max,focus,reopen}=focused[w];
    const offset=(a,b)=>Math.hypot(...a.position.map((v,i)=>v-b.position[i]));
    assert.ok(max.length==="20" && max.length===reopen.length && offset(start,max)<1e-4 &&
      offset(max,focus)>20 && offset(focus,reopen)<.02,"displaced focus "+w);
  }
  const published=cases.map(r=>r.key).sort();
  for(const report of [controls, kits, sequences])assert.deepEqual(Object.keys(report).sort(),published);
  assert.deepEqual([...times.keys()].sort(),cases.flatMap(r=>["A",...r.desktopOptIn].map(route=>r.key+route)).sort());
}
writeFileSync(dir+"cases.md",header+rows.join("\n")+"\n");
console.log({cards:rows.length, routes:audit.summary.listings, timings:times.size});

// P50 / P95 / P99 remain separate. A median of three per-run quantiles is
// reproducible from the recorded runs and does not claim to pool raw samples.
function median(values) {
  if(values.length!==3 || !values.every(Number.isFinite)) return null;
  return values.slice().sort((a,b)=>a-b)[1];
}
function show(value, scale=1) {
  return value==null ? "—" : String(Number((value/scale).toFixed(4)));
}
function metrics(row) {
  const runs=row.runs;
  const stats=key=>[0,1,2].map(i=>median(runs.map(r=>r[key]?.[i])));
  const launch=(kind,key)=>show(median(row[kind].map(r=>r[key])));
  const cpu=stats("cpu"), gpu=stats("gpu");
  return [
    ["cold","warm"].map(k=>launch(k,"ready")).join(" / "),
    ["cold","warm"].map(k=>launch(k,"compileSubmit")).join(" / "),
    cpu.map(v=>show(v)).join(" / "),
    gpu[0]===null?"—":gpu.map(v=>show(v)).join(" / "),
    stats("interval").map(v=>show(v)).join(" / "),
    [stats("calls")[0],stats("triangles")[0]].map(v=>show(v)).join(" / "),
    ["geometries","textures"].map(k=>show(median(runs.map(r=>r.memory?.[k])))).join(" / "),
    show(median(runs.map(r=>r.memory?.total)),1024*1024),
    show(stats("bufferUploadBytes")[0],1024),
  ];
}
const perf=["# 正式详情性能记录","",
  "同设备 Edge，960×540，DPR 1，随机种子 93716。每轮使用新浏览器上下文，先打开一次，再在同页重访。重访后预热 60 帧，随后 600 次 RAF 各推进 1/60 秒并请求重绘，共 3 轮。这里的冷启动只隔离浏览器上下文，不清空系统、浏览器进程或驱动缓存。时间截止到环境就绪并完成合成等待。静态页日常空闲时可以跳过绘制。","",
  "单位为 ms。启动与编译两列依次列出冷、热两次。编译为 API 提交耗时，不含异步编译完成时间。CPU 为脚本提交，间隔含显示刷新节拍。三个数字依次为 P50、P95、P99，各自取三轮中位数。GPU 在 CPU 测量后另用 WebGL2 timer query 采样 60 帧，出现 disjoint 或不可用则留空。C 没有同口径的 GPU 计时。","",
  "绘制和资源只包含可观测数据。提交与三角形、缓冲上传量为帧中位数，纹理和几何数取轮末。资源 MiB 是现代 Three.js info.memory.total，无法等同物理显存。上传 KiB 只计 WebGL 缓冲数据与 WebGPU writeBuffer，未计像素纹理、映射初始化或驱动传输。原始三轮数据保留在同目录 timings.json 后缀文件。",""];
const head=["| 案例 | 路径 | 启动 | 编译提交 | CPU | GPU | 间隔 | 绘制 / 三角形 | 几何 / 纹理 | 资源 MiB | 上传 KiB |",
  "|---|---|---|---|---|---|---|---|---|---:|---:|"];
const before=read("baseline-timings");
perf.push("## 代表案例对照","",...head);
for(const [id,entry] of Object.entries(before)){
  const key=entry.key;
  perf.push("| "+[id,"原 A",...metrics(entry)].join(" | ")+" |");
  for(const r of "ABC"){
    const result=times.get(key+r);
    if(result)perf.push("| "+[id,r,...metrics(result.row)].join(" | ")+" |");
  }
}
if(hairTrial){
  perf.push("","## 表面毛发单独复测","",
    "全馆采样结束后，同一案例改用索引几何。下表和逐例表使用单独复测的新结果，其余卡片保留全馆数据。原始结果在 [调整前](indexed/gallery-baseline-timings.json) 和 [调整后](indexed/gallery-candidate-timings.json)。","",...head);
  for(const [id,row] of Object.entries(hairTrial)){
    perf.push("| "+["Surface Hair Strands",id==="old"?"调整前 A":"索引 A",...metrics(row)].join(" | ")+" |");
  }
}
if(existsSync(dir+"repeat/candidate-timings.json")){
  perf.push("","## 粒子与反射复测","","使用相同的基线与候选页面再次测量。两组成绩独立展示，观察系统负载变化，不选择其中更快的样本替换原结果。","",...head);
  const original=read("repeat/baseline-timings"), candidate=read("repeat/candidate-timings");
  for(const [key,row] of Object.entries(candidate)){
    perf.push("| "+[key,"原 A",...metrics(original[key])].join(" | ")+" |",
      "| "+[key,"A",...metrics(row)].join(" | ")+" |");
  }
}
perf.push("","## 公开卡片 A","",...head);
for(const {key} of cases){
  const result=times.get(key+"A");
  if(result)perf.push("| "+[gallery[key].title.replace(/ · GameDev-AI$/,"").replaceAll("|","／"),"A",...metrics(result.row)].join(" | ")+" |");
}
writeFileSync(dir+"performance.md",perf.join("\n")+"\n");
