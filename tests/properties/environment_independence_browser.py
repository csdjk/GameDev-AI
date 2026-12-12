"""GPU regression: the display sky must never own the environment sampled by materials."""
import asyncio, os, runpy
from pathlib import Path
from PIL import ImageChops, ImageStat
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("PROPERTY_BASE_URL", "http://localhost:5189/GameDev-AI/")
SKY = runpy.run_path(str(ROOT / "tests/properties/skybox_browser.py"))
POOL = runpy.run_path(str(ROOT / "tests/properties/pool_reflection_browser.py"))
CAP = SKY["CAPTURE"]
BASE = SKY["BASE"]
PROBE = r"""
(()=>{
 const proto=WebGL2RenderingContext.prototype, ids=new WeakMap(), programs=new WeakMap();
 // For Three's built-in PBR programs inspect actual renderer material
 // properties. The WebGL uniform sampler cache can outlive a draw/program
 // transition, so a raw texture-unit lookup is not authoritative here.
 window.__THREE_DEVTOOLS__=new EventTarget();
 let studioScene,studioRenderer;
 window.__THREE_DEVTOOLS__.addEventListener("observe",e=>{
   const scene=e.detail;
   if(!scene?.isScene)return;
   const old=scene.onAfterRender;
   scene.onAfterRender=function(renderer,...args){
     old.call(this,renderer,...args);
     if(this.userData.studioEnvironment){studioScene=this;studioRenderer=renderer;}
   };
 });
 window.nativeEnvironmentSamples=()=>{
   if(!studioScene||!studioRenderer)return {};
   const result={};
   studioScene.traverseVisible(object=>{
     for(const material of Array.isArray(object.material)?object.material:[object.material]){
       if(!material||!(material.isMeshStandardMaterial||material.isMeshPhongMaterial||material.isMeshLambertMaterial))continue;
       const props=studioRenderer.properties.get(material);
       if(!props.envMap)continue;
       result["standard:"+material.uuid]={texture:props.envMap.uuid,enabled:props.envMap===studioScene.environment,
         strength:studioScene.environmentIntensity,rotation:studioScene.environmentRotation.toArray()};
     }
   });
   return result;
 };
 let serial=0, records={};
 const id=t=>{if(!t)return 0;if(!ids.has(t))ids.set(t,++serial);return ids.get(t);};
 const loc=(g,p,name)=>g.getUniformLocation(p,name);
 function sample(g,p,l) {
   if(!l)return 0;
   const old=g.getParameter(g.ACTIVE_TEXTURE), unit=g.getUniform(p,l);
   g.activeTexture(g.TEXTURE0+unit);
   const tex=g.getParameter(g.TEXTURE_BINDING_2D)||g.getParameter(g.TEXTURE_BINDING_CUBE_MAP);
   g.activeTexture(old);
   return id(tex);
 }
 function draw(g){
   const p=g.getParameter(g.CURRENT_PROGRAM);if(!p)return;
   if(!programs.has(p)){
     const map=loc(g,p,"studioEnvironmentMap"), standard=loc(g,p,"envMap");
     if(map)programs.set(p,{key:loc(g,p,"poolReflectionAvailable")?"pool":"custom:"+id(p),map,enabled:loc(g,p,"studioEnvironmentEnabled"),strength:loc(g,p,"studioEnvironmentIntensity"),rotation:loc(g,p,"studioEnvironmentRotation")});
     else if(standard&&loc(g,p,"envMapIntensity"))programs.set(p,{key:"standard:"+id(p),map:standard,strength:loc(g,p,"envMapIntensity")});
     else programs.set(p,null);
   }
   const s=programs.get(p);if(!s)return;
   records[s.key]={texture:sample(g,p,s.map),enabled:s.enabled?!!g.getUniform(p,s.enabled):true,
     strength:s.strength?g.getUniform(p,s.strength):null,rotation:s.rotation?Array.from(g.getUniform(p,s.rotation)):null};
 }
 for(const name of ["drawElements","drawArrays","drawElementsInstanced","drawArraysInstanced"]){
   const old=proto[name];proto[name]=function(...args){const value=old.apply(this,args);draw(this);return value;};
 }
 window.resetEnvironmentSamples=()=>{records={}};
 window.readEnvironmentSamples=()=>({...records,...window.nativeEnvironmentSamples()});
})();
"""

async def snapshot(page, stage):
    await page.evaluate('()=>{resetEnvironmentSamples();document.dispatchEvent(new Event("studiosettingschange",{bubbles:true}));galleryStep(0);galleryStep(0);}')
    image = await CAP["frame"](page, None, stage, False)
    records = await page.evaluate("readEnvironmentSamples()")
    return image, records

def relevant(records, kind):
    return {key:value for key,value in records.items() if (key==kind or key.startswith(kind+":")) and (kind!="standard" or "-" in key)}

def mean_diff(a,b):
    return sum(ImageStat.Stat(ImageChops.difference(a,b)).mean)

async def verify(ctx, source, key, kind):
    page = await ctx.new_page()
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type=="error" and ("Shader Error" in m.text or "GL_INVALID" in m.text) else None)
    try:
        url=CAP["default_url"](BASE,source,key)+("&t=0.82" if source=="unity" else "&time=0&paused=1")+"&studio.aa=0&studio.autoExposure=0"
        if kind=="pool" and key.startswith("bff6"):
            url += "&camera=12,1.2,18,0.225,-2.649,1.571,1,0,0,0,1"
        stage=await CAP["open_preview"](page,BASE,source,key,url)
        await SKY["ready"](page,"default","hidden")
        default, records = await snapshot(page,stage)
        before=relevant(records,kind)
        assert before and all(v["enabled"] and bool(v["texture"]) for v in before.values()),(source,key,before,records)
        await SKY["choose"](page,"daylight"); await SKY["ready"](page,"daylight","hidden")
        daylight, records=await snapshot(page,stage)
        reflected=relevant(records,kind)
        assert reflected and all(v["enabled"] and bool(v["texture"]) for v in reflected.values()),(source,key,reflected)
        assert set(v["texture"] for v in reflected.values()) != set(v["texture"] for v in before.values()),(source,key,"selected HDR not bound",before,reflected)
        await SKY["edit"](page,"environmentIntensity",.55)
        await SKY["edit"](page,"environmentRotation",67)
        off,records=await snapshot(page,stage)
        reference=relevant(records,kind)
        assert reference and all(0<v["strength"]<1 for v in reference.values()),(source,key,reference)
        pool_before=await page.evaluate("readPoolMirror()") if kind=="pool" else None
        await SKY["edit"](page,"environmentBackground",1)
        await SKY["ready"](page,"daylight","ready",2048)
        on,records=await snapshot(page,stage)
        current=relevant(records,kind)
        assert current==reference,(source,key,"display sky modified material reflection uniforms",reference,current)
        if kind=="pool":
            pool_on=await page.evaluate("readPoolMirror()")
            assert pool_on["transparent"]>0 and pool_on["covered"]>0,(source,key,pool_on)
            assert abs(pool_on["hash"]-pool_before["hash"]) < max(.1,abs(pool_before["hash"])*.00001),(source,key,pool_before,pool_on)
        # The pool's steep default view is filled by the real studio floor.
        # Require actual visible sky changes in the lower view and other studies.
        if kind!="pool" or key.startswith("bff6"):
            assert mean_diff(off,on)>1,(source,key,"background did not change",mean_diff(off,on))
        await SKY["edit"](page,"environmentBackground",0)
        await SKY["ready"](page,"daylight","hidden")
        restored,records=await snapshot(page,stage)
        assert relevant(records,kind)==reference,(source,key,"hidden sky changed lighting")
        await SKY["choose"](page,"overcast");await SKY["ready"](page,"overcast","hidden")
        overcast,records=await snapshot(page,stage)
        changed=relevant(records,kind)
        assert changed and set(v["texture"] for v in changed.values())!=set(v["texture"] for v in reference.values()),(source,key,"HDR switch failed")
        assert mean_diff(restored,overcast)>.1,(source,key,"hidden sky HDR switch made no visual difference")
        assert not errors,(source,key,errors)
        print("PASS",source,key,kind,"default/HDR bindings; intensity/rotation; sky independence; visual HDR delta",round(mean_diff(restored,overcast),3),flush=True)
    finally: await page.close()

async def main():
    async with async_playwright() as p:
        async with await p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"]) as browser:
            ctx=await browser.new_context(viewport={"width":1152,"height":710},device_scale_factor=1)
            await ctx.add_init_script(CAP["INIT"])
            await ctx.add_init_script(POOL["PROBE"])
            await ctx.add_init_script(PROBE)
            try:
                for source,key,kind in [
                    ("unity","c0a98ebe50e106b4b80c9f737e91af2d","pool"),
                    ("unity","bff6d3012e734504aaed5ab8fa0ab0e3","pool"),
                    ("unity","a7cdc157fb292c04681a6ad51602a303","custom"),
                    ("urp","be6e1db7f55e03c49970d1fff643f9c1","custom"),
                    ("urp","665b84ea3fd46bd4caae9d4f3b7e3024","custom"),
                    ("skills","coyote-time","standard"),
                ]:
                    await verify(ctx,source,key,kind)
            finally: await ctx.close()

if __name__=="__main__":
    asyncio.run(main())
