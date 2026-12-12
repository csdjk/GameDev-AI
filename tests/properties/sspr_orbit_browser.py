"""Sample consecutive frames during the same small, deterministic camera orbit."""
import asyncio, os, runpy, io, base64, tempfile
from pathlib import Path
from PIL import Image,ImageStat,ImageChops,ImageDraw
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
KEY="a62cebadf619f404ba9cb38b4f852d03"
OUT=Path(tempfile.gettempdir())/("sspr-orbit-"+os.environ.get("SSPR_RUN","before"))
async def run(browser,aa,mode):
 ctx=await browser.new_context(viewport={"width":1152,"height":710},device_scale_factor=1,reduced_motion="reduce")
 await ctx.add_init_script(CAP["capture_layout"](640,360))
 page=await ctx.new_page()
 errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.on("console",lambda e:errors.append(e.text) if e.type=="error" else None)
 try:
  stage=await CAP["open_preview"](page,BASE,"urp",KEY,CAP["default_url"](BASE,"urp",KEY)+f"&time=0&paused=1&studio.aa={aa}&ssprView={mode}")
  canvas=page.locator(stage+" canvas").first
  box=await canvas.bounding_box()
  x,y=box["x"]+box["width"]*.45,box["y"]+box["height"]*.42
  async def frame():
   await page.evaluate("async()=>{galleryStep(.016);await galleryComposited()}")
   raw=await canvas.evaluate("c=>c.toDataURL('image/png').split(',')[1]")
   return Image.open(io.BytesIO(base64.b64decode(raw))).convert("RGB")
  frames=[await frame()]
  await page.mouse.move(x,y);await page.mouse.down()
  for i in range(1,33):
   await page.mouse.move(x+i*2,y+i*.12)
   frames.append(await frame())
  await page.mouse.up()
  metrics=[sum(ImageStat.Stat(ImageChops.difference(a,b)).mean)/3 for a,b in zip(frames,frames[1:])]
  sheet=Image.new("RGB",(640*4,360*3));draw=ImageDraw.Draw(sheet)
  for i,index in enumerate(range(0,33,3)):
   sheet.paste(frames[index],((i%4)*640,(i//4)*360));draw.text(((i%4)*640+8,(i//4)*360+8),str(index),fill="white",stroke_width=2,stroke_fill="black")
  OUT.mkdir(exist_ok=True)
  sheet.save(OUT/f"{aa}-{mode}.jpg",quality=85)
  print(aa,mode,"mean",round(sum(metrics)/len(metrics),3),"max",round(max(metrics),3),"frames",','.join(f'{v:.2f}' for v in metrics),flush=True)
  assert not errors,errors
 finally:await ctx.close()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
  try:
   for aa in ("4","0"):
    for mode in ("composite","coverage"):await run(b,aa,mode)
  finally:await b.close()
if __name__=="__main__":asyncio.run(main())
