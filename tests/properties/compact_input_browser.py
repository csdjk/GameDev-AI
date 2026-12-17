"""Measure the computed dimensions of the shared inspector inputs, including lighting."""
import asyncio, os, runpy
from pathlib import Path
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
CASES=[("unity","c0a98ebe50e106b4b80c9f737e91af2d"),("urp","665b84ea3fd46bd4caae9d4f3b7e3024"),("skills","ink-slash")]
async def click(page,selector):
    await page.locator(selector).evaluate("e=>e.click()")
async def inspect(page,scope,touch):
    result=await page.locator(".preview-floating-inspector").evaluate("""root=>{
      const out={number:[],select:[],range:[],color:[],hex:[],toggle:[],wrapper:[]};
      const rules={
       number:'input[type=number],input.number-entry',
       select:'select',range:'input[type=range]',
       color:'input[type=color]',hex:'input.catalog-hex,input.color-hex,input.ink-hex',
       toggle:'input[type=checkbox]',
       wrapper:'.catalog-color-entry,.ink-color-entry,.color-entry'
      };
      for(const [kind,sel] of Object.entries(rules)){
       for(const node of root.querySelectorAll(sel)){
        const r=node.getBoundingClientRect();
        if(r.height>0&&r.width>0)out[kind].push({height:Math.round(r.height*10)/10,name:node.id||node.dataset.lightField||node.dataset.key||node.className});
       }
      }return out;
    }""")
    summary={k:sorted(set(n["height"] for n in v)) for k,v in result.items() if v}
    print(scope, "touch" if touch else "desktop", summary,flush=True)
    if os.environ.get("MEASURE_ONLY")=="1":return
    # The shared surface defines 25/27px fields and 31/34px on coarse input.
    field,select=(31,34) if touch else (25,27)
    limits={"number":field,"select":select,"range":field,"color":28 if touch else 20,
            "hex":field,"toggle":20 if touch else 18,"wrapper":select}
    assert result["range"] and result["number"], (scope, summary)
    bad=[(k,n) for k,v in result.items() for n in v if n["height"]>limits[k]+.5]
    assert not bad,bad

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        try:
            for source,key in CASES:
                for touch in ([False,True] if source=="unity" else [False]):
                    ctx=await browser.new_context(viewport={"width":780 if touch else 1440,"height":860},has_touch=touch,is_mobile=touch,reduced_motion="reduce")
                    await ctx.add_init_script(CAP["CLOCK"])
                    page=await ctx.new_page()
                    errors=[]
                    page.on("pageerror",lambda e:errors.append(str(e)))
                    try:
                        await CAP["open_preview"](page,BASE,source,key,CAP["default_url"](BASE,source,key)+("&t=0" if source=="unity" else "&paused=1&time=0"))
                        await click(page,".preview-panel-toggle")
                        await page.locator('[data-parameter-scope=effect]').evaluate("""e=>e.querySelectorAll('details.parameter-module').forEach(d=>d.open=true)""")
                        await inspect(page,source+" effect",touch)
                        await click(page,".preview-scene-toggle")
                        await page.locator('[data-parameter-scope=scene]').evaluate("""e=>e.querySelectorAll('details.parameter-module').forEach(d=>d.open=true)""")
                        await inspect(page,source+" scene",touch)
                        if source!="skills":
                            add=page.locator("[data-add-studio-light=spot]")
                            await add.evaluate("e=>e.click()")
                            await expect(page.locator("[data-studio-light-details=light-1]")).to_be_visible()
                            await inspect(page,source+" spot",touch)
                            if os.environ.get("MEASURE_ONLY")!="1":
                                slider=page.locator('[data-light-slider=intensity]')
                                number=page.locator('[data-light-field=intensity]')
                                await slider.evaluate("(e)=>{e.value='7.5';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}")
                                await expect(number).to_have_value("7.5")
                                await number.fill("9")
                                await number.press("Tab")
                                await expect(slider).to_have_value("9")
                        assert not errors,errors
                    finally:
                        await ctx.close()
        finally:
            await browser.close()
if __name__=="__main__":asyncio.run(main())
