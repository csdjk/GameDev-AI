import asyncio, os, runpy
from pathlib import Path
from playwright.async_api import async_playwright, expect
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
CASES=["57109401e33af2442986aa3ab1571d12","78a6f75efd6ad1946875c0a0e01c5de8"]
async def main():
 async with async_playwright() as p:
  async with await p.chromium.launch(args=["--enable-unsafe-swiftshader"]) as b:
   page=await b.new_page(viewport={"width":1440,"height":900})
   errors=[]
   page.on("pageerror",lambda e:errors.append(str(e)))
   await page.goto(BASE+"?lang=zh&shown=3000",wait_until="domcontentloaded")
   async def open_case(key):
    card=page.locator(f'[data-case-id="{key}"] .effect-open')
    await card.wait_for(timeout=30000)
    await card.evaluate("a=>a.click()")
    await expect(page.locator(".gallery-preview-frame")).to_have_attribute("data-preview-ready","true",timeout=45000)
    frame=page.frame_locator(".gallery-preview-frame")
    canvas=frame.locator('canvas[data-preview-runtime="studio"]')
    await expect(canvas).to_have_count(1)
    return canvas
   async def close():
    await page.locator(".gallery-preview-close").evaluate("b=>b.click()")
    await expect(page.locator(".gallery-preview-dialog")).to_be_hidden()
    await expect(page.locator(".gallery-preview-frame")).to_have_count(0)
   a=await open_case(CASES[0])
   await expect(a).to_have_attribute("data-renderer-reused","false")
   await page.evaluate("""()=>{window.firstFrame=document.querySelector('.gallery-preview-frame');window.firstCanvas=firstFrame.contentDocument.querySelector('canvas[data-preview-runtime]');window.firstContext=firstCanvas.getContext('webgl2')}""")
   await close()
   await expect(page.locator(".gallery-preview-resident")).to_have_count(1)
   assert await page.evaluate("""()=>!firstFrame.contentDocument.querySelector('#stage canvas') && firstFrame.contentDocument.documentElement.dataset.previewSuspended==='true'""")
   bcanvas=await open_case(CASES[1])
   await expect(bcanvas).to_have_attribute("data-renderer-reused","true")
   assert await page.evaluate("""()=>{const f=document.querySelector('.gallery-preview-frame'),c=f.contentDocument.querySelector('canvas[data-preview-runtime]');return f===firstFrame&&c===firstCanvas&&c.getContext('webgl2')===firstContext&&!firstContext.isContextLost()}""")
   frame=page.frame_locator(".gallery-preview-frame")
   await expect(frame.locator("#compare-original")).to_have_count(0)
   await expect(frame.locator(".post-image-picker")).to_have_count(0)
   await close()
   a=await open_case(CASES[0])
   await expect(a).to_have_attribute("data-renderer-reused","true")
   await expect(page.frame_locator(".gallery-preview-frame").locator("#compare-original")).to_have_attribute("aria-pressed","true")
   assert not errors,errors
   await close()
   # Incompatible/native route releases resident rather than importing objects across realms.
   await open_case("film-grain")
   await expect(page.locator(".gallery-preview-resident")).to_have_count(0)
   await page.wait_for_function("firstContext.isContextLost()",timeout=10000)
   await page.evaluate("""()=>{window.catalogFrame=document.querySelector('.gallery-preview-frame');window.catalogCanvas=catalogFrame.contentDocument.querySelector('canvas[data-preview-runtime]');window.catalogContext=catalogCanvas.getContext('webgl2')}""")
   await close()
   await expect(page.locator(".gallery-preview-resident")).to_have_count(1)
   assert await page.evaluate("()=>!catalogFrame.contentDocument.querySelector('canvas')")
   uc=await open_case("18868216aa4d9524784df7ef8823a887")
   await expect(uc).to_have_attribute("data-renderer-reused","true")
   assert await page.evaluate("""()=>{const f=document.querySelector('.gallery-preview-frame'),c=f.contentDocument.querySelector('canvas[data-preview-runtime]');return f===catalogFrame&&c===catalogCanvas&&c.getContext('webgl2')===catalogContext&&!catalogContext.isContextLost()}""")
   await expect(page.frame_locator(".gallery-preview-frame").locator("#compare-original")).to_have_attribute("aria-pressed","true")
   await close()
   nc=await open_case("lift-gamma-gain")
   await expect(nc).to_have_attribute("data-renderer-reused","true")
   await close()
   assert not errors,errors
   print("Unity and native/URP resident adapters: exact canvas/context reuse, scene disposal, capability reset and incompatible route release passed",flush=True)
if __name__=="__main__":asyncio.run(main())
