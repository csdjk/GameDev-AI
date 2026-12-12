"""Regression tests for the new studio configuration and retained preview modal."""
import asyncio, json, os, re, runpy
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
from playwright.async_api import async_playwright
TOOLS=Path(__file__).resolve().parents[2]/"tools"
V=runpy.run_path(str(TOOLS/"verify-studio-controls.py"))
C=V["CAPTURE"]
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
WORKSHOP="3f10287296a6c6c4dbb971e4262b613a"
ICE="665b84ea3fd46bd4caae9d4f3b7e3024"
async def main():
 async with async_playwright() as p:
  async with await p.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"]) as b:
   c=await b.new_context(viewport={"width":1152,"height":710})
   await c.add_init_script(C["INIT"])
   page=await c.new_page(); errors=[]
   page.on("pageerror",lambda e:errors.append(str(e)))
   stage=await C["open_preview"](page,BASE,"urp",WORKSHOP,BASE+"effects/?collection=urp&case="+WORKSHOP+"&lang=zh&paused=1&time=0&studio.bloom=.6&studio.post.bloom=0")
   async def frame(): return await V["frame"](page,stage)
   async def click(sel): await page.locator(sel).evaluate("(n)=>n.click()")
   async def change(sel,val): await page.locator(sel).evaluate("(n,v)=>{n.value=String(v);n.dispatchEvent(new Event('change',{bubbles:true}));}",val)
   assert not await page.locator('[data-post-feature=bloom]').is_checked()
   initial=await frame()
   await V["edit"](page.locator("#studio-bloom"),.8)
   V["require_same"](initial,await frame(),"Disabled bloom does not render")
   await click("#tab-resources")
   await page.locator("#prompt-details").evaluate("n=>n.open=true")
   await page.wait_for_function("document.querySelector('#prompt-text')?.textContent.includes('studio.bloom=0.8')",timeout=10000,polling=100)
   prompt=await page.locator("#prompt-text").text_content()
   matches=re.findall(r"\x60\x60\x60json\s*(\{.*?\})\s*\x60\x60\x60",prompt or "",re.S)
   recipe=json.loads(matches[-1]);query=parse_qs(urlsplit(recipe["route"]).query)
   assert query["studio.post.bloom"]==["0"] and query["studio.bloom"]==["0.8"],recipe
   await click(".preview-scene-toggle")
   await click('[data-add-studio-light=point]')
   await change('[data-studio-light-details=light-1] [data-light-field=intensity]',65)
   await page.locator("[data-light-gizmo-exit]").evaluate("n=>n.click()")
   lit=await frame();assert V["visibly_changed"](initial,lit)>100
   await click('[data-add-studio-light=spot]')
   await change('[data-studio-light-details=light-2] [data-light-field=angle]',30)
   saved=parse_qs(urlsplit(page.url).query)["studio.lights"][0]
   await page.locator(".studio-preset-name").evaluate("(n)=>n.value='Property preset'")
   await click("[data-save-studio-preset]")
   await click(".studio-reset")
   assert await page.locator("[data-studio-light]").count()==3
   await click("[data-apply-studio-preset]")
   assert parse_qs(urlsplit(page.url).query)["studio.lights"][0]==saved
   assert not await page.locator('[data-post-feature=bloom]').is_checked()
   await V["edit"](page.locator("#studio-quality"),1)
   assert parse_qs(urlsplit(page.url).query)["studio.quality"]==["1"]
   assert not errors,errors
   print("Replay post flags, point/spot lighting, presets and quality selection passed",flush=True)
   await c.close()
   c=await b.new_context(viewport={"width":1280,"height":720})
   await c.add_init_script(C["CLOCK"])
   page=await c.new_page(); requests=[]
   page.on("request",lambda r:requests.append(r.url))
   await page.goto(BASE+"effects/?collection=urp&case="+ICE+"&lang=en",wait_until="domcontentloaded")
   await page.locator("#preview-stage[data-ready=true]").wait_for(timeout=45000)
   assert not any("Quinn.glb" in x for x in requests),requests
   await page.locator('[data-preview-model-id=quinn]').evaluate("(n)=>n.click()")
   await page.wait_for_function("document.querySelector('.preview-model-tools')?.dataset.previewModel==='quinn'",timeout=45000,polling=100)
   assert any("Quinn.glb" in x for x in requests)
   print("Primitive-first loading and delayed Quinn switch passed",flush=True)
   await page.goto(BASE+"?lang=zh",wait_until="domcontentloaded")
   await page.locator("#results .effect-open").nth(5).wait_for(timeout=30000)
   await page.locator("#results .effect-open").nth(5).scroll_into_view_if_needed()
   y=await page.evaluate("scrollY")
   await page.locator("#results .effect-open").nth(5).evaluate("(n)=>n.click()")
   modal=page.locator(".gallery-preview-dialog[open]");await modal.wait_for()
   f=page.frame_locator(".gallery-preview-frame:not([hidden])")
   await f.locator(".preview-workspace").wait_for(timeout=45000)
   # Open a related glossary term in the same retained modal stack.
   if await f.locator(".related-term-chip").count():
    await f.locator(".related-term-chip").first.evaluate("(n)=>n.click()")
    await page.wait_for_function("document.querySelectorAll('.gallery-preview-frame').length===2",timeout=10000)
    previous=page.frame_locator(".gallery-preview-frame[hidden]")
    assert await previous.locator("html").get_attribute("data-preview-suspended")=="true"
    await page.locator(".gallery-preview-close").click()
    await page.wait_for_function("document.querySelectorAll('.gallery-preview-frame').length===1")
    assert await f.locator("html").get_attribute("data-preview-suspended")=="false"
   await page.locator(".gallery-preview-close").click()
   await modal.wait_for(state="hidden")
   assert await page.evaluate("scrollY")==y
   assert await page.locator(".gallery-preview-frame").count()==0
   print("Retained modal suspension, release and scroll restoration passed",flush=True)
   await c.close()
asyncio.run(main())
