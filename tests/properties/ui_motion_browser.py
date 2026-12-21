"""UI motion has real, interruptible layout transitions; off/reduced motion never animates."""
import asyncio, os, runpy
from pathlib import Path
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
KEY="c0a98ebe50e106b4b80c9f737e91af2d"
LIGHTS='[data-parameter-module="studio-lights"]'
async def click(page,sel):await page.locator(sel).evaluate("e=>e.click()")

async def collapse_details(page, group):
    # Chromium exposes ::details-content transitions through the animation
    # domain, but not via details.getAnimations(). Sample the actual timeline.
    cdp=await page.context.new_cdp_session(page)
    try:
        root=(await cdp.send("DOM.getDocument",{"depth":0}))["root"]
        node=await cdp.send("DOM.querySelector",{"nodeId":root["nodeId"],"selector":LIGHTS})
        details=(await cdp.send("DOM.describeNode",{**node,"depth":2,"pierce":True}))["node"]
        # Ignore simultaneous height transitions elsewhere in the workspace.
        content,=[slot["backendNodeId"] for tree in details["shadowRoots"] for slot in tree["children"]
                  if "details-content" in slot.get("attributes",[])]
        height=asyncio.get_running_loop().create_future()
        def started(event):
            animation=event["animation"]
            if animation["name"]=="height" and animation.get("source",{}).get("backendNodeId")==content and not height.done():
                height.set_result(animation)
        await cdp.send("Animation.enable")
        await cdp.send("Animation.setPlaybackRate",{"playbackRate":0})
        cdp.on("Animation.animationStarted",started)
        h=await group.evaluate("e=>{const h=e.offsetHeight;e.querySelector('summary').click();return h}")
        try:
            animation=await asyncio.wait_for(height,timeout=5)
        except asyncio.TimeoutError as exc:
            raise AssertionError("Missing height transition on studio lights ::details-content") from exc
        await cdp.send("Animation.seekAnimations",{
            "animations":[animation["id"]],"currentTime":animation["source"]["duration"]/2,
        })
        mid=await group.evaluate("e=>e.offsetHeight")
    finally:
        await cdp.send("Animation.setPlaybackRate",{"playbackRate":1})
        await cdp.detach()
    await page.wait_for_function("e=>!e.open && getComputedStyle(e,'::details-content').blockSize==='0px'",
                                 arg=await group.element_handle(),polling=20)
    end=await group.evaluate("e=>e.offsetHeight")
    assert h>mid>end,(h,mid,end)
    return h,mid,end

async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        ctx=await b.new_context(viewport={"width":1440,"height":900},color_scheme="dark",reduced_motion="no-preference")
        page=await ctx.new_page(); errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        try:
            await page.goto(BASE+"?lang=zh&shown=48#catalog",wait_until="domcontentloaded")
            await expect(page.locator("#results")).to_have_attribute("aria-busy","false",timeout=45000)
            await expect(page.locator("html")).to_have_attribute("data-ui-motion","on")
            await expect(page.locator("#results [data-motion-animating]")).to_have_count(0)
            await page.locator("#catalog").evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
            data=await page.evaluate("""()=>{
              const cards=[...document.querySelectorAll('#results .effect-card')];
              const tags=new Map();
              for(const [i,c] of cards.entries())for(const t of c.querySelectorAll('button[data-tag]')){
                const key=t.dataset.tag;
                const items=tags.get(key)||[];items.push(i);tags.set(key,items);
              }
              const choice=[...tags].find(([k,ids])=>ids.length>=2&&ids[0]>=1&&ids[0]<12&&ids[1]<16);
              if(!choice)throw Error('No suitable shared filter tag');
              const [tag,ids]=choice;
              const retained=cards[ids[0]], key=retained.dataset.collection+':'+retained.dataset.caseId;
              const old=retained.getBoundingClientRect();
              document.querySelector('#results button[data-tag="'+CSS.escape(tag)+'"]').click();
              const n=[...document.querySelectorAll('#results .effect-card')].find(c=>c.dataset.collection+':'+c.dataset.caseId===key);
              const a=n?.getAnimations().find(a=>a.effect.getKeyframes().some(k=>k.translate&&k.translate!=='0px 0px'));
              return {tag,key,old:[old.left,old.top],motion:!!a,frames:a?.effect.getKeyframes(),count:document.querySelectorAll('#results .effect-card[data-motion-animating]').length};
            }""")
            assert data["motion"] and 0<data["count"]<=24,data
            # Immediately reverse the filter and then turn motion off.
            await page.evaluate("""tag=>document.querySelector('#selected-tags button[data-tag="'+CSS.escape(tag)+'"]').click()""",data["tag"])
            await click(page,"#ui-motion")
            await expect(page.locator("html")).to_have_attribute("data-ui-motion","off")
            await expect(page.locator("[data-motion-animating]")).to_have_count(0)
            await expect(page.locator(".gd-motion-exit-plate")).to_have_count(0)
            await page.evaluate("""tag=>document.querySelector('#results button[data-tag="'+CSS.escape(tag)+'"]').click()""",data["tag"])
            await expect(page.locator("[data-motion-animating]")).to_have_count(0)
            await click(page,"#ui-motion")
            await page.emulate_media(reduced_motion="reduce")
            await expect(page.locator("html")).to_have_attribute("data-ui-motion","off")
            await page.evaluate("""tag=>document.querySelector('#selected-tags button[data-tag="'+CSS.escape(tag)+'"]').click()""",data["tag"])
            assert await page.locator("[data-motion-animating]").count()==0
            print("PASS gallery stable-key FLIP, rapid filter reversal, user pause, reduced-motion",flush=True)
            await page.emulate_media(reduced_motion="no-preference")
            await ctx.add_init_script(CAP["CLOCK"])
            await CAP["open_preview"](page,BASE,"unity",KEY,CAP["default_url"](BASE,"unity",KEY)+"&t=0")
            await expect(page.locator("html")).to_have_attribute("data-ui-motion","on")
            await click(page,".preview-scene-toggle")
            group=page.locator(LIGHTS)
            await expect(group).to_be_visible()
            assert await group.evaluate("e=>e.open")
            await group.evaluate("e=>Promise.all(e.closest('.preview-inspector').getAnimations().map(a=>a.finished))")
            # Native details animates the measured height, not just opacity.
            native=await collapse_details(page,group)
            await group.locator("summary").evaluate("e=>e.click()")
            await page.wait_for_function("([e,h])=>e.open && e.offsetHeight===h",
                                         arg=[await group.element_handle(),native[0]],polling=20)
            await page.locator("[data-select-studio-light=rim]").evaluate("e=>e.click()")
            list_=page.locator(".studio-light-list")
            await expect(list_).to_have_attribute("data-motion-selection","")
            assert await list_.evaluate("e=>e.style.getPropertyValue('--light-index')")== "2"
            await click(page,".preview-performance-toggle")
            await expect(page.locator(".preview-performance-toggle")).to_have_attribute("aria-expanded","true")
            await expect(page.locator(".preview-scene-toggle")).to_have_attribute("aria-expanded","false")
            await click(page,".preview-debug-toggle")
            await expect(page.locator(".preview-debug-toggle")).to_have_attribute("aria-expanded","true")
            await expect(page.locator(".preview-performance-toggle")).to_have_attribute("aria-expanded","false")
            await click(page,".preview-panel-toggle")
            await expect(page.locator(".preview-debug-toggle")).to_have_attribute("aria-expanded","false")
            await expect(page.locator(".preview-panel-toggle")).to_have_attribute("aria-expanded","true")
            await expect(page.locator(".preview-performance")).to_be_hidden()
            await expect(page.locator(".preview-debug-menu")).to_be_hidden()
            # Motion uses only inspector/card nodes, never the live canvas.
            assert await page.locator("canvas[data-motion-animating]").count()==0
            assert not errors,errors
            print("PASS native details",native,"light selection, floating panel exclusivity, canvas untouched",flush=True)
        finally:
            await ctx.close();await b.close()
if __name__=="__main__":asyncio.run(main())
