"""Default comparison opens for real post-processing paths, not ordinary materials."""
import asyncio, math, os, runpy
from pathlib import Path
from playwright.async_api import async_playwright, expect
CAPTURE=runpy.run_path(str(Path(__file__).resolve().parents[2]/"tools/capture-effect-covers.py"))
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
CASES=[
    ("skills","film-grain"),
    ("skills","vignette"),
    ("skills","lens-flare"),
    ("unity","089f22048a59319468060344aa53150b"),
    ("skills","lift-gamma-gain"),
    ("urp","18868216aa4d9524784df7ef8823a887"),
    ("urp","d266159a58a21cd47bc749136d9ecc91"),
    ("unity","57109401e33af2442986aa3ab1571d12"),
]

async def verify_canvas_input(page, orbit):
    area=await page.locator("#image-comparison").bounding_box()
    line=page.locator(".image-comparison-divider")
    y=round(area["y"]+area["height"]*.55)
    left=round(area["x"]+area["width"]*.217)
    right=round(area["x"]+area["width"]*.732)
    async def at(x):
        box=await line.bounding_box()
        assert abs(box["x"]+box["width"]/2-x)<=1, (x,box)
    await page.mouse.move(left,y)
    await page.mouse.down()
    if not orbit:
        await at(left)
    await page.mouse.up()
    await at(left)
    await page.mouse.move(right,y)
    await page.mouse.down()
    await page.mouse.move(right-85,y,steps=4)
    await page.mouse.up()
    await at(left if orbit else right-85)
    await page.mouse.click(round(area["x"]+area["width"]/2),y)
    await at(area["x"]+area["width"]/2)

async def verify_touch_input(page, orbit):
    area=await page.locator("#image-comparison").bounding_box()
    slider=page.locator(".image-comparison-handle")
    session=await page.context.new_cdp_session(page)
    async def touch(action, percent=None):
        points=[] if percent is None else [{
            "x":round(area["x"]+area["width"]*percent/100),
            "y":round(area["y"]+area["height"]*.58),
        }]
        await session.send("Input.dispatchTouchEvent", {"type":action,"touchPoints":points})
    try:
        await session.send("Emulation.setTouchEmulationEnabled", {"enabled":True})
        await touch("touchStart",21)
        if not orbit:
            await expect(slider).to_have_attribute("aria-valuenow","21")
        await touch("touchEnd")
        await expect(slider).to_have_attribute("aria-valuenow","21")
        await touch("touchStart",78)
        await touch("touchMove",40)
        await expect(slider).to_have_attribute("aria-valuenow","21" if orbit else "40")
        await touch("touchEnd")
        await expect(slider).to_have_attribute("aria-valuenow","21" if orbit else "40")
        await touch("touchStart",50)
        await touch("touchEnd")
        await expect(slider).to_have_attribute("aria-valuenow","50")
    finally:
        await session.send("Emulation.setTouchEmulationEnabled", {"enabled":False})
        await session.detach()

async def verify_label_row(document, position=50):
    boxes=await document.locator(".image-comparison").evaluate("""el=>{
      const workspace=el.closest('.preview-workspace');
      const rect=n=>n.getBoundingClientRect().toJSON();
      const style=getComputedStyle(el);
      const topbar=workspace.querySelector(':scope > .preview-topbar');
      return {label:[...el.querySelectorAll('span')].map(n=>({
          ...rect(n),visible:getComputedStyle(n).visibility==='visible'&&!n.hidden
        })),
        tools:[...workspace.querySelectorAll('.preview-topbar button:not([hidden])')].filter(e=>e.getBoundingClientRect().width>0).map(rect),
        stage:rect(el),line:rect(el.querySelector('.image-comparison-divider')),
        barPosition:getComputedStyle(topbar).position,
        blockers:[...topbar.children].filter(n=>!n.hidden&&getComputedStyle(n).visibility!=='hidden'&&n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0).map(rect).sort((a,b)=>a.top-b.top),
        gap:parseFloat(style.getPropertyValue('--comparison-label-gap')),
        inset:parseFloat(style.getPropertyValue('--comparison-label-inset'))};
    }""")
    assert boxes["barPosition"]=="absolute",boxes
    assert len(boxes["label"])==2,boxes
    a,b=boxes["label"]
    stage=boxes["stage"]
    split=stage["left"]+stage["width"]*position/100
    gap=boxes["gap"]
    assert abs((boxes["line"]["left"]+boxes["line"]["right"])/2-split)<1,boxes
    assert abs(a["top"]-b["top"])<1,boxes
    # No global toolbar-height reservation: when the labels fit on the top
    # edge, they must start there. Only a real overlap may move them down.
    top=stage["top"]+boxes["inset"]
    height=max(a["height"],b["height"])
    visible=[label for label in (a,b) if label["visible"]]
    for block in boxes["blockers"]:
        if any(label["right"]>block["left"]-5 and label["left"]<block["right"]+5 for label in visible) and top<block["bottom"]+5 and top+height>block["top"]-5:
            top=stage["top"]+math.ceil(block["bottom"]-stage["top"]+5)
    assert abs(a["top"]-top)<1.5,(position,top,boxes)
    assert abs(a["right"]-(split-gap))<1,boxes
    assert abs(b["left"]-(split+gap))<1,boxes
    for label,available in [(a,split-stage["left"]),(b,stage["right"]-split)]:
        # Ignore rounding within one CSS pixel at the intrinsic fit boundary.
        required=label["width"]+gap+boxes["inset"]
        if abs(available-required)>1:
            assert label["visible"]==(available>=required),boxes
        if not label["visible"]:continue
        assert stage["top"]<=label["top"] and label["bottom"]<=stage["bottom"],boxes
        assert stage["left"]<=label["left"] and label["right"]<=stage["right"],boxes
        for tool in boxes["tools"]:
            assert label["right"]<=tool["left"] or tool["right"]<=label["left"] or label["bottom"]<=tool["top"] or tool["bottom"]<=label["top"],boxes
    if position==50:assert a["visible"] and b["visible"],boxes
    if position==0:assert not a["visible"] and b["visible"],boxes
    if position==100:assert a["visible"] and not b["visible"],boxes

async def verify_label_motion(document):
    slider=document.locator(".image-comparison-handle")
    await slider.press("Home")
    await verify_label_row(document,0)
    await slider.press("End")
    await verify_label_row(document,100)
    for position in [90,80,70,60,50,40,30,20,10]:
        await slider.press("PageDown")
        await expect(slider).to_have_attribute("aria-valuenow",str(position))
        await verify_label_row(document,position)
    for _ in range(4):await slider.press("PageUp")
    await verify_label_row(document,50)

async def main():
    async with async_playwright() as p:
        async with await p.chromium.launch(args=["--enable-unsafe-swiftshader"]) as b:
            ctx=await b.new_context(viewport={"width":1440,"height":900})
            await ctx.add_init_script(CAPTURE["CLOCK"])
            page=await ctx.new_page()
            errors=[]
            page.on("pageerror",lambda err:errors.append(str(err)))
            for source,key in CASES:
                # Return from the phone width before the next midpoint click. Half a pixel
                # of rounding on a 375px canvas becomes nearly two pixels on desktop.
                await page.set_viewport_size({"width":1440,"height":900})
                href=CAPTURE["default_url"](BASE,source,key)
                await page.goto(href,wait_until="domcontentloaded")
                await page.wait_for_function("""()=>{galleryStep(0);return document.querySelector('#compare-original')?.getAttribute('aria-pressed')==='true'}""",timeout=45000,polling=60)
                await page.evaluate("async()=>{galleryStep(0);await galleryComposited();galleryStep(0)}")
                slider=page.locator(".image-comparison-handle")
                await expect(slider).to_have_attribute("aria-valuenow","50")
                orbit=key in ("d266159a58a21cd47bc749136d9ecc91","lens-flare","089f22048a59319468060344aa53150b")
                await verify_canvas_input(page, orbit)
                if orbit:
                    await page.set_viewport_size({"width":1440,"height":900})
                    await page.evaluate("async()=>{await galleryComposited();galleryStep(0)}")
                    area=await page.locator(".image-comparison").bounding_box()
                    assert area
                    for destination in [85,50]:
                        box=await slider.bounding_box()
                        assert box
                        y=box["y"]+box["height"]/2
                        await page.mouse.move(box["x"]+box["width"]/2,y)
                        await page.mouse.down()
                        await page.mouse.move(area["x"]+area["width"]*destination/100,y,steps=4)
                        await page.mouse.up()
                        pos=int(await slider.get_attribute("aria-valuenow"))
                        assert abs(pos-destination)<=1,(pos,destination)
                        await verify_label_row(page,pos)
                    await slider.press("Home")
                    for _ in range(5):await slider.press("PageUp")
                for w,h in [(1440,900),(1366,768),(375,780)]:
                    await page.set_viewport_size({"width":w,"height":h})
                    await page.evaluate("async()=>{await galleryComposited();galleryStep(0);await galleryComposited();galleryStep(0)}")
                    await verify_label_row(page)
                    await verify_label_motion(page)
                await verify_touch_input(page, orbit)
                await page.locator("#compare-original").evaluate("b=>b.click()")
                await expect(page.locator("#image-comparison")).to_be_hidden()
                await page.locator("#compare-original").evaluate("b=>b.click()")
                await expect(slider).to_have_attribute("aria-valuenow","50")
                print(source,key,"default split, independent top toolbar, responsive collision avoidance, close/reopen OK",flush=True)
                await page.goto(href+"&compare=0",wait_until="domcontentloaded")
                await page.wait_for_function("""()=>{galleryStep(0);return document.querySelector('#compare-original')?.getAttribute('aria-pressed')==='false'}""",timeout=45000,polling=60)
                await expect(page.locator("#image-comparison")).to_be_hidden()
            # The radial scan opens with the full wave visible. Its reference
            # remains available from the toolbar and from explicit links.
            scan=CAPTURE["default_url"](BASE,"unity","d0d8a7a7a7f3f2349a187574cd2e8d1a")
            for suffix,pressed in [("","false"),("&compare=1","true")]:
                await page.goto(scan+suffix,wait_until="domcontentloaded")
                await page.wait_for_function("""()=>{galleryStep(0);return document.querySelector('#stage[data-ready=true] canvas')}""",timeout=45000,polling=60)
                button=page.locator("#compare-original")
                await expect(button).to_have_attribute("aria-pressed",pressed)
                await button.evaluate("b=>b.click()")
                await expect(button).to_have_attribute("aria-pressed","true" if pressed=="false" else "false")
            # Capture/export must never accidentally show a split image.
            await page.goto(CAPTURE["default_url"](BASE,"skills","lift-gamma-gain")+"&capture=1",wait_until="domcontentloaded")
            await page.wait_for_function("""()=>{galleryStep(0);return document.querySelector('#compare-original')?.getAttribute('aria-pressed')==='false'}""",timeout=45000,polling=60)
            await expect(page.locator("#image-comparison")).to_be_hidden()
            # A non-post-processing material has no original-image comparison.
            await page.goto(CAPTURE["default_url"](BASE,"unity","78a6f75efd6ad1946875c0a0e01c5de8"),wait_until="domcontentloaded")
            await page.wait_for_function("""()=>{galleryStep(0);return document.querySelector('#stage[data-ready=true] canvas')}""",timeout=45000,polling=60)
            await expect(page.locator("#compare-original")).to_have_count(0)
            print("Capture and ordinary material remain unsplit",flush=True)
            await page.set_viewport_size({"width":1440,"height":900})
            await page.goto(BASE+"?lang=zh&shown=3000",wait_until="domcontentloaded")
            card=page.locator('[data-case-id="lift-gamma-gain"] .effect-open')
            await card.wait_for(timeout=30000)
            await card.evaluate("a=>a.click()")
            modal=page.locator(".gallery-preview-dialog[open]")
            await modal.wait_for(timeout=10000)
            frame=page.frame_locator(".gallery-preview-frame:not([hidden])")
            child=await page.locator(".gallery-preview-frame:not([hidden])").element_handle()
            cf=await child.content_frame()
            await cf.wait_for_function("""()=>{galleryStep(0);return document.querySelector('#compare-original')?.getAttribute('aria-pressed')==='true'}""",timeout=45000,polling=60)
            for w,h in [(1440,900),(1366,768),(375,780)]:
                await page.set_viewport_size({"width":w,"height":h})
                await cf.evaluate("async()=>{await galleryComposited();galleryStep(0);await galleryComposited();galleryStep(0)}")
                await verify_label_row(frame)
                await verify_label_motion(frame)
            await page.locator(".gallery-preview-close").click()
            await modal.wait_for(state="hidden")
            assert not errors,errors
            print("Retained gallery modal defaults to comparison; close and responsive layout passed",flush=True)
            await ctx.close()
if __name__=="__main__":asyncio.run(main())
