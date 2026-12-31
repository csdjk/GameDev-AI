"""The first visible frame uses the restored environment, not a fallback."""
import asyncio, io, os, runpy, json
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright, expect

ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
WET="401f0a5809e790340a852c9f1388956e"
POOL="c0a98ebe50e106b4b80c9f737e91af2d"
CASES=[
 ("urp",WET,"rain-night","&time=0&paused=1"),
 ("unity",POOL,"studio-soft","&t=0"),
 ("skills","sdf-particle-collision","studio-strip","&time=0&paused=1&studio.environment=studio-strip"),
 ("skills","crimson-cross","rain-night","&time=2.61&paused=1"),
 ("skills","water-strike","rain-night","&time=3&paused=1"),
]
OBS="""(()=>{
 window.firstVisible=[];
 new MutationObserver(rs=>{
  if(!window.firstVisible.length&&document.documentElement.dataset.previewReady==='true'){
   const c=document.querySelector('#stage canvas,#preview-stage canvas');
   firstVisible.push(c?{status:c.dataset.environmentState,requested:c.dataset.environmentRequested,active:c.dataset.environmentActive,sky:c.dataset.skyboxState}:null);
  }
 }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-preview-ready']});
})()"""
async def step(page):
 await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
async def pixels(canvas):
 raw=await canvas.evaluate("c=>c.toDataURL('image/png').split(',')[1]")
 import base64
 return Image.open(io.BytesIO(base64.b64decode(raw))).convert("RGB")
async def verify(browser,source,key,env,params):
 context=await browser.new_context(viewport={"width":1152,"height":710},device_scale_factor=1,reduced_motion="reduce")
 await context.add_init_script(CAP["capture_layout"](640,360))
 await context.add_init_script(OBS)
 page=await context.new_page(); errors=[]; started=asyncio.Event(); release=asyncio.Event()
 page.on("pageerror",lambda e:errors.append(str(e)))
 async def delay(route):
  started.set()
  await release.wait()
  await route.continue_()
 await page.route("**/"+env+"-lighting.hdr*",delay)
 try:
  url=CAP["default_url"](BASE,source,key)+params+"&compare=0&studio.environmentBackground=0"
  await page.goto(url,wait_until="domcontentloaded")
  await asyncio.wait_for(started.wait(),30)
  # Advance real renderer callbacks while network is deliberately blocked.
  await page.wait_for_selector("#stage canvas,#preview-stage canvas",timeout=60000,state="attached")
  canvas=page.locator("#stage canvas,#preview-stage canvas").first
  for _ in range(3):await step(page)
  assert await page.locator("html").get_attribute("data-preview-ready")!="true"
  assert await canvas.get_attribute("data-environment-state")=="loading"
  release.set()
  await page.wait_for_function("""()=>{galleryStep(0);return document.documentElement.dataset.previewReady==='true'}""",timeout=65000,polling=60)
  await step(page)
  first=(await page.evaluate("firstVisible"))[0]
  assert first=={"status":"ready","requested":env,"active":env,"sky":"hidden"},first
  if source=="urp":
   before=await pixels(canvas)
   await page.locator(".preview-scene-toggle").evaluate("e=>e.click()")
   await page.locator('input[name="studio-environment"][value="studio-strip"]').evaluate("e=>e.click()")
   await expect(canvas).to_have_attribute("data-environment-active","studio-strip",timeout=45000)
   await step(page)
   after=await pixels(canvas)
   assert before.size==after.size
   delta=sum(ImageStat.Stat(ImageChops.difference(before,after)).mean)/3
   assert delta>.5,delta
   assert await canvas.get_attribute("data-skybox-state")=="hidden"
   print("PASS paused hidden-sky reflection changes actual canvas pixels",round(delta,3),flush=True)
  assert not errors,errors
  print("PASS first visible",source,key,first,flush=True)
 finally:
  release.set(); await context.close()
async def failure(browser):
 ctx=await browser.new_context(viewport={"width":1152,"height":710},reduced_motion="reduce")
 await ctx.add_init_script(CAP["CLOCK"]);await ctx.add_init_script(OBS)
 page=await ctx.new_page()
 try:
  await page.route("**/rain-night-lighting.hdr*",lambda route:route.abort())
  await page.goto(CAP["default_url"](BASE,"urp",WET)+"&paused=1&time=0",wait_until="domcontentloaded")
  await page.wait_for_function("""()=>{galleryStep(0);return document.documentElement.dataset.previewReady==='true'}""",timeout=65000,polling=60)
  canvas=page.locator("#preview-stage canvas")
  await expect(canvas).to_have_attribute("data-environment-state","error")
  await expect(canvas).to_have_attribute("data-environment-active","default")
  await page.unroute("**/rain-night-lighting.hdr*")
  await page.locator(".preview-scene-toggle").evaluate("e=>e.click()")
  await page.locator(".studio-environment-retry").evaluate("e=>e.click()")
  await expect(canvas).to_have_attribute("data-environment-active","rain-night",timeout=45000)
  await step(page)
  print("PASS failure fallback and retry while paused",flush=True)
 finally:await ctx.close()
async def media(browser):
 ctx=await browser.new_context(viewport={"width":1280,"height":800},reduced_motion="reduce")
 page=await ctx.new_page()
 try:
  await page.goto(BASE+"?lang=zh&shown=3000",wait_until="domcontentloaded")
  await expect(page.locator("#results")).to_have_attribute("aria-busy","false",timeout=45000)
  card=page.locator('[data-case-id="'+WET+'"] img').first
  url=await card.evaluate("e=>e.src")
  record=json.loads((ROOT/"website/content/preview-media.json").read_text("utf8"))["urp:"+WET]
  assert "/effect-thumbnails/" in url and "rev="+record["thumbnail"] in url,url
  reply=await ctx.request.get(url)
  assert reply.ok
  import hashlib
  assert hashlib.sha256(await reply.body()).hexdigest()==record["thumbnailSha256"]
  print("PASS gallery serves regenerated thumbnail revision",url,flush=True)
 finally:await ctx.close()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
  try:
   for source,key,env,params in CASES:
    await verify(b,source,key,env,params)
   await failure(b)
   await media(b)
  finally:await b.close()
if __name__=="__main__":asyncio.run(main())
