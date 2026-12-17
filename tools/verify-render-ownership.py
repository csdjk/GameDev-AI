"""Observe real Three.js draws and teardown on the default gallery host."""
import argparse
import asyncio
import json
import runpy
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright

parser = argparse.ArgumentParser()
parser.add_argument("site")
parser.add_argument("--out", type=Path, default=Path("docs/rendering/standard/ownership.json"))
parser.add_argument("--jobs", type=int, default=2)
parser.add_argument("--key", action="append")
args = parser.parse_args()
assert urlsplit(args.site).hostname in ("localhost", "127.0.0.1")
capture = runpy.run_path("tools/capture-effect-covers.py")
audit = json.loads(Path("docs/rendering/dependencies.json").read_text("utf8"))
keys = [r["key"] for r in audit["rows"] if r["listing"] != "redirect"]
keys.append("unity:98e86a5e8b2c4c54e85b1b38e49c1393")  # saved Autumn exercises

instrument = """
window.__THREE_DEVTOOLS__=new EventTarget();
window.trace={renderers:0,retired:0,materials:{},instances:0,skinned:0};
const seenGeometries=new Set(), seenMaterials=new Set(), targets=new Set();
const labels=new WeakMap();
function watch(set,resource){
 if(!resource||set.has(resource))return;
 set.add(resource);
 resource.addEventListener('dispose',()=>set.delete(resource));
}
__THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
 if(!r.isWebGLRenderer)return;
 trace.renderers++;
 const draw=r.renderBufferDirect,bind=r.setRenderTarget,retire=r.dispose;
 r.renderBufferDirect=function(camera,scene,g,m,o){
   if(!labels.has(g))labels.set(g,[g.type,g.attributes.position?.count,o.name||o.parent?.name||o.type,m.type]);
   if(!labels.has(m))labels.set(m,m.defines?.VSM_SAMPLES?'VSM':m.type);
   watch(seenMaterials,m);watch(seenGeometries,g);
   trace.materials[m.type]=(trace.materials[m.type]||0)+1;
   if(o.isInstancedMesh||g.isInstancedBufferGeometry)trace.instances++;
   if(o.isSkinnedMesh)trace.skinned++;
   return draw.apply(this,arguments);
 };
 r.setRenderTarget=function(t){watch(targets,t);return bind.apply(this,arguments)};
 r.dispose=function(){trace.retired++;return retire.apply(this,arguments)};
});
window.remainingOwned=()=>({geometries:[...seenGeometries].map(g=>labels.get(g)), materials:[...seenMaterials].map(m=>labels.get(m))});
window.measureOwned=()=>({
 materials:seenMaterials.size,geometries:seenGeometries.size,targets:targets.size,
 ... (seenMaterials.size?{materialTypes:[...new Set([...seenMaterials].map(m=>m.type))].sort()}:{}),
});
"""
finish = """async stage=>{
 const canvas=document.querySelector(stage+' canvas');
 trace.layout=canvas.dataset.effectLayout;
 trace.route=canvas.dataset.rendererRoute||'A';
 for(let i=0;i<8;i++)galleryStep(1/30);
 trace.live=measureOwned();
 window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}));
 await galleryComposited();
 trace.after=measureOwned();
 trace.remaining=remainingOwned();
 return trace;
}"""

async def main():
    args.out.parent.mkdir(exist_ok=True,parents=True)
    report=json.loads(args.out.read_text("utf8")) if args.key and args.out.exists() else {}
    queue=list(args.key or keys)
    assert all(k in keys for k in queue)
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(channel="msedge",args=["--enable-gpu"])
        async def worker():
            ctx=await browser.new_context(viewport={"width":960,"height":540},device_scale_factor=1)
            await ctx.add_init_script(capture["capture_layout"](960,540)+instrument)
            while queue:
                key=queue.pop(0)
                page=await ctx.new_page()
                errors=[]
                page.on("pageerror", lambda e: errors.append(str(e)[:240]))
                try:
                    stage=await capture["open_preview"](page,args.site.rstrip("/")+"/",*key.split(":"))
                    row=await page.evaluate(finish,stage)
                    if row["renderers"]!=1 or not row["materials"]: errors.append("Unexpected draw path")
                except Exception as e:
                    row={}
                    errors.append(str(e)[:200])
                finally:
                    await page.close()
                if errors: row["errors"]=errors
                report[key]=row
                if errors or len(report)%20==0: print(len(report),key,errors,flush=True)
            await ctx.close()
        await asyncio.gather(*(worker() for _ in range(args.jobs)))
        await browser.close()
    args.out.write_text(json.dumps(report,indent=1,sort_keys=True)+"\n","utf8")
    invalid=[key for key,row in report.items() if row.get("errors")]
    if invalid:raise SystemExit(f"Check ownership: {invalid}")

asyncio.run(main())
