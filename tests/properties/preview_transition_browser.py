"""Modal transitions are independent from renderer latency and never reveal a partial comparison."""
import asyncio, os
from playwright.async_api import async_playwright, expect
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
CARD='[data-case-id="lift-gamma-gain"] .effect-open'
async def main():
    async with async_playwright() as p:
        async with await p.chromium.launch(args=["--enable-unsafe-swiftshader"]) as b:
            ctx=await b.new_context(viewport={"width":1440,"height":900},reduced_motion="no-preference")
            page=await ctx.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            await page.goto(BASE+"?lang=zh&shown=3000",wait_until="domcontentloaded")
            card=page.locator(CARD)
            await card.wait_for(timeout=30000)
            await card.scroll_into_view_if_needed()
            await card.locator(".thumb img").evaluate("img=>img.decode()")
            expected_cover=await card.locator(".thumb img").evaluate("img=>img.currentSrc||img.src")
            # Warm a card without video and with interface motion disabled.
            await page.evaluate("""()=>{localStorage.setItem('gamedev-ui-motion','off')}""")
            await page.reload(wait_until="domcontentloaded")
            await card.wait_for(timeout=30000)
            await card.scroll_into_view_if_needed()
            await card.evaluate("""a=>{delete a.dataset.clip;a.dispatchEvent(new PointerEvent('pointerover',{pointerType:'mouse',bubbles:true}))}""")
            # Detail prefetch tracks the actual poster revision. Post-processing
            # inputs are selected by the viewer when it opens.
            await page.wait_for_function("""()=>{
                const poster=href=>href.includes('/effect-posters/') && href.includes('/skills/lift-gamma-gain.webp?rev=');
                return [...document.querySelectorAll('link[rel=prefetch][as=image]')].some(e=>poster(e.href))
                  ||performance.getEntriesByType('resource').some(e=>e.initiatorType==='link'&&poster(e.name));
            }""",timeout=10000)
            assert await page.locator(".gallery-preview-frame").count()==0
            await page.evaluate("""()=>{localStorage.removeItem('gamedev-ui-motion')}""")
            await page.reload(wait_until="domcontentloaded")
            await card.wait_for(timeout=30000)
            await card.scroll_into_view_if_needed()
            await card.locator(".thumb img").evaluate("img=>img.decode()")
            expected_cover=await card.locator(".thumb img").evaluate("img=>img.currentSrc||img.src")
            y=await page.evaluate("scrollY")
            # Hold each of the first two document requests until its loading
            # or cancellation checks finish. History forward loads normally.
            pending=asyncio.Queue()
            await page.route("**/lift-gamma-gain/?*",pending.put_nowait,times=2)
            await page.evaluate("""()=>{window.firstReveal=[];window.closingFrames=[];
            new MutationObserver(records=>{
              for(const record of records) {
                const f=record.target;
                if(record.attributeName==='data-closing' && f.dataset.closing==='true')
                  closingFrames.push(f.querySelectorAll('.gallery-preview-frame').length);
                if(f.matches?.('.gallery-preview-frame[data-preview-ready=true]')) {
                  const d=f.contentDocument;
                  firstReveal.push({ready:d.documentElement.dataset.previewReady,
                    drawn:d.querySelector('#preview-stage')?.dataset.ready,
                    compare:d.querySelector('#compare-original')?.getAttribute('aria-pressed'),
                    split:d.querySelector('.image-comparison-handle')?.getAttribute('aria-valuenow'),
                    hidden:d.querySelector('#image-comparison')?.hidden});
                }
              }
            }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-preview-ready','data-closing']})}""")
            await card.evaluate("a=>a.click()")
            first=await asyncio.wait_for(pending.get(),timeout=10)
            modal=page.locator(".gallery-preview-dialog")
            frame=page.locator(".gallery-preview-frame")
            await expect(modal).to_have_attribute("open","")
            assert await modal.evaluate("e=>e.getAnimations().some(a=>a.animationName==='preview-arrive')")
            assert await frame.evaluate("e=>getComputedStyle(e).opacity==='0' && e.inert")
            plate=page.locator(".gallery-preview-loading")
            await expect(plate).to_be_visible()
            await expect(plate).to_have_attribute("data-cover","true")
            assert await plate.locator(".preview-load-cover img").evaluate("img=>img.src")==expected_cover
            assert await plate.locator(".preview-load-title").inner_text()
            assert await plate.locator(".preview-load-symbol svg").count()==1
            # Full visual transition is delayed, not artificially added to the renderer.
            assert await plate.locator(".preview-load-orbits").evaluate("e=>getComputedStyle(e).animationDelay")=="0.45s"
            await first.continue_()
            await expect(frame).to_have_attribute("data-preview-ready","true",timeout=45000)
            assert await page.evaluate("firstReveal") == [{"ready":"true","drawn":"true","compare":"true","split":"50","hidden":False}]
            await expect(page.locator(".gallery-preview-loading")).to_be_hidden()
            await page.locator(".gallery-preview-close").evaluate("b=>b.click()")
            await expect(modal).to_be_hidden()
            assert await page.evaluate("closingFrames")==[1]
            assert await frame.count()==0 and await page.evaluate("scrollY")==y
            # Reopening on the same page can reuse the resident renderer without
            # requesting a document. Start cold to actually exercise cancellation.
            await page.reload(wait_until="domcontentloaded")
            await card.scroll_into_view_if_needed()
            await card.evaluate("a=>a.click()")
            second=await asyncio.wait_for(pending.get(),timeout=10)
            await expect(frame).to_have_attribute("data-preview-ready","false")
            await page.locator(".gallery-preview-close").evaluate("b=>b.click()")
            await expect(modal).to_be_hidden()
            assert await frame.count()==0
            await second.continue_()
            assert await asyncio.wait_for(second.request.response(),timeout=10) is None
            assert await frame.count()==0
            # History forward restores one modal, not a duplicate.
            await page.evaluate("history.forward()")
            await expect(frame).to_have_attribute("data-preview-ready","true",timeout=45000)
            assert await frame.count()==1
            await page.emulate_media(reduced_motion="reduce")
            await page.locator(".gallery-preview-close").evaluate("b=>b.click()")
            await expect(modal).to_be_hidden()
            assert await frame.count()==0
            assert not errors,errors
            print("Static-card warmup, cached cover, adaptive loading animation, first-frame comparison, early close, history and reduced motion passed",flush=True)
            await ctx.close()
if __name__=="__main__":asyncio.run(main())
