"""SSR uses a real depth ray trace on the courtyard, including camera changes."""
import asyncio, io, os, runpy, tempfile, base64
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
KEY="d266159a58a21cd47bc749136d9ecc91"
async def verify(browser,aa,key):
 ctx=await browser.new_context(viewport={"width":1152,"height":710},reduced_motion="reduce",color_scheme="dark")
 await ctx.add_init_script(CAP["capture_layout"](640,360))
 page=await ctx.new_page();errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.on("console",lambda e:errors.append(e.text) if e.type=="error" else None)
 try:
  stage=await CAP["open_preview"](page,BASE,"urp",key,CAP["default_url"](BASE,"urp",key)+f"&time=0&paused=1&studio.aa={aa}")
  canvas=page.locator(stage+" canvas").first
  await expect(canvas).to_have_attribute("data-environment-active","studio-strip")
  async def frame():
   await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
   return Image.open(io.BytesIO(base64.b64decode(await canvas.evaluate("c=>c.toDataURL('image/png').split(',')[1]")))).convert("RGB")
  async def field(key,value):
   await page.locator(f'[data-key="{key}"]').evaluate("(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}",value)
  before=await frame()
  assert not errors,errors
  await expect(canvas).to_have_attribute("data-ssr-steps","96")
  await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
  await field("strength",0);off=await frame()
  await field("strength",.98)
  await field("ssrView","coverage");mask=await frame()
  await field("ssrView","buffer");buff=await frame()
  if key==KEY:
   for name,img in [("new",before),("off",off),("mask",mask),("buffer",buff)]:
    img.save(Path(tempfile.gettempdir())/f"gamedev-ssr-{aa}-{name}.png")
  mae=sum(ImageStat.Stat(ImageChops.difference(before,off)).mean)/3
  coverage=sum(mask.getchannel("R").histogram()[40:])
  print(key,aa,"MAE",mae,"coverage pixels",coverage,flush=True)
  assert mae>.45 and coverage>1000,(mae,coverage)
  assert ImageStat.Stat(mask.crop((0,0,mask.width,mask.height//3))).mean[0]<1
  await field("ssrView","composite")
  await field("ssrSteps",48);await frame()
  await expect(canvas).to_have_attribute("data-ssr-steps","48")
  await field("ssrSteps",96)
  await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
  await page.locator("#compare-original").evaluate("e=>e.click()");await frame()
  await expect(page.locator(".image-comparison-handle")).to_be_visible()
  await page.locator("#compare-original").evaluate("e=>e.click()")
  original=await frame();box=await canvas.bounding_box()
  x,y=box["x"]+box["width"]*.4,box["y"]+box["height"]*.4
  await page.mouse.move(x,y);await page.mouse.down()
  for i in range(1,13):
   await page.mouse.move(x+i*3,y+i*.1);after=await frame()
  await page.mouse.up()
  assert sum(ImageStat.Stat(ImageChops.difference(original,after)).mean)/3>1
  assert not errors,errors
  print("PASS actual SSR, parameters, buffer, confidence, comparison, orbit",flush=True)
 finally:await ctx.close()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
  try:
   for aa in ("4","0","5"):await verify(browser,aa,KEY)
   await verify(browser,"4","a0d45f0e9cb93114f8d293fca5b16c91")
  finally:await browser.close()
if __name__=="__main__":asyncio.run(main())
