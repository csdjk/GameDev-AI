"""Exercise one effect edit through the real history, reset and link per card."""
import argparse
import asyncio
import json
from pathlib import Path
import runpy
from urllib.parse import urlsplit
from playwright.async_api import async_playwright

parser=argparse.ArgumentParser()
parser.add_argument("site")
parser.add_argument("--jobs",type=int,default=2)
parser.add_argument("--out",type=Path,default=Path("docs/rendering/standard/controls.json"))
parser.add_argument("--key",action="append")
args=parser.parse_args()
assert urlsplit(args.site).hostname in ("localhost","127.0.0.1")
capture=runpy.run_path("tools/capture-effect-covers.py")
rows=json.loads(Path("docs/rendering/dependencies.json").read_text("utf8"))["rows"]
keys=[r["key"] for r in rows if r["listing"]=="public"]
gallery=json.loads(Path("docs/rendering/standard/gallery.json").read_text("utf8"))
probe="""async id=>{
 const wait=async()=>{galleryStep(0);await Promise.resolve();galleryStep(0)};
 const get=()=>document.getElementById(id);
 const value=()=>get()?.value;
 const start=value();
 const button=document.querySelector('.preview-panel-toggle');
 if(button?.getAttribute('aria-expanded')!=='true')button?.click();
 await wait();
 const field=get();
 const key=Number(start)>(Number(field.min)+Number(field.max))/2?'Home':'End';
 const choice=key==='Home'?field.min:field.max;
 const send=(node,type,key,ctrlKey=false)=>node.dispatchEvent(new KeyboardEvent(type,{key,ctrlKey,bubbles:true,cancelable:true}));
 function edit(){
   const node=get();
   send(node,'keydown',key);
   node.value=choice;
   node.dispatchEvent(new Event('input',{bubbles:true}));
   node.dispatchEvent(new Event('change',{bubbles:true}));
   send(node,'keyup',key);
 }
 edit();
 await wait();
 const edited=value();
 window.copiedLink=undefined;
 document.querySelector('#share,#ink-share').click();
 await wait();
 if(!window.copiedLink)throw Error('Share did not produce a link');
 const query=new URL(window.copiedLink).search;
 send(document,'keydown','z',true);
 send(document,'keyup','z',true);
 await wait();
 const undo=value();
 edit();
 await wait();
 const reset=document.querySelector('[data-history-action=reset]');
 const enabled=!!reset&&!reset.disabled;
 reset?.click();
 await wait();
 return {id,start,edited,undo,reset:value(),enabled,query};
}"""

async def check(page,key):
    family,name=key.split(":")
    url=args.site.rstrip("/")+"/"
    await capture["open_preview"](page,url,family,name)
    row=await page.evaluate(probe,gallery[key]["range"])
    if row["start"]==row["edited"]: raise ValueError(("unchanged",row["id"],row["start"]))
    query=row.pop("query")
    href=capture["default_url"](url,family,name).split("?")[0]+query
    await capture["open_preview"](page,url,family,name,href=href)
    row["restored"]=await page.evaluate("id=>document.getElementById(id)?.value",row["id"])
    return row

async def main():
    report=json.loads(args.out.read_text("utf8")) if args.key and args.out.exists() else {}
    queue=list(args.key or keys)
    assert all(k in keys for k in queue)
    async with async_playwright() as pw:
        b=await pw.chromium.launch(channel="msedge",args=["--enable-gpu"])
        async def worker():
            ctx=await b.new_context(viewport={"width":1280,"height":800},device_scale_factor=1)
            await ctx.add_init_script(capture["CLOCK"]+
                "Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedLink=text}}});"+
                "let seed=93716;Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;")
            while queue:
                key=queue.pop(0)
                page=await ctx.new_page()
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)[:160]))
                try:
                    result=await check(page,key)
                    for left,right in [("start","undo"),("start","reset"),("edited","restored")]:
                        if result[left]!=result[right]:errors.append(right)
                    if not result["enabled"]:errors.append("reset disabled")
                except Exception as e:
                    result={}
                    errors.append(str(e)[:160])
                finally:await page.close()
                if errors:result["errors"]=errors
                report[key]=result
                if errors or len(report)%20==0: print(len(report),key,errors,flush=True)
            await ctx.close()
        await asyncio.gather(*(worker() for _ in range(args.jobs)))
        await b.close()
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_text(json.dumps(report,indent=1,sort_keys=True)+"\n","utf8")
    bad=[k for k,v in report.items() if v.get("errors")]
    if bad:raise SystemExit(f"Check {len(bad)} controls")
    print(len(report),"undo/reset/reload checks passed")

asyncio.run(main())
