"""Texture controls remain intact inside a shared collapsible parameter group."""
import asyncio, io, os, runpy
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
async def click(locator):await locator.evaluate("e=>e.click()")
async def check(page, source, key, scope, upload=False):
    await CAP["open_preview"](page,BASE,source,key,CAP["default_url"](BASE,source,key)+("&t=0" if source=="unity" else "&time=0&paused=1"))
    await click(page.locator(".preview-panel-toggle"))
    panel=page.locator(scope)
    group=panel.locator(".texture-parameter-group")
    await expect(group).to_have_count(1)
    await expect(group).to_have_js_property("open",True)
    rows=group.locator("[data-texture-slot]")
    count=await rows.count()
    assert count>0
    await expect(group.locator(".parameter-module-count")).to_have_text(str(count))
    assert await group.evaluate("""g=>!Array.from(g.closest('[data-parameter-scope]').querySelectorAll('.parameter-module')).some(m=>m!==g && !g.contains(m) && (m.compareDocumentPosition(g)&Node.DOCUMENT_POSITION_FOLLOWING))""")
    await click(group.locator("summary"))
    await expect(group).to_have_js_property("open",False)
    await expect(rows.first).to_be_hidden()
    await expect(rows).to_have_count(count)
    language=page.locator(".parameter-language")
    next_lang="en" if await language.get_attribute("data-current")=="zh" else "zh"
    await language.select_option(next_lang)
    await expect(group).to_have_js_property("open",False)
    await click(page.locator(".preview-scene-toggle"))
    await click(page.locator(".preview-panel-toggle"))
    await expect(group).to_have_js_property("open",False)
    await click(group.locator("summary"))
    await expect(rows.first).to_be_visible()
    if upload:
        row=rows.filter(has=page.locator("input[type=file]")).first
        data=io.BytesIO();Image.new("RGB",(32,16),"#af6280").save(data,"PNG")
        await row.locator("input[type=file]").set_input_files({"name":"fold-test.png","mimeType":"image/png","buffer":data.getvalue()})
        await expect(row).to_contain_text("fold-test.png",timeout=15000)
        await expect(group).to_have_js_property("open",True)
        await click(row.locator(".texture-slot-reset"))
        await expect(row.locator(".texture-slot-reset")).to_have_count(0)
    print("PASS",source,key,count,"textures, fold, language, scope switch"+(", replace/reset" if upload else ""),flush=True)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        c=await b.new_context(viewport={"width":1280,"height":800},reduced_motion="reduce")
        await c.add_init_script(CAP["CLOCK"])
        page=await c.new_page()
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        try:
            await check(page,"urp","665b84ea3fd46bd4caae9d4f3b7e3024","#effect-parameters",True)
            await check(page,"unity","c0a98ebe50e106b4b80c9f737e91af2d","#effect-parameters")
            await check(page,"skills","ink-slash","#ink-effect-parameters")
            # PerlinNoiseMirror remains a scene-texture fixture but is unlisted.
            # Use the capture harness's local-only original-case mode for it.
            await page.add_init_script("window.__recordOriginalGalleryItem = true;")
            await CAP["open_preview"](page,BASE,"unity","53ca73ff3a320df4084e6145f8a5c48a",CAP["default_url"](BASE,"unity","53ca73ff3a320df4084e6145f8a5c48a")+"&t=0")
            await click(page.locator(".preview-scene-toggle"))
            group=page.locator("#preview-scene-parameters .texture-parameter-group")
            await expect(group).to_have_count(1)
            await expect(group.locator("[data-texture-slot]").first).to_be_visible()
            await click(group.locator("summary"))
            await expect(group.locator("[data-texture-slot]").first).to_be_hidden()
            print("PASS Unity scene texture group",flush=True)
            assert not errors,errors
        finally:
            await c.close();await b.close()
if __name__=="__main__":asyncio.run(main())
