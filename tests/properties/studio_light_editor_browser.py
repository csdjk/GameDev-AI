"""Verify independent inspector views and live light editing on representative previews."""
import asyncio, json, os, runpy, tempfile, base64, io, math
from PIL import Image
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
POOL="c0a98ebe50e106b4b80c9f737e91af2d"
CASES=[("unity",POOL),("urp","665b84ea3fd46bd4caae9d4f3b7e3024"),("skills","sdf-particle-collision")]
async def click(page,selector):await page.locator(selector).evaluate("e=>e.click()")
async def step(page):await page.evaluate("galleryStep(.016)")
async def values(page):
    return await page.evaluate("JSON.parse(new URL(location.href).searchParams.get('studio.lights')||'[]')")
async def setfield(page,selector,value):
    await page.locator(selector).evaluate("(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('change',{bubbles:true}));}",value)
async def drag_gizmo(page,mode):
    await step(page)
    layer=page.locator(".studio-light-editor-overlay")
    rect=await layer.bounding_box()
    center=await page.locator("[data-light-marker=key]").evaluate("""e=>[parseFloat(e.style.left)/100,parseFloat(e.style.top)/100]""")
    cx=rect["x"]+center[0]*rect["width"];cy=rect["y"]+center[1]*rect["height"]
    canvas=page.locator(".preview-workspace canvas[data-preview-runtime=studio]").first
    bounds=await canvas.bounding_box()
    raw=await canvas.evaluate("c=>c.toDataURL('image/png').split(',')[1]")
    img=Image.open(io.BytesIO(base64.b64decode(raw))).convert("RGB")
    sx=img.width/bounds["width"];sy=img.height/bounds["height"]
    candidates=[]
    for y in range(max(0,int((cy-bounds["y"]-120)*sy)),min(img.height,int((cy-bounds["y"]+120)*sy)),2):
        for x in range(max(0,int((cx-bounds["x"]-120)*sx)),min(img.width,int((cx-bounds["x"]+120)*sx)),2):
            r,g,b=img.getpixel((x,y))
            strong=(r>150 and g<r*.55 and b<r*.8) or (g>140 and r<g*.65 and b<g*.7) or (b>150 and r<b*.55 and g<b*.75)
            if not strong:continue
            px=bounds["x"]+x/sx;py=bounds["y"]+y/sy
            d=math.hypot(px-cx,py-cy)
            if 25<d<105:candidates.append((px,py,d))
    candidates.sort(key=lambda a:-a[2])
    chosen=[]
    before=await values(page)
    for x,y,d in candidates:
        if any(math.hypot(x-a,y-b)<13 for a,b in chosen):continue
        if not await page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.classList.contains('studio-light-editor-overlay')",[x,y]):continue
        chosen.append((x,y))
        if len(chosen)>18:break
        dx,dy=(x-cx)/d,(y-cy)/d
        if mode=="rotation":dx,dy=-dy,dx
        await page.mouse.move(x,y)
        await page.mouse.down()
        await page.mouse.move(x+dx*38,y+dy*38,steps=4)
        await page.mouse.up()
        await step(page)
        after=await values(page)
        if after!=before:
            await page.locator(".preview-scene-heading").evaluate("e=>{e.tabIndex=-1;e.focus()}")
            await page.keyboard.press("Control+z")
            assert await values(page)==before,(mode,"drag undo mismatch")
            await page.keyboard.press("Control+Shift+z")
            assert await values(page)==after,(mode,"drag redo mismatch")
            print("PASS actual pointer",mode,flush=True)
            return
    raise AssertionError((mode,"no actual gizmo drag changed the light",len(candidates),len(chosen)))

async def verify(page,source,key):
    url=CAP["default_url"](BASE,source,key)+("&t=0" if source=="unity" else "&time=0&paused=1")
    stage=await CAP["open_preview"](page,BASE,source,key,url)
    surface=page.locator(".preview-workspace").first
    effect=page.locator("[data-parameter-scope=effect]")
    scene=page.locator("[data-parameter-scope=scene]")
    await click(page,".preview-scene-toggle")
    await expect(surface).to_have_attribute("data-scene-panel-open","true")
    await expect(scene).to_be_visible()
    await expect(effect).to_be_hidden()
    await expect(page.locator(".parameter-scope-tabs")).to_be_hidden()
    await expect(page.locator(".preview-scene-heading")).to_be_visible()
    await expect(page.locator(".preview-panel-toggle")).to_have_attribute("aria-expanded","false")
    assert await page.locator(".studio-light-row").count()==3
    assert await page.locator(".studio-light-form").count()==1
    await click(page,"[data-select-studio-light=key]")
    await expect(surface).to_have_attribute("data-light-editor","rotation",timeout=15000)
    await step(page)
    await expect(page.locator(".studio-light-editor-overlay")).to_be_visible()
    assert await page.locator("[data-light-marker]").count()==3
    await expect(page.locator("[data-studio-light-details=key]")).to_be_visible()
    await expect(page.locator("[data-light-gizmo=rotation]")).to_have_attribute("aria-pressed","true")
    if source=="unity":
        await setfield(page,"[data-light-field='rotation.1']",35)
        assert (await values(page))[0]["target"] != [0,0,0]
        await step(page)
        await page.screenshot(path=str(Path(tempfile.gettempdir())/"gamedev-studio-lights-editor.png"))
        await drag_gizmo(page,"rotation")
    await click(page,"[data-light-gizmo=position]")
    await expect(surface).to_have_attribute("data-light-editor","position")
    if source=="unity":await drag_gizmo(page,"position")
    await setfield(page,"[data-light-space]","local")
    await expect(page.locator("[data-light-space]")).to_have_value("local")
    await click(page,"[data-add-studio-light=spot]")
    await expect(page.locator("[data-studio-light-details=light-1]")).to_be_visible()
    await expect(surface).to_have_attribute("data-light-editor","position")
    await step(page)
    assert len(await values(page))==4
    await setfield(page,"[data-light-field=angle]",27)
    assert next(l for l in await values(page) if l["id"]=="light-1")["angle"]==27
    await page.locator(".preview-scene-heading").evaluate("e=>{e.tabIndex=-1;e.focus()}")
    await page.keyboard.press("Control+z")
    assert next(l for l in await values(page) if l["id"]=="light-1")["angle"]==35
    await page.keyboard.press("Control+Shift+z")
    assert next(l for l in await values(page) if l["id"]=="light-1")["angle"]==27
    await click(page,".preview-panel-toggle")
    await expect(effect).to_be_visible()
    await expect(scene).to_be_hidden()
    await expect(page.locator(".studio-light-editor-overlay")).to_be_hidden()
    await expect(surface).not_to_have_attribute("data-light-editor","position")
    await click(page,".preview-scene-toggle")
    await expect(scene).to_be_visible()
    await expect(page.locator("[data-studio-light-details=light-1]")).to_be_visible()
    await click(page,"[data-light-gizmo=rotation]")
    await expect(surface).to_have_attribute("data-light-editor","rotation")
    await click(page,".preview-performance-toggle")
    await expect(page.locator(".studio-light-editor-overlay")).to_be_hidden()
    await expect(page.locator(".preview-scene-toggle")).to_have_attribute("aria-expanded","false")
    await click(page,".preview-performance-toggle")
    print("PASS",source,key,"independent scopes, selected light, modes, URL, undo/redo and cleanup",flush=True)
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"])
        context=await browser.new_context(viewport={"width":1440,"height":900},reduced_motion="reduce")
        await context.add_init_script(CAP["CLOCK"])
        page=await context.new_page();errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        try:
            for source,key in CASES:
                await verify(page,source,key)
            assert not errors,errors
        finally:
            await context.close();await browser.close()
if __name__=="__main__":asyncio.run(main())
