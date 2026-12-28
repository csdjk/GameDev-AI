"""Public post-processing image inputs, real pixel changes and retained preview state."""
import asyncio, json, os, runpy, base64, io
from pathlib import Path
from PIL import Image, ImageChops
from playwright.async_api import async_playwright, expect
CAPTURE=runpy.run_path(str(Path(__file__).resolve().parents[2]/"tools/capture-effect-covers.py"))
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
DEFAULTS=json.loads((Path(__file__).resolve().parents[2]/"website/content/preview-defaults.json").read_text("utf8"))["defaults"]
CASES=[("skills","film-grain"),("urp","18868216aa4d9524784df7ef8823a887"),("unity","57109401e33af2442986aa3ab1571d12")]
async def pixels(page):
    data=await page.evaluate("""async()=>{galleryStep(0);await galleryComposited();galleryStep(0);return document.querySelector('canvas[data-preview-input=image]').toDataURL().split(',')[1]}""")
    return Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")
def png(color,size=(320,180)):
    b=io.BytesIO(); Image.new("RGB",size,color).save(b,format="PNG"); return b.getvalue()
async def main():
    async with async_playwright() as p:
        async with await p.chromium.launch(args=["--enable-unsafe-swiftshader"]) as b:
            ctx=await b.new_context(viewport={"width":1440,"height":900})
            await ctx.add_init_script(CAPTURE["CLOCK"])
            page=await ctx.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            for source,key in CASES:
                await page.goto(CAPTURE["default_url"](BASE,source,key),wait_until="domcontentloaded")
                await page.wait_for_function("""()=>{window.galleryStep?.(0);return document.querySelector('html[data-preview-ready=true]')&&document.querySelector('#compare-original')?.getAttribute('aria-pressed')==='true'}""",timeout=45000,polling=80)
                canvas=page.locator("canvas[data-preview-input=image]")
                picker=page.locator(".post-image-picker")
                await expect(picker.locator(".post-image-thumb:not([hidden])")).to_have_count(5)
                published=dict(DEFAULTS.get(source+":"+key,[])).get("studio.referenceImage","default")
                await expect(canvas).to_have_attribute("data-preview-image-id",published)
                slider=page.locator(".image-comparison-handle")
                await slider.evaluate("e=>e.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,shiftKey:true}))")
                await expect(slider).to_have_attribute("aria-valuenow","60")
                field=page.locator(".preview-floating-inspector input[type=range]").first
                value=await field.input_value() if await field.count() else None
                before=await pixels(page)
                for i in range(1,5):
                    await picker.locator(f'[data-image-id="game-{i:02d}"]').evaluate("e=>e.click()")
                    await expect(canvas).to_have_attribute("data-preview-image-id",f"game-{i:02d}",timeout=15000)
                    await expect(picker.locator(f'[data-image-id="game-{i:02d}"]')).to_have_attribute("aria-pressed","true")
                    after=await pixels(page)
                    if i>1 or published!="game-01":
                        assert ImageChops.difference(before,after).getbbox() is not None,(source,key,i,"built-in pixels unchanged")
                    before=after
                await picker.locator('input[type=file]').set_input_files({"name":"red.png","mimeType":"image/png","buffer":png((220,15,40))})
                await expect(canvas).to_have_attribute("data-preview-image-id","local")
                local=await pixels(page)
                assert ImageChops.difference(after,local).getbbox() is not None,(source,key,"local pixels unchanged")
                await expect(picker.locator('[data-image-id=local]')).to_be_visible()
                await expect(slider).to_have_attribute("aria-valuenow","60")
                await expect(page.locator("#compare-original")).to_have_attribute("aria-pressed","true")
                if value is not None: assert await field.input_value()==value
                await picker.locator('[data-image-id=default]').evaluate("e=>e.click()")
                await expect(canvas).to_have_attribute("data-preview-image-id","default")
                await picker.locator('[data-image-id=local]').evaluate("e=>e.click()")
                await expect(canvas).to_have_attribute("data-preview-image-id","local")
                await picker.locator('input[type=file]').set_input_files({"name":"bad.png","mimeType":"image/png","buffer":b"bad"})
                await expect(picker.locator(".post-image-status")).to_be_visible()
                await expect(picker).to_have_attribute("aria-busy","false")
                await expect(canvas).to_have_attribute("data-preview-image-id","local")
                # Native file drop on the live workspace, not the toolbar.
                await page.evaluate("""()=>{const f=new File([Uint8Array.from(atob('"""+base64.b64encode(png((20,90,230),(180,320))).decode()+"""'),c=>c.charCodeAt(0))],'blue.png',{type:'image/png'});const d=new DataTransfer();d.items.add(f);document.querySelector('.preview-workspace').dispatchEvent(new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true}))}""")
                await expect(canvas).to_have_attribute("data-preview-image-aspect","0.5625")
                await page.set_viewport_size({"width":375,"height":780})
                await page.evaluate("async()=>{galleryStep(0);await galleryComposited();galleryStep(0)}")
                boxes=await picker.evaluate("""e=>{let a=e.getBoundingClientRect(),b=document.querySelector('.preview-utilities').getBoundingClientRect();return {a:a.toJSON(),b:b.toJSON()}}""")
                assert boxes["a"]["right"]<=boxes["b"]["left"] or boxes["a"]["bottom"]<=boxes["b"]["top"] or boxes["b"]["bottom"]<=boxes["a"]["top"],boxes
                await page.set_viewport_size({"width":1440,"height":900})
                print(source,key,"all 4 built-ins, local import/reselect/drop, invalid image, preserved parameters and split, mobile layout OK",flush=True)
            await page.goto(CAPTURE["default_url"](BASE,"urp","63196961dad9e694f855ee7003ae6361"),wait_until="domcontentloaded")
            await page.wait_for_function("""()=>{window.galleryStep?.(0);return document.documentElement.dataset.previewReady==='true'}""",timeout=45000,polling=80)
            await expect(page.locator(".post-image-picker")).to_have_count(0)
            assert not errors,errors
            print("Depth-dependent effect excluded",flush=True)
            await ctx.close()
if __name__=="__main__":asyncio.run(main())
