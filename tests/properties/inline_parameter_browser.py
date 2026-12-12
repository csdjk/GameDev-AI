"""Actual inspector layout regression: scalar and vector editors stay beside their captions."""
import asyncio, os, runpy
from pathlib import Path
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ.get("PROPERTY_BASE_URL","http://localhost:5189/GameDev-AI/").rstrip("/")+"/"
CASES=[("unity","c0a98ebe50e106b4b80c9f737e91af2d"),("unity","1293db7987a8c2f4e8d21f42d946a5ed"),("urp","665b84ea3fd46bd4caae9d4f3b7e3024"),("skills","ink-slash")]
async def click(page,selector):await page.locator(selector).evaluate("e=>e.click()")
async def measure(page,scope):
    await page.locator('[data-parameter-scope='+scope+']').evaluate("e=>e.querySelectorAll('details.parameter-module').forEach(d=>d.open=true)")
    results=await page.locator('[data-parameter-scope='+scope+']').evaluate("""root=>{
       const rect=n=>n.getBoundingClientRect();
       const visible=n=>n&&rect(n).width>0&&rect(n).height>0;
       const cy=n=>rect(n).top+rect(n).height/2;
       const scalar=[...root.querySelectorAll('.parameter-slider-row')].filter(visible).map(r=>{
         const label=r.querySelector(':scope > label,:scope > span:first-child');
         const slider=r.querySelector(':scope > input[type=range]');
         const number=r.querySelector(':scope > input.number-entry,:scope > input[type=number]');
         if(![label,slider,number].every(visible))return null;
         return {name:label.textContent,ok:Math.abs(cy(label)-cy(number))<2&&Math.abs(cy(slider)-cy(number))<2&&rect(label).right<=rect(slider).left+1&&rect(slider).right<=rect(number).left+1};
       }).filter(Boolean);
       const vector=[...root.querySelectorAll('.parameter-vector-row')].filter(visible).map(r=>{
         const label=r.querySelector(':scope > .parameter-vector-title');
         const inputs=[...r.querySelectorAll('input[type=number]')].filter(visible);
         return {name:label.textContent,axes:inputs.length,ok:inputs.length>0&&inputs.every((n,i)=>Math.abs(cy(label)-cy(n))<2&&rect(n).width>20&&rect(n).right<=rect(r).right+1&&(i===0?rect(n).left>=rect(label).right-1:rect(n).left>=rect(inputs[i-1]).right-1))};
       });
       return {scalar,vector};
    }""")
    bad=[r for rows in results.values() for r in rows if not r["ok"]]
    assert not bad,(scope,bad)
    return len(results["scalar"]),results["vector"]
async def verify(browser,source,key,width):
    context=await browser.new_context(viewport={"width":width,"height":860},reduced_motion="reduce")
    await context.add_init_script(CAP["CLOCK"])
    page=await context.new_page()
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    try:
        await CAP["open_preview"](page,BASE,source,key,CAP["default_url"](BASE,source,key)+("&t=0" if source=="unity" else "&paused=1&time=0"))
        await click(page,".preview-panel-toggle")
        effect=await measure(page,"effect")
        if effect[1]:
            group=page.locator('[data-parameter-scope=effect] .parameter-vector-row').first
            field=group.locator('input[type=number]').first
            original=await field.input_value()
            minimum=float(await field.get_attribute("min"))
            maximum=float(await field.get_attribute("max"))
            step=await field.get_attribute("step")
            v=minimum+(maximum-minimum)*.37
            if step and step!="any":v=minimum+round((v-minimum)/float(step))*float(step)
            if abs(float(original)-v)<.0001:v=maximum
            await field.fill(str(v))
            await field.press("Enter")
            assert abs(float(await field.input_value())-v)<.0001
            await field.press("Tab")
            await page.keyboard.press("Control+z")
            await expect(field).to_have_value(original)
        await click(page,".preview-scene-toggle")
        scene=await measure(page,"scene")
        if source!="skills":
            assert len(scene[1])>=2,scene
            field=page.locator('[data-light-field="position.0"]')
            before=await field.input_value()
            await field.fill("1.25")
            await field.press("Tab")
            await expect(field).to_have_value("1.25")
            assert len((await measure(page,"scene"))[1])>=2
        assert not errors,errors
        print("PASS",source,key,width,"effect",effect,"scene",scene,flush=True)
    finally:await context.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        try:
            for source,key in CASES:
                await verify(b,source,key,1440)
            await verify(b,*CASES[0],390)
        finally:await b.close()
if __name__=="__main__":asyncio.run(main())
