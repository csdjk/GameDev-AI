"""RainRipple source textures, three ground materials, authored environment and interaction."""
import asyncio, io, os, runpy, tempfile
from pathlib import Path
from PIL import Image, ImageChops
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
KEY="401f0a5809e790340a852c9f1388956e"
PROBE="""(()=>{
 const gl=WebGL2RenderingContext.prototype,original=gl.shaderSource;
 window.__wetShaders=[];
 gl.shaderSource=function(shader,source){if(source.includes('wetAtlas('))window.__wetShaders.push(source);return original.call(this,shader,source)};
})()"""
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
  ctx=await b.new_context(viewport={"width":1440,"height":900},reduced_motion="reduce",color_scheme="dark")
  await ctx.add_init_script(CAP["CLOCK"])
  await ctx.add_init_script(PROBE)
  page=await ctx.new_page(); errors=[]
  page.on("pageerror",lambda e:errors.append(str(e)))
  page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
  try:
   stage=await CAP["open_preview"](page,BASE,"urp",KEY,CAP["default_url"](BASE,"urp",KEY)+"&time=.4&paused=1")
   canvas=page.locator(stage+" canvas").first
   await expect(canvas).to_have_attribute("data-environment-active","rain-night",timeout=45000)
   await expect(canvas).to_have_attribute("data-environment-state","ready")
   await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
   assert await page.evaluate("window.__wetShaders.length")>0,errors
   assert not errors,errors
   await page.screenshot(path=str(Path(tempfile.gettempdir())/"gamedev-wet-floor-new.png"))
   async def image():
    await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
    return Image.open(io.BytesIO(await canvas.screenshot())).convert("RGB")
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   slots=page.locator(".texture-parameter-group [data-texture-slot]")
   await expect(slots).to_have_count(9)
   for key in ["wetHeightMap","wetRippleMap","wetAdvancedMap","normalMap","map"]:
    assert await page.locator(f'[data-texture-slot="{key}"]').count()>0,key
   async def field(key,value):
    await page.locator(f'input[type=range][data-key="{key}"]').evaluate("(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}",value)
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   before=await image()
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   await field("wetLevel",-1)
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   dry=await image()
   delta=sum(ImageChops.difference(before,dry).convert("L").histogram()[6:])
   assert delta>2500,delta
   print("PASS source floor textures and PBR shader, authored night environment, wetness visual pixels",delta,flush=True)
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   await field("wetLevel",0)
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   await page.locator("#pause").evaluate("e=>e.click()")
   await expect(page.locator("#pause")).to_have_attribute("aria-pressed","false")
   await page.evaluate("async()=>{for(let i=0;i<12;i++)galleryStep(.05);await galleryComposited()}")
   await page.locator("#pause").evaluate("e=>e.click()")
   after=await image()
   delta=sum(ImageChops.difference(before,after).convert("L").histogram()[6:])
   assert delta>100,delta
   print("PASS animated rain pixels",delta,flush=True)
   # A paused click adds a local disturbance to the hit material.
   box=await canvas.bounding_box()
   await page.mouse.click(box["x"]+box["width"]*.5,box["y"]+box["height"]*.55)
   tapped=await image()
   delta=sum(ImageChops.difference(after,tapped).convert("L").histogram()[4:])
   assert delta>40,("tap",delta)
   await page.locator(".preview-scene-toggle").evaluate("e=>e.click()")
   await page.locator('input[name="studio-environment"][value="studio-soft"]').evaluate("e=>e.click()")
   await expect(canvas).to_have_attribute("data-environment-active","studio-soft",timeout=30000)
   await page.locator('input[name="studio-environment"][value="rain-night"]').evaluate("e=>e.click()")
   await expect(canvas).to_have_attribute("data-environment-active","rain-night",timeout=30000)
   print("PASS actual click ripple and environment switching",delta,flush=True)
   assert not errors,errors
  finally:
   await ctx.close();await b.close()
if __name__=="__main__":asyncio.run(main())
