"""Keep light editor glyphs compact without changing unrelated toolbar controls."""
import asyncio, os, runpy
from pathlib import Path
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
CAP = runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE = os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
KEY = "c0a98ebe50e106b4b80c9f737e91af2d"

async def verify(browser, touch):
    context = await browser.new_context(viewport={"width":1280 if not touch else 780,"height":860}, has_touch=touch,
        is_mobile=touch, reduced_motion="reduce")
    await context.add_init_script(CAP["CLOCK"])
    page = await context.new_page()
    errors=[]
    page.on("pageerror", lambda e:errors.append(str(e)))
    try:
        await CAP["open_preview"](page,BASE,"unity",KEY,CAP["default_url"](BASE,"unity",KEY)+"&t=0")
        await page.locator(".preview-scene-toggle").evaluate("e=>e.click()")
        await page.locator("[data-select-studio-light=key]").evaluate("e=>e.click()")
        await expect(page.locator(".studio-light-editor-overlay")).to_be_visible(timeout=15000)
        await page.evaluate("galleryStep(.016)")
        markers=page.locator(".studio-light-marker:not([hidden])")
        await expect(markers).to_have_count(3)
        sizes=await markers.evaluate_all("""nodes=>nodes.map(n=>{
          const s=getComputedStyle(n), i=n.querySelector('svg'), g=getComputedStyle(i);
          return [parseFloat(s.width),parseFloat(s.height),parseFloat(g.width),parseFloat(g.height),
            getComputedStyle(n,'::before').content,n.title,n.getAttribute('aria-label')];
        })""")
        assert all(v[:4]==([30,30,16,16] if touch else [22,22,14,14]) and v[4]=="none" and v[5] and v[6] for v in sizes),sizes
        controls=await page.locator(".studio-lights button.gd-icon-action:visible").evaluate_all("""nodes=>nodes.map(n=>{
            const r=n.getBoundingClientRect(),g=n.querySelector('svg').getBoundingClientRect();
            return [Math.round(r.width),Math.round(r.height),Math.round(g.width),Math.round(g.height),n.title];
        })""")
        assert controls and all(v[:4]==([32,32,16,16] if touch else [24,24,14,14]) and v[4] for v in controls),controls
        rows=await page.locator(".studio-light-select").evaluate_all("nodes=>nodes.map(n=>Math.round(n.getBoundingClientRect().height))")
        assert rows==([32]*3 if touch else [24]*3),rows
        await page.locator("[data-light-marker=rim]").evaluate("e=>e.click()")
        await expect(page.locator("[data-select-studio-light=rim]")).to_have_attribute("aria-pressed","true")
        await page.evaluate("galleryStep(.016)")
        await expect(page.locator("[data-light-marker=rim]")).to_have_attribute("aria-pressed","true")
        await page.locator(".preview-scene-toggle").evaluate("e=>e.click()")
        await expect(page.locator(".studio-light-editor-overlay")).to_be_hidden()
        assert not errors,errors
        print("PASS", "touch" if touch else "desktop", "marker",sizes[0][:4],"action",controls[0][:4],"row",rows[0],flush=True)
    finally:
        await context.close()

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        try:
            await verify(b,False)
            await verify(b,True)
        finally:
            await b.close()

if __name__=="__main__":
    asyncio.run(main())
