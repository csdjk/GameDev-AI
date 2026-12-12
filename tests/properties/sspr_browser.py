import asyncio, io, os, runpy, tempfile, base64
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
KEY="a62cebadf619f404ba9cb38b4f852d03"
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"])
  ctx=await b.new_context(viewport={"width":1440,"height":900},reduced_motion="reduce",color_scheme="dark")
  await ctx.add_init_script(CAP["CLOCK"])
  page=await ctx.new_page();errors=[]
  page.on("pageerror",lambda e:errors.append(str(e)))
  page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
  try:
   aa=os.environ.get("SSPR_TEST_AA")
   query="&time=0&paused=1"+("&studio.aa="+aa if aa is not None else "")
   stage=await CAP["open_preview"](page,BASE,"urp",KEY,CAP["default_url"](BASE,"urp",KEY)+query)
   canvas=page.locator(stage+" canvas").first
   await expect(canvas).to_have_attribute("data-environment-active","studio-strip",timeout=30000)
   await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
   print("initial",await canvas.get_attribute("data-sspr-resolution"),"errors",errors,flush=True)
   assert not errors,errors
   async def pixels():
    await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
    return Image.open(io.BytesIO(base64.b64decode(await canvas.evaluate("c=>c.toDataURL('image/png').split(',')[1]")))).convert("RGB")
   before=await pixels();before.save(Path(tempfile.gettempdir())/"gamedev-sspr-new.png")
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   async def field(key,value):
    await page.locator('input[type=range][data-key="'+key+'"]').evaluate("(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}",value)
   await field("strength",0)
   off=await pixels();off.save(Path(tempfile.gettempdir())/"gamedev-sspr-off.png")
   diff=ImageChops.difference(before,off)
   delta=sum(ImageStat.Stat(diff).mean)/3
   print("reflection off MAE",delta,"bbox",diff.getbbox(),flush=True)
   assert delta>.5,delta
   await field("strength",.98)
   await page.locator('select[data-key="ssprView"]').select_option("coverage")
   mask=await pixels();mask.save(Path(tempfile.gettempdir())/"gamedev-sspr-mask.png")
   print("mask",mask.getextrema(),flush=True)
   assert mask.getextrema()[0][1]>100
   assert ImageStat.Stat(mask.crop((0,0,mask.width,mask.height//3))).mean[0]<1
   await page.locator('select[data-key="ssprView"]').select_option("buffer")
   buff=await pixels();buff.save(Path(tempfile.gettempdir())/"gamedev-sspr-buffer.png")
   await page.locator('select[data-key="ssprView"]').select_option("composite")
   high=await canvas.get_attribute("data-sspr-resolution")
   await page.locator('select[data-key="ssprQuality"]').select_option("low")
   await pixels()
   low=await canvas.get_attribute("data-sspr-resolution")
   print("high",high,"low",low,flush=True)
   assert int(high.split("x")[0])>int(low.split("x")[0])
   await page.locator('select[data-key="ssprQuality"]').select_option("high")
   await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
   await page.locator("#compare-original").evaluate("e=>e.click()")
   await pixels()
   await expect(page.locator(".image-comparison-handle")).to_be_visible()
   assert not errors,errors
   # Close comparison, orbit the actual scene and ensure that the output
   # changes while the source projection and its receiver remain coherent.
   await page.locator("#compare-original").evaluate("e=>e.click()")
   old=await pixels()
   box=await canvas.bounding_box()
   await page.mouse.move(box["x"]+box["width"]*.38,box["y"]+box["height"]*.38)
   await page.mouse.down()
   await page.mouse.move(box["x"]+box["width"]*.45,box["y"]+box["height"]*.4,steps=4)
   await page.mouse.up()
   new=await pixels()
   assert sum(ImageStat.Stat(ImageChops.difference(old,new)).mean)/3>1
   assert not errors,errors
   print("PASS SSPR real render, on/off, reflection buffer, coverage, quality, comparison",flush=True)
  finally:
   await ctx.close();await b.close()
if __name__=="__main__":asyncio.run(main())
