"""Measure raw/filtered coverage and actual supersampled reflection buffers.
The mask comparisons isolate gap filling from Gaussian blur and AA.
"""
import asyncio,base64,io,os,runpy,tempfile
from pathlib import Path
from PIL import Image,ImageStat,ImageChops,ImageDraw
import numpy as np
from playwright.async_api import async_playwright,expect

ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
CASES=[("sspr","a62cebadf619f404ba9cb38b4f852d03"),("ssr","d266159a58a21cd47bc749136d9ecc91")]
OUT=Path(tempfile.gettempdir())/"gamedev-reflection-quality"

# Capture the actual WebGL attachment dimensions, not just UI state.
PROBE="""(()=>{
 const gl=WebGL2RenderingContext.prototype;
 const old=gl.texStorage2D;
 window.__reflectionAllocations=[];
 gl.texStorage2D=function(target,levels,format,w,h){
   window.__reflectionAllocations.push([w,h,format]);
   return old.apply(this,arguments);
 };
})()"""

async def verify(browser,kind,key):
 ctx=await browser.new_context(viewport={"width":1152,"height":710},device_scale_factor=1,reduced_motion="reduce")
 await ctx.add_init_script(CAP["capture_layout"](640,360))
 await ctx.add_init_script(PROBE)
 page=await ctx.new_page();errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.on("console",lambda e:errors.append(e.text) if e.type=="error" else None)
 try:
  url=CAP["default_url"](BASE,"urp",key)+"&time=0&paused=1&studio.aa=0&compare=0"
  stage=await CAP["open_preview"](page,BASE,"urp",key,url)
  canvas=page.locator(stage+" canvas").first
  await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
  async def field(suffix,value):
   name=kind+suffix
   await page.locator(f'[data-key="{name}"]').evaluate("""(e,v)=>{
    if(e.type==='checkbox')e.checked=v;else e.value=String(v);
    e.dispatchEvent(new Event('input',{bubbles:true}));
    e.dispatchEvent(new Event('change',{bubbles:true}));
   }""",value)
  async def frame():
   await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
   return Image.open(io.BytesIO(base64.b64decode(await canvas.evaluate("c=>c.toDataURL('image/png').split(',')[1]")))).convert("RGB")
  def array(im):return np.asarray(im).astype(np.int16)
  def mae(a,b):return float(np.abs(array(a)-array(b)).mean())
  def mask(im):return np.asarray(im.getchannel("R")).astype(np.int16)
  # Explicitly set each state, so local saved defaults cannot silently
  # turn off the features under test.
  await field("Quality","high");await field("Blur",False);await field("Temporal",False)
  await field("Fill",False);await field("View","rawCoverage");raw=await frame()
  await field("View","coverage");passthrough=await frame()
  assert mae(raw,passthrough)<.1,(kind,"disabled filtering changed coverage",mae(raw,passthrough))
  await field("FillRadius",6);await field("Fill",True);filled=await frame()
  delta=mask(filled)-mask(raw)
  improved=int(np.count_nonzero((delta>=8)&(mask(raw)<128)))
  gained=float(np.maximum(delta,0).sum()/255)
  assert improved>35,(kind,"fill did not improve holes",improved)
  assert np.min(delta)>=-1,(kind,"filling lost raw coverage",np.min(delta))
  assert mask(filled)[:filled.height//3].max()==0
  print("PASS",kind,"fill alone:",improved,"pixels gained >=8, equivalent opaque coverage",round(gained,1),flush=True)
  await field("View","buffer");sharp=await frame()
  await field("BlurRadius",.85);await field("Blur",True);soft=await frame()
  assert await canvas.get_attribute("data-"+kind+"-filter-passes")=="2"
  assert mae(sharp,soft)>.05,(kind,"Gaussian no-op")
  await field("BlurRadius",2.5);strong=await frame()
  assert mae(soft,strong)>.05,(kind,"radius no-op")
  await field("Blur",False);noBlur=await frame()
  assert await canvas.get_attribute("data-"+kind+"-filter-passes")=="0"
  assert mae(noBlur,sharp)<.1,(kind,"blur disable not reversible")
  print("PASS",kind,"separable Gaussian off/default/strong",round(mae(sharp,soft),3),round(mae(soft,strong),3),flush=True)
  # Inspect real allocated texture dimensions and the correct 50/75/100/150% ratio.
  for quality,expected in [("low","320x180"),("balanced","480x270"),("high","640x360"),("ultra","960x540")]:
   await field("Quality",quality);await frame()
   await expect(canvas).to_have_attribute("data-"+kind+"-resolution",expected)
   w,h=map(int,expected.split("x"))
   alloc=await page.evaluate("([w,h])=>window.__reflectionAllocations.some(x=>x[0]===w&&x[1]===h)",[w,h])
   assert alloc,(kind,quality,"no actual texture allocation")
  print("PASS",kind,"real 320/480/640/960 width GPU targets",flush=True)
  await field("Quality","high");await field("BlurRadius",.85);await field("Blur",True)
  await field("View","composite");await field("Temporal",True)
  await page.locator(".preview-panel-toggle").evaluate("e=>e.click()")
  original=await frame();box=await canvas.bounding_box()
  x=box["x"]+box["width"]*.44;y=box["y"]+box["height"]*.42
  await page.mouse.move(x,y);await page.mouse.down()
  sequence=[]
  for i in range(1,25):
   await page.mouse.move(x+i*1.7,y+i*.09)
   sequence.append(await frame())
  await page.mouse.up()
  assert await canvas.get_attribute("data-"+kind+"-history")=="true"
  changes=[mae(a,b) for a,b in zip([original]+sequence,sequence)]
  assert max(changes)<12,(kind,"unexpected frame discontinuity",changes)
  assert mae(original,sequence[-1])>1
  print("PASS",kind,"24 consecutive orbit frames, max frame MAE",round(max(changes),3),flush=True)
  # Visual record: original and reconstructed coverage plus buffer before
  # and after Gaussian. A large hole must not turn into an invented object.
  OUT.mkdir(exist_ok=True)
  images=[raw,filled,sharp,soft,original,sequence[-1]]
  sheet=Image.new("RGB",(640*2,360*3));d=ImageDraw.Draw(sheet)
  for i,(name,image) in enumerate(zip(["raw","fill only","sharp","Gaussian","composite","orbit"],images)):
   x0=(i%2)*640;y0=(i//2)*360;sheet.paste(image,(x0,y0))
   d.text((x0+6,y0+6),name,fill="white",stroke_width=2,stroke_fill="black")
  sheet.save(OUT/(kind+".jpg"),quality=90)
  assert not errors,errors
 finally:await ctx.close()

async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
  try:
   for kind,key in CASES:await verify(b,kind,key)
  finally:await b.close()
if __name__=="__main__":asyncio.run(main())
