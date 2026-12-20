"""Real WebGL smoke test for separate 128-face lighting and lazy photographic skyboxes."""
import asyncio
import os
import runpy
from pathlib import Path

from PIL import ImageChops
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
CAPTURE = runpy.run_path(str(ROOT / "tools/capture-effect-covers.py"))
GPU_PROBE = '(() => {\n const p=WebGL2RenderingContext.prototype;\n const images=new WeakMap(), programs=new WeakMap();\n window.__skyDraws=[];\n for(const name of ["texStorage2D","texImage2D"]){\n   const original=p[name];\n   p[name]=function(...args){\n     const result=original.apply(this,args);\n     if(args[0]===this.TEXTURE_2D){\n       const w=name==="texStorage2D"?args[3]:args[3], h=name==="texStorage2D"?args[4]:args[4];\n       if(typeof w==="number"&&typeof h==="number"&&(name==="texStorage2D"||args[1]===0)){\n         const tex=this.getParameter(this.TEXTURE_BINDING_2D);\n         if(tex) images.set(tex,[w,h]);\n       }\n     }\n     return result;\n   };\n }\n for(const name of ["drawElements","drawArrays"]){\n   const original=p[name];\n   p[name]=function(...args){\n     const program=this.getParameter(this.CURRENT_PROGRAM);\n     if(program){\n       let loc=programs.get(program);\n       if(loc===undefined){\n         loc=this.getUniformLocation(program,"studioBackdropPanorama")||null;\n         programs.set(program,loc);\n       }\n       if(loc){\n         const unit=this.getUniform(program,loc), previous=this.getParameter(this.ACTIVE_TEXTURE);\n         this.activeTexture(this.TEXTURE0+unit);\n         const tex=this.getParameter(this.TEXTURE_BINDING_2D), size=images.get(tex);\n         this.activeTexture(previous);\n         if(size) window.__skyDraws.push(size.join("x"));\n       }\n     }\n     return original.apply(this,args);\n   };\n }\n})();'
BASE = os.environ.get("PROPERTY_BASE_URL", "http://127.0.0.1:4947/GameDev-AI/").rstrip("/") + "/"

async def ready(page, env, sky=None, width=None):
    await page.wait_for_function("""([env, sky, width])=>{
        window.galleryStep(0);
        const c=document.querySelector('canvas[data-environment-state]');
        return c && c.dataset.environmentActive===env &&
          ['ready','idle'].includes(c.dataset.environmentState) &&
          (sky===null || c.dataset.skyboxState===sky) &&
          (width===null || c.dataset.skyboxResolution===String(width));
    }""", arg=[env, sky, width], timeout=45000, polling=100)
    await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")

async def edit(page, key, value):
    field = page.locator("#studio-" + key)
    await field.wait_for(state="attached", timeout=45000)
    await field.evaluate("""(field,value)=>{
        if(field.type==='checkbox') field.checked=Boolean(value);
        else field.value=String(value);
        field.dispatchEvent(new Event('input',{bubbles:true}));
        field.dispatchEvent(new Event('change',{bubbles:true}));
    }""", value)

async def choose(page, name):
    field=page.locator('input[name="studio-environment"][value="'+name+'"]')
    await field.wait_for(state="attached")
    await field.evaluate("(field)=>{field.checked=true;field.dispatchEvent(new Event('change',{bubbles:true}))}")

async def frame(page, stage):
    return await CAPTURE["frame"](page, None, stage, layered=False)

async def bound_sky(page, stage, width):
    image = await frame(page,stage)
    sizes = await page.evaluate("window.__skyDraws")
    assert f"{width}x{width//2}" in sizes, (width,sizes[-30:])
    return image

def changed(a,b):
    maximum=ImageChops.lighter(*ImageChops.difference(a,b).split()[:2])
    maximum=ImageChops.lighter(maximum,ImageChops.difference(a,b).split()[2])
    return sum(maximum.histogram()[3:])

# The authored overhead water view contains no sky. Use a low camera on
# the retained pool, not its retired alias (which strips effect-specific state).
POOL = "c0a98ebe50e106b4b80c9f737e91af2d"
POOL_HORIZON = "&camera=12,1.2,18,0.225,-2.649,1.571,1,0,0,0,1"

async def verify(context, source, key, full=False):
    page=await context.new_page()
    requests=[]; errors=[]
    page.on("request",lambda req: requests.append(req.url) if "/environments/" in req.url else None)
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.on("console",lambda msg: errors.append(msg.text) if msg.type=="error" and ("Shader Error" in msg.text or "VALIDATE_STATUS" in msg.text) else None)
    try:
        # Start on the procedural sky even if the case has its own saved HDR.
        url=CAPTURE["default_url"](BASE,source,key)+("&t=0" if source=="unity" else "&time=0&paused=1")+"&studio.environment=default"
        if key == POOL:
            url += POOL_HORIZON
        stage=await CAPTURE["open_preview"](page,BASE,source,key,url)
        await ready(page,"default","hidden")
        await choose(page,"daylight")
        await ready(page,"daylight","hidden")
        assert any("daylight-lighting.hdr" in req for req in requests),requests
        assert not any("-sky-" in req for req in requests),requests
        await edit(page,"environmentBackground",1)
        await ready(page,"daylight","ready",2048)
        assert any("daylight-sky-2k.hdr.gz" in req for req in requests),requests
        high=await bound_sky(page,stage,2048)
        await edit(page,"skyboxBlur",1)
        blurry=await frame(page,stage)
        assert changed(high,blurry)>100,(source,key,"blur has no visible effect")
        await edit(page,"skyboxBlur",0)
        if full:
            await edit(page,"skyboxResolution",1)
            await ready(page,"daylight","ready",1024)
            low=await bound_sky(page,stage,1024)
            print(f"1K/2K pixel difference: {changed(high,low)}",flush=True)
            await edit(page,"skyboxResolution",3)
            await ready(page,"daylight","ready",4096)
            assert any("daylight-sky-4k.hdr.gz" in req for req in requests)
            ultra=await bound_sky(page,stage,4096)
            print(f"1K/4K pixel difference: {changed(ultra,low)}",flush=True)
            out=ROOT/"Temp/environment-presets"
            out.mkdir(parents=True, exist_ok=True)
            high.save(out/"skybox-check-2k.png")
            ultra.save(out/"skybox-check-4k.png")
            low.save(out/"skybox-check-1k.png")
            # Failed HD request retains the existing visible panorama, not black.
            await page.route("**/overcast-sky-4k.hdr.gz", lambda route: route.abort())
            await choose(page,"overcast")
            await ready(page,"overcast","error",512)
            await page.unroute("**/overcast-sky-4k.hdr.gz")
            await edit(page,"skyboxResolution",2)
            await ready(page,"overcast","ready",2048)
        await edit(page,"environmentBackground",0)
        await ready(page,"overcast" if full else "daylight","hidden")
        await choose(page,"default")
        await ready(page,"default","hidden")
        await edit(page,"environmentBackground",1)
        await ready(page,"default","procedural")
        procedural=await frame(page,stage)
        assert procedural.getbbox() is not None
        assert not errors,errors
        print(f"PASS {source}:{key} | lighting only; 2K; blur; default procedural; "+("1K/4K; failure recovery; " if full else "")+"no shader/page errors",flush=True)
    finally:
        await page.close()

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        context=await browser.new_context(viewport={"width":1152,"height":710},device_scale_factor=1)
        await context.add_init_script(CAPTURE["INIT"])
        await context.add_init_script(GPU_PROBE)
        try:
            await verify(context,"unity",POOL,True)
            await verify(context,"urp","9d6974a7dcdd5e14cac1cf808c3721ab")
            await verify(context,"skills","sdf-particle-collision")
        finally:
            await context.close()
            await browser.close()

if __name__=="__main__":
    asyncio.run(main())
