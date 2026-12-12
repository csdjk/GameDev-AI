"""Audit every public Unity study in a real browser; write reproducible per-entry results.

python tools/audit-unity-interactions.py http://127.0.0.1:4988/GameDev-AI/ --resume
"""
import argparse
import asyncio
import base64
import json
import runpy
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.async_api import async_playwright

CAPTURE = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))
SETUP = """
() => {
 const stage=document.querySelector('#stage'), canvas=stage.querySelector('canvas');
 const grab=document.createElement('canvas'); grab.width=96;grab.height=54;
 const g=grab.getContext('2d',{willReadFrequently:true});
 const draw=()=>{g.drawImage(canvas,0,0,96,54);return g.getImageData(0,0,96,54).data;};
 const fine=document.createElement('canvas');fine.width=200;fine.height=112;
 const fg=fine.getContext('2d',{willReadFrequently:true});
 const detail=()=>{fg.drawImage(canvas,0,0,200,112);return fg.getImageData(0,0,200,112).data;};
 const diff=(a,b,threshold=3)=>{let n=0;for(let i=0;i<a.length;i+=4) if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>=threshold)n++;return n;};
 const read=e=>e.type==='checkbox'?e.checked:e.value;
 const set=(e,v)=>{
   if(e.type==='checkbox') e.checked=v;else e.value=String(v);
   e.dispatchEvent(new Event('input',{bubbles:true}));
   e.dispatchEvent(new Event('change',{bubbles:true}));
 };
 const alt=e=>{
   if(e.type==='checkbox')return !e.checked;
   if(e.type==='color')return e.value.toLowerCase()==='#55c87e'?'#dd3c2a':'#55c87e';
   if(e.tagName==='SELECT'){const choices=[...e.options].filter(o=>!o.disabled&&o.value!==e.value);return choices[0]?.value;}
   let low=Number(e.min),high=Number(e.max);
   if(!(high>low))return;
   return e.valueAsNumber<(low+high)/2?low+.82*(high-low):low+.18*(high-low);
 };
 function exercise(e,sample=true) {
   if(e.disabled || e.closest('[hidden]'))return;
   const id=e.dataset.parameter||e.dataset.studioKey||e.id||e.getAttribute('aria-label')||e.type;
   const a=read(e),next=alt(e);
   if(next===undefined)return;
   const before=sample?draw():null, fineBefore=sample?detail():null; set(e,next);
   if(e.type==='range' && e.value===a){set(e,+a==+e.max?e.min:e.max);}
   const b=read(e);let pixels=null,finePixels=null,dependentPixels=null,support=[];
   if(sample){galleryStep(0);pixels=diff(before,draw());
     if(!pixels)finePixels=diff(fineBefore,detail(),1);
     if(!pixels&&!finePixels&&!e.dataset.studioKey){
       const controls=e.closest('#properties,#scene-properties');
       const label=e.closest('[data-material]')?.dataset.material;
       const peers=[...(controls?.querySelectorAll('input[type=range]')||[])].filter(p=>
         p.closest('[data-material]')?.dataset.material===label&&p!==e&&!p.closest('[hidden]')&&p.dataset.parameter&&/threshold|power|strength|amount|fresnel|range|width|intensity|cutoff|alpha|opacity|speed|outline|scale|mask/i.test(p.dataset.parameter)).slice(0,6);
       const saved=peers.map(p=>read(p));support=peers.map(p=>p.dataset.parameter);
       for(const p of peers)set(p,alt(p));set(e,a);galleryStep(0);const A=detail();
       set(e,e.type==='range'?(+a===+e.max?e.min:e.max):next);galleryStep(0);
       dependentPixels=diff(A,detail(),1);peers.forEach((p,i)=>set(p,saved[i]));
     }
   }
   set(e,a);if(sample)galleryStep(0);
   const restored=read(e);
   return {key:id,changed:a!==b,restored:e.type==='range'?Math.abs(Number(a)-Number(restored))<.0001:restored===a,pixels,finePixels,dependentPixels,support};
 }
 function settle(){
   let noise=0;
   for(let i=0;i<16;i++){
     const a=detail();document.dispatchEvent(new Event('input',{bubbles:true}));galleryStep(0);
     noise=diff(a,detail(),1);if(!noise)break;
   }
   return noise;
 }
 function click(id){const e=document.getElementById(id);if(e&&!e.hidden&&!e.disabled)e.click();}
 const material=(host,scope)=>{
   const area=document.getElementById(host);
   if(!area || !area.children.length)return [];
   click(scope);
   for(const f of area.querySelectorAll('details'))f.open=true;
   const labels=new Set([...area.querySelectorAll('[data-material]')].map(node=>node.dataset.material));
   const fields=[...area.querySelectorAll('input[type=range], input[type=color],input[type=checkbox],.controls select')];
   const owner=e=>e.closest('[data-material]')?.dataset.material;
   if(fields.some(e=>!owner(e)))throw new Error('Missing material ownership in '+host);
   return [...labels].map(label=>{
     const noise=settle();
     const members=fields.filter(e=>owner(e)===label);
     return {material:label,replayNoise:noise,fields:members.map(e=>exercise(e)).filter(Boolean)};
   });
 };
 const info=()=>{
   const px=draw(),colors=new Set();let lo=255,hi=0;
   for(let i=0;i<px.length;i+=4){colors.add((px[i]<<16)|(px[i+1]<<8)|px[i+2]);const l=(px[i]+px[i+1]+px[i+2])/3;lo=Math.min(l,lo);hi=Math.max(l,hi);}
   return {colors:colors.size,span:Math.round(hi-lo),size:[canvas.width,canvas.height],subjects:stage.dataset.subjects};
 };
 window.unityAudit={
   draw,diff,info,mark(){this.marked=draw()},changed(){return diff(this.marked,draw())},
   photo(){const c=document.createElement('canvas');c.width=240;c.height=135;c.getContext('2d').drawImage(canvas,0,0,240,135);return c.toDataURL('image/jpeg',.85).split(',')[1];},
   params(){
    const effects=material('properties','effect-parameters-tab');
    const scene=material('scene-properties','preview-scene-parameters-tab');
    click('preview-scene-parameters-tab');
    for(const f of document.querySelectorAll('#scene-settings details'))f.open=true;
    const studio=[...document.querySelectorAll('[data-studio-key]')].map(e=>exercise(e,e.dataset.studioKey==='exposure')).filter(Boolean);
    const render=document.querySelector('#render-output'), outputs=[];
    if(render){const first=render.value;for(const o of render.options){const before=draw();set(render,o.value);galleryStep(0);outputs.push({name:o.value,selected:render.value===o.value,pixels:diff(before,draw())});}set(render,first);galleryStep(0);}
    const tools=[...document.querySelectorAll('.edit-bar input[type=range],.edit-bar input[type=color],.edit-bar select')].map(e=>exercise(e)).filter(Boolean);
    return {effects,scene,studio,outputs,tools};
   },
   tabs(){
    const data={};for(const key of ['parameters','prompt','source']){
     const button=document.querySelector('#tab-'+key);if(button.hidden)continue;
     button.click(); const pane=document.querySelector('#pane-'+key);
     data[key]={selected:button.ariaSelected==='true'&&!pane.hidden,chars:pane.innerText.trim().length};
    }
    click('tab-parameters');return data;
   }
 };
}
"""

async def steps(page, count=2, delta=0):
    await page.evaluate("([n,dt])=>{for(let i=0;i<n;i++)galleryStep(dt)}", [count, delta])

async def action(page, key):
    return await page.evaluate("key=>window.unityAudit[key]()", key)

async def inspect(page, base, item, dest, index):
    key = item["id"]
    row = {k:item[k] for k in ("id","name","kind","group")}
    row["errors"], row["warnings"] = [], []
    def issue(message):
        if message not in row["errors"]: row["errors"].append(message[:750])
    def console(msg):
        if msg.type == "error": issue(msg.text)
    def response(res):
        if res.status >= 400: issue(f"HTTP {res.status} {res.url}")
    def error(e): issue(str(e))
    for ev, cb in (("console",console),("response",response),("pageerror",error)): page.on(ev,cb)
    try:
        url=CAPTURE["default_url"](base,"unity",key)+"&t=0.267"
        await CAPTURE["open_preview"](page,base,"unity",key,url)
        canvas=page.locator("#stage canvas").first
        await canvas.scroll_into_view_if_needed()
        await page.evaluate("galleryComposited()")
        await steps(page,2)
        await page.evaluate(SETUP)
        row["title"]=await page.locator("#case-title").inner_text()
        row["hint"]=await page.locator("#navigation-hint").text_content()
        row["assetNotes"]=await page.locator("#stage").get_attribute("data-notes")
        row["frame"]=await action(page,"info")
        jpeg=await action(page,"photo")
        (dest/"frames"/(key+".jpg")).write_bytes(base64.b64decode(jpeg))
        if row["frame"]["colors"]<12 or row["frame"]["span"]<9: row["warnings"].append("low-contrast-startup")
        row["tabs"]=await action(page,"tabs")
        if any(not v["selected"] for v in row["tabs"].values()): issue("Tab not selectable")
        rect=await canvas.bounding_box();x=rect["x"]+rect["width"]*.53;y=rect["y"]+rect["height"]*.53
        assert await canvas.evaluate("(e,[x,y])=>document.elementFromPoint(x,y)===e",[x,y]), "Canvas obstructed"
        async def drag(button,dx,dy):
            await page.mouse.move(x,y);await page.mouse.down(button=button)
            await page.mouse.move(x+dx,y+dy,steps=2);await page.mouse.up(button=button);await steps(page,3)
        is_editor=await page.locator(".edit-bar button").count() >= 4
        if is_editor: await page.locator(".edit-bar button").first.evaluate("e=>e.click()")
        row["camera"]={}
        for button in ["middle","right","left"]:
            await action(page,"mark");await drag(button,37,-16)
            row["camera"][button]=await action(page,"changed")
            await page.locator("#focus-subject").evaluate("e=>e.click()");await steps(page,2)
            row["camera"][button+"Focused"]=await action(page,"changed")
            await page.locator("#reset").evaluate("e=>e.click()");await steps(page,2)
        await action(page,"mark");await page.mouse.move(x,y);await page.mouse.wheel(0,-140)
        await page.evaluate("galleryComposited()");await steps(page,4)
        row["camera"]["wheel"]=await action(page,"changed")
        await page.locator("#reset").evaluate("e=>e.click()");await steps(page,2)
        paused=page.locator("#pause")
        if await paused.is_visible():
            await action(page,"mark")
            await paused.evaluate("e=>e.click()");await steps(page,6,.08)
            playing=await paused.get_attribute("aria-pressed")=="false"
            motion=await action(page,"changed")
            later=None
            if not motion:
                await steps(page,32,.1)
                later=await action(page,"changed")
            await paused.evaluate("e=>e.click()");await steps(page,2)
            stopped=await paused.get_attribute("aria-pressed")=="true"
            await action(page,"mark");await steps(page,10,.10)
            frozen_difference=await action(page,"changed")
            row["playback"]={"play":playing,"pause":stopped,"changedPixels":motion,"laterPixels":later,"pausedPixels":frozen_difference}
            if not playing or not stopped:issue("Playback button did not switch state")
        if is_editor or not any(row["hint"].startswith(t) for t in ["Drag to orbit","Static study"]):
            if is_editor:await page.locator(".edit-bar button").nth(1).evaluate("e=>e.click()")
            await action(page,"mark")
            await page.mouse.click(x,y)
            await steps(page,2,0)
            tapped=await action(page,"changed")
            await drag("left",18,9)
            await steps(page,3,.04)
            row["primary"]={"pixels":await action(page,"changed"),"tapPixels":tapped,"editor":bool(is_editor)}
            if is_editor:
                bar=page.locator(".edit-bar button")
                await bar.nth(2).evaluate("e=>e.click()");await page.mouse.click(x,y)
                await bar.nth(3).evaluate("e=>e.click()");await bar.first.evaluate("e=>e.click()")
        # Discard orbit inertia before measuring isolated parameter differences.
        await page.locator("#reset").evaluate("e=>e.click()");await steps(page,3)
        row["controls"]=await action(page,"params")
        groups=row["controls"]["effects"]+row["controls"]["scene"]
        for group in groups:
            for field in group["fields"]:
                if not field["restored"] or not field["changed"]:row["warnings"].append("field:"+group["material"]+"/"+field["key"])
        row["status"]="error" if row["errors"] else "checked"
    except Exception as exc:
        issue(type(exc).__name__+": "+str(exc));row["status"]="error"
    finally:
        for ev,cb in (("console",console),("response",response),("pageerror",error)):page.remove_listener(ev,cb)
    return row

async def run(args):
    base=args.site.rstrip("/")+"/";out=args.out;out.parent.mkdir(parents=True,exist_ok=True)
    (out.parent/"frames").mkdir(exist_ok=True)
    def fetch(name):return json.load(urlopen(base+name))
    manifest, exclusions=fetch("unity-index.json"),set(fetch("gallery-curation.json")["hidden"])
    items=[item for slot in ["scenes","programs"] for item in manifest[slot] if "unity:"+item["id"] not in exclusions]
    if args.ids:items=[i for i in items if i["id"] in args.ids]
    if args.limit:items=items[:args.limit]
    seen=set()
    if args.resume and out.exists(): seen={json.loads(l)["id"] for l in out.read_text("utf8").splitlines() if json.loads(l)["status"]=="checked"}
    queue=asyncio.Queue()
    for i,item in enumerate(items):
        if item["id"] not in seen:queue.put_nowait((i,item))
    done=len(seen); start=time.monotonic()
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(args=["--use-angle=d3d11","--enable-webgl","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--disable-background-timer-throttling","--disable-renderer-backgrounding"])
        async def worker():
            nonlocal done
            ctx=await browser.new_context(viewport={"width":1040,"height":730},device_scale_factor=1)
            await ctx.add_init_script(CAPTURE["CLOCK"])
            # A small but visible real render target keeps the exhaustive run repeatable.
            await ctx.add_init_script("""document.addEventListener('DOMContentLoaded',()=>{
              const s=document.createElement('style');s.textContent='#stage{width:400px!important;height:225px!important;min-height:0!important;max-height:none!important;aspect-ratio:auto!important}';document.head.append(s)
            })""")
            while not queue.empty():
                i,item=queue.get_nowait();p=await ctx.new_page()
                try:row=await inspect(p,base,item,out.parent,i)
                finally:await p.close()
                with out.open("a",encoding="utf8") as f:f.write(json.dumps(row,ensure_ascii=False)+"\n")
                done+=1
                if done%12==0 or row["status"]!="checked": print(done,len(items),item["name"],row["errors"][:1],f"{time.monotonic()-start:.0f}s",flush=True)
            await ctx.close()
        await asyncio.gather(*(worker() for _ in range(args.jobs)))
        await browser.close()
    print("completed",done,"of",len(items),flush=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site");parser.add_argument("--jobs",type=int,default=3)
    parser.add_argument("--out",type=Path,default=Path("Temp/full-audit/unity.jsonl"))
    parser.add_argument("--limit",type=int);parser.add_argument("--ids",nargs="+");parser.add_argument("--resume",action="store_true")
    asyncio.run(run(parser.parse_args()))
