"""RainRipple presets, shared ground, authored environment and interaction."""
import asyncio, base64, io, os, runpy, tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageFilter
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

def paving_repetition(image):
 # With an overhead camera the whole plane has the same scale. Suppress broad
 # reflections and look for translated copies at 10–40% of the view height.
 gray=image.convert("L").resize((round(image.width*240/image.height),240),Image.Resampling.LANCZOS)
 detail=np.asarray(gray,dtype=np.float32)-np.asarray(gray.filter(ImageFilter.GaussianBlur(5)))
 assert detail.std()>5, "Paving lost its surface detail"
 def peak(axis):
  return max(np.corrcoef(axis[:-d].ravel(),axis[d:].ravel())[0,1] for d in range(24,97))
 return peak(detail.T),peak(detail)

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
    data=await canvas.evaluate("c=>c.toDataURL().split(',')[1]")
    return Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")
   strip=page.locator("[data-preview-presets]")
   await expect(strip.locator("button")).to_have_count(3)
   await page.wait_for_function("()=>[...document.querySelectorAll('[data-preview-presets] img')].filter(i=>i.naturalWidth>0).length===3",polling=60)
   async def selected(name):
    await expect(strip.locator('[aria-pressed=true]')).to_have_attribute("value",name)
    await expect(page.locator("#surface-preset")).to_have_value(name)
   async def choose(name):
    await strip.locator(f'button[value="{name}"]').evaluate("b=>b.click()")
    await selected(name)
   await selected("paving")
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   slots=page.locator(".texture-parameter-group [data-texture-slot]")
   await expect(slots).to_have_count(9)
   for key in ["wetHeightMap","wetRippleMap","wetAdvancedMap","normalMap","map"]:
    assert await page.locator(f'[data-texture-slot="{key}"]').count()>0,key
   async def field(key,value):
    await page.locator(f'input[type=range][data-key="{key}"]').evaluate("(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}",value)
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   before=await image()
   node=await canvas.element_handle()
   loads=[]
   page.on("request",lambda req:loads.append(req.url) if "/wet-floor/" in req.url else None)
   await choose("rings")
   rings=await image()
   await choose("blocks")
   blocks=await image()
   for a,b_image in [(before,rings),(rings,blocks),(blocks,before)]:
    assert sum(ImageChops.difference(a,b_image).convert("L").histogram()[6:])>before.width*before.height*.1
   await page.evaluate("""()=>{for(let i=0;i<5;i++)for(const b of document.querySelectorAll('[data-preview-presets] button'))b.click()}""")
   await choose("paving")
   assert await node.evaluate("c=>c===document.querySelector('#demo-canvas')") and not loads,loads
   assert not ImageChops.difference(before,await image()).getbbox()
   print("PASS paused preset changes, stable canvas, no texture reload, identical return frame",flush=True)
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
   await choose("blocks")
   assert "studio.surfacePreset=blocks" in page.url
   await CAP["open_preview"](page,BASE,"urp",KEY,page.url)
   await selected("blocks")
   await page.locator("#reset").evaluate("b=>b.click()")
   await selected("paving")
   assert "studio.surfacePreset" not in page.url
   await page.keyboard.press("Control+z")
   await selected("blocks")
   print("PASS preset link, reload, reset and undo",flush=True)
   overhead=CAP["default_url"](BASE,"urp",KEY)+"&time=.4&paused=1&orbit=0,3.7,0&focus=0,-.55,0"
   await CAP["open_preview"](page,BASE,"urp",KEY,overhead)
   for preset in ("paving","rings","blocks"):
    await choose(preset)
    x,y=paving_repetition(await image())
    assert x<.35 and y<.35,(preset,x,y)
    print(f"PASS overhead {preset} peak horizontal/vertical correlation {x:.3f}/{y:.3f}",flush=True)
   assert not errors,errors
  finally:
   await ctx.close();await b.close()
if __name__=="__main__":asyncio.run(main())
